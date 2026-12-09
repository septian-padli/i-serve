import { SQL } from 'bun';
import { resolve } from 'node:path';
import { drizzle } from 'drizzle-orm/bun-sql';
import { migrate } from 'drizzle-orm/bun-sql/migrator';

const DEFAULT_MIGRATIONS_FOLDER = resolve(import.meta.dir, '../../drizzle');

/**
 * Applies every committed Drizzle migration under one advisory lock. Safe to
 * re-run: already-applied migrations are skipped and a second run is a no-op.
 */
export async function runMigrations(
  databaseUrl: string,
  migrationsFolder = DEFAULT_MIGRATIONS_FOLDER,
): Promise<void> {
  const sql = new SQL(databaseUrl, { max: 1 });
  try {
    await sql`SELECT pg_advisory_lock(hashtext('iserve_foundation_migrations'))`;
    await migrate(drizzle(sql), { migrationsFolder });
  } finally {
    try {
      await sql`SELECT pg_advisory_unlock(hashtext('iserve_foundation_migrations'))`;
    } finally {
      await sql.close();
    }
  }
}

if (import.meta.main) {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    console.error('DATABASE_URL is required');
    process.exit(1);
  }
  await runMigrations(databaseUrl);
  console.log('Migrations applied.');
}
