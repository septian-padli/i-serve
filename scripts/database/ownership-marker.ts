import type { DatabaseClient } from '../../src/infrastructure/database/client';

type SqlClient = Pick<DatabaseClient, 'sql'>;

/** Reads the PostgreSQL database ownership comment, if any. */
export async function readDatabaseOwnershipComment(
  client: SqlClient,
): Promise<string | null> {
  const [row] = await client.sql<{ comment: string | null }[]>`
    SELECT shobj_description(oid, 'pg_database') AS comment
      FROM pg_database
     WHERE datname = current_database()
  `;
  return row?.comment ?? null;
}

/** Writes an ownership marker into the current database comment only. */
export async function writeDatabaseOwnershipMarker(
  client: SqlClient,
  marker: string,
): Promise<void> {
  await client.sql.begin(async (tx) => {
    await tx`SELECT set_config('iserve.seed_marker', ${marker}, true)`;
    await tx`DO $$
    BEGIN
      EXECUTE format(
        'COMMENT ON DATABASE %I IS %L',
        current_database(),
        current_setting('iserve.seed_marker')
      );
    END $$`;
  });
}

/** Clears the database ownership comment during a verified reset. */
export async function clearDatabaseOwnershipMarker(
  client: SqlClient,
): Promise<void> {
  await client.sql`
    DO $$
    BEGIN
      EXECUTE format('COMMENT ON DATABASE %I IS NULL', current_database());
    END $$
  `;
}
