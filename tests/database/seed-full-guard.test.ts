import { describe, expect, test } from 'bun:test';
import { preflightFullLocalSeed } from '../../scripts/database/preflight-full-seed';
import { assertFullLocalSeedEnvironment } from '../../scripts/database/seed-full-guard';

const valid = {
  DATABASE_URL: 'postgresql://iserve:local@127.0.0.1:5434/iserve',
  POSTGRES_DB: 'iserve',
  POSTGRES_DEV_PORT: '5434',
  POSTGRES_USER: 'iserve',
  ASSET_STORAGE_DRIVER: 's3',
  S3_ENDPOINT: 'http://127.0.0.1:3900',
  GARAGE_S3_PORT: '3900',
  S3_BUCKET: 'iserve-dev-assets',
  AI_PROVIDER_MODE: 'mock',
};

describe('full local seed environment guard', () => {
  test('accepts the expected local Compose targets and mock providers', () => {
    expect(() => assertFullLocalSeedEnvironment(valid)).not.toThrow();
  });

  test('rejects real capability overrides for database-only stages too', () => {
    expect(() =>
      assertFullLocalSeedEnvironment(
        { ...valid, AI_TTS_MODE: 'real' },
        { requireStorage: false },
      ),
    ).toThrow('mock mode');
  });
  test.each([
    [{ ...valid, NODE_ENV: 'production' }, 'production'],
    [
      { ...valid, DATABASE_URL: 'postgresql://u:p@db.example/iserve' },
      'database',
    ],
    [
      { ...valid, DATABASE_URL: 'postgresql://u:p@127.0.0.1:5434/iserve_test' },
      'database',
    ],
    [{ ...valid, S3_ENDPOINT: 'https://storage.example.com' }, 'Garage'],
    [{ ...valid, S3_BUCKET: 'production-assets' }, 'Garage'],
    [{ ...valid, AI_SPEECH_MODE: 'real' }, 'mock mode'],
  ])('rejects unsafe target configuration', (environment, message) => {
    expect(() => assertFullLocalSeedEnvironment(environment)).toThrow(message);
  });

  test('preflight rejects missing or blank LOCAL_SEED_ACCOUNT_PASSWORD before destructive reset', async () => {
    await expect(
      preflightFullLocalSeed({ checkAccountPassword: true }, valid),
    ).rejects.toThrow('LOCAL_SEED_ACCOUNT_PASSWORD is required');
    await expect(
      preflightFullLocalSeed(
        { checkAccountPassword: true },
        { ...valid, LOCAL_SEED_ACCOUNT_PASSWORD: '   ' },
      ),
    ).rejects.toThrow('LOCAL_SEED_ACCOUNT_PASSWORD must not be blank');
  });
});
