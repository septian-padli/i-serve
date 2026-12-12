import { SQL } from 'bun';
import { parseDatabaseTarget } from './guard';
import { runMigrations } from './migrate';

const RESET_SCHEMAS = ['app', 'drizzle', 'pgboss'] as const;
const CONFIRMATION = 'RESET_STAGING_DATABASE:iserve_staging';

/** Drops only the explicitly selected staging database, then replays migrations. */
export async function resetStagingDatabase(databaseUrl: string): Promise<void> {
  if (process.env.NODE_ENV !== 'production') {
    throw new Error('Staging reset requires NODE_ENV=production');
  }
  if (process.env.ISERVE_STAGING_RESET_CONFIRMATION !== CONFIRMATION) {
    throw new Error('Staging reset confirmation is missing');
  }

  const target = parseDatabaseTarget(databaseUrl, 'DATABASE_URL');
  if (
    target.host !== 'db' ||
    target.port !== '5432' ||
    target.database !== 'iserve_staging'
  ) {
    throw new Error(
      `Staging reset refuses target ${target.host}:${target.port}/${target.database}`,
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
  console.log(`Dropped ${RESET_SCHEMAS.join(', ')} and applied migrations.`);
}

if (import.meta.main) {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    console.error('DATABASE_URL is required');
    process.exit(1);
  }

  try {
    await resetStagingDatabase(databaseUrl);
  } catch (error) {
    console.error(
      error instanceof Error ? error.message : 'Staging database reset failed',
    );
    process.exit(1);
  }
}
