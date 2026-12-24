export const EVALUATOR_MAX_ATTEMPTS = 3;
export const EVALUATOR_RETRY_BASE_DELAY_MS = 500;
export const EVALUATOR_OPERATION_DEADLINE_MS = 60_000;

export type EvaluatorFailureClass = 'transient' | 'permanent' | 'malformed';

export interface EvaluatorFailureClassification {
  failureClass: EvaluatorFailureClass;
  retryAfterMs?: number;
}

const EVALUATOR_CODE_CLASSES: Record<string, EvaluatorFailureClass> = {
  EVALUATOR_RATE_LIMITED: 'transient',
  EVALUATOR_UNAVAILABLE: 'transient',
  EVALUATOR_TIMEOUT: 'transient',
  EVALUATOR_NETWORK_ERROR: 'transient',
  EVALUATOR_PROVIDER_UNAVAILABLE: 'transient',
  EVALUATOR_PROVIDER_ERROR: 'transient',
  EVALUATOR_AUTH_FAILED: 'permanent',
  EVALUATOR_BAD_REQUEST: 'permanent',
  EVALUATOR_MALFORMED_RESPONSE: 'malformed',
};

function readErrorCode(error: unknown): string | null {
  if (typeof error !== 'object' || error === null) return null;
  if (
    'code' in error &&
    typeof error.code === 'string' &&
    error.code.startsWith('EVALUATOR_')
  ) {
    return error.code;
  }
  if (error instanceof Error) {
    const message = error.message.trim();
    if (/^EVALUATOR_[A-Z0-9_]+$/.test(message)) return message;
  }
  return null;
}

function readRetryAfterMs(error: unknown): number | undefined {
  if (typeof error !== 'object' || error === null) return undefined;
  if (
    'retryAfterMs' in error &&
    typeof error.retryAfterMs === 'number' &&
    Number.isFinite(error.retryAfterMs) &&
    error.retryAfterMs >= 0
  ) {
    return Math.ceil(error.retryAfterMs);
  }
  if (
    'retryAfterSeconds' in error &&
    typeof error.retryAfterSeconds === 'number' &&
    Number.isFinite(error.retryAfterSeconds) &&
    error.retryAfterSeconds >= 0
  ) {
    return Math.ceil(error.retryAfterSeconds * 1000);
  }
  return undefined;
}

export function parseRetryAfterMs(
  headerValue: string | null,
  nowMs: number,
): number | undefined {
  if (headerValue === null) return undefined;
  const trimmed = headerValue.trim();
  if (trimmed === '') return undefined;
  if (/^\d+(?:\.\d+)?$/.test(trimmed)) {
    const seconds = Number(trimmed);
    if (!Number.isFinite(seconds)) return undefined;
    return Math.max(0, Math.ceil(seconds * 1000));
  }
  const timestamp = Date.parse(trimmed);
  if (Number.isNaN(timestamp)) return undefined;
  return Math.max(0, timestamp - nowMs);
}

export function classifyEvaluatorFailure(
  error: unknown,
): EvaluatorFailureClassification {
  const code = readErrorCode(error);
  const retryAfterMs = readRetryAfterMs(error);
  const withRetryAfter = (
    failureClass: EvaluatorFailureClass,
  ): EvaluatorFailureClassification =>
    retryAfterMs === undefined
      ? { failureClass }
      : { failureClass, retryAfterMs };

  if (code !== null) {
    const failureClass = EVALUATOR_CODE_CLASSES[code];
    if (failureClass !== undefined) return withRetryAfter(failureClass);
  }
  if (error instanceof Error) {
    if (error.name === 'TimeoutError' || error.name === 'AbortError') {
      return withRetryAfter('transient');
    }
    if (error instanceof TypeError) return withRetryAfter('transient');
  }
  // Unclassified failures are treated as permanent to avoid duplicate spend.
  return withRetryAfter('permanent');
}

export function computeEvaluatorRetryDelayMs(
  attempt: number,
  retryAfterMs?: number,
): number {
  const normalizedAttempt = Number.isFinite(attempt)
    ? Math.max(1, Math.floor(attempt))
    : 1;
  const backoffMs =
    EVALUATOR_RETRY_BASE_DELAY_MS * 2 ** Math.min(normalizedAttempt - 1, 10);
  if (
    typeof retryAfterMs === 'number' &&
    Number.isFinite(retryAfterMs) &&
    retryAfterMs >= 0
  ) {
    return Math.max(backoffMs, Math.ceil(retryAfterMs));
  }
  return backoffMs;
}

export function throwIfEvaluatorAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw signal.reason ?? new DOMException('Aborted', 'AbortError');
  }
}

export async function abortableEvaluatorSleep(
  delayMs: number,
  signal?: AbortSignal,
): Promise<void> {
  throwIfEvaluatorAborted(signal);
  if (!Number.isFinite(delayMs) || delayMs <= 0) return;
  const { promise, resolve, reject } = Promise.withResolvers<void>();
  let settled = false;
  const onAbort = () => {
    if (settled) return;
    settled = true;
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
    reject(signal?.reason ?? new DOMException('Aborted', 'AbortError'));
  };
  const timer = setTimeout(() => {
    if (settled) return;
    settled = true;
    signal?.removeEventListener('abort', onAbort);
    resolve();
  }, delayMs);
  signal?.addEventListener('abort', onAbort, { once: true });
  await promise;
}

export interface EvaluatorAttemptFailure {
  failureClass: EvaluatorFailureClass;
  failureCode: string;
  retryAfterMs?: number;
}

export type EvaluatorAttemptOutcome<T> =
  | { ok: true; value: T }
  | { ok: false; failure: EvaluatorAttemptFailure };

export interface EvaluatorAttemptContext {
  attempt: number;
  maxAttempts: number;
  deadlineAtMs: number;
  signal?: AbortSignal;
}

export interface RunEvaluatorAttemptsOptions<T> {
  maxAttempts: number;
  operationDeadlineMs?: number;
  now?: () => number;
  sleep?: (delayMs: number, signal?: AbortSignal) => Promise<void>;
  signal?: AbortSignal;
  attempt: (context: EvaluatorAttemptContext) => Promise<EvaluatorAttemptOutcome<T>>;
  onRetryScheduled?: (info: {
    attempt: number;
    delayMs: number;
    failureClass: EvaluatorFailureClass;
  }) => void;
}

export type RunEvaluatorAttemptsResult<T> =
  | { ok: true; value: T; attempts: number }
  | { ok: false; failureCode: string; attempts: number };

async function sleepWithCancellation(
  sleep: (delayMs: number, signal?: AbortSignal) => Promise<void>,
  delayMs: number,
  signal?: AbortSignal,
): Promise<void> {
  throwIfEvaluatorAborted(signal);
  if (!signal) {
    await sleep(delayMs, signal);
    throwIfEvaluatorAborted(signal);
    return;
  }
  const { promise, resolve, reject } = Promise.withResolvers<void>();
  let settled = false;
  const finish = (fn: () => void) => {
    if (settled) return;
    settled = true;
    signal.removeEventListener('abort', onAbort);
    fn();
  };
  const onAbort = () => {
    finish(() =>
      reject(signal.reason ?? new DOMException('Aborted', 'AbortError')),
    );
  };
  signal.addEventListener('abort', onAbort, { once: true });
  Promise.resolve()
    .then(() => sleep(delayMs, signal))
    .then(
      () => finish(resolve),
      (error: unknown) => finish(() => reject(error)),
    );
  await promise;
  throwIfEvaluatorAborted(signal);
}

export async function runEvaluatorAttempts<T>(
  options: RunEvaluatorAttemptsOptions<T>,
): Promise<RunEvaluatorAttemptsResult<T>> {
  const now = options.now ?? (() => Date.now());
  const sleep = options.sleep ?? abortableEvaluatorSleep;
  const rawMaxAttempts = Number.isFinite(options.maxAttempts)
    ? Math.floor(options.maxAttempts)
    : 1;
  const maxAttempts = Math.min(
    EVALUATOR_MAX_ATTEMPTS,
    Math.max(1, rawMaxAttempts),
  );
  const requestedDeadlineMs = options.operationDeadlineMs;
  const operationDeadlineMs =
    typeof requestedDeadlineMs === 'number' &&
    Number.isFinite(requestedDeadlineMs)
      ? Math.max(0, requestedDeadlineMs)
      : EVALUATOR_OPERATION_DEADLINE_MS;
  const deadlineAtMs = now() + operationDeadlineMs;
  let attempts = 0;
  let lastFailureCode = 'EVALUATION_FAILED';

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    throwIfEvaluatorAborted(options.signal);
    if (now() >= deadlineAtMs) {
      return {
        ok: false,
        failureCode:
          attempts === 0 ? 'EVALUATOR_TIMEOUT' : lastFailureCode,
        attempts,
      };
    }

    attempts = attempt;
    const outcome = await options.attempt({
      attempt,
      maxAttempts,
      deadlineAtMs,
      signal: options.signal,
    });
    throwIfEvaluatorAborted(options.signal);

    if (outcome.ok) {
      return { ok: true, value: outcome.value, attempts };
    }

    lastFailureCode = outcome.failure.failureCode;
    if (outcome.failure.failureClass === 'permanent') break;
    if (attempt >= maxAttempts) break;

    const delayMs = computeEvaluatorRetryDelayMs(
      attempt,
      outcome.failure.retryAfterMs,
    );
    const remainingMs = deadlineAtMs - now();
    if (remainingMs <= 0 || delayMs >= remainingMs) break;

    options.onRetryScheduled?.({
      attempt,
      delayMs,
      failureClass: outcome.failure.failureClass,
    });
    await sleepWithCancellation(sleep, delayMs, options.signal);
  }

  return { ok: false, failureCode: lastFailureCode, attempts };
}
