import {
  assertIsolatedTestDatabase,
  isTestDatabaseName,
  parseDatabaseTarget,
} from '../../scripts/database/guard';

let counter = 0;

export function randomSuffix(): string {
  return `${Date.now().toString(36)}${(counter++).toString(36)}${Math.random()
    .toString(36)
    .slice(2, 8)}`;
}

/**
 * Resolves an env-provided database URL only when it is a test-named database
 * and a distinct normalized target from the development URL.
 */
function requireIsolatedDatabase(envName: string, owner: string): string {
  const value = process.env[envName];
  if (!value) {
    throw new Error(`${envName} is required for integration tests`);
  }

  const target = assertIsolatedTestDatabase(value, process.env.DATABASE_URL);
  if (!isTestDatabaseName(target.database)) {
    throw new Error(`${envName} must name a test database`);
  }
  const normalized = parseDatabaseTarget(value, envName);
  const segments = normalized.database.toLowerCase().split(/[_-]/);
  if (!segments.includes(owner)) {
    throw new Error(
      `${envName} must be the ${owner}-owned database, got "${normalized.database}"`,
    );
  }
  return value;
}

/** QA-owned integration database (never the shared iserve_test or dev DB). */
export function qaDatabaseUrl(): string {
  return requireIsolatedDatabase('TEST_DATABASE_URL', 'qa');
}

/** Isolated browser-E2E database. */
export function e2eDatabaseUrl(): string {
  return requireIsolatedDatabase('E2E_DATABASE_URL', 'e2e');
}
