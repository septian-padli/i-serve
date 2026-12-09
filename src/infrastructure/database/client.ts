import { SQL } from 'bun';
import { drizzle } from 'drizzle-orm/bun-sql';
import * as schema from './schema';

export type DatabaseClient = ReturnType<typeof createDatabaseClient>;

/**
 * Creates one Bun native SQL connection pool plus its typed Drizzle facade.
 * Call `close()` on process shutdown; the pool is never module-global so tests
 * can create isolated clients.
 */
export function createDatabaseClient(databaseUrl: string) {
  const sql = new SQL(databaseUrl);
  const db = drizzle(sql, { schema });
  return {
    sql,
    db,
    async close() {
      await sql.close();
    },
  };
}

export {
  and,
  asc,
  desc,
  eq,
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
