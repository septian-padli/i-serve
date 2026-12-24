import type { PgBoss } from 'pg-boss';
import type { ConversationEvaluatorAdapter } from '../infrastructure/ai/evaluator/types';
import type { SpeechAssessmentAdapter } from '../infrastructure/ai/speech/types';
import type { DatabaseClient } from '../infrastructure/database/client';
import type { TemporaryEvidenceStore } from '../infrastructure/evidence/types';
import { getLogger } from '../infrastructure/observability/logger';
import { ensureConversationQueues } from '../infrastructure/queue/boss';
import { reconcileGeneratedAudioOrphans } from '../features/learning-content/audio-generation-pipeline';
import { processAssessActivityJob } from './handlers/assess-activity';
import {
  processAssessConversationJob,
  type AssessConversationOutcome,
} from './handlers/assess-conversation';
import {
  processAssessVocabJob,
  type AssessVocabDependencies,
} from './handlers/assess-vocab';
import {
  processCleanupEvidenceJob,
  sweepOrphanedEvidence,
} from './handlers/cleanup-evidence';
import { reconcileConversationAssessments } from './handlers/reconcile-assessments';
import { processRecomputeStatisticsJob } from './handlers/recompute-statistics';
import {
  ASSESS_ACTIVITY_QUEUE,
  ASSESS_CONVERSATION_QUEUE,
  ASSESS_VOCAB_QUEUE,
  CLEANUP_EVIDENCE_QUEUE,
  RECOMPUTE_STATISTICS_QUEUE,
  assessActivityJobSchema,
  assessConversationJobSchema,
  assessVocabJobSchema,
  cleanupEvidenceJobSchema,
  recomputeStatisticsJobSchema,
} from './queues';

type AppDb = DatabaseClient['db'];

export interface ConversationWorkerOptions {
  db: AppDb;
  boss: PgBoss;
  evidenceStore: TemporaryEvidenceStore;
  speechAdapter: SpeechAssessmentAdapter;
  evaluatorAdapter: ConversationEvaluatorAdapter;
  pollingIntervalSeconds?: number;
  orphanSweepIntervalMs?: number;
  assessmentReconcileIntervalMs?: number;
  assessmentStaleClaimMs?: number;
  audioOrphanSweepIntervalMs?: number;
  audioOrphanGraceMs?: number;
  audioOrphanBatchLimit?: number;
  onAudioOrphanReconciled?: (result: {
    inspected: number;
    cleaned: number;
    referenced: number;
    skippedActive: number;
    skippedGrace: number;
    failed: number;
  }) => void;
  maxEvaluatorRetries?: number;
  vocabFeedbackGenerator?: AssessVocabDependencies['feedbackGenerator'];
  onStatisticsRecomputed?: (sessionId: string) => Promise<void> | void;
  onAssessmentProcessed?: (
    sessionId: string,
    outcome: AssessConversationOutcome,
  ) => void;
}

export interface ConversationWorker {
  start(): Promise<void>;
  stop(): Promise<void>;
}

export function createConversationWorker(
  options: ConversationWorkerOptions,
): ConversationWorker {
  const logger = getLogger().child({ component: 'conversation-worker' });
  const pollingIntervalSeconds = Math.max(
    0.5,
    options.pollingIntervalSeconds ?? 0.5,
  );
  let sweepTimer: ReturnType<typeof setInterval> | null = null;
  let orphanSweepInFlight: Promise<void> | null = null;
  let assessmentReconcileTimer: ReturnType<typeof setInterval> | null = null;
  let assessmentReconcileInFlight: Promise<void> | null = null;
  let audioOrphanTimer: ReturnType<typeof setInterval> | null = null;
  let audioOrphanInFlight: Promise<void> | null = null;
  let started = false;

  return {
    async start(): Promise<void> {
      if (started) return;
      await ensureConversationQueues(options.boss);

      await options.boss.work(
        ASSESS_CONVERSATION_QUEUE,
        { pollingIntervalSeconds },
        async (jobs) => {
          for (const job of jobs) {
            const parsed = assessConversationJobSchema.safeParse(job.data);
            if (!parsed.success) {
              logger.warn(
                { queue: ASSESS_CONVERSATION_QUEUE },
                'Skipped malformed assessment job payload',
              );
              continue;
            }
            const outcome = await processAssessConversationJob(
              {
                db: options.db,
                boss: options.boss,
                evidenceStore: options.evidenceStore,
                speechAdapter: options.speechAdapter,
                evaluatorAdapter: options.evaluatorAdapter,
                maxEvaluatorRetries: options.maxEvaluatorRetries,
                staleClaimMs: options.assessmentStaleClaimMs,
                signal: job.signal,
              },
              parsed.data,
            );
            options.onAssessmentProcessed?.(parsed.data.sessionId, outcome);
          }
        },
      );

      await options.boss.work(
        ASSESS_ACTIVITY_QUEUE,
        { pollingIntervalSeconds },
        async (jobs) => {
          for (const job of jobs) {
            const parsed = assessActivityJobSchema.safeParse(job.data);
            if (!parsed.success) {
              logger.warn(
                { queue: ASSESS_ACTIVITY_QUEUE },
                'Skipped malformed activity assessment job payload',
              );
              continue;
            }
            await processAssessActivityJob(
              {
                db: options.db,
                boss: options.boss,
                evidenceStore: options.evidenceStore,
                speechAdapter: options.speechAdapter,
                evaluatorAdapter: options.evaluatorAdapter,
                maxEvaluatorRetries: options.maxEvaluatorRetries,
                staleClaimMs: options.assessmentStaleClaimMs,
                signal: job.signal,
              },
              parsed.data,
            );
          }
        },
      );

      await options.boss.work(
        ASSESS_VOCAB_QUEUE,
        { pollingIntervalSeconds },
        async (jobs) => {
          for (const job of jobs) {
            const parsed = assessVocabJobSchema.safeParse(job.data);
            if (!parsed.success) {
              logger.warn(
                { queue: ASSESS_VOCAB_QUEUE },
                'Skipped malformed vocab assessment job payload',
              );
              continue;
            }
            await processAssessVocabJob(
              {
                db: options.db,
                boss: options.boss,
                staleClaimMs: options.assessmentStaleClaimMs,
                signal: job.signal,
                feedbackGenerator: options.vocabFeedbackGenerator,
              },
              parsed.data,
            );
          }
        },
      );

      await options.boss.work(
        CLEANUP_EVIDENCE_QUEUE,
        { pollingIntervalSeconds },
        async (jobs) => {
          for (const job of jobs) {
            const parsed = cleanupEvidenceJobSchema.safeParse(job.data);
            if (!parsed.success) continue;
            await processCleanupEvidenceJob(
              options.db,
              options.evidenceStore,
              parsed.data,
            );
          }
        },
      );

      await options.boss.work(
        RECOMPUTE_STATISTICS_QUEUE,
        { pollingIntervalSeconds },
        async (jobs) => {
          for (const job of jobs) {
            const parsed = recomputeStatisticsJobSchema.safeParse(job.data);
            if (!parsed.success) continue;
            await processRecomputeStatisticsJob(options.db, parsed.data);
            if (options.onStatisticsRecomputed) {
              await options.onStatisticsRecomputed(parsed.data.sessionId);
            }
          }
        },
      );

      if (
        options.orphanSweepIntervalMs !== undefined &&
        options.orphanSweepIntervalMs > 0
      ) {
        sweepTimer = setInterval(() => {
          if (orphanSweepInFlight) return;
          orphanSweepInFlight = sweepOrphanedEvidence(
            options.db,
            options.evidenceStore,
          )
            .then(() => undefined)
            .catch((error: unknown) => {
              logger.warn(
                {
                  component: 'orphan-sweep',
                  err: error instanceof Error ? error.message : String(error),
                },
                'Orphaned evidence sweep failed',
              );
            })
            .finally(() => {
              orphanSweepInFlight = null;
            });
        }, options.orphanSweepIntervalMs);
        sweepTimer.unref?.();
      }

      if (
        options.assessmentReconcileIntervalMs !== undefined &&
        options.assessmentReconcileIntervalMs > 0
      ) {
        const runAssessmentReconcile = () => {
          if (assessmentReconcileInFlight) return;
          assessmentReconcileInFlight = reconcileConversationAssessments(
            options.db,
            options.boss,
            { staleClaimMs: options.assessmentStaleClaimMs },
          )
            .then((result) => {
              if (
                result.enqueuedPending > 0 ||
                result.enqueuedStaleProcessing > 0 ||
                result.enqueuedStatistics > 0 ||
                result.failed > 0
              ) {
                logger.info(
                  { component: 'assessment-reconcile', ...result },
                  'Assessment reconciliation finished',
                );
              }
            })
            .catch((error: unknown) => {
              logger.warn(
                {
                  component: 'assessment-reconcile',
                  err: error instanceof Error ? error.message : String(error),
                },
                'Assessment reconciliation failed',
              );
            })
            .finally(() => {
              assessmentReconcileInFlight = null;
            });
        };
        assessmentReconcileTimer = setInterval(
          runAssessmentReconcile,
          options.assessmentReconcileIntervalMs,
        );
        assessmentReconcileTimer.unref?.();
      }

      if (
        options.audioOrphanSweepIntervalMs !== undefined &&
        options.audioOrphanSweepIntervalMs > 0
      ) {
        const graceMs = options.audioOrphanGraceMs;
        const batchLimit = options.audioOrphanBatchLimit;
        audioOrphanTimer = setInterval(() => {
          if (audioOrphanInFlight) return;
          audioOrphanInFlight = reconcileGeneratedAudioOrphans(options.db, {
            graceMs,
            limit: batchLimit,
          })
            .then((result) => {
              logger.info(
                { component: 'audio-orphan-reconcile', ...result },
                'Generated audio orphan reconciliation finished',
              );
              options.onAudioOrphanReconciled?.(result);
            })
            .catch((error: unknown) => {
              logger.warn(
                {
                  component: 'audio-orphan-reconcile',
                  err: error instanceof Error ? error.message : String(error),
                },
                'Generated audio orphan reconciliation failed',
              );
            })
            .finally(() => {
              audioOrphanInFlight = null;
            });
        }, options.audioOrphanSweepIntervalMs);
        audioOrphanTimer.unref?.();
      }

      started = true;
      logger.info('Conversation pg-boss worker started');
    },

    async stop(): Promise<void> {
      if (sweepTimer !== null) {
        clearInterval(sweepTimer);
        sweepTimer = null;
      }
      if (assessmentReconcileTimer !== null) {
        clearInterval(assessmentReconcileTimer);
        assessmentReconcileTimer = null;
      }
      if (audioOrphanTimer !== null) {
        clearInterval(audioOrphanTimer);
        audioOrphanTimer = null;
      }
      if (!started) return;
      started = false;
      if (assessmentReconcileInFlight) {
        await assessmentReconcileInFlight.catch(() => undefined);
      }
      if (audioOrphanInFlight) {
        await audioOrphanInFlight.catch(() => undefined);
      }
      if (orphanSweepInFlight) {
        await orphanSweepInFlight.catch(() => undefined);
      }
      await options.boss.stop({ graceful: true, close: false });
      logger.info('Conversation pg-boss worker stopped');
    },
  };
}
