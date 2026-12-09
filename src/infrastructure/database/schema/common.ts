import { sql, type SQL } from 'drizzle-orm';
import {
  bigint,
  customType,
  integer,
  pgSchema,
  timestamp,
  uuid,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core';

/** Single application schema. pg-boss tables live in their own `pgboss` schema. */
export const appSchema = pgSchema('app');

const UUID_V7_TEXT =
  '^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$';

/** Server-only UUIDv7 primary key default; never falls back to v4. */
export const uuidV7Default = sql`uuidv7()`;

export const uuidPk = () => uuid().default(uuidV7Default).primaryKey();

export const createdAt = () =>
  timestamp('created_at', { withTimezone: true, mode: 'date' })
    .notNull()
    .defaultNow();

export const updatedAt = () =>
  timestamp('updated_at', { withTimezone: true, mode: 'date' })
    .notNull()
    .defaultNow();

/**
 * JSONB column that hands the raw value to Bun SQL. The built-in `jsonb()`
 * column stringifies before the driver, which Bun then encodes a second time.
 */
export const jsonColumn = customType<{ data: unknown; driverData: unknown }>({
  dataType() {
    return 'jsonb';
  },
  toDriver(value) {
    return value;
  },
  fromDriver(value) {
    return value;
  },
});

export const countBigint = (name: string) => bigint(name, { mode: 'number' });

export const jsonObject = (name: string) =>
  jsonColumn(name)
    .notNull()
    .default(sql`'{}'::jsonb`);

export const jsonArray = (name: string) =>
  jsonColumn(name)
    .notNull()
    .default(sql`'[]'::jsonb`);

export const versionInteger = (name = 'schema_version') =>
  integer(name).notNull().default(1);

export const isUuidV7 = (column: AnyPgColumn): SQL =>
  sql`${column}::text ~ ${sql.raw(`'${UUID_V7_TEXT}'`)}`;

export const isJsonObject = (column: AnyPgColumn): SQL =>
  sql`jsonb_typeof(${column}) = 'object'`;

export const isJsonArray = (column: AnyPgColumn): SQL =>
  sql`jsonb_typeof(${column}) = 'array'`;

export const isFiniteNonNegative = (column: AnyPgColumn): SQL =>
  sql`${column} >= 0 AND ${column}::text NOT IN ('NaN', 'Infinity', '-Infinity')`;

export const isHexDigest64 = (column: AnyPgColumn): SQL =>
  sql`${column} ~ '^[0-9a-f]{64}$'`;

export const isPublicSlug = (column: AnyPgColumn): SQL =>
  sql`${column} ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND ${column} <> 'create'`;

/** Canonical opaque UserSlug: `usr-` plus at least 22 URL-safe characters. */
export const isUserSlug = (column: AnyPgColumn): SQL =>
  sql`${column} ~ '^usr-[A-Za-z0-9_-]{22,}$'`;

/** Canonical opaque SessionSlug: `ses-` plus at least 22 URL-safe characters. */
export const isSessionSlug = (column: AnyPgColumn): SQL =>
  sql`${column} ~ '^ses-[A-Za-z0-9_-]{22,}$'`;

/** Compile-time string literal list for DDL; never a bind parameter. */
export const stringLiterals = (values: readonly string[]): SQL =>
  sql.join(
    values.map((value) => sql.raw(`'${value.replaceAll("'", "''")}'`)),
    sql`, `,
  );

export const oneOf = (column: AnyPgColumn, values: readonly string[]): SQL =>
  sql`${column} IN (${stringLiterals(values)})`;

export const nonEmptyText = (column: AnyPgColumn): SQL =>
  sql`length(btrim(${column})) > 0`;
