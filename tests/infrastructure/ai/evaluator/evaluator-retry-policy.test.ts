import { describe, expect, test } from 'bun:test';
import {
  abortableEvaluatorSleep,
  classifyEvaluatorFailure,
  computeEvaluatorRetryDelayMs,
  EVALUATOR_MAX_ATTEMPTS,
  EVALUATOR_OPERATION_DEADLINE_MS,
  EVALUATOR_RETRY_BASE_DELAY_MS,
  parseRetryAfterMs,
  runEvaluatorAttempts,
  type EvaluatorAttemptContext,
  type EvaluatorAttemptOutcome,
} from '../../../../src/infrastructure/ai/evaluator/retry-policy';
import { GeminiEvaluatorError } from '../../../../src/infrastructure/ai/evaluator/gemini-evaluator-adapter';

function abortedSignal(): AbortSignal {
  const controller = new AbortController();
  controller.abort();
  return controller.signal;
}

function makeClock(startMs = 1_000) {
  let currentMs = startMs;
  return {
    now: () => currentMs,
    advance: (ms: number) => {
      currentMs += ms;
    },
  };
}

describe('evaluator retry taxonomy', () => {
  test('classifies provider error codes into transient, permanent, and malformed', () => {
    expect(
      classifyEvaluatorFailure(
        new GeminiEvaluatorError('EVALUATOR_RATE_LIMITED', 'rate limited', 429),
      ).failureClass,
    ).toBe('transient');
    expect(
      classifyEvaluatorFailure(
        new GeminiEvaluatorError('EVALUATOR_UNAVAILABLE', 'unavailable', 503),
      ).failureClass,
    ).toBe('transient');
    expect(
      classifyEvaluatorFailure(
        new GeminiEvaluatorError('EVALUATOR_TIMEOUT', 'timeout'),
      ).failureClass,
    ).toBe('transient');
    expect(
      classifyEvaluatorFailure(
        new GeminiEvaluatorError('EVALUATOR_NETWORK_ERROR', 'network'),
      ).failureClass,
    ).toBe('transient');
    expect(
      classifyEvaluatorFailure(
        new GeminiEvaluatorError('EVALUATOR_AUTH_FAILED', 'auth', 401),
      ).failureClass,
    ).toBe('permanent');
    expect(
      classifyEvaluatorFailure(
        new GeminiEvaluatorError('EVALUATOR_BAD_REQUEST', 'bad request', 400),
      ).failureClass,
    ).toBe('permanent');
    expect(
      classifyEvaluatorFailure(
        new GeminiEvaluatorError(
          'EVALUATOR_MALFORMED_RESPONSE',
          'bad payload',
          200,
        ),
      ).failureClass,
    ).toBe('malformed');
  });

  test('classifies unclassified errors conservatively as permanent', () => {
    expect(classifyEvaluatorFailure(new Error('unexpected bug')).failureClass).toBe(
      'permanent',
    );
    expect(classifyEvaluatorFailure('not an error').failureClass).toBe(
      'permanent',
    );
  });

  test('preserves Retry-After milliseconds on classification', () => {
    const result = classifyEvaluatorFailure(
      new GeminiEvaluatorError(
        'EVALUATOR_RATE_LIMITED',
        'rate limited',
        429,
        2_500,
      ),
    );
    expect(result).toEqual({
      failureClass: 'transient',
      retryAfterMs: 2_500,
    });
  });
});

describe('parseRetryAfterMs', () => {
  test('parses seconds and HTTP dates bounded at zero', () => {
    expect(parseRetryAfterMs('2', 1_000)).toBe(2_000);
    expect(parseRetryAfterMs('0', 1_000)).toBe(0);
    expect(
      parseRetryAfterMs(new Date(5_000).toUTCString(), 1_000),
    ).toBe(4_000);
    expect(
      parseRetryAfterMs(new Date(500).toUTCString(), 1_000),
    ).toBe(0);
    expect(parseRetryAfterMs(null, 1_000)).toBeUndefined();
    expect(parseRetryAfterMs('', 1_000)).toBeUndefined();
    expect(parseRetryAfterMs('not-a-date', 1_000)).toBeUndefined();
  });
});

describe('evaluator retry delay policy', () => {
  test('uses bounded exponential backoff and prefers a larger Retry-After hint', () => {
    expect(EVALUATOR_RETRY_BASE_DELAY_MS).toBe(500);
    expect(computeEvaluatorRetryDelayMs(1)).toBe(500);
    expect(computeEvaluatorRetryDelayMs(2)).toBe(1_000);
    expect(computeEvaluatorRetryDelayMs(1, 2_500)).toBe(2_500);
    expect(computeEvaluatorRetryDelayMs(2, 200)).toBe(1_000);
    expect(computeEvaluatorRetryDelayMs(1, 0)).toBe(500);
  });

  test('caps attempts at three total attempts', async () => {
    let calls = 0;
    const result = await runEvaluatorAttempts({
      maxAttempts: 10,
      operationDeadlineMs: 60_000,
      now: () => 1_000,
      sleep: async () => {},
      attempt: async () => {
        calls += 1;
        return {
          ok: false,
          failure: {
            failureClass: 'transient',
            failureCode: 'EVALUATOR_PROVIDER_ERROR',
          },
        };
      },
    });
    expect(EVALUATOR_MAX_ATTEMPTS).toBe(3);
    expect(calls).toBe(3);
    expect(result).toEqual({
      ok: false,
      failureCode: 'EVALUATOR_PROVIDER_ERROR',
      attempts: 3,
    });
  });
});

describe('runEvaluatorAttempts', () => {
  test('returns success on the first attempt without sleeping', async () => {
    const sleeps: number[] = [];
    const attempts: EvaluatorAttemptContext[] = [];
    const result = await runEvaluatorAttempts({
      maxAttempts: 3,
      now: () => 1_000,
      sleep: async (ms) => {
        sleeps.push(ms);
      },
      attempt: async (context) => {
        attempts.push(context);
        return { ok: true, value: 'judgment' };
      },
    });
    expect(result).toEqual({ ok: true, value: 'judgment', attempts: 1 });
    expect(attempts.map((entry) => entry.attempt)).toEqual([1]);
    expect(sleeps).toEqual([]);
  });

  test('retries a transient failure with bounded backoff and accounts each attempt', async () => {
    const clock = makeClock();
    const sleeps: number[] = [];
    const usage: Array<{ attempt: number; status: string }> = [];
    const terminal: Array<{ status: string }> = [];
    const result = await runEvaluatorAttempts<string>({
      maxAttempts: 3,
      now: clock.now,
      sleep: async (ms) => {
        sleeps.push(ms);
        clock.advance(ms);
      },
      attempt: async ({ attempt }) => {
        if (attempt === 1) {
          usage.push({ attempt, status: 'failed' });
          return {
            ok: false,
            failure: {
              failureClass: 'transient',
              failureCode: 'EVALUATOR_PROVIDER_ERROR',
            },
          };
        }
        usage.push({ attempt, status: 'succeeded' });
        return { ok: true, value: 'recovered' };
      },
    });
    if (result.ok) terminal.push({ status: 'completed' });
    expect(result).toEqual({ ok: true, value: 'recovered', attempts: 2 });
    expect(sleeps).toEqual([500]);
    expect(usage).toEqual([
      { attempt: 1, status: 'failed' },
      { attempt: 2, status: 'succeeded' },
    ]);
    expect(terminal).toEqual([{ status: 'completed' }]);
  });

  test('does not retry permanent failures', async () => {
    const sleeps: number[] = [];
    let calls = 0;
    const result = await runEvaluatorAttempts({
      maxAttempts: 3,
      now: () => 1_000,
      sleep: async (ms) => {
        sleeps.push(ms);
      },
      attempt: async (): Promise<EvaluatorAttemptOutcome<never>> => {
        calls += 1;
        return {
          ok: false,
          failure: {
            failureClass: 'permanent',
            failureCode: 'EVALUATOR_PROVIDER_ERROR',
          },
        };
      },
    });
    expect(calls).toBe(1);
    expect(sleeps).toEqual([]);
    expect(result).toEqual({
      ok: false,
      failureCode: 'EVALUATOR_PROVIDER_ERROR',
      attempts: 1,
    });
  });

  test('retries malformed responses up to the three-attempt cap and preserves the last failure code', async () => {
    const clock = makeClock();
    const sleeps: number[] = [];
    const attempts: number[] = [];
    const result = await runEvaluatorAttempts({
      maxAttempts: 3,
      now: clock.now,
      sleep: async (ms) => {
        sleeps.push(ms);
        clock.advance(ms);
      },
      attempt: async ({ attempt }) => {
        attempts.push(attempt);
        return {
          ok: false,
          failure: {
            failureClass: 'malformed',
            failureCode: 'INVALID_PROVIDER_JUDGMENT',
          },
        };
      },
    });
    expect(attempts).toEqual([1, 2, 3]);
    expect(sleeps).toEqual([500, 1_000]);
    expect(result).toEqual({
      ok: false,
      failureCode: 'INVALID_PROVIDER_JUDGMENT',
      attempts: 3,
    });
  });

  test('respects Retry-After for the retry delay', async () => {
    const clock = makeClock();
    const sleeps: number[] = [];
    const result = await runEvaluatorAttempts<string>({
      maxAttempts: 3,
      now: clock.now,
      sleep: async (ms) => {
        sleeps.push(ms);
        clock.advance(ms);
      },
      attempt: async ({ attempt }) => {
        if (attempt === 1) {
          return {
            ok: false,
            failure: {
              failureClass: 'transient',
              failureCode: 'EVALUATOR_PROVIDER_ERROR',
              retryAfterMs: 1_750,
            },
          };
        }
        return { ok: true, value: 'recovered' };
      },
    });
    expect(sleeps).toEqual([1_750]);
    expect(result.ok).toBe(true);
  });

  test('stops retrying when the operation deadline cannot fit the next delay or attempt', async () => {
    const clock = makeClock();
    const sleeps: number[] = [];
    const attempts: number[] = [];
    const result = await runEvaluatorAttempts<string>({
      maxAttempts: 3,
      operationDeadlineMs: 700,
      now: clock.now,
      sleep: async (ms) => {
        sleeps.push(ms);
        clock.advance(ms);
      },
      attempt: async ({ attempt }) => {
        attempts.push(attempt);
        return {
          ok: false,
          failure: {
            failureClass: 'transient',
            failureCode: 'EVALUATOR_PROVIDER_ERROR',
          },
        };
      },
    });
    expect(attempts).toEqual([1, 2]);
    expect(sleeps).toEqual([500]);
    expect(result).toEqual({
      ok: false,
      failureCode: 'EVALUATOR_PROVIDER_ERROR',
      attempts: 2,
    });
  });

  test('does not sleep past the operation deadline for a large Retry-After hint', async () => {
    const sleeps: number[] = [];
    let calls = 0;
    const result = await runEvaluatorAttempts({
      maxAttempts: 3,
      operationDeadlineMs: 3_000,
      now: () => 1_000,
      sleep: async (ms) => {
        sleeps.push(ms);
      },
      attempt: async () => {
        calls += 1;
        return {
          ok: false,
          failure: {
            failureClass: 'transient',
            failureCode: 'EVALUATOR_PROVIDER_ERROR',
            retryAfterMs: 5_000,
          },
        };
      },
    });
    expect(calls).toBe(1);
    expect(sleeps).toEqual([]);
    expect(result).toEqual({
      ok: false,
      failureCode: 'EVALUATOR_PROVIDER_ERROR',
      attempts: 1,
    });
  });

  test('fails without calling the provider when the deadline is already elapsed', async () => {
    let calls = 0;
    const result = await runEvaluatorAttempts({
      maxAttempts: 3,
      operationDeadlineMs: 0,
      now: () => 1_000,
      attempt: async () => {
        calls += 1;
        return { ok: true, value: 'late' };
      },
    });
    expect(calls).toBe(0);
    expect(result).toEqual({
      ok: false,
      failureCode: 'EVALUATOR_TIMEOUT',
      attempts: 0,
    });
    expect(EVALUATOR_OPERATION_DEADLINE_MS).toBe(60_000);
  });

  test('cancellation interrupts a pending retry delay without another attempt, usage write, or terminal write', async () => {
    const controller = new AbortController();
    const sleepStarted = Promise.withResolvers<void>();
    const releaseSleep = Promise.withResolvers<void>();
    const usageWrites: number[] = [];
    const terminal: string[] = [];
    let calls = 0;
    const pending = runEvaluatorAttempts({
      maxAttempts: 3,
      operationDeadlineMs: 60_000,
      now: () => 1_000,
      signal: controller.signal,
      sleep: async () => {
        sleepStarted.resolve();
        // Deliberately ignore the signal to prove the runner still interrupts.
        await releaseSleep.promise;
      },
      attempt: async () => {
        calls += 1;
        usageWrites.push(calls);
        return {
          ok: false,
          failure: {
            failureClass: 'transient',
            failureCode: 'EVALUATOR_PROVIDER_ERROR',
          },
        };
      },
    });
    await sleepStarted.promise;
    controller.abort();
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
    expect(calls).toBe(1);
    expect(usageWrites).toEqual([1]);
    expect(terminal).toEqual([]);
    releaseSleep.resolve();
  });

  test('pre-aborted signal prevents attempts and late success after abort is rejected', async () => {
    let calls = 0;
    await expect(
      runEvaluatorAttempts({
        maxAttempts: 3,
        signal: abortedSignal(),
        attempt: async () => {
          calls += 1;
          return { ok: true, value: 'late' };
        },
      }),
    ).rejects.toMatchObject({ name: 'AbortError' });
    expect(calls).toBe(0);

    const controller = new AbortController();
    const lateSuccess = runEvaluatorAttempts({
      maxAttempts: 3,
      signal: controller.signal,
      attempt: async () => {
        calls += 1;
        controller.abort();
        return { ok: true, value: 'late' };
      },
    });
    await expect(lateSuccess).rejects.toMatchObject({ name: 'AbortError' });
    expect(calls).toBe(1);
  });
});

describe('abortableEvaluatorSleep', () => {
  test('rejects pre-aborted and aborted pending delays promptly', async () => {
    await expect(abortableEvaluatorSleep(10, abortedSignal())).rejects.toMatchObject(
      { name: 'AbortError' },
    );
    await abortableEvaluatorSleep(0);

    const controller = new AbortController();
    const pending = abortableEvaluatorSleep(60_000, controller.signal);
    controller.abort();
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
  });
});
