import { SQL } from 'bun';
import { redactSecrets, resolveConfig, TEST_ENV_RUNNER_ENV } from './config';
import {
  TEST_ENV_SLOTS,
  TestEnvError,
  type TestEnvConfig,
  type TestEnvMetadata,
  type TestEnvSecrets,
} from './types';

const DEFAULT_READY_TIMEOUT_MS = 60_000;
const READY_POLL_INTERVAL_MS = 250;
const POSTGRES_GENERATED_PREFIX = 'iserve_testenv';

export type PostgresEndpointPolicy = Pick<
  TestEnvConfig,
  'slot' | 'portRange' | 'developmentPorts'
>;

function resolveEndpointPolicy(
  metadata: TestEnvMetadata,
  policy?: PostgresEndpointPolicy,
): PostgresEndpointPolicy {
  const resolved =
    policy ??
    resolveConfig(undefined, { [TEST_ENV_RUNNER_ENV]: metadata.slot });
  if (resolved.slot !== metadata.slot) {
    throw new TestEnvError(
      `PostgreSQL endpoint policy slot "${resolved.slot}" does not match metadata slot "${metadata.slot}".`,
    );
  }
  return resolved;
}

export function assertPostgresEndpoint(
  metadata: TestEnvMetadata,
  policy?: PostgresEndpointPolicy,
): void {
  if (!TEST_ENV_SLOTS.includes(metadata.slot)) {
    throw new TestEnvError(
      `PostgreSQL slot "${metadata.slot}" is not a supported test environment slot.`,
    );
  }
  const endpoint = resolveEndpointPolicy(metadata, policy);
  const port = metadata.ports.postgres;
  if (!Number.isInteger(port) || port < 1 || port > 65_535) {
    throw new TestEnvError(`Invalid PostgreSQL port: ${port}`);
  }
  if (port < endpoint.portRange.start || port > endpoint.portRange.end) {
    throw new TestEnvError(
      `PostgreSQL port ${port} is outside slot ${metadata.slot} range ${endpoint.portRange.start}-${endpoint.portRange.end}.`,
    );
  }
  if (endpoint.developmentPorts.includes(port)) {
    throw new TestEnvError(
      `PostgreSQL port ${port} conflicts with a development service.`,
    );
  }
}

export function assertPostgresIdentity(
  metadata: TestEnvMetadata,
  secrets: TestEnvSecrets,
  policy?: PostgresEndpointPolicy,
): void {
  assertPostgresEndpoint(metadata, policy);
  if (secrets.slot !== metadata.slot) {
    throw new TestEnvError(
      `PostgreSQL slot mismatch: metadata has "${metadata.slot}" but secrets have "${secrets.slot}".`,
    );
  }
  if (secrets.generation !== metadata.generation) {
    throw new TestEnvError(
      `PostgreSQL generation mismatch for slot ${metadata.slot}: metadata and secrets disagree.`,
    );
  }
  const generationPrefix = metadata.generation.slice(0, 8);
  const expectedUser = `${POSTGRES_GENERATED_PREFIX}_${metadata.slot}_${generationPrefix}`;
  if (secrets.postgresUser !== expectedUser) {
    throw new TestEnvError(
      `PostgreSQL role "${secrets.postgresUser}" does not match generated identity "${expectedUser}" for slot ${metadata.slot}.`,
    );
  }
  const expectedDatabase = `${POSTGRES_GENERATED_PREFIX}_${metadata.slot}_test`;
  if (secrets.postgresDatabase !== expectedDatabase) {
    throw new TestEnvError(
      `PostgreSQL database "${secrets.postgresDatabase}" does not match generated identity "${expectedDatabase}" for slot ${metadata.slot}.`,
    );
  }
}

export function postgresUrl(
  metadata: TestEnvMetadata,
  secrets: TestEnvSecrets,
  database: string = secrets.postgresDatabase,
  policy?: PostgresEndpointPolicy,
): string {
  assertPostgresIdentity(metadata, secrets, policy);
  const port = metadata.ports.postgres;
  if (!Number.isInteger(port) || port < 1 || port > 65_535) {
    throw new TestEnvError(`Invalid PostgreSQL port: ${port}`);
  }
  if (database.trim() === '') {
    throw new TestEnvError('PostgreSQL database name is required');
  }
  const url = new URL('postgres://127.0.0.1');
  url.port = String(port);
  url.username = secrets.postgresUser;
  url.password = secrets.postgresPassword;
  url.pathname = `/${database}`;
  return url.toString();
}

function redactedError(
  error: unknown,
  metadata: TestEnvMetadata,
  secrets: TestEnvSecrets,
  policy?: PostgresEndpointPolicy,
): string {
  const message = error instanceof Error ? error.message : String(error);
  return redactSecrets(message, {
    postgresUser: secrets.postgresUser,
    postgresPassword: secrets.postgresPassword,
    postgresDatabase: secrets.postgresDatabase,
    databaseUrl: postgresUrl(
      metadata,
      secrets,
      secrets.postgresDatabase,
      policy,
    ),
    maintenanceUrl: postgresUrl(metadata, secrets, 'postgres', policy),
  });
}

interface PostgresInspection {
  systemId: string;
  user: string;
  database: string;
  canCreateDatabase: boolean;
}

async function inspectPostgres(
  metadata: TestEnvMetadata,
  secrets: TestEnvSecrets,
  policy?: PostgresEndpointPolicy,
): Promise<PostgresInspection> {
  const url = postgresUrl(metadata, secrets, 'postgres', policy);
  const endpoint = new URL(url);
  if (
    endpoint.hostname !== '127.0.0.1' ||
    endpoint.port !== String(metadata.ports.postgres)
  ) {
    throw new TestEnvError(
      `PostgreSQL endpoint must be loopback on port ${metadata.ports.postgres}`,
    );
  }
  let sql: SQL | undefined;
  try {
    sql = new SQL(url, { max: 1 });
    const rows = (await sql`
      SELECT current_user AS "user",
             current_database() AS database,
             (SELECT system_identifier::text FROM pg_control_system()) AS system_id,
             r.rolcreatedb AS can_createdb,
             r.rolsuper AS is_superuser
        FROM pg_roles AS r
       WHERE r.rolname = current_user
    `) as Array<{
      user: string;
      database: string;
      system_id: string;
      can_createdb: boolean;
      is_superuser: boolean;
    }>;
    const row = rows[0];
    if (!row) {
      throw new TestEnvError(
        'PostgreSQL identity query returned no role row for the current user',
      );
    }
    return {
      systemId: row.system_id,
      user: row.user,
      database: row.database,
      canCreateDatabase: row.can_createdb || row.is_superuser,
    };
  } catch (error) {
    if (error instanceof TestEnvError) throw error;
    throw new TestEnvError(
      `Failed to query PostgreSQL at 127.0.0.1:${metadata.ports.postgres}: ${redactedError(error, metadata, secrets, policy)}`,
    );
  } finally {
    if (sql) {
      try {
        await sql.close({ timeout: 1 });
      } catch {
        // The connection already failed; closing is best effort.
      }
    }
  }
}

export async function postgresIdentity(
  metadata: TestEnvMetadata,
  secrets: TestEnvSecrets,
  policy?: PostgresEndpointPolicy,
): Promise<{ systemId: string; user: string; database: string }> {
  const { systemId, user, database } = await inspectPostgres(
    metadata,
    secrets,
    policy,
  );
  return { systemId, user, database };
}

export async function verifyPostgresReady(
  metadata: TestEnvMetadata,
  secrets: TestEnvSecrets,
  options: {
    timeoutMs?: number;
    expectedSystemId?: string;
    config?: PostgresEndpointPolicy;
  } = {},
): Promise<{ systemId: string }> {
  postgresUrl(metadata, secrets, 'postgres', options.config);
  const timeoutMs = options.timeoutMs ?? DEFAULT_READY_TIMEOUT_MS;
  const deadline = Date.now() + timeoutMs;
  let lastError = 'no connection attempt completed';
  while (Date.now() < deadline) {
    let inspection: PostgresInspection;
    try {
      inspection = await inspectPostgres(metadata, secrets, options.config);
    } catch (error) {
      lastError =
        error instanceof TestEnvError
          ? error.message
          : redactedError(error, metadata, secrets, options.config);
      await Bun.sleep(READY_POLL_INTERVAL_MS);
      continue;
    }
    if (
      options.expectedSystemId !== undefined &&
      inspection.systemId !== options.expectedSystemId
    ) {
      throw new TestEnvError(
        `PostgreSQL system identifier mismatch on 127.0.0.1:${metadata.ports.postgres}: expected ${options.expectedSystemId}, got ${inspection.systemId}. Refusing to use a different cluster.`,
      );
    }
    if (!inspection.canCreateDatabase) {
      throw new TestEnvError(
        'The PostgreSQL test-environment role lacks CREATEDB and superuser privileges; it cannot create disposable test databases.',
      );
    }
    return { systemId: inspection.systemId };
  }
  throw new TestEnvError(
    `Timed out after ${timeoutMs}ms waiting for PostgreSQL on 127.0.0.1:${metadata.ports.postgres} to become ready. Last error: ${lastError}. Ensure the test environment is running with current credentials.`,
  );
}
