import { describe, expect, it } from 'bun:test';
import {
  prepareRunnerIntegration,
  resolveSelectedSlot,
  runnerPlaceholderDatabaseUrl,
  scrubAmbientServiceEnvironment,
  selectedTestEnv,
} from '../../scripts/test/test-env-runner';
import { TestEnvError } from '../../scripts/test-env/types';

describe('test environment selection', () => {
  it('treats an absent or blank ISE_TEST_ENV as no opt-in', async () => {
    expect(selectedTestEnv({})).toBeUndefined();
    expect(selectedTestEnv({ ISE_TEST_ENV: '   ' })).toBeUndefined();
    expect(resolveSelectedSlot({})).toBeUndefined();
    expect(await prepareRunnerIntegration({}, 'integration')).toBeNull();
    expect(await prepareRunnerIntegration({}, 'e2e')).toBeNull();
  });

  it('trims and accepts the supported slot', () => {
    expect(selectedTestEnv({ ISE_TEST_ENV: ' t1 ' })).toBe('t1');
    expect(resolveSelectedSlot({ ISE_TEST_ENV: ' t1 ' })).toBe('t1');
  });

  it('fails closed for an unknown slot', () => {
    try {
      resolveSelectedSlot({ ISE_TEST_ENV: 't2' });
      throw new Error('expected resolveSelectedSlot to throw');
    } catch (error) {
      expect(error).toBeInstanceOf(TestEnvError);
      expect((error as TestEnvError).exitCode).toBe(2);
      expect((error as Error).message).toMatch(
        /not a supported test environment/,
      );
    }
  });

  it('rejects E2E opt-in before resolving configuration', async () => {
    try {
      await prepareRunnerIntegration({ ISE_TEST_ENV: 't1' }, 'e2e');
      throw new Error('expected prepareRunnerIntegration to throw');
    } catch (error) {
      expect(error).toBeInstanceOf(TestEnvError);
      expect((error as TestEnvError).exitCode).toBe(2);
      expect((error as Error).message).toMatch(/E2E is not supported/);
    }
  });

  it('provides a loopback placeholder URL that cannot be a live service', () => {
    const url = new URL(runnerPlaceholderDatabaseUrl());
    expect(url.hostname).toBe('127.0.0.1');
    expect(url.port).toBe('1');
  });
});

describe('ambient environment scrubbing', () => {
  it('drops ambient service/provider configuration and pins mocks', () => {
    const scrubbed = scrubAmbientServiceEnvironment({
      DATABASE_URL: 'postgres://dev@127.0.0.1:5432/iserve',
      TEST_DATABASE_URL: 'postgres://dev@127.0.0.1:5432/iserve_test',
      E2E_DATABASE_URL: 'postgres://dev@127.0.0.1:5432/iserve_e2e',
      TEST_DB_ALLOWED_HOSTS: 'remote.example',
      ALLOW_REMOTE_TEST_DB: '1',
      S3_ENDPOINT: 'https://s3.example',
      GARAGE_ADMIN_TOKEN: 'garage-token',
      AWS_ACCESS_KEY_ID: 'aws-key',
      SMTP_HOST: 'smtp.example',
      POSTGRES_USER: 'dev',
      PGHOST: '127.0.0.1',
      GEMINI_API_KEY: 'gemini-key',
      AZURE_OPENAI_API_KEY: 'azure-key',
      GOOGLE_APPLICATION_CREDENTIALS: '/tmp/google.json',
      ISERVE_TEST_SMTP_OWNER: 'owner',
      BETTER_AUTH_COOKIE_PREFIX: 'dev',
      REALTIME_PUBLIC_URL: 'ws://127.0.0.1:3003',
      BETTER_AUTH_SECRET: 'keep-me',
      ASSET_STORAGE_DRIVER: 's3',
      AI_PROVIDER_MODE: 'live',
      NODE_ENV: 'test',
      FOO: 'bar',
      EMPTY: undefined,
    });

    for (const key of [
      'DATABASE_URL',
      'TEST_DATABASE_URL',
      'E2E_DATABASE_URL',
      'TEST_DB_ALLOWED_HOSTS',
      'ALLOW_REMOTE_TEST_DB',
      'S3_ENDPOINT',
      'GARAGE_ADMIN_TOKEN',
      'AWS_ACCESS_KEY_ID',
      'SMTP_HOST',
      'POSTGRES_USER',
      'PGHOST',
      'GEMINI_API_KEY',
      'AZURE_OPENAI_API_KEY',
      'GOOGLE_APPLICATION_CREDENTIALS',
      'ISERVE_TEST_SMTP_OWNER',
      'BETTER_AUTH_COOKIE_PREFIX',
      'REALTIME_PUBLIC_URL',
      'EMPTY',
    ]) {
      expect(scrubbed[key]).toBeUndefined();
    }
    expect(scrubbed.BETTER_AUTH_SECRET).toBe('keep-me');
    expect(scrubbed.ASSET_STORAGE_DRIVER).toBe('mock');
    expect(scrubbed.AI_PROVIDER_MODE).toBe('mock');
    expect(scrubbed.AI_LIVE_MODE).toBe('mock');
    expect(scrubbed.AI_EVALUATOR_MODE).toBe('mock');
    expect(scrubbed.AI_SPEECH_MODE).toBe('mock');
    expect(scrubbed.AI_TTS_MODE).toBe('mock');
    expect(scrubbed.NODE_ENV).toBe('test');
    expect(scrubbed.FOO).toBe('bar');
  });
});
