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

/**
 * Requires an explicit, isolated test database. The test URL must be test-named
 * and must not resolve to the same normalized host, port and database as the
 * development URL, even when the two URL spellings differ.
 */
export function assertIsolatedTestDatabase(
  testUrl: string,
  devUrl?: string,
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

  return target;
}
