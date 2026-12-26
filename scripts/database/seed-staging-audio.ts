/**
 * Attaches the committed Catch the Point and Language Boost audio to seeded
 * drafts, marks it reviewed, and publishes each activity that becomes ready.
 *
 * Runs as part of `staging:init`. For a staging database that already holds
 * content:
 *   bun scripts/database/seed-staging-audio.ts --confirm-fingerprint <24hex>
 *
 * A published activity, or a draft a Lecturer changed, is reported and left
 * untouched.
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
  vocabConfigurations,
  vocabReferences,
  scenarios,
  userProfiles,
  users,
} from '../../src/infrastructure/database/schema';
import { getAssetStorage } from '../../src/infrastructure/storage';
import type { AssetStoragePort } from '../../src/infrastructure/storage/asset-storage';
import { STAGING_QA_ACCOUNTS } from './qa-accounts';
import {
  QUESTION_AUDIO,
  readStagingAudioManifest,
  VOCAB_AUDIO,
  vocabAudioKey,
  type StagingAudioEntry,
  type StagingAudioSet,
} from './staging-audio-fixtures';
import { SEED_UNITS, type SeedScenario } from './seed-content';
import {
  assertStagingFingerprint,
  assertStagingTargetEnvironment,
} from './staging-target';

type Db = DatabaseClient['db'];
type AudioFile = StagingAudioEntry & { bytes: Uint8Array };
type ActivityType = 'activity' | 'vocab_focus';

export interface StagingAudioSeedReport {
  attached: number;
  published: string[];
  skipped: { activity: string; reason: string }[];
}

/**
 * Practice settings approved by the project owner for staging (ADR-121).
 * They are test values, not academic validation.
 */
const VOCAB_SETTINGS = {
  itemCount: 5,
  minimumScore: '70',
  maxAcademicAttempts: 3,
  selectionPolicy: { policyKey: 'random-unused-first' },
  progressionPolicy: { policyKey: 'retry-until-limit' },
  referenceAudioEnabled: true,
  referenceAudioReplayLimit: 3,
};

/** Reads and verifies every audio file of a set before anything is written. */
async function loadAudioFiles(
  set: StagingAudioSet,
): Promise<Map<string, AudioFile>> {
  const manifest = await readStagingAudioManifest(set);
  const files = new Map<string, AudioFile>();
  for (const { key, text } of set.items()) {
    const entry = manifest[key];
    const file = Bun.file(new URL(`${key}.wav`, set.dir));
    if (!entry || !(await file.exists())) {
      throw new Error(`Seed audio is missing for ${key}`);
    }
    if (
      entry.sourceDigest !== computeTtsSourceDigest({ text, kind: set.kind })
    ) {
      throw new Error(`Seed audio is stale for ${key}; regenerate it`);
    }
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (
      createHash('sha256').update(bytes).digest('hex') !== entry.sha256 ||
      !parsePcmWavBytes(bytes).ok
    ) {
      throw new Error(`Seed audio is corrupt for ${key}`);
    }
    files.set(key, { ...entry, bytes });
  }
  return files;
}

function canonical(value: unknown): string {
  return JSON.stringify(value ?? null);
}

interface SeedContext {
  db: Db;
  storage: AssetStoragePort;
  reviewerId: string;
  now: Date;
}

interface Draft {
  scenarioId: string;
  configurationId: string;
  versionId: string;
  aiConfigurationVersionId: string | null;
}

/** The unpublished draft of one seeded activity, or why it is left alone. */
async function findDraft(
  db: Db,
  unitSlug: string,
  scenarioSlug: string,
  activityType: ActivityType,
): Promise<Draft | string> {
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
        eq(activityConfigurations.activityType, activityType),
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
      and(eq(learningUnits.slug, unitSlug), eq(scenarios.slug, scenarioSlug)),
    )
    .limit(1);
  if (!target) return 'not_seeded';
  if (target.publishedVersionId) return 'already_published';
  if (!target.versionId) return 'no_draft';
  return { ...target, versionId: target.versionId };
}

/** Stores the object and its reviewed asset once, then links it to one item. */
async function attachAudio(
  context: SeedContext,
  input: {
    set: StagingAudioSet;
    audio: AudioFile;
    aiConfigurationVersionId: string | null;
    table: typeof activityQuestions | typeof vocabReferences;
    itemId: string;
  },
): Promise<void> {
  const { db, storage, reviewerId, now } = context;
  const { set, audio, aiConfigurationVersionId, table, itemId } = input;
  const objectKey = `seed-audio/${set.kind}/${audio.sha256}.wav`;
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
        kind: set.kind,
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
          kind: set.kind,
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
      .update(table)
      .set({ audioAssetId: assetId })
      .where(eq(table.id, itemId));
  });
}

/** Publishes a ready draft, or returns why it is not ready. */
async function publishDraft(
  { db, now }: SeedContext,
  draft: Draft,
  activityType: ActivityType,
): Promise<string | null> {
  const readiness = await evaluateActivityConfigReadiness(
    db,
    draft.scenarioId,
    activityType,
  );
  if (!readiness.ready) {
    return readiness.issues.map((issue) => issue.code).join(', ');
  }
  await db.transaction(async (tx) => {
    await tx
      .update(activityConfigurationVersions)
      .set({ sealedAt: now })
      .where(eq(activityConfigurationVersions.id, draft.versionId));
    await tx
      .update(activityConfigurations)
      .set({
        enabled: true,
        publishedVersionId: draft.versionId,
        updatedAt: now,
      })
      .where(eq(activityConfigurations.id, draft.configurationId));
  });
  return null;
}

/** Returns the reason a question bank was skipped, or null once published. */
async function seedQuestionBank(
  context: SeedContext,
  draft: Draft,
  scenario: SeedScenario,
  files: Map<string, AudioFile>,
  report: StagingAudioSeedReport,
): Promise<string | null> {
  const expected = scenario.activity!.questions;
  const rows = await context.db
    .select()
    .from(activityQuestions)
    .where(eq(activityQuestions.configurationVersionId, draft.versionId))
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
  if (!unchanged) return 'questions_edited';

  for (const row of rows) {
    // Audio a Lecturer already generated stays as it is.
    if (row.audioAssetId) continue;
    await attachAudio(context, {
      set: QUESTION_AUDIO,
      audio: files.get(row.sourceKey!)!,
      aiConfigurationVersionId: draft.aiConfigurationVersionId,
      table: activityQuestions,
      itemId: row.id,
    });
    report.attached += 1;
  }
  return publishDraft(context, draft, 'activity');
}

/** Returns the reason a vocabulary list was skipped, or null once published. */
async function seedVocabPool(
  context: SeedContext,
  draft: Draft,
  scenario: SeedScenario,
  files: Map<string, AudioFile>,
  report: StagingAudioSeedReport,
): Promise<string | null> {
  const { db } = context;
  const inDraft = eq(vocabReferences.configurationVersionId, draft.versionId);
  const [settings] = await db
    .select()
    .from(vocabConfigurations)
    .where(eq(vocabConfigurations.configurationVersionId, draft.versionId))
    .limit(1);
  if (!settings) return 'settings_missing';
  const names = Object.keys(VOCAB_SETTINGS) as (keyof typeof VOCAB_SETTINGS)[];
  const unset = names.every((name) => settings[name] === null);
  const applied = names.every((name) =>
    name === 'minimumScore'
      ? Number(settings[name]) === Number(VOCAB_SETTINGS[name])
      : canonical(settings[name]) === canonical(VOCAB_SETTINGS[name]),
  );
  if (!unset && !applied) return 'settings_edited';

  const expected = scenario.vocabFocus!.references;
  const rows = await db.select().from(vocabReferences).where(inDraft);
  const untouched = rows.every(
    (row) =>
      row.eligible &&
      expected.some(
        (reference) =>
          reference.referenceText === row.referenceText &&
          reference.textKind === row.textKind,
      ),
  );
  const missing = expected.filter(
    (reference) =>
      !rows.some((row) => row.referenceText === reference.referenceText),
  );
  // Drafts seeded before sentences were added lack exactly those.
  if (!untouched || missing.some((entry) => entry.textKind !== 'sentence')) {
    return 'references_edited';
  }

  await db.transaction(async (tx) => {
    if (missing.length > 0) {
      const last = Math.max(0, ...rows.map((row) => row.position));
      await tx.insert(vocabReferences).values(
        missing.map((reference, index) => ({
          configurationVersionId: draft.versionId,
          referenceText: reference.referenceText,
          textKind: reference.textKind,
          eligible: true,
          position: last + index + 1,
        })),
      );
    }
    await tx
      .update(vocabConfigurations)
      .set(VOCAB_SETTINGS)
      .where(eq(vocabConfigurations.configurationVersionId, draft.versionId));
  });

  for (const row of await db.select().from(vocabReferences).where(inDraft)) {
    if (row.audioAssetId) continue;
    await attachAudio(context, {
      set: VOCAB_AUDIO,
      audio: files.get(vocabAudioKey(row.referenceText))!,
      aiConfigurationVersionId: draft.aiConfigurationVersionId,
      table: vocabReferences,
      itemId: row.id,
    });
    report.attached += 1;
  }
  return publishDraft(context, draft, 'vocab_focus');
}

export async function seedStagingAudio(input: {
  db: Db;
  storage: AssetStoragePort;
  reviewerId: string;
  now?: Date;
}): Promise<StagingAudioSeedReport> {
  const questionFiles = await loadAudioFiles(QUESTION_AUDIO);
  const vocabFiles = await loadAudioFiles(VOCAB_AUDIO);
  const context = { ...input, now: input.now ?? new Date() };
  const report: StagingAudioSeedReport = {
    attached: 0,
    published: [],
    skipped: [],
  };
  for (const unit of SEED_UNITS) {
    for (const scenario of unit.scenarios) {
      const activities = [
        scenario.activity &&
          (['activity', seedQuestionBank, questionFiles] as const),
        scenario.vocabFocus &&
          (['vocab_focus', seedVocabPool, vocabFiles] as const),
      ];
      for (const entry of activities) {
        if (!entry) continue;
        const [activityType, seed, files] = entry;
        const label = `${unit.slug}/${scenario.slug}/${activityType}`;
        const draft = await findDraft(
          input.db,
          unit.slug,
          scenario.slug,
          activityType,
        );
        const reason =
          typeof draft === 'string'
            ? draft
            : await seed(context, draft, scenario, files, report);
        if (reason) report.skipped.push({ activity: label, reason });
        else report.published.push(label);
      }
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
    const report = await seedStagingAudio({
      db: client.db,
      storage: getAssetStorage(),
      reviewerId: await findQaLecturerId(client.db),
    });
    console.log(JSON.stringify(report, null, 2));
  } catch (error) {
    console.error(
      error instanceof Error ? error.message : 'Staging audio seeding failed',
    );
    process.exitCode = 1;
  } finally {
    if (client) await client.close();
  }
}
