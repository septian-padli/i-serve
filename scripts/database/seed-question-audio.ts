/**
 * Attaches the committed Catch the Point audio to seeded question drafts, marks
 * it reviewed, and publishes each bank that becomes ready.
 *
 * Runs as part of `staging:init`. For a staging database that already holds
 * content:
 *   bun scripts/database/seed-question-audio.ts --confirm-fingerprint <24hex>
 *
 * A bank that is already published, or whose questions no longer match the
 * fixtures, is reported and left untouched.
 */
import { createHash } from 'node:crypto';
import { and, asc, eq, isNull } from 'drizzle-orm';
import { parsePcmWavBytes } from '../../src/features/activity/audio-validation';
import { evaluateActivityConfigReadiness } from '../../src/features/learning-content/readiness';
import { computeTtsSourceDigest } from '../../src/infrastructure/ai/tts/mock-tts-generator';
import {
  createDatabaseClient,
  type DatabaseClient,
} from '../../src/infrastructure/database/client';
import {
  activityConfigurations,
  activityConfigurationVersions,
  activityQuestions,
  learningAssets,
  learningUnits,
  scenarios,
  userProfiles,
  users,
} from '../../src/infrastructure/database/schema';
import { getAssetStorage } from '../../src/infrastructure/storage';
import type { AssetStoragePort } from '../../src/infrastructure/storage/asset-storage';
import { STAGING_QA_ACCOUNTS } from './qa-accounts';
import {
  QUESTION_AUDIO_DIR,
  readQuestionAudioManifest,
  seedQuestions,
  type QuestionAudioEntry,
} from './question-audio-fixtures';
import { SEED_UNITS, type SeedScenario } from './seed-content';
import {
  assertStagingFingerprint,
  assertStagingTargetEnvironment,
} from './staging-target';

type Db = DatabaseClient['db'];
type AudioFile = QuestionAudioEntry & { bytes: Uint8Array };

export interface QuestionAudioSeedReport {
  attached: number;
  published: string[];
  skipped: { scenario: string; reason: string }[];
}

/** Reads and verifies every audio file before anything is written. */
async function loadAudioFiles(): Promise<Map<string, AudioFile>> {
  const manifest = await readQuestionAudioManifest();
  const files = new Map<string, AudioFile>();
  for (const { sourceKey, questionText } of seedQuestions()) {
    const entry = manifest[sourceKey];
    const file = Bun.file(new URL(`${sourceKey}.wav`, QUESTION_AUDIO_DIR));
    if (!entry || !(await file.exists())) {
      throw new Error(`Question audio is missing for ${sourceKey}`);
    }
    const sourceDigest = computeTtsSourceDigest({
      text: questionText,
      kind: 'activity_question_audio',
    });
    if (entry.sourceDigest !== sourceDigest) {
      throw new Error(
        `Question audio is stale for ${sourceKey}; regenerate it`,
      );
    }
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (
      createHash('sha256').update(bytes).digest('hex') !== entry.sha256 ||
      !parsePcmWavBytes(bytes).ok
    ) {
      throw new Error(`Question audio is corrupt for ${sourceKey}`);
    }
    files.set(sourceKey, { ...entry, bytes });
  }
  return files;
}

function canonical(value: unknown): string {
  return JSON.stringify(value ?? null);
}

async function seedBank(input: {
  db: Db;
  storage: AssetStoragePort;
  reviewerId: string;
  now: Date;
  unitSlug: string;
  scenario: SeedScenario;
  files: Map<string, AudioFile>;
  report: QuestionAudioSeedReport;
}): Promise<void> {
  const { db, storage, reviewerId, now, unitSlug, scenario, files, report } =
    input;
  const label = `${unitSlug}/${scenario.slug}`;
  const skip = (reason: string) =>
    void report.skipped.push({ scenario: label, reason });

  const [target] = await db
    .select({
      scenarioId: scenarios.id,
      configurationId: activityConfigurations.id,
      publishedVersionId: activityConfigurations.publishedVersionId,
      versionId: activityConfigurationVersions.id,
      aiConfigurationVersionId:
        activityConfigurationVersions.aiConfigurationVersionId,
    })
    .from(scenarios)
    .innerJoin(learningUnits, eq(learningUnits.id, scenarios.unitId))
    .innerJoin(
      activityConfigurations,
      and(
        eq(activityConfigurations.scenarioId, scenarios.id),
        eq(activityConfigurations.activityType, 'activity'),
      ),
    )
    .leftJoin(
      activityConfigurationVersions,
      and(
        eq(
          activityConfigurationVersions.configurationId,
          activityConfigurations.id,
        ),
        isNull(activityConfigurationVersions.sealedAt),
      ),
    )
    .where(
      and(eq(learningUnits.slug, unitSlug), eq(scenarios.slug, scenario.slug)),
    )
    .limit(1);
  if (!target) return skip('not_seeded');
  if (target.publishedVersionId) return skip('already_published');
  const { versionId, aiConfigurationVersionId } = target;
  if (!versionId) return skip('no_draft');

  const expected = scenario.activity!.questions;
  const rows = await db
    .select()
    .from(activityQuestions)
    .where(eq(activityQuestions.configurationVersionId, versionId))
    .orderBy(asc(activityQuestions.position));
  const unchanged =
    rows.length === expected.length &&
    expected.every((question) =>
      rows.some(
        (row) =>
          row.eligible &&
          row.sourceKey === question.sourceKey &&
          row.questionText === question.questionText &&
          row.questionType === question.questionType &&
          row.referenceAnswer === question.referenceAnswer &&
          canonical(row.expectedPoints) === canonical(question.expectedPoints),
      ),
    );
  if (!unchanged) return skip('questions_edited');

  for (const row of rows) {
    // Audio a Lecturer already generated stays as it is.
    if (row.audioAssetId) continue;
    const audio = files.get(row.sourceKey!)!;
    const objectKey = `seed-audio/catch-the-point/${audio.sha256}.wav`;
    if (!(await storage.getStoredObject(objectKey))) {
      const stored = await storage.putGeneratedObject({
        objectKey,
        bytes: audio.bytes,
        contentType: 'audio/wav',
      });
      if (stored.sha256 !== audio.sha256) {
        await storage.deleteObject(objectKey);
        throw new Error(`Audio upload verification failed for ${objectKey}`);
      }
    }
    await db.transaction(async (tx) => {
      const [existing] = await tx
        .select({ id: learningAssets.id })
        .from(learningAssets)
        .where(eq(learningAssets.objectKey, objectKey))
        .limit(1);
      const assetId = existing?.id ?? Bun.randomUUIDv7();
      if (!existing) {
        await tx.insert(learningAssets).values({
          id: assetId,
          objectKey,
          kind: 'activity_question_audio',
          contentType: 'audio/wav',
          byteSize: audio.byteSize,
          sha256: audio.sha256,
          sourceDigest: audio.sourceDigest,
          aiConfigurationVersionId,
          generationMetadata: {
            provider: 'gemini-tts',
            synthetic: false,
            seedFixture: true,
            model: audio.model,
            voiceName: audio.voice,
            locale: 'en-US',
            kind: 'activity_question_audio',
            sourceDigest: audio.sourceDigest,
            durationMs: audio.durationMs,
          },
          state: 'ready',
          verifiedAt: now,
          reviewedAt: now,
          reviewedBy: reviewerId,
          createdBy: reviewerId,
        });
      }
      await tx
        .update(activityQuestions)
        .set({ audioAssetId: assetId })
        .where(eq(activityQuestions.id, row.id));
    });
    report.attached += 1;
  }

  const readiness = await evaluateActivityConfigReadiness(
    db,
    target.scenarioId,
    'activity',
  );
  if (!readiness.ready) {
    return skip(readiness.issues.map((issue) => issue.code).join(', '));
  }
  await db.transaction(async (tx) => {
    await tx
      .update(activityConfigurationVersions)
      .set({ sealedAt: now })
      .where(eq(activityConfigurationVersions.id, versionId));
    await tx
      .update(activityConfigurations)
      .set({ enabled: true, publishedVersionId: versionId, updatedAt: now })
      .where(eq(activityConfigurations.id, target.configurationId));
  });
  report.published.push(label);
}

export async function seedCatchThePointAudio(input: {
  db: Db;
  storage: AssetStoragePort;
  reviewerId: string;
  now?: Date;
}): Promise<QuestionAudioSeedReport> {
  const files = await loadAudioFiles();
  const report: QuestionAudioSeedReport = {
    attached: 0,
    published: [],
    skipped: [],
  };
  for (const unit of SEED_UNITS) {
    for (const scenario of unit.scenarios) {
      if (!scenario.activity) continue;
      await seedBank({
        ...input,
        now: input.now ?? new Date(),
        unitSlug: unit.slug,
        scenario,
        files,
        report,
      });
    }
  }
  return report;
}

async function findQaLecturerId(db: Db): Promise<string> {
  const email = STAGING_QA_ACCOUNTS.find(
    (account) => account.role === 'lecturer',
  )!.email;
  const [lecturer] = await db
    .select({ id: userProfiles.id })
    .from(userProfiles)
    .innerJoin(users, eq(users.id, userProfiles.authUserId))
    .where(and(eq(users.email, email), eq(userProfiles.role, 'lecturer')))
    .limit(1);
  if (!lecturer) throw new Error('The staging QA Lecturer does not exist');
  return lecturer.id;
}

if (import.meta.main) {
  let client: DatabaseClient | null = null;
  try {
    const [flag, fingerprint] = Bun.argv.slice(2);
    const target = assertStagingTargetEnvironment(process.env, {
      localRehearsal: false,
    });
    assertStagingFingerprint(
      target,
      flag === '--confirm-fingerprint' ? fingerprint : undefined,
      true,
    );
    client = createDatabaseClient(process.env.DATABASE_URL!);
    const report = await seedCatchThePointAudio({
      db: client.db,
      storage: getAssetStorage(),
      reviewerId: await findQaLecturerId(client.db),
    });
    console.log(JSON.stringify(report, null, 2));
  } catch (error) {
    console.error(
      error instanceof Error ? error.message : 'Question audio seeding failed',
    );
    process.exitCode = 1;
  } finally {
    if (client) await client.close();
  }
}
