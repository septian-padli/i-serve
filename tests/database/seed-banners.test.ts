import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import type { SQL } from 'bun';
import { createDatabaseClient } from '../../src/infrastructure/database/client';
import { LocalMockAssetStorage } from '../../src/infrastructure/storage/mock-asset-storage';
import {
  assertDevTarget,
  assertStagingBannerTarget,
  seedBanners,
} from '../../scripts/database/seed-banners';
import {
  createProfile,
  createSql,
  databaseUrl,
  resetAndMigrate,
} from './helpers';

let sql: SQL;
let client: ReturnType<typeof createDatabaseClient>;
let storage: LocalMockAssetStorage;
let lecturerId: string;

beforeAll(async () => {
  sql = createSql();
  await resetAndMigrate(sql);
  const lecturer = await createProfile(sql, 'lecturer');
  lecturerId = lecturer.profileId;
  client = createDatabaseClient(databaseUrl());
  storage = new LocalMockAssetStorage();
});

afterAll(async () => {
  await client.close();
  await sql.close();
});

describe('development banner seed', () => {
  test('seeds three active banners with ready image assets once', async () => {
    const report = await seedBanners({
      db: client.db,
      storage,
      lecturerId,
    });
    expect(report.created).toBe(3);

    interface BannerRow {
      position: number;
      is_active: boolean;
      tone: string;
      action_kind: string;
      action_route: string | null;
      image_asset_id: string | null;
    }
    const banners = (await sql`
      SELECT position, is_active, tone, action_kind, action_route,
             image_asset_id
        FROM app.banners
       ORDER BY position
    `) as BannerRow[];
    expect(banners).toHaveLength(3);
    expect(banners.map((banner) => banner.position)).toEqual([0, 1, 2]);
    expect(banners.every((banner) => banner.is_active === true)).toBe(true);
    expect(banners.every((banner) => banner.image_asset_id !== null)).toBe(
      true,
    );
    expect(banners.map((banner) => banner.tone)).toEqual([
      'conversation',
      'ai-activity',
      'vocab-focus',
    ]);
    expect(banners[0]!.action_kind).toBe('route');
    expect(banners[0]!.action_route).toBe('/app/learning');
    expect(banners[1]!.action_kind).toBe('none');

    interface AssetRow {
      object_key: string;
      kind: string;
      content_type: string;
      byte_size: string;
      sha256: string;
      state: string;
      verified_at: Date | null;
    }
    const assets = (await sql`
      SELECT object_key, kind, content_type, byte_size, sha256, state,
             verified_at
        FROM app.learning_assets
       ORDER BY object_key
    `) as AssetRow[];
    expect(assets).toHaveLength(3);
    for (const asset of assets) {
      expect(asset.kind).toBe('image');
      expect(asset.content_type).toBe('image/webp');
      expect(asset.state).toBe('ready');
      expect(asset.verified_at).not.toBeNull();
      expect(Number(asset.byte_size)).toBeGreaterThan(0);
      expect(asset.sha256).toMatch(/^[0-9a-f]{64}$/);
      expect(asset.object_key).toMatch(/^banners\/[0-9a-f-]+\.webp$/);

      const stored = await storage.getStoredObject(asset.object_key);
      expect(stored).not.toBeNull();
      expect(stored?.contentType).toBe('image/webp');
      expect(stored?.sha256).toBe(asset.sha256);
    }

    interface TranslationRow {
      locale: string;
      badge_label: string;
      title: string;
      description: string;
      action_label: string;
    }
    const translations = (await sql`
      SELECT locale, badge_label, title, description, action_label
        FROM app.banner_translations
       ORDER BY banner_id, locale
    `) as TranslationRow[];
    expect(translations).toHaveLength(6);
    expect(new Set(translations.map((row) => row.locale))).toEqual(
      new Set(['en', 'id']),
    );
    expect(
      translations.every(
        (row) =>
          row.badge_label.length > 0 &&
          row.title.length > 0 &&
          row.description.length > 0,
      ),
    ).toBe(true);

    interface AuditRow {
      action: string;
      actor_profile_id: string;
      image_asset_id: string | null;
    }
    const audits = (await sql`
      SELECT action, actor_profile_id,
             snapshot->>'imageAssetId' AS image_asset_id
        FROM app.banner_audit_events
    `) as AuditRow[];
    expect(audits).toHaveLength(3);
    expect(audits.every((audit) => audit.action === 'created')).toBe(true);
    expect(audits.every((audit) => audit.actor_profile_id === lecturerId)).toBe(
      true,
    );
    expect(audits.every((audit) => audit.image_asset_id !== null)).toBe(true);
  });

  test('creates nothing when any banner already exists', async () => {
    const before = await sql`
      SELECT
        (SELECT count(*)::int FROM app.banners) AS banners,
        (SELECT count(*)::int FROM app.banner_translations) AS translations,
        (SELECT count(*)::int FROM app.learning_assets) AS assets,
        (SELECT count(*)::int FROM app.banner_audit_events) AS audits
    `;

    const report = await seedBanners({
      db: client.db,
      storage,
      lecturerId,
    });
    expect(report.created).toBe(0);

    const after = await sql`
      SELECT
        (SELECT count(*)::int FROM app.banners) AS banners,
        (SELECT count(*)::int FROM app.banner_translations) AS translations,
        (SELECT count(*)::int FROM app.learning_assets) AS assets,
        (SELECT count(*)::int FROM app.banner_audit_events) AS audits
    `;
    expect(after).toEqual(before);
  });

  test('refuses a non-loopback development target', () => {
    expect(() =>
      assertDevTarget('postgres://user:pass@db.example.com/iserve'),
    ).toThrow();
    expect(() =>
      assertDevTarget('postgresql://user:pass@127.0.0.1:5434/iserve'),
    ).not.toThrow();
  });
});

describe('staging banner seed guard', () => {
  const stagingUrl = 'postgresql://unused:unused@db:5432/iserve_staging';

  test('accepts only the staging demo database in a production process', () => {
    expect(() =>
      assertStagingBannerTarget(stagingUrl, 'production'),
    ).not.toThrow();
    expect(() => assertStagingBannerTarget(stagingUrl, 'development')).toThrow(
      'Staging banners refused: Staging operations require NODE_ENV=production',
    );
    expect(() => assertStagingBannerTarget(undefined, 'production')).toThrow(
      'DATABASE_URL is required',
    );
    for (const url of [
      'postgresql://unused:unused@other:5432/iserve_staging',
      'postgresql://unused:unused@db:5433/iserve_staging',
      'postgresql://unused:unused@db:5432/iserve',
      'postgresql://unused:unused@db:5432/iserve_staging_test',
    ]) {
      expect(() => assertStagingBannerTarget(url, 'production')).toThrow(
        'Staging banners refused: Staging operations refuse target',
      );
    }
  });

  test('--dev keeps refusing the staging target', () => {
    expect(() => assertDevTarget(stagingUrl)).toThrow(
      '--dev targets a loopback development database only',
    );
  });
});
