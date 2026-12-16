import { createHash } from 'node:crypto';
import { and, count, eq, inArray, like } from 'drizzle-orm';
import { computeTtsSourceDigest } from '../../src/infrastructure/ai/tts/mock-tts-generator';
import { parsePcmWavBytes } from '../../src/features/activity/audio-validation';
import type { DatabaseClient } from '../../src/infrastructure/database/client';
import {
  activityConfigurations,
  activityQuestions,
  activityConfigurationVersions,
  activitySessionQuestions,
  assessmentResults,
  banners,
  learningAssets,
  learningUnits,
  practiceSessions,
  scenarios,
  userProfiles,
  users,
  vocabConfigurations,
  vocabReferences,
  studentStatistics,
  studentUnitStatistics,
  studentActivityStatistics,
  unitStatistics,
  scenarioStatistics,
  activityStatistics,
} from '../../src/infrastructure/database/schema';
import { SEED_BANNERS } from './seed-banners';
import { LOCAL_FIXTURE_ACCOUNTS } from './fixtures/accounts';
import { buildPracticeFixtures } from './fixtures/practice-sessions';
import { PRACTICE_OUTCOMES } from './fixtures/practice-sessions';
import { SEED_UNITS } from './seed-content';
import type { AssetStoragePort } from '../../src/infrastructure/storage/asset-storage';
import { assertFullLocalSeedEnvironment } from './seed-full-guard';
import { preflightFullLocalSeed } from './preflight-full-seed';
import { createDatabaseClient } from '../../src/infrastructure/database/client';
import { getAssetStorage } from '../../src/infrastructure/storage';

type Db = DatabaseClient['db'];
const CREATION_KEY_PREFIX = 'local-full-seed:v1:%';
const VOICE_KEY = 'synthetic-en-us-neutral';

export interface SeedVerificationReport {
  passed: boolean;
  counts: Record<string, number>;
  assessmentStatuses: Record<string, number>;
  errors: string[];
  warnings: string[];
}

function sha256(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

export async function verifyFullLocalSeed(
  db: Db,
  storage: AssetStoragePort,
  expectedDummy?: { byteSize: number; sha256: string },
): Promise<SeedVerificationReport> {
  const errors: string[] = [];
  const warnings: string[] = [];
  const counts: Record<string, number> = {};

  const accountRows = await db
    .select({
      email: users.email,
      role: userProfiles.role,
      status: userProfiles.status,
      emailVerified: users.emailVerified,
    })
    .from(users)
    .innerJoin(userProfiles, eq(userProfiles.authUserId, users.id))
    .where(
      inArray(
        users.email,
        LOCAL_FIXTURE_ACCOUNTS.map((account) => account.email),
      ),
    );
  counts.accounts = accountRows.length;
  if (accountRows.length !== LOCAL_FIXTURE_ACCOUNTS.length) {
    errors.push(
      `Expected ${LOCAL_FIXTURE_ACCOUNTS.length} fixture accounts; found ${accountRows.length}`,
    );
  }
  for (const fixture of LOCAL_FIXTURE_ACCOUNTS) {
    const row = accountRows.find((account) => account.email === fixture.email);
    if (
      !row ||
      row.role !== fixture.role ||
      row.status !== fixture.status ||
      row.emailVerified !== fixture.emailVerified
    ) {
      errors.push(`Fixture account state mismatch: ${fixture.email}`);
    }
  }

  const expectedUnits = SEED_UNITS.map((unit) => unit.slug);
  const units = await db
    .select({
      slug: learningUnits.slug,
      publishedVersionId: learningUnits.publishedVersionId,
    })
    .from(learningUnits)
    .where(inArray(learningUnits.slug, expectedUnits));
  counts.primaryUnits = units.length;
  if (units.length !== 2 || units.some((unit) => !unit.publishedVersionId)) {
    errors.push('Expected two published primary learning units');
  }

  const scenarioSpecs = SEED_UNITS.flatMap((unit) =>
    unit.scenarios.map((scenario) => ({ unitSlug: unit.slug, ...scenario })),
  );
  const scenarioSlugs = scenarioSpecs.map((scenario) => scenario.slug);
  const scenarioRows = await db
    .select({
      id: scenarios.id,
      slug: scenarios.slug,
      publishedVersionId: scenarios.publishedVersionId,
    })
    .from(scenarios)
    .where(inArray(scenarios.slug, scenarioSlugs));
  counts.primaryScenarios = scenarioRows.length;
  if (
    scenarioRows.length !== 4 ||
    scenarioRows.some((scenario) => !scenario.publishedVersionId)
  ) {
    errors.push('Expected four published primary scenarios');
  }

  const primaryScenarioIds = scenarioRows.map((scenario) => scenario.id);
  const publishedConfigs = primaryScenarioIds.length
    ? await db
        .select({
          scenarioId: activityConfigurations.scenarioId,
          activityType: activityConfigurations.activityType,
        })
        .from(activityConfigurations)
        .where(
          and(
            inArray(activityConfigurations.scenarioId, primaryScenarioIds),
            eq(activityConfigurations.enabled, true),
          ),
        )
    : [];
  counts.publishedActivities = publishedConfigs.length;
  if (publishedConfigs.length !== 12) {
    errors.push(
      `Expected 12 published primary activities; found ${publishedConfigs.length}`,
    );
  }

  const questionSpecs = scenarioSpecs.flatMap(
    (scenario) =>
      scenario.activity?.questions.map((question) => ({
        scenarioSlug: scenario.slug,
        sourceKey: question.sourceKey,
        text: question.questionText,
      })) ?? [],
  );
  const questionRows = await db
    .select({
      scenarioSlug: scenarios.slug,
      id: activityQuestions.id,
      sourceKey: activityQuestions.sourceKey,
      text: activityQuestions.questionText,
      audioAssetId: activityQuestions.audioAssetId,
    })
    .from(activityConfigurations)
    .innerJoin(scenarios, eq(scenarios.id, activityConfigurations.scenarioId))
    .innerJoin(
      activityConfigurationVersions,
      eq(
        activityConfigurationVersions.id,
        activityConfigurations.publishedVersionId,
      ),
    )
    .innerJoin(
      activityQuestions,
      eq(
        activityQuestions.configurationVersionId,
        activityConfigurationVersions.id,
      ),
    )
    .where(
      and(
        inArray(scenarios.slug, scenarioSlugs),
        eq(activityConfigurations.activityType, 'activity'),
        eq(activityConfigurations.enabled, true),
      ),
    );
  counts.questions = questionRows.length;
  if (
    questionRows.length !== questionSpecs.length ||
    questionSpecs.length !== 80
  ) {
    errors.push(
      `Expected all 80 source questions; found ${questionRows.length}`,
    );
  }
  for (const expected of questionSpecs) {
    if (
      !questionRows.some(
        (row) =>
          row.scenarioSlug === expected.scenarioSlug &&
          row.sourceKey === expected.sourceKey &&
          row.text === expected.text,
      )
    ) {
      errors.push(`Primary question source mismatch: ${expected.sourceKey}`);
    }
  }

  const vocabRows = await db
    .select({
      scenarioSlug: scenarios.slug,
      id: vocabReferences.id,
      text: vocabReferences.referenceText,
      textKind: vocabReferences.textKind,
      audioAssetId: vocabReferences.audioAssetId,
    })
    .from(activityConfigurations)
    .innerJoin(scenarios, eq(scenarios.id, activityConfigurations.scenarioId))
    .innerJoin(
      activityConfigurationVersions,
      eq(
        activityConfigurationVersions.id,
        activityConfigurations.publishedVersionId,
      ),
    )
    .innerJoin(
      vocabConfigurations,
      eq(
        vocabConfigurations.configurationVersionId,
        activityConfigurationVersions.id,
      ),
    )
    .innerJoin(
      vocabReferences,
      eq(
        vocabReferences.configurationVersionId,
        activityConfigurationVersions.id,
      ),
    )
    .where(
      and(
        inArray(scenarios.slug, scenarioSlugs),
        eq(activityConfigurations.activityType, 'vocab_focus'),
        eq(activityConfigurations.enabled, true),
      ),
    );
  const vocabSpecs = scenarioSpecs.flatMap(
    (scenario) =>
      scenario.vocabFocus?.references.map((reference) => ({
        scenarioSlug: scenario.slug,
        text: reference.referenceText,
        textKind: reference.textKind,
      })) ?? [],
  );
  counts.vocabularyReferences = vocabRows.length;
  if (vocabRows.length !== vocabSpecs.length) {
    errors.push(
      `Expected ${vocabSpecs.length} primary vocabulary references; found ${vocabRows.length}`,
    );
  }

  const audioAssociations = [
    ...questionRows.map((row) => ({
      id: row.id,
      text: row.text,
      audioAssetId: row.audioAssetId,
      kind: 'activity_question_audio' as const,
    })),
    ...vocabRows.map((row) => ({
      id: row.id,
      text: row.text,
      audioAssetId: row.audioAssetId,
      kind: 'vocab_example_audio' as const,
    })),
  ];
  counts.audioAssets = 0;
  const assetIds = new Set<string>();
  for (const association of audioAssociations) {
    if (!association.audioAssetId) {
      errors.push(`Missing dummy audio association for ${association.id}`);
      continue;
    }
    const [asset] = await db
      .select()
      .from(learningAssets)
      .where(eq(learningAssets.id, association.audioAssetId))
      .limit(1);
    if (!asset) {
      errors.push(`Missing learning asset ${association.audioAssetId}`);
      continue;
    }
    counts.audioAssets += 1;
    if (assetIds.has(asset.id))
      errors.push(`Audio asset is shared across references: ${asset.id}`);
    assetIds.add(asset.id);
    const expectedSourceDigest = computeTtsSourceDigest({
      text: association.text,
      kind: association.kind,
      voiceKey: VOICE_KEY,
    });
    const metadata = asset.generationMetadata as Record<string, unknown> | null;
    if (
      asset.kind !== association.kind ||
      asset.contentType !== 'audio/wav' ||
      asset.state !== 'ready' ||
      asset.sourceDigest !== expectedSourceDigest ||
      metadata?.provider !== 'mock-tts' ||
      metadata?.dummyFixture !== true ||
      metadata?.synthetic !== true ||
      !asset.reviewedAt ||
      !asset.reviewedBy
    ) {
      errors.push(`Dummy audio asset metadata mismatch: ${asset.id}`);
      continue;
    }
    const stored = await storage.getStoredObject(asset.objectKey);
    if (
      !stored ||
      stored.bytes.byteLength !== asset.byteSize ||
      sha256(stored.bytes) !== asset.sha256 ||
      (expectedDummy !== undefined &&
        (stored.bytes.byteLength !== expectedDummy.byteSize ||
          sha256(stored.bytes) !== expectedDummy.sha256)) ||
      stored.sha256 !== asset.sha256 ||
      stored.contentType !== 'audio/wav'
    ) {
      errors.push(`Garage bytes or metadata mismatch: ${asset.objectKey}`);
      continue;
    }
    const wav = parsePcmWavBytes(stored.bytes);
    if (!wav.ok)
      errors.push(`Stored audio is not valid PCM WAV: ${asset.objectKey}`);
  }

  const bannerIds = SEED_BANNERS.map((banner) => banner.bannerId);
  const bannerRows = await db
    .select({ id: banners.id })
    .from(banners)
    .where(inArray(banners.id, bannerIds));
  counts.banners = bannerRows.length;
  if (bannerRows.length !== 3)
    errors.push(`Expected three seeded banners; found ${bannerRows.length}`);

  const fixtureSessions = await db
    .select({
      id: practiceSessions.id,
      activityType: practiceSessions.activityType,
      creationKey: practiceSessions.creationKey,
      interactionStatus: practiceSessions.interactionStatus,
      createdAt: practiceSessions.createdAt,
      startedAt: practiceSessions.startedAt,
      endedAt: practiceSessions.endedAt,
    })
    .from(practiceSessions)
    .where(like(practiceSessions.creationKey, CREATION_KEY_PREFIX));
  counts.practiceSessions = fixtureSessions.length;
  if (fixtureSessions.length !== 300)
    errors.push(
      `Expected 300 fixture sessions; found ${fixtureSessions.length}`,
    );
  for (const activityType of ['conversation', 'activity', 'vocab_focus']) {
    const actual = fixtureSessions.filter(
      (row) => row.activityType === activityType,
    ).length;
    counts[`practice:${activityType}`] = actual;
    if (actual !== 100)
      errors.push(`Expected 100 ${activityType} sessions; found ${actual}`);
  }
  const fixtureKeys = new Set(
    buildPracticeFixtures().map((fixture) => fixture.creationKey),
  );
  if (fixtureSessions.some((row) => !fixtureKeys.has(row.creationKey))) {
    errors.push('Unexpected fixture practice creation key found');
  }
  const expectedByKey = new Map<
    string,
    ReturnType<typeof buildPracticeFixtures>[number]
  >(
    buildPracticeFixtures().map(
      (fixture) => [fixture.creationKey, fixture] as const,
    ),
  );
  const expectedInteractionStatus = {
    completed_scored: 'finished',
    assessment_pending: 'finished',
    failed: 'failed',
    completed_withheld: 'finished',
    cancelled: 'cancelled',
    in_progress: 'active',
  } as const;
  for (const session of fixtureSessions) {
    const fixture = expectedByKey.get(session.creationKey);
    if (!fixture) continue;
    if (
      session.interactionStatus !==
        expectedInteractionStatus[fixture.outcome] ||
      session.createdAt.getTime() !== fixture.createdAt.getTime() ||
      session.startedAt === null ||
      session.startedAt <= session.createdAt ||
      (session.interactionStatus === 'active') !== (session.endedAt === null) ||
      (session.endedAt !== null &&
        (session.startedAt === null || session.endedAt <= session.startedAt))
    ) {
      errors.push(
        `Practice lifecycle/timestamp mismatch: ${session.creationKey}`,
      );
    }
  }
  for (const outcome of PRACTICE_OUTCOMES) {
    const expectedKeys = buildPracticeFixtures()
      .filter((fixture) => fixture.outcome === outcome)
      .map((fixture) => fixture.creationKey);
    const actual = fixtureSessions.filter((session) =>
      expectedKeys.includes(session.creationKey),
    ).length;
    counts[`outcome:${outcome}`] = actual;
    if (actual !== expectedKeys.length) {
      errors.push(`Practice outcome count mismatch: ${outcome}`);
    }
  }

  const activitySessionIds = fixtureSessions
    .filter((session) => session.activityType === 'activity')
    .map((session) => session.id);
  const selectedQuestions = activitySessionIds.length
    ? await db
        .select({
          sessionId: activitySessionQuestions.sessionId,
          questionId: activitySessionQuestions.questionId,
          questionType: activityQuestions.questionType,
        })
        .from(activitySessionQuestions)
        .innerJoin(
          activityQuestions,
          eq(activityQuestions.id, activitySessionQuestions.questionId),
        )
        .where(inArray(activitySessionQuestions.sessionId, activitySessionIds))
    : [];
  for (const sessionId of activitySessionIds) {
    const selections = selectedQuestions.filter(
      (selection) => selection.sessionId === sessionId,
    );
    const categories = selections.reduce<Record<string, number>>(
      (result, selection) => {
        const category = selection.questionType ?? 'unknown';
        result[category] = (result[category] ?? 0) + 1;
        return result;
      },
      {},
    );
    if (
      selections.length !== 5 ||
      new Set(selections.map((selection) => selection.questionId)).size !== 5 ||
      categories.case_study !== 2 ||
      categories.true_false !== 1 ||
      categories.sentence_completion !== 1 ||
      categories.short_answer !== 1
    ) {
      errors.push(`Catch the Point question selection mismatch: ${sessionId}`);
    }
  }
  counts.activityQuestionSelections = selectedQuestions.length;

  const fixtureSessionIds = fixtureSessions.map((session) => session.id);
  const results = fixtureSessionIds.length
    ? await db
        .select({
          status: assessmentResults.status,
          sessionId: assessmentResults.sessionId,
          finalScore: assessmentResults.finalScore,
        })
        .from(assessmentResults)
        .where(inArray(assessmentResults.sessionId, fixtureSessionIds))
    : [];
  const assessmentStatuses = Object.fromEntries(
    [...new Set(results.map((result) => result.status))].map((status) => [
      status,
      results.filter((result) => result.status === status).length,
    ]),
  );
  counts.assessmentResults = results.length;
  for (const result of results) {
    if ((result.status === 'completed') !== (result.finalScore !== null)) {
      errors.push(
        `Assessment final score does not match its status: ${result.sessionId}`,
      );
    }
  }
  for (const activityType of ['conversation', 'activity', 'vocab_focus']) {
    const typeSessions = fixtureSessions.filter(
      (session) => session.activityType === activityType,
    );
    const typeResults = results.filter((result) =>
      typeSessions.some((session) => session.id === result.sessionId),
    );
    const expectedCompleted = activityType === 'conversation' ? 70 : 0;
    const expectedWithheld = activityType === 'conversation' ? 5 : 75;
    const actual = (status: string) =>
      typeResults.filter((result) => result.status === status).length;
    if (
      actual('completed') !== expectedCompleted ||
      actual('pending') !== 8 ||
      actual('failed') !== 8 ||
      actual('withheld') !== expectedWithheld
    ) {
      errors.push(`Assessment distribution mismatch for ${activityType}`);
    }
  }
  for (const session of fixtureSessions) {
    if (
      ['active', 'cancelled'].includes(session.interactionStatus) &&
      results.some((result) => result.sessionId === session.id)
    ) {
      errors.push(
        `Active or cancelled session has an assessment result: ${session.id}`,
      );
    }
  }

  const statistics = [
    ['student_statistics', studentStatistics],
    ['student_unit_statistics', studentUnitStatistics],
    ['student_activity_statistics', studentActivityStatistics],
    ['unit_statistics', unitStatistics],
    ['scenario_statistics', scenarioStatistics],
    ['activity_statistics', activityStatistics],
  ] as const;
  for (const [name, table] of statistics) {
    const [row] = await db.select({ value: count() }).from(table);
    counts[name] = row?.value ?? 0;
    if ((row?.value ?? 0) === 0)
      errors.push(`Statistics aggregate is empty: ${name}`);
  }

  if (!results.length)
    warnings.push('No fixture assessment results are present');
  return {
    passed: errors.length === 0,
    counts,
    assessmentStatuses,
    errors,
    warnings,
  };
}

if (import.meta.main) {
  try {
    assertFullLocalSeedEnvironment();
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
  } catch (error) {
    console.error(
      error instanceof Error ? error.message : 'Full seed verification failed',
    );
    process.exitCode = 1;
  }
}
