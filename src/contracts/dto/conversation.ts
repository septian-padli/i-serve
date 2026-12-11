import { z } from 'zod';
import { sessionSummarySchema, versionPinsSchema } from './session';

/** Canonical source: urn:iserve:contract:1:ConversationProgress (docs/contracts/schemas/practice/ConversationProgress.schema.json). */
export const CONVERSATION_PROGRESS_SOURCE_ID =
  'urn:iserve:contract:1:ConversationProgress';

export const objectiveProgressItemSchema = z.strictObject({
  key: z.string().min(1),
  status: z.enum(['pending', 'met', 'unknown']),
});

export const conversationProgressSchema = z.strictObject({
  initiator: z.enum(['student', 'ai']),
  studentTurnCount: z.number().int().min(0),
  interruptionCount: z.number().int().min(0),
  objectiveProgress: z.array(objectiveProgressItemSchema).nullable(),
});

/** Canonical source: urn:iserve:contract:1:ConversationSession (docs/contracts/schemas/practice/ConversationSession.schema.json). */
export const CONVERSATION_SESSION_SOURCE_ID =
  'urn:iserve:contract:1:ConversationSession';

export const conversationSessionSchema = z.strictObject({
  activityType: z.literal('conversation'),
  summary: sessionSummarySchema,
  versions: versionPinsSchema,
  progress: conversationProgressSchema,
});

export type ConversationProgress = z.infer<typeof conversationProgressSchema>;
export type ConversationSession = z.infer<typeof conversationSessionSchema>;
