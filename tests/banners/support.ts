import type { SQL } from 'bun';
import {
  getAssetStorage,
  resetAssetStorageForTests,
} from '../../src/infrastructure/storage';

const MOCK_ASSET_STORE_KEY = '__iserve_local_mock_asset_storage__';

function mockAssetStore(): Map<string, unknown> | null {
  const store = (globalThis as Record<string, unknown>)[MOCK_ASSET_STORE_KEY];
  return store instanceof Map ? store : null;
}

/** Snapshot of the in-memory mock storage keys, for test isolation checks. */
export function mockAssetStorageKeysForTests(): string[] {
  return [...(mockAssetStore()?.keys() ?? [])].sort();
}

/** Clears the in-memory mock storage objects left by this test file. */
export function clearMockAssetStorageForTests(): void {
  mockAssetStore()?.clear();
}

/**
 * Restores the storage driver environment and drops the cached test storage
 * instance, matching `tests/banners/banners-api.test.ts` cleanup behavior.
 */
export function restoreAssetStorageEnvironment(
  originalDriver: string | undefined,
): void {
  if (originalDriver === undefined) {
    delete process.env.ASSET_STORAGE_DRIVER;
  } else {
    process.env.ASSET_STORAGE_DRIVER = originalDriver;
  }
  resetAssetStorageForTests();
}

/**
 * Removes banner-owned rows for one profile and deletes its unreferenced
 * stored objects. Shared profiles and unrelated rows are preserved.
 */
export async function cleanupBannerFixtures(
  sql: SQL,
  ownerProfileId: string,
): Promise<void> {
  const deletedAssets = await sql.begin(async (tx) => {
    await tx`
      DELETE FROM app.banner_audit_events
       WHERE actor_profile_id = ${ownerProfileId}
          OR banner_id IN (
            SELECT id FROM app.banners WHERE created_by = ${ownerProfileId}
          )
    `;
    await tx`DELETE FROM app.banners WHERE created_by = ${ownerProfileId}`;
    return await tx`
      DELETE FROM app.learning_assets AS la
       WHERE la.created_by = ${ownerProfileId}
         AND la.object_key LIKE 'banners/%'
         AND NOT EXISTS (
           SELECT 1 FROM app.banners b WHERE b.image_asset_id = la.id
         )
      RETURNING la.object_key
    `;
  });
  const storage = getAssetStorage();
  for (const asset of deletedAssets as { object_key: string }[]) {
    await storage.deleteObject(asset.object_key);
    if ((await storage.getStoredObject(asset.object_key)) !== null) {
      throw new Error(
        `banner fixture cleanup left stored object ${asset.object_key}`,
      );
    }
  }
  const [residual] = await sql`
    SELECT
      (SELECT count(*)::int FROM app.banners
        WHERE created_by = ${ownerProfileId}) AS banners,
      (SELECT count(*)::int FROM app.banner_audit_events
        WHERE actor_profile_id = ${ownerProfileId}) AS audit_events,
      (SELECT count(*)::int FROM app.learning_assets la
        WHERE la.created_by = ${ownerProfileId}
          AND la.object_key LIKE 'banners/%'
          AND NOT EXISTS (
            SELECT 1 FROM app.banners b WHERE b.image_asset_id = la.id
          )) AS assets
  `;
  const leftovers = residual as {
    banners: number;
    audit_events: number;
    assets: number;
  };
  if (leftovers.banners || leftovers.audit_events || leftovers.assets) {
    throw new Error(
      `banner fixture cleanup left rows: banners=${leftovers.banners} ` +
        `audit_events=${leftovers.audit_events} assets=${leftovers.assets}`,
    );
  }
}
