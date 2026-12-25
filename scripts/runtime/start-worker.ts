import { createGeminiVocabFeedbackGenerator } from '../../src/infrastructure/ai/evaluator/gemini-vocab-feedback';
import { getAiAdapters } from '../../src/infrastructure/ai/runtime';
import {
  BACKGROUND_POOL_MAX,
  closeAuthDatabase,
  getAuthDatabase,
  getAuthSql,
} from '../../src/infrastructure/auth/database';
import { getServerEnvironment } from '../../src/infrastructure/config/env';
import { getSharedEvidenceStore } from '../../src/infrastructure/evidence/local-file-evidence-store';
import { getLogger } from '../../src/infrastructure/observability/logger';
import { startQueueBoss } from '../../src/infrastructure/queue/boss';
import { createConversationWorker } from '../../src/worker';
import {
  DEFAULT_WORKER_HEARTBEAT_FILE,
  resetWorkerHeartbeat,
  startWorkerHeartbeat,
} from '../../src/worker/heartbeat';

const logger = getLogger().child({ component: 'runtime-worker' });

// A restart must not inherit a fresh-looking heartbeat from the previous
// process: remove it before any startup work, then touch it only after the
// worker is running and the liveness probe still reaches PostgreSQL.
resetWorkerHeartbeat(DEFAULT_WORKER_HEARTBEAT_FILE);

async function main() {
  const environment = getServerEnvironment();
  const db = getAuthDatabase(BACKGROUND_POOL_MAX).db;
  // The worker owns queue registration; startQueueBoss registers them behind
  // the database advisory lock, and createConversationWorker re-verifies.
  const boss = await startQueueBoss(getAuthSql(), {
    startupTimeoutMs: environment.QUEUE_BOSS_STARTUP_TIMEOUT_MS,
  });

  const adapters = getAiAdapters();
  const evalCfg = adapters.configuration.evaluator;
  const vocabFeedbackGenerator =
    evalCfg.mode === 'real' && evalCfg.apiKey && evalCfg.model
      ? createGeminiVocabFeedbackGenerator({
          apiKey: evalCfg.apiKey,
          model: evalCfg.model,
        })
      : undefined;
  const worker = createConversationWorker({
    db,
    boss,
    evidenceStore: getSharedEvidenceStore(),
    speechAdapter: adapters.speech,
    evaluatorAdapter: adapters.evaluator,
    vocabFeedbackGenerator,
    orphanSweepIntervalMs: 60_000,
    assessmentReconcileIntervalMs: environment.ASSESSMENT_RECONCILE_INTERVAL_MS,
    audioOrphanSweepIntervalMs: environment.AUDIO_ORPHAN_RECONCILE_INTERVAL_MS,
    audioOrphanGraceMs: environment.AUDIO_ORPHAN_RECONCILE_GRACE_MS,
    audioOrphanBatchLimit: environment.AUDIO_ORPHAN_RECONCILE_BATCH_LIMIT,
  });

  await worker.start();
  logger.info('Background worker ready');

  const heartbeat = startWorkerHeartbeat({
    path: DEFAULT_WORKER_HEARTBEAT_FILE,
    probe: async () => {
      await getAuthSql()`SELECT 1 AS alive`;
    },
  });

  let shuttingDown = false;
  const shutdown = async (signal: string) => {
    heartbeat?.stop();
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info({ signal }, 'Shutting down background worker');
    try {
      await worker.stop();
    } catch (error) {
      logger.error(
        { err: error instanceof Error ? error.message : String(error) },
        'Background worker did not stop cleanly',
      );
    }
    try {
      // createConversationWorker.stop() already closes the boss; this keeps the
      // close guaranteed when that path failed.
      await boss.stop({ graceful: true, close: false });
    } catch {
      // Already stopped.
    }
    try {
      await closeAuthDatabase();
    } finally {
      process.exit(0);
    }
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

void main().catch((error) => {
  logger.error(
    { err: error instanceof Error ? error.message : String(error) },
    'Background worker failed to start',
  );
  process.exit(1);
});
