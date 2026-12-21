import { SQL } from 'bun';
import { redactSecrets } from './config';
import {
  TestEnvError,
  type TestEnvMetadata,
  type TestEnvSecrets,
} from './types';

const DEFAULT_READY_TIMEOUT_MS = 60_000;
const READY_POLL_INTERVAL_MS = 250;

export function postgresUrl(
  metadata: TestEnvMetadata,
  secrets: TestEnvSecrets,
  database: string = secrets.postgresDatabase,
): string {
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
): string {
  const message = error instanceof Error ? error.message : String(error);
  return redactSecrets(message, {
    postgresUser: secrets.postgresUser,
    postgresPassword: secrets.postgresPassword,
    postgresDatabase: secrets.postgresDatabase,
    databaseUrl: postgresUrl(metadata, secrets),
    maintenanceUrl: postgresUrl(metadata, secrets, 'postgres'),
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
): Promise<PostgresInspection> {
  const url = postgresUrl(metadata, secrets, 'postgres');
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
      `Failed to query PostgreSQL at 127.0.0.1:${metadata.ports.postgres}: ${redactedError(error, metadata, secrets)}`,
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
): Promise<{ systemId: string; user: string; database: string }> {
  const { systemId, user, database } = await inspectPostgres(metadata, secrets);
  return { systemId, user, database };
}

export async function verifyPostgresReady(
  metadata: TestEnvMetadata,
  secrets: TestEnvSecrets,
  options: { timeoutMs?: number; expectedSystemId?: string } = {},
): Promise<{ systemId: string }> {
  postgresUrl(metadata, secrets, 'postgres');
  const timeoutMs = options.timeoutMs ?? DEFAULT_READY_TIMEOUT_MS;
  const deadline = Date.now() + timeoutMs;
  let lastError = 'no connection attempt completed';
  while (Date.now() < deadline) {
    let inspection: PostgresInspection;
    try {
      inspection = await inspectPostgres(metadata, secrets);
    } catch (error) {
      lastError =
        error instanceof TestEnvError
          ? error.message
          : redactedError(error, metadata, secrets);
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
