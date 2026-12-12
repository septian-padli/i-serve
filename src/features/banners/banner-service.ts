import type {
  Banner,
  BannerAction,
  BannerAdmin,
  BannerLocalizedText,
  BannerWrite,
} from '../../contracts/dto';
import {
  asc,
  eq,
  inArray,
  sql,
  type DatabaseClient,
} from '../../infrastructure/database/client';
import {
  bannerAuditEvents,
  banners,
  bannerTranslations,
  learningAssets,
} from '../../infrastructure/database/schema';
import { getAssetStorage } from '../../infrastructure/storage';
import { BannerImageError, normalizeBannerImage } from './banner-image';
import { computeEntityEtag, verifyIfMatch } from '../learning-content/etag';
import type { DomainFailure } from '../learning-content/http';

type BannerRow = typeof banners.$inferSelect;
type TranslationRow = typeof bannerTranslations.$inferSelect;
type Db = DatabaseClient['db'];
type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

export const MAX_BANNERS = 5;

const EMPTY_LOCALIZED_TEXT: BannerLocalizedText = {
  badgeLabel: '',
  title: '',
  description: '',
  actionLabel: '',
  imageAlt: '',
};

export type BannerResult =
  | { ok: true; banner: BannerAdmin; etag: string }
  | { ok: false; failure: DomainFailure };

export type BannerListResult<T> =
  { ok: true; items: T[] } | { ok: false; failure: DomainFailure };

export function computeBannerEtag(row: BannerRow): string {
  return computeEntityEtag('banner:v1', [
    row.id,
    row.position,
    row.isActive,
    row.tone,
    row.actionKind,
    row.actionRoute,
    row.actionCustomHref,
    row.actionOpenInNewTab,
    row.imageAssetId,
    row.updatedAt.toISOString(),
  ]);
}

function toAction(row: BannerRow): BannerAction | null {
  if (row.actionKind === 'route' && row.actionRoute) {
    return {
      kind: 'route',
      route: row.actionRoute as Extract<
        BannerAction,
        { kind: 'route' }
      >['route'],
    };
  }
  if (row.actionKind === 'custom' && row.actionCustomHref) {
    return {
      kind: 'custom',
      href: row.actionCustomHref,
      openInNewTab: row.actionOpenInNewTab,
    };
  }
  return null;
}

function pickLocalizedText(
  translation: TranslationRow | undefined,
): BannerLocalizedText {
  if (!translation) return { ...EMPTY_LOCALIZED_TEXT };
  return {
    badgeLabel: translation.badgeLabel,
    title: translation.title,
    description: translation.description,
    actionLabel: translation.actionLabel,
    imageAlt: translation.imageAlt,
  };
}

function translationsToLocales(rows: readonly TranslationRow[]): {
  en: BannerLocalizedText;
  id: BannerLocalizedText;
} {
  const byLocale = new Map(rows.map((row) => [row.locale, row]));
  return {
    en: pickLocalizedText(byLocale.get('en')),
    id: pickLocalizedText(byLocale.get('id')),
  };
}

async function loadTranslations(
  db: Tx | Db,
  bannerIds: readonly string[],
): Promise<Map<string, TranslationRow[]>> {
  if (bannerIds.length === 0) return new Map();
  const rows = await db
    .select()
    .from(bannerTranslations)
    .where(inArray(bannerTranslations.bannerId, [...bannerIds]));
  const map = new Map<string, TranslationRow[]>();
  for (const row of rows) {
    const list = map.get(row.bannerId) ?? [];
    list.push(row);
    map.set(row.bannerId, list);
  }
  return map;
}

async function loadImage(
  db: Db,
  assetId: string | null,
): Promise<Banner['image']> {
  if (!assetId) return null;
  const [asset] = await db
    .select()
    .from(learningAssets)
    .where(eq(learningAssets.id, assetId))
    .limit(1);
  if (!asset || asset.state !== 'ready' || asset.contentType !== 'image/webp') {
    return null;
  }
  try {
    const access = await getAssetStorage().createAccessUrl({
      assetId: asset.id,
      objectKey: asset.objectKey,
      contentType: asset.contentType,
    });
    return {
      assetId: asset.id,
      url: access.url,
      width: 1200,
      height: 300,
      contentType: 'image/webp',
    };
  } catch {
    // A storage outage must not turn the whole banner list into an error.
    return null;
  }
}

async function toBannerAdmin(
  db: Db,
  row: BannerRow,
  translations: readonly TranslationRow[],
): Promise<BannerAdmin> {
  return {
    id: row.id,
    position: row.position,
    isActive: row.isActive,
    tone: row.tone as BannerAdmin['tone'],
    action: toAction(row),
    locales: translationsToLocales(translations),
    image: await loadImage(db, row.imageAssetId),
    imageAssetId: row.imageAssetId,
    createdBy: row.createdBy,
    updatedBy: row.updatedBy,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

async function projectRows(
  db: Db,
  rows: readonly BannerRow[],
): Promise<BannerAdmin[]> {
  const translations = await loadTranslations(
    db,
    rows.map((row) => row.id),
  );
  return Promise.all(
    rows.map((row) => toBannerAdmin(db, row, translations.get(row.id) ?? [])),
  );
}

function toBannerPublic(banner: BannerAdmin): Banner {
  return {
    id: banner.id,
    position: banner.position,
    tone: banner.tone,
    action: banner.action,
    locales: banner.locales,
    image: banner.image,
  };
}

export async function listBannersForStudent(
  db: Db,
): Promise<BannerListResult<Banner>> {
  const rows = await db
    .select()
    .from(banners)
    .where(eq(banners.isActive, true))
    .orderBy(asc(banners.position), asc(banners.id));
  const admin = await projectRows(db, rows);
  return { ok: true, items: admin.map(toBannerPublic) };
}

export async function listBannersForLecturer(
  db: Db,
): Promise<BannerListResult<BannerAdmin>> {
  const rows = await db
    .select()
    .from(banners)
    .orderBy(asc(banners.position), asc(banners.id));
  return { ok: true, items: await projectRows(db, rows) };
}

export async function getBannerAdmin(
  db: Db,
  bannerId: string,
): Promise<BannerAdmin | null> {
  const [row] = await db
    .select()
    .from(banners)
    .where(eq(banners.id, bannerId))
    .limit(1);
  if (!row) return null;
  const translations = await loadTranslations(db, [row.id]);
  return toBannerAdmin(db, row, translations.get(row.id) ?? []);
}

async function replaceTranslations(
  tx: Tx,
  bannerId: string,
  input: BannerWrite,
): Promise<TranslationRow[]> {
  await tx
    .delete(bannerTranslations)
    .where(eq(bannerTranslations.bannerId, bannerId));
  return tx
    .insert(bannerTranslations)
    .values([
      { bannerId, locale: 'en', ...input.locales.en },
      { bannerId, locale: 'id', ...input.locales.id },
    ])
    .returning();
}

async function normalizePositions(tx: Tx): Promise<void> {
  const rows = await tx
    .select({ id: banners.id, position: banners.position })
    .from(banners)
    .orderBy(asc(banners.position), asc(banners.createdAt), asc(banners.id));
  for (const [index, row] of rows.entries()) {
    if (row.position === index) continue;
    await tx
      .update(banners)
      .set({ position: index, updatedAt: new Date() })
      .where(eq(banners.id, row.id));
  }
}

function auditSnapshot(
  row: BannerRow,
  translations: readonly TranslationRow[],
): Record<string, unknown> {
  return {
    id: row.id,
    position: row.position,
    isActive: row.isActive,
    tone: row.tone,
    action: toAction(row),
    locales: translationsToLocales(translations),
    imageAssetId: row.imageAssetId,
    createdBy: row.createdBy,
    updatedBy: row.updatedBy,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

async function appendAudit(
  tx: Tx,
  input: {
    bannerId: string;
    action:
      | 'created'
      | 'updated'
      | 'reordered'
      | 'image_replaced'
      | 'image_removed'
      | 'deleted';
    actorProfileId: string;
    snapshot: Record<string, unknown>;
  },
): Promise<void> {
  await tx.insert(bannerAuditEvents).values({
    bannerId: input.bannerId,
    action: input.action,
    actorProfileId: input.actorProfileId,
    snapshot: input.snapshot,
  });
}

function actionColumns(action: BannerAction | null) {
  return {
    actionKind: action?.kind ?? 'none',
    actionRoute: action?.kind === 'route' ? action.route : null,
    actionCustomHref: action?.kind === 'custom' ? action.href : null,
    actionOpenInNewTab: action?.kind === 'custom' ? action.openInNewTab : true,
  };
}

async function deleteUnreferencedImageAsset(
  tx: Tx,
  assetId: string,
): Promise<void> {
  const [otherReference] = await tx
    .select({ id: banners.id })
    .from(banners)
    .where(eq(banners.imageAssetId, assetId))
    .limit(1);
  if (otherReference) return;

  const [asset] = await tx
    .select()
    .from(learningAssets)
    .where(eq(learningAssets.id, assetId))
    .limit(1);
  if (!asset) return;

  await tx
    .update(learningAssets)
    .set({ state: 'deleting' })
    .where(eq(learningAssets.id, asset.id));
  await getAssetStorage().deleteObject(asset.objectKey);
  await tx.delete(learningAssets).where(eq(learningAssets.id, asset.id));
}

export async function createBanner(
  db: Db,
  lecturerId: string,
  input: BannerWrite,
): Promise<BannerResult> {
  const created = await db.transaction(async (tx) => {
    await tx.execute(
      sql`SELECT pg_advisory_xact_lock(hashtext('app.banners'))`,
    );
    const [countRow] = await tx
      .select({ count: sql<number>`count(*)::int` })
      .from(banners);
    if ((countRow?.count ?? 0) >= MAX_BANNERS) {
      return {
        ok: false as const,
        failure: {
          status: 409 as const,
          code: 'INVALID_TRANSITION' as const,
          detail: `Maximum of ${MAX_BANNERS} banners reached`,
        },
      };
    }

    const [maxRow] = await tx
      .select({ max: sql<number | null>`max(${banners.position})` })
      .from(banners);
    const [inserted] = await tx
      .insert(banners)
      .values({
        position: (maxRow?.max ?? -1) + 1,
        isActive: input.isActive,
        tone: input.tone,
        ...actionColumns(input.action),
        createdBy: lecturerId,
        updatedBy: lecturerId,
      })
      .returning();

    await normalizePositions(tx);
    const [row] = await tx
      .select()
      .from(banners)
      .where(eq(banners.id, inserted!.id))
      .limit(1);
    if (!row) throw new Error('Created banner disappeared');
    const translations = await replaceTranslations(tx, row.id, input);
    await appendAudit(tx, {
      bannerId: row.id,
      action: 'created',
      actorProfileId: lecturerId,
      snapshot: auditSnapshot(row, translations),
    });
    return { ok: true as const, row, translations };
  });

  if (!created.ok) return created;
  return {
    ok: true,
    banner: await toBannerAdmin(db, created.row, created.translations),
    etag: computeBannerEtag(created.row),
  };
}

export async function updateBanner(
  db: Db,
  lecturerId: string,
  bannerId: string,
  ifMatch: string | null,
  input: BannerWrite,
): Promise<BannerResult> {
  const updated = await db.transaction(async (tx) => {
    await tx.execute(
      sql`SELECT id FROM app.banners WHERE id = ${bannerId} FOR UPDATE`,
    );
    const [row] = await tx
      .select()
      .from(banners)
      .where(eq(banners.id, bannerId))
      .limit(1);
    if (!row) {
      return {
        ok: false as const,
        failure: {
          status: 404 as const,
          code: 'RESOURCE_NOT_FOUND' as const,
          detail: 'Banner was not found',
        },
      };
    }

    const match = verifyIfMatch(ifMatch, computeBannerEtag(row));
    if (!match.ok) return { ok: false as const, failure: match.failure };

    const [next] = await tx
      .update(banners)
      .set({
        isActive: input.isActive,
        tone: input.tone,
        ...actionColumns(input.action),
        updatedBy: lecturerId,
        updatedAt: new Date(),
      })
      .where(eq(banners.id, bannerId))
      .returning();
    const translations = await replaceTranslations(tx, bannerId, input);
    await appendAudit(tx, {
      bannerId,
      action: 'updated',
      actorProfileId: lecturerId,
      snapshot: auditSnapshot(next!, translations),
    });
    return { ok: true as const, row: next!, translations };
  });

  if (!updated.ok) return updated;
  return {
    ok: true,
    banner: await toBannerAdmin(db, updated.row, updated.translations),
    etag: computeBannerEtag(updated.row),
  };
}

export async function deleteBanner(
  db: Db,
  lecturerId: string,
  bannerId: string,
  ifMatch: string | null,
): Promise<{ ok: true } | { ok: false; failure: DomainFailure }> {
  return db.transaction(async (tx) => {
    await tx.execute(
      sql`SELECT id FROM app.banners WHERE id = ${bannerId} FOR UPDATE`,
    );
    const [row] = await tx
      .select()
      .from(banners)
      .where(eq(banners.id, bannerId))
      .limit(1);
    if (!row) {
      return {
        ok: false,
        failure: {
          status: 404,
          code: 'RESOURCE_NOT_FOUND',
          detail: 'Banner was not found',
        },
      };
    }

    const match = verifyIfMatch(ifMatch, computeBannerEtag(row));
    if (!match.ok) return { ok: false, failure: match.failure };

    const translations = await tx
      .select()
      .from(bannerTranslations)
      .where(eq(bannerTranslations.bannerId, bannerId));
    await appendAudit(tx, {
      bannerId,
      action: 'deleted',
      actorProfileId: lecturerId,
      snapshot: auditSnapshot(row, translations),
    });
    await tx.delete(banners).where(eq(banners.id, bannerId));

    if (row.imageAssetId) {
      await deleteUnreferencedImageAsset(tx, row.imageAssetId);
    }

    await normalizePositions(tx);
    return { ok: true };
  });
}

export async function reorderBanners(
  db: Db,
  lecturerId: string,
  ids: readonly string[],
): Promise<BannerListResult<BannerAdmin>> {
  const result = await db.transaction(async (tx) => {
    await tx.execute(
      sql`SELECT pg_advisory_xact_lock(hashtext('app.banners'))`,
    );
    const rows = await tx
      .select()
      .from(banners)
      .orderBy(asc(banners.position), asc(banners.id));
    const currentIds = new Set(rows.map((row) => row.id));
    if (
      ids.length !== rows.length ||
      new Set(ids).size !== ids.length ||
      ids.some((id) => !currentIds.has(id))
    ) {
      return {
        ok: false as const,
        failure: {
          status: 409 as const,
          code: 'STALE_VERSION' as const,
          detail: 'Banner set changed; refresh before reordering',
        },
      };
    }

    for (const [index, id] of ids.entries()) {
      const [next] = await tx
        .update(banners)
        .set({ position: index, updatedAt: new Date() })
        .where(eq(banners.id, id))
        .returning();
      const translations = await tx
        .select()
        .from(bannerTranslations)
        .where(eq(bannerTranslations.bannerId, id));
      await appendAudit(tx, {
        bannerId: id,
        action: 'reordered',
        actorProfileId: lecturerId,
        snapshot: auditSnapshot(next!, translations),
      });
    }
    return { ok: true as const };
  });

  if (!result.ok) return result;
  return listBannersForLecturer(db);
}

export async function replaceBannerImage(
  db: Db,
  lecturerId: string,
  bannerId: string,
  ifMatch: string | null,
  bytes: Uint8Array,
): Promise<BannerResult> {
  const [existing] = await db
    .select()
    .from(banners)
    .where(eq(banners.id, bannerId))
    .limit(1);
  if (!existing) {
    return {
      ok: false,
      failure: {
        status: 404,
        code: 'RESOURCE_NOT_FOUND',
        detail: 'Banner was not found',
      },
    };
  }
  const precheck = verifyIfMatch(ifMatch, computeBannerEtag(existing));
  if (!precheck.ok) return { ok: false, failure: precheck.failure };

  let normalized;
  try {
    normalized = await normalizeBannerImage(bytes);
  } catch (error) {
    if (error instanceof BannerImageError) {
      return { ok: false, failure: error.failure };
    }
    throw error;
  }

  const assetId = Bun.randomUUIDv7();
  const objectKey = `banners/${assetId}.webp`;
  await getAssetStorage().putGeneratedObject({
    objectKey,
    bytes: normalized.bytes,
    contentType: normalized.contentType,
  });

  const updated = await db.transaction(async (tx) => {
    await tx.execute(
      sql`SELECT id FROM app.banners WHERE id = ${bannerId} FOR UPDATE`,
    );
    const [row] = await tx
      .select()
      .from(banners)
      .where(eq(banners.id, bannerId))
      .limit(1);
    if (!row) {
      return {
        ok: false as const,
        failure: {
          status: 404 as const,
          code: 'RESOURCE_NOT_FOUND' as const,
          detail: 'Banner was not found',
        },
      };
    }
    const match = verifyIfMatch(ifMatch, computeBannerEtag(row));
    if (!match.ok) return { ok: false as const, failure: match.failure };

    const oldAssetId = row.imageAssetId;
    await tx.insert(learningAssets).values({
      id: assetId,
      objectKey,
      kind: 'image',
      contentType: normalized.contentType,
      byteSize: normalized.byteSize,
      sha256: normalized.sha256,
      state: 'ready',
      verifiedAt: new Date(),
      createdBy: lecturerId,
    });
    const [next] = await tx
      .update(banners)
      .set({
        imageAssetId: assetId,
        updatedBy: lecturerId,
        updatedAt: new Date(),
      })
      .where(eq(banners.id, bannerId))
      .returning();
    const translations = await tx
      .select()
      .from(bannerTranslations)
      .where(eq(bannerTranslations.bannerId, bannerId));
    await appendAudit(tx, {
      bannerId,
      action: 'image_replaced',
      actorProfileId: lecturerId,
      snapshot: auditSnapshot(next!, translations),
    });
    if (oldAssetId) {
      await deleteUnreferencedImageAsset(tx, oldAssetId);
    }
    return { ok: true as const, row: next! };
  });

  if (!updated.ok) return updated;
  const banner = await getBannerAdmin(db, bannerId);
  if (!banner) {
    return {
      ok: false,
      failure: {
        status: 404,
        code: 'RESOURCE_NOT_FOUND',
        detail: 'Banner was not found after image replacement',
      },
    };
  }
  return { ok: true, banner, etag: computeBannerEtag(updated.row) };
}

export async function removeBannerImage(
  db: Db,
  lecturerId: string,
  bannerId: string,
  ifMatch: string | null,
): Promise<BannerResult> {
  const updated = await db.transaction(async (tx) => {
    await tx.execute(
      sql`SELECT id FROM app.banners WHERE id = ${bannerId} FOR UPDATE`,
    );
    const [row] = await tx
      .select()
      .from(banners)
      .where(eq(banners.id, bannerId))
      .limit(1);
    if (!row) {
      return {
        ok: false as const,
        failure: {
          status: 404 as const,
          code: 'RESOURCE_NOT_FOUND' as const,
          detail: 'Banner was not found',
        },
      };
    }
    const match = verifyIfMatch(ifMatch, computeBannerEtag(row));
    if (!match.ok) return { ok: false as const, failure: match.failure };

    if (!row.imageAssetId) {
      return { ok: true as const, row, removed: false };
    }

    const oldAssetId = row.imageAssetId;
    const [next] = await tx
      .update(banners)
      .set({
        imageAssetId: null,
        updatedBy: lecturerId,
        updatedAt: new Date(),
      })
      .where(eq(banners.id, bannerId))
      .returning();
    const translations = await tx
      .select()
      .from(bannerTranslations)
      .where(eq(bannerTranslations.bannerId, bannerId));
    await appendAudit(tx, {
      bannerId,
      action: 'image_removed',
      actorProfileId: lecturerId,
      snapshot: auditSnapshot(next!, translations),
    });
    await deleteUnreferencedImageAsset(tx, oldAssetId);
    return { ok: true as const, row: next!, removed: true };
  });

  if (!updated.ok) return updated;
  const banner = await getBannerAdmin(db, bannerId);
  if (!banner) {
    return {
      ok: false,
      failure: {
        status: 404,
        code: 'RESOURCE_NOT_FOUND',
        detail: 'Banner was not found after image removal',
      },
    };
  }
  return { ok: true, banner, etag: computeBannerEtag(updated.row) };
}
