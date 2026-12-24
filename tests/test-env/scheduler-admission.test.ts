import { afterEach, describe, expect, test } from 'bun:test';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { acquireFileLock } from '../../scripts/test-env/flock';
import {
  acquire,
  fixedAdmissionRoot,
  parseSchedulerMarkerProcesses,
  resolveAdmissionRoot,
  SCHEDULER_ADAPTIVE_MAX_WORKERS,
  SCHEDULER_MARKER_ENV,
  SCHEDULER_MAX_WEIGHT,
  SCHEDULER_MAX_WORKERS,
  SCHEDULER_NORMAL_MAX_WORKERS,
  SCHEDULER_OPERATIVE_MAX_WEIGHT,
  SCHEDULER_OPERATIVE_MAX_WORKERS,
  SCHEDULER_PRESSURE_MAX_WORKERS,
  setAdmissionHooksForTests,
  type AdmissionHooks,
  type RunnerActivity,
} from '../../scripts/test/scheduler/admission';
import {
  classifyHostPressure,
  SCHEDULER_PRESSURE_LOAD_PER_CPU,
  type HostPressure,
} from '../../scripts/test/scheduler/pressure';
import type { Job, Options } from '../../scripts/test/scheduler/types';
import type { ProcessIdentity } from '../../scripts/test-env/types';

const roots: string[] = [];
const OWNER: ProcessIdentity = { pid: 4242, startTime: 'owner-start' };

interface TestHarness {
  root: string;
  now: number;
  alive: Map<number, string>;
  scanPids: number[];
  scanError: Error | null;
  runnerState: RunnerActivity;
  pressure: HostPressure;
  env: Record<string, string | undefined>;
  install: (overrides?: Partial<AdmissionHooks>) => void;
}

function createHarness(): TestHarness {
  const root = mkdtempSync(join(tmpdir(), 'iserve-scheduler-admission-'));
  roots.push(root);
  mkdirSync(join(root, 'leases'), { recursive: true, mode: 0o700 });
  mkdirSync(join(root, 'events'), { recursive: true, mode: 0o700 });
  const harness: TestHarness = {
    root,
    now: 1_000,
    alive: new Map([[4242, 'owner-start']]),
    scanPids: [],
    scanError: null,
    runnerState: 'inactive',
    pressure: { level: 'healthy', reason: 'test healthy' },
    env: {},
    install: () => {},
  };
  harness.install = (overrides: Partial<AdmissionHooks> = {}) => {
    setAdmissionHooksForTests({
      root,
      env: harness.env,
      now: () => harness.now,
      sleep: async (ms, signal) => {
        if (signal.aborted) {
          const error = new Error('Scheduler admission aborted');
          error.name = 'AbortError';
          throw error;
        }
        harness.now += ms;
      },
      currentProcessIdentity: () => OWNER,
      isProcessAlive: (identity) =>
        harness.alive.get(identity.pid) === identity.startTime,
      getProcessStartTime: (pid) => harness.alive.get(pid) ?? null,
      scanMarker: () => {
        if (harness.scanError !== null) throw harness.scanError;
        return [...harness.scanPids];
      },
      runnerActive: () => harness.runnerState,
      isFenceHeld: () => false,
      samplePressure: () => harness.pressure,
      ...overrides,
    });
  };
  harness.install();
  return harness;
}

function fastJob(id: string, overrides: Partial<Job> = {}): Job {
  return {
    id,
    files: [`tests/${id}.test.ts`],
    backend: 'fast',
    weight: 1,
    workers: 1,
    scopes: [],
    needsSlot: false,
    garage: false,
    realtime: false,
    ...overrides,
  };
}

function suiteJob(id: string, overrides: Partial<Job> = {}): Job {
  return {
    id,
    files: [`tests/${id}.test.ts`],
    backend: 'unit',
    weight: 1,
    workers: 1,
    scopes: [],
    needsSlot: true,
    garage: false,
    realtime: false,
    ...overrides,
  };
}

function options(overrides: Partial<Options> = {}): Options {
  return { maxWorkers: 2, waitTimeout: 1_000, ...overrides };
}

function signal(): AbortSignal {
  return new AbortController().signal;
}

async function captureRejection(promise: Promise<unknown>): Promise<Error> {
  try {
    await promise;
  } catch (error) {
    return error instanceof Error ? error : new Error(String(error));
  }
  throw new Error('Expected scheduler admission to reject');
}

function leaseTokens(root: string): string[] {
  const dir = join(root, 'leases');
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((name) => name.endsWith('.json'))
    .sort();
}

function readLease(root: string, token: string): Record<string, unknown> {
  return JSON.parse(
    readFileSync(join(root, 'leases', `${token}.json`), 'utf8'),
  ) as Record<string, unknown>;
}

function queueEntries(root: string): unknown[] {
  const path = join(root, 'queue.json');
  if (!existsSync(path)) return [];
  const parsed = JSON.parse(readFileSync(path, 'utf8')) as {
    entries?: unknown[];
  };
  return parsed.entries ?? [];
}

function writeReservationFixture(
  root: string,
  overrides: Record<string, unknown> = {},
): string {
  const token =
    typeof overrides.token === 'string' ? overrides.token : 'dead-token';
  const record = {
    schemaVersion: 1,
    token,
    marker: token,
    owner: { pid: 900, startTime: 'dead-owner' },
    state: 'spawning',
    child: null,
    jobId: `job-${token}`,
    files: ['tests/fixture.test.ts'],
    backend: 'unit',
    weight: 1,
    workers: 1,
    scopes: ['slot:t1'],
    slot: 't1',
    createdAt: '2026-12-22T00:00:00.000Z',
    updatedAt: '2026-12-22T00:00:00.000Z',
    ...overrides,
  };
  mkdirSync(join(root, 'leases'), { recursive: true, mode: 0o700 });
  writeFileSync(
    join(root, 'leases', `${token}.json`),
    `${JSON.stringify(record, null, 2)}\n`,
    { mode: 0o600 },
  );
  return token;
}

function manualSleepController(): {
  sleepers: Array<() => void>;
  sleep: (ms: number, signal: AbortSignal) => Promise<void>;
} {
  const sleepers: Array<() => void> = [];
  return {
    sleepers,
    sleep: (_ms, abortSignal) => {
      const { promise, resolve, reject } = Promise.withResolvers<void>();
      if (abortSignal.aborted) {
        const error = new Error('Scheduler admission aborted');
        error.name = 'AbortError';
        reject(error);
        return promise;
      }
      const onAbort = (): void => {
        const error = new Error('Scheduler admission aborted');
        error.name = 'AbortError';
        reject(error);
      };
      abortSignal.addEventListener('abort', onAbort, { once: true });
      sleepers.push(() => {
        abortSignal.removeEventListener('abort', onAbort);
        resolve();
      });
      return promise;
    },
  };
}

afterEach(() => {
  setAdmissionHooksForTests(null);
  while (roots.length > 0) {
    rmSync(roots.pop() as string, { recursive: true, force: true });
  }
});

describe('scheduler admission root', () => {
  test('fixed root ignores HOME and test-env state overrides', () => {
    const previousHome = process.env.HOME;
    const previousState = process.env.ISE_TEST_ENV_STATE_ROOT;
    const fakeHome = mkdtempSync(join(tmpdir(), 'iserve-fake-home-'));
    const fakeState = mkdtempSync(join(tmpdir(), 'iserve-fake-state-'));
    roots.push(fakeHome, fakeState);
    process.env.HOME = fakeHome;
    process.env.ISE_TEST_ENV_STATE_ROOT = fakeState;
    try {
      const root = fixedAdmissionRoot();
      expect(
        root.endsWith(
          join('.local', 'state', 'i-serve-test-env', 'scheduler', 'v1'),
        ),
      ).toBe(true);
      expect(root.startsWith(fakeHome)).toBe(false);
      expect(root.includes(fakeState)).toBe(false);
      const harness = createHarness();
      harness.install();
      expect(resolveAdmissionRoot()).toBe(harness.root);
    } finally {
      if (previousHome === undefined) delete process.env.HOME;
      else process.env.HOME = previousHome;
      if (previousState === undefined) {
        delete process.env.ISE_TEST_ENV_STATE_ROOT;
      } else {
        process.env.ISE_TEST_ENV_STATE_ROOT = previousState;
      }
    }
  });

  test('rejects symlinked admission root directories', async () => {
    const harness = createHarness();
    const linkParent = mkdtempSync(join(tmpdir(), 'iserve-scheduler-link-'));
    roots.push(linkParent);
    const link = join(linkParent, 'admission');
    symlinkSync(harness.root, link, 'dir');
    harness.install({ root: link });
    const error = await captureRejection(
      acquire(fastJob('symlink-root'), [], options(), signal()),
    );
    expect(error.message).toMatch(/Scheduler admission directory.*regular/);
  });
});

describe('scheduler admission validation and limits', () => {
  test('rejects invalid options, jobs and nested scheduler markers', async () => {
    const harness = createHarness();
    const fast = fastJob('fast');
    expect(
      (
        await captureRejection(
          acquire(fast, [], options({ maxWorkers: 0 }), signal()),
        )
      ).message,
    ).toMatch(/maxWorkers/);
    expect(
      (
        await captureRejection(
          acquire(fast, [], options({ maxWorkers: 25 }), signal()),
        )
      ).message,
    ).toMatch(/maxWorkers/);
    expect(
      (
        await captureRejection(
          acquire(fast, [], options({ waitTimeout: 0 }), signal()),
        )
      ).message,
    ).toMatch(/waitTimeout/);
    expect(
      (
        await captureRejection(
          acquire(fast, [], options({ waitTimeout: 3_600_001 }), signal()),
        )
      ).message,
    ).toMatch(/waitTimeout/);
    expect(
      (
        await captureRejection(
          acquire(
            fastJob('bad-weight', { weight: 25 }),
            [],
            options(),
            signal(),
          ),
        )
      ).message,
    ).toMatch(/weight/);
    expect(
      (
        await captureRejection(
          acquire(
            fastJob('bad-slot', { needsSlot: true }),
            [],
            options(),
            signal(),
          ),
        )
      ).message,
    ).toMatch(/slot/);
    harness.env[SCHEDULER_MARKER_ENV] = 'outer-token';
    expect(
      (await captureRejection(acquire(fast, [], options(), signal()))).message,
    ).toMatch(/Nested/);
    harness.env[SCHEDULER_MARKER_ENV] = undefined;
    harness.env.ISE_RUNNER_INVOCATION_MARKER = 'runner-token';
    const grant = await acquire(
      fast,
      [],
      options({ autoStart: false }),
      signal(),
    );
    await grant.release();
    expect(leaseTokens(harness.root)).toEqual([]);
  });

  test('enforces hard constants, operative worker cap and weight cap', async () => {
    expect(SCHEDULER_MAX_WORKERS).toBe(24);
    expect(SCHEDULER_MAX_WEIGHT).toBe(24);
    expect(SCHEDULER_NORMAL_MAX_WORKERS).toBe(2);
    expect(SCHEDULER_ADAPTIVE_MAX_WORKERS).toBe(4);
    expect(SCHEDULER_PRESSURE_MAX_WORKERS).toBe(1);
    expect(SCHEDULER_OPERATIVE_MAX_WORKERS).toBe(2);
    expect(SCHEDULER_OPERATIVE_MAX_WEIGHT).toBe(10);
    const harness = createHarness();
    const first = await acquire(
      fastJob('first'),
      [],
      options({ maxWorkers: 2 }),
      signal(),
    );
    const second = await acquire(
      fastJob('second'),
      [],
      options({ maxWorkers: 2 }),
      signal(),
    );
    const workerBusy = await captureRejection(
      acquire(
        fastJob('third'),
        [],
        options({ maxWorkers: 2, waitTimeout: 100 }),
        signal(),
      ),
    );
    expect(workerBusy.message).toMatch(/Scheduler busy|capacity/);
    expect(leaseTokens(harness.root)).toHaveLength(2);
    await first.release();
    await second.release();
    const single = await acquire(
      fastJob('single'),
      [],
      options({ maxWorkers: 1 }),
      signal(),
    );
    const loweredBusy = await captureRejection(
      acquire(
        fastJob('single-2'),
        [],
        options({ maxWorkers: 1, waitTimeout: 100 }),
        signal(),
      ),
    );
    expect(loweredBusy.message).toMatch(/Scheduler busy/);
    await single.release();
    const heavy = await acquire(
      fastJob('heavy', { weight: 10 }),
      [],
      options(),
      signal(),
    );
    const weightBusy = await captureRejection(
      acquire(fastJob('light'), [], options({ waitTimeout: 100 }), signal()),
    );
    expect(weightBusy.message).toMatch(/Scheduler busy|capacity/);
    await heavy.release();
  });

  test('lifts the adaptive ceiling to four workers only for explicit max-workers 4+', async () => {
    const harness = createHarness();
    const a = await acquire(
      fastJob('adaptive-a'),
      [],
      options({ maxWorkers: 4 }),
      signal(),
    );
    const b = await acquire(
      fastJob('adaptive-b'),
      [],
      options({ maxWorkers: 4 }),
      signal(),
    );
    const c = await acquire(
      fastJob('adaptive-c'),
      [],
      options({ maxWorkers: 4 }),
      signal(),
    );
    const d = await acquire(
      fastJob('adaptive-d'),
      [],
      options({ maxWorkers: 4 }),
      signal(),
    );
    expect(leaseTokens(harness.root)).toHaveLength(4);
    const fifth = await captureRejection(
      acquire(
        fastJob('adaptive-e'),
        [],
        options({ maxWorkers: 4, waitTimeout: 100 }),
        signal(),
      ),
    );
    expect(fifth.message).toMatch(/Scheduler busy|capacity/);
    await a.release();
    await b.release();
    await c.release();
    await d.release();
  });

  test('lowers admission to one worker under measured pressure and unknown probes', async () => {
    const harness = createHarness();
    harness.pressure = { level: 'pressured', reason: 'injected high load' };
    const pressuredFirst = await acquire(
      fastJob('pressured-1'),
      [],
      options({ maxWorkers: 24 }),
      signal(),
    );
    const pressuredBusy = await captureRejection(
      acquire(
        fastJob('pressured-2'),
        [],
        options({ maxWorkers: 24, waitTimeout: 100 }),
        signal(),
      ),
    );
    expect(pressuredBusy.message).toMatch(/Scheduler busy|capacity/);
    await pressuredFirst.release();

    harness.pressure = { level: 'healthy', reason: 'injected healthy' };
    const healthyA = await acquire(
      fastJob('healthy-a'),
      [],
      options({ maxWorkers: 4 }),
      signal(),
    );
    const healthyB = await acquire(
      fastJob('healthy-b'),
      [],
      options({ maxWorkers: 4 }),
      signal(),
    );
    harness.pressure = { level: 'pressured', reason: 'injected load spike' };
    const lowered = await captureRejection(
      acquire(
        fastJob('lowered-cap'),
        [],
        options({ maxWorkers: 24, waitTimeout: 100 }),
        signal(),
      ),
    );
    expect(lowered.message).toMatch(/Scheduler busy/);
    await healthyA.release();
    await healthyB.release();

    harness.pressure = { level: 'unknown', reason: 'probe unavailable' };
    const conservative = await acquire(
      fastJob('unknown-a'),
      [],
      options({ maxWorkers: 24 }),
      signal(),
    );
    const unknownBusy = await captureRejection(
      acquire(
        fastJob('unknown-b'),
        [],
        options({ maxWorkers: 24, waitTimeout: 100 }),
        signal(),
      ),
    );
    expect(unknownBusy.message).toMatch(/Scheduler busy/);
    await conservative.release();
    harness.pressure = { level: 'healthy', reason: 'test healthy' };
  });

  test('counts reservations across sessions toward hard 24/24 saturation', async () => {
    const harness = createHarness();
    const otherOwner: ProcessIdentity = {
      pid: 9000,
      startTime: 'other-session',
    };
    harness.alive.set(otherOwner.pid, otherOwner.startTime);
    for (let index = 0; index < SCHEDULER_MAX_WORKERS; index += 1) {
      writeReservationFixture(harness.root, {
        token: `other-session-${index}`,
        owner: otherOwner,
        jobId: `foreign-${index}`,
        backend: 'fast',
        weight: 1,
        workers: 1,
        scopes: [],
        slot: null,
      });
    }
    expect(leaseTokens(harness.root)).toHaveLength(24);
    const saturated = await captureRejection(
      acquire(
        fastJob('saturated'),
        [],
        options({ maxWorkers: 24, waitTimeout: 100 }),
        signal(),
      ),
    );
    expect(saturated.message).toMatch(/Scheduler busy|capacity/);
    expect(leaseTokens(harness.root)).toHaveLength(24);
  });

  test('samples host pressure outside the admission lock', async () => {
    const harness = createHarness();
    let samples = 0;
    harness.install({
      samplePressure: () => {
        const probe = acquireFileLock(join(harness.root, 'admission.lock'), {
          timeoutMs: 0,
          pollMs: 1,
        });
        probe.release();
        samples += 1;
        return { level: 'pressured', reason: 'injected outside lock' };
      },
    });
    const grant = await acquire(
      fastJob('outside-lock'),
      [],
      options({ maxWorkers: 24 }),
      signal(),
    );
    expect(samples).toBeGreaterThan(0);
    await grant.release();
  });

  test('scans recovery and release markers outside the admission lock', async () => {
    const harness = createHarness();
    writeReservationFixture(harness.root, {
      token: 'recovery-scan-dead',
      weight: 10,
      scopes: [],
      slot: null,
    });
    let scans = 0;
    harness.install({
      scanMarker: () => {
        const probe = acquireFileLock(join(harness.root, 'admission.lock'), {
          timeoutMs: 0,
          pollMs: 1,
        });
        probe.release();
        scans += 1;
        return [];
      },
    });
    const grant = await acquire(
      fastJob('after-recovery-scan'),
      [],
      options(),
      signal(),
    );
    expect(scans).toBeGreaterThan(0);
    await grant.release();
  });
});

describe('scheduler admission scopes and slots', () => {
  test('adds the granted slot scope and serializes only the same slot', async () => {
    const harness = createHarness();
    const fast = await acquire(fastJob('fast'), [], options(), signal());
    expect(fast.slot).toBeUndefined();
    await fast.release();
    const first = await acquire(suiteJob('first'), ['t1'], options(), signal());
    expect(first.slot).toBe('t1');
    const fields = readLease(harness.root, first.token);
    expect(fields.scopes as string[]).toContain('slot:t1');
    expect(fields.slot).toBe('t1');
    const blocked = await captureRejection(
      acquire(
        suiteJob('blocked'),
        ['t1'],
        options({ waitTimeout: 100 }),
        signal(),
      ),
    );
    expect(blocked.message).toMatch(/Scheduler busy|slot:t1/);
    const second = await acquire(
      suiteJob('second'),
      ['t1', 't2'],
      options(),
      signal(),
    );
    expect(second.slot).toBe('t2');
    const explicitMissing = await captureRejection(
      acquire(
        suiteJob('explicit'),
        ['t2'],
        options({ waitTimeout: 100, slot: 't1' }),
        signal(),
      ),
    );
    expect(explicitMissing.message).toMatch(/not ready/);
    const noSlot = await captureRejection(
      acquire(suiteJob('none'), [], options(), signal()),
    );
    expect(noSlot.message).toMatch(/No ready/);
    await first.release();
    await second.release();
  });

  test('fits a weight-10 realtime E2E alone and keeps E2E exclusive', async () => {
    const harness = createHarness();
    const realtime = await acquire(
      suiteJob('realtime-e2e', {
        backend: 'e2e',
        weight: 10,
        realtime: true,
      }),
      ['t1', 't2'],
      options(),
      signal(),
    );
    const fields = readLease(harness.root, realtime.token);
    expect(fields.weight).toBe(10);
    expect(fields.scopes as string[]).toContain('lane:e2e');
    const fastBusy = await captureRejection(
      acquire(
        fastJob('fast-overlap'),
        [],
        options({ waitTimeout: 100 }),
        signal(),
      ),
    );
    expect(fastBusy.message).toMatch(/Scheduler busy|capacity/);
    const e2eBusy = await captureRejection(
      acquire(
        suiteJob('e2e-overlap', { backend: 'e2e', weight: 8 }),
        ['t1', 't2'],
        options({ waitTimeout: 100 }),
        signal(),
      ),
    );
    expect(e2eBusy.message).toMatch(/Scheduler busy|lane:e2e/);
    await realtime.release();
  });

  test('enforces the global E2E lane, Docker lane and lifecycle exclusivity', async () => {
    const harness = createHarness();
    const e2e = await acquire(
      suiteJob('e2e-a', { backend: 'e2e' }),
      ['t1', 't2'],
      options(),
      signal(),
    );
    const e2eFields = readLease(harness.root, e2e.token);
    expect(e2eFields.scopes as string[]).toContain('lane:e2e');
    const e2eBusy = await captureRejection(
      acquire(
        suiteJob('e2e-b', { backend: 'e2e' }),
        ['t1', 't2'],
        options({ waitTimeout: 100 }),
        signal(),
      ),
    );
    expect(e2eBusy.message).toMatch(/Scheduler busy|lane:e2e/);
    await e2e.release();

    const garage = await acquire(
      suiteJob('garage-a', { garage: true }),
      ['t1'],
      options(),
      signal(),
    );
    expect(readLease(harness.root, garage.token).scopes as string[]).toContain(
      'host:docker',
    );
    const garageBusy = await captureRejection(
      acquire(
        suiteJob('garage-b', { garage: true }),
        ['t2'],
        options({ waitTimeout: 100 }),
        signal(),
      ),
    );
    expect(garageBusy.message).toMatch(/Scheduler busy|host:docker/);
    await garage.release();

    const lifecycle = await acquire(
      fastJob('lifecycle', { scopes: ['host:lifecycle'] }),
      [],
      options(),
      signal(),
    );
    const lifecycleBlocked = await captureRejection(
      acquire(
        fastJob('fast-blocked'),
        [],
        options({ waitTimeout: 100 }),
        signal(),
      ),
    );
    expect(lifecycleBlocked.message).toMatch(/Scheduler busy|lifecycle/);
    await lifecycle.release();
    const normal = await acquire(fastJob('normal'), [], options(), signal());
    const lifecycleBlockedByNormal = await captureRejection(
      acquire(
        fastJob('lifecycle-2', { scopes: ['host:lifecycle'] }),
        [],
        options({ waitTimeout: 100 }),
        signal(),
      ),
    );
    expect(lifecycleBlockedByNormal.message).toMatch(
      /Scheduler busy|lifecycle/,
    );
    await normal.release();
  });
});

describe('scheduler admission durable state and release proof', () => {
  test('persists spawning before return and records running child identity', async () => {
    const harness = createHarness();
    const child: ProcessIdentity = { pid: 5555, startTime: 'child-start' };
    const grant = await acquire(fastJob('child'), [], options(), signal());
    const spawning = readLease(harness.root, grant.token);
    expect(spawning.state).toBe('spawning');
    expect(spawning.marker).toBe(grant.token);
    expect(spawning.child).toBeNull();
    harness.alive.set(child.pid, child.startTime);
    await grant.running(child.pid);
    const running = readLease(harness.root, grant.token);
    expect(running.state).toBe('running');
    expect(running.child).toEqual(child);
    await grant.running(child.pid);
    expect((await captureRejection(grant.running(5556))).message).toMatch(
      /another child/,
    );
    expect((await captureRejection(grant.release())).message).toMatch(
      /survivors|alive/,
    );
    expect(
      existsSync(join(harness.root, 'leases', `${grant.token}.json`)),
    ).toBe(true);
    harness.alive.delete(child.pid);
    await grant.release();
    expect(
      existsSync(join(harness.root, 'leases', `${grant.token}.fence`)),
    ).toBe(false);
    expect(
      existsSync(join(harness.root, 'leases', `${grant.token}.json`)),
    ).toBe(false);
  });

  test('release refuses a reservation whose exact token no longer matches', async () => {
    const harness = createHarness();
    const grant = await acquire(
      fastJob('exact-token'),
      [],
      options(),
      signal(),
    );
    const path = join(harness.root, 'leases', `${grant.token}.json`);
    const original = readLease(harness.root, grant.token);
    const wrongToken = JSON.stringify(
      { ...original, token: 'other-token', marker: 'other-token' },
      null,
      2,
    );
    writeFileSync(path, `${wrongToken}\n`, { mode: 0o600 });
    const tokenMismatch = await captureRejection(grant.release());
    expect(tokenMismatch.message).toMatch(/token does not match filename/);
    expect(existsSync(path)).toBe(true);

    const wrongMarker = JSON.stringify(
      { ...original, marker: 'other-marker' },
      null,
      2,
    );
    writeFileSync(path, `${wrongMarker}\n`, { mode: 0o600 });
    const markerMismatch = await captureRejection(grant.release());
    expect(markerMismatch.message).toMatch(/marker must exactly match token/);
    expect(existsSync(path)).toBe(true);

    writeFileSync(path, `${JSON.stringify(original, null, 2)}\n`, {
      mode: 0o600,
    });
    await grant.release();
    expect(existsSync(path)).toBe(false);
  });

  test('release refuses marker survivors, scanner failures and runner ownership', async () => {
    const harness = createHarness();
    const markerGrant = await acquire(
      fastJob('marker'),
      [],
      options(),
      signal(),
    );
    harness.scanPids = [7777];
    expect((await captureRejection(markerGrant.release())).message).toMatch(
      /survivors|marker/,
    );
    harness.scanPids = [];
    await markerGrant.release();

    const scanGrant = await acquire(fastJob('scan'), [], options(), signal());
    harness.scanError = new Error('ps unavailable');
    expect((await captureRejection(scanGrant.release())).message).toMatch(
      /Cannot verify/,
    );
    harness.scanError = null;
    await scanGrant.release();

    const slotGrant = await acquire(
      suiteJob('slot'),
      ['t1'],
      options(),
      signal(),
    );
    harness.runnerState = 'active';
    expect((await captureRejection(slotGrant.release())).message).toMatch(
      /survivors|runner ownership/,
    );
    harness.runnerState = 'unavailable';
    expect((await captureRejection(slotGrant.release())).message).toMatch(
      /survivors|runner ownership/,
    );
    harness.runnerState = 'inactive';
    await slotGrant.release();
  });

  test('recovers dead owners only with absent markers and inactive runner', async () => {
    const reclaimHarness = createHarness();
    writeReservationFixture(reclaimHarness.root, {
      token: 'slot-dead',
      scopes: ['slot:t1'],
      slot: 't1',
    });
    const replacement = await acquire(
      suiteJob('replacement'),
      ['t1'],
      options(),
      signal(),
    );
    expect(leaseTokens(reclaimHarness.root)).toEqual([
      `${replacement.token}.json`,
    ]);
    await replacement.release();

    const fastHarness = createHarness();
    writeReservationFixture(fastHarness.root, {
      token: 'fast-dead',
      backend: 'fast',
      weight: 8,
      scopes: [],
      slot: null,
    });
    const fastReplacement = await acquire(
      fastJob('fast-replacement'),
      [],
      options(),
      signal(),
    );
    expect(leaseTokens(fastHarness.root)).toEqual([
      `${fastReplacement.token}.json`,
    ]);
    await fastReplacement.release();

    const markerHarness = createHarness();
    writeReservationFixture(markerHarness.root, { token: 'marker-dead' });
    markerHarness.scanPids = [8888];
    expect(
      (
        await captureRejection(
          acquire(
            suiteJob('blocked'),
            ['t1'],
            options({ waitTimeout: 100 }),
            signal(),
          ),
        )
      ).message,
    ).toMatch(/Scheduler busy/);
    expect(
      existsSync(join(markerHarness.root, 'leases', 'marker-dead.json')),
    ).toBe(true);

    const scannerHarness = createHarness();
    writeReservationFixture(scannerHarness.root, {
      token: 'scanner-dead',
      weight: 10,
    });
    scannerHarness.scanError = new Error('scan unavailable');
    expect(
      (
        await captureRejection(
          acquire(
            fastJob('blocked-by-weight'),
            [],
            options({ waitTimeout: 100 }),
            signal(),
          ),
        )
      ).message,
    ).toMatch(/Scheduler busy/);
    expect(
      existsSync(join(scannerHarness.root, 'leases', 'scanner-dead.json')),
    ).toBe(true);

    const runnerHarness = createHarness();
    writeReservationFixture(runnerHarness.root, { token: 'runner-dead' });
    runnerHarness.runnerState = 'active';
    expect(
      (
        await captureRejection(
          acquire(
            suiteJob('blocked-runner'),
            ['t1'],
            options({ waitTimeout: 100 }),
            signal(),
          ),
        )
      ).message,
    ).toMatch(/Scheduler busy/);
    expect(
      existsSync(join(runnerHarness.root, 'leases', 'runner-dead.json')),
    ).toBe(true);

    const aliveOwnerHarness = createHarness();
    writeReservationFixture(aliveOwnerHarness.root, {
      token: 'owner-alive',
      owner: OWNER,
    });
    expect(
      (
        await captureRejection(
          acquire(
            suiteJob('blocked-owner'),
            ['t1'],
            options({ waitTimeout: 100 }),
            signal(),
          ),
        )
      ).message,
    ).toMatch(/Scheduler busy/);
    expect(
      existsSync(join(aliveOwnerHarness.root, 'leases', 'owner-alive.json')),
    ).toBe(true);

    const childHarness = createHarness();
    writeReservationFixture(childHarness.root, {
      token: 'child-dead',
      state: 'running',
      child: { pid: 6000, startTime: 'child-start' },
      weight: 10,
    });
    childHarness.alive.set(6000, 'child-start');
    expect(
      (
        await captureRejection(
          acquire(
            fastJob('blocked-child'),
            [],
            options({ waitTimeout: 100 }),
            signal(),
          ),
        )
      ).message,
    ).toMatch(/Scheduler busy/);
    expect(
      existsSync(join(childHarness.root, 'leases', 'child-dead.json')),
    ).toBe(true);
  });

  test('rejects null-slot reservations that still claim a slot scope', async () => {
    const harness = createHarness();
    harness.runnerState = 'active';
    writeReservationFixture(harness.root, {
      slot: null,
      scopes: ['slot:t1'],
    });
    const error = await captureRejection(
      acquire(fastJob('null-slot-scope'), [], options(), signal()),
    );
    expect(error.message).toMatch(/slot scope/);
    expect(existsSync(join(harness.root, 'leases', 'dead-token.json'))).toBe(
      true,
    );
  });

  test('fails closed on malformed reservation and queue state', async () => {
    const symlinkedLease = createHarness();
    const fakeTarget = mkdtempSync(join(tmpdir(), 'iserve-lease-target-'));
    roots.push(fakeTarget);
    symlinkSync(fakeTarget, join(symlinkedLease.root, 'leases', 'link.json'));
    expect(
      (
        await captureRejection(
          acquire(fastJob('symlink-lease'), [], options(), signal()),
        )
      ).message,
    ).toMatch(/regular file/);
    expect(existsSync(join(symlinkedLease.root, 'leases', 'link.json'))).toBe(
      true,
    );

    const mismatchedScope = createHarness();
    writeReservationFixture(mismatchedScope.root, {
      slot: 't1',
      scopes: ['slot:t1', 'slot:t2'],
    });
    expect(
      (
        await captureRejection(
          acquire(fastJob('mismatched-scope'), [], options(), signal()),
        )
      ).message,
    ).toMatch(/slot scope/);
    expect(
      existsSync(join(mismatchedScope.root, 'leases', 'dead-token.json')),
    ).toBe(true);

    const malformedLease = createHarness();
    writeFileSync(
      join(malformedLease.root, 'leases', 'bad.json'),
      '{not-json\n',
      { mode: 0o600 },
    );
    expect(
      (
        await captureRejection(
          acquire(fastJob('bad-lease'), [], options(), signal()),
        )
      ).message,
    ).toMatch(/Malformed JSON/);
    expect(existsSync(join(malformedLease.root, 'leases', 'bad.json'))).toBe(
      true,
    );

    const malformedQueue = createHarness();
    writeFileSync(join(malformedQueue.root, 'queue.json'), '{not-json\n', {
      mode: 0o600,
    });
    expect(
      (
        await captureRejection(
          acquire(fastJob('bad-queue'), [], options(), signal()),
        )
      ).message,
    ).toMatch(/Malformed JSON/);
    expect(readFileSync(join(malformedQueue.root, 'queue.json'), 'utf8')).toBe(
      '{not-json\n',
    );

    const wrongName = createHarness();
    writeReservationFixture(wrongName.root, { token: 'real-token' });
    writeFileSync(
      join(wrongName.root, 'leases', 'wrong.json'),
      readFileSync(join(wrongName.root, 'leases', 'real-token.json')),
      { mode: 0o600 },
    );
    rmSync(join(wrongName.root, 'leases', 'real-token.json'));
    expect(
      (
        await captureRejection(
          acquire(fastJob('bad-name'), [], options(), signal()),
        )
      ).message,
    ).toMatch(/filename does not match token/);
    expect(existsSync(join(wrongName.root, 'leases', 'wrong.json'))).toBe(true);
  });
});

describe('scheduler admission waiting and fairness', () => {
  test('bounds admission lock retries by the remaining wait deadline', async () => {
    const harness = createHarness();
    harness.install({ now: () => Date.now() });
    const lock = acquireFileLock(join(harness.root, 'admission.lock'), {
      timeoutMs: 0,
      pollMs: 1,
    });
    try {
      const started = Date.now();
      const busy = await captureRejection(
        acquire(
          fastJob('lock-busy'),
          [],
          options({ waitTimeout: 100 }),
          signal(),
        ),
      );
      expect(Date.now() - started).toBeLessThan(5_000);
      expect(busy.message).toMatch(/Scheduler busy|Timed out/);
    } finally {
      lock.release();
    }
  });

  test('refuses to grant or queue after the deadline expires during a lock wait', async () => {
    const harness = createHarness();
    let calls = 0;
    harness.install({
      now: () => {
        calls += 1;
        return calls <= 3 ? 1_000 : 1_200;
      },
    });
    const error = await captureRejection(
      acquire(
        fastJob('expired-lock'),
        [],
        options({ waitTimeout: 100 }),
        signal(),
      ),
    );
    expect(error.message).toMatch(/Scheduler busy/);
    expect(queueEntries(harness.root)).toHaveLength(0);
    expect(leaseTokens(harness.root)).toHaveLength(0);
  });

  test('removes timed-out and aborted waiters without holding permits', async () => {
    const harness = createHarness();
    const first = await acquire(fastJob('one'), [], options(), signal());
    const second = await acquire(fastJob('two'), [], options(), signal());
    const timeout = await captureRejection(
      acquire(fastJob('three'), [], options({ waitTimeout: 100 }), signal()),
    );
    expect(timeout.message).toMatch(/Scheduler busy/);
    expect(leaseTokens(harness.root)).toHaveLength(2);
    expect(queueEntries(harness.root)).toHaveLength(0);

    const preAborted = new AbortController();
    preAborted.abort();
    const aborted = await captureRejection(
      acquire(fastJob('four'), [], options(), preAborted.signal),
    );
    expect(aborted.name).toBe('AbortError');
    expect(queueEntries(harness.root)).toHaveLength(0);

    const liveAbort = new AbortController();
    harness.install({
      sleep: async () => {
        liveAbort.abort();
        const error = new Error('Scheduler admission aborted');
        error.name = 'AbortError';
        throw error;
      },
    });
    const abortedWhileWaiting = await captureRejection(
      acquire(fastJob('five'), [], options(), liveAbort.signal),
    );
    expect(abortedWhileWaiting.name).toBe('AbortError');
    expect(queueEntries(harness.root)).toHaveLength(0);
    harness.install();
    await first.release();
    await second.release();
  });

  test('does not head-of-line block disjoint work behind a blocked slot', async () => {
    const harness = createHarness();
    const slotGrant = await acquire(
      suiteJob('slot-holder'),
      ['t1'],
      options(),
      signal(),
    );
    const manual = manualSleepController();
    harness.install({ sleep: manual.sleep });
    const waitingSlot = acquire(
      suiteJob('slot-waiter'),
      ['t1'],
      options({ waitTimeout: 10_000 }),
      signal(),
    );
    expect(manual.sleepers).toHaveLength(1);
    const fastGrant = await acquire(
      fastJob('disjoint-fast'),
      [],
      options(),
      signal(),
    );
    expect(leaseTokens(harness.root)).toHaveLength(2);
    await slotGrant.release();
    const wakeWaiter = manual.sleepers.shift();
    if (wakeWaiter !== undefined) wakeWaiter();
    const slotWaitGrant = await waitingSlot;
    expect(slotWaitGrant.slot).toBe('t1');
    await fastGrant.release();
    expect(leaseTokens(harness.root)).toHaveLength(1);
    await slotWaitGrant.release();
  });

  test('reserves capacity for an older capacity-blocked request', async () => {
    const harness = createHarness();
    const manual = manualSleepController();
    harness.install({ sleep: manual.sleep });
    const live = await acquire(fastJob('live'), [], options(), signal());
    const heavy = acquire(
      fastJob('heavy', { weight: 10 }),
      [],
      options({ waitTimeout: 10_000 }),
      signal(),
    );
    harness.now += 5_001;
    const younger = acquire(
      fastJob('younger'),
      [],
      options({ waitTimeout: 10_000 }),
      signal(),
    );
    expect(manual.sleepers).toHaveLength(2);
    expect(leaseTokens(harness.root)).toHaveLength(1);
    await live.release();
    const wakeHeavy = manual.sleepers.shift();
    if (wakeHeavy !== undefined) wakeHeavy();
    const heavyGrant = await heavy;
    expect(readLease(harness.root, heavyGrant.token).weight).toBe(10);
    await heavyGrant.release();
    const wakeYounger = manual.sleepers.shift();
    if (wakeYounger !== undefined) wakeYounger();
    const youngerGrant = await younger;
    expect(leaseTokens(harness.root)).toContain(`${youngerGrant.token}.json`);
    await youngerGrant.release();
  });
});

describe('scheduler host pressure sampling', () => {
  test('avoids macOS free-memory false alarms and fails safe when probes are unavailable', () => {
    expect(
      classifyHostPressure({
        platform: 'darwin',
        loadPerCpu: 0.1,
        availableMemoryRatio: null,
        systemFreePercent: 24,
      }).level,
    ).toBe('pressured');
    expect(
      classifyHostPressure({
        platform: 'darwin',
        loadPerCpu: 0.1,
        availableMemoryRatio: 0.01,
      }).level,
    ).toBe('healthy');
    expect(
      classifyHostPressure({
        platform: 'linux',
        loadPerCpu: 0.1,
        availableMemoryRatio: 0.01,
      }).level,
    ).toBe('pressured');
    expect(
      classifyHostPressure({
        platform: 'linux',
        loadPerCpu: SCHEDULER_PRESSURE_LOAD_PER_CPU,
        availableMemoryRatio: 0.5,
      }).level,
    ).toBe('pressured');
    expect(
      classifyHostPressure({
        platform: 'linux',
        loadPerCpu: null,
        availableMemoryRatio: null,
      }).level,
    ).toBe('unknown');
  });
});

describe('scheduler marker scanner', () => {
  test('matches only the scheduler reservation env key', () => {
    const output = [
      '  111 bun run-fast.ts ISE_TEST_SCHEDULER_RESERVATION=token-abc FOO=1',
      '  222 bun run-fast.ts ISE_RUNNER_INVOCATION_MARKER=token-abc',
      '  333 bun run-suite.ts ISE_RUNNER_INVOCATION_MARKER=token-abc ISE_TEST_SCHEDULER_RESERVATION=other-token',
      '  444 bun run-fast.ts ISE_TEST_SCHEDULER_RESERVATION="token-abc"',
    ].join('\n');
    expect(parseSchedulerMarkerProcesses(output, 'token-abc')).toEqual([
      111, 444,
    ]);
    expect(parseSchedulerMarkerProcesses(output, 'other-token')).toEqual([333]);
    expect(() => parseSchedulerMarkerProcesses(output, 'bad token')).toThrow(
      /without whitespace/,
    );
  });
});
