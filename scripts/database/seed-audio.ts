import { createHash } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { computeTtsSourceDigest } from '../../src/infrastructure/ai/tts/mock-tts-generator';
import type { TtsAudioKind } from '../../src/infrastructure/ai/tts/types';
import { parsePcmWavBytes } from '../../src/features/activity/audio-validation';
import { evaluateActivityConfigReadiness } from '../../src/features/learning-content/readiness';
import type { DatabaseClient } from '../../src/infrastructure/database/client';
import {
  activityConfigurations,
  activityConfigurationVersions,
  activityQuestions,
  conversationConfigurations,
  learningAssets,
  spokenActivityConfigurations,
  scenarios,
  vocabConfigurations,
  vocabReferences,
} from '../../src/infrastructure/database/schema';
import type { AssetStoragePort } from '../../src/infrastructure/storage/asset-storage';
import { SEED_UNITS } from './seed-content';

type Db = DatabaseClient['db'];
type SeedTx = Parameters<Parameters<Db['transaction']>[0]>[0];
const AUDIO_SOURCE = new URL(
  '../../public/assets/audio/tts/questions/dummy-audio.wav',
  import.meta.url,
);
const VOICE_KEY = 'synthetic-en-us-neutral';
const FIXTURE_SCENARIOS = new Map(
  SEED_UNITS.flatMap((unit) =>
    unit.scenarios.map((scenario) => [scenario.slug, scenario] as const),
  ),
);

function deterministicUuidV7(seed: string): string {
  const bytes = createHash('sha256').update(seed).digest().subarray(0, 16);
  bytes[6] = (bytes[6]! & 0x0f) | 0x70;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = bytes.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export interface DummyAudioPreflight {
  bytes: Uint8Array;
  sha256: string;
  byteSize: number;
  durationMs: number;
}

export interface DummyAudioSeedReport {
  created: number;
  existing: number;
  repaired: number;
  conflicts: string[];
  durationMs: number;
}

export interface ActivityPublicationReport {
  published: number;
  skipped: number;
  issues: string[];
}

export interface ConversationLimitVersionReport {
  created: number;
  existing: number;
  conflicts: string[];
  issues: string[];
}

function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.entries(value as Record<string, unknown>)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, entry]) => `${JSON.stringify(key)}:${stableJson(entry)}`)
      .join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

function serializeSeedFacts(
  facts: NonNullable<
    (typeof SEED_UNITS)[number]['scenarios'][number]['conversation']
  >['simulationFacts'],
) {
  return Object.fromEntries(
    facts.map((fact) => [
      fact.key,
      { description: fact.description, value: fact.value },
    ]),
  );
}

export async function validateDummyAudioSource(
  file = Bun.file(AUDIO_SOURCE),
): Promise<DummyAudioPreflight> {
  if (!(await file.exists()))
    throw new Error(`Required dummy WAV is missing: ${AUDIO_SOURCE.pathname}`);
  const bytes = new Uint8Array(await file.arrayBuffer());
  const parsed = parsePcmWavBytes(bytes);
  if (!parsed.ok)
    throw new Error(`Dummy WAV is invalid or unsupported: ${parsed.reason}`);
  if (parsed.channels !== 1 || parsed.bitsPerSample !== 16) {
    throw new Error(
      `Dummy WAV must be mono 16-bit PCM; received ${parsed.channels} channel(s), ${parsed.bitsPerSample}-bit PCM`,
    );
  }
  return {
    bytes,
    sha256: createHash('sha256').update(bytes).digest('hex'),
    byteSize: bytes.byteLength,
    durationMs: parsed.durationMs,
  };
}

async function seedOne(
  db: Db,
  storage: AssetStoragePort,
  lecturerId: string,
  source: DummyAudioPreflight,
  item: {
    id: string;
    fixtureKey: string;
    configurationVersionId: string;
    text: string;
    kind: TtsAudioKind;
    table: 'question' | 'vocab';
  },
): Promise<'created' | 'existing' | 'repaired' | 'conflict'> {
  const [version] = await db
    .select({
      aiConfigurationVersionId:
        activityConfigurationVersions.aiConfigurationVersionId,
    })
    .from(activityConfigurationVersions)
    .where(eq(activityConfigurationVersions.id, item.configurationVersionId))
    .limit(1);
  if (!version || !item.text.trim()) return 'conflict';
  const sourceDigest = computeTtsSourceDigest({
    text: item.text,
    kind: item.kind,
    voiceKey: VOICE_KEY,
  });
  const itemDigest = createHash('sha256')
    .update(`${item.table}:${item.fixtureKey}:${sourceDigest}`)
    .digest('hex');
  const objectKey = `development-fixtures/dummy-audio/${item.kind}/${itemDigest}.wav`;
  const [asset] = await db
    .select()
    .from(learningAssets)
    .where(eq(learningAssets.objectKey, objectKey))
    .limit(1);
  const association =
    item.table === 'question' ? activityQuestions : vocabReferences;
  const [current] = await db
    .select({ audioAssetId: association.audioAssetId })
    .from(association)
    .where(eq(association.id, item.id))
    .limit(1);
  if (current?.audioAssetId && (!asset || current.audioAssetId !== asset.id))
    return 'conflict';

  if (asset) {
    const stored = await storage.getStoredObject(objectKey);
    const metadata = asset.generationMetadata as Record<string, unknown> | null;
    if (
      asset.sourceDigest !== sourceDigest ||
      asset.byteSize !== source.byteSize ||
      asset.sha256 !== source.sha256 ||
      metadata?.dummyFixture !== true
    )
      return 'conflict';
    if (!stored) {
      let createdObject = false;
      const restored = await storage.putGeneratedObject({
        objectKey,
        bytes: source.bytes,
        contentType: 'audio/wav',
      });
      createdObject = true;
      if (
        restored.byteSize !== source.byteSize ||
        restored.sha256 !== source.sha256
      ) {
        if (createdObject) await storage.deleteObject(objectKey);
        throw new Error(`Garage repair verification failed for ${objectKey}`);
      }
      if (!current?.audioAssetId)
        await db
          .update(association)
          .set({ audioAssetId: asset.id })
          .where(eq(association.id, item.id));
      return 'repaired';
    }
    if (
      stored.bytes.byteLength !== source.byteSize ||
      createHash('sha256').update(stored.bytes).digest('hex') !== source.sha256
    )
      return 'conflict';
    if (!current?.audioAssetId) {
      await db
        .update(association)
        .set({ audioAssetId: asset.id })
        .where(eq(association.id, item.id));
      return 'repaired';
    }
    return 'existing';
  }

  const priorObject = await storage.getStoredObject(objectKey);
  if (
    priorObject &&
    (priorObject.bytes.byteLength !== source.byteSize ||
      createHash('sha256').update(priorObject.bytes).digest('hex') !==
        source.sha256)
  )
    return 'conflict';
  let createdObject = false;
  if (!priorObject) {
    const stored = await storage.putGeneratedObject({
      objectKey,
      bytes: source.bytes,
      contentType: 'audio/wav',
    });
    createdObject = true;
    if (
      stored.byteSize !== source.byteSize ||
      stored.sha256 !== source.sha256
    ) {
      if (createdObject) await storage.deleteObject(objectKey);
      throw new Error(`Garage verification failed for ${objectKey}`);
    }
  }
  const assetId = deterministicUuidV7(
    `iserve-dummy-audio:${item.table}:${item.fixtureKey}:${sourceDigest}`,
  );
  const now = new Date();
  try {
    await db.transaction(async (tx: SeedTx) => {
      await tx.insert(learningAssets).values({
        id: assetId,
        objectKey,
        kind: item.kind,
        contentType: 'audio/wav',
        byteSize: source.byteSize,
        sha256: source.sha256,
        sourceDigest,
        aiConfigurationVersionId: version.aiConfigurationVersionId,
        generationMetadata: {
          provider: 'mock-tts',
          synthetic: true,
          dummyFixture: true,
          source: 'owner-supplied-local-wav',
          voiceKey: VOICE_KEY,
          sourceDigest,
          contentSha256: source.sha256,
          byteSize: source.byteSize,
          durationMs: source.durationMs,
          note: 'Placeholder bytes do not represent pronunciation of the associated text.',
        },
        state: 'ready',
        verifiedAt: now,
        reviewedAt: now,
        reviewedBy: lecturerId,
        createdBy: lecturerId,
      });
      await tx
        .update(association)
        .set({ audioAssetId: assetId })
        .where(eq(association.id, item.id));
    });
  } catch (error) {
    const [committed] = await db
      .select({ id: learningAssets.id })
      .from(learningAssets)
      .where(eq(learningAssets.objectKey, objectKey))
      .limit(1);
    if (!committed && createdObject) await storage.deleteObject(objectKey);
    throw error;
  }
  return 'created';
}

/** Seeds one persistent Garage object per question/reference without calling any provider. */
export async function seedPersistentDummyAudio(
  db: Db,
  storage: AssetStoragePort,
  lecturerId: string,
): Promise<DummyAudioSeedReport> {
  const source = await validateDummyAudioSource();
  const report: DummyAudioSeedReport = {
    created: 0,
    existing: 0,
    repaired: 0,
    conflicts: [],
    durationMs: source.durationMs,
  };
  const questions = await db
    .select({
      id: activityQuestions.id,
      configurationVersionId: activityQuestions.configurationVersionId,
      text: activityQuestions.questionText,
      sourceKey: activityQuestions.sourceKey,
      scenarioSlug: scenarios.slug,
    })
    .from(activityQuestions)
    .innerJoin(
      activityConfigurationVersions,
      eq(
        activityConfigurationVersions.id,
        activityQuestions.configurationVersionId,
      ),
    )
    .innerJoin(
      activityConfigurations,
      eq(
        activityConfigurations.id,
        activityConfigurationVersions.configurationId,
      ),
    )
    .innerJoin(scenarios, eq(scenarios.id, activityConfigurations.scenarioId));
  const references = await db
    .select({
      id: vocabReferences.id,
      configurationVersionId: vocabReferences.configurationVersionId,
      text: vocabReferences.referenceText,
      position: vocabReferences.position,
      scenarioSlug: scenarios.slug,
    })
    .from(vocabReferences)
    .innerJoin(
      activityConfigurationVersions,
      eq(
        activityConfigurationVersions.id,
        vocabReferences.configurationVersionId,
      ),
    )
    .innerJoin(
      activityConfigurations,
      eq(
        activityConfigurations.id,
        activityConfigurationVersions.configurationId,
      ),
    )
    .innerJoin(scenarios, eq(scenarios.id, activityConfigurations.scenarioId));
  const expectedQuestionKeys = new Set(
    SEED_UNITS.flatMap((unit) =>
      unit.scenarios.flatMap(
        (scenario) =>
          scenario.activity?.questions.map((question) => question.sourceKey) ??
          [],
      ),
    ),
  );
  for (const item of [
    ...questions
      .filter(
        (row) =>
          FIXTURE_SCENARIOS.has(row.scenarioSlug) &&
          row.sourceKey &&
          expectedQuestionKeys.has(row.sourceKey),
      )
      .map((row) => ({
        ...row,
        fixtureKey: row.sourceKey!,
        kind: 'activity_question_audio' as const,
        table: 'question' as const,
      })),
    ...references
      .filter(
        (row) =>
          FIXTURE_SCENARIOS.has(row.scenarioSlug) &&
          FIXTURE_SCENARIOS.get(row.scenarioSlug)?.vocabFocus?.references.some(
            (ref) => ref.referenceText === row.text,
          ),
      )
      .map((row) => ({
        ...row,
        fixtureKey: `${row.scenarioSlug}:${row.position}:${row.text}`,
        kind: 'vocab_example_audio' as const,
        table: 'vocab' as const,
      })),
  ]) {
    const status = await seedOne(db, storage, lecturerId, source, item);
    if (status === 'conflict') report.conflicts.push(item.id);
    else report[status] += 1;
  }
  if (report.conflicts.length)
    throw new Error(
      `Dummy audio seed found ${report.conflicts.length} conflicting asset association(s)`,
    );
  return report;
}

/** Applies local-only parameters and publishes only drafts identical to supplied fixture banks. */
export async function prepareAndPublishFixtureActivities(
  db: Db,
  options: { createdAt?: Date } = {},
): Promise<ActivityPublicationReport> {
  const report: ActivityPublicationReport = {
    published: 0,
    skipped: 0,
    issues: [],
  };
  for (const unit of SEED_UNITS) {
    for (const scenario of unit.scenarios) {
      for (const activityType of ['activity', 'vocab_focus'] as const) {
        const [scenarioRow] = await db
          .select({ id: scenarios.id })
          .from(scenarios)
          .where(eq(scenarios.slug, scenario.slug))
          .limit(1);
        if (!scenarioRow) {
          report.skipped += 1;
          continue;
        }
        const [configuration] = await db
          .select()
          .from(activityConfigurations)
          .where(
            and(
              eq(activityConfigurations.scenarioId, scenarioRow.id),
              eq(activityConfigurations.activityType, activityType),
            ),
          )
          .limit(1);
        if (
          !configuration ||
          configuration.enabled ||
          configuration.publishedVersionId
        ) {
          report.skipped += 1;
          continue;
        }
        const [version] = await db
          .select()
          .from(activityConfigurationVersions)
          .where(
            and(
              eq(
                activityConfigurationVersions.configurationId,
                configuration.id,
              ),
              eq(activityConfigurationVersions.activityType, activityType),
            ),
          )
          .limit(1);
        if (
          !version ||
          version.sealedAt ||
          !['{}', '{"localFullSeed":true}'].includes(
            JSON.stringify(version.trainingParameters),
          )
        ) {
          report.skipped += 1;
          continue;
        }

        if (activityType === 'activity') {
          const expected = scenario.activity?.questions ?? [];
          const actual = await db
            .select()
            .from(activityQuestions)
            .where(eq(activityQuestions.configurationVersionId, version.id));
          if (
            actual.length !== expected.length ||
            expected.some(
              (q) =>
                !actual.some(
                  (row) =>
                    row.sourceKey === q.sourceKey &&
                    row.questionText === q.questionText,
                ),
            )
          ) {
            report.skipped += 1;
            continue;
          }
          const [spoken] = await db
            .select()
            .from(spokenActivityConfigurations)
            .where(
              eq(
                spokenActivityConfigurations.configurationVersionId,
                version.id,
              ),
            )
            .limit(1);
          const spokenDefaults = {
            replayLimit: spoken?.replayLimit ?? null,
            maxAnswerDurationMs: spoken?.maxAnswerDurationMs ?? null,
            maxAnswerSubmissions: spoken?.maxAnswerSubmissions ?? null,
          };
          const spokenAlreadyConfigured =
            spokenDefaults.replayLimit === 3 &&
            spokenDefaults.maxAnswerDurationMs === 60_000 &&
            spokenDefaults.maxAnswerSubmissions === 3;
          const spokenUnconfigured =
            spokenDefaults.replayLimit === null &&
            spokenDefaults.maxAnswerDurationMs === null &&
            spokenDefaults.maxAnswerSubmissions === null;
          if (
            !spoken ||
            spoken.questionBankMode !== 'categorized' ||
            (!spokenUnconfigured && !spokenAlreadyConfigured) ||
            (spokenAlreadyConfigured &&
              JSON.stringify(version.trainingParameters) !==
                '{"localFullSeed":true}')
          ) {
            report.skipped += 1;
            continue;
          }
          if (!spokenAlreadyConfigured) {
            await db.transaction(async (tx) => {
              await tx
                .update(spokenActivityConfigurations)
                .set({
                  replayLimit: 3,
                  maxAnswerDurationMs: 60_000,
                  maxAnswerSubmissions: 3,
                })
                .where(
                  eq(
                    spokenActivityConfigurations.configurationVersionId,
                    version.id,
                  ),
                );
              await tx
                .update(activityConfigurationVersions)
                .set({ trainingParameters: { localFullSeed: true } })
                .where(eq(activityConfigurationVersions.id, version.id));
            });
          }
        } else {
          const expected = scenario.vocabFocus?.references ?? [];
          const actual = await db
            .select()
            .from(vocabReferences)
            .where(eq(vocabReferences.configurationVersionId, version.id));
          if (
            actual.length !== expected.length ||
            expected.some(
              (r) =>
                !actual.some(
                  (row) =>
                    row.referenceText === r.referenceText &&
                    row.textKind === r.textKind,
                ),
            )
          ) {
            report.skipped += 1;
            continue;
          }
          const [vocab] = await db
            .select()
            .from(vocabConfigurations)
            .where(eq(vocabConfigurations.configurationVersionId, version.id))
            .limit(1);
          const expectedVocab = {
            itemCount: 5,
            minimumScore: '70',
            maxAcademicAttempts: 3,
            selectionPolicy: { policyKey: 'random-unused-first' },
            progressionPolicy: { policyKey: 'retry-until-limit' },
            referenceAudioEnabled: true,
            referenceAudioReplayLimit: 3,
          };
          const currentVocab = vocab && {
            itemCount: vocab.itemCount,
            minimumScore: vocab.minimumScore,
            maxAcademicAttempts: vocab.maxAcademicAttempts,
            selectionPolicy: vocab.selectionPolicy,
            progressionPolicy: vocab.progressionPolicy,
            referenceAudioEnabled: vocab.referenceAudioEnabled,
            referenceAudioReplayLimit: vocab.referenceAudioReplayLimit,
          };
          const vocabAlreadyConfigured =
            JSON.stringify(currentVocab) === JSON.stringify(expectedVocab);
          const vocabUnconfigured =
            vocab?.itemCount === null &&
            vocab.minimumScore === null &&
            vocab.maxAcademicAttempts === null &&
            vocab.selectionPolicy === null &&
            vocab.progressionPolicy === null &&
            vocab.referenceAudioEnabled === null &&
            vocab.referenceAudioReplayLimit === null;
          if (
            !vocab ||
            (!vocabUnconfigured && !vocabAlreadyConfigured) ||
            (vocabAlreadyConfigured &&
              JSON.stringify(version.trainingParameters) !==
                '{"localFullSeed":true}')
          ) {
            report.skipped += 1;
            continue;
          }
          if (!vocabAlreadyConfigured) {
            await db.transaction(async (tx) => {
              await tx
                .update(vocabConfigurations)
                .set(expectedVocab)
                .where(
                  eq(vocabConfigurations.configurationVersionId, version.id),
                );
              await tx
                .update(activityConfigurationVersions)
                .set({ trainingParameters: { localFullSeed: true } })
                .where(eq(activityConfigurationVersions.id, version.id));
            });
          }
        }

        const readiness = await evaluateActivityConfigReadiness(
          db,
          scenarioRow.id,
          activityType,
        );
        if (!readiness.ready) {
          report.issues.push(
            `${scenario.slug}/${activityType}: ${readiness.issues.map((issue) => issue.code).join(', ')}`,
          );
          report.skipped += 1;
          continue;
        }
        const now = options.createdAt ?? new Date();
        await db.transaction(async (tx) => {
          await tx
            .update(activityConfigurationVersions)
            .set({ sealedAt: now })
            .where(eq(activityConfigurationVersions.id, version.id));
          await tx
            .update(activityConfigurations)
            .set({ enabled: true, publishedVersionId: version.id })
            .where(eq(activityConfigurations.id, configuration.id));
        });
        report.published += 1;
      }
    }
  }
  return report;
}

/** Adds approved local limits as a new immutable version; sealed Conversation v1 is never changed. */
export async function versionFixtureConversationLimits(
  db: Db,
  options: { createdAt?: Date } = {},
): Promise<ConversationLimitVersionReport> {
  const report: ConversationLimitVersionReport = {
    created: 0,
    existing: 0,
    conflicts: [],
    issues: [],
  };
  for (const unit of SEED_UNITS) {
    for (const scenario of unit.scenarios) {
      const expected = scenario.conversation;
      if (!expected) continue;
      const [scenarioRow] = await db
        .select({ id: scenarios.id })
        .from(scenarios)
        .where(eq(scenarios.slug, scenario.slug))
        .limit(1);
      if (!scenarioRow) continue;
      const [configuration] = await db
        .select()
        .from(activityConfigurations)
        .where(
          and(
            eq(activityConfigurations.scenarioId, scenarioRow.id),
            eq(activityConfigurations.activityType, 'conversation'),
          ),
        )
        .limit(1);
      if (!configuration?.enabled || !configuration.publishedVersionId)
        continue;
      const versions = await db
        .select()
        .from(activityConfigurationVersions)
        .where(
          eq(activityConfigurationVersions.configurationId, configuration.id),
        );
      const published = versions.find(
        (version) => version.id === configuration.publishedVersionId,
      );
      const expectedChild = {
        initiator: expected.initiator,
        referenceDialogues: expected.referenceDialogues,
        guestProfile: expected.guestProfile,
        studentRole: expected.studentRole,
        meaning: expected.meaning,
        rules: expected.rules,
        simulationFacts: serializeSeedFacts(expected.simulationFacts),
        simulationEvents: expected.simulationEvents,
        adaptivePrompts: expected.adaptivePrompts,
        objectiveRules: expected.objectiveRules,
        expectedOutcome: expected.expectedOutcome,
      };
      const sameFixtureContent = async (versionId: string, limits: boolean) => {
        const [row] = await db
          .select()
          .from(conversationConfigurations)
          .where(
            eq(conversationConfigurations.configurationVersionId, versionId),
          )
          .limit(1);
        if (
          !row ||
          row.inactivityLimitMs !== (limits ? 60_000 : null) ||
          row.maxDurationMs !== (limits ? 600_000 : null)
        )
          return false;
        const actualChild = {
          initiator: row.initiator,
          referenceDialogues: row.referenceDialogues,
          guestProfile: row.guestProfile,
          studentRole: row.studentRole,
          meaning: row.meaning,
          rules: row.rules,
          simulationFacts: row.simulationFacts,
          simulationEvents: row.simulationEvents,
          adaptivePrompts: row.adaptivePrompts,
          objectiveRules: row.objectiveRules,
          expectedOutcome: row.expectedOutcome,
        };
        return stableJson(actualChild) === stableJson(expectedChild);
      };
      const versionTwo = versions.find((version) => version.versionNo === 2);
      if (versionTwo) {
        const marker = versionTwo.trainingParameters as Record<string, unknown>;
        if (
          marker?.localFullSeed !== true ||
          !(await sameFixtureContent(versionTwo.id, true))
        ) {
          report.conflicts.push(
            `${scenario.slug}: version 2 exists but is not this full-seed fixture`,
          );
          continue;
        }
        if (
          versionTwo.sealedAt &&
          configuration.publishedVersionId === versionTwo.id
        ) {
          report.existing += 1;
          continue;
        }
        if (
          versionTwo.sealedAt ||
          !published ||
          published.versionNo !== 1 ||
          versions.length !== 2
        ) {
          report.conflicts.push(
            `${scenario.slug}: local full-seed version 2 is not resumable`,
          );
          continue;
        }
        const readiness = await evaluateActivityConfigReadiness(
          db,
          scenarioRow.id,
          'conversation',
        );
        if (!readiness.ready) {
          report.issues.push(
            `${scenario.slug}: ${readiness.issues.map((issue) => issue.code).join(', ')}`,
          );
          continue;
        }
        const now = options.createdAt ?? new Date();
        await db.transaction(async (tx) => {
          await tx
            .update(activityConfigurationVersions)
            .set({ sealedAt: now })
            .where(eq(activityConfigurationVersions.id, versionTwo.id));
          await tx
            .update(activityConfigurations)
            .set({ publishedVersionId: versionTwo.id })
            .where(eq(activityConfigurations.id, configuration.id));
        });
        report.created += 1;
        continue;
      }
      if (
        !published ||
        published.versionNo !== 1 ||
        versions.length !== 1 ||
        !(await sameFixtureContent(published.id, false))
      ) {
        report.conflicts.push(
          `${scenario.slug}: a later/draft version exists or v1 differs from the source fixture`,
        );
        continue;
      }

      const newVersionId = Bun.randomUUIDv7();
      await db.transaction(async (tx) => {
        await tx.insert(activityConfigurationVersions).values({
          id: newVersionId,
          configurationId: configuration.id,
          versionNo: 2,
          createdAt: options.createdAt ?? new Date(),
          activityType: 'conversation',
          aiConfigurationVersionId: published.aiConfigurationVersionId,
          trainingParameters: {
            localFullSeed: true,
            fixtureKey: scenario.slug,
          },
        });
        await tx.insert(conversationConfigurations).values({
          configurationVersionId: newVersionId,
          ...expectedChild,
          inactivityLimitMs: 60_000,
          maxDurationMs: 600_000,
        });
      });
      const readiness = await evaluateActivityConfigReadiness(
        db,
        scenarioRow.id,
        'conversation',
      );
      if (!readiness.ready) {
        report.issues.push(
          `${scenario.slug}: ${readiness.issues.map((issue) => issue.code).join(', ')}`,
        );
        continue;
      }
      const now = options.createdAt ?? new Date();
      await db.transaction(async (tx) => {
        await tx
          .update(activityConfigurationVersions)
          .set({ sealedAt: now })
          .where(eq(activityConfigurationVersions.id, newVersionId));
        await tx
          .update(activityConfigurations)
          .set({ publishedVersionId: newVersionId })
          .where(eq(activityConfigurations.id, configuration.id));
      });
      report.created += 1;
    }
  }
  return report;
}
