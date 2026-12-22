import { describe, expect, test } from 'bun:test';
import { QueryClient } from '@tanstack/react-query';
import type { AccessSnapshot, ResultDetail } from '@/contracts/dto';
import { keys } from '@/lib/query/keys';
import { CACHE_TTL_MS } from '@/lib/query/query-client';
import {
  isFinalizedResultCacheable,
  readValidatedResultSummary,
  resultSummaryAccessRequest,
  toSafeFinalizedResultSummary,
  writeValidatedResultSummary,
  type ResultSummaryEnvelope,
} from './result-summary-cache';

const PROFILE = 'student-summary-test';
const SESSION = 'ses-summary-0001';

function makeDetail(
  overrides: {
    interactionStatus?: string;
    activityType?: string;
    assessmentStatus?: string | null;
  } = {},
): ResultDetail {
  const interactionStatus = overrides.interactionStatus ?? 'finished';
  const activityType = overrides.activityType ?? 'conversation';
  const assessmentStatus =
    overrides.assessmentStatus === undefined
      ? 'completed'
      : overrides.assessmentStatus;
  const terminal = ['finished', 'failed', 'cancelled'].includes(
    interactionStatus,
  );
  return {
    session: {
      status: {
        sessionSlug: SESSION,
        activityType,
        interactionStatus,
        endReason: terminal ? 'manual_finish' : null,
        assessmentStatus,
        feedbackStatus: assessmentStatus === 'completed' ? 'completed' : null,
        stateRevision: '3',
        startedAt: '2026-12-18T08:00:00.000Z',
        endedAt: terminal ? '2026-12-18T08:05:00.000Z' : null,
        createdAt: '2026-12-18T08:00:00.000Z',
        updatedAt: '2026-12-18T08:05:00.000Z',
        pollAfterMs: null,
      },
      unitSlug: 'unit-a',
      scenarioSlug: 'scenario-a',
      unitTitle: 'Unit A',
      scenarioTitle: 'Scenario A',
      finalScore: assessmentStatus === 'completed' ? '88' : null,
    },
    versions: {
      unitVersion: 1,
      scenarioVersion: 1,
      configurationVersion: 1,
      aiConfigurationVersionId: '01900000-0000-7000-8000-000000000001',
      rubricVersionId: '01900000-0000-7000-8000-000000000002',
    },
    assessment:
      assessmentStatus === 'completed'
        ? {
            status: 'completed',
            finalScore: '88',
            weightedMean: '4.00',
            cefrLevel: 'B2',
            feedbackStatus: 'completed',
            feedback: 'PRIVATE FEEDBACK',
            feedbackLanguage: 'en',
            assessedAt: '2026-12-18T08:06:00.000Z',
            dimensions: [],
          }
        : null,
    speechMetrics: [
      {
        source: { kind: 'conversation', segmentNo: 1 },
        status: 'valid',
        locale: 'en-US',
        assessedAt: '2026-12-18T08:05:30.000Z',
        metrics: {
          accuracyScore: '90',
          fluencyScore: '80',
          completenessScore: '100',
          prosodyScore: null,
          pronunciationScore: '88',
          words: [{ word: 'PRIVATE TRANSCRIPT', startMs: 0, endMs: 100 }],
        },
      },
    ],
    activityQuestions: [
      {
        position: 1,
        questionText: 'PRIVATE QUESTION',
        answerType: 'audio',
      },
    ],
    vocabItems: [
      {
        position: 1,
        word: 'PRIVATE VOCAB',
        status: 'passed',
      },
    ],
    provenance: null,
  } as unknown as ResultDetail;
}

const REQUEST = resultSummaryAccessRequest(SESSION);

function snapshot(
  overrides: {
    available?: boolean;
    finalized?: boolean;
    revision?: string | null;
  } = {},
): AccessSnapshot {
  return {
    scope: { profileSlug: PROFILE, role: 'student' },
    units: [],
    scenarios: [],
    banners: [],
    results: [
      {
        sessionSlug: SESSION,
        available: overrides.available ?? true,
        finalized: overrides.finalized ?? true,
        revision: overrides.revision ?? 'rev-1',
      },
    ],
  };
}

describe('result summary finalization gate', () => {
  test('only finished completed (or finished vocab with null assessment) is cacheable', () => {
    expect(isFinalizedResultCacheable(makeDetail())).toBe(true);
    expect(
      isFinalizedResultCacheable(
        makeDetail({ activityType: 'vocab_focus', assessmentStatus: null }),
      ),
    ).toBe(true);

    expect(
      isFinalizedResultCacheable(makeDetail({ interactionStatus: 'active' })),
    ).toBe(false);
    expect(
      isFinalizedResultCacheable(makeDetail({ assessmentStatus: 'pending' })),
    ).toBe(false);
    expect(
      isFinalizedResultCacheable(
        makeDetail({ assessmentStatus: 'processing' }),
      ),
    ).toBe(false);
    expect(
      isFinalizedResultCacheable(makeDetail({ assessmentStatus: 'withheld' })),
    ).toBe(false);
    expect(
      isFinalizedResultCacheable(makeDetail({ assessmentStatus: 'failed' })),
    ).toBe(false);
    expect(
      isFinalizedResultCacheable(
        makeDetail({ activityType: 'conversation', assessmentStatus: null }),
      ),
    ).toBe(false);

    expect(
      toSafeFinalizedResultSummary(makeDetail({ assessmentStatus: 'pending' })),
    ).toBeNull();
  });
});

describe('result summary allowlist', () => {
  test('projects only safe fields and never speech, rubric, feedback or transcripts', () => {
    const summary = toSafeFinalizedResultSummary(makeDetail());
    expect(summary).not.toBeNull();
    if (!summary) return;
    expect(Object.keys(summary).sort()).toEqual(
      [
        'activityType',
        'assessmentStatus',
        'endedAt',
        'feedbackStatus',
        'finalScore',
        'interactionStatus',
        'scenarioSlug',
        'scenarioTitle',
        'sessionSlug',
        'startedAt',
        'unitSlug',
        'unitTitle',
        'updatedAt',
      ].sort(),
    );
    const serialized = JSON.stringify(summary);
    expect(serialized).not.toContain('PRIVATE FEEDBACK');
    expect(serialized).not.toContain('PRIVATE TRANSCRIPT');
    expect(serialized).not.toContain('PRIVATE QUESTION');
    expect(serialized).not.toContain('PRIVATE VOCAB');
    expect(serialized).not.toContain('accuracyScore');
  });
});

describe('result summary cache read/write', () => {
  test('writes only a validated finalized summary and reads it back while fresh', () => {
    const client = new QueryClient();
    const now = 1_000_000;
    const written = writeValidatedResultSummary(
      client,
      PROFILE,
      SESSION,
      makeDetail(),
      snapshot(),
      now,
    );
    expect(written?.sessionSlug).toBe(SESSION);
    const key = keys.studentResultSummary(PROFILE, SESSION);
    const envelope = client.getQueryData<ResultSummaryEnvelope>(key);
    expect(envelope?.accessRequest).toEqual(REQUEST);
    expect(
      readValidatedResultSummary(client, PROFILE, SESSION, snapshot(), now),
    ).toEqual(written);
  });

  test('refuses to display on denial, non-finalized, revision change or TTL expiry', () => {
    const write = (client: QueryClient, now: number) =>
      writeValidatedResultSummary(
        client,
        PROFILE,
        SESSION,
        makeDetail(),
        snapshot(),
        now,
      );

    const denied = new QueryClient();
    write(denied, 0);
    expect(
      readValidatedResultSummary(
        denied,
        PROFILE,
        SESSION,
        snapshot({ available: false }),
        0,
      ),
    ).toBeNull();
    expect(
      denied.getQueryData(keys.studentResultSummary(PROFILE, SESSION)),
    ).toBeUndefined();

    const notFinal = new QueryClient();
    write(notFinal, 0);
    expect(
      readValidatedResultSummary(
        notFinal,
        PROFILE,
        SESSION,
        snapshot({ finalized: false }),
        0,
      ),
    ).toBeNull();

    const changed = new QueryClient();
    write(changed, 0);
    expect(
      readValidatedResultSummary(
        changed,
        PROFILE,
        SESSION,
        snapshot({ revision: 'rev-2' }),
        0,
      ),
    ).toBeNull();

    const expired = new QueryClient();
    write(expired, 0);
    expect(
      readValidatedResultSummary(
        expired,
        PROFILE,
        SESSION,
        snapshot(),
        CACHE_TTL_MS.finalizedResult + 1,
      ),
    ).toBeNull();
  });

  test('non-finalized details clear any earlier summary', () => {
    const client = new QueryClient();
    writeValidatedResultSummary(
      client,
      PROFILE,
      SESSION,
      makeDetail(),
      snapshot(),
      0,
    );
    expect(
      client.getQueryData(keys.studentResultSummary(PROFILE, SESSION)),
    ).toBeDefined();
    expect(
      writeValidatedResultSummary(
        client,
        PROFILE,
        SESSION,
        makeDetail({ assessmentStatus: 'withheld' }),
        snapshot(),
        0,
      ),
    ).toBeNull();
    expect(
      client.getQueryData(keys.studentResultSummary(PROFILE, SESSION)),
    ).toBeUndefined();
  });
});
