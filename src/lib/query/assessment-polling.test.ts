import { afterEach, describe, expect, test } from 'bun:test';
import type { SessionStatus } from '@/contracts/dto';
import { ApiProblemError } from '@/features/learning-content/api-client';
import {
  isTerminalSessionStatus,
  isTransientPollError,
  retryAfterMsFromError,
  stopAllAssessmentPolling,
  subscribeAssessmentPolling,
  type AssessmentPollRuntime,
} from './assessment-polling';

const scope = { profileSlug: 'student-a', role: 'student' as const };

function status(overrides: Partial<SessionStatus> = {}): SessionStatus {
  return {
    sessionSlug: 'session-1',
    activityType: 'conversation',
    interactionStatus: 'finished',
    endReason: 'manual_finish',
    assessmentStatus: 'pending',
    feedbackStatus: null,
    stateRevision: '2',
    startedAt: '2026-01-01T00:00:00.000Z',
    endedAt: '2026-01-01T00:01:00.000Z',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:01:00.000Z',
    pollAfterMs: 1_000,
    ...overrides,
  };
}

function deferred<T>() {
  const { promise, resolve, reject } = Promise.withResolvers<T>();
  return { promise, resolve, reject };
}

async function flush() {
  for (let i = 0; i < 8; i += 1) await Promise.resolve();
}

function fakeEnvironment() {
  let now = 0;
  let nextId = 1;
  const timers = new Map<number, { at: number; handler: () => void }>();
  let online = true;
  let hidden = false;
  let envHandlers: {
    onResume: () => void;
    onStop: () => void;
    onOffline: () => void;
  } | null = null;
  const runtime: AssessmentPollRuntime = {
    setTimeout: (handler, ms) => {
      const id = nextId++;
      timers.set(id, { at: now + ms, handler });
      return id;
    },
    clearTimeout: (handle) => {
      timers.delete(handle as number);
    },
    random: () => 0.5,
    isOnline: () => online,
    isHidden: () => hidden,
    subscribeEnvironment: (handlers) => {
      envHandlers = handlers;
      return () => {
        envHandlers = null;
      };
    },
  };
  return {
    runtime,
    pendingDelays: () =>
      [...timers.values()].map((entry) => entry.at - now).sort((a, b) => a - b),
    setOnline: (value: boolean) => {
      online = value;
      if (value) envHandlers?.onResume();
      else envHandlers?.onOffline();
    },
    setHidden: (value: boolean) => {
      hidden = value;
      if (!value) envHandlers?.onResume();
    },
    triggerStop: () => envHandlers?.onStop(),
    async advance(ms: number) {
      now += ms;
      const due = [...timers.entries()]
        .filter(([, entry]) => entry.at <= now)
        .sort((a, b) => a[1].at - b[1].at);
      for (const [id, entry] of due) {
        if (!timers.has(id)) continue;
        timers.delete(id);
        entry.handler();
        await flush();
      }
    },
  };
}

afterEach(() => {
  stopAllAssessmentPolling();
});

describe('assessment polling lifecycle', () => {
  test('dedupes overlapping subscribers and aborts on unmount', async () => {
    const env = fakeEnvironment();
    const first = deferred<{ data: SessionStatus }>();
    let fetches = 0;
    let seenAbort: AbortSignal | null = null;
    const fetchStatus = (signal: AbortSignal) => {
      fetches += 1;
      seenAbort = signal;
      return first.promise;
    };
    const seen: SessionStatus[] = [];
    const stopA = subscribeAssessmentPolling({
      scope,
      sessionSlug: 'session-1',
      initialDelayMs: 1_000,
      fetchStatus,
      onStatus: (value) => seen.push(value),
      runtime: env.runtime,
    });
    const stopB = subscribeAssessmentPolling({
      scope,
      sessionSlug: 'session-1',
      initialDelayMs: 1_000,
      fetchStatus,
      onStatus: (value) => seen.push(value),
      runtime: env.runtime,
    });

    await env.advance(999);
    expect(fetches).toBe(0);
    await env.advance(1);
    expect(fetches).toBe(1);

    // A second scheduled tick would overlap without single-flight dedupe.
    await env.advance(5_000);
    expect(fetches).toBe(1);

    first.resolve({ data: status() });
    await flush();
    expect(seen.length).toBe(2);
    expect(env.pendingDelays()).toEqual([1_000]);

    stopA();
    expect(env.pendingDelays()).toEqual([1_000]);
    stopB();
    expect(env.pendingDelays()).toEqual([]);
    expect(seenAbort).not.toBeNull();
  });

  test('unsubscribe aborts an in-flight status request', async () => {
    const env = fakeEnvironment();
    const first = deferred<{ data: SessionStatus }>();
    const signals: AbortSignal[] = [];
    const stop = subscribeAssessmentPolling({
      scope,
      sessionSlug: 'session-1',
      initialDelayMs: 100,
      fetchStatus: (signal) => {
        signals.push(signal);
        return first.promise;
      },
      runtime: env.runtime,
    });
    await env.advance(100);
    expect(signals[0]?.aborted).toBe(false);
    stop();
    expect(signals[0]?.aborted).toBe(true);
    first.resolve({ data: status() });
    await flush();
    expect(env.pendingDelays()).toEqual([]);
  });

  test('stops on terminal status and invokes terminal listener once', async () => {
    const env = fakeEnvironment();
    let fetches = 0;
    const terminal: SessionStatus[] = [];
    subscribeAssessmentPolling({
      scope,
      sessionSlug: 'session-1',
      initialDelayMs: 1_000,
      fetchStatus: async () => {
        fetches += 1;
        return {
          data: status({
            assessmentStatus: 'completed',
            feedbackStatus: 'completed',
            pollAfterMs: null,
          }),
        };
      },
      onTerminal: (value) => terminal.push(value),
      runtime: env.runtime,
    });

    await env.advance(1_000);
    expect(fetches).toBe(1);
    expect(terminal.map((value) => value.assessmentStatus)).toEqual([
      'completed',
    ]);
    expect(env.pendingDelays()).toEqual([]);
    await env.advance(60_000);
    expect(fetches).toBe(1);
  });

  test('keeps polling while feedback is pending after assessment', async () => {
    const env = fakeEnvironment();
    const fetched = [
      status({ assessmentStatus: 'completed', feedbackStatus: 'pending' }),
      status({
        assessmentStatus: 'completed',
        feedbackStatus: 'completed',
        pollAfterMs: null,
      }),
    ];
    let fetches = 0;
    let terminalCalls = 0;
    subscribeAssessmentPolling({
      scope,
      sessionSlug: 'session-1',
      initialDelayMs: 1_000,
      fetchStatus: async () => {
        const next = fetched[Math.min(fetches, fetched.length - 1)];
        fetches += 1;
        return { data: next };
      },
      onTerminal: () => {
        terminalCalls += 1;
      },
      runtime: env.runtime,
    });

    await env.advance(1_000);
    expect(fetches).toBe(1);
    expect(terminalCalls).toBe(0);
    await env.advance(1_000);
    expect(fetches).toBe(2);
    expect(terminalCalls).toBe(1);
  });

  test('stops without terminal callback when pollAfterMs is null', async () => {
    const env = fakeEnvironment();
    let terminalCalls = 0;
    subscribeAssessmentPolling({
      scope,
      sessionSlug: 'session-1',
      initialDelayMs: 1_000,
      fetchStatus: async () => ({
        data: status({
          assessmentStatus: null,
          feedbackStatus: null,
          pollAfterMs: null,
        }),
      }),
      onTerminal: () => {
        terminalCalls += 1;
      },
      runtime: env.runtime,
    });
    await env.advance(1_000);
    expect(terminalCalls).toBe(0);
    expect(env.pendingDelays()).toEqual([]);
  });

  test('retries transient errors honoring Retry-After and exponential backoff', async () => {
    const env = fakeEnvironment();
    const errors: Array<{ retryable: boolean }> = [];
    let calls = 0;
    subscribeAssessmentPolling({
      scope,
      sessionSlug: 'session-1',
      initialDelayMs: 1_000,
      fetchStatus: async () => {
        calls += 1;
        if (calls === 1) {
          throw new ApiProblemError(
            { status: 503, code: 'TECHNICAL_FAILURE' },
            new Headers({ 'retry-after': '5' }),
          );
        }
        if (calls === 2) {
          throw new ApiProblemError({ status: 429, code: 'RATE_LIMITED' });
        }
        return { data: status() };
      },
      onError: (_error, retryable) => errors.push({ retryable }),
      runtime: env.runtime,
    });

    await env.advance(1_000);
    expect(calls).toBe(1);
    expect(env.pendingDelays()).toEqual([5_000]);
    expect(errors).toEqual([{ retryable: true }]);

    await env.advance(5_000);
    expect(calls).toBe(2);
    expect(env.pendingDelays()).toEqual([2_000]);

    await env.advance(2_000);
    expect(calls).toBe(3);
    expect(env.pendingDelays()).toEqual([1_000]);
  });

  test('stops on non-retryable failures without scheduling', async () => {
    const env = fakeEnvironment();
    const errors: boolean[] = [];
    let fetches = 0;
    subscribeAssessmentPolling({
      scope,
      sessionSlug: 'session-1',
      initialDelayMs: 1_000,
      fetchStatus: async () => {
        fetches += 1;
        throw new ApiProblemError({ status: 401, code: 'UNAUTHENTICATED' });
      },
      onError: (_error, retryable) => errors.push(retryable),
      runtime: env.runtime,
    });
    await env.advance(1_000);
    expect(fetches).toBe(1);
    expect(errors).toEqual([false]);
    expect(env.pendingDelays()).toEqual([]);
  });

  test('pauses while hidden or offline and resumes immediately', async () => {
    const env = fakeEnvironment();
    let fetches = 0;
    subscribeAssessmentPolling({
      scope,
      sessionSlug: 'session-1',
      initialDelayMs: 1_000,
      fetchStatus: async () => {
        fetches += 1;
        return { data: status({ pollAfterMs: 2_000 }) };
      },
      runtime: env.runtime,
    });

    env.setHidden(true);
    await env.advance(1_000);
    expect(fetches).toBe(0);
    expect(env.pendingDelays()).toEqual([]);

    env.setHidden(false);
    await flush();
    expect(fetches).toBe(1);
    expect(env.pendingDelays()).toEqual([2_000]);

    env.setOnline(false);
    expect(env.pendingDelays()).toEqual([]);
    await env.advance(10_000);
    expect(fetches).toBe(1);

    env.setOnline(true);
    await flush();
    expect(fetches).toBe(2);
  });

  test('stops on session invalidation and isolates attempts', async () => {
    const env = fakeEnvironment();
    let firstFetches = 0;
    let secondFetches = 0;
    const first = deferred<{ data: SessionStatus }>();
    subscribeAssessmentPolling({
      scope,
      sessionSlug: 'session-1',
      attemptKey: 'attempt-1',
      initialDelayMs: 1_000,
      fetchStatus: () => {
        firstFetches += 1;
        return first.promise;
      },
      runtime: env.runtime,
    });
    subscribeAssessmentPolling({
      scope,
      sessionSlug: 'session-1',
      attemptKey: 'attempt-2',
      initialDelayMs: 1_000,
      fetchStatus: async () => {
        secondFetches += 1;
        return { data: status({ pollAfterMs: null }) };
      },
      runtime: env.runtime,
    });

    await env.advance(1_000);
    expect(firstFetches).toBe(1);
    expect(secondFetches).toBe(1);
    expect(env.pendingDelays()).toEqual([]);

    env.triggerStop();
    first.resolve({ data: status() });
    await flush();
    expect(firstFetches).toBe(1);
  });
});

describe('assessment polling helpers', () => {
  test('classifies terminal and transient states', () => {
    expect(
      isTerminalSessionStatus(
        status({ assessmentStatus: 'completed', feedbackStatus: 'completed' }),
      ),
    ).toBe(true);
    expect(
      isTerminalSessionStatus(
        status({ assessmentStatus: 'completed', feedbackStatus: 'pending' }),
      ),
    ).toBe(false);
    expect(
      isTerminalSessionStatus(
        status({ interactionStatus: 'cancelled', endReason: 'cancelled' }),
      ),
    ).toBe(true);
    expect(
      isTerminalSessionStatus(status({ assessmentStatus: 'processing' })),
    ).toBe(false);

    expect(
      isTransientPollError(
        new ApiProblemError({ status: 429, code: 'RATE_LIMITED' }),
      ),
    ).toBe(true);
    expect(
      isTransientPollError(
        new ApiProblemError({ status: 404, code: 'RESOURCE_NOT_FOUND' }),
      ),
    ).toBe(false);
    expect(isTransientPollError(new TypeError('Failed to fetch'))).toBe(true);
  });

  test('parses Retry-After seconds and dates', () => {
    expect(
      retryAfterMsFromError(
        new ApiProblemError(
          { status: 429, code: 'RATE_LIMITED' },
          new Headers({ 'retry-after': '7' }),
        ),
      ),
    ).toBe(7_000);
    const future = new Date(Date.now() + 3_000).toUTCString();
    const parsed = retryAfterMsFromError(
      new ApiProblemError(
        { status: 503, code: 'TECHNICAL_FAILURE' },
        new Headers({ 'retry-after': future }),
      ),
    );
    expect(parsed).toBeDefined();
    expect(parsed!).toBeGreaterThan(0);
    expect(parsed!).toBeLessThanOrEqual(3_000);
  });
});
