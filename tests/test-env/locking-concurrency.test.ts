import { afterEach, describe, expect, test } from 'bun:test';
import type { Subprocess } from 'bun';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { resolveConfig } from '../../scripts/test-env/config';
import {
  acquireLifecycleLock,
  clearStaleLease,
  readLease,
  releaseLifecycleLock,
} from '../../scripts/test-env/locking';
import { leasePath, lifecycleLockPath } from '../../scripts/test-env/metadata';
import {
  TEST_ENV_SCHEMA_VERSION,
  type TestEnvConfig,
} from '../../scripts/test-env/types';

const CONFIG_URL = new URL('../../scripts/test-env/config.ts', import.meta.url)
  .href;
const LOCKING_URL = new URL(
  '../../scripts/test-env/locking.ts',
  import.meta.url,
).href;
const TYPES_URL = new URL('../../scripts/test-env/types.ts', import.meta.url)
  .href;

// Real bounded holds are required: independent OS processes must contend on
// flock so fake timers cannot control or reproduce the interleavings.
const WORKER_SOURCE = `
import {
  appendFileSync,
  existsSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { resolveConfig } from ${JSON.stringify(CONFIG_URL)};
import {
  acquireLease,
  acquireLifecycleLock,
  clearStaleLease,
  clearStaleLeaseIfToken,
  readLease,
  releaseLease,
  releaseLifecycleLock,
} from ${JSON.stringify(LOCKING_URL)};
import { TestEnvError } from ${JSON.stringify(TYPES_URL)};

const spec = JSON.parse(process.env.WORKER_SPEC);
const mode = spec.mode;
const rest = spec.args;
const stateRoot = spec.stateRoot;
const config = resolveConfig(spec.worktree, { ISE_TEST_ENV_STATE_ROOT: stateRoot });

function emit(file, event) {
  appendFileSync(file, JSON.stringify(event) + '\\n');
}

async function waitForFile(path, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (!existsSync(path)) {
    if (Date.now() >= deadline) throw new Error('Timed out waiting for ' + path);
    await Bun.sleep(2);
  }
}

function writeMarker(path, content) {
  const temp = path + '.tmp-' + process.pid;
  writeFileSync(temp, content);
  renameSync(temp, path);
}

function lockFilePath() {
  return join(stateRoot, 'locks', config.slot + '.lock');
}

function leaseFilePath() {
  return join(stateRoot, 'leases', config.slot + '.json');
}

if (mode === 'hold-lock') {
  const eventsFile = rest[0];
  const rounds = Number(rest[1]);
  const holdMs = Number(rest[2]);
  const deadline = Date.now() + 5000;
  for (let completed = 0; completed < rounds; completed += 1) {
    const remaining = deadline - Date.now();
    if (remaining <= 0) throw new Error('hold-lock deadline elapsed');
    const handle = await acquireLifecycleLock(config, {
      timeoutMs: remaining,
      pollMs: 2,
    });
    emit(eventsFile, { type: 'enter', token: handle.token, t: Date.now() });
    await Bun.sleep(holdMs);
    emit(eventsFile, { type: 'exit', token: handle.token, t: Date.now() });
    releaseLifecycleLock(handle);
  }
} else if (mode === 'stale-reclaim-lock') {
  const eventsFile = rest[0];
  const holdMs = Number(rest[1]);
  const handle = await acquireLifecycleLock(config, {
    timeoutMs: 5000,
    pollMs: 2,
  });
  emit(eventsFile, { type: 'enter', token: handle.token, t: Date.now() });
  const path = lockFilePath();
  const immediate = JSON.parse(readFileSync(path, 'utf8'));
  if (immediate.token !== handle.token) {
    throw new Error('Canonical lock token did not match handle after acquire');
  }
  await Bun.sleep(holdMs);
  const current = JSON.parse(readFileSync(path, 'utf8'));
  if (current.token !== handle.token) {
    emit(eventsFile, {
      type: 'evicted',
      token: handle.token,
      observed: current.token,
      t: Date.now(),
    });
    throw new Error('Live lock was evicted while held');
  }
  emit(eventsFile, { type: 'exit', token: handle.token, t: Date.now() });
  releaseLifecycleLock(handle);
  if (existsSync(path)) throw new Error('Lifecycle lock still exists after release');
} else if (mode === 'clear-lease-old') {
  const eventsFile = rest[0];
  const deadline = Date.now() + 5000;
  let cleared = false;
  while (Date.now() < deadline) {
    if (clearStaleLeaseIfToken(config, 'old-stale-token')) {
      cleared = true;
      break;
    }
    await Bun.sleep(1);
  }
  if (!cleared) throw new Error('Old stale lease was never cleared');
  emit(eventsFile, { type: 'cleared', t: Date.now() });
  let unexpected = 0;
  for (let i = 0; i < 40; i += 1) {
    if (clearStaleLeaseIfToken(config, 'old-stale-token')) unexpected += 1;
    if (clearStaleLease(config)) unexpected += 1;
    await Bun.sleep(1);
  }
  emit(eventsFile, { type: 'done', unexpected, t: Date.now() });
} else if (mode === 'acquire-new-lease') {
  const eventsFile = rest[0];
  const signalsDir = rest[1];
  const deadline = Date.now() + 5000;
  let handle = null;
  while (handle === null) {
    try {
      handle = acquireLease(config, 'new-holder');
    } catch (error) {
      if (!(error instanceof TestEnvError)) throw error;
      if (Date.now() >= deadline) throw error;
      await Bun.sleep(2);
    }
  }
  emit(eventsFile, { type: 'acquired', token: handle.token, t: Date.now() });
  writeMarker(join(signalsDir, 'lease-acquired'), handle.token);
  await waitForFile(join(signalsDir, 'release-new-lease'), 4000);
  const current = readLease(config);
  if (current === null || current.token !== handle.token) {
    throw new Error('New lease was cleared or replaced while held');
  }
  if (!releaseLease(handle)) throw new Error('Own lease release returned false');
  emit(eventsFile, { type: 'released', token: handle.token, t: Date.now() });
} else if (mode === 'hammer-old-lease') {
  const eventsFile = rest[0];
  const before = readLease(config);
  if (before === null) throw new Error('Expected an active lease during hammer');
  let unexpected = 0;
  for (let i = 0; i < 20; i += 1) {
    if (clearStaleLease(config)) unexpected += 1;
    if (clearStaleLeaseIfToken(config, 'old-stale-token')) unexpected += 1;
    if (
      releaseLease({
        slot: config.slot,
        token: 'old-stale-token',
        path: leaseFilePath(),
        owner: { pid: 1, startTime: '' },
        release: () => false,
      })
    ) {
      unexpected += 1;
    }
  }
  const after = readLease(config);
  emit(eventsFile, {
    type: 'done',
    before: before.token,
    after: after === null ? null : after.token,
    unexpected,
    t: Date.now(),
  });
} else if (mode === 'old-lock-handle') {
  const signalsDir = rest[0];
  const handle = await acquireLifecycleLock(config, {
    timeoutMs: 4000,
    pollMs: 2,
  });
  writeMarker(
    join(signalsDir, 'old-acquired.json'),
    JSON.stringify({ token: handle.token }),
  );
  await waitForFile(join(signalsDir, 'release-old'), 4000);
  releaseLifecycleLock(handle);
  writeMarker(join(signalsDir, 'old-released'), '1');
  await waitForFile(join(signalsDir, 'attempt-old-release'), 4000);
  releaseLifecycleLock(handle);
  releaseLifecycleLock(handle);
  writeMarker(join(signalsDir, 'old-release-attempted'), '1');
} else {
  throw new Error('Unknown worker mode ' + mode);
}
`;

interface WorkerSpec {
  mode: string;
  stateRoot: string;
  worktree: string;
  dir: string;
  args: string[];
}

interface WorkerResult {
  code: number;
  stdout: string;
  stderr: string;
}

interface WorkerEvent {
  type: string;
  t: number;
  token: string;
  unexpected: number;
  before: string;
  after: string | null;
  observed: string;
}

interface TestEnvPaths {
  root: string;
  stateRoot: string;
  worktree: string;
  signalsDir: string;
  scriptPath: string;
  config: TestEnvConfig;
}

const roots: string[] = [];
const spawned: Subprocess[] = [];

function makePaths(): TestEnvPaths {
  const root = mkdtempSync(join(tmpdir(), 'iserve-testenv-concurrency-'));
  const stateRoot = join(root, 'state');
  const worktree = join(root, 'worktree');
  const signalsDir = join(root, 'signals');
  mkdirSync(stateRoot, { recursive: true, mode: 0o700 });
  mkdirSync(worktree, { recursive: true });
  mkdirSync(signalsDir, { recursive: true });
  const scriptPath = join(root, 'worker.ts');
  writeFileSync(scriptPath, WORKER_SOURCE);
  roots.push(root);
  return {
    root,
    stateRoot,
    worktree,
    signalsDir,
    scriptPath,
    config: resolveConfig(worktree, { ISE_TEST_ENV_STATE_ROOT: stateRoot }),
  };
}

function spawnWorker(
  paths: TestEnvPaths,
  spec: Omit<WorkerSpec, 'stateRoot' | 'worktree' | 'dir'>,
): Subprocess {
  const fullSpec: WorkerSpec = {
    ...spec,
    stateRoot: paths.stateRoot,
    worktree: paths.worktree,
    dir: paths.root,
  };
  const proc = Bun.spawn([process.execPath, paths.scriptPath], {
    env: { ...process.env, WORKER_SPEC: JSON.stringify(fullSpec) },
    stdout: 'pipe',
    stderr: 'pipe',
    timeout: 6000,
    killSignal: 'SIGKILL',
  });
  spawned.push(proc);
  return proc;
}

async function collect(proc: Subprocess): Promise<WorkerResult> {
  const stdoutPromise =
    proc.stdout instanceof ReadableStream
      ? new Response(proc.stdout).text()
      : Promise.resolve('');
  const stderrPromise =
    proc.stderr instanceof ReadableStream
      ? new Response(proc.stderr).text()
      : Promise.resolve('');
  const code = await proc.exited;
  const [stdout, stderr] = await Promise.all([stdoutPromise, stderrPromise]);
  return { code, stdout, stderr };
}

function expectWorkerSuccess(result: WorkerResult): void {
  if (result.code !== 0) {
    throw new Error(
      `Worker exited with code ${result.code}: ${result.stderr || result.stdout}`,
    );
  }
}

function readEvents(path: string): WorkerEvent[] {
  return readFileSync(path, 'utf8')
    .split('\n')
    .filter((line) => line.trim() !== '')
    .map((line) => JSON.parse(line) as WorkerEvent);
}

async function waitForFile(path: string, timeoutMs = 5000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!existsSync(path)) {
    if (Date.now() >= deadline) {
      throw new Error(`Timed out waiting for ${path}`);
    }
    await Bun.sleep(2);
  }
}

async function deadPid(): Promise<number> {
  const child = Bun.spawn([process.execPath, '-e', ''], {
    stdout: 'ignore',
    stderr: 'ignore',
  });
  const pid = child.pid;
  await child.exited;
  return pid;
}

function writeStaleLifecycleLock(config: TestEnvConfig, pid: number): void {
  const path = lifecycleLockPath(config);
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  writeFileSync(
    path,
    `${JSON.stringify(
      {
        token: 'stale-lock-token',
        pid,
        startTime: 'definitely-not-a-live-start-time',
        acquiredAt: new Date().toISOString(),
      },
      null,
      2,
    )}\n`,
  );
}

function writeStaleLease(config: TestEnvConfig, pid: number): void {
  const path = leasePath(config);
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  writeFileSync(
    path,
    `${JSON.stringify(
      {
        schemaVersion: TEST_ENV_SCHEMA_VERSION,
        slot: config.slot,
        token: 'old-stale-token',
        purpose: 'stale-holder',
        acquiredAt: new Date().toISOString(),
        pid,
        startTime: 'definitely-not-a-live-start-time',
      },
      null,
      2,
    )}\n`,
  );
}

function assertNonOverlapping(
  intervals: Array<{ token: string; enter: number; exit: number }>,
): void {
  expect(intervals.every((interval) => interval.exit >= interval.enter)).toBe(
    true,
  );
  const sorted = [...intervals].sort((a, b) => a.enter - b.enter);
  for (let index = 1; index < sorted.length; index += 1) {
    expect(sorted[index].enter).toBeGreaterThanOrEqual(sorted[index - 1].exit);
  }
}

afterEach(async () => {
  for (const proc of spawned.splice(0)) {
    if (proc.exitCode === null) {
      try {
        proc.kill('SIGKILL');
      } catch {
        // Process already exited.
      }
    }
    try {
      await proc.exited;
    } catch {
      // Ignore exit wait errors during cleanup.
    }
  }
  while (roots.length > 0) {
    rmSync(roots.pop() as string, { recursive: true, force: true });
  }
});

describe('cross-process test-env locking', () => {
  test('independent processes never hold the lifecycle lock at the same time', async () => {
    const paths = makePaths();
    const workerCount = 3;
    const rounds = 2;
    const runs = Array.from({ length: workerCount }, (_, index) => {
      const eventsFile = join(paths.root, `hold-${index}.jsonl`);
      const proc = spawnWorker(paths, {
        mode: 'hold-lock',
        args: [eventsFile, String(rounds), '15'],
      });
      return { proc, eventsFile };
    });
    const results = await Promise.all(runs.map((run) => collect(run.proc)));
    for (const result of results) expectWorkerSuccess(result);

    const intervals: Array<{
      token: string;
      enter: number;
      exit: number;
    }> = [];
    for (const run of runs) {
      const events = readEvents(run.eventsFile);
      const enters = events.filter((event) => event.type === 'enter');
      const exits = events.filter((event) => event.type === 'exit');
      expect(enters).toHaveLength(rounds);
      expect(exits).toHaveLength(rounds);
      for (let round = 0; round < rounds; round += 1) {
        const enter = enters[round];
        const exit = exits[round];
        if (!enter || !exit) throw new Error('Missing enter/exit event');
        expect(enter.token).toBe(exit.token);
        intervals.push({
          token: enter.token,
          enter: enter.t,
          exit: exit.t,
        });
        if (round + 1 < rounds) {
          const nextEnter = enters[round + 1];
          if (!nextEnter) throw new Error('Missing next enter event');
          expect(nextEnter.t).toBeGreaterThanOrEqual(exit.t);
        }
      }
    }
    assertNonOverlapping(intervals);
    expect(new Set(intervals.map((interval) => interval.token)).size).toBe(
      intervals.length,
    );
  }, 10_000);

  test('concurrent stale-lock reclamation keeps exactly one holder per round', async () => {
    const paths = makePaths();
    const pid = await deadPid();
    const contenders = 3;
    for (let round = 0; round < 2; round += 1) {
      writeStaleLifecycleLock(paths.config, pid);
      const runs = Array.from({ length: contenders }, (_, index) => {
        const eventsFile = join(paths.root, `reclaim-${round}-${index}.jsonl`);
        const proc = spawnWorker(paths, {
          mode: 'stale-reclaim-lock',
          args: [eventsFile, '25'],
        });
        return { proc, eventsFile };
      });
      const results = await Promise.all(runs.map((run) => collect(run.proc)));
      for (const result of results) expectWorkerSuccess(result);

      const intervals: Array<{
        token: string;
        enter: number;
        exit: number;
      }> = [];
      for (const run of runs) {
        const events = readEvents(run.eventsFile);
        expect(events.filter((event) => event.type === 'evicted')).toHaveLength(
          0,
        );
        const enter = events.find((event) => event.type === 'enter');
        const exit = events.find((event) => event.type === 'exit');
        if (!enter || !exit) throw new Error('Missing enter/exit event');
        expect(enter.token).not.toBe('stale-lock-token');
        intervals.push({
          token: enter.token,
          enter: enter.t,
          exit: exit.t,
        });
      }
      assertNonOverlapping(intervals);
      expect(new Set(intervals.map((interval) => interval.token)).size).toBe(
        contenders,
      );
      expect(existsSync(lifecycleLockPath(paths.config))).toBe(false);
    }
  }, 10_000);

  test('stale lease clear CAS cannot clear a newer lease', async () => {
    const paths = makePaths();
    const pid = await deadPid();
    writeStaleLease(paths.config, pid);

    const clearerEvents = join(paths.root, 'clearer.jsonl');
    const holderEvents = join(paths.root, 'holder.jsonl');
    const clearer = spawnWorker(paths, {
      mode: 'clear-lease-old',
      args: [clearerEvents],
    });
    const holder = spawnWorker(paths, {
      mode: 'acquire-new-lease',
      args: [holderEvents, paths.signalsDir],
    });
    await waitForFile(join(paths.signalsDir, 'lease-acquired'));
    const newerToken = readFileSync(
      join(paths.signalsDir, 'lease-acquired'),
      'utf8',
    );
    expect(readLease(paths.config)?.token).toBe(newerToken);
    expect(clearStaleLease(paths.config)).toBe(false);
    expect(readLease(paths.config)?.token).toBe(newerToken);

    const hammerEvents = join(paths.root, 'hammer.jsonl');
    const hammer = spawnWorker(paths, {
      mode: 'hammer-old-lease',
      args: [hammerEvents],
    });
    const hammerResult = await collect(hammer);
    expectWorkerSuccess(hammerResult);
    const hammerDone = readEvents(hammerEvents).find(
      (event) => event.type === 'done',
    );
    if (!hammerDone) throw new Error('Missing hammer done event');
    expect(hammerDone.before).toBe(newerToken);
    expect(hammerDone.after).toBe(newerToken);
    expect(hammerDone.unexpected).toBe(0);
    expect(readLease(paths.config)?.token).toBe(newerToken);

    writeFileSync(join(paths.signalsDir, 'release-new-lease'), '1');
    const [holderResult, clearerResult] = await Promise.all([
      collect(holder),
      collect(clearer),
    ]);
    expectWorkerSuccess(holderResult);
    expectWorkerSuccess(clearerResult);
    const clearerDone = readEvents(clearerEvents).find(
      (event) => event.type === 'done',
    );
    if (!clearerDone) throw new Error('Missing clearer done event');
    expect(clearerDone.unexpected).toBe(0);
    expect(readLease(paths.config)).toBeNull();
  }, 10_000);

  test('cross-process old lock handle cannot release a newer lock', async () => {
    const paths = makePaths();
    const oldWorker = spawnWorker(paths, {
      mode: 'old-lock-handle',
      args: [paths.signalsDir],
    });
    await waitForFile(join(paths.signalsDir, 'old-acquired.json'));
    const oldRecord = JSON.parse(
      readFileSync(join(paths.signalsDir, 'old-acquired.json'), 'utf8'),
    ) as { token: string };

    writeFileSync(join(paths.signalsDir, 'release-old'), '1');
    await waitForFile(join(paths.signalsDir, 'old-released'));
    expect(existsSync(lifecycleLockPath(paths.config))).toBe(false);

    const newer = await acquireLifecycleLock(paths.config, {
      timeoutMs: 1000,
      pollMs: 5,
    });
    writeFileSync(join(paths.signalsDir, 'attempt-old-release'), '1');
    const result = await collect(oldWorker);
    expectWorkerSuccess(result);
    expect(existsSync(join(paths.signalsDir, 'old-release-attempted'))).toBe(
      true,
    );

    const current = JSON.parse(
      readFileSync(lifecycleLockPath(paths.config), 'utf8'),
    ) as { token: string };
    expect(current.token).toBe(newer.token);
    expect(current.token).not.toBe(oldRecord.token);
    releaseLifecycleLock(newer);
    expect(existsSync(lifecycleLockPath(paths.config))).toBe(false);
  }, 10_000);
});
