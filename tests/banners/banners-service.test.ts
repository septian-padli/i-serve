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
  type DatabaseClient,
} from '../../src/infrastructure/database/client';
import {
  createBanner,
  deleteBanner,
  listBannersForLecturer,
  listBannersForStudent,
  MAX_BANNERS,
  reorderBanners,
  updateBanner,
} from '../../src/features/banners/banner-service';
import {
  createProfile,
  databaseUrl,
  resetAndMigrate,
} from '../database/helpers';
import { resetAssetStorageForTests } from '../../src/infrastructure/storage';
import {
  cleanupBannerFixtures,
  restoreAssetStorageEnvironment,
} from './support';

const originalStorageDriver = process.env.ASSET_STORAGE_DRIVER;

let client: DatabaseClient;
let lecturerId: string;

function writeBanner(title: string, isActive = false): BannerWrite {
  return {
    isActive,
    tone: 'fuchsia',
    action: null,
    locales: {
      en: {
        badgeLabel: '',
        title,
        description: `${title} description`,
        actionLabel: '',
        imageAlt: '',
      },
      id: {
        badgeLabel: '',
        title: `${title} ID`,
        description: `${title} deskripsi`,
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
});

afterAll(async () => {
  try {
    if (lecturerId) await cleanupBannerFixtures(client.sql, lecturerId);
  } finally {
    try {
      if (client) await client.close();
    } finally {
      restoreAssetStorageEnvironment(originalStorageDriver);
    }
  }
});

describe('banner service', () => {
  test('creates banners in order and rejects the sixth', async () => {
    for (let index = 0; index < MAX_BANNERS; index += 1) {
      const result = expectOk(
        await createBanner(
          client.db,
          lecturerId,
          writeBanner(`Banner ${index}`),
        ),
      );
      expect(result.banner.position).toBe(index);
      expect(result.banner.isActive).toBe(false);
    }

    const sixth = await createBanner(
      client.db,
      lecturerId,
      writeBanner('Sixth banner'),
    );
    expect(sixth.ok).toBe(false);
    if (!sixth.ok) {
      expect(sixth.failure.status).toBe(409);
      expect(sixth.failure.code).toBe('INVALID_TRANSITION');
    }
  });

  test('serializes two creates at the limit', async () => {
    for (let index = 0; index < MAX_BANNERS - 1; index += 1) {
      expectOk(
        await createBanner(
          client.db,
          lecturerId,
          writeBanner(`Existing ${index}`),
        ),
      );
    }
    const results = await Promise.all([
      createBanner(client.db, lecturerId, writeBanner('Race A')),
      createBanner(client.db, lecturerId, writeBanner('Race B')),
    ]);
    expect(results.filter((result) => result.ok)).toHaveLength(1);
    expect(
      results.filter((result) => !result.ok && result.failure.status === 409),
    ).toHaveLength(1);
    const all = expectOk(await listBannersForLecturer(client.db));
    expect(all.items).toHaveLength(MAX_BANNERS);
  });

  test('student projection hides inactive banners', async () => {
    const active = expectOk(
      await createBanner(client.db, lecturerId, writeBanner('Visible')),
    );
    expectOk(
      await updateBanner(
        client.db,
        lecturerId,
        active.banner.id,
        active.etag,
        writeBanner('Visible', true),
      ),
    );
    expectOk(await createBanner(client.db, lecturerId, writeBanner('Hidden')));

    const student = expectOk(await listBannersForStudent(client.db));
    expect(student.items).toHaveLength(1);
    expect(student.items[0]!.locales.en.title).toBe('Visible');
    const lecturer = expectOk(await listBannersForLecturer(client.db));
    expect(lecturer.items).toHaveLength(2);
  });

  test('update rejects a stale etag and accepts the current one', async () => {
    const created = expectOk(
      await createBanner(client.db, lecturerId, writeBanner('Editable')),
    );
    const first = expectOk(
      await updateBanner(
        client.db,
        lecturerId,
        created.banner.id,
        created.etag,
        writeBanner('Editable v2', true),
      ),
    );
    expect(first.banner.isActive).toBe(true);

    const second = await updateBanner(
      client.db,
      lecturerId,
      created.banner.id,
      created.etag,
      writeBanner('Editable v3', true),
    );
    expect(second.ok).toBe(false);
    if (!second.ok) expect(second.failure.status).toBe(412);
  });

  test('reorders the exact current set and rejects unknown ids', async () => {
    for (const title of ['One', 'Two', 'Three']) {
      expectOk(await createBanner(client.db, lecturerId, writeBanner(title)));
    }
    const all = expectOk(await listBannersForLecturer(client.db));
    const reversed = [...all.items].reverse().map((item) => item.id);
    const reordered = expectOk(
      await reorderBanners(client.db, lecturerId, reversed),
    );
    expect(reordered.items.map((item) => item.id)).toEqual(reversed);
    expect(reordered.items.map((item) => item.position)).toEqual(
      reversed.map((_, index) => index),
    );

    const unknown = await reorderBanners(client.db, lecturerId, [
      reversed[0]!,
      Bun.randomUUIDv7(),
    ]);
    expect(unknown.ok).toBe(false);
    if (!unknown.ok) expect(unknown.failure.code).toBe('STALE_VERSION');
  });

  test('delete keeps the audit snapshot and compacts positions', async () => {
    const first = expectOk(
      await createBanner(client.db, lecturerId, writeBanner('First')),
    );
    expectOk(await createBanner(client.db, lecturerId, writeBanner('Second')));

    const deleted = await deleteBanner(
      client.db,
      lecturerId,
      first.banner.id,
      first.etag,
    );
    expect(deleted.ok).toBe(true);

    const remaining = expectOk(await listBannersForLecturer(client.db));
    expect(remaining.items).toHaveLength(1);
    expect(remaining.items[0]!.position).toBe(0);

    const events = await client.sql`
      SELECT action FROM app.banner_audit_events
       WHERE banner_id = ${first.banner.id}
       ORDER BY created_at ASC
    `;
    expect(events.map((event: { action: string }) => event.action)).toContain(
      'deleted',
    );
  });
});
