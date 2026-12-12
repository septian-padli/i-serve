import { z } from 'zod';
import { uuidV7Schema } from '../contracts/dto';

export {
  ASSESS_ACTIVITY_QUEUE,
  ASSESS_CONVERSATION_QUEUE,
  ASSESS_VOCAB_QUEUE,
  CLEANUP_EVIDENCE_QUEUE,
  RECOMPUTE_STATISTICS_QUEUE,
} from '../infrastructure/queue/boss';

export const assessConversationJobSchema = z.strictObject({
  sessionId: uuidV7Schema,
});

export const assessActivityJobSchema = z.strictObject({
  sessionId: uuidV7Schema,
});

export const assessVocabJobSchema = z.strictObject({
  sessionId: uuidV7Schema,
});

export const cleanupEvidenceJobSchema = z.strictObject({
  sessionId: uuidV7Schema,
});

export const recomputeStatisticsJobSchema = z.strictObject({
  sessionId: uuidV7Schema,
});

export type AssessConversationJob = z.infer<typeof assessConversationJobSchema>;
export type AssessActivityJob = z.infer<typeof assessActivityJobSchema>;
export type AssessVocabJob = z.infer<typeof assessVocabJobSchema>;
export type CleanupEvidenceJob = z.infer<typeof cleanupEvidenceJobSchema>;
export type RecomputeStatisticsJob = z.infer<
  typeof recomputeStatisticsJobSchema
>;
