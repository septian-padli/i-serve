import { MockGeminiEvaluatorAdapter } from '../../src/infrastructure/ai/evaluator/mock-gemini-evaluator-adapter';
import { MockAzureSpeechAdapter } from '../../src/infrastructure/ai/speech/mock-azure-speech-adapter';
import {
  closeAuthDatabase,
  getAuthDb,
  getAuthSql,
} from '../../src/infrastructure/auth/database';
import { getServerEnvironment } from '../../src/infrastructure/config/env';
import { getSharedEvidenceStore } from '../../src/infrastructure/evidence/local-file-evidence-store';
import { getLogger } from '../../src/infrastructure/observability/logger';
import { startQueueBoss } from '../../src/infrastructure/queue/boss';
import { createConversationWorker } from '../../src/worker';

const logger = getLogger().child({ component: 'runtime-worker' });

async function main() {
  const environment = getServerEnvironment();
  const db = getAuthDb();
  // The worker owns queue registration; startQueueBoss registers them behind
  // the database advisory lock, and createConversationWorker re-verifies.
  const boss = await startQueueBoss(getAuthSql());

  const worker = createConversationWorker({
    db,
    boss,
    evidenceStore: getSharedEvidenceStore(),
    speechAdapter: new MockAzureSpeechAdapter(),
    evaluatorAdapter: new MockGeminiEvaluatorAdapter(),
    orphanSweepIntervalMs: 60_000,
    audioOrphanSweepIntervalMs: environment.AUDIO_ORPHAN_RECONCILE_INTERVAL_MS,
    audioOrphanGraceMs: environment.AUDIO_ORPHAN_RECONCILE_GRACE_MS,
    audioOrphanBatchLimit: environment.AUDIO_ORPHAN_RECONCILE_BATCH_LIMIT,
  });

  await worker.start();
  logger.info('Background worker ready');

  let shuttingDown = false;
  const shutdown = async (signal: string) => {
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
