import { SQL } from 'bun';
import {
  isLoopbackTarget,
  isTestDatabaseName,
  parseDatabaseTarget,
} from './guard';
import { runMigrations } from './migrate';

/** Schemas owned by the application, Drizzle migrations and the job queue. */
const RESET_SCHEMAS = ['app', 'drizzle', 'pgboss'] as const;

/**
 * Drops the managed schemas of a local development database and replays every
 * committed migration. Refuses test-named, non-loopback and production
 * targets so it can never be pointed at a shared database by accident.
 */
export async function resetDevelopmentDatabase(
  databaseUrl: string,
): Promise<string[]> {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('db-reset refuses to run with NODE_ENV=production');
  }

  const target = parseDatabaseTarget(databaseUrl, 'DATABASE_URL');
  if (!isLoopbackTarget(target)) {
    throw new Error(
      `db-reset targets a loopback development database only; got host "${target.host}"`,
    );
  }
  if (isTestDatabaseName(target.database)) {
    throw new Error(
      `db-reset refuses test-named database "${target.database}"; use the test harness`,
    );
  }

  const sql = new SQL(databaseUrl, { max: 1 });
  try {
    for (const schema of RESET_SCHEMAS) {
      await sql.unsafe(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    }
  } finally {
    await sql.close();
  }

  await runMigrations(databaseUrl);
  return [...RESET_SCHEMAS];
}

if (import.meta.main) {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    console.error('DATABASE_URL is required');
    process.exit(1);
  }

  try {
    const schemas = await resetDevelopmentDatabase(databaseUrl);
    console.log(`Dropped ${schemas.join(', ')} and applied migrations.`);
  } catch (error) {
    console.error(
      error instanceof Error ? error.message : 'Database reset failed',
    );
    process.exit(1);
  }
}
