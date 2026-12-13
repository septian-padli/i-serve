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
 * The staging target is fixed by the deployment contract: the Compose database
 * service, its internal port and the database name. No environment value can
 * widen it.
 */
const STAGING_TARGET = {
  host: 'db',
  port: '5432',
  database: 'iserve_staging',
} as const;

export type ResetMode = 'development' | 'staging';

/**
 * Rejects an unsafe reset target before any destructive statement runs.
 * `development` stays loopback-only; `staging` requires `NODE_ENV=production`
 * and the exact staging Compose database. `nodeEnv` is injectable so tests can
 * assert the policy without mutating the process environment.
 */
export function assertResetTarget(
  databaseUrl: string,
  mode: ResetMode,
  nodeEnv: string | undefined = process.env.NODE_ENV,
): void {
  if (mode === 'staging') {
    if (nodeEnv !== 'production') {
      throw new Error('staging db-reset requires NODE_ENV=production');
    }
    const target = parseDatabaseTarget(databaseUrl, 'DATABASE_URL');
    if (
      target.host !== STAGING_TARGET.host ||
      target.port !== STAGING_TARGET.port ||
      target.database !== STAGING_TARGET.database
    ) {
      throw new Error(
        `staging db-reset refuses target ${target.host}:${target.port}/${target.database}`,
      );
    }
    return;
  }

  if (nodeEnv === 'production') {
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
}

/**
 * Drops the managed schemas and replays every committed migration.
 *
 * `development` keeps the loopback-only guard so the local command can never be
 * pointed at a shared database. `staging` requires `NODE_ENV=production` and
 * the exact `db:5432/iserve_staging` target of the staging Compose project.
 */
export async function resetDatabase(
  databaseUrl: string,
  mode: ResetMode = 'development',
): Promise<string[]> {
  assertResetTarget(databaseUrl, mode);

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
  const args = Bun.argv.slice(2);
  const mode: ResetMode | null =
    args.length === 0
      ? 'development'
      : args.length === 1 && args[0] === '--staging'
        ? 'staging'
        : null;
  if (!mode) {
    console.error('Usage: bun scripts/database/reset.ts [--staging]');
    process.exit(1);
  }

  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    console.error('DATABASE_URL is required');
    process.exit(1);
  }

  try {
    const schemas = await resetDatabase(databaseUrl, mode);
    console.log(`Dropped ${schemas.join(', ')} and applied migrations.`);
  } catch (error) {
    console.error(
      error instanceof Error ? error.message : 'Database reset failed',
    );
    process.exit(1);
  }
}
