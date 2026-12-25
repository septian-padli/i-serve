import { z } from 'zod';
import { dateTime } from '../formats';

/** Shared canonical primitive validators matching docs/contracts/common/*. */
export const slugSchema = z
  .string()
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/)
  .refine((value) => value !== 'create', {
    message: 'Slug cannot be "create"',
  });

/** Canonical source: urn:iserve:contract:1:SessionSlug (docs/contracts/common/SessionSlug.schema.json). */
export const SESSION_SLUG_SOURCE_ID = 'urn:iserve:contract:1:SessionSlug';

export const sessionSlugSchema = z.string().regex(/^ses-[A-Za-z0-9_-]{22,}$/);

export const uuidV7Schema = z
  .string()
  .regex(
    /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
  );

export const unsignedIntStringSchema = z.string().regex(/^(0|[1-9][0-9]*)$/);

export const decimalStringSchema = z
  .string()
  .regex(/^(0|[1-9][0-9]*)(\.[0-9]+)?$/);

export const activityTypeSchema = z.enum([
  'conversation',
  'activity',
  'vocab_focus',
]);

export const interactionStatusSchema = z.enum([
  'created',
  'active',
  'interrupted',
  'finished',
  'failed',
  'cancelled',
]);

export const endReasonSchema = z.enum([
  'manual_finish',
  'objectives_met',
  'inactivity',
  'duration_limit',
  'all_answers',
  'vocab_policy',
  'cancelled',
  'technical_failure',
]);

export const assessmentStatusSchema = z.enum([
  'pending',
  'processing',
  'completed',
  'withheld',
  'failed',
  'not_applicable',
]);

export const feedbackStatusSchema = z.enum([
  'pending',
  'processing',
  'completed',
  'failed',
  'not_applicable',
]);

/** Canonical source: urn:iserve:contract:1:SessionCreate (docs/contracts/schemas/practice/SessionCreate.schema.json). */
export const SESSION_CREATE_SOURCE_ID = 'urn:iserve:contract:1:SessionCreate';

export const sessionCreateSchema = z.strictObject({
  unitSlug: slugSchema,
  scenarioSlug: slugSchema,
  activityType: activityTypeSchema,
});

/** Canonical source: urn:iserve:contract:1:SessionStatus (docs/contracts/schemas/practice/SessionStatus.schema.json). */
export const SESSION_STATUS_SOURCE_ID = 'urn:iserve:contract:1:SessionStatus';

const TERMINAL_INTERACTION_STATUSES = new Set([
  'finished',
  'failed',
  'cancelled',
]);

const STARTED_INTERACTION_STATUSES = new Set([
  'active',
  'interrupted',
  'finished',
]);

export const sessionStatusSchema = z
  .strictObject({
    sessionSlug: sessionSlugSchema,
    activityType: activityTypeSchema,
    interactionStatus: interactionStatusSchema,
    endReason: endReasonSchema.nullable(),
    assessmentStatus: assessmentStatusSchema.nullable(),
    feedbackStatus: feedbackStatusSchema.nullable(),
    stateRevision: unsignedIntStringSchema,
    startedAt: dateTime().nullable(),
    endedAt: dateTime().nullable(),
    createdAt: dateTime(),
    updatedAt: dateTime(),
    pollAfterMs: z.number().int().min(1).nullable(),
  })
  .superRefine((value, ctx) => {
    if (TERMINAL_INTERACTION_STATUSES.has(value.interactionStatus)) {
      if (value.endedAt === null) {
        ctx.addIssue({
          code: 'custom',
          path: ['endedAt'],
          message: 'Terminal interactionStatus requires non-null endedAt',
        });
      }
      if (value.endReason === null) {
        ctx.addIssue({
          code: 'custom',
          path: ['endReason'],
          message: 'Terminal interactionStatus requires non-null endReason',
        });
      }
    } else {
      if (value.endedAt !== null) {
        ctx.addIssue({
          code: 'custom',
          path: ['endedAt'],
          message: 'Non-terminal interactionStatus requires endedAt to be null',
        });
      }
      if (value.endReason !== null) {
        ctx.addIssue({
          code: 'custom',
          path: ['endReason'],
          message:
            'Non-terminal interactionStatus requires endReason to be null',
        });
      }
    }

    if (
      STARTED_INTERACTION_STATUSES.has(value.interactionStatus) &&
      value.startedAt === null
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['startedAt'],
        message: 'Active/interrupted/finished session requires startedAt',
      });
    }

    if (value.assessmentStatus === null && value.feedbackStatus !== null) {
      ctx.addIssue({
        code: 'custom',
        path: ['feedbackStatus'],
        message: 'feedbackStatus must be null when assessmentStatus is null',
      });
    }
  });

/** Canonical source: urn:iserve:contract:1:SessionSummary (docs/contracts/schemas/practice/SessionSummary.schema.json). */
export const SESSION_SUMMARY_SOURCE_ID = 'urn:iserve:contract:1:SessionSummary';

export const sessionSummarySchema = z.strictObject({
  status: sessionStatusSchema,
  unitSlug: slugSchema,
  scenarioSlug: slugSchema,
  unitTitle: z.string().min(1),
  scenarioTitle: z.string().min(1),
  finalScore: decimalStringSchema.nullable(),
});

/** Canonical source: urn:iserve:contract:1:VersionPins (docs/contracts/schemas/practice/VersionPins.schema.json). */
export const VERSION_PINS_SOURCE_ID = 'urn:iserve:contract:1:VersionPins';

export const versionPinsSchema = z.strictObject({
  unitVersion: z.number().int().min(1),
  scenarioVersion: z.number().int().min(1),
  configurationVersion: z.number().int().min(1),
  aiConfigurationVersionId: uuidV7Schema,
  rubricVersionId: uuidV7Schema,
});

/** Canonical source: urn:iserve:contract:1:SessionFinish (docs/contracts/schemas/practice/SessionFinish.schema.json). */
export const SESSION_FINISH_SOURCE_ID = 'urn:iserve:contract:1:SessionFinish';

export const sessionFinishSchema = z.strictObject({});

/** Canonical source: urn:iserve:contract:1:CursorMeta (docs/contracts/common/CursorMeta.schema.json). */
export const CURSOR_META_SOURCE_ID = 'urn:iserve:contract:1:CursorMeta';

export const cursorMetaSchema = z.strictObject({
  nextCursor: z.string().min(1).nullable(),
  hasMore: z.boolean(),
});

/** Canonical source: urn:iserve:contract:1:HistoryPage (docs/contracts/schemas/practice/HistoryPage.schema.json). */
export const HISTORY_PAGE_SOURCE_ID = 'urn:iserve:contract:1:HistoryPage';

export const historySummarySchema = z.strictObject({
  total: z.number().int().nonnegative(),
  scored: z.number().int().nonnegative(),
  pendingOrWithheld: z.number().int().nonnegative(),
  failedOrCancelled: z.number().int().nonnegative(),
});
export const historyPageSchema = z.strictObject({
  items: z.array(sessionSummarySchema),
  pagination: cursorMetaSchema,
  summary: historySummarySchema.optional(),
});

export type ActivityType = z.infer<typeof activityTypeSchema>;
export type AssessmentStatus = z.infer<typeof assessmentStatusSchema>;
export type InteractionStatus = z.infer<typeof interactionStatusSchema>;
export type SessionCreate = z.infer<typeof sessionCreateSchema>;
export type SessionStatus = z.infer<typeof sessionStatusSchema>;
export type SessionSummary = z.infer<typeof sessionSummarySchema>;
export type VersionPins = z.infer<typeof versionPinsSchema>;
export type SessionFinish = z.infer<typeof sessionFinishSchema>;
export type CursorMeta = z.infer<typeof cursorMetaSchema>;
export type HistoryPage = z.infer<typeof historyPageSchema>;
export type HistorySummary = z.infer<typeof historySummarySchema>;
