import { createDatabaseClient, type DatabaseClient } from '../database/client';
import { getServerEnvironment } from '../config/env';

/**
 * Bun 1.3.14 mixes plain queries into open transactions, or stalls, once
 * concurrent work exceeds the pool, so the web process keeps room for a full
 * class. The driver opens the whole pool on first use, and PostgreSQL allows
 * 100 connections across every process (ADR-119).
 */
const WEB_POOL_MAX = 40;

/** Pool size for the worker and realtime processes. */
export const BACKGROUND_POOL_MAX = 10;

/**
 * Next.js bundles this module more than once, so the client lives on
 * `globalThis`: a module variable would open one full pool per copy.
 */
const globalForDatabase = globalThis as typeof globalThis & {
  __iserveAuthDatabase?: DatabaseClient;
};

/**
 * Lazily created shared connection pool for authentication and identity reads.
 *
 * The pool is created on first use so build tooling can import route modules
 * without requiring runtime secrets. The first caller sets its size. Call
 * `closeAuthDatabase` on shutdown.
 */
export function getAuthDatabase(max = WEB_POOL_MAX): DatabaseClient {
  globalForDatabase.__iserveAuthDatabase ??= createDatabaseClient(
    getServerEnvironment().DATABASE_URL,
    { max },
  );
  return globalForDatabase.__iserveAuthDatabase;
}

export function getAuthDb(): DatabaseClient['db'] {
  return getAuthDatabase().db;
}

export function getAuthSql(): DatabaseClient['sql'] {
  return getAuthDatabase().sql;
}

export async function closeAuthDatabase(): Promise<void> {
  const client = globalForDatabase.__iserveAuthDatabase;
  if (client) {
    await client.close();
    globalForDatabase.__iserveAuthDatabase = undefined;
  }
}
