import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import net from 'node:net';
import { assertIsolatedTestDatabase } from '../../scripts/database/guard';
import { problemSchema } from '../../src/contracts/dto';
import { closeAuthDatabase } from '../../src/infrastructure/auth/database';
import { resetMailerForTests } from '../../src/infrastructure/email';
import {
  closeHealthDatabaseForTests,
  resetHealthCapabilityCacheForTests,
} from '../../src/app/api/health/_lib/capabilities';
import * as readyRoute from '../../src/app/api/health/ready/route';

const SMTP_KEYS = [
  'SMTP_HOST',
  'SMTP_PORT',
  'SMTP_SECURE',
  'SMTP_USER',
  'SMTP_PASSWORD',
  'EMAIL_FROM_NAME',
  'EMAIL_FROM_ADDRESS',
] as const;

const ENV_KEYS = [
  'DATABASE_URL',
  'ISERVE_REQUIRED_CAPABILITIES',
  'ASSET_STORAGE_DRIVER',
  'S3_ENDPOINT',
  'ENABLE_QUEUE_DISPATCH',
  ...SMTP_KEYS,
] as const;

type EnvKey = (typeof ENV_KEYS)[number];

const saved = new Map<EnvKey, string | undefined>();
const testDatabaseUrl = process.env.TEST_DATABASE_URL;
const databaseUrl = process.env.DATABASE_URL;
if (!testDatabaseUrl) throw new Error('TEST_DATABASE_URL is required');
if (!databaseUrl) throw new Error('DATABASE_URL is required');
assertIsolatedTestDatabase(testDatabaseUrl, databaseUrl);

let blackhole: net.Server | null = null;
const blackholeSockets: net.Socket[] = [];

function rememberEnvironment(): void {
  for (const key of ENV_KEYS) saved.set(key, process.env[key]);
}

function restoreEnvironment(): void {
  for (const key of ENV_KEYS) {
    const value = saved.get(key);
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
}

function disableSmtp(): void {
  for (const key of SMTP_KEYS) delete process.env[key];
}

function useTestDatabase(): void {
  process.env.DATABASE_URL = testDatabaseUrl;
}

async function getReady(
  headers: Record<string, string> = {},
): Promise<Response> {
  return readyRoute.GET(
    new Request('http://localhost/api/health/ready', {
      method: 'GET',
      headers,
    }),
  );
}

async function startBlackhole(): Promise<number> {
  blackhole = net.createServer((socket) => {
    // Accept the connection and never answer, so the probe must abort itself.
    blackholeSockets.push(socket);
  });
  await new Promise<void>((resolve) =>
    blackhole?.listen(0, '127.0.0.1', resolve),
  );
  const address = blackhole.address();
  if (address === null || typeof address === 'string') {
    throw new Error('blackhole server has no TCP port');
  }
  return address.port;
}

beforeAll(async () => {
  rememberEnvironment();
  // Deterministic baseline: database only, mock storage, no SMTP.
  process.env.ASSET_STORAGE_DRIVER = 'mock';
  delete process.env.ISERVE_REQUIRED_CAPABILITIES;
  delete process.env.ENABLE_QUEUE_DISPATCH;
  disableSmtp();
  useTestDatabase();
  resetMailerForTests();
  resetHealthCapabilityCacheForTests();
  await closeAuthDatabase();
});

afterAll(async () => {
  if (blackhole) {
    // Probes abort themselves, but their abandoned sockets stay open until the
    // transport timeout; destroy them so the suite can exit promptly.
    for (const socket of blackholeSockets) socket.destroy();
    blackholeSockets.length = 0;
    await new Promise<void>((resolve) => blackhole?.close(() => resolve()));
    blackhole = null;
  }
  await closeAuthDatabase();
  await closeHealthDatabaseForTests();
  restoreEnvironment();
  resetMailerForTests();
  resetHealthCapabilityCacheForTests();
});

describe('readiness', () => {
  test('answers 200 only when the required database is reachable', async () => {
    useTestDatabase();
    process.env.ASSET_STORAGE_DRIVER = 'mock';
    delete process.env.ISERVE_REQUIRED_CAPABILITIES;
    resetHealthCapabilityCacheForTests();
    await closeAuthDatabase();

    const response = await getReady({ 'x-request-id': 'ready-ok' });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: 'ok' });
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(response.headers.get('x-request-id')).toBe('ready-ok');
  });

  test('answers a generic 503 when the database is unreachable', async () => {
    await closeAuthDatabase();
    process.env.DATABASE_URL =
      'postgresql://iserve:super-secret-value@127.0.0.1:1/iserve_qa_test';
    resetHealthCapabilityCacheForTests();

    const response = await getReady({ 'x-request-id': 'ready-down' });
    expect(response.status).toBe(503);
    expect(response.headers.get('content-type')).toStartWith(
      'application/problem+json',
    );
    expect(response.headers.get('x-request-id')).toBe('ready-down');

    const raw = await response.text();
    const problem = problemSchema.parse(JSON.parse(raw));
    expect(problem.status).toBe(503);
    expect(problem.code).toBe('TECHNICAL_FAILURE');
    expect(problem.requestId).toBe('ready-down');

    for (const secret of [
      'super-secret-value',
      'iserve_qa_test',
      '127.0.0.1',
      'postgresql',
      'ECONNREFUSED',
      'connect',
    ]) {
      expect(raw.toLowerCase()).not.toContain(secret.toLowerCase());
    }

    await closeAuthDatabase();
    useTestDatabase();
    resetHealthCapabilityCacheForTests();
  });

  test('fails when email is required but SMTP is absent', async () => {
    disableSmtp();
    process.env.ISERVE_REQUIRED_CAPABILITIES = 'email';
    resetMailerForTests();
    resetHealthCapabilityCacheForTests();

    const response = await getReady();
    expect(response.status).toBe(503);
  });

  test('stays ready when SMTP is absent but email is not required', async () => {
    disableSmtp();
    delete process.env.ISERVE_REQUIRED_CAPABILITIES;
    resetMailerForTests();
    resetHealthCapabilityCacheForTests();

    const response = await getReady();
    expect(response.status).toBe(200);
  });

  test('refuses to treat mock storage as a required production capability', async () => {
    process.env.ASSET_STORAGE_DRIVER = 'mock';
    process.env.ISERVE_REQUIRED_CAPABILITIES = 'storage';
    resetHealthCapabilityCacheForTests();

    const response = await getReady();
    expect(response.status).toBe(503);
  });

  test('fails required storage when the S3 endpoint is unreachable', async () => {
    process.env.ASSET_STORAGE_DRIVER = 's3';
    process.env.S3_ENDPOINT = 'http://127.0.0.1:1';
    process.env.ISERVE_REQUIRED_CAPABILITIES = 'storage';
    resetHealthCapabilityCacheForTests();

    const response = await getReady();
    expect(response.status).toBe(503);

    process.env.ASSET_STORAGE_DRIVER = 'mock';
    delete process.env.ISERVE_REQUIRED_CAPABILITIES;
    resetHealthCapabilityCacheForTests();
  });

  test('bounds a hanging S3 probe instead of holding the request open', async () => {
    const port = await startBlackhole();
    process.env.ASSET_STORAGE_DRIVER = 's3';
    process.env.S3_ENDPOINT = `http://127.0.0.1:${port}`;
    process.env.ISERVE_REQUIRED_CAPABILITIES = 'storage';
    resetHealthCapabilityCacheForTests();

    const startedAt = Date.now();
    const response = await getReady();
    const elapsed = Date.now() - startedAt;

    expect(response.status).toBe(503);
    expect(elapsed).toBeLessThan(5000);

    process.env.ASSET_STORAGE_DRIVER = 'mock';
    delete process.env.ISERVE_REQUIRED_CAPABILITIES;
    resetHealthCapabilityCacheForTests();
  });

  test('fails when queue is required but dispatch is disabled', async () => {
    delete process.env.ENABLE_QUEUE_DISPATCH;
    process.env.ISERVE_REQUIRED_CAPABILITIES = 'queue';
    resetHealthCapabilityCacheForTests();

    const response = await getReady();
    expect(response.status).toBe(503);
  });
});
