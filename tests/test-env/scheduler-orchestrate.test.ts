import { afterEach, describe, expect, test } from 'bun:test';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { resolveConfig } from '../../scripts/test-env/config';
import { inspectSlot } from '../../scripts/test/scheduler/startup';
import { acquireLease, releaseLease } from '../../scripts/test-env/locking';
import {
  createMetadata,
  generateGeneration,
  leasePath,
  metadataPath,
  writeMetadata,
} from '../../scripts/test-env/metadata';
import {
  TEST_ENV_SCHEMA_VERSION,
  type LeaseHandle,
  type TestEnvConfig,
  type TestEnvMetadata,
} from '../../scripts/test-env/types';
import type { Grant } from '../../scripts/test/scheduler/admission';
import {
  SCHEDULER_RESERVATION_ENV,
  orchestrateJobs,
  type JobResult,
  type OrchestrateDeps,
  type RunSummary,
  type SignalSource,
  type SpawnedWorker,
  type WorkerSpawn,
} from '../../scripts/test/scheduler/orchestrate';
import type { Job, Options, Slot } from '../../scripts/test/scheduler/types';
import type { RunnerInterruptSignal } from '../../scripts/test/runner-shutdown';

const roots: string[] = [];
const REPO_ROOT = resolve(import.meta.dir, '../..');

afterEach(() => {
  while (roots.length > 0) {
    rmSync(roots.pop() as string, { recursive: true, force: true });
  }
});

function tempRoot(): string {
  const directory = mkdtempSync(
    join(tmpdir(), 'iserve-scheduler-orchestrate-'),
  );
  roots.push(directory);
  return directory;
}

function testJob(
  overrides: Partial<Job> & Pick<Job, 'id' | 'files' | 'backend'>,
): Job {
  return {
    weight: 1,
    workers: 1,
    scopes: [],
    needsSlot: overrides.backend !== 'fast',
    garage: false,
    realtime: false,
    ...overrides,
  };
}

function copySpawn(spec: WorkerSpawn): WorkerSpawn {
  return { ...spec, argv: [...spec.argv], env: { ...spec.env } };
}

function readSummary(runDir: string): RunSummary {
  return JSON.parse(
    readFileSync(join(runDir, 'summary.json'), 'utf8'),
  ) as RunSummary;
}

function createSignalSource(): {
  source: SignalSource;
  emit(signal: RunnerInterruptSignal): void;
  listenerCount(): number;
} {
  const listeners: Record<RunnerInterruptSignal, Set<() => void>> = {
    SIGINT: new Set(),
    SIGTERM: new Set(),
  };
  return {
    source: {
      on(signal, listener) {
        listeners[signal].add(listener);
      },
      off(signal, listener) {
        listeners[signal].delete(listener);
      },
    },
    emit(signal) {
      for (const listener of [...listeners[signal]]) listener();
    },
    listenerCount() {
      return listeners.SIGINT.size + listeners.SIGTERM.size;
    },
  };
}

interface FakeWorker extends SpawnedWorker {
  kills: Array<RunnerInterruptSignal | 'SIGKILL'>;
  exit(code?: number, signal?: string | null): void;
  rejectExit(error: unknown): void;
}

function createFakeWorker(options: {
  pid: number;
  exitCode?: number;
  ignore?: ReadonlyArray<RunnerInterruptSignal | 'SIGKILL'>;
}): FakeWorker {
  const { promise: exited, resolve, reject } = Promise.withResolvers<number>();
  const kills: Array<RunnerInterruptSignal | 'SIGKILL'> = [];
  let signalCode: string | null = null;
  let settled = false;
  const finish = (code: number, signal: string | null): void => {
    if (settled) return;
    settled = true;
    signalCode = signal;
    resolve(code);
  };
  return {
    pid: options.pid,
    exited,
    get signalCode() {
      return signalCode;
    },
    kill(signal) {
      kills.push(signal);
      if (options.ignore?.includes(signal) === true) return;
      finish(options.exitCode ?? 0, signal);
    },
    kills,
    exit(code = options.exitCode ?? 0, signal = null) {
      finish(code, signal);
    },
    rejectExit(error) {
      if (settled) return;
      settled = true;
      reject(error);
    },
  };
}

function basicOptions(overrides: Partial<Options> = {}): Options {
  return { maxWorkers: 2, waitTimeout: 1_000, ...overrides };
}

function slotConfig(stateRoot: string, slot: Slot): TestEnvConfig {
  return resolveConfig(REPO_ROOT, {
    ISE_TEST_ENV: slot,
    ISE_TEST_ENV_STATE_ROOT: stateRoot,
  });
}

function writeReadySlot(
  stateRoot: string,
  slot: Slot,
  mutateMetadata?: (metadata: TestEnvMetadata) => void,
): { config: TestEnvConfig; metadata: TestEnvMetadata } {
  const config = slotConfig(stateRoot, slot);
  const start = config.portRange.start;
  const metadata = createMetadata(config, generateGeneration(), {
    postgres: start + 1,
    garageS3: start + 2,
    garageAdmin: start + 3,
  });
  metadata.status = 'ready';
  mutateMetadata?.(metadata);
  writeMetadata(config, metadata);
  return { config, metadata };
}

describe('scheduler orchestration', () => {
  test('spawns each unit once with exact wrapper argv, slot env, unique logs and accounting', async () => {
    const root = tempRoot();
    const runDir = join(root, 'run');
    const jobs = [
      testJob({
        id: 'fast-batch',
        backend: 'fast',
        files: ['src/a.test.ts', 'src/b.test.ts'],
      }),
      testJob({
        id: 'unit-one',
        backend: 'unit',
        files: ['tests/unit.test.ts'],
        weight: 2,
      }),
      testJob({
        id: 'integration-two',
        backend: 'integration',
        files: ['tests/integration.test.ts'],
        weight: 2,
      }),
      testJob({
        id: 'e2e-serial',
        backend: 'e2e',
        files: ['e2e/a.spec.ts', 'e2e/b.spec.ts'],
        weight: 8,
      }),
    ];
    const options = basicOptions();
    const signals = createSignalSource();
    const events: string[] = [];
    const acquireCalls: Array<{
      jobId: string;
      slots: Slot[];
      options: Options;
      signal: AbortSignal;
    }> = [];
    const spawnSpecs: WorkerSpawn[] = [];
    const errors: string[] = [];
    const slotsById: Record<string, Slot> = {
      'unit-one': 't1',
      'integration-two': 't2',
      'e2e-serial': 't1',
    };
    const deps: OrchestrateDeps = {
      env: {
        PATH: '/usr/bin',
        DATABASE_URL: 'postgresql://secret@localhost/dev',
        TEST_DATABASE_URL: 'postgresql://secret@localhost/test',
        SMTP_HOST: '127.0.0.1',
        SMTP_PORT: '2525',
        ISE_RUNNER_INVOCATION_MARKER: 'stale-runner-marker',
      },
      runId: 'run-wrapper',
      runDirectory: () => runDir,
      signalSource: signals.source,
      readySlots: () => ['t2', 't1', 't1'],
      acquire: async (requestedJob, slots, receivedOptions, signal) => {
        acquireCalls.push({
          jobId: requestedJob.id,
          slots: [...slots],
          options: receivedOptions,
          signal,
        });
        events.push(`acquire:${requestedJob.id}`);
        const slot = requestedJob.needsSlot
          ? slotsById[requestedJob.id]
          : undefined;
        return {
          token: `token-${requestedJob.id}`,
          ...(slot !== undefined ? { slot } : {}),
          async running(pid) {
            events.push(`running:${requestedJob.id}:${pid}`);
          },
          async release() {
            events.push(`release:${requestedJob.id}`);
          },
        };
      },
      spawn: (spec) => {
        spawnSpecs.push(copySpawn(spec));
        events.push(`spawn:${spec.jobId}`);
        const worker = createFakeWorker({ pid: 5_000 + spawnSpecs.length });
        worker.exit(0);
        return worker;
      },
      log: () => {},
      error: (line) => errors.push(line),
    };

    const code = await orchestrateJobs(jobs, options, deps);

    expect(code).toBe(0);
    expect(errors).toEqual([]);
    expect(signals.listenerCount()).toBe(0);
    expect(acquireCalls).toHaveLength(jobs.length);
    for (const call of acquireCalls) {
      expect(call.options).toBe(options);
      expect(call.signal).toBeInstanceOf(AbortSignal);
      const requested = jobs.find((candidate) => candidate.id === call.jobId);
      if (requested?.backend === 'fast') {
        expect(call.slots).toEqual([]);
      } else {
        expect(call.slots).toEqual(['t1', 't2']);
      }
    }

    expect(spawnSpecs).toHaveLength(jobs.length);
    const fast = spawnSpecs.find((spec) => spec.jobId === 'fast-batch');
    const unit = spawnSpecs.find((spec) => spec.jobId === 'unit-one');
    const integration = spawnSpecs.find(
      (spec) => spec.jobId === 'integration-two',
    );
    const e2e = spawnSpecs.find((spec) => spec.jobId === 'e2e-serial');
    expect(fast?.argv).toEqual([
      'bun',
      'scripts/test/run-fast.ts',
      '--',
      'src/a.test.ts',
      'src/b.test.ts',
    ]);
    expect(unit?.argv).toEqual([
      'bun',
      'scripts/test/run-suite.ts',
      'unit',
      '--',
      'tests/unit.test.ts',
    ]);
    expect(integration?.argv).toEqual([
      'bun',
      'scripts/test/run-suite.ts',
      'integration',
      '--',
      'tests/integration.test.ts',
    ]);
    expect(e2e?.argv).toEqual([
      'bun',
      'scripts/test/run-suite.ts',
      'e2e',
      '--',
      'e2e/a.spec.ts',
      'e2e/b.spec.ts',
    ]);

    expect(fast?.env.ISE_TEST_ENV).toBeUndefined();
    expect(fast?.env.DATABASE_URL).toBeUndefined();
    expect(fast?.env.TEST_DATABASE_URL).toBeUndefined();
    expect(fast?.env.SMTP_HOST).toBeUndefined();
    expect(fast?.env.SMTP_PORT).toBeUndefined();
    expect(fast?.env.ISE_RUNNER_INVOCATION_MARKER).toBeUndefined();
    expect(fast?.env[SCHEDULER_RESERVATION_ENV]).toBe('token-fast-batch');

    for (const [spec, slot] of [
      [unit, 't1'],
      [integration, 't2'],
      [e2e, 't1'],
    ] as const) {
      expect(spec?.env.ISE_TEST_ENV).toBe(slot);
      expect(spec?.env.ISE_RUNNER_INVOCATION_MARKER).toBeUndefined();
      expect(spec?.env[SCHEDULER_RESERVATION_ENV]).toBe(`token-${spec?.jobId}`);
    }

    const stdoutPaths = spawnSpecs.map((spec) => spec.stdoutPath);
    const stderrPaths = spawnSpecs.map((spec) => spec.stderrPath);
    expect(new Set(stdoutPaths).size).toBe(jobs.length);
    expect(new Set(stderrPaths).size).toBe(jobs.length);
    expect(new Set([...stdoutPaths, ...stderrPaths]).size).toBe(
      jobs.length * 2,
    );
    for (const path of [...stdoutPaths, ...stderrPaths]) {
      expect(path.startsWith(`${runDir}/`)).toBe(true);
    }

    for (const requested of jobs) {
      const acquireAt = events.indexOf(`acquire:${requested.id}`);
      const spawnAt = events.indexOf(`spawn:${requested.id}`);
      const runningAt = events.findIndex((event) =>
        event.startsWith(`running:${requested.id}:`),
      );
      const releaseAt = events.indexOf(`release:${requested.id}`);
      expect(acquireAt).toBeGreaterThanOrEqual(0);
      expect(spawnAt).toBeGreaterThan(acquireAt);
      expect(runningAt).toBeGreaterThan(spawnAt);
      expect(releaseAt).toBeGreaterThan(runningAt);
    }

    const summary = readSummary(runDir);
    expect(summary.runId).toBe('run-wrapper');
    expect(summary.exitCode).toBe(0);
    expect(summary.results.map((result) => result.id)).toEqual([
      'e2e-serial',
      'fast-batch',
      'integration-two',
      'unit-one',
    ]);
    expect(summary.counts).toEqual({
      planned: 4,
      started: 4,
      completed: 4,
      passed: 4,
      failed: 0,
      interrupted: 0,
      blocked: 0,
      notStarted: 0,
    });
    const allFiles = jobs.flatMap((requested) => requested.files).sort();
    const accounted = summary.results.flatMap((result) => result.files).sort();
    expect(accounted).toEqual(allFiles);
    expect(new Set(accounted).size).toBe(allFiles.length);
    expect(summary.selectedFiles).toEqual(
      jobs.flatMap((requested) => requested.files),
    );
    const slotById = new Map(
      summary.results.map((result) => [result.id, result.slot]),
    );
    expect(slotById.get('fast-batch')).toBeNull();
    expect(slotById.get('unit-one')).toBe('t1');
    expect(slotById.get('integration-two')).toBe('t2');
    expect(slotById.get('e2e-serial')).toBe('t1');
  });

  test('keeps fast-only work in the pure lane without probing slots', async () => {
    const root = tempRoot();
    const runDir = join(root, 'run');
    const signals = createSignalSource();
    let readyCalls = 0;
    const acquireSlots: Slot[][] = [];
    const spawnSpecs: WorkerSpawn[] = [];

    const code = await orchestrateJobs(
      [
        testJob({
          id: 'fast-only',
          backend: 'fast',
          files: ['src/a.test.ts'],
        }),
      ],
      basicOptions(),
      {
        env: {
          ISE_TEST_ENV: 't2',
          TEST_DATABASE_URL: 'postgresql://secret@localhost/test',
          SMTP_HOST: '127.0.0.1',
          PATH: '/usr/bin',
        },
        runId: 'fast-only',
        runDirectory: () => runDir,
        signalSource: signals.source,
        readySlots: () => {
          readyCalls += 1;
          return ['t1', 't2'];
        },
        acquire: async (_requestedJob, slots) => {
          acquireSlots.push([...slots]);
          return {
            token: 'token-fast-only',
            running: async () => {},
            release: async () => {},
          };
        },
        spawn: (spec) => {
          spawnSpecs.push(copySpawn(spec));
          const worker = createFakeWorker({ pid: 7_100 });
          worker.exit(0);
          return worker;
        },
        log: () => {},
        error: () => {},
      },
    );

    expect(code).toBe(0);
    expect(readyCalls).toBe(0);
    expect(acquireSlots).toEqual([[]]);
    expect(spawnSpecs).toHaveLength(1);
    expect(spawnSpecs[0].env.ISE_TEST_ENV).toBeUndefined();
    expect(spawnSpecs[0].env.TEST_DATABASE_URL).toBeUndefined();
    expect(spawnSpecs[0].env.SMTP_HOST).toBeUndefined();
    expect(spawnSpecs[0].env[SCHEDULER_RESERVATION_ENV]).toBe(
      'token-fast-only',
    );
  });

  test('restricts slot requests to the documented explicit or ambient slot', async () => {
    const root = tempRoot();
    for (const scenario of [
      {
        name: 'options-slot',
        options: basicOptions({ slot: 't2' }),
        env: { PATH: '/usr/bin' },
        expected: 't2' as Slot,
      },
      {
        name: 'ambient-slot',
        options: basicOptions(),
        env: { PATH: '/usr/bin', ISE_TEST_ENV: 't2' },
        expected: 't2' as Slot,
      },
    ]) {
      const signals = createSignalSource();
      const runDir = join(root, scenario.name);
      const seenSlots: Slot[][] = [];
      const spawnSpecs: WorkerSpawn[] = [];
      const code = await orchestrateJobs(
        [
          testJob({
            id: `slot-${scenario.name}`,
            backend: 'unit',
            files: [`tests/${scenario.name}.test.ts`],
          }),
        ],
        scenario.options,
        {
          env: scenario.env,
          runId: scenario.name,
          runDirectory: () => runDir,
          signalSource: signals.source,
          readySlots: () => ['t1', 't2'],
          acquire: async (_job, slots) => {
            seenSlots.push([...slots]);
            return {
              token: `token-${scenario.name}`,
              slot: scenario.expected,
              running: async () => {},
              release: async () => {},
            };
          },
          spawn: (spec) => {
            spawnSpecs.push(copySpawn(spec));
            const worker = createFakeWorker({ pid: 7_200 });
            worker.exit(0);
            return worker;
          },
          log: () => {},
          error: () => {},
        },
      );
      expect(code).toBe(0);
      expect(seenSlots).toEqual([[scenario.expected]]);
      expect(spawnSpecs[0].env.ISE_TEST_ENV).toBe(scenario.expected);
    }
  });

  test('fails fast with zero launches when a required slot is not ready', async () => {
    const root = tempRoot();
    for (const scenario of [
      {
        name: 'no-ready-slots',
        options: basicOptions(),
        ready: [] as Slot[],
        message: 'no ready test environment slot',
      },
      {
        name: 'explicit-slot-not-ready',
        options: basicOptions({ slot: 't2' }),
        ready: ['t1'] as Slot[],
        message: 'slot t2 is not ready',
      },
    ]) {
      const signals = createSignalSource();
      const errors: string[] = [];
      let acquireCount = 0;
      let spawnCount = 0;
      const runDir = join(root, scenario.name);
      const code = await orchestrateJobs(
        [
          testJob({
            id: `blocked-${scenario.name}`,
            backend: 'unit',
            files: [`tests/${scenario.name}.test.ts`],
          }),
        ],
        scenario.options,
        {
          env: { PATH: '/usr/bin' },
          runId: scenario.name,
          runDirectory: () => runDir,
          signalSource: signals.source,
          readySlots: () => scenario.ready,
          acquire: async () => {
            acquireCount += 1;
            throw new Error('must not acquire');
          },
          spawn: () => {
            spawnCount += 1;
            throw new Error('must not spawn');
          },
          log: () => {},
          error: (line) => errors.push(line),
        },
      );
      expect(code).toBe(1);
      expect(acquireCount).toBe(0);
      expect(spawnCount).toBe(0);
      expect(existsSync(runDir)).toBe(false);
      expect(errors.join('\n')).toContain(scenario.message);
      expect(signals.listenerCount()).toBe(0);
    }
  });

  test('records blocked admission waits without spawning or retrying', async () => {
    const root = tempRoot();
    const runDir = join(root, 'run');
    const signals = createSignalSource();
    let acquireCount = 0;
    let spawnCount = 0;
    const code = await orchestrateJobs(
      [
        testJob({
          id: 'blocked-slot',
          backend: 'unit',
          files: ['tests/blocked.test.ts'],
        }),
      ],
      basicOptions(),
      {
        env: { PATH: '/usr/bin' },
        runId: 'blocked',
        runDirectory: () => runDir,
        signalSource: signals.source,
        readySlots: () => ['t1'],
        acquire: async () => {
          acquireCount += 1;
          throw new Error('scheduler busy, timed out after 1000ms');
        },
        spawn: () => {
          spawnCount += 1;
          throw new Error('must not spawn');
        },
        log: () => {},
        error: () => {},
      },
    );

    expect(code).toBe(1);
    expect(acquireCount).toBe(1);
    expect(spawnCount).toBe(0);
    const summary = readSummary(runDir);
    expect(summary.exitCode).toBe(1);
    expect(summary.results).toHaveLength(1);
    const result = summary.results[0] as JobResult;
    expect(result.status).toBe('blocked');
    expect(result.error).toContain('timed out');
    expect(result.spawned).toBe(false);
    expect(summary.counts.blocked).toBe(1);
    expect(summary.counts.started).toBe(0);
  });

  test('preserves a failing child exit code while continuing independent units', async () => {
    const root = tempRoot();
    const runDir = join(root, 'run');
    const signals = createSignalSource();
    const spawned: string[] = [];
    const released: string[] = [];
    const code = await orchestrateJobs(
      [
        testJob({
          id: 'a-exit',
          backend: 'fast',
          files: ['src/a-exit.test.ts'],
        }),
        testJob({
          id: 'b-ok',
          backend: 'fast',
          files: ['src/b-ok.test.ts'],
        }),
      ],
      basicOptions(),
      {
        env: { PATH: '/usr/bin' },
        runId: 'exit-code',
        runDirectory: () => runDir,
        signalSource: signals.source,
        acquire: async (requestedJob) => ({
          token: `token-${requestedJob.id}`,
          running: async () => {},
          release: async () => {
            released.push(requestedJob.id);
          },
        }),
        spawn: (spec) => {
          spawned.push(spec.jobId);
          const worker = createFakeWorker({
            pid: 7_300 + spawned.length,
            exitCode: spec.jobId === 'a-exit' ? 5 : 0,
          });
          worker.exit(spec.jobId === 'a-exit' ? 5 : 0);
          return worker;
        },
        log: () => {},
        error: () => {},
      },
    );

    expect(code).toBe(5);
    expect(spawned.sort()).toEqual(['a-exit', 'b-ok']);
    expect(released.sort()).toEqual(['a-exit', 'b-ok']);
    const summary = readSummary(runDir);
    expect(summary.results.map((result) => result.status)).toEqual([
      'failed',
      'passed',
    ]);
    expect(summary.results[0].exitCode).toBe(5);
    expect(summary.counts).toEqual({
      planned: 2,
      started: 2,
      completed: 2,
      passed: 1,
      failed: 1,
      interrupted: 0,
      blocked: 0,
      notStarted: 0,
    });
  });

  test('records spawn failure, signal termination, running failure and release failure', async () => {
    const root = tempRoot();
    const scenarioCodes: Record<string, number> = {};
    const runCase = async (
      name: string,
      setup: (deps: OrchestrateDeps) => void,
    ): Promise<{ code: number; summary: RunSummary }> => {
      const runDir = join(root, name);
      const signals = createSignalSource();
      const deps: OrchestrateDeps = {
        env: { PATH: '/usr/bin' },
        runId: name,
        runDirectory: () => runDir,
        signalSource: signals.source,
        readySlots: () => [],
        log: () => {},
        error: () => {},
      };
      setup(deps);
      const code = await orchestrateJobs(
        [
          testJob({
            id: `case-${name}`,
            backend: 'fast',
            files: [`src/${name}.test.ts`],
          }),
        ],
        basicOptions(),
        deps,
      );
      scenarioCodes[name] = code;
      return { code, summary: readSummary(runDir) };
    };

    let spawnReleaseCount = 0;
    const spawnCase = await runCase('spawn-error', (deps) => {
      deps.acquire = async () => ({
        token: 'token-spawn',
        running: async () => {},
        release: async () => {
          spawnReleaseCount += 1;
        },
      });
      deps.spawn = () => {
        throw new Error('executable missing');
      };
    });
    expect(spawnCase.code).toBe(1);
    expect(spawnReleaseCount).toBe(1);
    expect(spawnCase.summary.results[0].status).toBe('failed');
    expect(spawnCase.summary.results[0].spawned).toBe(false);
    expect(spawnCase.summary.results[0].error).toContain('spawn failed');

    const signalCase = await runCase('child-signal', (deps) => {
      deps.acquire = async () => ({
        token: 'token-signal',
        running: async () => {},
        release: async () => {},
      });
      deps.spawn = () => {
        const worker = createFakeWorker({ pid: 7_410 });
        worker.exit(0, 'SIGKILL');
        return worker;
      };
    });
    expect(signalCase.code).toBe(1);
    expect(signalCase.summary.results[0].status).toBe('failed');
    expect(signalCase.summary.results[0].signal).toBe('SIGKILL');
    expect(signalCase.summary.results[0].error).toContain('signal SIGKILL');

    const signalKills: string[] = [];
    let runningReleaseCount = 0;
    const runningCase = await runCase('running-error', (deps) => {
      deps.acquire = async () => ({
        token: 'token-running',
        running: async () => {
          throw new Error('cannot persist running pid');
        },
        release: async () => {
          runningReleaseCount += 1;
        },
      });
      deps.spawn = () => {
        const worker = createFakeWorker({ pid: 7_420 });
        const originalKill = worker.kill.bind(worker);
        worker.kill = (signal) => {
          signalKills.push(signal);
          originalKill(signal);
        };
        return worker;
      };
    });
    expect(runningCase.code).toBe(1);
    expect(runningReleaseCount).toBe(1);
    expect(signalKills).toEqual(['SIGTERM']);
    expect(runningCase.summary.results[0].status).toBe('failed');
    expect(runningCase.summary.results[0].error).toContain(
      'cannot persist running pid',
    );

    const releaseCase = await runCase('release-error', (deps) => {
      deps.acquire = async () => ({
        token: 'token-release',
        running: async () => {},
        release: async () => {
          throw new Error('live survivor remains');
        },
      });
      deps.spawn = () => {
        const worker = createFakeWorker({ pid: 7_430 });
        worker.exit(0);
        return worker;
      };
    });
    expect(releaseCase.code).toBe(1);
    expect(releaseCase.summary.results[0].status).toBe('failed');
    expect(releaseCase.summary.results[0].cleanupFailed).toBe(true);
    expect(releaseCase.summary.results[0].error).toContain(
      'live survivor remains',
    );
    expect(Object.values(scenarioCodes).every((code) => code !== 0)).toBe(true);
  });

  test('rejects invalid options, malformed jobs, nested scheduler markers and unsupported slots before spawning', async () => {
    const root = tempRoot();
    const validJob = testJob({
      id: 'valid',
      backend: 'fast',
      files: ['src/valid.test.ts'],
    });
    const cases: Array<{
      name: string;
      options: Options;
      jobs: Job[];
      env?: Record<string, string | undefined>;
    }> = [
      {
        name: 'max-workers-high',
        options: basicOptions({ maxWorkers: 25 }),
        jobs: [validJob],
      },
      {
        name: 'max-workers-low',
        options: basicOptions({ maxWorkers: 0 }),
        jobs: [validJob],
      },
      {
        name: 'wait-timeout-zero',
        options: basicOptions({ waitTimeout: 0 }),
        jobs: [validJob],
      },
      {
        name: 'bad-slot-option',
        options: basicOptions({ slot: 't3' as unknown as Slot }),
        jobs: [validJob],
      },
      {
        name: 'bad-slot-env',
        options: basicOptions(),
        jobs: [validJob],
        env: { ISE_TEST_ENV: 'dev' },
      },
      {
        name: 'nested-marker',
        options: basicOptions(),
        jobs: [validJob],
        env: { [SCHEDULER_RESERVATION_ENV]: 'outer-reservation' },
      },
      {
        name: 'duplicate-id',
        options: basicOptions(),
        jobs: [validJob, { ...validJob, files: ['src/other.test.ts'] }],
      },
      {
        name: 'duplicate-file',
        options: basicOptions(),
        jobs: [
          validJob,
          testJob({
            id: 'second',
            backend: 'fast',
            files: ['src/valid.test.ts'],
          }),
        ],
      },
      {
        name: 'empty-files',
        options: basicOptions(),
        jobs: [
          testJob({
            id: 'empty',
            backend: 'fast',
            files: [],
          }),
        ],
      },
      {
        name: 'flag-as-file',
        options: basicOptions(),
        jobs: [
          testJob({
            id: 'flag',
            backend: 'fast',
            files: ['--parallel'],
          }),
        ],
      },
      {
        name: 'fast-with-slot',
        options: basicOptions(),
        jobs: [
          testJob({
            id: 'fast-slot',
            backend: 'fast',
            files: ['src/fast-slot.test.ts'],
            needsSlot: true,
          }),
        ],
      },
      {
        name: 'suite-without-slot',
        options: basicOptions(),
        jobs: [
          testJob({
            id: 'suite-noslot',
            backend: 'unit',
            files: ['tests/suite-noslot.test.ts'],
            needsSlot: false,
          }),
        ],
      },
      {
        name: 'worker-count-must-match-wrapper',
        options: basicOptions(),
        jobs: [{ ...validJob, workers: 2 }],
      },
      {
        name: 'invalid-weight',
        options: basicOptions(),
        jobs: [
          testJob({
            id: 'bad-weight',
            backend: 'fast',
            files: ['src/bad-weight.test.ts'],
            weight: 0,
          }),
        ],
      },
      {
        name: 'weight-over-ceiling',
        options: basicOptions(),
        jobs: [
          testJob({
            id: 'heavy-weight',
            backend: 'fast',
            files: ['src/heavy-weight.test.ts'],
            weight: 25,
          }),
        ],
      },
      {
        name: 'malformed-scopes',
        options: basicOptions(),
        jobs: [
          {
            ...validJob,
            scopes: 'not-an-array' as unknown as string[],
          },
        ],
      },
      {
        name: 'scope-with-whitespace',
        options: basicOptions(),
        jobs: [{ ...validJob, scopes: ['bad scope'] }],
      },
      {
        name: 'non-boolean-garage',
        options: basicOptions(),
        jobs: [
          {
            ...validJob,
            garage: 'yes' as unknown as boolean,
          },
        ],
      },
      {
        name: 'non-boolean-realtime',
        options: basicOptions(),
        jobs: [
          {
            ...validJob,
            realtime: 1 as unknown as boolean,
          },
        ],
      },
    ];

    for (const scenario of cases) {
      let acquireCount = 0;
      let spawnCount = 0;
      const errors: string[] = [];
      const runDir = join(root, scenario.name);
      const code = await orchestrateJobs(scenario.jobs, scenario.options, {
        env: scenario.env ?? { PATH: '/usr/bin' },
        runId: scenario.name,
        runDirectory: () => runDir,
        signalSource: createSignalSource().source,
        readySlots: () => ['t1', 't2'],
        acquire: async () => {
          acquireCount += 1;
          throw new Error('must not acquire');
        },
        spawn: () => {
          spawnCount += 1;
          throw new Error('must not spawn');
        },
        log: () => {},
        error: (line) => errors.push(line),
      });
      expect(code).toBe(2);
      expect(acquireCount).toBe(0);
      expect(spawnCount).toBe(0);
      expect(existsSync(runDir)).toBe(false);
      expect(errors.length).toBeGreaterThan(0);
    }
  });

  for (const signal of ['SIGINT', 'SIGTERM'] as const) {
    test(`handles ${signal} by stopping grants, forwarding to active workers and releasing own reservations`, async () => {
      const root = tempRoot();
      const runDir = join(root, 'run');
      const signals = createSignalSource();
      const spawnSpecs: WorkerSpawn[] = [];
      const workers: FakeWorker[] = [];
      const events: string[] = [];
      const { promise: activeSpawned, resolve: markActiveSpawned } =
        Promise.withResolvers<void>();
      const { promise: waitersQueued, resolve: markWaitersQueued } =
        Promise.withResolvers<void>();
      let waiters = 0;
      let releaseCount = 0;
      let runningCount = 0;

      const runPromise = orchestrateJobs(
        [
          testJob({
            id: 'active',
            backend: 'fast',
            files: ['src/active.test.ts'],
          }),
          testJob({
            id: 'waiting-a',
            backend: 'unit',
            files: ['tests/waiting-a.test.ts'],
          }),
          testJob({
            id: 'waiting-b',
            backend: 'integration',
            files: ['tests/waiting-b.test.ts'],
          }),
        ],
        basicOptions(),
        {
          env: { PATH: '/usr/bin' },
          runId: `interrupt-${signal}`,
          runDirectory: () => runDir,
          signalSource: signals.source,
          readySlots: () => ['t1'],
          acquire: (requestedJob, _slots, _options, abortSignal) => {
            events.push(`acquire:${requestedJob.id}`);
            if (requestedJob.id === 'active') {
              return Promise.resolve({
                token: 'token-active',
                running: async () => {
                  runningCount += 1;
                  events.push('running:active');
                },
                release: async () => {
                  releaseCount += 1;
                  events.push('release:active');
                },
              });
            }
            waiters += 1;
            if (waiters === 2) markWaitersQueued();
            const deferred = Promise.withResolvers<Grant>();
            if (abortSignal.aborted) {
              deferred.reject(new Error('aborted'));
              return deferred.promise;
            }
            abortSignal.addEventListener(
              'abort',
              () => deferred.reject(new Error('aborted')),
              { once: true },
            );
            return deferred.promise;
          },
          spawn: (spec) => {
            spawnSpecs.push(copySpawn(spec));
            events.push(`spawn:${spec.jobId}`);
            if (spec.jobId !== 'active') {
              throw new Error('only the active unit may spawn');
            }
            const worker = createFakeWorker({ pid: 8_100 });
            workers.push(worker);
            markActiveSpawned();
            return worker;
          },
          log: () => {},
          error: () => {},
        },
      );

      await activeSpawned;
      await waitersQueued;
      signals.emit(signal);
      const code = await runPromise;

      expect(code).toBe(signal === 'SIGINT' ? 130 : 143);
      expect(signals.listenerCount()).toBe(0);
      expect(spawnSpecs).toHaveLength(1);
      expect(workers[0].kills).toEqual([signal]);
      expect(runningCount).toBe(1);
      expect(releaseCount).toBe(1);
      const summary = readSummary(runDir);
      expect(summary.exitCode).toBe(code);
      expect(summary.results.map((result) => result.status)).toEqual([
        'interrupted',
        'interrupted',
        'interrupted',
      ]);
      expect(summary.counts.interrupted).toBe(3);
      expect(summary.counts.started).toBe(1);
    });
  }

  test('escalates interrupted workers to SIGKILL after the shutdown grace', async () => {
    const root = tempRoot();
    const runDir = join(root, 'run');
    const signals = createSignalSource();
    const { promise: spawned, resolve: markSpawned } =
      Promise.withResolvers<void>();
    const workers: FakeWorker[] = [];
    let releaseCount = 0;

    const runPromise = orchestrateJobs(
      [
        testJob({
          id: 'stubborn',
          backend: 'fast',
          files: ['src/stubborn.test.ts'],
        }),
      ],
      basicOptions(),
      {
        env: { PATH: '/usr/bin' },
        runId: 'forced-kill',
        runDirectory: () => runDir,
        signalSource: signals.source,
        readySlots: () => {
          throw new Error('fast work must not probe slots');
        },
        acquire: async () => ({
          token: 'token-stubborn',
          running: async () => {},
          release: async () => {
            releaseCount += 1;
          },
        }),
        spawn: () => {
          const created = createFakeWorker({
            pid: 8_300,
            ignore: ['SIGINT', 'SIGTERM'],
          });
          workers.push(created);
          markSpawned();
          return created;
        },
        graceMs: 10,
        log: () => {},
        error: () => {},
      },
    );

    await spawned;
    signals.emit('SIGTERM');
    const code = await runPromise;

    expect(code).toBe(143);
    expect(workers[0].kills).toEqual(['SIGTERM', 'SIGKILL']);
    expect(releaseCount).toBe(1);
    expect(signals.listenerCount()).toBe(0);
    const summary = readSummary(runDir);
    expect(summary.results[0].status).toBe('interrupted');
    expect(summary.counts.interrupted).toBe(1);
  });

  test('passes a busy ready slot to admission instead of discarding it', async () => {
    const root = tempRoot();
    const stateRoot = join(root, 'state');
    const runDir = join(root, 'run');
    const config = writeReadySlot(stateRoot, 't1').config;
    const lease: LeaseHandle = acquireLease(
      config,
      'scheduler-orchestrate-busy',
    );
    const seenSlots: Slot[][] = [];
    const spawnSpecs: WorkerSpawn[] = [];
    try {
      const code = await orchestrateJobs(
        [
          testJob({
            id: 'waits-for-busy-t1',
            backend: 'unit',
            files: ['tests/busy.test.ts'],
          }),
        ],
        basicOptions(),
        {
          env: {
            PATH: '/usr/bin',
            ISE_TEST_ENV_STATE_ROOT: stateRoot,
          },
          runId: 'busy-ready',
          runDirectory: () => runDir,
          signalSource: createSignalSource().source,
          acquire: async (_job, slots) => {
            seenSlots.push([...slots]);
            return {
              token: 'token-busy',
              slot: slots[0] as Slot,
              running: async () => {},
              release: async () => {},
            };
          },
          spawn: (spec) => {
            spawnSpecs.push(copySpawn(spec));
            const worker = createFakeWorker({ pid: 7_500 });
            worker.exit(0);
            return worker;
          },
          startSlot: async () => {
            throw new Error('startup is opt-in and must not run');
          },
          log: () => {},
          error: () => {},
        },
      );

      expect(code).toBe(0);
      expect(seenSlots).toEqual([['t1']]);
      expect(spawnSpecs).toHaveLength(1);
      expect(spawnSpecs[0]?.env.ISE_TEST_ENV).toBe('t1');
    } finally {
      releaseLease(lease);
    }
  });

  test('never inspects or starts slots for fast-only work', async () => {
    const root = tempRoot();
    const stateRoot = join(root, 'state');
    const runDir = join(root, 'run');
    const startCalls: Slot[] = [];
    const code = await orchestrateJobs(
      [
        testJob({
          id: 'fast-auto-start',
          backend: 'fast',
          files: ['src/fast-auto-start.test.ts'],
        }),
      ],
      basicOptions({ autoStart: true }),
      {
        env: {
          PATH: '/usr/bin',
          ISE_TEST_ENV_STATE_ROOT: stateRoot,
        },
        runId: 'fast-auto-start',
        runDirectory: () => runDir,
        signalSource: createSignalSource().source,
        acquire: async () => ({
          token: 'token-fast-auto-start',
          running: async () => {},
          release: async () => {},
        }),
        spawn: () => {
          const worker = createFakeWorker({ pid: 7_510 });
          worker.exit(0);
          return worker;
        },
        startSlot: async (slot) => {
          startCalls.push(slot);
        },
        log: () => {},
        error: () => {},
      },
    );

    expect(code).toBe(0);
    expect(startCalls).toEqual([]);
    expect(existsSync(stateRoot)).toBe(false);
  });

  test('does not start missing slots without opt-in autoStart', async () => {
    const root = tempRoot();
    const stateRoot = join(root, 'state');
    const runDir = join(root, 'run');
    const errors: string[] = [];
    const startCalls: Slot[] = [];
    let acquireCount = 0;
    let spawnCount = 0;
    const code = await orchestrateJobs(
      [
        testJob({
          id: 'missing-opt-in',
          backend: 'unit',
          files: ['tests/missing-opt-in.test.ts'],
        }),
      ],
      basicOptions(),
      {
        env: {
          PATH: '/usr/bin',
          ISE_TEST_ENV_STATE_ROOT: stateRoot,
        },
        runId: 'missing-opt-in',
        runDirectory: () => runDir,
        signalSource: createSignalSource().source,
        acquire: async () => {
          acquireCount += 1;
          throw new Error('must not acquire');
        },
        spawn: () => {
          spawnCount += 1;
          throw new Error('must not spawn');
        },
        startSlot: async (slot) => {
          startCalls.push(slot);
        },
        log: () => {},
        error: (line) => errors.push(line),
      },
    );

    expect(code).toBe(1);
    expect(startCalls).toEqual([]);
    expect(acquireCount).toBe(0);
    expect(spawnCount).toBe(0);
    expect(existsSync(runDir)).toBe(false);
    expect(errors.join('\n')).toContain('no ready test environment slot');
  });

  test('autoStart starts each missing slot once and honors the explicit slot', async () => {
    for (const scenario of [
      { name: 'both', options: basicOptions({ autoStart: true }), env: {} },
      {
        name: 'option-slot',
        options: basicOptions({ autoStart: true, slot: 't2' }),
        env: {},
      },
      {
        name: 'ambient-slot',
        options: basicOptions({ autoStart: true }),
        env: { ISE_TEST_ENV: 't2' },
      },
    ] as const) {
      const root = tempRoot();
      const stateRoot = join(root, 'state');
      const runDir = join(root, 'run');
      const startCalls: Slot[] = [];
      const acquireSlots: Slot[][] = [];
      const spawnSpecs: WorkerSpawn[] = [];
      const errors: string[] = [];
      const code = await orchestrateJobs(
        [
          testJob({
            id: `auto-start-${scenario.name}`,
            backend: 'unit',
            files: [`tests/auto-start-${scenario.name}.test.ts`],
          }),
        ],
        scenario.options,
        {
          env: {
            PATH: '/usr/bin',
            ISE_TEST_ENV_STATE_ROOT: stateRoot,
            ...scenario.env,
          },
          runId: `auto-start-${scenario.name}`,
          runDirectory: () => runDir,
          signalSource: createSignalSource().source,
          acquire: async (_job, slots) => {
            acquireSlots.push([...slots]);
            return {
              token: `token-${scenario.name}`,
              slot: slots[0] as Slot,
              running: async () => {},
              release: async () => {},
            };
          },
          spawn: (spec) => {
            spawnSpecs.push(copySpawn(spec));
            const worker = createFakeWorker({ pid: 7_520 });
            worker.exit(0);
            return worker;
          },
          startSlot: async (slot) => {
            startCalls.push(slot);
          },
          log: () => {},
          error: (line) => errors.push(line),
        },
      );

      const expectedSlots: Slot[] =
        scenario.name === 'both' ? ['t1', 't2'] : ['t2'];
      expect(code).toBe(0);
      expect(errors).toEqual([]);
      expect(startCalls).toEqual(expectedSlots);
      expect(acquireSlots).toEqual([expectedSlots]);
      expect(spawnSpecs[0]?.env.ISE_TEST_ENV).toBe(expectedSlots[0] as Slot);
    }
  });

  test('records startup failures once, never retries and avoids starting unrequested slots', async () => {
    const partialRoot = tempRoot();
    const partialState = join(partialRoot, 'state');
    const partialCalls: Slot[] = [];
    const partialErrors: string[] = [];
    const partialAcquireSlots: Slot[][] = [];
    const partialCode = await orchestrateJobs(
      [
        testJob({
          id: 'partial-start',
          backend: 'unit',
          files: ['tests/partial-start.test.ts'],
        }),
      ],
      basicOptions({ autoStart: true }),
      {
        env: {
          PATH: '/usr/bin',
          ISE_TEST_ENV_STATE_ROOT: partialState,
        },
        runId: 'partial-start',
        runDirectory: () => join(partialRoot, 'run'),
        signalSource: createSignalSource().source,
        acquire: async (_job, slots) => {
          partialAcquireSlots.push([...slots]);
          return {
            token: 'token-partial',
            slot: slots[0] as Slot,
            running: async () => {},
            release: async () => {},
          };
        },
        spawn: () => {
          const worker = createFakeWorker({ pid: 7_530 });
          worker.exit(0);
          return worker;
        },
        startSlot: async (slot) => {
          partialCalls.push(slot);
          if (slot === 't1') throw new Error('simulated startup failure');
        },
        log: () => {},
        error: (line) => partialErrors.push(line),
      },
    );
    expect(partialCode).toBe(0);
    expect(partialCalls).toEqual(['t1', 't2']);
    expect(partialAcquireSlots).toEqual([['t2']]);
    expect(partialErrors.join('\n')).toContain(
      'failed to start test environment slot t1',
    );

    const explicitRoot = tempRoot();
    const explicitState = join(explicitRoot, 'state');
    const explicitCalls: Slot[] = [];
    const explicitErrors: string[] = [];
    let explicitAcquireCount = 0;
    const explicitCode = await orchestrateJobs(
      [
        testJob({
          id: 'explicit-failure',
          backend: 'unit',
          files: ['tests/explicit-failure.test.ts'],
        }),
      ],
      basicOptions({ autoStart: true, slot: 't2' }),
      {
        env: {
          PATH: '/usr/bin',
          ISE_TEST_ENV_STATE_ROOT: explicitState,
        },
        runId: 'explicit-failure',
        runDirectory: () => join(explicitRoot, 'run'),
        signalSource: createSignalSource().source,
        acquire: async () => {
          explicitAcquireCount += 1;
          throw new Error('must not acquire');
        },
        spawn: () => {
          throw new Error('must not spawn');
        },
        startSlot: async (slot) => {
          explicitCalls.push(slot);
          throw new Error('simulated startup failure');
        },
        log: () => {},
        error: (line) => explicitErrors.push(line),
      },
    );
    expect(explicitCode).toBe(1);
    expect(explicitCalls).toEqual(['t2']);
    expect(explicitAcquireCount).toBe(0);
    expect(explicitErrors.join('\n')).toContain(
      'test environment slot t2 is not ready',
    );
  });

  test('an owned stopped slot is eligible for opt-in startup only', () => {
    const root = tempRoot();
    writeReadySlot(root, 't1', (metadata) => {
      metadata.status = 'stopped';
    });
    expect(inspectSlot('t1', { ISE_TEST_ENV_STATE_ROOT: root }).state).toBe(
      'missing',
    );
  });

  test('refuses foreign, stale, degraded and malformed slot state without starting', async () => {
    const scenarios: Array<{
      name: string;
      prepare: (stateRoot: string) => void;
    }> = [
      {
        name: 'foreign-worktree',
        prepare: (stateRoot) => {
          writeReadySlot(stateRoot, 't1', (metadata) => {
            metadata.worktreePath = '/foreign/worktree';
          });
        },
      },
      {
        name: 'degraded-metadata',
        prepare: (stateRoot) => {
          writeReadySlot(stateRoot, 't1', (metadata) => {
            metadata.status = 'degraded';
          });
        },
      },
      {
        name: 'stale-lease',
        prepare: (stateRoot) => {
          const { config } = writeReadySlot(stateRoot, 't1');
          mkdirSync(join(stateRoot, 'leases'), {
            recursive: true,
            mode: 0o700,
          });
          writeFileSync(
            leasePath(config),
            `${JSON.stringify({
              schemaVersion: TEST_ENV_SCHEMA_VERSION,
              slot: 't1',
              token: 'stale-token',
              purpose: 'stale-test',
              acquiredAt: new Date().toISOString(),
              pid: 2_147_483_647,
              startTime: '',
            })}\n`,
            { mode: 0o600 },
          );
        },
      },
      {
        name: 'malformed-metadata',
        prepare: (stateRoot) => {
          const { config } = writeReadySlot(stateRoot, 't1');
          writeFileSync(metadataPath(config), '{broken');
        },
      },
    ];

    for (const scenario of scenarios) {
      const root = tempRoot();
      const stateRoot = join(root, 'state');
      const runDir = join(root, 'run');
      const errors: string[] = [];
      const startCalls: Slot[] = [];
      let acquireCount = 0;
      let spawnCount = 0;
      scenario.prepare(stateRoot);
      const code = await orchestrateJobs(
        [
          testJob({
            id: `refused-${scenario.name}`,
            backend: 'unit',
            files: [`tests/refused-${scenario.name}.test.ts`],
          }),
        ],
        basicOptions({ autoStart: true }),
        {
          env: {
            PATH: '/usr/bin',
            ISE_TEST_ENV_STATE_ROOT: stateRoot,
          },
          runId: `refused-${scenario.name}`,
          runDirectory: () => runDir,
          signalSource: createSignalSource().source,
          acquire: async () => {
            acquireCount += 1;
            throw new Error('must not acquire');
          },
          spawn: () => {
            spawnCount += 1;
            throw new Error('must not spawn');
          },
          startSlot: async (slot) => {
            startCalls.push(slot);
          },
          log: () => {},
          error: (line) => errors.push(line),
        },
      );

      expect(code).toBe(1);
      expect(startCalls).toEqual([]);
      expect(acquireCount).toBe(0);
      expect(spawnCount).toBe(0);
      expect(existsSync(runDir)).toBe(false);
      const output = errors.join('\n');
      expect(output).toContain('slot t1 refused');
      expect(output).toContain('no ready test environment slot');
    }
  });
});
