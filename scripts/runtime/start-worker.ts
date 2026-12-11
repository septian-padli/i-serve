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
import { createQueueBoss } from '../../src/infrastructure/queue/boss';
import { createConversationWorker } from '../../src/worker';

const logger = getLogger().child({ component: 'runtime-worker' });

async function main() {
  getServerEnvironment();

  const db = getAuthDb();
  const boss = createQueueBoss(getAuthSql());
  await boss.start();

  const worker = createConversationWorker({
    db,
    boss,
    evidenceStore: getSharedEvidenceStore(),
    speechAdapter: new MockAzureSpeechAdapter(),
    evaluatorAdapter: new MockGeminiEvaluatorAdapter(),
    orphanSweepIntervalMs: 60_000,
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
