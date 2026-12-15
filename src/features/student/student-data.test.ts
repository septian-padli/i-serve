import { describe, expect, test } from 'bun:test';
import type {
  ActivityType,
  SessionSummary,
  StatisticsView,
  UnitPublic,
} from '@/contracts/dto';
import {
  buildStudentActivityStatisticsList,
  buildStudentDashboardData,
  collectAvailableActivities,
  computeStudentLearningProgress,
  mapStudentLearningProjection,
  selectLatestAttempts,
  selectRecentAttempts,
  unavailableStudentProgress,
} from './student-data';

function makeUnit(
  slug: string,
  activities: ReadonlyArray<{ scenario: string; types: ActivityType[] }>,
): UnitPublic {
  return {
    slug,
    title: `Unit ${slug}`,
    summary: null,
    objectives: [{ key: 'obj', text: 'Objective' }],
    materials: { type: 'doc', content: [] },
    version: 1,
    scenarios: activities.map((entry) => ({
      slug: entry.scenario,
      title: `Scenario ${entry.scenario}`,
      summary: null,
      activities: [
        {
          activityType: 'conversation',
          available: entry.types.includes('conversation'),
        },
        {
          activityType: 'activity',
          available: entry.types.includes('activity'),
        },
        {
          activityType: 'vocab_focus',
          available: entry.types.includes('vocab_focus'),
        },
      ],
    })),
  };
}

let sessionCounter = 0;
function makeSession(
  overrides: {
    unitSlug?: string;
    scenarioSlug?: string;
    activityType?: ActivityType;
    interactionStatus?: SessionSummary['status']['interactionStatus'];
    endReason?: SessionSummary['status']['endReason'];
    assessmentStatus?: SessionSummary['status']['assessmentStatus'];
    finalScore?: string | null;
    createdAt?: string;
    updatedAt?: string;
    sessionSlug?: string;
  } = {},
): SessionSummary {
  sessionCounter += 1;
  const interactionStatus = overrides.interactionStatus ?? 'finished';
  const terminal = ['finished', 'failed', 'cancelled'].includes(
    interactionStatus,
  );
  const createdAt = overrides.createdAt ?? '2026-12-10T10:00:00.000Z';
  const activityType = overrides.activityType ?? 'conversation';
  return {
    status: {
      sessionSlug:
        overrides.sessionSlug ??
        `ses-${String(sessionCounter).padStart(22, '0')}`,
      activityType,
      interactionStatus,
      endReason: terminal
        ? (overrides.endReason ??
          (interactionStatus === 'failed'
            ? 'technical_failure'
            : interactionStatus === 'cancelled'
              ? 'cancelled'
              : 'manual_finish'))
        : null,
      assessmentStatus: overrides.assessmentStatus ?? null,
      feedbackStatus: null,
      stateRevision: '1',
      startedAt: interactionStatus === 'created' ? null : createdAt,
      endedAt: terminal ? createdAt : null,
      createdAt,
      updatedAt: overrides.updatedAt ?? createdAt,
      pollAfterMs: null,
    },
    unitSlug: overrides.unitSlug ?? 'unit-a',
    scenarioSlug: overrides.scenarioSlug ?? 'scenario-a',
    unitTitle: 'Unit A',
    scenarioTitle: 'Scenario A',
    finalScore: overrides.finalScore ?? null,
  };
}

const UNAVAILABLE: StatisticsView = { status: 'unavailable', aggregate: null };
const EMPTY_STATES = {
  learning: 'ready' as const,
  history: 'ready' as const,
  statistics: 'ready' as const,
};

describe('student learning progress', () => {
  test('zero available activities stays empty and never reports 100%', () => {
    const progress = computeStudentLearningProgress(
      [makeUnit('unit-a', [{ scenario: 'scenario-a', types: [] }])],
      [makeSession()],
    );
    expect(progress.status).toBe('empty');
    expect(progress.totalActivities).toBe(0);
    expect(progress.completedActivities).toBe(0);
    expect(progress.percent).toBeNull();
  });

  test('available activities with no attempts report 0%, not null', () => {
    const progress = computeStudentLearningProgress(
      [
        makeUnit('unit-a', [
          { scenario: 'scenario-a', types: ['conversation'] },
        ]),
      ],
      [],
    );
    expect(progress.status).toBe('ready');
    expect(progress.totalActivities).toBe(1);
    expect(progress.completedActivities).toBe(0);
    expect(progress.percent).toBe(0);
  });

  test('one completed activity counts while assessment stays pending', () => {
    const units = [
      makeUnit('unit-a', [{ scenario: 'scenario-a', types: ['conversation'] }]),
    ];
    const sessions = [
      makeSession({
        interactionStatus: 'finished',
        endReason: 'manual_finish',
        assessmentStatus: 'pending',
      }),
    ];
    const progress = computeStudentLearningProgress(units, sessions);
    expect(progress.completedActivities).toBe(1);
    expect(progress.totalActivities).toBe(1);
    expect(progress.percent).toBe(100);
  });

  test('withheld and failed assessments still count completed interactions', () => {
    for (const assessmentStatus of [
      'withheld',
      'failed',
      'not_applicable',
    ] as const) {
      const units = [
        makeUnit('unit-a', [
          { scenario: 'scenario-a', types: ['conversation', 'activity'] },
        ]),
      ];
      const progress = computeStudentLearningProgress(units, [
        makeSession({
          activityType: 'conversation',
          assessmentStatus,
          interactionStatus: 'finished',
        }),
      ]);
      expect(progress.completedActivities).toBe(1);
      expect(progress.totalActivities).toBe(2);
    }
  });

  test('multiple activity types and repeated attempts count unique activities once', () => {
    const units = [
      makeUnit('unit-a', [
        {
          scenario: 'scenario-a',
          types: ['conversation', 'activity', 'vocab_focus'],
        },
      ]),
    ];
    const sessions = [
      makeSession({ activityType: 'conversation' }),
      makeSession({ activityType: 'conversation' }),
      makeSession({ activityType: 'conversation' }),
      makeSession({ activityType: 'activity' }),
    ];
    const progress = computeStudentLearningProgress(units, sessions);
    expect(progress.completedActivities).toBe(2);
    expect(progress.totalActivities).toBe(3);
    expect(progress.percent).toBe(67);
  });

  test('created, active, interrupted, cancelled, failed and inactivity do not count', () => {
    const units = [
      makeUnit('unit-a', [{ scenario: 'scenario-a', types: ['conversation'] }]),
    ];
    const sessions = [
      makeSession({ interactionStatus: 'created' }),
      makeSession({ interactionStatus: 'active' }),
      makeSession({ interactionStatus: 'interrupted' }),
      makeSession({ interactionStatus: 'cancelled' }),
      makeSession({ interactionStatus: 'failed' }),
      makeSession({ interactionStatus: 'finished', endReason: 'inactivity' }),
    ];
    const progress = computeStudentLearningProgress(units, sessions);
    expect(progress.completedActivities).toBe(0);
  });

  test('unavailable activities are excluded from denominator and numerator', () => {
    const units = [
      makeUnit('unit-a', [
        { scenario: 'scenario-a', types: ['conversation'] },
        { scenario: 'scenario-b', types: [] },
      ]),
    ];
    const available = collectAvailableActivities(units);
    expect(available).toHaveLength(1);
    const progress = computeStudentLearningProgress(units, [
      makeSession({ scenarioSlug: 'scenario-b' }),
    ]);
    expect(progress.completedActivities).toBe(0);
    expect(progress.totalActivities).toBe(1);
  });

  test('historical versions of the same logical activity count once', () => {
    const units = [
      makeUnit('unit-a', [{ scenario: 'scenario-a', types: ['conversation'] }]),
    ];
    const sessions = [
      makeSession({ createdAt: '2026-11-01T00:00:00.000Z' }),
      makeSession({ createdAt: '2026-12-01T00:00:00.000Z' }),
    ];
    const historical = computeStudentLearningProgress(units, sessions);
    expect(historical.completedActivities).toBe(1);
    expect(historical.percent).toBe(100);
  });

  test('progress never exceeds 100% and byUnit tracks each unit', () => {
    const units = [
      makeUnit('unit-a', [
        { scenario: 'scenario-a', types: ['conversation'] },
        { scenario: 'scenario-b', types: [] },
      ]),
    ];
    const progress = computeStudentLearningProgress(units, [
      makeSession({ scenarioSlug: 'scenario-a' }),
      makeSession({ scenarioSlug: 'scenario-a' }),
    ]);
    expect(progress.percent).toBeLessThanOrEqual(100);
    expect(progress.byUnit['unit-a']?.totalActivities).toBe(1);
    expect(progress.byUnit['unit-a']?.completedActivities).toBe(1);
    expect(progress.byUnit['unit-a']?.percent).toBe(100);
  });

  test('unavailable progress helper keeps null counts', () => {
    expect(unavailableStudentProgress()).toEqual({
      status: 'unavailable',
      completedActivities: null,
      totalActivities: null,
      percent: null,
      byUnit: {},
    });
  });
});

describe('latest attempts and history paging', () => {
  test('latest attempt is deterministic and pending latest is not replaced by older score', () => {
    const olderScored = makeSession({
      createdAt: '2026-12-10T10:00:00.000Z',
      assessmentStatus: 'completed',
      finalScore: '90',
      sessionSlug: 'ses-0000000000000000000000old',
    });
    const newerPending = makeSession({
      createdAt: '2026-12-11T10:00:00.000Z',
      assessmentStatus: 'pending',
      finalScore: null,
      sessionSlug: 'ses-0000000000000000000000new',
    });
    const latest = selectLatestAttempts([olderScored, newerPending]);
    const entry = [...latest.values()][0];
    expect(entry?.status.sessionSlug).toBe(newerPending.status.sessionSlug);
    expect(entry?.finalScore).toBeNull();
    expect(entry?.status.assessmentStatus).toBe('pending');
  });

  test('tie-break uses updatedAt then sessionSlug deterministically', () => {
    const first = makeSession({
      createdAt: '2026-12-10T10:00:00.000Z',
      updatedAt: '2026-12-10T10:05:00.000Z',
      sessionSlug: 'ses-0000000000000000000000aaa',
    });
    const second = makeSession({
      createdAt: '2026-12-10T10:00:00.000Z',
      updatedAt: '2026-12-10T10:05:00.000Z',
      sessionSlug: 'ses-0000000000000000000000bbb',
    });
    const latest = selectLatestAttempts([first, second]);
    expect([...latest.values()][0]?.status.sessionSlug).toBe(
      'ses-0000000000000000000000bbb',
    );
  });

  test('recent attempts are newest first across types', () => {
    const older = makeSession({ createdAt: '2026-12-09T10:00:00.000Z' });
    const newer = makeSession({
      activityType: 'vocab_focus',
      createdAt: '2026-12-11T10:00:00.000Z',
    });
    expect(selectRecentAttempts([older, newer], 5)[0]).toBe(newer);
  });

  test('maps a bounded learning projection with latest-attempt identity', () => {
    const latest = makeSession({
      createdAt: '2026-12-11T10:00:00.000Z',
      sessionSlug: 'ses-0000000000000000000000ccc',
    });
    const projection = mapStudentLearningProjection({
      calculatedAt: '2026-12-11T10:05:00.000Z',
      progress: {
        status: 'ready',
        completedActivities: '1',
        totalActivities: '2',
        percent: 50,
        byUnit: {
          'unit-a': {
            status: 'ready',
            completedActivities: '1',
            totalActivities: '2',
            percent: 50,
          },
        },
      },
      learningUnits: [],
      activityStatistics: { status: 'unavailable', activities: [] },
      recentActivities: [],
      attemptSummary: {
        sessionCount: '3',
        scoredCount: '1',
        withoutScoreCount: '2',
        pendingCount: '1',
        withheldCount: '1',
        pendingOrWithheldCount: '2',
        failedOrCancelledCount: '0',
      },
      learningProjection: {
        unitAttemptSummaries: {
          'unit-a': {
            sessionCount: '3',
            scoredCount: '1',
            withoutScoreCount: '2',
          },
        },
        activities: [
          {
            unitSlug: 'unit-a',
            scenarioSlug: 'scenario-a',
            activityType: 'conversation',
            completed: true,
            latestAttempt: latest,
          },
        ],
        truncated: false,
      },
    });
    expect(projection.unitAttemptSummaries['unit-a']).toEqual({
      sessionCount: 3,
      scoredCount: 1,
      withoutScoreCount: 2,
    });
    expect(projection.progressByUnit['unit-a']?.percent).toBe(50);
    expect(projection.activities[0]?.latestAttempt).toBe(latest);
    expect(projection.activities[0]?.completed).toBe(true);
  });
});

describe('student dashboard data assembly', () => {
  test('partial/unavailable inputs produce honest unavailable states', () => {
    const data = buildStudentDashboardData({
      locale: 'en',
      units: null,
      sessions: null,
      activityStatistics: null,
      states: {
        learning: 'error',
        history: 'error',
        statistics: 'error',
      },
    });
    expect(data.progress.status).toBe('unavailable');
    expect(data.progress.percent).toBeNull();
    expect(data.attemptSummary).toBeNull();
    expect(data.recentActivities).toEqual([]);
    expect(data.activityStatistics).toHaveLength(3);
    expect(
      data.activityStatistics.every(
        (item) => item.statistics.status === 'unavailable',
      ),
    ).toBe(true);
  });

  test('complete inputs build progress, summary and recent attempts', () => {
    const units = [
      makeUnit('unit-a', [{ scenario: 'scenario-a', types: ['conversation'] }]),
    ];
    const sessions = [
      makeSession({
        assessmentStatus: 'completed',
        finalScore: '0',
      }),
    ];
    const data = buildStudentDashboardData({
      locale: 'en',
      units,
      sessions,
      activityStatistics: [
        {
          activityType: 'conversation',
          statistics: {
            status: 'unavailable',
            aggregate: null,
          },
        },
      ],
      states: EMPTY_STATES,
    });
    expect(data.progress.status).toBe('ready');
    expect(data.learningUnits).toHaveLength(1);
    expect(data.learningUnits[0]?.href).toContain('/app/learning/unit-a');
    expect(data.attemptSummary?.sessionCount).toBe(1);
    expect(data.attemptSummary?.scoredCount).toBe(1);
    expect(data.recentActivities).toHaveLength(1);
  });

  test('activity statistics normalize to all supported activity types', () => {
    const list = buildStudentActivityStatisticsList([
      {
        activityType: 'conversation',
        statistics: {
          status: 'ready',
          aggregate: {
            definitionVersion: 'synthetic-v1',
            calculatedAt: '2026-12-10T00:00:00.000Z',
            sourceSessionCount: '1',
            scoredSessionCount: '0',
            statusCounts: { interaction: {}, assessment: {} },
            activityBreakdown: [],
            scoreSeries: [],
          },
        },
      },
    ]);
    expect(list.map((item) => item.activityType)).toEqual([
      'conversation',
      'activity',
      'vocab_focus',
    ]);
    expect(list[0]?.statistics.status).toBe('ready');
    expect(list[1]?.statistics).toEqual(UNAVAILABLE);
    expect(list[2]?.statistics).toEqual(UNAVAILABLE);
  });
});
