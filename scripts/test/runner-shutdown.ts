export type RunnerInterruptSignal = 'SIGINT' | 'SIGTERM';

/** Grace between forwarding a signal to the direct child and SIGKILL. */
export const RUNNER_SHUTDOWN_GRACE_MS = 5_000;

export function signalExitCode(signal: RunnerInterruptSignal): number {
  return signal === 'SIGINT' ? 130 : 143;
}

export function cleanupFailureExitCode(
  exitCode: number,
  cleanupFailed: boolean,
): number {
  return cleanupFailed && exitCode === 0 ? 1 : exitCode;
}

export interface RunnerChildProcess {
  pid: number;
  kill(signal: RunnerInterruptSignal | 'SIGKILL'): void;
  exited: Promise<number>;
}

export interface RunnerShutdownResult {
  exited: boolean;
  rejected: boolean;
  requiredSigkill: boolean;
}

export interface RunnerShutdownController {
  attach(child: RunnerChildProcess): void;
  signal(signal: RunnerInterruptSignal): void;
  ensureExited(): Promise<RunnerShutdownResult>;
  readonly interruptedSignal: RunnerInterruptSignal | null;
  readonly childExited: boolean;
  readonly childExitRejected: boolean;
  readonly sigkillSent: boolean;
}

/**
 * Bounded shutdown state for one direct test child. Repeated signals never
 * start a second cleanup: the first signal begins the shutdown task, a later
 * signal re-forwards the original signal once, and SIGKILL is sent only to the
 * attached direct child after the grace window. Only the direct child PID is
 * ever signalled; process groups are not touched.
 */
export function createRunnerShutdownController(
  options: { graceMs?: number } = {},
): RunnerShutdownController {
  const graceMs = Math.max(0, options.graceMs ?? RUNNER_SHUTDOWN_GRACE_MS);
  let child: RunnerChildProcess | null = null;
  let exited = false;
  let rejected = false;
  let shutdownTask: Promise<void> | null = null;
  let sigkillSent = false;
  let resentSignal = false;
  let interruptedSignal: RunnerInterruptSignal | null = null;

  const markExited = (wasRejected: boolean): void => {
    exited = true;
    if (wasRejected) rejected = true;
  };

  const killDirect = (signal: RunnerInterruptSignal | 'SIGKILL'): void => {
    if (child === null) return;
    try {
      child.kill(signal);
    } catch {
      // The direct child may already have exited.
    }
  };

  const waitForExit = (
    target: RunnerChildProcess,
    timeoutMs: number,
  ): Promise<boolean> => {
    const { promise, resolve } = Promise.withResolvers<boolean>();
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      resolve(false);
    }, timeoutMs);
    const finish = (wasRejected: boolean): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      markExited(wasRejected);
      resolve(true);
    };
    target.exited.then(
      () => finish(false),
      () => finish(true),
    );
    return promise;
  };

  const beginShutdown = (signal: RunnerInterruptSignal): Promise<void> => {
    if (shutdownTask !== null) return shutdownTask;
    const target = child;
    if (target === null) return Promise.resolve();
    try {
      target.kill(signal);
    } catch {
      // The direct child may already have exited.
    }
    shutdownTask = (async () => {
      const done = await waitForExit(target, graceMs);
      if (done) return;
      sigkillSent = true;
      try {
        target.kill('SIGKILL');
      } catch {
        // The direct child exited between the grace check and the kill.
      }
      const killed = await waitForExit(target, graceMs);
      if (!killed) markExited(true);
    })();
    return shutdownTask;
  };

  return {
    attach(target) {
      child = target;
      void target.exited.then(
        () => markExited(false),
        () => markExited(true),
      );
    },
    signal(signal) {
      if (interruptedSignal === null) interruptedSignal = signal;
      if (child === null || exited) return;
      if (shutdownTask === null) {
        void beginShutdown(interruptedSignal);
        return;
      }
      if (!sigkillSent && !resentSignal) {
        resentSignal = true;
        killDirect(interruptedSignal);
      }
    },
    async ensureExited() {
      if (child === null) {
        return { exited: true, rejected, requiredSigkill: sigkillSent };
      }
      if (!exited) {
        if (shutdownTask === null) {
          void beginShutdown(interruptedSignal ?? 'SIGTERM');
        }
        if (shutdownTask !== null) await shutdownTask;
        if (!exited) {
          try {
            await child.exited;
            markExited(false);
          } catch {
            markExited(true);
          }
        }
      }
      return { exited, rejected, requiredSigkill: sigkillSent };
    },
    get interruptedSignal() {
      return interruptedSignal;
    },
    get childExited() {
      return exited;
    },
    get childExitRejected() {
      return rejected;
    },
    get sigkillSent() {
      return sigkillSent;
    },
  };
}
