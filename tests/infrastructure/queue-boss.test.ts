import { afterAll, describe, expect, test } from 'bun:test';
import { SQL } from 'bun';
import {
  ASSESS_ACTIVITY_QUEUE,
  ASSESS_CONVERSATION_QUEUE,
  ASSESS_VOCAB_QUEUE,
  CLEANUP_EVIDENCE_QUEUE,
  RECOMPUTE_STATISTICS_QUEUE,
  ensureConversationQueues,
  enqueueAssessConversationEnsuringQueue,
  getOptionalActivityAssessmentDispatcher,
  getOptionalAssessmentDispatcher,
  getOptionalVocabAssessmentDispatcher,
  startQueueBoss,
} from '../../src/infrastructure/queue/boss';
import { qaDatabaseUrl, randomSuffix } from '../integration/helpers';

const schema = `pgboss_queue_${randomSuffix()}`;
const TEST_TIMEOUT_MS = 60_000;
const EXPECTED_QUEUES = [
  ASSESS_ACTIVITY_QUEUE,
  ASSESS_CONVERSATION_QUEUE,
  ASSESS_VOCAB_QUEUE,
  CLEANUP_EVIDENCE_QUEUE,
  RECOMPUTE_STATISTICS_QUEUE,
].sort();

let sql: SQL | null = null;

afterAll(async () => {
  if (sql) {
    await sql.unsafe(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    await sql.close({ timeout: 1 });
  }
}, TEST_TIMEOUT_MS);

describe('queue registration', () => {
  test(
    'concurrent in-process registration is idempotent and race tolerant',
    async () => {
      const database = new SQL(qaDatabaseUrl(), { max: 4 });
      sql = database;
      const bosses = await Promise.all(
        Array.from({ length: 4 }, () =>
          startQueueBoss(database, { schema, registerQueues: false }),
        ),
      );
      try {
        await Promise.all(bosses.map(ensureConversationQueues));
        await Promise.all(bosses.map(ensureConversationQueues));
      } finally {
        await Promise.all(
          bosses.map((boss) => boss.stop({ graceful: false, close: false })),
        );
      }

      const rows = await sql.unsafe<{ name: string }[]>(
        `SELECT name FROM "${schema}".queue ORDER BY name`,
      );
      expect(rows.map((row) => row.name).sort()).toEqual(EXPECTED_QUEUES);
    },
    TEST_TIMEOUT_MS,
  );

  test(
    'a dispatch-only producer registers queues on first enqueue',
    async () => {
      const lazySchema = `${schema}_lazy`;
      const database = new SQL(qaDatabaseUrl(), { max: 3 });
      try {
        const boss = await startQueueBoss(database, {
          schema: lazySchema,
          registerQueues: false,
        });
        const [before] = await database.unsafe<{ count: number }[]>(
          `SELECT count(*)::int AS count FROM "${lazySchema}".queue`,
        );
        expect(before.count).toBe(0);

        const id = await enqueueAssessConversationEnsuringQueue(boss, {
          sessionId: `lazy-${randomSuffix()}`,
        });
        expect(id).toBeString();

        const [after] = await database.unsafe<{ count: number }[]>(
          `SELECT count(*)::int AS count FROM "${lazySchema}".queue`,
        );
        expect(after.count).toBe(EXPECTED_QUEUES.length);

        await boss.stop({ graceful: false, close: false });
      } finally {
        await database.unsafe(`DROP SCHEMA IF EXISTS "${lazySchema}" CASCADE`);
        await database.close({ timeout: 1 });
      }
    },
    TEST_TIMEOUT_MS,
  );
});

describe('optional dispatchers', () => {
  test('stay disabled unless ENABLE_QUEUE_DISPATCH is exactly "true"', () => {
    const previous = process.env.ENABLE_QUEUE_DISPATCH;
    try {
      delete process.env.ENABLE_QUEUE_DISPATCH;
      expect(getOptionalAssessmentDispatcher()).toBeUndefined();
      expect(getOptionalActivityAssessmentDispatcher()).toBeUndefined();
      expect(getOptionalVocabAssessmentDispatcher()).toBeUndefined();

      process.env.ENABLE_QUEUE_DISPATCH = 'false';
      expect(getOptionalAssessmentDispatcher()).toBeUndefined();

      process.env.ENABLE_QUEUE_DISPATCH = '1';
      expect(getOptionalAssessmentDispatcher()).toBeUndefined();

      process.env.ENABLE_QUEUE_DISPATCH = 'true';
      expect(typeof getOptionalAssessmentDispatcher()).toBe('function');
      expect(typeof getOptionalActivityAssessmentDispatcher()).toBe('function');
      expect(typeof getOptionalVocabAssessmentDispatcher()).toBe('function');
    } finally {
      if (previous === undefined) {
        delete process.env.ENABLE_QUEUE_DISPATCH;
      } else {
        process.env.ENABLE_QUEUE_DISPATCH = previous;
      }
    }
  });
});
