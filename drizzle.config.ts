import { defineConfig } from 'drizzle-kit';

/**
 * Drizzle Kit configuration for the application schema.
 *
 * Generate only: migrations are committed under `drizzle/` and applied through
 * `scripts/database/migrate.ts`. Never use `drizzle-kit push` against a shared
 * or production database.
 */
export default defineConfig({
  dialect: 'postgresql',
  schema: './src/infrastructure/database/schema/index.ts',
  out: './drizzle',
  schemaFilter: ['app'],
  strict: true,
  verbose: true,
  dbCredentials: {
    url:
      process.env.DATABASE_URL ??
      'postgres://iserve:iserve@127.0.0.1:5432/iserve_dev',
  },
});
