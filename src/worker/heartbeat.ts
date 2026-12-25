import { mkdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

export const DEFAULT_WORKER_HEARTBEAT_FILE = '/tmp/iserve-worker-heartbeat';
export const DEFAULT_WORKER_HEARTBEAT_INTERVAL_MS = 10_000;
export const WORKER_HEARTBEAT_MAX_AGE_MS = 60_000;

export interface WorkerHeartbeatOptions {
  path?: string;
  intervalMs?: number;
  /** Optional liveness probe; the heartbeat is touched only after it resolves. */
  probe?: () => Promise<void> | void;
  now?: () => Date;
}

export interface WorkerHeartbeat {
  stop(): void;
  /** Resolves when the initial heartbeat tick settled. */
  ready: Promise<boolean>;
  tick(): Promise<boolean>;
}

export function resetWorkerHeartbeat(
  path: string = DEFAULT_WORKER_HEARTBEAT_FILE,
): void {
  rmSync(path, { force: true });
}

export function touchWorkerHeartbeat(
  path: string,
  now: Date = new Date(),
): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${now.toISOString()}\n`);
}

export function isWorkerHeartbeatFresh(
  path: string,
  nowMs: number = Date.now(),
  maxAgeMs: number = WORKER_HEARTBEAT_MAX_AGE_MS,
): boolean {
  try {
    const stats = statSync(path);
    const age = nowMs - stats.mtimeMs;
    return age >= -5_000 && age <= maxAgeMs;
  } catch {
    return false;
  }
}

export function startWorkerHeartbeat(
  options: WorkerHeartbeatOptions = {},
): WorkerHeartbeat {
  const path = options.path ?? DEFAULT_WORKER_HEARTBEAT_FILE;
  const intervalMs = Math.max(
    1000,
    options.intervalMs ?? DEFAULT_WORKER_HEARTBEAT_INTERVAL_MS,
  );
  const now = options.now ?? (() => new Date());
  let stopped = false;
  let inFlight = false;

  const tick = async (): Promise<boolean> => {
    if (stopped || inFlight) return false;
    inFlight = true;
    try {
      if (options.probe) {
        await options.probe();
      }
      if (stopped) return false;
      touchWorkerHeartbeat(path, now());
      return true;
    } catch {
      return false;
    } finally {
      inFlight = false;
    }
  };

  const timer = setInterval(() => {
    void tick();
  }, intervalMs);
  timer.unref?.();
  const ready = tick();

  return {
    stop() {
      stopped = true;
      clearInterval(timer);
    },
    ready,
    tick,
  };
}
