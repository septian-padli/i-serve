import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

export const R07_MAIN_ROOT = path.resolve(import.meta.dir, '../../..');
export const R07_WORKTREE_ROOT = path.join(
  R07_MAIN_ROOT,
  '.tmp',
  'r07-worktrees',
);
export const R07_TEMP_ROOT = path.join(R07_MAIN_ROOT, '.tmp', 'r07-temp');
export const R07_EVIDENCE_DEFAULT = path.join(
  R07_MAIN_ROOT,
  'docs',
  'chore',
  'caching-refinement',
  'r07-evidence',
);
export const R07_DB_PORT = 5548;
export const R07_TEMPLATE_DB = 'iserve_e2e_r04_after_test';
export const R07_DATABASE_NAMES = {
  before: 'iserve_e2e_r07_before_test',
  after: 'iserve_e2e_r07_after_test',
} as const;
export type R07Label = keyof typeof R07_DATABASE_NAMES;
export const R07_PORTS: Record<R07Label, number> = {
  before: 3270,
  after: 3271,
};

function loadLocalEnv(): Record<string, string> {
  const merged: Record<string, string> = {};
  for (const name of ['.env', '.env.local']) {
    const file = path.join(R07_MAIN_ROOT, name);
    if (!existsSync(file)) continue;
    for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eq = trimmed.indexOf('=');
      if (eq <= 0) continue;
      const key = trimmed.slice(0, eq).trim();
      if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) continue;
      let value = trimmed.slice(eq + 1);
      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1);
      }
      merged[key] = value;
    }
  }
  return merged;
}

export function baseEnv(): Record<string, string> {
  return { ...loadLocalEnv(), ...(process.env as Record<string, string>) };
}

function requireEnv(env: Record<string, string>, key: string): string {
  const value = env[key]?.trim();
  if (!value) throw new Error(`${key} is required for the R07 harness`);
  return value;
}

export function r07DatabaseUrl(databaseName: string): string {
  const env = baseEnv();
  const devUrl = requireEnv(env, 'DATABASE_URL');
  const parsed = new URL(devUrl);
  const user = decodeURIComponent(parsed.username);
  const password = decodeURIComponent(parsed.password);
  if (!password) throw new Error('DATABASE_URL must contain a password');
  const url = new URL('postgresql://placeholder');
  url.username = user;
  url.password = password;
  url.hostname = '127.0.0.1';
  url.port = String(R07_DB_PORT);
  url.pathname = `/${databaseName}`;
  return url.toString();
}

export function databaseNameFor(label: R07Label): string {
  return R07_DATABASE_NAMES[label];
}

export function worktreeFor(label: R07Label): string {
  return path.join(R07_WORKTREE_ROOT, label);
}

export function baseUrlFor(label: R07Label): string {
  return `http://127.0.0.1:${R07_PORTS[label]}`;
}

export function serverEnvironment(
  label: R07Label,
  baseUrl: string,
  databaseUrl = r07DatabaseUrl(databaseNameFor(label)),
): Record<string, string> {
  const env = baseEnv();
  const secret = requireEnv(env, 'BETTER_AUTH_SECRET');
  const tempRoot = path.join(R07_TEMP_ROOT, label);
  const lecturer = {
    email: 'r0-lecturer@example.test',
    password: 'R0Lecturer!Passw0rd-2026',
    name: 'R04 QA Lecturer',
  };
  return {
    ...env,
    NODE_ENV: 'production',
    DATABASE_URL: databaseUrl,
    E2E_DATABASE_URL: databaseUrl,
    BETTER_AUTH_URL: baseUrl,
    BETTER_AUTH_SECRET: secret,
    LOG_LEVEL: 'silent',
    NEXT_TELEMETRY_DISABLED: '1',
    ASSET_STORAGE_DRIVER: 'mock',
    ISERVE_E2E_SPEECH_FIXTURES: 'true',
    SMTP_HOST: '127.0.0.1',
    SMTP_PORT: '1',
    SMTP_SECURE: 'false',
    SMTP_USER: 'e2e',
    SMTP_PASSWORD: 'e2e',
    EMAIL_FROM_NAME: 'i-serve r07',
    EMAIL_FROM_ADDRESS: 'noreply@example.test',
    AI_ALLOW_SYNTHETIC_IN_PRODUCTION: 'true',
    AI_PROVIDER_MODE: 'mock',
    AI_LIVE_MODE: 'mock',
    AI_EVALUATOR_MODE: 'mock',
    AI_SPEECH_MODE: 'mock',
    AI_TTS_MODE: 'mock',
    GEMINI_API_KEY: '',
    GEMINI_LIVE_MODEL: '',
    GEMINI_EVALUATOR_MODEL: '',
    GEMINI_TTS_MODEL: '',
    AZURE_SPEECH_KEY: '',
    AZURE_SPEECH_REGION: '',
    AZURE_SPEECH_ENDPOINT: '',
    REALTIME_HOST: '127.0.0.1',
    REALTIME_PORT: '3311',
    REALTIME_PUBLIC_URL: 'ws://127.0.0.1:3311',
    REALTIME_ALLOWED_ORIGINS: baseUrl,
    ENABLE_QUEUE_DISPATCH: 'false',
    TEMPORARY_EVIDENCE_DIR: path.join(tempRoot, 'evidence'),
    E2E_PORT: String(new URL(baseUrl).port),
    E2E_BASE_URL: baseUrl,
    E2E_LECTURER_EMAIL: lecturer.email,
    E2E_LECTURER_PASSWORD: lecturer.password,
    BOOTSTRAP_LECTURER_EMAIL: lecturer.email,
    BOOTSTRAP_LECTURER_PASSWORD: lecturer.password,
    BOOTSTRAP_LECTURER_NAME: lecturer.name,
  };
}

export function ensureDir(dir: string): void {
  mkdirSync(dir, { recursive: true });
}
