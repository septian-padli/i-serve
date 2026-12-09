import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { SQL } from 'bun';
import { PgBoss, fromBunSql } from 'pg-boss';
import { qaDatabaseUrl, randomSuffix } from './helpers';

const schema = `pgboss_qa_${randomSuffix()}`;
const suite = `qa-${randomSuffix()}`;
const TEST_TIMEOUT_MS = 30_000;

let sql: SQL;
let boss: PgBoss;
let stopped = false;

beforeAll(async () => {
  sql = new SQL(qaDatabaseUrl(), { max: 2 });
  boss = new PgBoss({
    db: fromBunSql(sql),
    schema,
    supervise: false,
    schedule: false,
    registerInstance: false,
    migrate: true,
    createSchema: true,
  });
  await boss.start();
}, TEST_TIMEOUT_MS);

afterAll(async () => {
  if (!stopped) {
    await boss.stop({ graceful: false, timeout: 5, close: false });
  }
  await sql.unsafe(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
  await sql.close({ timeout: 1 });
}, TEST_TIMEOUT_MS);

describe('pg-boss on the Bun SQL adapter', () => {
  test(
    'installs its own isolated schema instead of the shared app schema',
    async () => {
      const rows = await sql`
        SELECT table_name FROM information_schema.tables
         WHERE table_schema = ${schema}
      `;
      expect(rows.length).toBeGreaterThan(0);

      const appTables = await sql`
        SELECT 1 FROM information_schema.tables
         WHERE table_schema = 'app' AND table_name LIKE 'job%'
      `;
      expect(appTables).toHaveLength(0);
    },
    TEST_TIMEOUT_MS,
  );

  test(
    'enqueues and consumes a job with its payload',
    async () => {
      const queue = `${suite}-echo`;
      await boss.createQueue(queue);

      const received: unknown[] = [];
      const { promise: consumed, resolve } = Promise.withResolvers<void>();
      await boss.work(queue, { pollingIntervalSeconds: 0.5 }, async (jobs) => {
        for (const job of jobs) {
          received.push(job.data);
        }
        resolve();
      });

      const id = await boss.send(queue, { answer: 42 });
      expect(id).toBeString();
      await consumed;

      expect(received).toEqual([{ answer: 42 }]);
    },
    TEST_TIMEOUT_MS,
  );

  test(
    'rejects a duplicate singleton enqueue while the first job is pending',
    async () => {
      const queue = `${suite}-idempotent`;
      await boss.createQueue(queue, { policy: 'short' });

      const first = await boss.send(
        queue,
        { attempt: 1 },
        { singletonKey: 'same-operation' },
      );
      const second = await boss.send(
        queue,
        { attempt: 2 },
        { singletonKey: 'same-operation' },
      );

      expect(first).toBeString();
      expect(second).toBeNull();

      const [stats] = await boss.getQueueStats(queue);
      expect(stats.queuedCount).toBe(1);
    },
    TEST_TIMEOUT_MS,
  );

  test(
    'stops gracefully after an in-flight handler completes',
    async () => {
      const queue = `${suite}-drain`;
      await boss.createQueue(queue);

      let processed = false;
      const { promise: started, resolve } = Promise.withResolvers<void>();

      await boss.work(queue, { pollingIntervalSeconds: 0.5 }, async () => {
        resolve();
        // Real delay is the behavior under test: stop() must wait for an
        // in-flight handler instead of abandoning the claim.
        await Bun.sleep(250);
        processed = true;
      });

      await boss.send(queue, { drain: true });
      await started;

      await boss.stop({ graceful: true, timeout: 10, close: false });
      stopped = true;

      expect(processed).toBe(true);
      const [stats] = await boss.getQueueStats(queue);
      expect(stats.queuedCount).toBe(0);
      expect(stats.activeCount).toBe(0);
    },
    TEST_TIMEOUT_MS,
  );
});
