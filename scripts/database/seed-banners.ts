import { and, asc, eq, sql } from 'drizzle-orm';
import {
  getStudentDashboardCopy,
  type StudentDashboardCopy,
} from '../../src/features/dashboard/student-dashboard-copy';
import { normalizeBannerImage } from '../../src/features/banners/banner-image';
import type { BannerAction } from '../../src/contracts/dto';
import {
  createDatabaseClient,
  type DatabaseClient,
} from '../../src/infrastructure/database/client';
import {
  bannerAuditEvents,
  banners,
  bannerTranslations,
  learningAssets,
  userProfiles,
} from '../../src/infrastructure/database/schema';
import type { AssetStoragePort } from '../../src/infrastructure/storage/asset-storage';
import { getAssetStorage } from '../../src/infrastructure/storage';
import {
  assertStagingTarget,
  isLoopbackTarget,
  isTestDatabaseName,
  parseDatabaseTarget,
} from './guard';

type Db = DatabaseClient['db'];
type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];
type Slide = StudentDashboardCopy['student']['bannerSlides'][number];

const SEED_ASSET_DIR = new URL(
  '../../public/assets/images/banner/seed/',
  import.meta.url,
);

const USAGE = 'Usage: bun scripts/database/seed-banners.ts --dev | --staging';
/** Fixed seed mode: development keeps loopback-only, staging pins the demo database. */
export type SeedBannersMode = 'development' | 'staging';

/**
 * Stable UUIDv7 identities keep a re-seed deterministic when the banner table
 * is empty again; storage keys derive from the asset ids.
 */
export const SEED_BANNERS = [
  {
    bannerId: '0190d7a0-7a1b-7000-8000-000000000001',
    assetId: '0190d7a0-7a1b-7000-9000-000000000001',
    file: 'banner-01.webp',
    position: 0,
  },
  {
    bannerId: '0190d7a0-7a1b-7000-8000-000000000002',
    assetId: '0190d7a0-7a1b-7000-9000-000000000002',
    file: 'banner-02.webp',
    position: 1,
  },
  {
    bannerId: '0190d7a0-7a1b-7000-8000-000000000003',
    assetId: '0190d7a0-7a1b-7000-9000-000000000003',
    file: 'banner-03.webp',
    position: 2,
  },
] as const;

export interface SeedBannersResult {
  created: number;
}

/** Refuses every database that is not a loopback development target. */
export function assertDevTarget(databaseUrl: string): void {
  const target = parseDatabaseTarget(databaseUrl, 'DATABASE_URL');
  if (!isLoopbackTarget(target)) {
    throw new Error('--dev targets a loopback development database only');
  }
  if (isTestDatabaseName(target.database)) {
    throw new Error('--dev refuses a test-named database; use --test');
  }
}
/**
 * Refuses every banner seed that is not the staging demo database. `--staging`
 * requires a production process and the exact staging Compose target, so the
 * demonstration banners can never reach another host or database.
 */
export function assertStagingBannerTarget(
  databaseUrl: string | undefined,
  nodeEnv: string | undefined = process.env.NODE_ENV,
): void {
  try {
    assertStagingTarget(databaseUrl, nodeEnv);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`Staging banners refused: ${reason}`);
  }
}

type SlideAction = NonNullable<Slide['action']>;

function actionColumns(action: SlideAction | undefined) {
  return {
    actionKind: action?.kind ?? 'none',
    actionRoute: action?.kind === 'route' ? action.route : null,
    actionCustomHref: action?.kind === 'custom' ? action.href : null,
    actionOpenInNewTab: action?.kind === 'custom' ? action.openInNewTab : true,
  };
}

function actionFromRow(row: {
  actionKind: string;
  actionRoute: string | null;
  actionCustomHref: string | null;
  actionOpenInNewTab: boolean;
}): BannerAction | null {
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

function slideCopy(slide: Slide) {
  return {
    badgeLabel: slide.badgeLabel,
    title: slide.title,
    description: slide.description,
    actionLabel: slide.action?.kind ? slide.action.label : '',
    // Empty alternative text marks the artwork as decorative, matching the
    // Student dashboard copy it is seeded from.
    imageAlt: '',
  };
}

async function readSeedAsset(file: string): Promise<Uint8Array> {
  const bytes = await Bun.file(new URL(file, SEED_ASSET_DIR)).arrayBuffer();
  return new Uint8Array(bytes);
}

async function seedOneBanner(
  tx: Tx,
  storage: AssetStoragePort,
  lecturerId: string,
  spec: (typeof SEED_BANNERS)[number],
): Promise<void> {
  const normalized = await normalizeBannerImage(await readSeedAsset(spec.file));
  const objectKey = `banners/${spec.assetId}.webp`;
  await storage.putGeneratedObject({
    objectKey,
    bytes: normalized.bytes,
    contentType: normalized.contentType,
  });

  await tx.insert(learningAssets).values({
    id: spec.assetId,
    objectKey,
    kind: 'image',
    contentType: normalized.contentType,
    byteSize: normalized.byteSize,
    sha256: normalized.sha256,
    state: 'ready',
    verifiedAt: new Date(),
    createdBy: lecturerId,
  });

  const enSlide =
    getStudentDashboardCopy('en').student.bannerSlides[spec.position]!;
  const idSlide =
    getStudentDashboardCopy('id').student.bannerSlides[spec.position]!;

  const [row] = await tx
    .insert(banners)
    .values({
      id: spec.bannerId,
      position: spec.position,
      isActive: true,
      tone: enSlide.tone,
      ...actionColumns(enSlide.action),
      imageAssetId: spec.assetId,
      createdBy: lecturerId,
      updatedBy: lecturerId,
    })
    .returning();

  const translations = await tx
    .insert(bannerTranslations)
    .values([
      { bannerId: spec.bannerId, locale: 'en', ...slideCopy(enSlide) },
      { bannerId: spec.bannerId, locale: 'id', ...slideCopy(idSlide) },
    ])
    .returning();

  const localized = Object.fromEntries(
    translations.map((translation) => [
      translation.locale,
      {
        badgeLabel: translation.badgeLabel,
        title: translation.title,
        description: translation.description,
        actionLabel: translation.actionLabel,
        imageAlt: translation.imageAlt,
      },
    ]),
  );

  await tx.insert(bannerAuditEvents).values({
    bannerId: spec.bannerId,
    action: 'created',
    actorProfileId: lecturerId,
    snapshot: {
      id: row!.id,
      position: row!.position,
      isActive: row!.isActive,
      tone: row!.tone,
      action: actionFromRow(row!),
      locales: localized,
      imageAssetId: row!.imageAssetId,
      createdBy: row!.createdBy,
      updatedBy: row!.updatedBy,
      createdAt: row!.createdAt.toISOString(),
      updatedAt: row!.updatedAt.toISOString(),
    },
  });
}

/**
 * Seeds the three development banners once. An existing banner row means the
 * editorial team already owns the set, so reruns create nothing.
 *
 * Bun loads `.env` automatically for the CLI; tests inject the database client,
 * the storage port and the actor profile instead.
 */
export async function seedBanners(input: {
  db: Db;
  storage: AssetStoragePort;
  lecturerId: string;
}): Promise<SeedBannersResult> {
  return input.db.transaction(async (tx) => {
    await tx.execute(
      sql`SELECT pg_advisory_xact_lock(hashtext('app.banners'))`,
    );
    const [existing] = await tx
      .select({ id: banners.id })
      .from(banners)
      .limit(1);
    if (existing) return { created: 0 };

    for (const spec of SEED_BANNERS) {
      await seedOneBanner(tx, input.storage, input.lecturerId, spec);
    }

    return { created: SEED_BANNERS.length };
  });
}

if (import.meta.main) {
  const flags = Bun.argv.slice(2);
  const mode: SeedBannersMode | undefined =
    flags.length === 1
      ? flags[0] === '--dev'
        ? 'development'
        : flags[0] === '--staging'
          ? 'staging'
          : undefined
      : undefined;
  if (!mode) {
    console.error(USAGE);
    process.exit(1);
  }
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    console.error('DATABASE_URL is required');
    process.exit(1);
  }
  try {
    if (mode === 'staging') assertStagingBannerTarget(databaseUrl);
    else assertDevTarget(databaseUrl);
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }
  if (process.env.ASSET_STORAGE_DRIVER?.trim() !== 's3') {
    console.error(
      mode === 'staging'
        ? 'ASSET_STORAGE_DRIVER=s3 is required; staging uploads the banners to its Garage'
        : 'ASSET_STORAGE_DRIVER=s3 is required; start Garage and set it in .env',
    );
    process.exit(1);
  }
  const client = createDatabaseClient(databaseUrl);
  try {
    const [lecturer] = await client.db
      .select({ id: userProfiles.id })
      .from(userProfiles)
      .where(
        and(
          eq(userProfiles.role, 'lecturer'),
          eq(userProfiles.status, 'active'),
        ),
      )
      .orderBy(asc(userProfiles.createdAt), asc(userProfiles.id))
      .limit(1);
    if (!lecturer) {
      throw new Error(
        'No active Lecturer profile exists to own the banners; seed the accounts first',
      );
    }
    const report = await seedBanners({
      db: client.db,
      storage: getAssetStorage(),
      lecturerId: lecturer.id,
    });
    console.log(
      report.created > 0
        ? `Seeded ${report.created} banner(s).`
        : 'Banners already exist; nothing was seeded.',
    );
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  } finally {
    await client.close();
  }
}
