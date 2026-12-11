import { SQL } from 'bun';
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { runMigrations } from '../../scripts/database/migrate';
import { createSql, databaseUrl } from './helpers';

interface ExpectedIndex {
  index: string;
  table: string;
  column: string;
  foreignKey: string;
}

const EXPECTED: readonly ExpectedIndex[] = [
  {
    index: 'activity_configuration_versions_ai_config_idx',
    table: 'activity_configuration_versions',
    column: 'ai_configuration_version_id',
    foreignKey: 'activity_configuration_versions_ai_config_fk',
  },
  {
    index: 'activity_sessions_config_idx',
    table: 'activity_sessions',
    column: 'configuration_version_id',
    foreignKey: 'activity_sessions_config_fk',
  },
  {
    index: 'vocab_sessions_config_idx',
    table: 'vocab_sessions',
    column: 'configuration_version_id',
    foreignKey: 'vocab_sessions_config_fk',
  },
];

interface IndexRow {
  index_name: string;
  table_name: string;
  access_method: string;
  leading_column: string;
  is_unique: boolean;
}

let sql: SQL;

beforeAll(async () => {
  sql = createSql();
  await runMigrations(databaseUrl());
});

afterAll(async () => {
  await sql.close();
});

describe('foreign key leading indexes', () => {
  test('catalog declares the three approved B-tree indexes exactly', async () => {
    const rows = (await sql`
      SELECT i.relname AS index_name,
             t.relname AS table_name,
             am.amname AS access_method,
             a.attname AS leading_column,
             ix.indisunique AS is_unique
        FROM pg_index ix
        JOIN pg_class i ON i.oid = ix.indexrelid
        JOIN pg_class t ON t.oid = ix.indrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        JOIN pg_am am ON am.oid = i.relam
        JOIN pg_attribute a
          ON a.attrelid = t.oid AND a.attnum = (ix.indkey::int2[])[0]
       WHERE n.nspname = 'app'
    `) as IndexRow[];
    const byName = new Map(rows.map((row) => [row.index_name, row]));
    for (const expected of EXPECTED) {
      const row = byName.get(expected.index);
      expect(row).toBeDefined();
      expect(row).toMatchObject({
        table_name: expected.table,
        leading_column: expected.column,
        access_method: 'btree',
        is_unique: false,
      });
    }
  });

  test('every approved FK has leading index coverage', async () => {
    const fks = (await sql`
      SELECT c.conname AS foreign_key,
             t.relname AS table_name,
             (
               SELECT a.attname
                 FROM pg_attribute a
                WHERE a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
             ) AS leading_column
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
       WHERE c.contype = 'f'
         AND n.nspname = 'app'
         AND c.conname IN (
           'activity_configuration_versions_ai_config_fk',
           'activity_sessions_config_fk',
           'vocab_sessions_config_fk'
         )
    `) as { foreign_key: string; table_name: string; leading_column: string }[];
    expect(fks.length).toBe(EXPECTED.length);

    const rows = (await sql`
      SELECT i.relname AS index_name,
             t.relname AS table_name,
             a.attname AS leading_column
        FROM pg_index ix
        JOIN pg_class i ON i.oid = ix.indexrelid
        JOIN pg_class t ON t.oid = ix.indrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        JOIN pg_attribute a
          ON a.attrelid = t.oid AND a.attnum = (ix.indkey::int2[])[0]
       WHERE n.nspname = 'app'
    `) as Pick<IndexRow, 'index_name' | 'table_name' | 'leading_column'>[];
    const covered = new Set(
      rows.map((row) => `${row.table_name}.${row.leading_column}`),
    );
    const uncovered = fks
      .filter((fk) => !covered.has(`${fk.table_name}.${fk.leading_column}`))
      .map((fk) => fk.foreign_key);
    expect(uncovered).toEqual([]);
  });

  test('approved foreign keys have no uncovered referencing rows', async () => {
    const orphans = (await sql`
      SELECT
        (SELECT count(*) FROM app.activity_configuration_versions v
          LEFT JOIN app.ai_configuration_versions c
            ON c.id = v.ai_configuration_version_id
         WHERE v.ai_configuration_version_id IS NOT NULL
           AND c.id IS NULL)::int AS ai_config_orphans,
        (SELECT count(*) FROM app.activity_sessions s
          LEFT JOIN app.spoken_activity_configurations c
            ON c.configuration_version_id = s.configuration_version_id
         WHERE c.configuration_version_id IS NULL)::int AS activity_orphans,
        (SELECT count(*) FROM app.vocab_sessions s
          LEFT JOIN app.vocab_configurations c
            ON c.configuration_version_id = s.configuration_version_id
         WHERE c.configuration_version_id IS NULL)::int AS vocab_orphans
    `) as {
      ai_config_orphans: number;
      activity_orphans: number;
      vocab_orphans: number;
    }[];
    expect(orphans[0]).toEqual({
      ai_config_orphans: 0,
      activity_orphans: 0,
      vocab_orphans: 0,
    });
  });

  test('migration 0004 adds only the three approved indexes', async () => {
    const journal = JSON.parse(
      await Bun.file(
        `${import.meta.dir}/../../drizzle/meta/_journal.json`,
      ).text(),
    ) as { entries: { idx: number; tag: string }[] };
    const fkMigration = journal.entries.find((entry) => entry.idx === 4);
    expect(fkMigration).toBeDefined();
    const tag = fkMigration?.tag as string;
    const migration = await Bun.file(
      `${import.meta.dir}/../../drizzle/${tag}.sql`,
    ).text();
    expect(migration.match(/CREATE INDEX/g)?.length).toBe(3);
    expect(migration.match(/CREATE (?!INDEX)/g)).toBeNull();
    for (const expected of EXPECTED) {
      expect(migration).toContain(`CREATE INDEX "${expected.index}"`);
    }
  });
});
