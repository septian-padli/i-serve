import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  test,
} from 'bun:test';
import type { BannerWrite } from '../../src/contracts/dto';
import {
  createDatabaseClient,
  eq,
  type DatabaseClient,
} from '../../src/infrastructure/database/client';
import { banners } from '../../src/infrastructure/database/schema';
import {
  computeBannerEtag,
  createBanner,
  deleteBanner,
  removeBannerImage,
  replaceBannerImage,
} from '../../src/features/banners/banner-service';
import {
  getAssetStorage,
  resetAssetStorageForTests,
} from '../../src/infrastructure/storage';
import {
  createProfile,
  databaseUrl,
  resetAndMigrate,
} from '../database/helpers';
import {
  cleanupBannerFixtures,
  clearMockAssetStorageForTests,
  mockAssetStorageKeysForTests,
  restoreAssetStorageEnvironment,
} from './support';

const FIXTURES = new URL('../fixtures/banners/', import.meta.url);
const originalStorageDriver = process.env.ASSET_STORAGE_DRIVER;

let client: DatabaseClient;
let lecturerId: string;

function writeBanner(title: string): BannerWrite {
  return {
    isActive: false,
    tone: 'fuchsia',
    action: null,
    locales: {
      en: {
        badgeLabel: '',
        title,
        description: '',
        actionLabel: '',
        imageAlt: '',
      },
      id: {
        badgeLabel: '',
        title: `${title} ID`,
        description: '',
        actionLabel: '',
        imageAlt: '',
      },
    },
  };
}

function expectOk<T extends { ok: boolean }>(
  result: T,
): Extract<T, { ok: true }> {
  if (!result.ok) throw new Error('expected ok result');
  return result as Extract<T, { ok: true }>;
}

async function png(): Promise<Uint8Array> {
  return new Uint8Array(
    await Bun.file(new URL('banner-4x1.png', FIXTURES)).bytes(),
  );
}

beforeAll(async () => {
  process.env.ASSET_STORAGE_DRIVER = 'mock';
  resetAssetStorageForTests();
  try {
    client = createDatabaseClient(databaseUrl());
    await resetAndMigrate(client.sql);
    const lecturer = await createProfile(client.sql, 'lecturer');
    lecturerId = lecturer.profileId;
  } catch (error) {
    try {
      if (client) await client.close();
    } finally {
      restoreAssetStorageEnvironment(originalStorageDriver);
    }
    throw error;
  }
});
beforeEach(async () => {
  await cleanupBannerFixtures(client.sql, lecturerId);
  clearMockAssetStorageForTests();
});
afterAll(async () => {
  try {
    if (lecturerId) await cleanupBannerFixtures(client.sql, lecturerId);
  } finally {
    try {
      clearMockAssetStorageForTests();
      if (client) await client.close();
    } finally {
      restoreAssetStorageEnvironment(originalStorageDriver);
    }
  }
});

describe('banner image lifecycle', () => {
  test('stores a ready WebP asset and serves a presigned URL', async () => {
    const created = expectOk(
      await createBanner(client.db, lecturerId, writeBanner('Image banner')),
    );
    const uploaded = expectOk(
      await replaceBannerImage(
        client.db,
        lecturerId,
        created.banner.id,
        created.etag,
        await png(),
      ),
    );
    expect(uploaded.banner.image?.contentType).toBe('image/webp');
    expect(uploaded.banner.image?.url).toContain('/mock-content');

    const [asset] = await client.sql`
      SELECT id, object_key, state, content_type, byte_size, sha256
        FROM app.learning_assets
       WHERE id = ${uploaded.banner.imageAssetId}
    `;
    expect(asset.state).toBe('ready');
    expect(asset.content_type).toBe('image/webp');
    expect(Number(asset.byte_size)).toBeGreaterThan(0);
    expect(asset.sha256).toMatch(/^[0-9a-f]{64}$/);
    const stored = await getAssetStorage().getStoredObject(asset.object_key);
    expect(stored).not.toBeNull();
  });

  test('replace deletes the previous asset and rejects a stale etag', async () => {
    const created = expectOk(
      await createBanner(client.db, lecturerId, writeBanner('Replace banner')),
    );
    const first = expectOk(
      await replaceBannerImage(
        client.db,
        lecturerId,
        created.banner.id,
        created.etag,
        await png(),
      ),
    );
    const oldAssetId = first.banner.imageAssetId;
    const [oldAsset] = await client.sql`
      SELECT object_key FROM app.learning_assets WHERE id = ${oldAssetId}
    `;

    const second = expectOk(
      await replaceBannerImage(
        client.db,
        lecturerId,
        created.banner.id,
        first.etag,
        await png(),
      ),
    );
    expect(second.banner.imageAssetId).not.toBe(oldAssetId);
    const oldRows = await client.sql`
      SELECT id FROM app.learning_assets WHERE id = ${oldAssetId}
    `;
    expect(oldRows).toHaveLength(0);
    expect(
      await getAssetStorage().getStoredObject(oldAsset!.object_key),
    ).toBeNull();

    const assetsBefore = await client.sql`
      SELECT id FROM app.learning_assets
    `;
    const storedObjectsBeforeStale = mockAssetStorageKeysForTests();
    const stale = await replaceBannerImage(
      client.db,
      lecturerId,
      created.banner.id,
      first.etag,
      await png(),
    );
    expect(stale.ok).toBe(false);
    if (!stale.ok) expect(stale.failure.status).toBe(412);
    const assetsAfter = await client.sql`
      SELECT id FROM app.learning_assets
    `;
    expect(assetsAfter).toHaveLength(assetsBefore.length);
    expect(mockAssetStorageKeysForTests()).toEqual(storedObjectsBeforeStale);
  });

  test('remove deletes the image asset, and no-image removal is idempotent', async () => {
    const created = expectOk(
      await createBanner(client.db, lecturerId, writeBanner('Remove banner')),
    );
    const uploaded = expectOk(
      await replaceBannerImage(
        client.db,
        lecturerId,
        created.banner.id,
        created.etag,
        await png(),
      ),
    );
    const assetId = uploaded.banner.imageAssetId;
    const [asset] = await client.sql`
      SELECT object_key FROM app.learning_assets WHERE id = ${assetId}
    `;

    const removed = expectOk(
      await removeBannerImage(
        client.db,
        lecturerId,
        created.banner.id,
        uploaded.etag,
      ),
    );
    expect(removed.banner.image).toBeNull();
    expect(removed.banner.imageAssetId).toBeNull();
    const rows = await client.sql`
      SELECT id FROM app.learning_assets WHERE id = ${assetId}
    `;
    expect(rows).toHaveLength(0);
    expect(
      await getAssetStorage().getStoredObject(asset!.object_key),
    ).toBeNull();

    const again = expectOk(
      await removeBannerImage(
        client.db,
        lecturerId,
        created.banner.id,
        removed.etag,
      ),
    );
    expect(again.banner.image).toBeNull();
  });

  test('deleting a banner deletes its image asset', async () => {
    const created = expectOk(
      await createBanner(client.db, lecturerId, writeBanner('Delete banner')),
    );
    const uploaded = expectOk(
      await replaceBannerImage(
        client.db,
        lecturerId,
        created.banner.id,
        created.etag,
        await png(),
      ),
    );
    const assetId = uploaded.banner.imageAssetId;
    const [asset] = await client.sql`
      SELECT object_key FROM app.learning_assets WHERE id = ${assetId}
    `;

    const deleted = await deleteBanner(
      client.db,
      lecturerId,
      created.banner.id,
      uploaded.etag,
    );
    expect(deleted.ok).toBe(true);
    const rows = await client.sql`
      SELECT id FROM app.learning_assets WHERE id = ${assetId}
    `;
    expect(rows).toHaveLength(0);
    expect(
      await getAssetStorage().getStoredObject(asset!.object_key),
    ).toBeNull();
  });
  test('deleting one banner keeps an image shared by another banner', async () => {
    const first = expectOk(
      await createBanner(client.db, lecturerId, writeBanner('First shared')),
    );
    const uploaded = expectOk(
      await replaceBannerImage(
        client.db,
        lecturerId,
        first.banner.id,
        first.etag,
        await png(),
      ),
    );
    const assetId = uploaded.banner.imageAssetId!;
    const second = expectOk(
      await createBanner(client.db, lecturerId, writeBanner('Second shared')),
    );
    await client.sql`
      UPDATE app.banners
         SET image_asset_id = ${assetId}
       WHERE id = ${second.banner.id}
    `;
    const firstDeleted = await deleteBanner(
      client.db,
      lecturerId,
      first.banner.id,
      uploaded.etag,
    );
    expect(firstDeleted.ok).toBe(true);
    const surviving = await client.sql`
      SELECT object_key FROM app.learning_assets WHERE id = ${assetId}
    `;
    expect(surviving).toHaveLength(1);
    expect(
      await getAssetStorage().getStoredObject(surviving[0]!.object_key),
    ).not.toBeNull();

    const [secondRow] = await client.db
      .select()
      .from(banners)
      .where(eq(banners.id, second.banner.id))
      .limit(1);
    const secondDeleted = await deleteBanner(
      client.db,
      lecturerId,
      second.banner.id,
      computeBannerEtag(secondRow!),
    );
    expect(secondDeleted.ok).toBe(true);
    const gone = await client.sql`
      SELECT id FROM app.learning_assets WHERE id = ${assetId}
    `;
    expect(gone).toHaveLength(0);
    expect(
      await getAssetStorage().getStoredObject(surviving[0]!.object_key),
    ).toBeNull();
  });
});
