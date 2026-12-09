export interface DatabaseTarget {
  host: string;
  port: string;
  database: string;
}

const LOOPBACK_HOSTS: Record<string, true> = {
  localhost: true,
  '127.0.0.1': true,
  '::1': true,
};

/**
 * Parses a PostgreSQL URL into a comparison-friendly target. Loopback aliases
 * collapse to `loopback` and missing ports default to 5432, so equivalent URLs
 * cannot bypass safety checks.
 */
export function parseDatabaseTarget(
  value: string,
  label = 'database URL',
): DatabaseTarget {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`${label} is not a valid URL`);
  }
  if (url.protocol !== 'postgres:' && url.protocol !== 'postgresql:') {
    throw new Error(`${label} must use the postgres or postgresql protocol`);
  }

  const database = decodeURIComponent(
    url.pathname.replace(/^\/+/, '').replace(/\/+$/, ''),
  );
  if (!database || database.includes('/')) {
    throw new Error(`${label} must name exactly one database`);
  }

  let host = url.hostname.toLowerCase();
  if (host.startsWith('[') && host.endsWith(']')) {
    host = host.slice(1, -1);
  }
  if (!host) {
    throw new Error(`${label} must include a host`);
  }

  return {
    host: LOOPBACK_HOSTS[host] ? 'loopback' : host,
    port: url.port || '5432',
    database,
  };
}

/** A database name is test-named when it contains a `test` path segment. */
export function isTestDatabaseName(database: string): boolean {
  return /(^|[_-])test([_-]|$)/i.test(database);
}

export function isLoopbackTarget(target: DatabaseTarget): boolean {
  return target.host === 'loopback';
}

export interface RemoteTestDatabasePolicy {
  allowRemote: boolean;
  allowedHosts: readonly string[];
}

export const ALLOW_REMOTE_TEST_DB = 'ALLOW_REMOTE_TEST_DB';
export const TEST_DB_ALLOWED_HOSTS = 'TEST_DB_ALLOWED_HOSTS';

/** Reads the explicit remote-test-database opt-in and CI host allowlist. */
export function readRemoteTestDatabasePolicy(
  env: Record<string, string | undefined> = process.env,
): RemoteTestDatabasePolicy {
  return {
    allowRemote: env[ALLOW_REMOTE_TEST_DB] === '1',
    allowedHosts: (env[TEST_DB_ALLOWED_HOSTS] ?? '')
      .split(',')
      .map((host) =>
        host
          .trim()
          .toLowerCase()
          .replace(/^\[|\]$/g, ''),
      )
      .filter((host) => host.length > 0),
  };
}

/** Remote hosts require an explicit opt-in; a test-named remote DB is never enough. */
export function isRemoteTestDatabaseAllowed(
  target: DatabaseTarget,
  policy: RemoteTestDatabasePolicy,
): boolean {
  if (isLoopbackTarget(target)) return true;
  return policy.allowRemote || policy.allowedHosts.includes(target.host);
}

/**
 * Requires an explicit, isolated test database. The test URL must be test-named
 * and must not resolve to the same normalized host, port and database as the
 * development URL, even when the two URL spellings differ. Non-loopback hosts
 * are rejected unless explicitly allowed, before any destructive operation.
 */
export function assertIsolatedTestDatabase(
  testUrl: string,
  devUrl?: string,
  policy: RemoteTestDatabasePolicy = readRemoteTestDatabasePolicy(),
): DatabaseTarget {
  const target = parseDatabaseTarget(testUrl, 'TEST_DATABASE_URL');
  if (!isTestDatabaseName(target.database)) {
    throw new Error(
      `TEST_DATABASE_URL must use a test-named database such as iserve_test, got "${target.database}"`,
    );
  }

  if (devUrl) {
    const dev = parseDatabaseTarget(devUrl, 'DATABASE_URL');
    if (
      dev.host === target.host &&
      dev.port === target.port &&
      dev.database === target.database
    ) {
      throw new Error(
        'TEST_DATABASE_URL resolves to the same database as DATABASE_URL',
      );
    }
    if (dev.database === target.database) {
      throw new Error(
        'TEST_DATABASE_URL must not reuse the DATABASE_URL database name',
      );
    }
  }

  if (!isRemoteTestDatabaseAllowed(target, policy)) {
    throw new Error(
      `TEST_DATABASE_URL host "${target.host}" is not loopback; set ${ALLOW_REMOTE_TEST_DB}=1 or list it in ${TEST_DB_ALLOWED_HOSTS} only for an approved CI test database`,
    );
  }

  return target;
}
