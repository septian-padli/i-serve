import { z } from 'zod';
import { vocabTextKindSchema } from './configuration';
import { vocabAttemptSchema } from './assessment';
import { sessionSummarySchema, versionPinsSchema } from './session';

/** Canonical source: urn:iserve:contract:1:VocabSlot (docs/contracts/schemas/practice/VocabSlot.schema.json). */
export const VOCAB_SLOT_SOURCE_ID = 'urn:iserve:contract:1:VocabSlot';

export const vocabItemStatusSchema = z.enum([
  'pending',
  'in_progress',
  'passed',
  'exhausted',
  'failed',
  'skipped',
]);

export const vocabSlotSchema = z.strictObject({
  position: z.number().int().min(1),
  referenceText: z.string().min(1),
  textKind: vocabTextKindSchema,
  status: vocabItemStatusSchema,
  academicAttempts: z.number().int().min(0),
  audioAvailable: z.boolean(),
  playedCount: z.number().int().min(0),
});

/** Canonical source: urn:iserve:contract:1:VocabProgress (docs/contracts/schemas/practice/VocabProgress.schema.json). */
export const VOCAB_PROGRESS_SOURCE_ID = 'urn:iserve:contract:1:VocabProgress';

export const vocabProgressSchema = z.strictObject({
  targetItemCount: z.number().int().min(1),
  items: z.array(vocabSlotSchema),
  currentPosition: z.number().int().min(1).nullable(),
  audioReplayLimit: z.number().int().min(0).nullable(),
});

/** Canonical source: urn:iserve:contract:1:VocabSession (docs/contracts/schemas/practice/VocabSession.schema.json). */
export const VOCAB_SESSION_SOURCE_ID = 'urn:iserve:contract:1:VocabSession';

export const vocabSessionSchema = z.strictObject({
  activityType: z.literal('vocab_focus'),
  summary: sessionSummarySchema,
  versions: versionPinsSchema,
  progress: vocabProgressSchema,
  attempts: z.array(vocabAttemptSchema),
});

export type VocabItemStatus = z.infer<typeof vocabItemStatusSchema>;
export type VocabSlot = z.infer<typeof vocabSlotSchema>;
export type VocabProgress = z.infer<typeof vocabProgressSchema>;
export type VocabSession = z.infer<typeof vocabSessionSchema>;
