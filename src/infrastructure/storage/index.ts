import { getAssetStorageEnvironment } from '../config/env';
import type { AssetStoragePort } from './asset-storage';
import { LocalMockAssetStorage } from './mock-asset-storage';
import { S3AssetStorage } from './s3-asset-storage';

let defaultStorage: AssetStoragePort | null = null;

/** Returns the configured persistent asset backend. */
export function getAssetStorage(): AssetStoragePort {
  if (!defaultStorage) {
    const environment = getAssetStorageEnvironment();
    defaultStorage =
      environment.driver === 's3'
        ? new S3AssetStorage(environment)
        : new LocalMockAssetStorage();
  }
  return defaultStorage;
}

/** Test-only reset hook so driver selection can be exercised in one process. */
export function resetAssetStorageForTests(): void {
  defaultStorage = null;
}
export function setAssetStorageForTests(
  storage: AssetStoragePort | null,
): void {
  defaultStorage = storage;
}
