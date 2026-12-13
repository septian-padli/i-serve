import { SQL } from 'bun';
import { startQueueBoss } from '../../src/infrastructure/queue/boss';

// Child process for the concurrent-start proof. It runs the production init
// path exactly once and exits non-zero on any failure.
const databaseUrl = process.env.TEST_DATABASE_URL;
const schema = process.env.PGBOSS_TEST_SCHEMA;

if (!databaseUrl || !schema) {
  console.error('TEST_DATABASE_URL and PGBOSS_TEST_SCHEMA are required');
  process.exit(2);
}

const sql = new SQL(databaseUrl, { max: 3 });
let failed = false;
try {
  const boss = await startQueueBoss(sql, { schema });
  const [row] = await sql.unsafe(
    `SELECT count(*)::int AS count FROM "${schema}".queue`,
  );
  console.log(`queues=${row.count}`);
  await boss.stop({ graceful: false, close: false });
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  failed = true;
} finally {
  await sql.close({ timeout: 1 });
}

process.exit(failed ? 1 : 0);
