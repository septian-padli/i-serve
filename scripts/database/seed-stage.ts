import { and, eq } from 'drizzle-orm';
import { createDatabaseClient } from '../../src/infrastructure/database/client';
import { users, userProfiles } from '../../src/infrastructure/database/schema';
import { getAssetStorage } from '../../src/infrastructure/storage';
import { seedDevelopmentContent, formatSeedReport } from './seed';
import { seedLocalAccounts } from './seed-accounts';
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
import { seedStatistics } from './seed-statistics';
import { seedSyntheticOperations } from './seed-operations';
import { preflightFullLocalSeed } from './preflight-full-seed';
import { assertFullLocalSeedEnvironment } from './seed-full-guard';
import { seedFullLocalDatabase } from './seed-full';
import { verifyFullLocalSeed } from './seed-verify';
import { formatSeedSummary } from './seed-summary';
import { runMigrations } from './migrate';
import { assertLocalComposeTargets } from './local-compose-guard';
import { resolveSeedDatasetAnchor } from './seed-anchor';

const STAGES = [
  'full',
  'accounts',
  'config',
  'content',
  'audio',
  'banners',
  'legal',
  'practice',
  'assessments',
  'statistics',
  'operations',
  'verify',
  'summary',
  'migrate',
] as const;

async function activeFixtureLecturerId(
  db: ReturnType<typeof createDatabaseClient>['db'],
): Promise<string> {
  const [row] = await db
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
  if (!row)
    throw new Error('Seed the local fixture accounts before this stage');
  return row.id;
}

async function main(stage: (typeof STAGES)[number]): Promise<void> {
  const needsStorage = [
    'full',
    'audio',
    'banners',
    'verify',
    'summary',
  ].includes(stage);
  assertFullLocalSeedEnvironment(process.env, { requireStorage: needsStorage });
  assertLocalComposeTargets({ requireStorage: needsStorage });
  if (stage === 'full') {
    const client = createDatabaseClient(process.env.DATABASE_URL!);
    try {
      const report = await seedFullLocalDatabase(client.db);
      console.log(JSON.stringify(report, null, 2));
      if (!(report.verification as { passed: boolean }).passed)
        process.exitCode = 1;
    } finally {
      await client.close();
    }
    return;
  }
  if (stage === 'migrate') {
    await runMigrations(process.env.DATABASE_URL!);
    console.log('Local database migrations applied.');
    return;
  }
  if (stage === 'accounts') {
    const accounts = await seedLocalAccounts();
    console.log(JSON.stringify(accounts, null, 2));
    return;
  }

  if (stage === 'verify') {
    const preflight = await preflightFullLocalSeed();
    const client = createDatabaseClient(process.env.DATABASE_URL!);
    try {
      const report = await verifyFullLocalSeed(
        client.db,
        getAssetStorage(),
        preflight,
      );
      console.log(JSON.stringify(report, null, 2));
      if (!report.passed) process.exitCode = 1;
    } finally {
      await client.close();
    }
    return;
  }
  if (stage === 'summary') {
    const client = createDatabaseClient(process.env.DATABASE_URL!);
    try {
      console.log(await formatSeedSummary(client));
    } finally {
      await client.close();
    }
    return;
  }

  const client = createDatabaseClient(process.env.DATABASE_URL!);
  try {
    const db = client.db;
    const anchorAt = await resolveSeedDatasetAnchor(db);
    const createdAt = new Date(anchorAt.getTime() - 91 * 86_400_000);
    if (stage === 'config') {
      console.log(
        JSON.stringify(
          await seedSyntheticConfigurations(db, { createdAt }),
          null,
          2,
        ),
      );
    } else if (stage === 'content') {
      console.log(
        formatSeedReport(await seedDevelopmentContent(db, { createdAt })),
      );
    } else if (stage === 'audio') {
      await preflightFullLocalSeed();
      const lecturerId = await activeFixtureLecturerId(db);
      const audio = await seedPersistentDummyAudio(
        db,
        getAssetStorage(),
        lecturerId,
      );
      const conversation = await versionFixtureConversationLimits(db, {
        createdAt,
      });
      const activities = await prepareAndPublishFixtureActivities(db, {
        createdAt,
      });
      const report = { audio, conversation, activities };
      console.log(JSON.stringify(report, null, 2));
      if (
        conversation.conflicts.length ||
        conversation.issues.length ||
        activities.issues.length
      ) {
        process.exitCode = 1;
      }
    } else if (stage === 'banners') {
      const lecturerId = await activeFixtureLecturerId(db);
      console.log(
        JSON.stringify(
          await seedBanners({ db, storage: getAssetStorage(), lecturerId }),
          null,
          2,
        ),
      );
    } else if (stage === 'legal') {
      const lecturerId = await activeFixtureLecturerId(db);
      console.log(
        JSON.stringify(await seedLegalDocuments(db, lecturerId), null, 2),
      );
    } else if (stage === 'practice') {
      console.log(
        JSON.stringify(await seedPracticeFixtures(db, { anchorAt }), null, 2),
      );
    } else if (stage === 'assessments') {
      console.log(
        JSON.stringify(await seedAssessmentFixtures(db, { anchorAt }), null, 2),
      );
    } else if (stage === 'statistics') {
      console.log(
        JSON.stringify(
          { recomputedSessions: await seedStatistics(db) },
          null,
          2,
        ),
      );
    } else {
      console.log(
        JSON.stringify(
          await seedSyntheticOperations(db, { anchorAt }),
          null,
          2,
        ),
      );
    }
  } finally {
    await client.close();
  }
}

if (import.meta.main) {
  const stage = Bun.argv[2]?.replace(/^--/, '') as
    (typeof STAGES)[number] | undefined;
  if (!stage || !STAGES.includes(stage)) {
    console.error(
      `Usage: bun scripts/database/seed-stage.ts --${STAGES.join('|--')}`,
    );
    process.exitCode = 2;
  } else {
    try {
      await main(stage);
    } catch (error) {
      console.error(
        error instanceof Error ? error.message : 'Local seed stage failed',
      );
      process.exitCode = 1;
    }
  }
}
