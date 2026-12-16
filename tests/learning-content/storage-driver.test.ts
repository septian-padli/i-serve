import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { getAssetStorageEnvironment } from '../../src/infrastructure/config/env';
import {
  getAssetStorage,
  resetAssetStorageForTests,
} from '../../src/infrastructure/storage';
import { LocalMockAssetStorage } from '../../src/infrastructure/storage/mock-asset-storage';
import { S3AssetStorage } from '../../src/infrastructure/storage/s3-asset-storage';

const STORAGE_KEYS = [
  'ASSET_STORAGE_DRIVER',
  'S3_ENDPOINT',
  'S3_REGION',
  'S3_BUCKET',
  'S3_ACCESS_KEY_ID',
  'S3_SECRET_ACCESS_KEY',
  'S3_FORCE_PATH_STYLE',
] as const;

function clearStorageEnv(): void {
  for (const key of STORAGE_KEYS) delete process.env[key];
}

beforeEach(() => {
  clearStorageEnv();
  resetAssetStorageForTests();
});
afterEach(() => {
  clearStorageEnv();
  resetAssetStorageForTests();
});

describe('asset storage driver selection', () => {
  test('defaults to the in-process mock', () => {
    clearStorageEnv();
    expect(getAssetStorageEnvironment()).toEqual({ driver: 'mock' });
    expect(getAssetStorage()).toBeInstanceOf(LocalMockAssetStorage);
  });

  test('selects the S3 adapter when configured', () => {
    process.env.ASSET_STORAGE_DRIVER = 's3';
    process.env.S3_ENDPOINT = 'http://127.0.0.1:3900';
    process.env.S3_REGION = 'garage';
    process.env.S3_BUCKET = 'iserve-dev-assets';
    process.env.S3_ACCESS_KEY_ID = 'GK0123456789abcdef01234567';
    process.env.S3_SECRET_ACCESS_KEY = 'test-secret';

    expect(getAssetStorageEnvironment()).toMatchObject({
      driver: 's3',
      endpoint: 'http://127.0.0.1:3900',
      region: 'garage',
      bucket: 'iserve-dev-assets',
      forcePathStyle: true,
    });
    expect(getAssetStorage()).toBeInstanceOf(S3AssetStorage);
  });

  test('rejects an unknown driver', () => {
    process.env.ASSET_STORAGE_DRIVER = 'r2';
    expect(() => getAssetStorageEnvironment()).toThrow(
      'Invalid ASSET_STORAGE_DRIVER',
    );
  });

  test('rejects incomplete S3 configuration', () => {
    process.env.ASSET_STORAGE_DRIVER = 's3';
    expect(() => getAssetStorageEnvironment()).toThrow(
      'Invalid S3 storage configuration',
    );
  });
});
