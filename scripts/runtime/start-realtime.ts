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
import {
  enqueueAssessConversationEnsuringQueue,
  startQueueBoss,
} from '../../src/infrastructure/queue/boss';
import { PostgresTicketStore } from '../../src/features/conversation/ticket-service';
import { createConversationGateway } from '../../src/realtime/server';

const logger = getLogger().child({ component: 'runtime-realtime' });

async function main() {
  const env = getServerEnvironment();
  const host = process.env.REALTIME_HOST?.trim() || '0.0.0.0';
  const parsedPort = Number(process.env.REALTIME_PORT ?? '3001');
  const port =
    Number.isInteger(parsedPort) && parsedPort > 0 && parsedPort <= 65535
      ? parsedPort
      : 3001;

  const allowedOrigins = [new URL(env.BETTER_AUTH_URL).origin];
  const extraOrigins = process.env.REALTIME_ALLOWED_ORIGINS?.trim();
  if (extraOrigins) {
    for (const raw of extraOrigins.split(',')) {
      const trimmed = raw.trim();
      if (trimmed) {
        allowedOrigins.push(new URL(trimmed).origin);
      }
    }
  }

  const db = getAuthDatabase(BACKGROUND_POOL_MAX).db;
  const ticketStore = new PostgresTicketStore(db);
  const evidenceStore = getSharedEvidenceStore();
  const liveAdapter = getAiAdapters().live;

  // Realtime only produces jobs. Initialise the database-owned queue schema
  // here, but leave queue registration to the worker/app init path; the enqueue
  // helper registers the queues on first use when realtime runs alone.
  const dispatchEnabled = process.env.ENABLE_QUEUE_DISPATCH !== 'false';
  const boss = dispatchEnabled
    ? await startQueueBoss(getAuthSql(), {
        registerQueues: false,
        startupTimeoutMs: env.QUEUE_BOSS_STARTUP_TIMEOUT_MS,
      })
    : null;

  const gateway = await createConversationGateway({
    db,
    ticketStore,
    evidenceStore,
    liveAdapter,
    host,
    port,
    allowedOrigins,
    enableTranscriptDelta: process.env.ENABLE_TRANSCRIPT_DELTA === 'true',
    onAssessmentDispatch: boss
      ? async (sessionId) => {
          await enqueueAssessConversationEnsuringQueue(boss, { sessionId });
        }
      : undefined,
  });

  logger.info(
    {
      host,
      port: gateway.port,
      dispatchEnabled,
      allowedOrigins,
    },
    'Realtime gateway ready',
  );

  let shuttingDown = false;
  const shutdown = async (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info({ signal }, 'Shutting down realtime gateway');
    try {
      await gateway.close();
      if (boss) {
        await boss.stop({ graceful: true, close: false });
      }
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
    'Realtime gateway failed to start',
  );
  process.exit(1);
});
