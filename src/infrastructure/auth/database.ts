import { createDatabaseClient, type DatabaseClient } from '../database/client';
import { getServerEnvironment } from '../config/env';

/**
 * Lazily created shared connection pool for authentication and identity reads.
 *
 * The pool is created on first use so build tooling can import route modules
 * without requiring runtime secrets. Call `closeAuthDatabase` on shutdown.
 */
let client: DatabaseClient | null = null;

/**
 * Bun 1.3.14 mixes plain queries into open transactions, or stalls, once
 * concurrent work exceeds the pool (default 10). Keep room for a full class;
 * connections open on demand and PostgreSQL allows 100 in total (ADR-119).
 */
const DATABASE_POOL_MAX = 40;

export function getAuthDatabase(): DatabaseClient {
  client ??= createDatabaseClient(getServerEnvironment().DATABASE_URL, {
    max: DATABASE_POOL_MAX,
  });
  return client;
}

export function getAuthDb(): DatabaseClient['db'] {
  return getAuthDatabase().db;
}

export function getAuthSql(): DatabaseClient['sql'] {
  return getAuthDatabase().sql;
}

export async function closeAuthDatabase(): Promise<void> {
  if (client) {
    await client.close();
    client = null;
  }
}
