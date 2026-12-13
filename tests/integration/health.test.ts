import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { GET as capabilities } from '../../src/app/api/health/capabilities/route';
import { GET as liveness } from '../../src/app/api/health/route';
import { GET as readiness } from '../../src/app/api/health/ready/route';
import {
  closeHealthDatabaseForTests,
  resetHealthCapabilityCacheForTests,
} from '../../src/app/api/health/_lib/capabilities';
import { healthSchema } from '../../src/contracts/dto/health';
import { problemSchema } from '../../src/contracts/dto/problem';
import { resetMailerForTests } from '../../src/infrastructure/email';
import { qaDatabaseUrl } from './helpers';

const ORIGINAL_DATABASE_URL = process.env.DATABASE_URL;
const ORIGINAL_LOG_LEVEL = process.env.LOG_LEVEL;
const ORIGINAL_HEALTH_TOKEN = process.env.HEALTH_INTERNAL_TOKEN;
const ORIGINAL_STORAGE_DRIVER = process.env.ASSET_STORAGE_DRIVER;
const ORIGINAL_SMTP_HOST = process.env.SMTP_HOST;
const ORIGINAL_SMTP_USER = process.env.SMTP_USER;
const ORIGINAL_SMTP_PASSWORD = process.env.SMTP_PASSWORD;
const ORIGINAL_FROM_NAME = process.env.EMAIL_FROM_NAME;
const ORIGINAL_FROM_ADDRESS = process.env.EMAIL_FROM_ADDRESS;

function restore(
  key:
    | 'HEALTH_INTERNAL_TOKEN'
    | 'ASSET_STORAGE_DRIVER'
    | 'SMTP_HOST'
    | 'SMTP_USER'
    | 'SMTP_PASSWORD'
    | 'EMAIL_FROM_NAME'
    | 'EMAIL_FROM_ADDRESS',
  value: string | undefined,
): void {
  if (value === undefined) delete process.env[key];
  else process.env[key] = value;
}

function request(headers: Record<string, string> = {}): Request {
  return new Request('http://127.0.0.1/api/health', { headers });
}

beforeEach(() => {
  process.env.LOG_LEVEL = 'silent';
});

afterEach(async () => {
  if (ORIGINAL_DATABASE_URL === undefined) {
    delete process.env.DATABASE_URL;
  } else {
    process.env.DATABASE_URL = ORIGINAL_DATABASE_URL;
  }
  if (ORIGINAL_LOG_LEVEL === undefined) {
    delete process.env.LOG_LEVEL;
  } else {
    process.env.LOG_LEVEL = ORIGINAL_LOG_LEVEL;
  }
  restore('HEALTH_INTERNAL_TOKEN', ORIGINAL_HEALTH_TOKEN);
  restore('ASSET_STORAGE_DRIVER', ORIGINAL_STORAGE_DRIVER);
  restore('SMTP_HOST', ORIGINAL_SMTP_HOST);
  restore('SMTP_USER', ORIGINAL_SMTP_USER);
  restore('SMTP_PASSWORD', ORIGINAL_SMTP_PASSWORD);
  restore('EMAIL_FROM_NAME', ORIGINAL_FROM_NAME);
  restore('EMAIL_FROM_ADDRESS', ORIGINAL_FROM_ADDRESS);
  resetMailerForTests();
  resetHealthCapabilityCacheForTests();
  await closeHealthDatabaseForTests();
});

describe('GET /api/health', () => {
  test('reports liveness without database or auth configuration', async () => {
    delete process.env.DATABASE_URL;

    const response = liveness(request());
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(healthSchema.parse(await response.json())).toEqual({ status: 'ok' });
  });

  test('echoes a well-formed correlation id and generates one otherwise', async () => {
    const echoed = liveness(request({ 'x-request-id': 'req-abc_123' }));
    expect(echoed.headers.get('x-request-id')).toBe('req-abc_123');

    const generated = liveness(request({ 'x-request-id': 'x'.repeat(129) }));
    const generatedId = generated.headers.get('x-request-id');
    expect(generatedId).not.toBe('x'.repeat(129));
    expect(generatedId).toMatch(/^[0-9a-f-]{36}$/);
  });
});

describe('GET /api/health/ready', () => {
  test('reports ready against the real isolated database', async () => {
    process.env.DATABASE_URL = qaDatabaseUrl();

    const response = await readiness(request({ 'x-request-id': 'ready-ok' }));
    expect(response.status).toBe(200);
    expect(response.headers.get('x-request-id')).toBe('ready-ok');
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(healthSchema.parse(await response.json())).toEqual({ status: 'ok' });
  });

  test('returns RFC 9457 unavailability when the database is unreachable', async () => {
    process.env.DATABASE_URL =
      'postgresql://iserve:super-secret-value@127.0.0.1:1/iserve_qa_test';

    const response = await readiness(request({ 'x-request-id': 'ready-down' }));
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
      '127.0.0.1',
      'postgresql',
      'iserve_qa_test',
      'ECONNREFUSED',
      'connect',
    ]) {
      expect(raw.toLowerCase()).not.toContain(secret.toLowerCase());
    }
  });

  test('returns unavailability when DATABASE_URL is absent', async () => {
    delete process.env.DATABASE_URL;

    const response = await readiness(request());
    expect(response.status).toBe(503);
    expect(problemSchema.parse(await response.json()).code).toBe(
      'TECHNICAL_FAILURE',
    );
  });

  test('returns unavailability for a non-PostgreSQL URL without echoing it', async () => {
    process.env.DATABASE_URL =
      'mysql://iserve:secret@127.0.0.1:3306/iserve_qa_test';

    const response = await readiness(request());
    const raw = await response.text();
    expect(response.status).toBe(503);
    expect(raw).not.toContain('mysql');
    expect(raw).not.toContain('secret');
  });
});

describe('GET /api/health/capabilities', () => {
  test('is hidden while HEALTH_INTERNAL_TOKEN is unset', async () => {
    delete process.env.HEALTH_INTERNAL_TOKEN;
    const response = await capabilities(request());
    expect(response.status).toBe(404);
    expect(problemSchema.parse(await response.json()).code).toBe(
      'RESOURCE_NOT_FOUND',
    );
  });

  test('rejects a wrong token without probing anything', async () => {
    process.env.HEALTH_INTERNAL_TOKEN = 'integration-health-token';
    const response = await capabilities(
      request({ 'x-iserve-health-token': 'wrong-token' }),
    );
    expect(response.status).toBe(401);
    expect(problemSchema.parse(await response.json()).code).toBe(
      'UNAUTHENTICATED',
    );
  });

  test('reports the isolated database and honest config-only states', async () => {
    process.env.HEALTH_INTERNAL_TOKEN = 'integration-health-token';
    process.env.DATABASE_URL = qaDatabaseUrl();
    process.env.ASSET_STORAGE_DRIVER = 'mock';
    delete process.env.SMTP_HOST;
    delete process.env.SMTP_USER;
    delete process.env.SMTP_PASSWORD;
    delete process.env.EMAIL_FROM_NAME;
    delete process.env.EMAIL_FROM_ADDRESS;
    resetMailerForTests();
    resetHealthCapabilityCacheForTests();

    const response = await capabilities(
      request({ 'x-iserve-health-token': 'integration-health-token' }),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    const document = (await response.json()) as {
      status: string;
      capabilities: Record<string, { state: string; required: boolean }>;
    };
    expect(document.status).toBe('ok');
    expect(document.capabilities.database.state).toBe('healthy');
    expect(document.capabilities.storage.state).toBe('mock');
    expect(document.capabilities.email.state).toBe('not_configured');
    expect(document.capabilities.realtime.state).toBe('unknown');
    expect(document.capabilities.worker.state).toBe('unknown');
  });
});
