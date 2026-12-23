import { CAPACITY_BOUNDS, type CapacityScenario } from './scenario';
import { redactDiagnostic } from './simulate';

export interface RetryableOperation<T> {
  /** Deterministic adapter; no network, database or timer I/O. */
  execute: (attempt: number, signal: AbortSignal) => Promise<T>;
  maxRetries: number;
  signal?: AbortSignal;
  /** Optional synthetic clock for deterministic backoff accounting. */
  now?: () => number;
}

export interface RetryResult<T> {
  ok: boolean;
  value: T | null;
  attempts: number;
  cancelled: boolean;
  error: string | null;
  backoffMs: number;
}

/**
 * Bounded retry with cancellation. Backoff is computed deterministically
 * without scheduling timers, so no orphan timers or handles remain.
 */
export async function runBoundedRetry<T>(
  operation: RetryableOperation<T>,
): Promise<RetryResult<T>> {
  const maxRetries = Math.min(
    Math.max(0, Math.floor(operation.maxRetries)),
    CAPACITY_BOUNDS.maxRetries,
  );
  const now = operation.now ?? (() => Date.now());
  const start = now();
  let attempts = 0;
  let backoffMs = 0;

  while (attempts <= maxRetries) {
    if (operation.signal?.aborted) {
      return {
        ok: false,
        value: null,
        attempts,
        cancelled: true,
        error: 'cancelled',
        backoffMs,
      };
    }
    attempts += 1;
    try {
      const value = await operation.execute(
        attempts,
        operation.signal ?? new AbortController().signal,
      );
      if (operation.signal?.aborted) {
        return {
          ok: false,
          value: null,
          attempts,
          cancelled: true,
          error: 'cancelled_after_success',
          backoffMs,
        };
      }
      return {
        ok: true,
        value,
        attempts,
        cancelled: false,
        error: null,
        backoffMs,
      };
    } catch (cause) {
      const message = redactDiagnostic(
        cause instanceof Error ? cause.message : String(cause),
      );
      if (operation.signal?.aborted) {
        return {
          ok: false,
          value: null,
          attempts,
          cancelled: true,
          error: 'cancelled',
          backoffMs,
        };
      }
      if (attempts > maxRetries) {
        return {
          ok: false,
          value: null,
          attempts,
          cancelled: false,
          error: message,
          backoffMs,
        };
      }
      backoffMs += Math.min(50 * 2 ** (attempts - 1), 200);
    }
  }
  return {
    ok: false,
    value: null,
    attempts,
    cancelled: false,
    error: 'retry_budget_exhausted',
    backoffMs: Math.max(0, now() - start),
  };
}

interface RegisteredSession {
  controller: AbortController;
  onParentAbort: () => void;
}

/** Cancels active synthetic sessions on demand without leaking controllers. */
export class CapacityCancellation {
  private readonly controller = new AbortController();
  private readonly sessions = new Set<RegisteredSession>();

  get signal(): AbortSignal {
    return this.controller.signal;
  }

  /** Number of parent abort listeners currently attached. */
  get activeListenerCount(): number {
    return this.sessions.size;
  }

  registerSession(): AbortSignal {
    const child = new AbortController();
    const entry: RegisteredSession = {
      controller: child,
      onParentAbort: () => {
        this.detach(entry);
        child.abort();
      },
    };
    this.sessions.add(entry);
    if (this.controller.signal.aborted) {
      entry.onParentAbort();
    } else {
      this.controller.signal.addEventListener('abort', entry.onParentAbort, {
        once: true,
      });
    }
    return child.signal;
  }

  private detach(entry: RegisteredSession): void {
    this.controller.signal.removeEventListener('abort', entry.onParentAbort);
    this.sessions.delete(entry);
  }

  cancel(reason = 'capacity-cancelled'): void {
    this.controller.abort(reason);
    for (const entry of this.sessions) {
      this.detach(entry);
      entry.controller.abort(reason);
    }
    this.sessions.clear();
  }

  release(): void {
    for (const entry of this.sessions) this.detach(entry);
    this.sessions.clear();
  }
}

export interface FixtureRecord {
  id: string;
  cleanup: () => void;
}

/**
 * Tracks in-memory synthetic fixtures and releases every one of them exactly
 * once on cleanup, including when a caller cancels mid-run.
 */
export class FixtureRegistry {
  private readonly fixtures = new Map<string, FixtureRecord>();

  register(id: string, cleanup: () => void): void {
    if (this.fixtures.has(id)) {
      throw new Error(`duplicate fixture: ${redactDiagnostic(id)}`);
    }
    if (this.fixtures.size >= CAPACITY_BOUNDS.maxFixtures) {
      throw new Error('fixture budget exhausted');
    }
    this.fixtures.set(id, { id, cleanup });
  }

  get size(): number {
    return this.fixtures.size;
  }

  /**
   * Releases every registered fixture exactly once, even when a cleanup throws.
   * Each fixture is removed before its cleanup runs; cleanup errors are
   * collected and returned so a later call never re-releases an entry.
   */
  releaseAll(): { released: number; errors: string[] } {
    let released = 0;
    const errors: string[] = [];
    for (const fixture of [...this.fixtures.values()]) {
      this.fixtures.delete(fixture.id);
      try {
        fixture.cleanup();
        released += 1;
      } catch (error) {
        errors.push(
          redactDiagnostic(
            `fixture=${fixture.id} cleanup_error=${error instanceof Error ? error.message : String(error)}`,
          ),
        );
      }
    }
    return { released, errors };
  }
}

/** Normalizes object keys before matching sensitive-name patterns. */
function isSensitiveKey(key: string): boolean {
  const normalized = key.replace(/[^a-z0-9]/gi, '').toLowerCase();
  return /(?:password|passphrase|token|secret|apikey|authorization|cookie)/.test(
    normalized,
  );
}

/** Sanitizes a report object before printing or writing it to disk. */
export function sanitizeCapacityReport<T>(value: T): T {
  if (typeof value === 'string') {
    return redactDiagnostic(value) as T;
  }
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeCapacityReport(item)) as T;
  }
  if (value && typeof value === 'object') {
    const entries = Object.entries(value)
      .filter(([key]) => !isSensitiveKey(key))
      .map(([key, item]) => [key, sanitizeCapacityReport(item)]);
    return Object.fromEntries(entries) as T;
  }
  return value;
}

/** Verifies the scenario's resource ceilings before any execution. */
export function assertScenarioWithinBounds(scenario: CapacityScenario): void {
  if (scenario.maxSessions > CAPACITY_BOUNDS.maxSessions) {
    throw new Error('maxSessions exceeds offline bound');
  }
  if (scenario.iterations > CAPACITY_BOUNDS.maxIterations) {
    throw new Error('iterations exceeds offline bound');
  }
  if (scenario.maxDurationMs > CAPACITY_BOUNDS.maxDurationMs) {
    throw new Error('maxDurationMs exceeds offline bound');
  }
  if (scenario.maxRetries > CAPACITY_BOUNDS.maxRetries) {
    throw new Error('maxRetries exceeds offline bound');
  }
}
