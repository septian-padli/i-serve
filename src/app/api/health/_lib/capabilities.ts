import { timingSafeEqual } from 'node:crypto';
import { HeadBucketCommand, S3Client } from '@aws-sdk/client-s3';
import {
  getAssetStorageEnvironment,
  getServerEnvironment,
  type AssetStorageEnvironment,
} from '@/infrastructure/config/env';
import { getAuthSql } from '@/infrastructure/auth/database';
import {
  createDatabaseClient,
  type DatabaseClient,
} from '@/infrastructure/database/client';
import {
  probeEmailCapability,
  resolveEmailCapability,
} from '@/infrastructure/email';
import { getAiProviderModes } from '@/infrastructure/ai/runtime';

/**
 * Capability vocabulary shared by the readiness gate and the internal report.
 *
 * `mock` and `disabled` are configuration facts, never claims of production
 * health: only `healthy` satisfies a required capability.
 */
export type CapabilityState =
  | 'healthy'
  | 'unavailable'
  | 'degraded'
  | 'not_configured'
  | 'misconfigured'
  | 'disabled'
  | 'mock'
  | 'unknown';

export type CapabilityName =
  'database' | 'storage' | 'email' | 'queue' | 'realtime' | 'worker' | 'ai';

export interface CapabilityEntry {
  state: CapabilityState;
  required: boolean;
}

export interface CapabilityDocument {
  status: 'ok' | 'degraded';
  capabilities: Record<CapabilityName, CapabilityEntry>;
  /** Per-capability effective provider modes when configuration parses. */
  aiModes?: Record<'live' | 'evaluator' | 'speech' | 'tts', 'mock' | 'real'>;
}

const DATABASE_TIMEOUT_MS = 2000;
const STORAGE_TIMEOUT_MS = 1500;
const EMAIL_TIMEOUT_MS = 2000;
const QUEUE_TIMEOUT_MS = 1000;
const OVERALL_TIMEOUT_MS = 3000;
const CACHE_TTL_MS = 5000;

/**
 * Queue names owned by `src/infrastructure/queue/boss.ts`.
 *
 * Duplicated on purpose: importing that module loads pg-boss, and readiness
 * must stay a cheap catalog read that never boots a boss.
 */
const QUEUE_NAMES = [
  'assess-conversation',
  'assess-activity',
  'assess-vocab',
  'cleanup-evidence',
  'recompute-statistics',
] as const;

/** Environment values that change what the probes would do. */
const SIGNATURE_KEYS = [
  'DATABASE_URL',
  'ISERVE_REQUIRED_CAPABILITIES',
  'ASSET_STORAGE_DRIVER',
  'ENABLE_QUEUE_DISPATCH',
  'S3_ENDPOINT',
  'S3_REGION',
  'S3_BUCKET',
  'S3_ACCESS_KEY_ID',
  'S3_SECRET_ACCESS_KEY',
  'S3_FORCE_PATH_STYLE',
  'SMTP_HOST',
  'SMTP_PORT',
  'SMTP_SECURE',
  'SMTP_USER',
  'SMTP_PASSWORD',
  'EMAIL_FROM_NAME',
  'EMAIL_FROM_ADDRESS',
] as const;

interface ProbeStates {
  database: CapabilityState;
  storage: CapabilityState;
  email: CapabilityState;
  queue: CapabilityState;
}

interface CacheEntry {
  expiresAt: number;
  key: string;
  states: ProbeStates;
}

let readinessCache: CacheEntry | null = null;
let capabilitiesCache: CacheEntry | null = null;
let databaseProbe: { url: string; client: DatabaseClient } | null = null;

/** Test-only: clears both bounded probe caches. */
export function resetHealthCapabilityCacheForTests(): void {
  readinessCache = null;
  capabilitiesCache = null;
}

/** Test-only: closes the dedicated probe pool. */
export async function closeHealthDatabaseForTests(): Promise<void> {
  const probe = databaseProbe;
  databaseProbe = null;
  await probe?.client.close().catch(() => undefined);
}

function environmentSignature(): string {
  return SIGNATURE_KEYS.map((key) => `${key}=${process.env[key] ?? ''}`).join(
    '\n',
  );
}

function withTimeout<T>(work: Promise<T>, timeoutMs: number): Promise<T> {
  const { promise, resolve, reject } = Promise.withResolvers<T>();
  const timer = setTimeout(() => {
    reject(new Error('Capability probe timed out'));
  }, timeoutMs);
  work.then(
    (value) => {
      clearTimeout(timer);
      resolve(value);
    },
    (error: unknown) => {
      clearTimeout(timer);
      reject(error);
    },
  );
  return promise;
}

/**
 * Capabilities that must be healthy for this environment.
 *
 * `database` is unconditional. `storage` is implied by an S3 driver, because
 * that configuration claims a real object store. `queue` is implied by queue
 * dispatch. Email stays opt-in: a pilot without SMTP is still healthy.
 */
export function requiredCapabilities(): Set<CapabilityName> {
  const required = new Set<CapabilityName>(['database']);

  let configured = '';
  try {
    configured = getServerEnvironment().ISERVE_REQUIRED_CAPABILITIES;
  } catch {
    configured = '';
  }
  for (const token of configured.split(',')) {
    const name = token.trim().toLowerCase();
    if (
      name === 'database' ||
      name === 'storage' ||
      name === 'email' ||
      name === 'queue'
    ) {
      required.add(name);
    }
  }

  try {
    if (getAssetStorageEnvironment().driver === 's3') required.add('storage');
  } catch {
    // An S3 environment that cannot even be parsed is still a storage claim.
    required.add('storage');
  }

  if (process.env.ENABLE_QUEUE_DISPATCH === 'true') required.add('queue');
  return required;
}

/** Constant-time comparison against `HEALTH_INTERNAL_TOKEN`, bounded by policy. */
export function checkHealthToken(
  provided: string | null,
): 'unset' | 'unauthorized' | 'authorized' {
  let expected = '';
  try {
    expected = getServerEnvironment().HEALTH_INTERNAL_TOKEN;
  } catch {
    expected = '';
  }
  if (expected === '') return 'unset';
  if (provided === null) return 'unauthorized';

  const actual = Buffer.from(provided);
  const wanted = Buffer.from(expected);
  if (actual.length !== wanted.length) return 'unauthorized';
  return timingSafeEqual(actual, wanted) ? 'authorized' : 'unauthorized';
}

async function probeDatabase(): Promise<CapabilityState> {
  let url: string;
  try {
    url = getServerEnvironment().DATABASE_URL;
  } catch {
    return 'unavailable';
  }

  try {
    if (databaseProbe?.url !== url) {
      await closeHealthDatabaseForTests();
      databaseProbe = { url, client: createDatabaseClient(url) };
    }
    await withTimeout(
      databaseProbe.client.sql`SELECT 1 AS ready`,
      DATABASE_TIMEOUT_MS,
    );
    return 'healthy';
  } catch {
    return 'unavailable';
  }
}

async function probeStorage(): Promise<CapabilityState> {
  let environment: AssetStorageEnvironment;
  try {
    environment = getAssetStorageEnvironment();
  } catch {
    return 'not_configured';
  }
  if (environment.driver === 'mock') return 'mock';

  const client = new S3Client({
    endpoint: environment.endpoint,
    region: environment.region,
    forcePathStyle: environment.forcePathStyle,
    credentials: {
      accessKeyId: environment.accessKeyId,
      secretAccessKey: environment.secretAccessKey,
    },
    requestHandler: {
      connectionTimeout: STORAGE_TIMEOUT_MS,
      requestTimeout: STORAGE_TIMEOUT_MS,
    },
  });
  try {
    // HeadBucket is non-destructive and only proves the bucket is reachable.
    await client.send(new HeadBucketCommand({ Bucket: environment.bucket }), {
      abortSignal: AbortSignal.timeout(STORAGE_TIMEOUT_MS),
    });
    return 'healthy';
  } catch {
    return 'unavailable';
  } finally {
    client.destroy();
  }
}

async function probeEmail(verify: boolean): Promise<CapabilityState> {
  const { state } = resolveEmailCapability();
  if (state !== 'healthy' || !verify) return state;
  return probeEmailCapability(EMAIL_TIMEOUT_MS);
}

async function probeQueue(): Promise<CapabilityState> {
  if (process.env.ENABLE_QUEUE_DISPATCH !== 'true') return 'disabled';
  try {
    const sql = getAuthSql();
    const [schema] = await withTimeout(
      sql`SELECT to_regclass('pgboss.version') IS NOT NULL AS present`,
      QUEUE_TIMEOUT_MS,
    );
    if (!schema?.present) return 'unavailable';

    const rows = await withTimeout(
      sql`SELECT name FROM pgboss.queue`,
      QUEUE_TIMEOUT_MS,
    );
    const present = new Set(
      rows.map((row: { name: string }) => String(row.name)),
    );
    return QUEUE_NAMES.every((name) => present.has(name))
      ? 'healthy'
      : 'degraded';
  } catch {
    return 'unavailable';
  }
}

function isFresh(
  entry: CacheEntry | null,
  key: string,
  now: number,
): entry is CacheEntry {
  return entry !== null && entry.key === key && entry.expiresAt > now;
}

async function readinessStates(
  required: Set<CapabilityName>,
): Promise<ProbeStates> {
  const key = `${[...required].sort().join(',')}::${environmentSignature()}`;
  const now = Date.now();
  if (isFresh(readinessCache, key, now)) return readinessCache.states;

  const [database, storage, email, queue] = await Promise.all([
    probeDatabase(),
    required.has('storage')
      ? probeStorage()
      : Promise.resolve<CapabilityState>('disabled'),
    probeEmail(required.has('email')),
    required.has('queue')
      ? probeQueue()
      : Promise.resolve<CapabilityState>('disabled'),
  ]);
  const states: ProbeStates = { database, storage, email, queue };
  readinessCache = { expiresAt: now + CACHE_TTL_MS, key, states };
  return states;
}

async function allStates(): Promise<ProbeStates> {
  const key = `all::${environmentSignature()}`;
  const now = Date.now();
  if (isFresh(capabilitiesCache, key, now)) return capabilitiesCache.states;

  const [database, storage, email, queue] = await Promise.all([
    probeDatabase(),
    probeStorage(),
    probeEmail(true),
    probeQueue(),
  ]);
  const states: ProbeStates = { database, storage, email, queue };
  capabilitiesCache = { expiresAt: now + CACHE_TTL_MS, key, states };
  return states;
}

function healthyFor(name: CapabilityName, states: ProbeStates): boolean {
  if (name === 'database') return states.database === 'healthy';
  if (name === 'storage') return states.storage === 'healthy';
  if (name === 'email') return states.email === 'healthy';
  if (name === 'queue') return states.queue === 'healthy';
  return true;
}

/**
 * Readiness outcome for the configured required capabilities.
 *
 * Returns false on any probe failure, timeout or internal error; the caller
 * answers one generic 503 so no provider, host or driver detail escapes.
 */
export async function isReady(): Promise<boolean> {
  try {
    const required = requiredCapabilities();
    const states = await withTimeout(
      readinessStates(required),
      OVERALL_TIMEOUT_MS,
    );
    return [...required].every((name) => healthyFor(name, states));
  } catch {
    return false;
  }
}

/**
 * Reports the configured AI provider matrix without probing providers. A
 * mixed real/mock matrix is `degraded` because some activity results would be
 * synthetic; invalid configuration is `misconfigured`, never `mock`.
 */
function aiCapabilityState(): CapabilityState {
  try {
    const modes = Object.values(getAiProviderModes());
    if (modes.every((mode) => mode === 'mock')) return 'mock';
    if (modes.every((mode) => mode === 'real')) return 'unknown';
    return 'degraded';
  } catch {
    return 'misconfigured';
  }
}

/**
 * Structured capability report for the internal endpoint.
 *
 * Realtime and worker stay `unknown`: a configuration read cannot prove a
 * separate process is alive, so the report never claims it. AI reports the
 * configured provider mode: `mock` when every capability is synthetic,
 * `degraded` for a mixed matrix and `unknown` when real providers are selected
 * but have not been probed.
 */
export async function capabilityDocument(): Promise<CapabilityDocument> {
  const required = requiredCapabilities();
  const states = await withTimeout(allStates(), OVERALL_TIMEOUT_MS);

  const capabilities: Record<CapabilityName, CapabilityEntry> = {
    database: { state: states.database, required: required.has('database') },
    storage: { state: states.storage, required: required.has('storage') },
    email: { state: states.email, required: required.has('email') },
    queue: { state: states.queue, required: required.has('queue') },
    realtime: { state: 'unknown', required: false },
    worker: { state: 'unknown', required: false },
    ai: { state: aiCapabilityState(), required: false },
  };

  let aiModes: CapabilityDocument['aiModes'];
  try {
    aiModes = getAiProviderModes();
  } catch {
    aiModes = undefined;
  }
  return {
    status: [...required].every((name) => healthyFor(name, states))
      ? 'ok'
      : 'degraded',
    capabilities,
    ...(aiModes ? { aiModes } : {}),
  };
}
