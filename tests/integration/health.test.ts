import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { GET as liveness } from '../../src/app/api/health/route';
import { GET as readiness } from '../../src/app/api/health/ready/route';
import { healthSchema } from '../../src/contracts/dto/health';
import { problemSchema } from '../../src/contracts/dto/problem';
import { qaDatabaseUrl } from './helpers';

const ORIGINAL_DATABASE_URL = process.env.DATABASE_URL;
const ORIGINAL_LOG_LEVEL = process.env.LOG_LEVEL;

function request(headers: Record<string, string> = {}): Request {
  return new Request('http://127.0.0.1/api/health', { headers });
}

beforeEach(() => {
  process.env.LOG_LEVEL = 'silent';
});

afterEach(() => {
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
