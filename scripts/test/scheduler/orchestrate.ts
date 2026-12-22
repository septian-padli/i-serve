import { randomBytes } from 'node:crypto';
import { closeSync, mkdirSync, openSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { clearFastTestEnvironment } from '../fast-env';
import { REPO_ROOT } from '../fast-suite';
import {
  RUNNER_SHUTDOWN_GRACE_MS,
  createRunnerShutdownController,
  signalExitCode,
  type RunnerInterruptSignal,
  type RunnerShutdownController,
} from '../runner-shutdown';
import {
  SCHEDULER_MAX_WEIGHT,
  acquire,
  schedulerRunsDirectory,
  type Grant,
} from './admission';
import {
  inspectRequestedSlots,
  startMissingSlots,
  startSlotEnvironment,
  type SlotStarter,
} from './startup';
import type { Job, Options, Slot } from './types';

export const SCHEDULER_RESERVATION_ENV = 'ISE_TEST_SCHEDULER_RESERVATION';
const RUNNER_MARKER_ENV = 'ISE_RUNNER_INVOCATION_MARKER';
const HARD_MAX_WORKERS = 24;
const MAX_WAIT_TIMEOUT_MS = 3_600_000;

export type JobStatus =
  'passed' | 'failed' | 'interrupted' | 'not_started' | 'blocked';

export interface WorkerSpawn {
  jobId: string;
  argv: string[];
  env: Record<string, string>;
  cwd: string;
  stdoutPath: string;
  stderrPath: string;
}

export interface SpawnedWorker {
  pid: number;
  exited: Promise<number>;
  readonly signalCode?: string | null;
  kill(signal: RunnerInterruptSignal | 'SIGKILL'): void;
}

export interface SignalSource {
  on(signal: RunnerInterruptSignal, listener: () => void): void;
  off(signal: RunnerInterruptSignal, listener: () => void): void;
}

export interface OrchestrateDeps {
  env?: Record<string, string | undefined>;
  now?: () => number;
  acquire?: (
    job: Job,
    slots: Slot[],
    options: Options,
    signal: AbortSignal,
  ) => Promise<Grant>;
  spawn?: (spec: WorkerSpawn) => SpawnedWorker;
  readySlots?: (
    env: Record<string, string | undefined>,
  ) => Slot[] | Promise<Slot[]>;
  startSlot?: SlotStarter;
  runDirectory?: (runId: string) => string;
  runId?: string;
  signalSource?: SignalSource;
  graceMs?: number;
  log?: (line: string) => void;
  error?: (line: string) => void;
}

export interface JobResult {
  id: string;
  files: string[];
  backend: Job['backend'];
  weight: number;
  workers: number;
  scopes: string[];
  needsSlot: boolean;
  status: JobStatus;
  slot: Slot | null;
  command: string[];
  stdoutLog: string;
  stderrLog: string;
  startedAt: string | null;
  endedAt: string | null;
  waitMs: number;
  wallMs: number;
  exitCode: number | null;
  signal: string | null;
  spawned: boolean;
  cleanupFailed: boolean;
  survivor: boolean;
  error: string | null;
}

export interface RunSummary {
  schemaVersion: 1;
  runId: string;
  maxWorkers: number;
  waitTimeout: number;
  requestedSlot: Slot | null;
  selectedFiles: string[];
  results: JobResult[];
  counts: {
    planned: number;
    started: number;
    completed: number;
    passed: number;
    failed: number;
    interrupted: number;
    blocked: number;
    notStarted: number;
  };
  exitCode: number;
}

interface InterruptState {
  signal: RunnerInterruptSignal | null;
  controller: AbortController;
  controllers: Set<RunnerShutdownController>;
  promise: Promise<RunnerInterruptSignal>;
  resolve: (signal: RunnerInterruptSignal) => void;
}

type ExitOutcome =
  | { kind: 'exit'; code: number }
  | { kind: 'exit-error'; error: unknown }
  | { kind: 'survivor'; signal: RunnerInterruptSignal };

interface RunContext {
  options: Options;
  effectiveSlot: Slot | undefined;
  readySlots: Slot[];
  env: Record<string, string | undefined>;
  now: () => number;
  acquire: (
    job: Job,
    slots: Slot[],
    options: Options,
    signal: AbortSignal,
  ) => Promise<Grant>;
  spawn: (spec: WorkerSpawn) => SpawnedWorker;
  graceMs: number;
  state: InterruptState;
  runDir: string;
}

const processSignalSource: SignalSource = {
  on(signal, listener) {
    process.on(signal, listener);
  },
  off(signal, listener) {
    process.off(signal, listener);
  },
};

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function appendError(previous: string | null, next: string): string {
  return previous === null || previous === '' ? next : `${previous}; ${next}`;
}

function isNonEmpty(value: string | undefined): value is string {
  return value !== undefined && value.trim() !== '';
}

function iso(now: number): string {
  return new Date(now).toISOString();
}

function createRunId(now: number): string {
  const stamp = new Date(now)
    .toISOString()
    .replace(/[^0-9]/g, '')
    .slice(0, 14);
  return `${stamp}-${randomBytes(4).toString('hex')}`;
}

function defaultRunDirectory(runId: string): string {
  return join(schedulerRunsDirectory(), runId);
}

function defaultSpawn(spec: WorkerSpawn): SpawnedWorker {
  const stdoutFd = openSync(spec.stdoutPath, 'w', 0o600);
  let stderrFd: number | null = null;
  try {
    stderrFd = openSync(spec.stderrPath, 'w', 0o600);
    const child = Bun.spawn({
      cmd: spec.argv,
      cwd: spec.cwd,
      env: spec.env,
      stdin: 'ignore',
      stdout: stdoutFd,
      stderr: stderrFd,
    });
    const closeLogs = (): void => {
      try {
        closeSync(stdoutFd);
      } catch {
        // Best-effort descriptor cleanup.
      }
      if (stderrFd !== null) {
        try {
          closeSync(stderrFd);
        } catch {
          // Best-effort descriptor cleanup.
        }
      }
    };
    const exited = child.exited.then(
      (code) => {
        closeLogs();
        return code;
      },
      (error) => {
        closeLogs();
        throw error;
      },
    );
    return {
      pid: child.pid,
      exited,
      get signalCode() {
        return child.signalCode;
      },
      kill(signal) {
        child.kill(signal);
      },
    };
  } catch (error) {
    try {
      closeSync(stdoutFd);
    } catch {
      // Best-effort descriptor cleanup.
    }
    if (stderrFd !== null) {
      try {
        closeSync(stderrFd);
      } catch {
        // Best-effort descriptor cleanup.
      }
    }
    throw error;
  }
}

function validateOptions(options: Options): string | null {
  if (!Number.isInteger(options.maxWorkers)) {
    return '--max-workers must be an integer';
  }
  if (options.maxWorkers < 1 || options.maxWorkers > HARD_MAX_WORKERS) {
    return `--max-workers must be between 1 and ${HARD_MAX_WORKERS}`;
  }
  if (!Number.isInteger(options.waitTimeout)) {
    return '--wait-timeout must be an integer';
  }
  if (options.waitTimeout < 1 || options.waitTimeout > MAX_WAIT_TIMEOUT_MS) {
    return `--wait-timeout must be between 1 and ${MAX_WAIT_TIMEOUT_MS}`;
  }
  if (
    options.slot !== undefined &&
    options.slot !== 't1' &&
    options.slot !== 't2'
  ) {
    return `unsupported slot "${String(options.slot)}"; expected t1 or t2`;
  }
  if (
    options.autoStart !== undefined &&
    typeof options.autoStart !== 'boolean'
  ) {
    return '--auto-start must be a boolean';
  }
  return null;
}

function validateJobs(jobs: Job[]): string | null {
  if (!Array.isArray(jobs)) return 'jobs must be an array';
  const ids = new Set<string>();
  const files = new Set<string>();
  for (const [index, job] of jobs.entries()) {
    if (typeof job !== 'object' || job === null) {
      return `job ${index + 1} is invalid`;
    }
    if (typeof job.id !== 'string' || job.id.trim() === '') {
      return `job ${index + 1} has an empty id`;
    }
    if (ids.has(job.id)) return `duplicate job id "${job.id}"`;
    ids.add(job.id);
    if (!Array.isArray(job.files) || job.files.length === 0) {
      return `job "${job.id}" has no files`;
    }
    for (const file of job.files) {
      if (typeof file !== 'string' || file.trim() === '') {
        return `job "${job.id}" has an invalid file selection`;
      }
      if (file.startsWith('-')) {
        return `job "${job.id}" file selection must not start with a flag: ${file}`;
      }
      if (files.has(file)) return `duplicate selected file "${file}"`;
      files.add(file);
    }
    if (
      job.backend !== 'fast' &&
      job.backend !== 'unit' &&
      job.backend !== 'integration' &&
      job.backend !== 'e2e'
    ) {
      return `job "${job.id}" has an unsupported backend`;
    }
    if (job.backend === 'fast' && job.needsSlot) {
      return `job "${job.id}": fast backend cannot require a slot`;
    }
    if (job.backend !== 'fast' && !job.needsSlot) {
      return `job "${job.id}": ${job.backend} backend requires a slot`;
    }
    if (!Array.isArray(job.scopes)) {
      return `job "${job.id}" has an invalid scopes list`;
    }
    for (const scope of job.scopes) {
      if (typeof scope !== 'string' || scope.trim() === '') {
        return `job "${job.id}" has an invalid scope entry`;
      }
      if (/\s/.test(scope)) {
        return `job "${job.id}" scope must not contain whitespace`;
      }
    }
    for (const flag of ['needsSlot', 'garage', 'realtime'] as const) {
      if (typeof job[flag] !== 'boolean') {
        return `job "${job.id}" ${flag} must be a boolean`;
      }
    }
    if (
      !Number.isInteger(job.weight) ||
      job.weight < 1 ||
      job.weight > SCHEDULER_MAX_WEIGHT
    ) {
      return `job "${job.id}" has an invalid weight`;
    }
    if (job.workers !== 1) {
      return `job "${job.id}" has an invalid worker count`;
    }
  }
  return null;
}

function effectiveSlotFor(
  options: Options,
  env: Record<string, string | undefined>,
): { slot?: Slot; error?: string } {
  if (options.slot !== undefined) return { slot: options.slot };
  const raw = env.ISE_TEST_ENV;
  if (!isNonEmpty(raw)) return {};
  const value = raw.trim();
  if (value !== 't1' && value !== 't2') {
    return {
      error: `ISE_TEST_ENV="${raw}" is not a supported slot; expected t1 or t2`,
    };
  }
  return { slot: value };
}

function normalizeReadySlots(value: Slot[]): {
  slots: Slot[];
  error?: string;
} {
  if (!Array.isArray(value)) {
    return {
      slots: [],
      error: 'ready slot provider returned an invalid value',
    };
  }
  const seen = new Set<Slot>();
  for (const slot of value) {
    if (slot !== 't1' && slot !== 't2') {
      return {
        slots: [],
        error: `ready slot provider returned unsupported slot "${String(slot)}"`,
      };
    }
    seen.add(slot);
  }
  return { slots: (['t1', 't2'] as const).filter((slot) => seen.has(slot)) };
}

function createInterruptState(): InterruptState {
  const { promise, resolve } = Promise.withResolvers<RunnerInterruptSignal>();
  return {
    signal: null,
    controller: new AbortController(),
    controllers: new Set(),
    promise,
    resolve,
  };
}

function triggerInterrupt(
  state: InterruptState,
  signal: RunnerInterruptSignal,
): void {
  if (state.signal === null) {
    state.signal = signal;
    state.resolve(signal);
    state.controller.abort(new Error(`scheduler interrupted by ${signal}`));
  }
  for (const controller of state.controllers) controller.signal(signal);
}

function wrapperCommand(job: Job): string[] {
  if (job.backend === 'fast') {
    return ['bun', 'scripts/test/run-fast.ts', '--', ...job.files];
  }
  return ['bun', 'scripts/test/run-suite.ts', job.backend, '--', ...job.files];
}

function buildChildEnvironment(
  baseEnv: Record<string, string | undefined>,
  job: Job,
  grant: Grant,
): Record<string, string> {
  const scratch: Record<string, string | undefined> = { ...baseEnv };
  delete scratch[RUNNER_MARKER_ENV];
  if (job.backend === 'fast') {
    clearFastTestEnvironment(scratch);
    delete scratch.ISE_TEST_ENV;
  } else {
    if (grant.slot === undefined) {
      throw new Error('slot-requiring job is missing a granted slot');
    }
    scratch.ISE_TEST_ENV = grant.slot;
  }
  scratch[SCHEDULER_RESERVATION_ENV] = grant.token;
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(scratch)) {
    if (value !== undefined) env[key] = value;
  }
  return env;
}

function safeLogName(id: string): string {
  const cleaned = id.replace(/[^a-zA-Z0-9._-]+/g, '_').slice(0, 60);
  return cleaned === '' ? 'job' : cleaned;
}

function waitWithin(
  source: Promise<ExitOutcome>,
  timeoutMs: number,
): Promise<ExitOutcome | null> {
  const { promise, resolve } = Promise.withResolvers<ExitOutcome | null>();
  let settled = false;
  const timer = setTimeout(
    () => {
      if (settled) return;
      settled = true;
      resolve(null);
    },
    Math.max(1, timeoutMs),
  );
  source.then((outcome) => {
    if (settled) return;
    settled = true;
    clearTimeout(timer);
    resolve(outcome);
  });
  return promise;
}

function candidateSlotsFor(job: Job, context: RunContext): Slot[] {
  if (!job.needsSlot) return [];
  if (context.effectiveSlot !== undefined) return [context.effectiveSlot];
  return context.readySlots;
}

async function runOneJob(
  job: Job,
  index: number,
  context: RunContext,
): Promise<JobResult> {
  const { now, state } = context;
  const stdoutLog = join(
    context.runDir,
    `worker-${String(index + 1).padStart(2, '0')}-${safeLogName(job.id)}.stdout.log`,
  );
  const stderrLog = join(
    context.runDir,
    `worker-${String(index + 1).padStart(2, '0')}-${safeLogName(job.id)}.stderr.log`,
  );
  let result: JobResult | null = null;
  let grant: Grant | null = null;
  let child: SpawnedWorker | null = null;
  let controller: RunnerShutdownController | null = null;
  let spawnStart: number | null = null;

  try {
    result = {
      id: job.id,
      files: [...job.files],
      backend: job.backend,
      weight: job.weight,
      workers: job.workers,
      scopes: [...job.scopes],
      needsSlot: job.needsSlot,
      status: 'not_started',
      slot: null,
      command: [],
      stdoutLog,
      stderrLog,
      startedAt: null,
      endedAt: null,
      waitMs: 0,
      wallMs: 0,
      exitCode: null,
      signal: null,
      spawned: false,
      cleanupFailed: false,
      survivor: false,
      error: null,
    };
    if (state.signal !== null) {
      result.status = 'interrupted';
      result.error = `interrupted before start (${state.signal})`;
      result.endedAt = iso(now());
      return result;
    }
    const slots = candidateSlotsFor(job, context);
    const waitStart = now();
    try {
      const acquired = await context.acquire(
        job,
        slots,
        context.options,
        state.controller.signal,
      );
      if (
        typeof acquired.token !== 'string' ||
        acquired.token.trim() === '' ||
        typeof acquired.running !== 'function' ||
        typeof acquired.release !== 'function'
      ) {
        result.waitMs = Math.max(0, now() - waitStart);
        result.status = 'failed';
        result.error = 'admission returned an invalid grant';
        result.endedAt = iso(now());
        return result;
      }
      grant = acquired;
    } catch (error) {
      result.waitMs = Math.max(0, now() - waitStart);
      if (state.signal !== null) {
        result.status = 'interrupted';
        result.error = `interrupted while waiting for admission (${state.signal})`;
      } else {
        result.status = 'blocked';
        result.error = errorMessage(error);
      }
      result.endedAt = iso(now());
      return result;
    }
    result.waitMs = Math.max(0, now() - waitStart);

    if (job.needsSlot) {
      if (grant.slot === undefined || !slots.includes(grant.slot)) {
        result.status = 'failed';
        result.error = `admission returned an unexpected slot "${String(grant.slot)}"`;
        result.endedAt = iso(now());
        return result;
      }
      result.slot = grant.slot;
    } else if (grant.slot !== undefined) {
      result.status = 'failed';
      result.error = 'admission returned a slot for slot-free work';
      result.endedAt = iso(now());
      return result;
    }

    if (state.signal !== null) {
      result.status = 'interrupted';
      result.error = `interrupted before spawn (${state.signal})`;
      result.endedAt = iso(now());
      return result;
    }

    const argv = wrapperCommand(job);
    const childEnv = buildChildEnvironment(context.env, job, grant);
    result.command = argv;
    spawnStart = now();
    try {
      child = context.spawn({
        jobId: job.id,
        argv,
        env: childEnv,
        cwd: REPO_ROOT,
        stdoutPath: stdoutLog,
        stderrPath: stderrLog,
      });
    } catch (error) {
      result.spawned = false;
      result.status = 'failed';
      result.error = `spawn failed: ${errorMessage(error)}`;
      result.endedAt = iso(now());
      return result;
    }
    result.spawned = true;
    result.startedAt = iso(spawnStart);

    const activeController = createRunnerShutdownController({
      graceMs: context.graceMs,
    });
    controller = activeController;
    activeController.attach(child);
    state.controllers.add(activeController);
    if (state.signal !== null) activeController.signal(state.signal);

    let runningError: string | null = null;
    if (!Number.isInteger(child.pid) || child.pid <= 0) {
      runningError = `spawn returned an invalid pid "${String(child.pid)}"`;
      if (state.signal === null) activeController.signal('SIGTERM');
    } else {
      try {
        await grant.running(child.pid);
      } catch (error) {
        runningError = `failed to persist running child ${child.pid}: ${errorMessage(error)}`;
        if (state.signal === null) activeController.signal('SIGTERM');
      }
    }

    const worker = child;
    const exitPromise: Promise<ExitOutcome> = worker.exited.then(
      (code): ExitOutcome => ({ kind: 'exit', code }),
      (error): ExitOutcome => ({ kind: 'exit-error', error }),
    );
    const shutdownBoundMs = Math.max(50, context.graceMs * 2 + 100);
    const outcomes: Promise<ExitOutcome>[] = [exitPromise];
    outcomes.push(
      state.promise.then(async (signal): Promise<ExitOutcome> => {
        const outcome = await waitWithin(exitPromise, shutdownBoundMs);
        return outcome ?? { kind: 'survivor', signal };
      }),
    );
    if (runningError !== null) {
      outcomes.push(
        waitWithin(exitPromise, shutdownBoundMs).then(
          (outcome): ExitOutcome =>
            outcome ?? { kind: 'survivor', signal: 'SIGTERM' },
        ),
      );
    }
    const outcome = await Promise.race(outcomes);
    const ended = now();
    result.endedAt = iso(ended);
    if (spawnStart !== null) {
      result.wallMs = Math.max(0, ended - spawnStart);
    }

    if (outcome.kind === 'exit') {
      result.exitCode = outcome.code;
      result.signal = worker.signalCode ?? null;
      if (runningError !== null) {
        result.status = 'failed';
        result.error =
          result.error === null
            ? runningError
            : appendError(runningError, result.error);
      } else if (state.signal !== null) {
        result.status = 'interrupted';
        result.error = result.error ?? `interrupted by ${state.signal}`;
      } else if (result.signal !== null) {
        result.status = 'failed';
        result.error =
          result.error ?? `worker terminated by signal ${result.signal}`;
      } else if (outcome.code === 0) {
        result.status = 'passed';
      } else {
        result.status = 'failed';
        result.error =
          result.error ?? `worker exited with code ${outcome.code}`;
      }
    } else if (outcome.kind === 'exit-error') {
      result.status = 'failed';
      result.error = `worker exit could not be verified: ${errorMessage(outcome.error)}`;
    } else {
      result.status = 'failed';
      result.survivor = true;
      result.signal = worker.signalCode ?? null;
      result.error = `worker remained alive after ${outcome.signal} shutdown grace`;
    }
  } catch (error) {
    if (result === null) throw error;
    result.status = 'failed';
    result.error = appendError(result.error, errorMessage(error));
  } finally {
    if (controller !== null) state.controllers.delete(controller);
    if (grant !== null) {
      try {
        await grant.release();
      } catch (error) {
        if (result !== null) {
          result.cleanupFailed = true;
          result.error = appendError(
            result.error,
            `reservation release failed: ${errorMessage(error)}`,
          );
          if (result.status === 'passed') result.status = 'failed';
        }
      }
    }
    if (result !== null && result.endedAt === null) {
      const ended = now();
      result.endedAt = iso(ended);
      if (spawnStart !== null) {
        result.wallMs = Math.max(0, ended - spawnStart);
      }
    }
  }
  if (result === null) throw new Error('job result was not constructed');
  return result;
}

function aggregateExitCode(
  results: JobResult[],
  interruptedSignal: RunnerInterruptSignal | null,
): number {
  if (interruptedSignal !== null) return signalExitCode(interruptedSignal);
  let code = 0;
  const mark = (value: number): void => {
    if (code === 0) code = value;
  };
  for (const result of results) {
    if (result.status === 'passed' && !result.cleanupFailed) continue;
    if (
      result.status === 'failed' &&
      !result.cleanupFailed &&
      result.signal === null &&
      !result.survivor &&
      result.exitCode !== null &&
      result.exitCode > 0
    ) {
      mark(result.exitCode);
    } else {
      mark(1);
    }
  }
  return code;
}

function countResults(results: JobResult[]): RunSummary['counts'] {
  const countStatus = (status: JobStatus): number =>
    results.filter((result) => result.status === status).length;
  return {
    planned: results.length,
    started: results.filter((result) => result.spawned).length,
    completed: results.filter(
      (result) => result.exitCode !== null || result.signal !== null,
    ).length,
    passed: countStatus('passed'),
    failed: countStatus('failed'),
    interrupted: countStatus('interrupted'),
    blocked: countStatus('blocked'),
    notStarted: countStatus('not_started'),
  };
}

export async function orchestrateJobs(
  jobs: Job[],
  options: Options,
  deps: OrchestrateDeps = {},
): Promise<number> {
  const now = deps.now ?? Date.now;
  const acquireFn = deps.acquire ?? acquire;
  const spawnFn = deps.spawn ?? defaultSpawn;
  const readySlotsFn = deps.readySlots;
  const startSlotFn = deps.startSlot ?? startSlotEnvironment;
  const signalSource = deps.signalSource ?? processSignalSource;
  const log = deps.log ?? ((line: string) => console.log(line));
  const errorLog = deps.error ?? ((line: string) => console.error(line));
  const env: Record<string, string | undefined> =
    deps.env !== undefined ? { ...deps.env } : { ...process.env };

  const optionError = validateOptions(options);
  if (optionError !== null) {
    errorLog(`test:auto: ${optionError}`);
    return 2;
  }
  const jobsError = validateJobs(jobs);
  if (jobsError !== null) {
    errorLog(`test:auto: ${jobsError}`);
    return 2;
  }
  const slotResolution = effectiveSlotFor(options, env);
  if (slotResolution.error !== undefined) {
    errorLog(`test:auto: ${slotResolution.error}`);
    return 2;
  }
  if (isNonEmpty(env[SCHEDULER_RESERVATION_ENV])) {
    errorLog(
      `test:auto: nested scheduler invocation refused: ${SCHEDULER_RESERVATION_ENV} is already set`,
    );
    return 2;
  }
  if (jobs.length === 0) {
    log('test:auto: no jobs selected');
    return 0;
  }

  const effectiveSlot = slotResolution.slot;
  const state = createInterruptState();
  const onSigint = (): void => triggerInterrupt(state, 'SIGINT');
  const onSigterm = (): void => triggerInterrupt(state, 'SIGTERM');
  signalSource.on('SIGINT', onSigint);
  signalSource.on('SIGTERM', onSigterm);
  try {
    let readySlots: Slot[] = [];
    if (jobs.some((job) => job.needsSlot)) {
      const requestedSlots: Slot[] =
        effectiveSlot !== undefined ? [effectiveSlot] : ['t1', 't2'];
      let missingSlots: Slot[] = [];
      let refusedSlots: Array<{ slot: Slot; reason: string }> = [];
      if (readySlotsFn !== undefined) {
        let rawSlots: Slot[];
        try {
          rawSlots = await readySlotsFn(env);
        } catch (error) {
          if (state.signal !== null) return signalExitCode(state.signal);
          errorLog(
            `test:auto: failed to inspect ready slots: ${errorMessage(error)}`,
          );
          return 1;
        }
        if (state.signal !== null) return signalExitCode(state.signal);
        const normalized = normalizeReadySlots(rawSlots);
        if (normalized.error !== undefined) {
          errorLog(`test:auto: ${normalized.error}`);
          return 1;
        }
        readySlots = normalized.slots.filter((slot) =>
          requestedSlots.includes(slot),
        );
        if (options.autoStart === true) {
          missingSlots = requestedSlots.filter(
            (slot) => !readySlots.includes(slot),
          );
        }
      } else {
        const inspected = inspectRequestedSlots(requestedSlots, env);
        readySlots = inspected.ready;
        refusedSlots = inspected.refused;
        missingSlots = options.autoStart === true ? inspected.missing : [];
      }
      for (const refusal of refusedSlots) {
        errorLog(`test:auto: slot ${refusal.slot} refused: ${refusal.reason}`);
      }
      let startupFailures: Array<{ slot: Slot; reason: string }> = [];
      if (
        options.autoStart &&
        !refusedSlots.length &&
        missingSlots.length > 0
      ) {
        const startup = await startMissingSlots(missingSlots, env, {
          start: startSlotFn,
          shouldStop: () => state.signal !== null,
        });
        if (state.signal !== null) return signalExitCode(state.signal);
        startupFailures = startup.failures;
        for (const failure of startupFailures) {
          errorLog(
            `test:auto: failed to start test environment slot ${failure.slot}: ${failure.reason}`,
          );
        }
        for (const slot of startup.started) {
          if (!readySlots.includes(slot)) readySlots.push(slot);
        }
        readySlots = (['t1', 't2'] as const).filter((slot) =>
          readySlots.includes(slot),
        );
      }
      if (readySlots.length === 0) {
        const details = [
          ...refusedSlots.map(
            (refusal) => `slot ${refusal.slot} refused: ${refusal.reason}`,
          ),
          ...startupFailures.map(
            (failure) =>
              `slot ${failure.slot} startup failed: ${failure.reason}`,
          ),
        ];
        const suffix = details.length > 0 ? ` (${details.join('; ')})` : '';
        if (effectiveSlot !== undefined) {
          if (options.autoStart === true) {
            errorLog(
              `test:auto: test environment slot ${effectiveSlot} is not ready${suffix}; bounded --auto-start did not produce a ready slot.`,
            );
          } else {
            errorLog(
              `test:auto: test environment slot ${effectiveSlot} is not ready${suffix}; run "bun run test:env:up ${effectiveSlot}" or use --auto-start.`,
            );
          }
        } else if (options.autoStart === true) {
          errorLog(
            `test:auto: no ready test environment slot (t1 or t2)${suffix}; slot-requiring work cannot start after bounded --auto-start.`,
          );
        } else {
          errorLog(
            `test:auto: no ready test environment slot (t1 or t2)${suffix}; slot-requiring work cannot start. Start a slot explicitly with "bun run test:env:up".`,
          );
        }
        return 1;
      }
    }

    const runId = deps.runId ?? createRunId(now());
    const runDir = (deps.runDirectory ?? defaultRunDirectory)(runId);
    try {
      mkdirSync(runDir, { recursive: true, mode: 0o700 });
    } catch (error) {
      errorLog(
        `test:auto: cannot create run directory ${runDir}: ${errorMessage(error)}`,
      );
      return 1;
    }

    const context: RunContext = {
      options,
      effectiveSlot,
      readySlots,
      env,
      now,
      acquire: acquireFn,
      spawn: spawnFn,
      graceMs: Math.max(0, deps.graceMs ?? RUNNER_SHUTDOWN_GRACE_MS),
      state,
      runDir,
    };
    const results = await Promise.all(
      jobs.map((job, index) => runOneJob(job, index, context)),
    );
    const sorted = [...results].sort((left, right) =>
      left.id < right.id ? -1 : left.id > right.id ? 1 : 0,
    );
    let exitCode = aggregateExitCode(sorted, state.signal);
    const summary: RunSummary = {
      schemaVersion: 1,
      runId,
      maxWorkers: options.maxWorkers,
      waitTimeout: options.waitTimeout,
      requestedSlot: effectiveSlot ?? null,
      selectedFiles: jobs.flatMap((job) => [...job.files]),
      results: sorted,
      counts: countResults(sorted),
      exitCode,
    };
    try {
      writeFileSync(
        join(runDir, 'summary.json'),
        `${JSON.stringify(summary, null, 2)}\n`,
        { mode: 0o600 },
      );
    } catch (error) {
      errorLog(
        `test:auto: failed to write summary.json in ${runDir}: ${errorMessage(error)}`,
      );
      if (exitCode === 0) exitCode = 1;
      summary.exitCode = exitCode;
    }
    for (const result of sorted) {
      const details = [`test:auto: ${result.id} ${result.status}`];
      if (result.exitCode !== null) details.push(`exit ${result.exitCode}`);
      if (result.error !== null) details.push(result.error);
      log(`${details.join(' - ')} (${result.files.join(', ')})`);
    }
    log(
      `test:auto: ${summary.counts.passed} passed, ${summary.counts.failed} failed, ${summary.counts.interrupted} interrupted, ${summary.counts.blocked} blocked, ${summary.counts.notStarted} not started`,
    );
    return exitCode;
  } finally {
    signalSource.off('SIGINT', onSigint);
    signalSource.off('SIGTERM', onSigterm);
  }
}

export async function runJobs(jobs: Job[], options: Options): Promise<number> {
  return orchestrateJobs(jobs, options);
}
