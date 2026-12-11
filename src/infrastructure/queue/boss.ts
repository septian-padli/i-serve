import type { SQL } from 'bun';
import { PgBoss, fromBunSql } from 'pg-boss';
import { getAuthSql } from '../auth/database';

export const ASSESS_CONVERSATION_QUEUE = 'assess-conversation';
export const ASSESS_ACTIVITY_QUEUE = 'assess-activity';
export const ASSESS_VOCAB_QUEUE = 'assess-vocab';
export const CLEANUP_EVIDENCE_QUEUE = 'cleanup-evidence';
export const RECOMPUTE_STATISTICS_QUEUE = 'recompute-statistics';

export interface CreateQueueBossOptions {
  schema?: string;
  supervise?: boolean;
  schedule?: boolean;
  migrate?: boolean;
  createSchema?: boolean;
}

export function createQueueBoss(
  sql: SQL,
  options: CreateQueueBossOptions = {},
): PgBoss {
  return new PgBoss({
    db: fromBunSql(sql),
    schema: options.schema ?? 'pgboss',
    supervise: options.supervise ?? false,
    schedule: options.schedule ?? false,
    registerInstance: false,
    migrate: options.migrate ?? true,
    createSchema: options.createSchema ?? true,
  });
}

export async function ensureConversationQueues(boss: PgBoss): Promise<void> {
  await boss.createQueue(ASSESS_CONVERSATION_QUEUE, { policy: 'short' });
  await boss.createQueue(ASSESS_ACTIVITY_QUEUE, { policy: 'short' });
  await boss.createQueue(ASSESS_VOCAB_QUEUE, { policy: 'short' });
  await boss.createQueue(CLEANUP_EVIDENCE_QUEUE, { policy: 'short' });
  await boss.createQueue(RECOMPUTE_STATISTICS_QUEUE, { policy: 'short' });
}

export async function enqueueAssessConversation(
  boss: PgBoss,
  payload: { sessionId: string },
): Promise<string | null> {
  return boss.send(ASSESS_CONVERSATION_QUEUE, payload, {
    singletonKey: payload.sessionId,
  });
}

export async function enqueueAssessActivity(
  boss: PgBoss,
  payload: { sessionId: string },
): Promise<string | null> {
  return boss.send(ASSESS_ACTIVITY_QUEUE, payload, {
    singletonKey: payload.sessionId,
  });
}

export async function enqueueAssessVocab(
  boss: PgBoss,
  payload: { sessionId: string },
): Promise<string | null> {
  return boss.send(ASSESS_VOCAB_QUEUE, payload, {
    singletonKey: payload.sessionId,
  });
}

export async function enqueueCleanupEvidence(
  boss: PgBoss,
  payload: { sessionId: string },
): Promise<string | null> {
  return boss.send(CLEANUP_EVIDENCE_QUEUE, payload, {
    singletonKey: `cleanup:${payload.sessionId}`,
  });
}

export async function enqueueRecomputeStatistics(
  boss: PgBoss,
  payload: { sessionId: string },
): Promise<string | null> {
  return boss.send(RECOMPUTE_STATISTICS_QUEUE, payload, {
    singletonKey: `stats:${payload.sessionId}`,
  });
}

let lazyDispatchBossPromise: Promise<PgBoss> | null = null;

async function getStartedDispatchBoss(): Promise<PgBoss> {
  if (!lazyDispatchBossPromise) {
    lazyDispatchBossPromise = (async () => {
      const boss = createQueueBoss(getAuthSql());
      await boss.start();
      await ensureConversationQueues(boss);
      return boss;
    })();
  }
  return lazyDispatchBossPromise;
}

/**
 * Returns a fire-safe enqueue callback for REST `/finish` routes when
 * `ENABLE_QUEUE_DISPATCH === 'true'`, returning `undefined` otherwise so isolated
 * unit/API tests never boot `pgboss` migrations implicitly.
 */
export function getOptionalAssessmentDispatcher():
  ((sessionId: string) => Promise<void>) | undefined {
  if (process.env.ENABLE_QUEUE_DISPATCH !== 'true') {
    return undefined;
  }
  return async (sessionId: string) => {
    const boss = await getStartedDispatchBoss();
    await enqueueAssessConversation(boss, { sessionId });
  };
}

export function getOptionalActivityAssessmentDispatcher():
  ((sessionId: string) => Promise<void>) | undefined {
  if (process.env.ENABLE_QUEUE_DISPATCH !== 'true') {
    return undefined;
  }
  return async (sessionId: string) => {
    const boss = await getStartedDispatchBoss();
    await enqueueAssessActivity(boss, { sessionId });
  };
}

export function getOptionalVocabAssessmentDispatcher():
  ((sessionId: string) => Promise<void>) | undefined {
  if (process.env.ENABLE_QUEUE_DISPATCH !== 'true') {
    return undefined;
  }
  return async (sessionId: string) => {
    const boss = await getStartedDispatchBoss();
    await enqueueAssessVocab(boss, { sessionId });
  };
}

export async function closeDispatchBoss(): Promise<void> {
  if (!lazyDispatchBossPromise) return;
  const boss = await lazyDispatchBossPromise;
  lazyDispatchBossPromise = null;
  await boss.stop({ graceful: true, close: false });
}
