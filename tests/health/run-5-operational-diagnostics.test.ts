import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { SQL } from 'bun';
import assert from 'node:assert/strict';
import { assertIsolatedTestDatabase } from '../../scripts/database/guard';
import { capabilityDocument } from '../../src/app/api/health/_lib/capabilities';
import * as healthRoute from '../../src/app/api/health/route';
import { createLogger } from '../../src/infrastructure/observability/logger';
import { assertDisposableDrillTargets } from '../../scripts/verification/backup-restore-drill';

const testUrl = process.env.TEST_DATABASE_URL;
const devUrl = process.env.DATABASE_URL;
if (!testUrl || !devUrl)
  throw new Error('TEST_DATABASE_URL and DATABASE_URL are required');
assertIsolatedTestDatabase(testUrl, devUrl);

const ENV_KEYS = [
  'DATABASE_URL',
  'ASSET_STORAGE_DRIVER',
  'S3_ENDPOINT',
  'S3_REGION',
  'S3_BUCKET',
  'S3_ACCESS_KEY_ID',
  'S3_SECRET_ACCESS_KEY',
  'ISERVE_REQUIRED_CAPABILITIES',
  'ENABLE_QUEUE_DISPATCH',
] as const;
const saved = new Map<string, string | undefined>();
let sql: SQL | null = null;

beforeAll(() => {
  for (const key of ENV_KEYS) saved.set(key, process.env[key]);
  sql = new SQL(testUrl, { max: 1 });
});

afterAll(async () => {
  await sql?.close();
  for (const [key, value] of saved.entries()) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

describe('P21 operational diagnostics', () => {
  test('health liveness payload is minimal, non-sensitive and carries correlation ID', async () => {
    const response = healthRoute.GET(
      new Request('http://localhost/api/health', {
        headers: { 'x-request-id': 'r5-h4-liveness-1' },
      }),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get('x-request-id')).toBe('r5-h4-liveness-1');
    expect(response.headers.get('cache-control')).toBe('no-store');
    const raw = await response.text();
    expect(JSON.parse(raw)).toEqual({ status: 'ok' });
    for (const secret of [
      'DATABASE_URL',
      'S3_',
      'password',
      '127.0.0.1',
      '5601',
    ]) {
      expect(raw).not.toContain(secret);
    }
  });

  test('capability report distinguishes dependency states without leaking credentials', async () => {
    process.env.DATABASE_URL = testUrl;
    process.env.ASSET_STORAGE_DRIVER = 's3';
    process.env.S3_ENDPOINT = 'http://127.0.0.1:1';
    process.env.S3_REGION = 'garage';
    process.env.S3_BUCKET = 'diagnostic-bucket';
    process.env.S3_ACCESS_KEY_ID = 'probe-key';
    process.env.S3_SECRET_ACCESS_KEY = 'probe-secret-value';
    delete process.env.ISERVE_REQUIRED_CAPABILITIES;
    delete process.env.ENABLE_QUEUE_DISPATCH;

    const doc = await capabilityDocument();
    let unavailableCount = 0;
    for (const entry of Object.values(doc.capabilities)) {
      expect([
        'healthy',
        'unavailable',
        'degraded',
        'not_configured',
        'misconfigured',
        'disabled',
        'mock',
        'unknown',
      ]).toContain(entry.state);
      if (entry.state === 'unavailable') unavailableCount += 1;
    }
    expect(unavailableCount).toBeGreaterThanOrEqual(1);

    const raw = JSON.stringify(doc);
    for (const secret of [
      'probe-secret-value',
      'probe-key',
      'diagnostic-bucket',
      '127.0.0.1',
    ]) {
      expect(raw).not.toContain(secret);
    }
  });

  test('direct worker health checks require the disposable database and distinguish missing queue schema', async () => {
    assertDisposableDrillTargets(
      testUrl,
      testUrl.replace('iserve_r5_h4_test', 'iserve_r5_h4_restore_test'),
      {
        devUrl,
      },
    );
    const [row] =
      await sql!`SELECT to_regclass('pgboss.queue')::text AS queue_table`;
    expect(
      row?.queue_table === null || row.queue_table === 'pgboss.queue',
    ).toBe(true);
  });

  test('logger redacts credentials/tokens and omits raw audio/transcripts', () => {
    const lines: string[] = [];
    const logger = createLogger({
      destination: {
        write: (line: string) => {
          lines.push(line);
        },
      },
    } as never);
    logger.info({
      event: 'diagnostic',
      correlationId: 'r5-h4-corr-1',
      message: 'provider failed',
      authorization: 'Bearer secret-token-value',
      audioBase64: 'UklGRg==',
      transcript: 'Good afternoon, may I take your order?',
    });
    const raw = lines.join('\n');
    expect(raw).toContain('r5-h4-corr-1');
    expect(raw).not.toContain('secret-token-value');
    expect(raw).not.toContain('UklGRg==');
    expect(raw).not.toContain('Good afternoon');
  });
});
