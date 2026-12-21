import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { GET as liveness } from '../../src/app/api/health/route';
import { GET as readiness } from '../../src/app/api/health/ready/route';
import {
  closeHealthDatabaseForTests,
  resetHealthCapabilityCacheForTests,
} from '../../src/app/api/health/_lib/capabilities';
import { healthSchema } from '../../src/contracts/dto/health';
import { problemSchema } from '../../src/contracts/dto/problem';
import { resetMailerForTests } from '../../src/infrastructure/email';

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
