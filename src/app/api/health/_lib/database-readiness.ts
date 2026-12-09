import { SQL } from 'bun';

const CONNECT_TIMEOUT_SECONDS = 2;
const CLOSE_TIMEOUT_SECONDS = 1;

function isPostgresUrl(value: string): boolean {
  if (!URL.canParse(value)) {
    return false;
  }
  const protocol = new URL(value).protocol;
  return protocol === 'postgres:' || protocol === 'postgresql:';
}

/**
 * Bounded readiness probe for the required database dependency.
 *
 * Creates a dedicated single-connection pool, runs one trivial statement and
 * always closes the pool with its own timeout, so a failed dependency cannot
 * leak connections or hang the request indefinitely. The connection string and
 * driver error are never returned to the caller.
 */
export async function isDatabaseReady(): Promise<boolean> {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl || !isPostgresUrl(databaseUrl)) {
    return false;
  }

  const sql = new SQL(databaseUrl, {
    max: 1,
    connectionTimeout: CONNECT_TIMEOUT_SECONDS,
  });

  try {
    await sql`SELECT 1 AS ready`;
    return true;
  } catch {
    return false;
  } finally {
    await sql.close({ timeout: CLOSE_TIMEOUT_SECONDS }).catch(() => undefined);
  }
}
