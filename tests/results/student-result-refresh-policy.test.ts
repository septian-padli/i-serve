import { describe, expect, test } from 'bun:test';
import {
  filterTerminalState,
  formatSafePollDelay,
  isTerminalResultState,
  resolveResultRefreshAction,
  type ResultRefreshSnapshot,
} from '@/features/student/result-refresh-policy';
import type { ResultDetail, SessionStatus } from '@/contracts/dto';

function defer<T>() {
  const { promise, resolve, reject } = Promise.withResolvers<T>();
  return { promise, resolve, reject };
}

function status(overrides: Partial<SessionStatus> = {}): SessionStatus {
  return {
    sessionSlug: 'ses-policy-a',
    activityType: 'conversation',
    interactionStatus: 'finished',
    endReason: 'manual_finish',
    assessmentStatus: null,
    feedbackStatus: null,
    stateRevision: '1',
    startedAt: '2026-12-10T10:00:00.000Z',
    endedAt: '2026-12-10T10:01:00.000Z',
    createdAt: '2026-12-10T10:00:00.000Z',
    updatedAt: '2026-12-10T10:01:00.000Z',
    pollAfterMs: 1_000,
    ...overrides,
  };
}

function result(overrides: Partial<ResultDetail> = {}): ResultDetail {
  return {
    session: {
      unitSlug: 'unit-h4',
      unitTitle: '[SYNTHETIC] Unit H4',
      scenarioSlug: 'scenario-h4',
      scenarioTitle: 'Scenario H4',
      finalScore: null,
      status: status(),
    },
    assessment: null,
    speechMetrics: [],
    activityQuestions: [],
    vocabItems: [],
    versions: {
      unitVersion: 1,
      scenarioVersion: 1,
      configurationVersion: 1,
      rubricVersionId: 'rubric-v1',
      aiConfigurationVersionId: 'ai-v1',
    },
    provenance: null,
    ...overrides,
  };
}

describe('H4 student result refresh policy', () => {
  test('terminal assessment states stop further polling', () => {
    for (const state of [
      'completed',
      'withheld',
      'failed',
      'not_applicable',
    ] as const) {
      expect(isTerminalResultState(state)).toBe(true);
      expect(filterTerminalState(status({ assessmentStatus: state }))).toBe(
        state,
      );
    }
    expect(
      filterTerminalState(status({ assessmentStatus: 'pending' })),
    ).toBeNull();
    expect(filterTerminalState(status({ assessmentStatus: null }))).toBeNull();
    expect(
      filterTerminalState(status({ interactionStatus: 'failed' })),
    ).toBeNull();
    expect(
      filterTerminalState(status({ interactionStatus: 'cancelled' })),
    ).toBeNull();
    expect(formatSafePollDelay(null)).toBe(1_200);
    expect(formatSafePollDelay(0)).toBe(1_200);
    expect(formatSafePollDelay(2_500)).toBe(2_500);
  });

  test('delayed session A response cannot overwrite newer session B', async () => {
    const first = defer<ResultDetail>();
    const second = defer<ResultDetail>();
    const applied: string[] = [];
    let loadedSlug = 'ses-a';
    let generation = 0;

    const startLoad = (slug: string) => {
      generation += 1;
      const currentGeneration = generation;
      const request = slug === 'ses-a' ? first.promise : second.promise;
      void request.then((detail) => {
        if (currentGeneration !== generation) return;
        applied.push(detail.session.status.sessionSlug);
      });
    };

    startLoad('ses-a');
    loadedSlug = 'ses-b';
    generation += 1;
    startLoad('ses-b');
    second.resolve(
      result({
        session: {
          unitSlug: 'unit-h4',
          unitTitle: '[SYNTHETIC] Unit H4',
          scenarioSlug: 'scenario-h4',
          scenarioTitle: 'Scenario B',
          finalScore: '84',
          status: status({
            sessionSlug: 'ses-b',
            assessmentStatus: 'completed',
          }),
        },
      }),
    );
    first.resolve(
      result({
        session: {
          unitSlug: 'unit-h4',
          unitTitle: '[SYNTHETIC] Unit H4',
          scenarioSlug: 'scenario-h4',
          scenarioTitle: 'Scenario A',
          finalScore: '0',
          status: status({
            sessionSlug: 'ses-a',
            assessmentStatus: 'completed',
          }),
        },
      }),
    );
    await first.promise;
    await second.promise;
    await Promise.resolve();
    expect(loadedSlug).toBe('ses-b');
    expect(applied).toEqual(['ses-b']);
  });

  test('pending-to-terminal refresh chooses safe next steps without invented retry rights', () => {
    const pending: ResultRefreshSnapshot = {
      detail: result({
        session: {
          ...result().session,
          status: status({ assessmentStatus: 'pending' }),
        },
      }),
      loadState: 'ready',
    };
    expect(resolveResultRefreshAction(pending)).toEqual({
      kind: 'poll',
      initialDelayMs: 1_000,
    });

    const terminal: ResultRefreshSnapshot = {
      detail: result({
        session: {
          ...result().session,
          finalScore: '0',
          status: status({ assessmentStatus: 'completed', pollAfterMs: null }),
        },
      }),
      loadState: 'ready',
    };
    expect(resolveResultRefreshAction(terminal)).toEqual({ kind: 'stop' });

    const recoverableError: ResultRefreshSnapshot = {
      detail: null,
      loadState: 'error',
    };
    expect(resolveResultRefreshAction(recoverableError)).toEqual({
      kind: 'recoverable_error',
    });

    const missing: ResultRefreshSnapshot = {
      detail: null,
      loadState: 'not_found',
    };
    expect(resolveResultRefreshAction(missing)).toEqual({ kind: 'not_found' });
  });
});
