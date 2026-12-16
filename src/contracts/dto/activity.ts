import { z } from 'zod';
import { dateTime, uri } from '../formats';
import {
  sessionSummarySchema,
  unsignedIntStringSchema,
  versionPinsSchema,
} from './session';
import { questionTypeSchema } from './configuration';

/** How a Student answered one question slot. */
export const ANSWER_TYPE_SOURCE_ID = 'urn:iserve:contract:1:AnswerType';

export const answerTypeSchema = z.enum(['audio', 'boolean']);

export type AnswerType = z.infer<typeof answerTypeSchema>;

/** Canonical source: urn:iserve:contract:1:QuestionSlot (docs/contracts/schemas/practice/QuestionSlot.schema.json). */
export const QUESTION_SLOT_SOURCE_ID = 'urn:iserve:contract:1:QuestionSlot';
export const questionSlotSchema = z.strictObject({
  position: z.number().int().min(1).max(5),
  questionType: questionTypeSchema.nullable(),
  answerType: answerTypeSchema,
  questionText: z.string().nullable(),
  playedCount: z.number().int().min(0),
  accepted: z.boolean(),
  /** The Student's own accepted True/False choice, for resume only. */
  acceptedValue: z.boolean().nullable(),
});

/** Canonical source: urn:iserve:contract:1:ActivityProgress (docs/contracts/schemas/practice/ActivityProgress.schema.json). */
export const ACTIVITY_PROGRESS_SOURCE_ID =
  'urn:iserve:contract:1:ActivityProgress';

export const activityProgressSchema = z.strictObject({
  questions: z.array(questionSlotSchema).length(5),
  acceptedCount: z.number().int().min(0).max(5),
  currentPosition: z.number().int().min(1).max(5).nullable(),
});

/** Canonical source: urn:iserve:contract:1:ActivityLimits (docs/contracts/schemas/practice/ActivityLimits.schema.json). */
export const ACTIVITY_LIMITS_SOURCE_ID = 'urn:iserve:contract:1:ActivityLimits';

/**
 * Values pinned to the session's Activity configuration version. NULL keeps the
 * existing "unconfigured" semantics; no academic default is invented here.
 */
export const activityLimitsSchema = z.strictObject({
  replayLimit: z.number().int().min(0).nullable(),
  maxAnswerDurationMs: z.number().int().min(1).nullable(),
  maxAnswerSubmissions: z.number().int().min(1).nullable(),
  showQuestionText: z.boolean().nullable(),
});

/** Canonical source: urn:iserve:contract:1:ActivitySession (docs/contracts/schemas/practice/ActivitySession.schema.json). */
export const ACTIVITY_SESSION_SOURCE_ID =
  'urn:iserve:contract:1:ActivitySession';
export const activitySessionSchema = z.strictObject({
  activityType: z.literal('activity'),
  summary: sessionSummarySchema,
  versions: versionPinsSchema,
  limits: activityLimitsSchema,
  progress: activityProgressSchema,
});

/** Canonical source: urn:iserve:contract:1:BooleanAnswer (docs/contracts/schemas/practice/BooleanAnswer.schema.json). */
export const BOOLEAN_ANSWER_SOURCE_ID = 'urn:iserve:contract:1:BooleanAnswer';

export const booleanAnswerSchema = z.strictObject({
  value: z.boolean(),
});

export type BooleanAnswer = z.infer<typeof booleanAnswerSchema>;

/** Canonical source: urn:iserve:contract:1:AudioAccess (docs/contracts/schemas/practice/AudioAccess.schema.json). */
export const AUDIO_ACCESS_SOURCE_ID = 'urn:iserve:contract:1:AudioAccess';

export const audioAccessSchema = z.strictObject({
  url: uri(),
  expiresAt: dateTime(),
  contentType: z.string().min(1),
  stateRevision: unsignedIntStringSchema,
});

export type QuestionSlot = z.infer<typeof questionSlotSchema>;
export type ActivityProgress = z.infer<typeof activityProgressSchema>;
export type ActivityLimits = z.infer<typeof activityLimitsSchema>;
export type ActivitySession = z.infer<typeof activitySessionSchema>;
export type AudioAccess = z.infer<typeof audioAccessSchema>;
