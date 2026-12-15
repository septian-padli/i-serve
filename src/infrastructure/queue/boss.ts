import type { SQL } from 'bun';
import { PgBoss, fromBunSql } from 'pg-boss';
import type { Queue } from 'pg-boss';
import { getAuthSql } from '../auth/database';
import { getServerEnvironment } from '../config/env';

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

export interface StartQueueBossOptions extends CreateQueueBossOptions {
  /**
   * Register the conversation queues after `start()`. Defaults to true; the
   * realtime producer can disable it because it registers on first `send`.
   */
  registerQueues?: boolean;
  /**
   * Bounded bootstrap budget. A hung migration or lock wait must fail the
   * process instead of leaving a runtime that reports ready without a queue.
   */
  startupTimeoutMs?: number;
}

export const DEFAULT_QUEUE_BOSS_STARTUP_TIMEOUT_MS = 15_000;

/** Raised when pg-boss bootstrap exceeds its budget; always fail-closed. */
export class QueueBossStartupTimeoutError extends Error {
  constructor(timeoutMs: number) {
    super(`Queue bootstrap timed out after ${timeoutMs}ms`);
    this.name = 'QueueBossStartupTimeoutError';
  }
}

/**
 * Races bootstrap against a hard deadline. The losing bootstrap promise keeps
 * its handlers attached, so a late rejection never becomes unhandled.
 */
export function withQueueBossStartupTimeout<T>(
  work: Promise<T>,
  timeoutMs: number,
): Promise<T> {
  const { promise, resolve, reject } = Promise.withResolvers<T>();
  const timer = setTimeout(() => {
    reject(new QueueBossStartupTimeoutError(timeoutMs));
  }, timeoutMs);
  work.then(
    (value) => {
      clearTimeout(timer);
      resolve(value);
    },
    (error: unknown) => {
      clearTimeout(timer);
      reject(error);
    },
  );
  return promise;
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

const initChains = new WeakMap<SQL, Map<string, Promise<void>>>();

/**
 * Runs `run` after any earlier init for the same pool and schema settles. The
 * database advisory lock alone would let several in-process callers each hold a
 * reserved connection while waiting for a pool slot to start their boss.
 */
function runSerializedInit<T>(
  sql: SQL,
  key: string,
  run: () => Promise<T>,
): Promise<T> {
  let chains = initChains.get(sql);
  if (!chains) {
    chains = new Map<string, Promise<void>>();
    initChains.set(sql, chains);
  }
  const previous = chains.get(key) ?? Promise.resolve();
  const result = previous.then(run);
  const tail = result.then(
    () => undefined,
    () => undefined,
  );
  chains.set(key, tail);
  void tail.finally(() => {
    if (chains.get(key) === tail) chains.delete(key);
  });
  return result;
}

/**
 * One explicit startup path for every pg-boss client. `boss.start()` serialises
 * schema create/migrate with a pg advisory transaction lock (pg-boss 12.x), but
 * its tolerant create-race handling can leave that transaction aborted on the
 * losing connection, so the next statement on it fails with 25P02. Serialising
 * start() itself across processes is therefore required: the first process
 * installs, the others observe the installed schema and skip create/migrate.
 * Queue registration is idempotent and race-tolerant; see
 * `ensureConversationQueues`.
 *
 * The cross-process lock is session-scoped on one reserved pool connection, so
 * the caller's pool must allow at least two connections during startup (the app
 * default is ten). In-process callers queue on `runSerializedInit` first. Both
 * are released in every path.
 */
/**
 * Reserves one pool connection, takes the cross-process advisory lock, and
 * installs the pg-boss schema/queues. The caller owns the timeout; this helper
 * always unlocks and releases the reserved connection on every settled path.
 */
async function bootstrapQueueBoss(
  sql: SQL,
  schemaName: string,
  bossOptions: CreateQueueBossOptions,
  registerQueues: boolean,
): Promise<PgBoss> {
  const lockConnection = await sql.reserve();
  try {
    await lockConnection`SELECT pg_advisory_lock(hashtextextended(${`iserve:pgboss:bootstrap:${schemaName}`}, 0))`;
    const boss = createQueueBoss(sql, bossOptions);
    try {
      await boss.start();
      if (registerQueues) {
        await ensureConversationQueues(boss);
      }
      return boss;
    } catch (error) {
      await boss.stop({ graceful: false, close: false }).catch(() => undefined);
      throw error;
    }
  } finally {
    await lockConnection`SELECT pg_advisory_unlock(hashtextextended(${`iserve:pgboss:bootstrap:${schemaName}`}, 0))`.catch(
      () => undefined,
    );
    await lockConnection.release();
  }
}

export function startQueueBoss(
  sql: SQL,
  options: StartQueueBossOptions = {},
): Promise<PgBoss> {
  const {
    registerQueues = true,
    startupTimeoutMs = DEFAULT_QUEUE_BOSS_STARTUP_TIMEOUT_MS,
    ...bossOptions
  } = options;
  if (!Number.isInteger(startupTimeoutMs) || startupTimeoutMs <= 0) {
    throw new Error(
      `Queue bootstrap timeout must be a positive integer, received ${startupTimeoutMs}`,
    );
  }
  const schemaName = bossOptions.schema ?? 'pgboss';
  return runSerializedInit(sql, schemaName, () =>
    withQueueBossStartupTimeout(
      bootstrapQueueBoss(sql, schemaName, bossOptions, registerQueues),
      startupTimeoutMs,
    ),
  );
}

const DUPLICATE_QUEUE_SQLSTATES: Record<string, true> = {
  '23505': true, // duplicate key value violates unique constraint
  '42P07': true, // relation already exists
};

function readErrorCode(error: unknown): string | undefined {
  if (typeof error !== 'object' || error === null) return undefined;
  if (
    'code' in error &&
    typeof error.code === 'string' &&
    error.code.length > 0
  ) {
    return error.code;
  }
  if (
    'errno' in error &&
    typeof error.errno === 'string' &&
    error.errno.length > 0
  ) {
    return error.errno;
  }
  return undefined;
}

/**
 * True when an error means the queue row/table already exists. pg-boss 12.x
 * already serialises `createQueue` with an advisory lock and inserts with
 * `ON CONFLICT DO NOTHING`, so this only guards adapters and future versions
 * that surface the raw concurrent DDL race instead.
 */
function isDuplicateQueueError(error: unknown): boolean {
  const state = readErrorCode(error);
  if (state && DUPLICATE_QUEUE_SQLSTATES[state]) return true;
  const message = error instanceof Error ? error.message : '';
  return /duplicate key value violates unique constraint|relation .* already exists/i.test(
    message,
  );
}

async function ensureQueue(
  boss: PgBoss,
  name: string,
  options: Omit<Queue, 'name'>,
): Promise<void> {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      await boss.createQueue(name, options);
      return;
    } catch (error) {
      if (!isDuplicateQueueError(error)) throw error;
      const existing = await boss.getQueue(name);
      if (existing) return;
      // A duplicate error without the row means the failed statement was not
      // this queue's; surface it instead of pretending success.
      if (attempt === 1) throw error;
    }
  }
}

/**
 * Registers the conversation queues idempotently. Safe to call from several
 * processes at once: a duplicate create is treated as success only after the
 * queue is read back, and permanent errors propagate.
 */
export async function ensureConversationQueues(boss: PgBoss): Promise<void> {
  const options: Omit<Queue, 'name'> = { policy: 'short' };
  for (const name of [
    ASSESS_CONVERSATION_QUEUE,
    ASSESS_ACTIVITY_QUEUE,
    ASSESS_VOCAB_QUEUE,
    CLEANUP_EVIDENCE_QUEUE,
    RECOMPUTE_STATISTICS_QUEUE,
  ]) {
    await ensureQueue(boss, name, options);
  }
}

export async function enqueueAssessConversation(
  boss: PgBoss,
  payload: { sessionId: string },
): Promise<string | null> {
  return boss.send(ASSESS_CONVERSATION_QUEUE, payload, {
    singletonKey: payload.sessionId,
  });
}

const QUEUE_NOT_FOUND_CODE = 'PGBOSS_QUEUE_NOT_FOUND';

/**
 * Enqueues a job, registering the conversation queues once if this producer is
 * the first process to touch them. pg-boss rejects `send` with
 * `PGBOSS_QUEUE_NOT_FOUND` when the queue row is missing, which happens in a
 * dispatch-only deployment where realtime runs without the worker. Registration
 * is idempotent and race-tolerant; every other error propagates unchanged.
 */
export function enqueueAssessConversationEnsuringQueue(
  boss: PgBoss,
  payload: { sessionId: string },
): Promise<string | null> {
  return enqueueAssessConversation(boss, payload).catch(
    async (error: unknown) => {
      if (readErrorCode(error) !== QUEUE_NOT_FOUND_CODE) throw error;
      await ensureConversationQueues(boss);
      return enqueueAssessConversation(boss, payload);
    },
  );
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
    lazyDispatchBossPromise = startQueueBoss(getAuthSql(), {
      startupTimeoutMs: getServerEnvironment().QUEUE_BOSS_STARTUP_TIMEOUT_MS,
    }).catch((error) => {
      // One failed start must not poison the process: the next dispatch retries.
      lazyDispatchBossPromise = null;
      throw error;
    });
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
  const pending = lazyDispatchBossPromise;
  if (!pending) return;
  lazyDispatchBossPromise = null;
  const boss = await pending.catch(() => null);
  if (!boss) return;
  await boss.stop({ graceful: true, close: false });
}
