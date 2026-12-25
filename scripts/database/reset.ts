import { SQL } from 'bun';
import {
  assertStagingTarget,
  isLoopbackTarget,
  isTestDatabaseName,
  parseDatabaseTarget,
} from './guard';
import { runMigrations } from './migrate';

/** Schemas owned by the application, Drizzle migrations and the job queue. */
const RESET_SCHEMAS = ['app', 'drizzle', 'pgboss'] as const;

export type ResetMode = 'development' | 'staging' | 'local-rehearsal';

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
    try {
      assertStagingTarget(databaseUrl, nodeEnv);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      throw new Error(`staging db-reset refused: ${reason}`);
    }
    return;
  }

  if (mode === 'local-rehearsal') {
    if (nodeEnv === 'production') {
      throw new Error(
        'local-rehearsal db-reset refuses to run with NODE_ENV=production',
      );
    }
    const target = parseDatabaseTarget(databaseUrl, 'DATABASE_URL');
    if (!isLoopbackTarget(target) || !isTestDatabaseName(target.database)) {
      throw new Error(
        'local-rehearsal db-reset requires a loopback test-named database',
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
  nodeEnv: string | undefined = process.env.NODE_ENV,
): Promise<string[]> {
  assertResetTarget(databaseUrl, mode, nodeEnv);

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
