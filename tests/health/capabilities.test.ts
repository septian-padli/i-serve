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
import * as capabilitiesRoute from '../../src/app/api/health/capabilities/route';

const TOKEN = 'health-probe-token-1234567890';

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
  'HEALTH_INTERNAL_TOKEN',
  'ISERVE_REQUIRED_CAPABILITIES',
  'ASSET_STORAGE_DRIVER',
  'S3_ENDPOINT',
  'S3_REGION',
  'S3_BUCKET',
  'S3_ACCESS_KEY_ID',
  'S3_SECRET_ACCESS_KEY',
  'S3_FORCE_PATH_STYLE',
  'ENABLE_QUEUE_DISPATCH',
  ...SMTP_KEYS,
] as const;

type EnvKey = (typeof ENV_KEYS)[number];

const saved = new Map<EnvKey, string | undefined>();
const testDatabaseUrl = process.env.TEST_DATABASE_URL;
if (!testDatabaseUrl) throw new Error('TEST_DATABASE_URL is required');
assertIsolatedTestDatabase(testDatabaseUrl, process.env.DATABASE_URL);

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

function callCapabilities(token: string | null): Promise<Response> {
  return capabilitiesRoute.GET(
    new Request('http://localhost/api/health/capabilities', {
      method: 'GET',
      headers: token === null ? {} : { 'x-iserve-health-token': token },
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
  process.env.DATABASE_URL = testDatabaseUrl;
  process.env.HEALTH_INTERNAL_TOKEN = TOKEN;
  process.env.ASSET_STORAGE_DRIVER = 'mock';
  delete process.env.ISERVE_REQUIRED_CAPABILITIES;
  delete process.env.ENABLE_QUEUE_DISPATCH;
  disableSmtp();
  resetHealthCapabilityCacheForTests();
  resetMailerForTests();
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
  resetMailerForTests();
  await closeAuthDatabase();
  await closeHealthDatabaseForTests();
  restoreEnvironment();
  resetHealthCapabilityCacheForTests();
});

describe('capability report', () => {
  test('is hidden entirely while HEALTH_INTERNAL_TOKEN is unset', async () => {
    delete process.env.HEALTH_INTERNAL_TOKEN;
    const response = await callCapabilities(TOKEN);
    expect(response.status).toBe(404);
    expect(problemSchema.parse(await response.json()).code).toBe(
      'RESOURCE_NOT_FOUND',
    );
    process.env.HEALTH_INTERNAL_TOKEN = TOKEN;
  });

  test('rejects a missing or wrong token with 401', async () => {
    process.env.HEALTH_INTERNAL_TOKEN = TOKEN;
    const missing = await callCapabilities(null);
    expect(missing.status).toBe(401);
    expect(problemSchema.parse(await missing.json()).code).toBe(
      'UNAUTHENTICATED',
    );

    const wrong = await callCapabilities('not-the-token');
    expect(wrong.status).toBe(401);
    expect(problemSchema.parse(await wrong.json()).code).toBe(
      'UNAUTHENTICATED',
    );
  });

  test('reports config-only states without claiming unverified health', async () => {
    process.env.DATABASE_URL = testDatabaseUrl;
    process.env.HEALTH_INTERNAL_TOKEN = TOKEN;
    process.env.ASSET_STORAGE_DRIVER = 'mock';
    delete process.env.ISERVE_REQUIRED_CAPABILITIES;
    delete process.env.ENABLE_QUEUE_DISPATCH;
    disableSmtp();
    resetMailerForTests();
    resetHealthCapabilityCacheForTests();

    const response = await callCapabilities(TOKEN);
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    const document = (await response.json()) as {
      status: string;
      capabilities: Record<string, { state: string; required: boolean }>;
      aiModes?: Record<string, string>;
    };

    expect(document.status).toBe('ok');
    expect(document.capabilities.database).toEqual({
      state: 'healthy',
      required: true,
    });
    expect(document.capabilities.storage).toEqual({
      state: 'mock',
      required: false,
    });
    expect(document.capabilities.email).toEqual({
      state: 'not_configured',
      required: false,
    });
    expect(document.capabilities.queue).toEqual({
      state: 'disabled',
      required: false,
    });
    expect(document.capabilities.realtime.state).toBe('unknown');
    expect(document.capabilities.worker.state).toBe('unknown');
    expect(document.capabilities.ai.state).toBe('mock');
    expect(document.aiModes).toEqual({
      live: 'mock',
      evaluator: 'mock',
      speech: 'mock',
      tts: 'mock',
    });
  });

  test('reports misconfigured email when SMTP is only partially set', async () => {
    disableSmtp();
    process.env.SMTP_HOST = 'smtp.example.test';
    resetMailerForTests();
    resetHealthCapabilityCacheForTests();

    const response = await callCapabilities(TOKEN);
    expect(response.status).toBe(200);
    const document = (await response.json()) as {
      capabilities: { email: { state: string } };
    };
    expect(document.capabilities.email.state).toBe('misconfigured');
  });

  test('probes S3 storage and reports it unavailable when unreachable', async () => {
    // A complete synthetic configuration is required: an incomplete one is a
    // configuration failure, not an unreachable bucket.
    process.env.ASSET_STORAGE_DRIVER = 's3';
    process.env.S3_ENDPOINT = 'http://127.0.0.1:1';
    process.env.S3_REGION = 'garage';
    process.env.S3_BUCKET = 'health-probe';
    process.env.S3_ACCESS_KEY_ID = 'probe';
    process.env.S3_SECRET_ACCESS_KEY = 'probe-secret';
    process.env.S3_FORCE_PATH_STYLE = 'true';
    resetHealthCapabilityCacheForTests();

    const response = await callCapabilities(TOKEN);
    expect(response.status).toBe(200);
    const document = (await response.json()) as {
      capabilities: { storage: { state: string } };
    };
    expect(document.capabilities.storage.state).toBe('unavailable');

    process.env.ASSET_STORAGE_DRIVER = 'mock';
    resetHealthCapabilityCacheForTests();
  });

  test('bounds a hanging SMTP handshake and reports it unavailable', async () => {
    const port = await startBlackhole();
    process.env.SMTP_HOST = '127.0.0.1';
    process.env.SMTP_PORT = String(port);
    process.env.SMTP_SECURE = 'false';
    process.env.SMTP_USER = 'probe';
    process.env.SMTP_PASSWORD = 'probe';
    process.env.EMAIL_FROM_NAME = 'Probe';
    process.env.EMAIL_FROM_ADDRESS = 'probe@example.test';
    resetMailerForTests();
    resetHealthCapabilityCacheForTests();

    const startedAt = Date.now();
    const response = await callCapabilities(TOKEN);
    const elapsed = Date.now() - startedAt;

    expect(response.status).toBe(200);
    const document = (await response.json()) as {
      capabilities: { email: { state: string } };
    };
    expect(document.capabilities.email.state).toBe('unavailable');
    expect(elapsed).toBeLessThan(5000);

    disableSmtp();
    resetMailerForTests();
    resetHealthCapabilityCacheForTests();
  });

  test('evaluates queue dispatch instead of reporting it disabled', async () => {
    process.env.ENABLE_QUEUE_DISPATCH = 'true';
    resetHealthCapabilityCacheForTests();

    const response = await callCapabilities(TOKEN);
    expect(response.status).toBe(200);
    const document = (await response.json()) as {
      capabilities: { queue: { state: string } };
    };
    expect(document.capabilities.queue.state).not.toBe('disabled');

    delete process.env.ENABLE_QUEUE_DISPATCH;
    resetHealthCapabilityCacheForTests();
  });
});
