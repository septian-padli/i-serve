import { afterEach, describe, expect, mock, test } from 'bun:test';
import {
  isTerminalSessionStatus,
  stopAllAssessmentPolling,
  subscribeAssessmentPolling,
  type AssessmentPollRuntime,
} from '@/lib/query/assessment-polling';
import type { SessionStatus } from '@/contracts/dto';

function status(overrides: Partial<SessionStatus> = {}): SessionStatus {
  return {
    sessionSlug: 'session-r21',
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

function fakeRuntime() {
  let now = 0;
  let nextId = 1;
  const timers = new Map<number, { at: number; handler: () => void }>();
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
    isOnline: () => true,
    isHidden: () => false,
    subscribeEnvironment: (handlers) => {
      envHandlers = handlers;
      return () => {
        envHandlers = null;
      };
    },
  };
  return {
    runtime,
    abortLoop: () => envHandlers?.onStop(),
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

describe('R21-01 / R21-02 abort-event and stale-response regressions', () => {
  test('browser abort-event listener aborts an in-flight status request and suppresses stale resolution', async () => {
    const env = fakeRuntime();
    const seenSignals: AbortSignal[] = [];
    const pending = deferred<{ data: SessionStatus }>();
    const onTerminal = mock();
    const onStatus = mock();
    const stop = subscribeAssessmentPolling({
      scope: { profileSlug: 'student-r21', role: 'student' },
      sessionSlug: 'session-r21',
      initialDelayMs: 100,
      fetchStatus: (signal) => {
        seenSignals.push(signal);
        return pending.promise;
      },
      onStatus,
      onTerminal,
      runtime: env.runtime,
    });

    await env.advance(100);
    expect(seenSignals).toHaveLength(1);
    expect(seenSignals[0]!.aborted).toBe(false);

    // Mirrors window dispatch of SESSION_INVALIDATED_EVENT / pagehide.
    env.abortLoop();
    expect(seenSignals[0]!.aborted).toBe(true);

    pending.resolve({ data: status({ assessmentStatus: 'completed' }) });
    await flush();
    expect(onStatus).not.toHaveBeenCalled();
    expect(onTerminal).not.toHaveBeenCalled();
    stop();
  });

  test('terminal notification fires once on withheld/failed and starts no further polling', async () => {
    for (const assessmentStatus of ['withheld', 'failed'] as const) {
      const env = fakeRuntime();
      let fetches = 0;
      const onTerminal = mock();
      subscribeAssessmentPolling({
        scope: { profileSlug: 'student-r21', role: 'student' },
        sessionSlug: `session-${assessmentStatus}`,
        initialDelayMs: 50,
        fetchStatus: () => {
          fetches += 1;
          return Promise.resolve({
            data: status({
              assessmentStatus,
              feedbackStatus: 'not_applicable',
              pollAfterMs: 500,
            }),
          });
        },
        onTerminal,
        runtime: env.runtime,
      });
      await env.advance(50);
      expect(fetches).toBe(1);
      expect(onTerminal).toHaveBeenCalledTimes(1);
      await env.advance(10_000);
      expect(fetches).toBe(1);
      stopAllAssessmentPolling();
    }
  });

  test('terminal state classification rejects pending feedback and accepts interaction failure', () => {
    expect(
      isTerminalSessionStatus(
        status({ assessmentStatus: 'completed', feedbackStatus: 'pending' }),
      ),
    ).toBe(false);
    expect(
      isTerminalSessionStatus(
        status({
          interactionStatus: 'failed',
          assessmentStatus: null,
          feedbackStatus: 'pending',
        }),
      ),
    ).toBe(true);
    expect(
      isTerminalSessionStatus(
        status({
          assessmentStatus: 'withheld',
          feedbackStatus: 'not_applicable',
        }),
      ),
    ).toBe(true);
  });
});
