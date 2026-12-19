import { describe, expect, test } from 'bun:test';
import type {
  LecturerResultSummary,
  PilotStatistics,
  UnitManagement,
} from '@/contracts/dto';
import { buildLecturerDashboardData } from './lecturer-dashboard-data';

const PILOT: PilotStatistics = {
  status: 'ready',
  activities: [
    {
      activityType: 'conversation',
      statistics: { status: 'unavailable', aggregate: null },
    },
    {
      activityType: 'activity',
      statistics: { status: 'unavailable', aggregate: null },
    },
    {
      activityType: 'vocab_focus',
      statistics: { status: 'unavailable', aggregate: null },
    },
  ],
};

function result(overrides: {
  studentSlug?: string;
  studentName?: string;
  sessionSlug?: string;
  activityType?: LecturerResultSummary['session']['status']['activityType'];
  interactionStatus?: LecturerResultSummary['session']['status']['interactionStatus'];
  endReason?: LecturerResultSummary['session']['status']['endReason'];
  assessmentStatus?: LecturerResultSummary['session']['status']['assessmentStatus'];
  finalScore?: string | null;
  unitSlug?: string;
  unitTitle?: string;
  createdAt?: string;
  updatedAt?: string;
}): LecturerResultSummary {
  const interactionStatus = overrides.interactionStatus ?? 'finished';
  const terminal = ['finished', 'failed', 'cancelled'].includes(
    interactionStatus,
  );
  const createdAt = overrides.createdAt ?? '2026-12-10T10:00:00.000Z';
  return {
    studentSlug: overrides.studentSlug ?? 'usr-0000000000000000000001',
    studentName: overrides.studentName ?? 'Student A',
    session: {
      status: {
        sessionSlug: overrides.sessionSlug ?? 'ses-0000000000000000000000001',
        activityType: overrides.activityType ?? 'conversation',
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
      unitSlug: overrides.unitSlug ?? 'unit-one',
      scenarioSlug: 'scenario-one',
      unitTitle: overrides.unitTitle ?? 'Unit One',
      scenarioTitle: 'Scenario One',
      finalScore: overrides.finalScore ?? null,
    },
  };
}

function unit(
  slug: string,
  title: string,
  status: 'draft' | 'published',
): UnitManagement {
  return {
    slug,
    status,
    slugLocked: true,
    published:
      status === 'published'
        ? {
            version: 1,
            sealedAt: '2026-12-01T00:00:00.000Z',
            content: {
              title,
              summary: null,
              objectives: [],
              materials: { type: 'doc', content: [] },
            },
            updatedAt: '2026-12-01T00:00:00.000Z',
          }
        : null,
    draft: null,
    updatedAt: '2026-12-01T00:00:00.000Z',
  };
}

describe('buildLecturerDashboardData', () => {
  test('counts distinct participants, sessions and qualifying completions independently of assessments', () => {
    const results = [
      result({
        studentSlug: 'usr-0000000000000000000001',
        sessionSlug: 'ses-0000000000000000000000001',
        assessmentStatus: 'completed',
        finalScore: '84',
        createdAt: '2026-12-10T10:00:00.000Z',
      }),
      result({
        studentSlug: 'usr-0000000000000000000001',
        sessionSlug: 'ses-0000000000000000000000002',
        activityType: 'activity',
        interactionStatus: 'finished',
        endReason: 'inactivity',
        assessmentStatus: 'pending',
        createdAt: '2026-12-11T10:00:00.000Z',
      }),
      result({
        studentSlug: 'usr-0000000000000000000002',
        studentName: 'Student B',
        sessionSlug: 'ses-0000000000000000000000003',
        activityType: 'vocab_focus',
        interactionStatus: 'cancelled',
        assessmentStatus: 'not_applicable',
        createdAt: '2026-12-12T10:00:00.000Z',
      }),
      result({
        studentSlug: 'usr-0000000000000000000002',
        studentName: 'Student B',
        sessionSlug: 'ses-0000000000000000000000004',
        assessmentStatus: 'withheld',
        createdAt: '2026-12-13T10:00:00.000Z',
      }),
    ];
    const data = buildLecturerDashboardData({
      results,
      pilotStatistics: PILOT,
      units: [unit('unit-one', 'Unit One', 'published')],
      scenarioCounts: { 'unit-one': 2 },
      calculatedAt: '2026-12-15T00:00:00.000Z',
    });
    expect(data.summary.participantCount).toBe(2);
    expect(data.summary.totalSessions).toBe(4);
    expect(data.summary.completedInteractionCount).toBe(2);
    expect(data.summary.scoredSessionCount).toBe(1);
    expect(data.summary.statusCounts.assessment).toEqual({
      completed: '1',
      pending: '1',
      not_applicable: '1',
      withheld: '1',
    });
    expect(data.summary.activityBreakdown).toEqual([
      {
        activityType: 'conversation',
        sessionCount: '2',
        scoredSessionCount: '1',
      },
      { activityType: 'activity', sessionCount: '1', scoredSessionCount: '0' },
      {
        activityType: 'vocab_focus',
        sessionCount: '1',
        scoredSessionCount: '0',
      },
    ]);
    expect(data.calculatedAt).toBe('2026-12-15T00:00:00.000Z');
  });

  test('groups student and unit participation with latest activity ordering', () => {
    const results = [
      result({
        studentSlug: 'usr-0000000000000000000001',
        createdAt: '2026-12-10T10:00:00.000Z',
      }),
      result({
        studentSlug: 'usr-0000000000000000000002',
        studentName: 'Student B',
        sessionSlug: 'ses-0000000000000000000000009',
        activityType: 'activity',
        createdAt: '2026-12-12T10:00:00.000Z',
      }),
      result({
        studentSlug: 'usr-0000000000000000000003',
        studentName: 'Student C',
        sessionSlug: 'ses-0000000000000000000000010',
        unitSlug: 'unit-other',
        unitTitle: 'Other Unit',
        createdAt: '2026-12-11T10:00:00.000Z',
      }),
    ];
    const data = buildLecturerDashboardData({
      results,
      pilotStatistics: PILOT,
      units: [
        unit('unit-one', 'Unit One', 'published'),
        unit('unit-two', 'Unit Two', 'draft'),
      ],
      scenarioCounts: { 'unit-one': 2, 'unit-two': null },
    });
    expect(data.studentStatistics.map((s) => s.studentSlug)).toEqual([
      'usr-0000000000000000000002',
      'usr-0000000000000000000003',
      'usr-0000000000000000000001',
    ]);
    expect(data.studentStatistics[0]?.activitySessions).toBe(1);
    expect(data.studentStatistics[2]?.sessionCount).toBe(1);
    const unitOne = data.unitStatistics.find((u) => u.unitSlug === 'unit-one');
    expect(unitOne?.sessionCount).toBe(2);
    expect(unitOne?.scenarioCount).toBe(2);
    const other = data.unitStatistics.find((u) => u.unitSlug === 'unit-other');
    expect(other?.publicationStatus).toBe('unavailable');
    expect(other?.scenarioCount).toBeNull();
    expect(other?.sessionCount).toBe(1);
    const draftUnit = data.unitStatistics.find(
      (u) => u.unitSlug === 'unit-two',
    );
    expect(draftUnit?.publicationStatus).toBe('draft');
    expect(draftUnit?.sessionCount).toBe(0);
  });

  test('empty persisted results produce honest zero summary and no recent rows', () => {
    const data = buildLecturerDashboardData({
      results: [],
      pilotStatistics: { status: 'unavailable', activities: [] },
      units: [],
    });
    expect(data.summary.participantCount).toBe(0);
    expect(data.summary.totalSessions).toBe(0);
    expect(data.summary.completedInteractionCount).toBe(0);
    expect(data.summary.scoredSessionCount).toBe(0);
    expect(data.recentActivities).toEqual([]);
    expect(data.studentStatistics).toEqual([]);
  });

  test('recent activities keep at most five newest sessions', () => {
    const results = Array.from({ length: 7 }, (_, index) =>
      result({
        sessionSlug: `ses-${String(index).padStart(25, '0')}`,
        studentSlug: `usr-${String(index).padStart(22, '0')}`,
        createdAt: `2026-12-${String(10 + index).padStart(2, '0')}T10:00:00.000Z`,
      }),
    );
    const data = buildLecturerDashboardData({
      results,
      pilotStatistics: PILOT,
      units: [],
    });
    expect(data.recentActivities).toHaveLength(5);
    expect(data.recentActivities[0]?.session.status.createdAt).toBe(
      '2026-12-16T10:00:00.000Z',
    );
    expect(data.dailyActivityTrend).toHaveLength(7);
    expect(data.dailyActivityTrend[0]?.date).toBe('2026-12-10');
    expect(data.dailyActivityTrend[6]?.date).toBe('2026-12-16');
  });

  test('computes daily UTC trend and workspace summary from inputs', () => {
    const results = [
      result({
        sessionSlug: 'ses-0000000000000000000000101',
        activityType: 'conversation',
        createdAt: '2026-12-10T08:00:00.000Z',
      }),
      result({
        sessionSlug: 'ses-0000000000000000000000102',
        activityType: 'activity',
        interactionStatus: 'cancelled',
        createdAt: '2026-12-10T18:00:00.000Z',
      }),
      result({
        sessionSlug: 'ses-0000000000000000000000103',
        activityType: 'vocab_focus',
        createdAt: '2026-12-12T09:00:00.000Z',
      }),
    ];
    const data = buildLecturerDashboardData({
      results,
      pilotStatistics: PILOT,
      units: [
        unit('unit-one', 'Unit One', 'published'),
        unit('unit-two', 'Unit Two', 'draft'),
      ],
      scenarioCounts: { 'unit-one': 3, 'unit-two': 1 },
    });
    expect(data.dailyActivityTrend).toEqual([
      {
        date: '2026-12-10',
        totalSessions: 2,
        conversationSessions: 1,
        activitySessions: 1,
        vocabFocusSessions: 0,
        completedInteractions: 1,
      },
      {
        date: '2026-12-12',
        totalSessions: 1,
        conversationSessions: 0,
        activitySessions: 0,
        vocabFocusSessions: 1,
        completedInteractions: 1,
      },
    ]);
    expect(data.workspaceSummary.publishedUnits).toBe(1);
    expect(data.workspaceSummary.draftUnits).toBe(1);
    expect(data.workspaceSummary.publishedScenarios).toBe(4);
    expect(data.tableLimits.dailyActivityTrend).toEqual({
      returnedCount: 2,
      totalCount: 2,
      truncated: false,
    });
  });
});
