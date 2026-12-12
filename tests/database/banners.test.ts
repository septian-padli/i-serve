import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import type { SQL } from 'bun';
import { createProfile, createSql, resetAndMigrate } from './helpers';

let sql: SQL;
let lecturerId: string;

async function expectReject(query: Promise<unknown>): Promise<void> {
  let error: unknown;
  try {
    await query;
  } catch (caught) {
    error = caught;
  }
  expect(error).toBeInstanceOf(Error);
}

async function insertBanner(
  overrides: {
    position?: number;
    tone?: string;
    actionKind?: string;
    actionRoute?: string | null;
    actionCustomHref?: string | null;
    imageAssetId?: string | null;
  } = {},
): Promise<string> {
  const [row] = await sql`
    INSERT INTO app.banners (
      position, tone, action_kind, action_route, action_custom_href,
      image_asset_id, created_by, updated_by
    )
    VALUES (
      ${overrides.position ?? 0},
      ${overrides.tone ?? 'fuchsia'},
      ${overrides.actionKind ?? 'none'},
      ${overrides.actionRoute ?? null},
      ${overrides.actionCustomHref ?? null},
      ${overrides.imageAssetId ?? null},
      ${lecturerId},
      ${lecturerId}
    )
    RETURNING id
  `;
  return row!.id as string;
}

beforeAll(async () => {
  sql = createSql();
  await resetAndMigrate(sql);
  const lecturer = await createProfile(sql, 'lecturer');
  lecturerId = lecturer.profileId;
});

afterAll(async () => {
  await sql.close();
});

describe('banner persistence constraints', () => {
  test('translation rows cascade with their banner', async () => {
    const bannerId = await insertBanner();
    await sql`
      INSERT INTO app.banner_translations (banner_id, locale, title)
      VALUES (${bannerId}, 'en', 'Hello')
    `;
    await sql`DELETE FROM app.banners WHERE id = ${bannerId}`;
    const rows = await sql`
      SELECT 1 FROM app.banner_translations WHERE banner_id = ${bannerId}
    `;
    expect(rows).toHaveLength(0);
  });

  test('rejects a negative position and unknown tone', async () => {
    await expectReject(insertBanner({ position: -1 }));
    await expectReject(insertBanner({ tone: 'purple' }));
  });

  test('rejects an unknown translation locale', async () => {
    const bannerId = await insertBanner();
    await expectReject(sql`
      INSERT INTO app.banner_translations (banner_id, locale, title)
      VALUES (${bannerId}, 'fr', 'Bonjour')
    `);
  });

  test('enforces the action shape', async () => {
    await expectReject(
      insertBanner({ actionKind: 'route', actionRoute: null }),
    );
    await expectReject(
      insertBanner({
        actionKind: 'none',
        actionCustomHref: 'https://example.com',
      }),
    );
    await expectReject(
      insertBanner({
        actionKind: 'custom',
        actionRoute: '/app/learning',
        actionCustomHref: 'https://example.com',
      }),
    );
    await expectReject(
      insertBanner({ actionKind: 'route', actionRoute: '/admin' }),
    );
    await expectReject(
      insertBanner({ actionKind: 'custom', actionCustomHref: '   ' }),
    );
  });

  test('requires the image asset to exist', async () => {
    await expectReject(insertBanner({ imageAssetId: Bun.randomUUIDv7() }));
  });

  test('requires an existing Lecturer actor for audit rows', async () => {
    const bannerId = await insertBanner();
    await expectReject(sql`
      INSERT INTO app.banner_audit_events (banner_id, action, actor_profile_id, snapshot)
      VALUES (${bannerId}, 'created', ${Bun.randomUUIDv7()}, '{}'::jsonb)
    `);
  });

  test('audit rows survive banner deletion and require an object snapshot', async () => {
    const bannerId = await insertBanner();
    await expectReject(sql`
      INSERT INTO app.banner_audit_events (banner_id, action, actor_profile_id, snapshot)
      VALUES (${bannerId}, 'created', ${lecturerId}, '[]'::jsonb)
    `);

    await sql`
      INSERT INTO app.banner_audit_events (banner_id, action, actor_profile_id, snapshot)
      VALUES (${bannerId}, 'created', ${lecturerId}, '{"title":"kept"}'::jsonb)
    `;
    await sql`DELETE FROM app.banners WHERE id = ${bannerId}`;
    const rows = await sql`
      SELECT action, snapshot FROM app.banner_audit_events WHERE banner_id = ${bannerId}
    `;
    expect(rows).toHaveLength(1);
    expect(rows[0]!.action).toBe('created');
    expect(rows[0]!.snapshot).toEqual({ title: 'kept' });
  });
});
