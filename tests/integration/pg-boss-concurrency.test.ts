import { afterAll, describe, expect, test } from 'bun:test';
import type { Subprocess } from 'bun';
import { SQL } from 'bun';
import { qaDatabaseUrl, randomSuffix } from './helpers';
import {
  ASSESS_ACTIVITY_QUEUE,
  ASSESS_CONVERSATION_QUEUE,
  ASSESS_VOCAB_QUEUE,
  CLEANUP_EVIDENCE_QUEUE,
  RECOMPUTE_STATISTICS_QUEUE,
  startQueueBoss,
} from '../../src/infrastructure/queue/boss';

const schema = `pgboss_conc_${randomSuffix()}`;
const CHILD_SCRIPT = 'tests/integration/pg-boss-init-child.ts';
const PROCESS_COUNT = 4;
const ROUNDS = 3;
const TEST_TIMEOUT_MS = 90_000;
const EXPECTED_QUEUES = [
  ASSESS_ACTIVITY_QUEUE,
  ASSESS_CONVERSATION_QUEUE,
  ASSESS_VOCAB_QUEUE,
  CLEANUP_EVIDENCE_QUEUE,
  RECOMPUTE_STATISTICS_QUEUE,
].sort();

let sql: SQL | null = null;

function spawnInit(): Subprocess {
  return Bun.spawn(['bun', CHILD_SCRIPT], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      TEST_DATABASE_URL: qaDatabaseUrl(),
      PGBOSS_TEST_SCHEMA: schema,
    },
    stdout: 'pipe',
    stderr: 'pipe',
  });
}

/** Runs PROCESS_COUNT independent processes through the production init path. */
async function runConcurrentInit(): Promise<void> {
  const children = Array.from({ length: PROCESS_COUNT }, spawnInit);
  const results = await Promise.all(
    children.map(async (child) => {
      const stdout =
        child.stdout instanceof ReadableStream
          ? await new Response(child.stdout).text()
          : '';
      const stderr =
        child.stderr instanceof ReadableStream
          ? await new Response(child.stderr).text()
          : '';
      const code = await child.exited;
      return { code, stdout: stdout.trim(), stderr: stderr.trim() };
    }),
  );
  for (const result of results) {
    if (result.code !== 0) {
      throw new Error(
        `init child exited ${result.code}: ${result.stderr || result.stdout}`,
      );
    }
  }
}

afterAll(async () => {
  if (sql) {
    await sql.unsafe(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    await sql.close({ timeout: 1 });
  }
}, TEST_TIMEOUT_MS);

describe('pg-boss coordinated initialization', () => {
  test(
    'four concurrent processes initialise a fresh schema three rounds',
    async () => {
      sql = new SQL(qaDatabaseUrl(), { max: 2 });
      for (let round = 0; round < ROUNDS; round += 1) {
        await runConcurrentInit();
      }

      const queueRows = await sql.unsafe<{ name: string }[]>(
        `SELECT name FROM "${schema}".queue ORDER BY name`,
      );
      expect(queueRows.map((row) => row.name).sort()).toEqual(EXPECTED_QUEUES);
    },
    TEST_TIMEOUT_MS,
  );

  test(
    're-initialising an existing schema preserves a pending job',
    async () => {
      if (!sql) throw new Error('schema setup did not run');

      const boss = await startQueueBoss(sql, { schema });
      const id = await boss.send(ASSESS_CONVERSATION_QUEUE, {
        sessionId: `pending-${randomSuffix()}`,
      });
      await boss.stop({ graceful: false, close: false });
      expect(id).toBeString();

      await runConcurrentInit();

      const [row] = await sql.unsafe<{ count: number }[]>(
        `SELECT count(*)::int AS count FROM "${schema}".job WHERE name = '${ASSESS_CONVERSATION_QUEUE}'`,
      );
      expect(row.count).toBe(1);
    },
    TEST_TIMEOUT_MS,
  );
});
