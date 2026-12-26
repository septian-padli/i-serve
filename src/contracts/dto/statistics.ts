import { z } from 'zod';
import { date, dateTime } from '../formats';
import {
  activityTypeSchema,
  decimalStringSchema,
  sessionSummarySchema,
  slugSchema,
  unsignedIntStringSchema,
} from './session';
import { userSlugSchema } from './profile';
import { lecturerResultSummarySchema } from './results';
import { TIME_ZONES } from '../../lib/time-zone';

/** Canonical source: urn:iserve:contract:1:StatusCounts (docs/contracts/schemas/statistics/StatusCounts.schema.json). */
export const STATUS_COUNTS_SOURCE_ID = 'urn:iserve:contract:1:StatusCounts';

export const statusCountsSchema = z.strictObject({
  interaction: z.strictObject({
    created: unsignedIntStringSchema.optional(),
    active: unsignedIntStringSchema.optional(),
    interrupted: unsignedIntStringSchema.optional(),
    finished: unsignedIntStringSchema.optional(),
    failed: unsignedIntStringSchema.optional(),
    cancelled: unsignedIntStringSchema.optional(),
  }),
  assessment: z.strictObject({
    pending: unsignedIntStringSchema.optional(),
    processing: unsignedIntStringSchema.optional(),
    completed: unsignedIntStringSchema.optional(),
    withheld: unsignedIntStringSchema.optional(),
    failed: unsignedIntStringSchema.optional(),
    not_applicable: unsignedIntStringSchema.optional(),
  }),
});

/** Canonical source: urn:iserve:contract:1:ActivityBreakdown (docs/contracts/schemas/statistics/ActivityBreakdown.schema.json). */
export const ACTIVITY_BREAKDOWN_SOURCE_ID =
  'urn:iserve:contract:1:ActivityBreakdown';

export const activityBreakdownSchema = z.strictObject({
  activityType: activityTypeSchema,
  sessionCount: unsignedIntStringSchema,
  scoredSessionCount: unsignedIntStringSchema,
});

/** Canonical source: urn:iserve:contract:1:ScoreSeries (docs/contracts/schemas/statistics/ScoreSeries.schema.json). */
export const SCORE_SERIES_SOURCE_ID = 'urn:iserve:contract:1:ScoreSeries';

export const scoreSeriesSchema = z.strictObject({
  activityType: activityTypeSchema,
  comparisonKey: z.string().min(1),
  scoreScale: z.strictObject({
    minimum: decimalStringSchema,
    maximum: decimalStringSchema,
  }),
  eligibleCount: unsignedIntStringSchema,
  averageScore: decimalStringSchema.nullable().optional(),
  synthetic: z.boolean().optional(),
});

/** Canonical source: urn:iserve:contract:1:Aggregate (docs/contracts/schemas/statistics/Aggregate.schema.json). */
export const AGGREGATE_SOURCE_ID = 'urn:iserve:contract:1:Aggregate';

export const aggregateSchema = z.strictObject({
  definitionVersion: z.string().min(1),
  calculatedAt: dateTime(),
  sourceSessionCount: unsignedIntStringSchema,
  scoredSessionCount: unsignedIntStringSchema,
  statusCounts: statusCountsSchema,
  activityBreakdown: z.array(activityBreakdownSchema).max(3),
  scoreSeries: z.array(scoreSeriesSchema),
});

/** Canonical source: urn:iserve:contract:1:StatisticsView (docs/contracts/schemas/statistics/StatisticsView.schema.json). */
export const STATISTICS_VIEW_SOURCE_ID = 'urn:iserve:contract:1:StatisticsView';

export const statisticsStatusSchema = z.enum([
  'ready',
  'pending',
  'stale',
  'unavailable',
]);

export const statisticsViewSchema = z
  .strictObject({
    status: statisticsStatusSchema,
    aggregate: aggregateSchema.nullable(),
  })
  .superRefine((value, ctx) => {
    if (value.status === 'ready' && value.aggregate === null) {
      ctx.addIssue({
        code: 'custom',
        path: ['aggregate'],
        message: 'Ready statistics require non-null aggregate',
      });
    }
    if (
      (value.status === 'pending' || value.status === 'unavailable') &&
      value.aggregate !== null
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['aggregate'],
        message: 'Pending/unavailable statistics require null aggregate',
      });
    }
  });

/** Canonical source: urn:iserve:contract:1:PilotStatistics (docs/contracts/schemas/statistics/PilotStatistics.schema.json). */
export const PILOT_STATISTICS_SOURCE_ID =
  'urn:iserve:contract:1:PilotStatistics';

export const pilotStatisticsSchema = z.strictObject({
  status: statisticsStatusSchema,
  activities: z
    .array(
      z.strictObject({
        activityType: activityTypeSchema,
        statistics: statisticsViewSchema,
      }),
    )
    .max(3),
});

const nullableCountSchema = unsignedIntStringSchema.nullable();
const nullablePercentSchema = z.number().int().min(0).max(100).nullable();
const progressByUnitSchema = z.strictObject({
  status: z.enum(['ready', 'empty', 'unavailable']),
  completedActivities: nullableCountSchema,
  totalActivities: nullableCountSchema,
  percent: nullablePercentSchema,
});
const tableLimitSchema = z.strictObject({
  returnedCount: unsignedIntStringSchema,
  totalCount: unsignedIntStringSchema,
  truncated: z.boolean(),
});
const studentActivityProjectionSchema = z.strictObject({
  unitSlug: slugSchema,
  scenarioSlug: slugSchema,
  activityType: activityTypeSchema,
  completed: z.boolean(),
  latestAttempt: sessionSummarySchema,
});
/** Canonical source: urn:iserve:contract:1:StudentDashboard (docs/contracts/schemas/statistics/StudentDashboard.schema.json). */
export const STUDENT_DASHBOARD_SOURCE_ID =
  'urn:iserve:contract:1:StudentDashboard';
export const studentDashboardSchema = z.strictObject({
  calculatedAt: dateTime(),
  progress: z.strictObject({
    status: z.enum(['ready', 'empty', 'unavailable']),
    completedActivities: nullableCountSchema,
    totalActivities: nullableCountSchema,
    percent: nullablePercentSchema,
    byUnit: z.record(z.string(), progressByUnitSchema),
  }),
  learningUnits: z.array(
    z.strictObject({
      unitSlug: slugSchema,
      unitTitle: z.string().min(1),
      unitSummary: z.string().nullable(),
      scenarioCount: unsignedIntStringSchema,
      objectivesCount: unsignedIntStringSchema,
      enabledActivities: z.array(activityTypeSchema).max(3),
    }),
  ),
  activityStatistics: pilotStatisticsSchema,
  recentActivities: z.array(sessionSummarySchema).max(5),
  attemptSummary: z.strictObject({
    sessionCount: unsignedIntStringSchema,
    scoredCount: unsignedIntStringSchema,
    withoutScoreCount: unsignedIntStringSchema,
    pendingCount: unsignedIntStringSchema,
    withheldCount: unsignedIntStringSchema,
    pendingOrWithheldCount: unsignedIntStringSchema,
    failedOrCancelledCount: unsignedIntStringSchema,
  }),
  learningProjection: z.strictObject({
    unitAttemptSummaries: z.record(
      z.string(),
      z.strictObject({
        sessionCount: unsignedIntStringSchema,
        scoredCount: unsignedIntStringSchema,
        withoutScoreCount: unsignedIntStringSchema,
      }),
    ),
    activities: z.array(studentActivityProjectionSchema).max(300),
    truncated: z.boolean(),
  }),
});
export const cefrLevelSchema = z.enum(['A1', 'A2', 'B1', 'B2', 'C1', 'C2']);

export const dailyActivityTrendPointSchema = z.strictObject({
  date: date(),
  totalSessions: unsignedIntStringSchema,
  conversationSessions: unsignedIntStringSchema,
  activitySessions: unsignedIntStringSchema,
  vocabFocusSessions: unsignedIntStringSchema,
  completedInteractions: unsignedIntStringSchema,
});

export const cefrDistributionBucketSchema = z.strictObject({
  cefrLevel: cefrLevelSchema,
  totalCount: unsignedIntStringSchema,
  conversationCount: unsignedIntStringSchema,
  activityCount: unsignedIntStringSchema,
  vocabFocusCount: unsignedIntStringSchema,
});

export const workspaceSummarySchema = z.strictObject({
  activeStudents: unsignedIntStringSchema,
  inactiveStudents: unsignedIntStringSchema,
  activeLecturers: unsignedIntStringSchema,
  pendingInvitations: unsignedIntStringSchema,
  publishedUnits: unsignedIntStringSchema,
  draftUnits: unsignedIntStringSchema,
  publishedScenarios: unsignedIntStringSchema,
  draftScenarios: unsignedIntStringSchema,
  activeBanners: unsignedIntStringSchema,
  totalBanners: unsignedIntStringSchema,
});

/** Canonical source: urn:iserve:contract:1:LecturerDashboard (docs/contracts/schemas/statistics/LecturerDashboard.schema.json). */
export const LECTURER_DASHBOARD_SOURCE_ID =
  'urn:iserve:contract:1:LecturerDashboard';
export const lecturerDashboardSchema = z.strictObject({
  calculatedAt: dateTime(),
  reportingPeriod: z.strictObject({
    from: dateTime().nullable(),
    to: dateTime().nullable(),
    timezone: z.enum(TIME_ZONES),
  }),
  summary: z.strictObject({
    calculatedAt: dateTime(),
    participantCount: unsignedIntStringSchema,
    totalSessions: unsignedIntStringSchema,
    completedInteractionCount: unsignedIntStringSchema,
    scoredSessionCount: unsignedIntStringSchema,
    statusCounts: statusCountsSchema,
    activityBreakdown: z.array(activityBreakdownSchema).max(3),
  }),
  activityStatistics: pilotStatisticsSchema,
  unitStatistics: z
    .array(
      z.strictObject({
        unitSlug: slugSchema,
        unitTitle: z.string().min(1),
        publicationStatus: z.enum(['draft', 'published', 'unavailable']),
        scenarioCount: nullableCountSchema,
        sessionCount: unsignedIntStringSchema,
        conversationSessions: unsignedIntStringSchema,
        activitySessions: unsignedIntStringSchema,
        vocabFocusSessions: unsignedIntStringSchema,
        href: z.string().min(1),
      }),
    )
    .max(100),
  studentStatistics: z
    .array(
      z.strictObject({
        studentSlug: userSlugSchema,
        studentLabel: z.string().min(1),
        sessionCount: unsignedIntStringSchema,
        completedInteractionCount: unsignedIntStringSchema,
        conversationSessions: unsignedIntStringSchema,
        activitySessions: unsignedIntStringSchema,
        vocabFocusSessions: unsignedIntStringSchema,
        nonScoredSessions: unsignedIntStringSchema,
        lastActivityAt: dateTime(),
      }),
    )
    .max(100),
  recentActivities: z.array(lecturerResultSummarySchema).max(5),
  dailyActivityTrend: z.array(dailyActivityTrendPointSchema).max(90),
  cefrDistribution: z.array(cefrDistributionBucketSchema).max(6),
  workspaceSummary: workspaceSummarySchema,
  tableLimits: z.strictObject({
    unitStatistics: tableLimitSchema,
    studentStatistics: tableLimitSchema,
    dailyActivityTrend: tableLimitSchema,
  }),
});
export type CefrLevel = z.infer<typeof cefrLevelSchema>;
export type DailyActivityTrendPoint = z.infer<
  typeof dailyActivityTrendPointSchema
>;
export type CefrDistributionBucket = z.infer<
  typeof cefrDistributionBucketSchema
>;
export type WorkspaceSummary = z.infer<typeof workspaceSummarySchema>;
export type StatusCounts = z.infer<typeof statusCountsSchema>;
export type ActivityBreakdown = z.infer<typeof activityBreakdownSchema>;
export type ScoreSeries = z.infer<typeof scoreSeriesSchema>;
export type Aggregate = z.infer<typeof aggregateSchema>;
export type StatisticsStatus = z.infer<typeof statisticsStatusSchema>;
export type StatisticsView = z.infer<typeof statisticsViewSchema>;
export type PilotStatistics = z.infer<typeof pilotStatisticsSchema>;
export type StudentDashboard = z.infer<typeof studentDashboardSchema>;
export type LecturerDashboard = z.infer<typeof lecturerDashboardSchema>;
