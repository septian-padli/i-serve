import { createDatabaseClient } from '../../src/infrastructure/database/client';
import { assertFullLocalSeedEnvironment } from './seed-full-guard';
import { parseDatabaseTarget } from './guard';

export const INTENTIONALLY_EMPTY_TABLES = [
  'sessions',
  'verifications',
  'lecturer_invitations',
  'temporary_evidence_refs',
  'audio_orphan_objects',
  'realtime_connection_tickets',
] as const;

/** Returns live counts for every application table discovered from PostgreSQL. */
export async function getApplicationTableCounts(
  client: ReturnType<typeof createDatabaseClient>,
): Promise<Array<{ table: string; rows: number }>> {
  const tables = await client.sql.unsafe<Array<{ table_name: string }>>(
    "SELECT table_name FROM information_schema.tables WHERE table_schema = 'app' AND table_type = 'BASE TABLE' ORDER BY table_name",
  );
  const counts = [];
  for (const { table_name: tableName } of tables) {
    const escapedName = tableName.replaceAll('"', '""');
    const [row] = await client.sql.unsafe<Array<{ count: string }>>(
      `SELECT count(*)::text AS count FROM "app"."${escapedName}"`,
    );
    counts.push({ table: tableName, rows: Number(row?.count ?? 0) });
  }
  return counts;
}

export async function formatSeedSummary(
  client: ReturnType<typeof createDatabaseClient>,
): Promise<string> {
  const target = parseDatabaseTarget(process.env.DATABASE_URL!, 'DATABASE_URL');
  const storageUrl = new URL(process.env.S3_ENDPOINT!);
  const tables = await getApplicationTableCounts(client);
  const rowCount = (table: string) =>
    tables.find((entry) => entry.table === table)?.rows ?? 0;
  return [
    'Full local development dataset summary',
    `Environment: local development`,
    `Database target: ${target.host}:${target.port}/${target.database}`,
    `Storage target: ${storageUrl.hostname}:${storageUrl.port || '80'}/${process.env.S3_BUCKET}`,
    'Fixture ownership: local-full-seed:v1 (synthetic)',
    `Accounts: ${rowCount('users')} auth users; ${rowCount('user_profiles')} profiles`,
    `Learning content: ${rowCount('learning_units')} units; ${rowCount('scenarios')} scenarios`,
    `Published activities: ${rowCount('activity_configurations')} configurations (fixture subset verified separately)`,
    `Questions: ${rowCount('activity_questions')}; vocabulary references: ${rowCount('vocab_references')}`,
    `Learning assets: ${rowCount('learning_assets')}; banners: ${rowCount('banners')}`,
    `Legal documents: ${rowCount('legal_documents')} locales`,
    `Practice sessions: ${rowCount('practice_sessions')}; assessment results: ${rowCount('assessment_results')}`,
    `Statistics rows: ${['student_statistics', 'student_unit_statistics', 'student_activity_statistics', 'unit_statistics', 'scenario_statistics', 'activity_statistics'].map((name) => `${name}=${rowCount(name)}`).join(', ')}`,
    `Operational fixtures: ${rowCount('ai_usage_records')} AI usage rows`,
    `Intentionally empty baseline tables: ${INTENTIONALLY_EMPTY_TABLES.join(', ')}`,
    `Application table coverage: ${tables.length} tables discovered dynamically`,
  ].join('\n');
}

if (import.meta.main) {
  assertFullLocalSeedEnvironment();
  const client = createDatabaseClient(process.env.DATABASE_URL!);
  try {
    console.log(await formatSeedSummary(client));
  } finally {
    await client.close();
  }
}
