import { createDatabaseClient, type DatabaseClient } from '../database/client';
import { getServerEnvironment } from '../config/env';

/**
 * Lazily created shared connection pool for authentication and identity reads.
 *
 * The pool is created on first use so build tooling can import route modules
 * without requiring runtime secrets. Call `closeAuthDatabase` on shutdown.
 */
let client: DatabaseClient | null = null;

export function getAuthDatabase(): DatabaseClient {
  client ??= createDatabaseClient(getServerEnvironment().DATABASE_URL);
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
