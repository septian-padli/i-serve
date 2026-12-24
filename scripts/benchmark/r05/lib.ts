import { SQL } from 'bun';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import {
  assertIsolatedTestDatabase,
  parseDatabaseTarget,
} from '../../../scripts/database/guard';

export const R05_REF_BEFORE =
  process.env.R05_BASELINE_REF ??
  'f4e7c914537e99bfbfc3c5985b0355cc3fd7217c6ae3d4301a0d2004340945f8';
export const R05_HISTORICAL_REF =
  'e7d369672228b01effb0ab9bf6c100268a305f1c37c2424412b5cd30d254088b';
export const R05_REF_AFTER =
  process.env.R05_CANDIDATE_REF ??
  'c17b727c96576aa141c366e74df52d2edfcf6996a70a8dd84377c79b57055ec7';
export const R05_LABELS = ['before', 'after'] as const;
export type R05Label = (typeof R05_LABELS)[number];

export const R05_MAIN_ROOT = path.resolve(import.meta.dir, '../../..');
export const R05_WORKTREE_ROOT = path.join(
  R05_MAIN_ROOT,
  '.tmp',
  'r05-worktrees',
);
export const R05_TEMP_ROOT = path.join(R05_MAIN_ROOT, '.tmp', 'r05-temp');
const R05_HISTORICAL_EVIDENCE_DIR = path.join(
  R05_MAIN_ROOT,
  'docs',
  'chore',
  'caching-refinement',
  'r05-evidence',
);
export const R05_EVIDENCE_DEFAULT = (() => {
  const override = process.env.R05_EVIDENCE_DIR;
  if (!override) return R05_HISTORICAL_EVIDENCE_DIR;
  const resolved = path.resolve(R05_MAIN_ROOT, override);
  const prefix = `${R05_HISTORICAL_EVIDENCE_DIR}${path.sep}`;
  if (resolved === R05_HISTORICAL_EVIDENCE_DIR || resolved.startsWith(prefix)) {
    throw new Error(
      'R05_EVIDENCE_DIR must not point inside the preserved historical r05-evidence directory',
    );
  }
  return resolved;
})();
export const R05_DB_PORT = 5550;
export const R05_DB_USER = 'iserve';
export const R05_BASE_PORT = 3280;
export const R05_DATABASE_NAMES: Record<R05Label, string> = {
  before: 'iserve_e2e_r05_before_test',
  after: 'iserve_e2e_r05_after_test',
};
export const R05_POSTGRES_CONTAINER = 'iserve-r05-postgres';
export const R05_LECTURER = {
  email: 'r0-lecturer@example.test',
  password: 'R0Lecturer!Passw0rd-2026',
  name: 'R05 QA Lecturer',
} as const;
export const R05_STUDENT_A = {
  name: 'QA Dashboard Student A',
  email: 'e2e-dashboard-student-a@example.test',
  password: 'QaDashboard!Passw0rd-2026',
} as const;
export const R05_STUDENT_B = {
  name: 'QA Dashboard Student B',
  email: 'e2e-dashboard-student-b@example.test',
  password: 'QaDashboard!Passw0rd-2026',
} as const;
export const R05_BANNER_TITLE = 'R05 Synthetic Banner';

/** Loads .env/.env.local into an object without overwriting existing env values. */
function readLocalEnv(): Record<string, string> {
  const merged: Record<string, string> = {};
  for (const name of ['.env', '.env.local']) {
    const file = path.join(R05_MAIN_ROOT, name);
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
  if (!value) throw new Error(`${key} is required for the R05 harness`);
  return value;
}

/** Builds a loopback R05 database URL on the dedicated R05 Postgres port. */
export function r05DatabaseUrl(databaseName: string): string {
  const env = baseEnv();
  const devUrl = requireEnv(env, 'DATABASE_URL');
  const parsed = new URL(devUrl);
  const user = decodeURIComponent(parsed.username || R05_DB_USER);
  const password = decodeURIComponent(parsed.password);
  if (!password) throw new Error('DATABASE_URL must contain a password');
  const url = new URL('postgresql://placeholder');
  url.username = user;
  url.password = password;
  url.hostname = '127.0.0.1';
  url.port = String(R05_DB_PORT);
  url.pathname = `/${databaseName}`;
  return url.toString();
}

export function labelDatabaseUrl(label: R05Label): string {
  return r05DatabaseUrl(R05_DATABASE_NAMES[label]);
}

export function assertR0DatabaseLabel(label: R05Label): void {
  const url = labelDatabaseUrl(label);
  const target = parseDatabaseTarget(url, `R05 ${label} database`);
  if (target.host !== 'loopback' || target.port !== String(R05_DB_PORT)) {
    throw new Error(
      `R05 ${label} database must be loopback:${R05_DB_PORT}, got ${target.host}:${target.port}`,
    );
  }
  if (!/(^|[_-])e2e([_-]|$)/i.test(target.database)) {
    throw new Error(`R05 ${label} database must be e2e-owned`);
  }
  assertIsolatedTestDatabase(url, process.env.DATABASE_URL);
}

export function assertR0DatabaseName(databaseName: string): void {
  const target = parseDatabaseTarget(
    r05DatabaseUrl(databaseName),
    'R05 database',
  );
  if (target.host !== 'loopback' || target.port !== String(R05_DB_PORT)) {
    throw new Error('R05 database must be on the dedicated loopback port');
  }
  if (!/(^|[_-])test([_-]|$)/i.test(target.database)) {
    throw new Error('R05 database name must contain a test segment');
  }
  if (!/(^|[_-])e2e([_-]|$)/i.test(target.database)) {
    throw new Error('R05 database name must contain an e2e segment');
  }
}

export function worktreeFor(label: R05Label): string {
  return path.join(R05_WORKTREE_ROOT, label === 'before' ? 'before' : 'after');
}

export function refFor(label: R05Label): string {
  return label === 'before' ? R05_REF_BEFORE : R05_REF_AFTER;
}

export function baseUrlFor(port = R05_BASE_PORT): string {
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
  label: R05Label,
  baseUrl: string,
  databaseUrl = labelDatabaseUrl(label),
): Record<string, string> {
  const env = baseEnv();
  const secret = requireEnv(env, 'BETTER_AUTH_SECRET');
  const tempRoot = path.join(R05_TEMP_ROOT, label);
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
    ENABLE_SYNTHETIC_CSV_EXPORT: 'true',
    TEMPORARY_EVIDENCE_DIR: path.join(tempRoot, 'evidence'),
    E2E_PORT: String(new URL(baseUrl).port || R05_BASE_PORT),
    E2E_BASE_URL: baseUrl,
    E2E_LECTURER_EMAIL: R05_LECTURER.email,
    E2E_LECTURER_PASSWORD: R05_LECTURER.password,
    BOOTSTRAP_LECTURER_EMAIL: R05_LECTURER.email,
    BOOTSTRAP_LECTURER_PASSWORD: R05_LECTURER.password,
    BOOTSTRAP_LECTURER_NAME: R05_LECTURER.name,
  };
}

export function sanitizedEnvironmentSummary(label: R05Label, baseUrl: string) {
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
    temporaryEvidenceDir: path.join(R05_TEMP_ROOT, label, 'evidence'),
  };
}

export async function withAdminSql<T>(
  databaseName: string,
  fn: (sql: SQL) => Promise<T>,
): Promise<T> {
  if (databaseName !== 'postgres') assertR0DatabaseName(databaseName);
  const sql = new SQL(r05DatabaseUrl(databaseName), { max: 1 });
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
  maintenanceStatsSql ??= new SQL(r05DatabaseUrl('postgres'), { max: 1 });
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

export const R05_FIXED_DATE = {
  fromDate: '2026-12-01',
  toDate: '2026-12-31',
} as const;
