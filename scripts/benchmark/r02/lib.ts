import { SQL } from 'bun';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import {
  assertIsolatedTestDatabase,
  parseDatabaseTarget,
} from '../../../scripts/database/guard';

export const R02_REF_BEFORE =
  'be204f593999f7385ee349ce5e10a31601d2f1f33355591eb3622e4f96340b23';
export const R02_HISTORICAL_REF =
  'e7d369672228b01effb0ab9bf6c100268a305f1c37c2424412b5cd30d254088b';
export const R02_REF_AFTER =
  process.env.R02_CANDIDATE_REF ?? 'CANDIDATE_SHA_RESOLVE_BEFORE_RUN';
export const R02_LABELS = ['before', 'after'] as const;
export type R02Label = (typeof R02_LABELS)[number];

export const R02_MAIN_ROOT = path.resolve(import.meta.dir, '../../..');
export const R02_WORKTREE_ROOT = path.join(
  R02_MAIN_ROOT,
  '.tmp',
  'r02-worktrees',
);
export const R02_TEMP_ROOT = path.join(R02_MAIN_ROOT, '.tmp', 'r02-temp');
export const R02_EVIDENCE_DEFAULT = path.join(
  R02_MAIN_ROOT,
  'docs',
  'chore',
  'caching-refinement',
  'r02-evidence',
);
export const R02_DB_PORT = 5546;
export const R02_DB_USER = 'iserve';
export const R02_BASE_PORT = 3240;
export const R02_DATABASE_NAMES: Record<R02Label, string> = {
  before: 'iserve_e2e_r02_before_test',
  after: 'iserve_e2e_r02_after_test',
};
export const R02_POSTGRES_CONTAINER = 'iserve-r02-postgres';
export const R02_LECTURER = {
  email: 'r0-lecturer@example.test',
  password: 'R0Lecturer!Passw0rd-2026',
  name: 'R02 QA Lecturer',
} as const;
export const R02_STUDENT_A = {
  name: 'QA Dashboard Student A',
  email: 'e2e-dashboard-student-a@example.test',
  password: 'QaDashboard!Passw0rd-2026',
} as const;
export const R02_STUDENT_B = {
  name: 'QA Dashboard Student B',
  email: 'e2e-dashboard-student-b@example.test',
  password: 'QaDashboard!Passw0rd-2026',
} as const;
export const R02_BANNER_TITLE = 'R02 Synthetic Banner';

/** Loads .env/.env.local into an object without overwriting existing env values. */
function readLocalEnv(): Record<string, string> {
  const merged: Record<string, string> = {};
  for (const name of ['.env', '.env.local']) {
    const file = path.join(R02_MAIN_ROOT, name);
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
  return { ...readLocalEnv(), ...(process.env as Record<string, string>) };
}

function requireEnv(env: Record<string, string>, key: string): string {
  const value = env[key]?.trim();
  if (!value) throw new Error(`${key} is required for the R02 harness`);
  return value;
}

/** Builds a loopback R02 database URL on the dedicated R02 Postgres port. */
export function r02DatabaseUrl(databaseName: string): string {
  const env = baseEnv();
  const devUrl = requireEnv(env, 'DATABASE_URL');
  const parsed = new URL(devUrl);
  const user = decodeURIComponent(parsed.username || R02_DB_USER);
  const password = decodeURIComponent(parsed.password);
  if (!password) throw new Error('DATABASE_URL must contain a password');
  const url = new URL('postgresql://placeholder');
  url.username = user;
  url.password = password;
  url.hostname = '127.0.0.1';
  url.port = String(R02_DB_PORT);
  url.pathname = `/${databaseName}`;
  return url.toString();
}

export function labelDatabaseUrl(label: R02Label): string {
  return r02DatabaseUrl(R02_DATABASE_NAMES[label]);
}

export function assertR0DatabaseLabel(label: R02Label): void {
  const url = labelDatabaseUrl(label);
  const target = parseDatabaseTarget(url, `R02 ${label} database`);
  if (target.host !== 'loopback' || target.port !== String(R02_DB_PORT)) {
    throw new Error(
      `R02 ${label} database must be loopback:${R02_DB_PORT}, got ${target.host}:${target.port}`,
    );
  }
  if (!/(^|[_-])e2e([_-]|$)/i.test(target.database)) {
    throw new Error(`R02 ${label} database must be e2e-owned`);
  }
  assertIsolatedTestDatabase(url, process.env.DATABASE_URL);
}

export function assertR0DatabaseName(databaseName: string): void {
  const target = parseDatabaseTarget(
    r02DatabaseUrl(databaseName),
    'R02 database',
  );
  if (target.host !== 'loopback' || target.port !== String(R02_DB_PORT)) {
    throw new Error('R02 database must be on the dedicated loopback port');
  }
  if (!/(^|[_-])test([_-]|$)/i.test(target.database)) {
    throw new Error('R02 database name must contain a test segment');
  }
  if (!/(^|[_-])e2e([_-]|$)/i.test(target.database)) {
    throw new Error('R02 database name must contain an e2e segment');
  }
}

export function worktreeFor(label: R02Label): string {
  return path.join(R02_WORKTREE_ROOT, label === 'before' ? 'before' : 'after');
}

export function refFor(label: R02Label): string {
  return label === 'before' ? R02_REF_BEFORE : R02_REF_AFTER;
}

export function baseUrlFor(port = R02_BASE_PORT): string {
  return `http://127.0.0.1:${port}`;
}

export function sanitizeUrl(value: string): string {
  try {
    const url = new URL(value);
    if (url.username || url.password) {
      url.username = url.username ? '***' : '';
      url.password = url.password ? '***' : '';
    }
    return url.toString();
  } catch {
    return '<invalid-url>';
  }
}

export function serverEnvironment(
  label: R02Label,
  baseUrl: string,
  databaseUrl = labelDatabaseUrl(label),
): Record<string, string> {
  const env = baseEnv();
  const secret = requireEnv(env, 'BETTER_AUTH_SECRET');
  const tempRoot = path.join(R02_TEMP_ROOT, label);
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
    EMAIL_FROM_NAME: 'i-serve r0',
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
    E2E_PORT: String(new URL(baseUrl).port || R02_BASE_PORT),
    E2E_BASE_URL: baseUrl,
    E2E_LECTURER_EMAIL: R02_LECTURER.email,
    E2E_LECTURER_PASSWORD: R02_LECTURER.password,
    BOOTSTRAP_LECTURER_EMAIL: R02_LECTURER.email,
    BOOTSTRAP_LECTURER_PASSWORD: R02_LECTURER.password,
    BOOTSTRAP_LECTURER_NAME: R02_LECTURER.name,
  };
}

export function sanitizedEnvironmentSummary(label: R02Label, baseUrl: string) {
  return {
    label,
    baseUrl,
    nodeEnv: 'production',
    database: sanitizeUrl(labelDatabaseUrl(label)),
    apiModes: {
      provider: 'mock',
      live: 'mock',
      evaluator: 'mock',
      speech: 'mock',
      tts: 'mock',
    },
    assetStorageDriver: 'mock',
    smtpHost: '127.0.0.1',
    smtpPort: 1,
    queueDispatch: false,
    realtimeStarted: false,
    realtimePublicUrl: 'ws://127.0.0.1:3311',
    speechFixtures: true,
    temporaryEvidenceDir: path.join(R02_TEMP_ROOT, label, 'evidence'),
  };
}

export async function withAdminSql<T>(
  databaseName: string,
  fn: (sql: SQL) => Promise<T>,
): Promise<T> {
  if (databaseName !== 'postgres') assertR0DatabaseName(databaseName);
  const sql = new SQL(r02DatabaseUrl(databaseName), { max: 1 });
  try {
    return await fn(sql);
  } finally {
    await sql.close({ timeout: 1 });
  }
}

let maintenanceStatsSql: SQL | null = null;
export async function pgStatsSnapshot(
  databaseName: string,
): Promise<{ calls: number; execMs: number }> {
  maintenanceStatsSql ??= new SQL(r02DatabaseUrl('postgres'), { max: 1 });
  const rows = (await maintenanceStatsSql`
    SELECT COALESCE(SUM(s.calls), 0)::bigint AS calls,
           COALESCE(SUM(s.total_exec_time), 0)::double precision AS exec_ms
      FROM pg_stat_statements AS s
     WHERE s.dbid = (SELECT oid FROM pg_database WHERE datname = ${databaseName})
  `) as { calls: string | number; exec_ms: number | string }[];
  const row = rows[0];
  return {
    calls: Number(row?.calls ?? 0),
    execMs: Number(row?.exec_ms ?? 0),
  };
}

export function ensureDir(dir: string): void {
  mkdirSync(dir, { recursive: true });
}

export function writeJson(file: string, value: unknown): void {
  ensureDir(path.dirname(file));
  writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);
}

export function readJson<T>(file: string): T {
  return JSON.parse(readFileSync(file, 'utf8')) as T;
}

export function sha256File(file: string): string {
  return createHash('sha256').update(readFileSync(file)).digest('hex');
}

export const R02_FIXED_DATE = {
  fromDate: '2026-12-01',
  toDate: '2026-12-31',
} as const;
