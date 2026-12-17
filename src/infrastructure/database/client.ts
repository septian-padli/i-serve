import { SQL } from 'bun';
import { drizzle, type BunSQLDatabase } from 'drizzle-orm/bun-sql';
import * as schema from './schema';
export type AppDatabase = BunSQLDatabase<typeof schema> & { $client: SQL };
export interface DatabaseClient {
  sql: SQL;
  db: AppDatabase;
  close(): Promise<void>;
}
interface WriterPool {
  databaseUrl: string;
  sql: SQL | null;
  db: AppDatabase | null;
}
const writerPools = new WeakMap<object, WriterPool>();
/**
 * Creates one Bun native SQL connection pool plus its typed Drizzle facade.
 * Call `close()` on process shutdown; the pool is never module-global so tests
 * can create isolated clients.
 */
export function createDatabaseClient(
  databaseUrl: string,
  options: { max?: number } = {},
) {
  const sql = options.max
    ? new SQL(databaseUrl, { max: options.max })
    : new SQL(databaseUrl);
  const db = drizzle(sql, { schema });
  const writer: WriterPool = { databaseUrl, sql: null, db: null };
  writerPools.set(db as object, writer);
  return {
    sql,
    db,
    async close() {
      await sql.close();
      if (writer.sql) {
        const writerSql = writer.sql;
        writer.sql = null;
        writer.db = null;
        await writerSql.close();
      }
    },
  };
}
/**
 * Returns a lazily created single-connection writer pool for durable writes
 * that must commit independently of a caller transaction. Keeping it separate
 * prevents an active main-pool transaction from waiting on a second main-pool
 * connection while it still holds its own connection.
 */
export function getDedicatedWriterDb(db: AppDatabase): AppDatabase {
  const writer = writerPools.get(db as object);
  if (!writer) {
    throw new Error(
      'Database client was not created through createDatabaseClient',
    );
  }
  if (!writer.db) {
    writer.sql = new SQL(writer.databaseUrl, { max: 1 });
    writer.db = drizzle(writer.sql, { schema });
  }
  return writer.db;
}

export {
  and,
  asc,
  desc,
  eq,
  ilike,
  inArray,
  isNull,
  isNotNull,
  lt,
  gt,
  lte,
  gte,
  or,
  sql,
} from 'drizzle-orm';
export * from './schema';
