import { z } from 'zod';
import { dateTime } from '../formats';
import {
  activityTypeSchema,
  decimalStringSchema,
  unsignedIntStringSchema,
} from './session';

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

export type StatusCounts = z.infer<typeof statusCountsSchema>;
export type ActivityBreakdown = z.infer<typeof activityBreakdownSchema>;
export type ScoreSeries = z.infer<typeof scoreSeriesSchema>;
export type Aggregate = z.infer<typeof aggregateSchema>;
export type StatisticsStatus = z.infer<typeof statisticsStatusSchema>;
export type StatisticsView = z.infer<typeof statisticsViewSchema>;
export type PilotStatistics = z.infer<typeof pilotStatisticsSchema>;
