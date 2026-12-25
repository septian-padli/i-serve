/**
 * Ambient service configuration that must never reach fast tests. Full suites
 * own their isolated QA/E2E infrastructure; fast tests stay infrastructure-free.
 */
const SENSITIVE_ENV_PREFIXES = [
  'SMTP_',
  'S3_',
  'GARAGE_',
  'GEMINI_',
  'AZURE_',
  'GOOGLE_',
  'POSTGRES_',
  'PG',
  'AWS_',
  'REDIS_',
  'EMAIL_FROM_',
] as const;

const SENSITIVE_ENV_KEYS = [
  'DATABASE_URL',
  'TEST_DATABASE_URL',
  'E2E_DATABASE_URL',
  'TEST_DB_ALLOWED_HOSTS',
  'ALLOW_REMOTE_TEST_DB',
  'BETTER_AUTH_SECRET',
  'BETTER_AUTH_URL',
  'BETTER_AUTH_COOKIE_PREFIX',
  'HEALTH_INTERNAL_TOKEN',
  'REALTIME_PUBLIC_URL',
  'ISERVE_TEST_SMTP_OWNER',
  'BUN_OPTIONS',
  'NODE_OPTIONS',
] as const;

export type FastTestEnvironment = Record<string, string | undefined>;

/**
 * Remove inherited credentials and pin only the non-service test modes needed
 * by lightweight tests. AI provider modes are fixed separately by offline-ai.
 */
export function clearFastTestEnvironment(env: FastTestEnvironment): void {
  for (const key of Object.keys(env)) {
    if (SENSITIVE_ENV_PREFIXES.some((prefix) => key.startsWith(prefix))) {
      delete env[key];
    }
  }
  for (const key of SENSITIVE_ENV_KEYS) delete env[key];
  env.NODE_ENV = 'test';
  env.ASSET_STORAGE_DRIVER = 'mock';
}
