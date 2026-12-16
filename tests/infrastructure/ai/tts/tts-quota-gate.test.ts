import { describe, expect, test } from 'bun:test';
import { TtsQuotaGate } from '../../../../src/infrastructure/ai/tts/rate-limiter';
import { TtsProviderError } from '../../../../src/infrastructure/ai/tts/types';

interface FakeClock {
  now: () => number;
  sleep: (milliseconds: number) => Promise<void>;
  current: () => number;
  sleeps: number[];
}

function fakeClock(start = 0): FakeClock {
  let time = start;
  const sleeps: number[] = [];
  return {
    now: () => time,
    sleep: async (milliseconds) => {
      sleeps.push(milliseconds);
      time += milliseconds;
    },
    current: () => time,
    sleeps,
  };
}

function expectQuotaUnavailable(error: unknown): TtsProviderError {
  expect(error).toBeInstanceOf(TtsProviderError);
  const providerError = error as TtsProviderError;
  expect(providerError.kind).toBe('quota_unavailable');
  return providerError;
}

describe('TtsQuotaGate', () => {
  test('spaces sequential request starts by ceil(60000 / rpm) ms', async () => {
    const clock = fakeClock(1_000);
    const starts: number[] = [];
    const gate = new TtsQuotaGate({
      requestsPerMinute: 3,
      maxQueueWaitMs: 60_000,
      now: clock.now,
      sleep: clock.sleep,
    });
    for (const index of [1, 2, 3]) {
      await gate.run(async () => {
        starts.push(clock.current());
        return index;
      });
    }
    expect(starts).toEqual([1_000, 21_000, 41_000]);
    expect(clock.sleeps).toEqual([20_000, 20_000]);
  });

  test('rounds the interval up for rates that do not divide 60s', async () => {
    const clock = fakeClock();
    const starts: number[] = [];
    const gate = new TtsQuotaGate({
      requestsPerMinute: 7,
      maxQueueWaitMs: 60_000,
      now: clock.now,
      sleep: clock.sleep,
    });
    await gate.run(async () => {
      starts.push(clock.current());
    });
    await gate.run(async () => {
      starts.push(clock.current());
    });
    expect(starts[1]! - starts[0]!).toBe(Math.ceil(60_000 / 7));
  });

  test('rejects a concurrent request instead of queueing it', async () => {
    const clock = fakeClock();
    const release = Promise.withResolvers<void>();
    const entered = Promise.withResolvers<void>();
    let inFlight = 0;
    let maxInFlight = 0;
    const gate = new TtsQuotaGate({
      requestsPerMinute: 60,
      maxQueueWaitMs: 1_500,
      now: clock.now,
      sleep: clock.sleep,
    });
    const first = gate.run(async () => {
      inFlight += 1;
      maxInFlight = Math.max(maxInFlight, inFlight);
      entered.resolve();
      await release.promise;
      inFlight -= 1;
      return 'first';
    });
    await entered.promise;
    const concurrent = await gate
      .run(async () => {
        inFlight += 1;
        maxInFlight = Math.max(maxInFlight, inFlight);
        inFlight -= 1;
        return 'second';
      })
      .catch((reason: unknown) => reason);
    const quotaError = expectQuotaUnavailable(concurrent);
    expect(quotaError.retryAfterSeconds).toBe(1);
    release.resolve();
    expect(await first).toBe('first');
    expect(maxInFlight).toBe(1);
    expect(clock.sleeps).toEqual([]);
    expect(
      await gate.run(async () => {
        return 'after-release';
      }),
    ).toBe('after-release');
    expect(clock.sleeps).toEqual([1_000]);
  });

  test('fails fast when the spaced wait exceeds maxQueueWaitMs', async () => {
    const clock = fakeClock();
    let operations = 0;
    const gate = new TtsQuotaGate({
      requestsPerMinute: 3,
      maxQueueWaitMs: 1_500,
      now: clock.now,
      sleep: clock.sleep,
    });
    await gate.run(async () => {
      operations += 1;
    });
    const error = await gate
      .run(async () => {
        operations += 1;
      })
      .catch((reason: unknown) => reason);
    const quotaError = expectQuotaUnavailable(error);
    expect(quotaError.retryAfterSeconds).toBe(20);
    expect(operations).toBe(1);
    expect(clock.sleeps).toEqual([]);
  });

  test('an equal-to-budget wait is allowed and advances the fake clock', async () => {
    const clock = fakeClock();
    const order: string[] = [];
    const gate = new TtsQuotaGate({
      requestsPerMinute: 1,
      maxQueueWaitMs: 60_000,
      now: clock.now,
      sleep: clock.sleep,
    });
    await gate.run(async () => {
      order.push('first');
    });
    await gate.run(async () => {
      order.push('second');
    });
    expect(order).toEqual(['first', 'second']);
    expect(clock.sleeps).toEqual([60_000]);
    expect(clock.current()).toBe(60_000);
  });

  test('maxQueueWaitMs=0 allows the first operation but rejects the next', async () => {
    const gate = new TtsQuotaGate({
      requestsPerMinute: 1,
      maxQueueWaitMs: 0,
      now: () => 0,
      sleep: async () => undefined,
    });
    expect(await gate.run(async () => 'ok')).toBe('ok');
    const error = await gate
      .run(async () => 'blocked')
      .catch((reason: unknown) => reason);
    expectQuotaUnavailable(error);
  });

  test('a failed operation releases the single request slot', async () => {
    const clock = fakeClock();
    const gate = new TtsQuotaGate({
      requestsPerMinute: 60,
      maxQueueWaitMs: 1_500,
      now: clock.now,
      sleep: clock.sleep,
    });
    const failure = gate.run(async () => {
      throw new Error('operation failed');
    });
    await expect(failure).rejects.toThrow('operation failed');
    expect(await gate.run(async () => 'after-failure')).toBe('after-failure');
  });

  test('constructor rejects invalid rpm and wait values', () => {
    expect(
      () => new TtsQuotaGate({ requestsPerMinute: 0, maxQueueWaitMs: 0 }),
    ).toThrow('requestsPerMinute must be a positive integer');
    expect(
      () => new TtsQuotaGate({ requestsPerMinute: 1.5, maxQueueWaitMs: 0 }),
    ).toThrow('requestsPerMinute must be a positive integer');
    expect(
      () => new TtsQuotaGate({ requestsPerMinute: 3, maxQueueWaitMs: -1 }),
    ).toThrow('maxQueueWaitMs must be a non-negative integer');
    expect(
      () => new TtsQuotaGate({ requestsPerMinute: 3, maxQueueWaitMs: 1.2 }),
    ).toThrow('maxQueueWaitMs must be a non-negative integer');
    expect(
      () => new TtsQuotaGate({ requestsPerMinute: 3, maxQueueWaitMs: 0 }),
    ).not.toThrow();
  });
});
