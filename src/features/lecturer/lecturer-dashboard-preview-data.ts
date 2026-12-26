import type { LecturerResultSummary, PilotStatistics } from '@/contracts/dto';
import { createSyntheticLecturerDashboardFixture } from '@/features/dashboard/synthetic-fixtures';
import type {
  LecturerCefrBucket,
  LecturerDashboardData,
} from '@/features/dashboard/types';
import { buildLecturerDashboardData } from './lecturer-dashboard-data';
import { DEFAULT_TIME_ZONE } from '@/lib/time-zone';

const CALCULATED_AT = '2026-12-09T23:59:59.000Z';
const ACTIVITIES = ['conversation', 'activity', 'vocab_focus'] as const;

function dateBoundary(value: string): number | null {
  if (!value) return null;
  const date = new Date(`${value}T00:00:00.000Z`);
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
    Number.isNaN(date.getTime()) ||
    date.toISOString().slice(0, 10) !== value
  ) {
    throw new Error('Invalid preview reporting date');
  }
  return date.getTime();
}

const BASE_FIXTURE = createSyntheticLecturerDashboardFixture();

function previewSessions(): LecturerResultSummary[] {
  const base = BASE_FIXTURE.recentActivities;
  const scored = base.map((entry, index): LecturerResultSummary => {
    const at = `2026-12-09T${String(10 + index).padStart(2, '0')}:00:00.000Z`;
    return {
      ...entry,
      session: {
        ...entry.session,
        finalScore: ['81.5', '76.0', '85.0'][index],
        status: {
          ...entry.session.status,
          sessionSlug: `ses-preview-scored-000000${index}`,
          interactionStatus: 'finished',
          endReason: index === 0 ? 'objectives_met' : 'all_answers',
          assessmentStatus: 'completed',
          feedbackStatus: 'completed',
          createdAt: at,
          startedAt: at,
          endedAt: at,
          updatedAt: at,
          pollAfterMs: null,
        },
      },
    };
  });
  const cancelled: LecturerResultSummary = {
    ...base[0],
    session: {
      ...base[0].session,
      finalScore: null,
      status: {
        ...base[0].session.status,
        sessionSlug: 'ses-preview-cancelled-000001',
        interactionStatus: 'cancelled',
        endReason: 'cancelled',
        assessmentStatus: 'not_applicable',
        feedbackStatus: 'not_applicable',
        createdAt: '2026-12-07T00:00:00.000Z',
        startedAt: '2026-12-07T00:00:00.000Z',
        endedAt: '2026-12-07T00:01:00.000Z',
        updatedAt: '2026-12-07T00:01:00.000Z',
      },
    },
  };
  return [...base, ...scored, cancelled];
}

const PREVIEW_SESSIONS = previewSessions();

/** Synthetic UI evidence only; never a fallback for persisted API failures. */
export function buildPreviewDashboardData(
  fromDate: string,
  toDate: string,
): LecturerDashboardData {
  const from = dateBoundary(fromDate);
  const end = dateBoundary(toDate);
  const to = end === null ? null : end + 86_400_000;
  if (from !== null && to !== null && from >= to) {
    throw new Error('Preview start date must not follow end date');
  }
  const results = PREVIEW_SESSIONS.filter(({ session }) => {
    const at = Date.parse(session.status.createdAt);
    return (from === null || at >= from) && (to === null || at < to);
  });
  const activityStatistics: PilotStatistics = {
    status: 'ready',
    activities: ACTIVITIES.map((activityType) => {
      const subset = results.filter(
        (entry) => entry.session.status.activityType === activityType,
      );
      const summary = buildLecturerDashboardData({
        results: subset,
        units: [],
        pilotStatistics: { status: 'unavailable', activities: [] },
        calculatedAt: CALCULATED_AT,
      }).summary;
      const scores = subset.flatMap(({ session }) =>
        session.status.assessmentStatus === 'completed' &&
        session.finalScore !== null
          ? [Number(session.finalScore)]
          : [],
      );
      return {
        activityType,
        statistics: {
          status: 'ready',
          aggregate: {
            definitionVersion: 'ui-preview-v1',
            calculatedAt: CALCULATED_AT,
            sourceSessionCount: String(subset.length),
            scoredSessionCount: String(scores.length),
            statusCounts: summary.statusCounts,
            activityBreakdown: summary.activityBreakdown.map((item) => ({
              ...item,
            })),
            scoreSeries: scores.length
              ? [
                  {
                    activityType,
                    comparisonKey: `ui-preview-${activityType}`,
                    scoreScale: { minimum: '0', maximum: '100' },
                    eligibleCount: String(scores.length),
                    averageScore: (
                      scores.reduce((sum, score) => sum + score, 0) /
                      scores.length
                    ).toFixed(1),
                    synthetic: true,
                  },
                ]
              : [],
          },
        },
      };
    }),
  };
  const cefrDistribution: LecturerCefrBucket[] = (() => {
    const scored = results.filter(
      ({ session }) =>
        session.status.assessmentStatus === 'completed' &&
        session.finalScore !== null,
    );
    if (scored.length === 0) return [];
    const counts: Record<
      'B1' | 'B2',
      {
        total: number;
        conversation: number;
        activity: number;
        vocab_focus: number;
      }
    > = {
      B1: { total: 0, conversation: 0, activity: 0, vocab_focus: 0 },
      B2: { total: 0, conversation: 0, activity: 0, vocab_focus: 0 },
    };
    for (const { session } of scored) {
      const level = Number(session.finalScore) >= 80 ? 'B2' : 'B1';
      counts[level].total += 1;
      counts[level][session.status.activityType] += 1;
    }
    return (['B1', 'B2'] as const).flatMap((cefrLevel) => {
      const row = counts[cefrLevel];
      if (row.total === 0) return [];
      return [
        {
          cefrLevel,
          totalCount: row.total,
          conversationCount: row.conversation,
          activityCount: row.activity,
          vocabFocusCount: row.vocab_focus,
        },
      ];
    });
  })();
  const data = buildLecturerDashboardData({
    results,
    units: [],
    pilotStatistics: activityStatistics,
    cefrDistribution,
    workspaceSummary: BASE_FIXTURE.workspaceSummary,
    calculatedAt: CALCULATED_AT,
  });
  const catalog = BASE_FIXTURE.unitStatistics;
  return {
    ...data,
    reportingPeriod: {
      from: from === null ? null : new Date(from).toISOString(),
      to: to === null ? null : new Date(to).toISOString(),
      timezone: DEFAULT_TIME_ZONE,
    },
    unitStatistics: catalog.map((unit) => {
      const activity = data.unitStatistics.find(
        (item) => item.unitSlug === unit.unitSlug,
      );
      return {
        ...unit,
        sessionCount: activity?.sessionCount ?? 0,
        conversationSessions: activity?.conversationSessions ?? 0,
        activitySessions: activity?.activitySessions ?? 0,
        vocabFocusSessions: activity?.vocabFocusSessions ?? 0,
      };
    }),
    tableLimits: {
      ...data.tableLimits,
      unitStatistics: {
        returnedCount: catalog.length,
        totalCount: catalog.length,
        truncated: false,
      },
    },
  };
}
