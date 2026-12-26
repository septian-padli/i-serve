import { and, asc, eq } from 'drizzle-orm';
import { seedDevelopmentContent } from './seed';
import { seedFullLocalAccounts } from './seed-local-accounts';
import { seedSyntheticConfigurations } from './seed-config';
import {
  prepareAndPublishFixtureActivities,
  seedPersistentDummyAudio,
  versionFixtureConversationLimits,
} from './seed-audio';
import { seedBanners } from './seed-banners';
import { seedLegalDocuments } from './seed-legal-documents';
import { seedPracticeFixtures } from './seed-practice';
import { seedAssessmentFixtures } from './seed-assessments';
import { seedSyntheticOperations } from './seed-operations';
import { seedStatistics } from './seed-statistics';
import { verifyFullLocalSeed } from './seed-verify';
import { preflightFullLocalSeed } from './preflight-full-seed';
import { assertFullLocalSeedEnvironment } from './seed-full-guard';
import {
  createDatabaseClient,
  type DatabaseClient,
} from '../../src/infrastructure/database/client';
import {
  activityConfigurations,
  learningUnits,
  scenarios,
  users,
  userProfiles,
} from '../../src/infrastructure/database/schema';
import { getAssetStorage } from '../../src/infrastructure/storage';
import type { AssetStoragePort } from '../../src/infrastructure/storage/asset-storage';
import { SEED_UNITS } from './seed-content';
import { resolveSeedDatasetAnchor } from './seed-anchor';

type Db = DatabaseClient['db'];

export interface SeedFullLocalOptions {
  storage?: AssetStoragePort;
  /** Runtime-injected fixture password; defaults to LOCAL_SEED_ACCOUNT_PASSWORD. */
  accountPassword?: string;
  preflight?: {
    byteSize: number;
    sha256: string;
    durationMs: number;
  };
  assertEnvironment?: () => void;
  tolerateExistingAccountDrift?: boolean;
}

async function fixtureLecturerId(db: Db): Promise<string> {
  const [lecturer] = await db
    .select({ id: userProfiles.id })
    .from(userProfiles)
    .innerJoin(users, eq(users.id, userProfiles.authUserId))
    .where(
      and(
        eq(users.email, 'dosen@example.com'),
        eq(userProfiles.role, 'lecturer'),
        eq(userProfiles.status, 'active'),
      ),
    )
    .limit(1);
  if (!lecturer) throw new Error('Active local fixture Lecturer is missing');
  return lecturer.id;
}

async function assertPrimaryContent(db: Db): Promise<void> {
  const units = await db
    .select({ slug: learningUnits.slug })
    .from(learningUnits);
  const unitSlugs = new Set(units.map((unit) => unit.slug));
  const expectedSlugs = new Set(SEED_UNITS.map((unit) => unit.slug));
  if ([...expectedSlugs].some((slug) => !unitSlugs.has(slug))) {
    throw new Error(
      'Full local seed requires the Unit 2 and Unit 5 source fixtures',
    );
  }
  const scenariosFound = await db
    .select({ slug: scenarios.slug })
    .from(scenarios)
    .orderBy(asc(scenarios.slug));
  const expectedScenarios = SEED_UNITS.flatMap((unit) =>
    unit.scenarios.map((scenario) => scenario.slug),
  );
  if (
    expectedScenarios.some(
      (slug) => !scenariosFound.some((row) => row.slug === slug),
    )
  ) {
    throw new Error('One or more primary source scenarios are missing');
  }
  const primaryScenarioSlugs = new Set(expectedScenarios);
  const primaryPublished = await db
    .select({
      scenarioSlug: scenarios.slug,
      activityType: activityConfigurations.activityType,
      publishedVersionId: activityConfigurations.publishedVersionId,
    })
    .from(activityConfigurations)
    .innerJoin(scenarios, eq(scenarios.id, activityConfigurations.scenarioId))
    .where(eq(activityConfigurations.enabled, true));
  const relevant = primaryPublished.filter(
    (row) =>
      primaryScenarioSlugs.has(row.scenarioSlug) &&
      row.publishedVersionId !== null,
  );
  const expectedActivityTypes = ['conversation', 'activity', 'vocab_focus'];
  if (
    relevant.length !== 12 ||
    expectedScenarios.some((slug) =>
      expectedActivityTypes.some(
        (type) =>
          relevant.filter(
            (row) => row.scenarioSlug === slug && row.activityType === type,
          ).length !== 1,
      ),
    )
  ) {
    throw new Error(
      'All four primary scenarios must publish each of the three activities',
    );
  }
}

/** Runs every local seed stage without resetting or deleting existing data. */
export async function seedFullLocalDatabase(
  db: Db,
  options: SeedFullLocalOptions = {},
): Promise<Record<string, unknown>> {
  (options.assertEnvironment ?? assertFullLocalSeedEnvironment)();
  const preflight =
    options.preflight ??
    (await preflightFullLocalSeed({
      checkPracticeCompatibility: true,
      checkGarageWrite: true,
      checkAccountPassword: options.accountPassword === undefined,
    }));
  const storage = options.storage ?? getAssetStorage();
  const anchorAt = await resolveSeedDatasetAnchor(db);
  const createdAt = new Date(anchorAt.getTime() - 91 * 86_400_000);
  const accounts = await seedFullLocalAccounts(db, {
    anchorAt,
    ...(options.accountPassword === undefined
      ? {}
      : { password: options.accountPassword }),
  });
  if (accounts.conflicts.length && !options.tolerateExistingAccountDrift) {
    throw new Error(
      `Local fixture account conflicts: ${accounts.conflicts.join(', ')}`,
    );
  }
  const lecturerId = await fixtureLecturerId(db);
  const configs = await seedSyntheticConfigurations(db, { createdAt });
  const content = await seedDevelopmentContent(db, { createdAt });
  const audio = await seedPersistentDummyAudio(db, storage, lecturerId);
  const versionedConversation = await versionFixtureConversationLimits(db, {
    createdAt,
  });
  if (
    versionedConversation.conflicts.length ||
    versionedConversation.issues.length
  ) {
    throw new Error(
      [
        ...versionedConversation.conflicts,
        ...versionedConversation.issues,
      ].join('\n'),
    );
  }
  const activities = await prepareAndPublishFixtureActivities(db, {
    createdAt,
  });
  if (activities.issues.length) throw new Error(activities.issues.join('\n'));
  const banners = await seedBanners({ db, storage, lecturerId });
  const legalSeed = await seedLegalDocuments(db, lecturerId);
  await assertPrimaryContent(db);
  const practice = await seedPracticeFixtures(db, { anchorAt });
  const assessments = await seedAssessmentFixtures(db, { anchorAt });
  const operations = await seedSyntheticOperations(db, { anchorAt });
  const statistics = await seedStatistics(db);
  const verification = await verifyFullLocalSeed(db, storage, preflight);
  return {
    environment: 'local development',
    datasetAnchor: anchorAt.toISOString(),
    dummyAudioPreflight: {
      byteSize: preflight.byteSize,
      sha256: preflight.sha256,
      durationMs: preflight.durationMs,
    },
    accounts,
    configurations: configs,
    content,
    conversationVersions: versionedConversation,
    audio,
    activityPublication: activities,
    banners,
    legalDocuments: legalSeed,
    practice,
    assessments,
    operations,
    statistics,
    verification,
  };
}

if (import.meta.main) {
  try {
    assertFullLocalSeedEnvironment();
    const databaseUrl = process.env.DATABASE_URL!;
    const client = createDatabaseClient(databaseUrl);
    try {
      const report = await seedFullLocalDatabase(client.db);
      console.log(JSON.stringify(report, null, 2));
      if (!(report.verification as { passed: boolean }).passed) {
        process.exitCode = 1;
      }
    } finally {
      await client.close();
    }
  } catch (error) {
    console.error(
      error instanceof Error ? error.message : 'Full local seed failed',
    );
    process.exitCode = 1;
  }
}
