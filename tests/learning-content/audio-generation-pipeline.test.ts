import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  test,
} from 'bun:test';
import { SQL } from 'bun';
import type { PgBoss } from 'pg-boss';
import {
  createVocabReference,
  generateVocabReferenceAudio,
  updateVocabReference,
} from '../../src/features/learning-content/vocab-reference-service';
import {
  createQuestion,
  generateQuestionAudio,
  updateQuestion,
} from '../../src/features/learning-content/question-bank-service';
import {
  putActivityConfig,
  checkActivityReadiness,
  getActivityConfig,
} from '../../src/features/learning-content/activity-config-service';
import {
  accessAsset,
  getAsset,
  loadMockAssetContent,
  reviewAsset,
} from '../../src/features/learning-content/asset-service';
import {
  AudioGenerationCommitError,
  DEFAULT_AUDIO_ORPHAN_GRACE_MS,
  generateAudioAssetInTransaction,
  reconcileGeneratedAudioOrphans,
  runAudioGenerationTransaction,
  type AudioGenerationTracker,
} from '../../src/features/learning-content/audio-generation-pipeline';
import { evaluateActivityConfigReadiness } from '../../src/features/learning-content/readiness';
import {
  computeTtsSourceDigest,
  MockTtsGenerator,
} from '../../src/infrastructure/ai/tts/mock-tts-generator';
import { setTtsGeneratorForTest } from '../../src/infrastructure/ai/tts';
import { computeAudioSha256Hex } from '../../src/features/activity/audio-validation';
import {
  createDatabaseClient,
  type DatabaseClient,
} from '../../src/infrastructure/database/client';
import {
  getAssetStorage,
  resetAssetStorageForTests,
  setAssetStorageForTests,
} from '../../src/infrastructure/storage';
import { LocalMockAssetStorage } from '../../src/infrastructure/storage/mock-asset-storage';
import { MockAzureSpeechAdapter } from '../../src/infrastructure/ai/speech/mock-azure-speech-adapter';
import { MockGeminiEvaluatorAdapter } from '../../src/infrastructure/ai/evaluator/mock-gemini-evaluator-adapter';
import type { TemporaryEvidenceStore } from '../../src/infrastructure/evidence/types';
import { createConversationWorker } from '../../src/worker';
import { assertIsolatedTestDatabase } from '../../scripts/database/guard';
import { runMigrations } from '../../scripts/database/migrate';
import {
  createProfile,
  createSealedScenario,
  createSealedUnit,
  databaseUrl,
} from '../database/helpers';

const originalDevUrl = process.env.DATABASE_URL;
const testUrl = process.env.TEST_DATABASE_URL;
if (!testUrl) throw new Error('TEST_DATABASE_URL is required');
if (!originalDevUrl) throw new Error('DATABASE_URL is required');
assertIsolatedTestDatabase(testUrl, originalDevUrl);

const originalStorageDriver = process.env.ASSET_STORAGE_DRIVER;
let sql: SQL;
let client: DatabaseClient;
let lecturerId = '';

const VOCAB_CONFIG = {
  itemCount: 1,
  minimumScore: '80',
  maxAcademicAttempts: 2,
  selectionPolicy: null,
  progressionPolicy: null,
  referenceAudioEnabled: true,
  referenceAudioReplayLimit: 2,
};

async function createVocabDraft() {
  const suffix = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
  const unitSlug = `b02-unit-${suffix}`;
  const scenarioSlug = `b02-scenario-${suffix}`;
  const { unitId } = await createSealedUnit(sql, unitSlug);
  const { scenarioId } = await createSealedScenario(sql, unitId, scenarioSlug);
  const config = await putActivityConfig(
    client.db,
    unitSlug,
    scenarioSlug,
    'vocab_focus',
    '*',
    null,
    { activityType: 'vocab_focus', configuration: VOCAB_CONFIG },
  );
  if (!config.ok) throw new Error(config.failure.detail);
  return { unitSlug, scenarioSlug, scenarioId, etag: config.etag };
}

async function createReference(
  unitSlug: string,
  scenarioSlug: string,
  etag: string,
  text = 'Reservation',
  position = 1,
) {
  const res = await createVocabReference(
    client.db,
    unitSlug,
    scenarioSlug,
    etag,
    {
      referenceText: text,
      textKind: 'word',
      eligible: true,
      position,
      audioAssetId: null,
    },
  );
  if (!res.ok) throw new Error(res.failure.detail);
  return res;
}

async function generateForReference(
  unitSlug: string,
  scenarioSlug: string,
  referenceKey: string,
  etag: string,
  idempotencyKey = `b02-gen-${crypto.randomUUID()}`,
) {
  return generateVocabReferenceAudio(client.db, {
    unitSlug,
    scenarioSlug,
    referenceKey,
    lecturerProfileId: lecturerId,
    idempotencyKey,
    ifMatchHeader: etag,
    rawBody: {},
  });
}

beforeAll(async () => {
  sql = new SQL(databaseUrl(), { max: 2 });
  await runMigrations(testUrl);
  client = createDatabaseClient(testUrl);
  const lecturer = await createProfile(sql, 'lecturer');
  lecturerId = lecturer.profileId;
});

afterAll(async () => {
  await client.close();
  await sql.close();
  process.env.DATABASE_URL = originalDevUrl;
  if (originalStorageDriver === undefined) {
    delete process.env.ASSET_STORAGE_DRIVER;
  } else {
    process.env.ASSET_STORAGE_DRIVER = originalStorageDriver;
  }
  setTtsGeneratorForTest(null);
  resetAssetStorageForTests();
});

beforeEach(() => {
  process.env.ASSET_STORAGE_DRIVER = 'mock';
  // Never read the ambient provider configuration: this suite is offline.
  resetAssetStorageForTests();
  setTtsGeneratorForTest(new MockTtsGenerator());
});

afterEach(() => {
  setTtsGeneratorForTest(null);
  resetAssetStorageForTests();
});

describe('B02 shared audio generation and persistence pipeline', () => {
  test('generates verified PCM WAV, stores digests/provenance, reviews, and authorizes', async () => {
    const draft = await createVocabDraft();
    const ref = await createReference(
      draft.unitSlug,
      draft.scenarioSlug,
      draft.etag,
    );
    const generated = await generateForReference(
      draft.unitSlug,
      draft.scenarioSlug,
      ref.reference.referenceKey,
      ref.etag,
    );
    expect(generated.ok).toBe(true);
    if (!generated.ok) return;
    const asset = generated.asset;
    expect(asset.state).toBe('ready');
    expect(asset.reviewedAt).toBeNull();

    const [row] = (await sql`
      SELECT object_key, kind, content_type, byte_size, sha256, source_digest,
             verified_at, reviewed_at, generation_metadata
        FROM app.learning_assets WHERE id = ${asset.assetId}
    `) as Array<Record<string, unknown>>;
    expect(row.kind).toBe('vocab_example_audio');
    expect(row.content_type).toBe('audio/wav');
    expect(row.source_digest).toBe(
      computeTtsSourceDigest({
        text: 'Reservation',
        kind: 'vocab_example_audio',
      }),
    );
    expect(Number(row.byte_size)).toBeGreaterThan(44);
    const stored = await getAssetStorage().getStoredObject(
      String(row.object_key),
    );
    expect(stored).not.toBeNull();
    expect(row.sha256).toBe(computeAudioSha256Hex(stored!.bytes));
    const metadata = row.generation_metadata as Record<string, unknown>;
    expect(metadata.provider).toBe('mock-tts');
    expect(metadata.model).toBe('mock-tts-v1');
    expect(metadata.synthetic).toBe(true);
    expect(metadata.contentSha256).toBe(row.sha256);
    expect(metadata.sourceDigest).toBe(row.source_digest);

    // Lecturer can preview an authorized draft asset before review.
    const lecturerAccess = await accessAsset(
      client.db,
      asset.assetId,
      'lecturer',
    );
    expect(lecturerAccess.ok).toBe(true);
    // Student cannot access unreviewed/draft audio or generic audio assets.
    const studentAccess = await accessAsset(
      client.db,
      asset.assetId,
      'student',
    );
    expect(studentAccess.ok).toBe(false);
    if (!studentAccess.ok) expect(studentAccess.failure.status).toBe(403);
    const studentStream = await loadMockAssetContent(
      client.db,
      asset.assetId,
      'student',
    );
    expect(studentStream.ok).toBe(false);

    const assetGet = await getAsset(client.db, asset.assetId);
    expect(assetGet.ok).toBe(true);
    if (!assetGet.ok) return;
    const reviewed = await reviewAsset(
      client.db,
      asset.assetId,
      lecturerId,
      assetGet.etag,
    );
    expect(reviewed.ok).toBe(true);
    if (!reviewed.ok) return;
    expect(reviewed.asset.reviewedAt).not.toBeNull();

    const readiness = await evaluateActivityConfigReadiness(
      client.db,
      draft.scenarioId,
      'vocab_focus',
    );
    expect(readiness.ready).toBe(true);

    const check = await checkActivityReadiness(
      client.db,
      draft.unitSlug,
      draft.scenarioSlug,
      'vocab_focus',
    );
    expect(check.ok).toBe(true);
  });

  test('rejects Vocab configurations with invalid academic values during readiness', async () => {
    const draft = await createVocabDraft();
    const [version] = (await sql`
      SELECT acv.id
        FROM app.activity_configuration_versions acv
        JOIN app.activity_configurations ac ON ac.id = acv.configuration_id
       WHERE ac.scenario_id = ${draft.scenarioId}
       LIMIT 1
    `) as Array<{ id: string }>;
    await sql`
      UPDATE app.vocab_configurations
         SET minimum_score = 101
       WHERE configuration_version_id = ${version.id}
    `;
    const readiness = await evaluateActivityConfigReadiness(
      client.db,
      draft.scenarioId,
      'vocab_focus',
    );
    expect(readiness.ready).toBe(false);
    expect(readiness.issues.map((issue) => issue.code)).toContain(
      'VOCAB_MINIMUM_SCORE_INVALID',
    );
  });

  test('regeneration creates a new asset and keeps historical audio intact', async () => {
    const draft = await createVocabDraft();
    const ref = await createReference(
      draft.unitSlug,
      draft.scenarioSlug,
      draft.etag,
      'Concierge',
    );
    const first = await generateForReference(
      draft.unitSlug,
      draft.scenarioSlug,
      ref.reference.referenceKey,
      ref.etag,
    );
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    const current = await getActivityConfig(
      client.db,
      draft.unitSlug,
      draft.scenarioSlug,
      'vocab_focus',
    );
    expect(current.ok).toBe(true);
    if (!current.ok) return;
    const second = await generateForReference(
      draft.unitSlug,
      draft.scenarioSlug,
      ref.reference.referenceKey,
      current.etag,
    );
    expect(second.ok).toBe(true);
    if (!second.ok) return;
    expect(second.asset.assetId).not.toBe(first.asset.assetId);
    expect(second.asset.reviewedAt).toBeNull();
    const [oldAsset] = (await sql`
      SELECT id FROM app.learning_assets WHERE id = ${first.asset.assetId}
    `) as Array<{ id: string }>;
    expect(oldAsset).toBeTruthy();
  });

  test('idempotent generation replays the same asset and creates one usage record', async () => {
    const draft = await createVocabDraft();
    const ref = await createReference(
      draft.unitSlug,
      draft.scenarioSlug,
      draft.etag,
    );
    const key = `b02-idem-${crypto.randomUUID()}`;
    const first = await generateForReference(
      draft.unitSlug,
      draft.scenarioSlug,
      ref.reference.referenceKey,
      ref.etag,
      key,
    );
    if (!first.ok) throw new Error(first.failure.detail);
    const current = await getActivityConfig(
      client.db,
      draft.unitSlug,
      draft.scenarioSlug,
      'vocab_focus',
    );
    if (!current.ok) throw new Error(current.failure.detail);
    const replay = await generateForReference(
      draft.unitSlug,
      draft.scenarioSlug,
      ref.reference.referenceKey,
      current.etag,
      key,
    );
    expect(replay.ok).toBe(true);
    if (!replay.ok) return;
    expect(replay.asset.assetId).toBe(first.asset.assetId);
    const [usageCount] = (await sql`
      SELECT count(*)::int AS count FROM app.ai_usage_records
       WHERE asset_id = ${first.asset.assetId}
    `) as Array<{ count: number }>;
    expect(usageCount.count).toBe(1);
  });

  test('changed reference text detaches stale audio and rejects stale reattachment', async () => {
    const draft = await createVocabDraft();
    const ref = await createReference(
      draft.unitSlug,
      draft.scenarioSlug,
      draft.etag,
      'Reservation',
    );
    const generated = await generateForReference(
      draft.unitSlug,
      draft.scenarioSlug,
      ref.reference.referenceKey,
      ref.etag,
    );
    if (!generated.ok) throw new Error(generated.failure.detail);
    const current = await getActivityConfig(
      client.db,
      draft.unitSlug,
      draft.scenarioSlug,
      'vocab_focus',
    );
    if (!current.ok) throw new Error(current.failure.detail);
    const updated = await updateVocabReference(
      client.db,
      draft.unitSlug,
      draft.scenarioSlug,
      ref.reference.referenceKey,
      current.etag,
      {
        referenceText: 'Concierge desk',
        textKind: 'phrase',
        eligible: true,
        position: 1,
        audioAssetId: generated.asset.assetId,
      },
    );
    expect(updated.ok).toBe(true);
    if (!updated.ok) return;
    expect(updated.reference.audioAssetId).toBeNull();
    const [assetStillExists] = (await sql`
      SELECT id FROM app.learning_assets WHERE id = ${generated.asset.assetId}
    `) as Array<{ id: string }>;
    expect(assetStillExists).toBeTruthy();

    // Direct stale reattachment is rejected against the current source text.
    const afterDetach = await getActivityConfig(
      client.db,
      draft.unitSlug,
      draft.scenarioSlug,
      'vocab_focus',
    );
    if (!afterDetach.ok) throw new Error(afterDetach.failure.detail);
    const staleAttach = await updateVocabReference(
      client.db,
      draft.unitSlug,
      draft.scenarioSlug,
      ref.reference.referenceKey,
      afterDetach.etag,
      {
        referenceText: 'Concierge desk',
        textKind: 'phrase',
        eligible: true,
        position: 1,
        audioAssetId: generated.asset.assetId,
      },
    );
    expect(staleAttach.ok).toBe(false);
    if (!staleAttach.ok) expect(staleAttach.failure.status).toBe(422);

    // Metadata-only update preserves a source-matching association.
    const freshDraft = await createVocabDraft();
    const freshRef = await createReference(
      freshDraft.unitSlug,
      freshDraft.scenarioSlug,
      freshDraft.etag,
      'Check-in',
    );
    const freshAsset = await generateForReference(
      freshDraft.unitSlug,
      freshDraft.scenarioSlug,
      freshRef.reference.referenceKey,
      freshRef.etag,
    );
    if (!freshAsset.ok) throw new Error(freshAsset.failure.detail);
    const freshCurrent = await getActivityConfig(
      client.db,
      freshDraft.unitSlug,
      freshDraft.scenarioSlug,
      'vocab_focus',
    );
    if (!freshCurrent.ok) throw new Error(freshCurrent.failure.detail);
    const metadataOnly = await updateVocabReference(
      client.db,
      freshDraft.unitSlug,
      freshDraft.scenarioSlug,
      freshRef.reference.referenceKey,
      freshCurrent.etag,
      {
        referenceText: 'Check-in',
        textKind: 'word',
        eligible: false,
        position: 1,
        audioAssetId: freshAsset.asset.assetId,
      },
    );
    expect(metadataOnly.ok).toBe(true);
    if (metadataOnly.ok) {
      expect(metadataOnly.reference.audioAssetId).toBe(
        freshAsset.asset.assetId,
      );
    }

    const afterMetadata = await getActivityConfig(
      client.db,
      freshDraft.unitSlug,
      freshDraft.scenarioSlug,
      'vocab_focus',
    );
    if (!afterMetadata.ok) throw new Error(afterMetadata.failure.detail);
    const kindChanged = await updateVocabReference(
      client.db,
      freshDraft.unitSlug,
      freshDraft.scenarioSlug,
      freshRef.reference.referenceKey,
      afterMetadata.etag,
      {
        referenceText: 'Check-in',
        textKind: 'phrase',
        eligible: false,
        position: 1,
        audioAssetId: freshAsset.asset.assetId,
      },
    );
    expect(kindChanged.ok).toBe(true);
    if (kindChanged.ok) {
      expect(kindChanged.reference.audioAssetId).toBeNull();
    }
  });

  test('question source changes detach audio, block stale review, and reject cross-source attach', async () => {
    const suffix = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
    const unitSlug = `b02-q-unit-${suffix}`;
    const scenarioSlug = `b02-q-scenario-${suffix}`;
    const { unitId } = await createSealedUnit(sql, unitSlug);
    await createSealedScenario(sql, unitId, scenarioSlug);
    const config = await putActivityConfig(
      client.db,
      unitSlug,
      scenarioSlug,
      'activity',
      '*',
      null,
      {
        activityType: 'activity',
        configuration: {
          replayLimit: null,
          showQuestionText: null,
          maxAnswerDurationMs: null,
          maxAnswerSubmissions: null,
        },
      },
    );
    if (!config.ok) throw new Error(config.failure.detail);
    const created = await createQuestion(
      client.db,
      unitSlug,
      scenarioSlug,
      config.etag,
      {
        questionText: 'What is the soup of the day?',
        questionType: 'short_answer',
        sourceKey: null,
        referenceAnswer: null,
        expectedPoints: [],
        eligible: true,
        position: 1,
        audioAssetId: null,
      },
    );
    if (!created.ok) throw new Error(created.failure.detail);
    const generated = await generateQuestionAudio(client.db, {
      unitSlug,
      scenarioSlug,
      questionKey: created.question.questionKey,
      lecturerProfileId: lecturerId,
      idempotencyKey: `b02-q-gen-${crypto.randomUUID()}`,
      ifMatchHeader: created.etag,
      rawBody: {},
    });
    if (!generated.ok) throw new Error(generated.failure.detail);
    const current = await getActivityConfig(
      client.db,
      unitSlug,
      scenarioSlug,
      'activity',
    );
    if (!current.ok) throw new Error(current.failure.detail);
    const updated = await updateQuestion(
      client.db,
      unitSlug,
      scenarioSlug,
      created.question.questionKey,
      current.etag,
      {
        questionText: 'What is the dessert of the day?',
        questionType: 'short_answer',
        sourceKey: null,
        referenceAnswer: null,
        expectedPoints: [],
        eligible: true,
        position: 1,
        audioAssetId: null,
      },
    );
    expect(updated.ok).toBe(true);
    if (!updated.ok) return;
    expect(updated.question.audioAssetId).toBeNull();
    // The unreviewed historical asset no longer matches a current source and
    // cannot be approved.
    const assetGet = await getAsset(client.db, generated.asset.assetId);
    if (!assetGet.ok) throw new Error(assetGet.failure.detail);
    const staleReview = await reviewAsset(
      client.db,
      generated.asset.assetId,
      lecturerId,
      assetGet.etag,
    );
    expect(staleReview.ok).toBe(false);
    if (!staleReview.ok) expect(staleReview.failure.status).toBe(409);
    // Cross-source direct attachment is rejected.
    const afterText = await getActivityConfig(
      client.db,
      unitSlug,
      scenarioSlug,
      'activity',
    );
    if (!afterText.ok) throw new Error(afterText.failure.detail);
    const createBad = await createQuestion(
      client.db,
      unitSlug,
      scenarioSlug,
      afterText.etag,
      {
        questionText: 'Different question text?',
        questionType: 'short_answer',
        sourceKey: null,
        referenceAnswer: null,
        expectedPoints: [],
        eligible: true,
        position: 2,
        audioAssetId: generated.asset.assetId,
      },
    );
    expect(createBad.ok).toBe(false);
    if (!createBad.ok) expect(createBad.failure.status).toBe(422);
  });

  test('invalid TTS output, upload failure, and association failure leave no ready asset and clean recoverably', async () => {
    const draft = await createVocabDraft();
    const ref = await createReference(
      draft.unitSlug,
      draft.scenarioSlug,
      draft.etag,
    );
    // Invalid bytes from the TTS port are rejected before any upload.
    setTtsGeneratorForTest({
      async synthesize(input) {
        const bytes = new Uint8Array([1, 2, 3, 4]);
        return {
          audioBytes: bytes,
          contentType: 'audio/wav',
          sha256: computeAudioSha256Hex(bytes),
          sourceDigest: computeTtsSourceDigest(input),
          generationMetadata: {
            provider: 'mock-tts',
            model: 'invalid-test',
            synthetic: true,
          },
        };
      },
    });
    const invalid = await generateForReference(
      draft.unitSlug,
      draft.scenarioSlug,
      ref.reference.referenceKey,
      ref.etag,
    );
    expect(invalid.ok).toBe(false);
    if (!invalid.ok) expect(invalid.failure.status).toBe(422);
    const [invalidCount] = (await sql`
      SELECT count(*)::int AS count FROM app.learning_assets
       WHERE created_by = ${lecturerId} AND kind = 'vocab_example_audio'
         AND generation_metadata->>'model' = 'invalid-test'
    `) as Array<{ count: number }>;
    expect(invalidCount.count).toBe(0);
    setTtsGeneratorForTest(null);

    // Upload + cleanup failure persists a pending orphan row; reconciliation
    // removes it once storage is available again.
    class FailingStorage extends LocalMockAssetStorage {
      async putGeneratedObject(): Promise<{
        byteSize: number;
        sha256: string;
      }> {
        throw new Error('simulated upload failure');
      }
      async deleteObject(): Promise<void> {
        throw new Error('simulated cleanup failure');
      }
    }
    setAssetStorageForTests(new FailingStorage());
    const uploadFail = await generateForReference(
      draft.unitSlug,
      draft.scenarioSlug,
      ref.reference.referenceKey,
      ref.etag,
    );
    expect(uploadFail.ok).toBe(false);
    const pendingRows = (await sql`
      SELECT object_key, state, cleanup_attempts, last_error
        FROM app.audio_orphan_objects
       WHERE state = 'pending'
    `) as Array<{
      object_key: string;
      cleanup_attempts: number;
      last_error: string | null;
    }>;
    expect(pendingRows.length).toBeGreaterThanOrEqual(1);
    expect(pendingRows[0].cleanup_attempts).toBeGreaterThanOrEqual(1);
    expect(pendingRows[0].last_error).toContain('simulated');
    resetAssetStorageForTests();
    process.env.ASSET_STORAGE_DRIVER = 'mock';
    const reconciled = await reconcileGeneratedAudioOrphans(client.db, {
      graceMs: 0,
      now: new Date(Date.now() + 60_000),
    });
    expect(reconciled.cleaned).toBeGreaterThanOrEqual(1);
    const [stillPending] = (await sql`
      SELECT count(*)::int AS count FROM app.audio_orphan_objects
       WHERE state = 'pending'
    `) as Array<{ count: number }>;
    expect(stillPending.count).toBe(0);

    // Association failure after upload rolls back asset metadata and deletes
    // the uploaded object through compensation.
    const current = await getActivityConfig(
      client.db,
      draft.unitSlug,
      draft.scenarioSlug,
      'vocab_focus',
    );
    if (!current.ok) throw new Error(current.failure.detail);
    const tracker: AudioGenerationTracker = { entries: [] };
    void tracker;
    const associationFailure = await runAudioGenerationTransaction(
      client.db,
      async (tx, tracked) => {
        const result = await generateAudioAssetInTransaction(
          tx,
          client.db,
          tracked,
          {
            activityType: 'vocab_focus',
            kind: 'vocab_example_audio',
            operationKey: `b02-assoc-${crypto.randomUUID()}`,
            intent: {
              configId: draft.scenarioId,
              itemKey: ref.reference.referenceKey,
              text: 'Reservation',
            },
            lecturerProfileId: lecturerId,
            associate: async () => {
              throw new AudioGenerationCommitError({
                status: 409,
                code: 'STALE_VERSION',
                detail: 'simulated association failure',
              });
            },
          },
        );
        if (!result.ok) return result;
        return { ok: true as const };
      },
    );
    expect(associationFailure.ok).toBe(false);
    if (!associationFailure.ok) {
      expect(associationFailure.failure.status).toBe(409);
    }
    const [assocAssets] = (await sql`
      SELECT count(*)::int AS count FROM app.learning_assets
       WHERE object_key LIKE 'tts/vocab/%'
         AND created_by = ${lecturerId}
         AND state = 'ready'
         AND generation_metadata->>'itemKey' = ${ref.reference.referenceKey}
    `) as Array<{ count: number }>;
    // The earlier invalid/upload attempts created no ready asset; the direct
    // association failure rolled back too.
    expect(assocAssets.count).toBe(0);
  });

  test('reconciliation never deletes an object referenced by a historical asset', async () => {
    const draft = await createVocabDraft();
    const ref = await createReference(
      draft.unitSlug,
      draft.scenarioSlug,
      draft.etag,
      'Preserved',
    );
    const generated = await generateForReference(
      draft.unitSlug,
      draft.scenarioSlug,
      ref.reference.referenceKey,
      ref.etag,
    );
    if (!generated.ok) throw new Error(generated.failure.detail);
    const [assetRow] = (await sql`
      SELECT object_key FROM app.learning_assets WHERE id = ${generated.asset.assetId}
    `) as Array<{ object_key: string }>;
    await sql`
      INSERT INTO app.audio_orphan_objects
        (id, object_key, asset_id, kind, state)
      VALUES (
        ${Bun.randomUUIDv7()}, ${assetRow.object_key},
        ${Bun.randomUUIDv7()}, 'vocab_example_audio', 'pending'
      )
    `;
    const result = await reconcileGeneratedAudioOrphans(client.db, {
      graceMs: 0,
      now: new Date(Date.now() + 60_000),
    });
    expect(result.referenced).toBeGreaterThanOrEqual(1);
    const stored = await getAssetStorage().getStoredObject(assetRow.object_key);
    expect(stored).not.toBeNull();
    const [row] = (await sql`
      SELECT state FROM app.audio_orphan_objects WHERE object_key = ${assetRow.object_key}
    `) as Array<{ state: string }>;
    expect(row.state).toBe('cleaned');
  });

  test('reconciliation skips an active generation before upload and preserves the committed asset', async () => {
    const draft = await createVocabDraft();
    const ref = await createReference(
      draft.unitSlug,
      draft.scenarioSlug,
      draft.etag,
      'Barrier',
    );
    const startedGate = Promise.withResolvers<void>();
    const uploadGate = Promise.withResolvers<void>();
    class BarrierStorage extends LocalMockAssetStorage {
      async putGeneratedObject(input: {
        objectKey: string;
        bytes: Uint8Array;
        contentType: string;
      }): Promise<{ byteSize: number; sha256: string }> {
        startedGate.resolve();
        await uploadGate.promise;
        return super.putGeneratedObject(input);
      }
    }
    setAssetStorageForTests(new BarrierStorage());
    const generation = generateForReference(
      draft.unitSlug,
      draft.scenarioSlug,
      ref.reference.referenceKey,
      ref.etag,
    );
    await startedGate.promise;
    const reconciled = await reconcileGeneratedAudioOrphans(client.db, {
      graceMs: 0,
      now: new Date(Date.now() + 60_000),
    });
    expect(reconciled.skippedActive).toBeGreaterThanOrEqual(1);
    expect(reconciled.cleaned).toBe(0);
    uploadGate.resolve();
    const generated = await generation;
    expect(generated.ok).toBe(true);
    if (!generated.ok) return;
    const stored = await getAssetStorage().getStoredObject(
      (
        (await sql`
          SELECT object_key FROM app.learning_assets WHERE id = ${generated.asset.assetId}
        `) as Array<{ object_key: string }>
      )[0].object_key,
    );
    expect(stored?.sha256 ?? null).toBe(generated.asset.sha256);
  });

  test('reconciliation skips generation after upload before commit and preserves the committed asset', async () => {
    const associatedGate = Promise.withResolvers<string>();
    const commitGate = Promise.withResolvers<void>();
    let capturedAssetId = '';
    const generation = runAudioGenerationTransaction(
      client.db,
      async (tx, tracker) => {
        return generateAudioAssetInTransaction(tx, client.db, tracker, {
          activityType: 'vocab_focus',
          kind: 'vocab_example_audio',
          operationKey: `b02-conc-${crypto.randomUUID()}`,
          intent: {
            configId: 'concurrency-config',
            itemKey: 'concurrency-item',
            text: 'Concurrency reservation',
          },
          lecturerProfileId: lecturerId,
          associate: async (_tx, assetId) => {
            capturedAssetId = assetId;
            associatedGate.resolve(assetId);
            await commitGate.promise;
          },
        });
      },
    );
    await associatedGate.promise;
    const [pending] = (await sql`
      SELECT object_key FROM app.audio_orphan_objects
       WHERE asset_id = ${capturedAssetId}
       LIMIT 1
    `) as Array<{ object_key: string }>;
    expect(pending?.object_key).toBeTruthy();
    const storedBefore = await getAssetStorage().getStoredObject(
      pending.object_key,
    );
    expect(storedBefore).not.toBeNull();
    const reconciled = await reconcileGeneratedAudioOrphans(client.db, {
      graceMs: 0,
      now: new Date(Date.now() + 60_000),
    });
    expect(reconciled.skippedActive).toBeGreaterThanOrEqual(1);
    expect(
      await getAssetStorage().getStoredObject(pending.object_key),
    ).not.toBeNull();
    commitGate.resolve();
    const generated = await generation;
    expect(generated.ok).toBe(true);
    const [asset] = (await sql`
      SELECT sha256 FROM app.learning_assets WHERE id = ${capturedAssetId}
    `) as Array<{ sha256: string }>;
    const storedAfter = await getAssetStorage().getStoredObject(
      pending.object_key,
    );
    expect(asset?.sha256).toBeTruthy();
    expect(storedAfter?.sha256).toBe(asset.sha256);
  });

  test('generation completes when the main pool has a single connection', async () => {
    const limited = createDatabaseClient(testUrl, { max: 1 });
    try {
      const draft = await createVocabDraft();
      const ref = await createReference(
        draft.unitSlug,
        draft.scenarioSlug,
        draft.etag,
        'Single connection pool',
      );
      const outcome = await generateVocabReferenceAudio(limited.db, {
        unitSlug: draft.unitSlug,
        scenarioSlug: draft.scenarioSlug,
        referenceKey: ref.reference.referenceKey,
        lecturerProfileId: lecturerId,
        idempotencyKey: `b02-pool-single-${crypto.randomUUID()}`,
        ifMatchHeader: ref.etag,
        rawBody: {},
      });
      expect(outcome.ok).toBe(true);
    } finally {
      await limited.close();
    }
  }, 15_000);

  test('concurrent delayed generations finish under a near-capacity pool', async () => {
    const limited = createDatabaseClient(testUrl, { max: 2 });
    const baseGenerator = new MockTtsGenerator();
    const gate = Promise.withResolvers<void>();
    let entered = 0;
    const gatedGenerator = {
      async synthesize(input: Parameters<typeof baseGenerator.synthesize>[0]) {
        entered += 1;
        if (entered === 2) gate.resolve();
        // Hold both main-pool transactions inside the provider call so the
        // pool is saturated when orphan registration runs after synthesis.
        if (entered <= 2) await gate.promise;
        return baseGenerator.synthesize(input);
      },
    };
    try {
      const warmup = await runAudioGenerationTransaction(
        limited.db,
        (tx, tracker) =>
          generateAudioAssetInTransaction(tx, limited.db, tracker, {
            activityType: 'vocab_focus',
            kind: 'vocab_example_audio',
            operationKey: `b02-pool-warm-${crypto.randomUUID()}`,
            intent: {
              configId: 'pool-config',
              itemKey: 'pool-warm',
              text: 'Warmup',
            },
            lecturerProfileId: lecturerId,
            associate: async () => {},
          }),
      );
      expect(warmup.ok).toBe(true);
      setTtsGeneratorForTest(gatedGenerator);
      const generations = [1, 2, 3].map((index) =>
        runAudioGenerationTransaction(limited.db, (tx, tracker) =>
          generateAudioAssetInTransaction(tx, limited.db, tracker, {
            activityType: 'vocab_focus',
            kind: 'vocab_example_audio',
            operationKey: `b02-pool-${index}-${crypto.randomUUID()}`,
            intent: {
              configId: 'pool-config',
              itemKey: `pool-item-${index}`,
              text: `Pool item ${index}`,
            },
            lecturerProfileId: lecturerId,
            associate: async () => {},
          }),
        ),
      );
      const outcomes = await Promise.all(generations);
      expect(outcomes.every((result) => result.ok)).toBe(true);
    } finally {
      setTtsGeneratorForTest(null);
      await limited.close();
    }
  }, 20_000);

  test('failed generation removes uploaded bytes and repeated cleanup is idempotent', async () => {
    const uploadedGate = Promise.withResolvers<void>();
    const associateGate = Promise.withResolvers<void>();
    let capturedAssetId = '';
    let capturedKey = '';
    const generation = runAudioGenerationTransaction(
      client.db,
      async (tx, tracker) => {
        const result = await generateAudioAssetInTransaction(
          tx,
          client.db,
          tracker,
          {
            activityType: 'vocab_focus',
            kind: 'vocab_example_audio',
            operationKey: `b02-fail-${crypto.randomUUID()}`,
            intent: {
              configId: 'failed-config',
              itemKey: 'failed-item',
              text: 'Failed generation cleanup',
            },
            lecturerProfileId: lecturerId,
            associate: async (_tx, assetId) => {
              capturedAssetId = assetId;
              uploadedGate.resolve();
              await associateGate.promise;
              throw new AudioGenerationCommitError({
                status: 409,
                code: 'CONTENT_REFERENCED',
                detail: 'simulated post-upload failure',
              });
            },
          },
        );
        return result;
      },
    );
    await uploadedGate.promise;
    const [pending] = (await sql`
      SELECT object_key FROM app.audio_orphan_objects
       WHERE asset_id = ${capturedAssetId}
       LIMIT 1
    `) as Array<{ object_key: string }>;
    capturedKey = pending.object_key;
    expect(await getAssetStorage().getStoredObject(capturedKey)).not.toBeNull();
    associateGate.resolve();
    const result = await generation;
    expect(result.ok).toBe(false);
    expect(await getAssetStorage().getStoredObject(capturedKey)).toBeNull();
    const [orphan] = (await sql`
      SELECT state FROM app.audio_orphan_objects WHERE object_key = ${capturedKey}
    `) as Array<{ state: string }>;
    expect(orphan.state).toBe('cleaned');
    const [assetCount] = (await sql`
      SELECT count(*)::int AS count FROM app.learning_assets
       WHERE id = ${capturedAssetId}
    `) as Array<{ count: number }>;
    expect(assetCount.count).toBe(0);
    const repeat = await reconcileGeneratedAudioOrphans(client.db, {
      graceMs: 0,
      now: new Date(Date.now() + 60_000),
    });
    expect(repeat.cleaned).toBe(0);
  });

  test('multiple reconciliation workers are safe and honor the default grace period', async () => {
    const storage = getAssetStorage();
    const keys: string[] = [];
    for (let index = 0; index < 3; index += 1) {
      const objectKey = `tts/vocab/grace/worker/${Bun.randomUUIDv7()}.wav`;
      keys.push(objectKey);
      await storage.putGeneratedObject({
        objectKey,
        bytes: new Uint8Array([1, 2, 3, index + 1]),
        contentType: 'audio/wav',
      });
      await sql`
        INSERT INTO app.audio_orphan_objects
          (id, object_key, asset_id, kind, state, created_at, updated_at)
        VALUES (
          ${Bun.randomUUIDv7()}, ${objectKey}, ${Bun.randomUUIDv7()},
          'vocab_example_audio', 'pending', now() - interval '2 hours',
          now() - interval '2 hours'
        )
      `;
    }
    const freshKey = `tts/vocab/grace/fresh/${Bun.randomUUIDv7()}.wav`;
    await storage.putGeneratedObject({
      objectKey: freshKey,
      bytes: new Uint8Array([9, 9, 9]),
      contentType: 'audio/wav',
    });
    await sql`
      INSERT INTO app.audio_orphan_objects
        (id, object_key, asset_id, kind, state)
      VALUES (
        ${Bun.randomUUIDv7()}, ${freshKey}, ${Bun.randomUUIDv7()},
        'vocab_example_audio', 'pending'
      )
    `;
    const now = new Date();
    const graceRun = await reconcileGeneratedAudioOrphans(client.db, {
      graceMs: DEFAULT_AUDIO_ORPHAN_GRACE_MS,
      now,
    });
    expect(graceRun.cleaned).toBeGreaterThanOrEqual(3);
    expect(await storage.getStoredObject(freshKey)).not.toBeNull();
    const [freshRow] = (await sql`
      SELECT state FROM app.audio_orphan_objects WHERE object_key = ${freshKey}
    `) as Array<{ state: string }>;
    expect(freshRow.state).toBe('pending');
    const storedKeys = new Set<string>();
    for (const key of keys) {
      await storage.putGeneratedObject({
        objectKey: key,
        bytes: new Uint8Array([4, 5, 6]),
        contentType: 'audio/wav',
      });
      await sql`
        UPDATE app.audio_orphan_objects
           SET state = 'pending', resolved_at = NULL, updated_at = now()
         WHERE object_key = ${key}
      `;
      storedKeys.add(key);
    }
    const [first, second] = await Promise.all([
      reconcileGeneratedAudioOrphans(client.db, {
        graceMs: 0,
        now: new Date(Date.now() + 60_000),
      }),
      reconcileGeneratedAudioOrphans(client.db, {
        graceMs: 0,
        now: new Date(Date.now() + 60_000),
      }),
    ]);
    expect(first.failed + second.failed).toBe(0);
    for (const key of storedKeys) {
      expect(await storage.getStoredObject(key)).toBeNull();
    }
    for (const key of storedKeys) {
      const [remaining] = (await sql`
        SELECT count(*)::int AS count FROM app.audio_orphan_objects
         WHERE object_key = ${key} AND state <> 'cleaned'
      `) as Array<{ count: number }>;
      expect(remaining.count).toBe(0);
    }
    const third = await reconcileGeneratedAudioOrphans(client.db, {
      graceMs: 0,
      now: new Date(Date.now() + 60_000),
    });
    expect(third.cleaned).toBe(0);
  });

  test('scheduled worker reconciles eligible orphan objects and stops cleanly', async () => {
    const objectKey = `tts/vocab/scheduler/${Bun.randomUUIDv7()}.wav`;
    await getAssetStorage().putGeneratedObject({
      objectKey,
      bytes: new Uint8Array([7, 7, 7, 7]),
      contentType: 'audio/wav',
    });
    await sql`
      INSERT INTO app.audio_orphan_objects
        (id, object_key, asset_id, kind, state, created_at, updated_at)
      VALUES (
        ${Bun.randomUUIDv7()}, ${objectKey}, ${Bun.randomUUIDv7()},
        'vocab_example_audio', 'pending', now() - interval '1 hour',
        now() - interval '1 hour'
      )
    `;
    const bossStub = {
      createQueue: async () => undefined,
      getQueue: async () => ({ name: 'stub' }),
      work: async () => 'stub-job',
      stop: async () => undefined,
    } as unknown as PgBoss;
    const reconciled = Promise.withResolvers<{ cleaned: number }>();
    const worker = createConversationWorker({
      db: client.db,
      boss: bossStub,
      evidenceStore: {
        deleteSession: async () => undefined,
      } as unknown as TemporaryEvidenceStore,
      speechAdapter: new MockAzureSpeechAdapter(),
      evaluatorAdapter: new MockGeminiEvaluatorAdapter(),
      audioOrphanSweepIntervalMs: 10,
      audioOrphanGraceMs: 0,
      audioOrphanBatchLimit: 10,
      onAudioOrphanReconciled: (result) => {
        if (result.cleaned > 0) reconciled.resolve(result);
      },
    });
    await worker.start();
    try {
      const result = await reconciled.promise;
      expect(result.cleaned).toBeGreaterThanOrEqual(1);
      const [row] = (await sql`
        SELECT state FROM app.audio_orphan_objects WHERE object_key = ${objectKey}
      `) as Array<{ state: string }>;
      expect(row?.state).toBe('cleaned');
      expect(await getAssetStorage().getStoredObject(objectKey)).toBeNull();
    } finally {
      await worker.stop();
    }
  });

  test('reuses approved teaching-reference audio only within unit and identical synthesis identity', async () => {
    let synthesizeCalls = 0;
    class CountingMockTts extends MockTtsGenerator {
      override synthesize(
        input: Parameters<MockTtsGenerator['synthesize']>[0],
      ) {
        synthesizeCalls += 1;
        return super.synthesize(input);
      }
    }
    setTtsGeneratorForTest(new CountingMockTts());
    const draft = await createVocabDraft();
    const firstRef = await createReference(
      draft.unitSlug,
      draft.scenarioSlug,
      draft.etag,
      'May I see your passport?',
    );
    const first = await generateForReference(
      draft.unitSlug,
      draft.scenarioSlug,
      firstRef.reference.referenceKey,
      firstRef.etag,
    );
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(synthesizeCalls).toBe(1);
    expect(first.asset.reviewedAt).toBeNull();

    const afterFirst = await getActivityConfig(
      client.db,
      draft.unitSlug,
      draft.scenarioSlug,
      'vocab_focus',
    );
    if (!afterFirst.ok) throw new Error(afterFirst.failure.detail);
    const secondRef = await createReference(
      draft.unitSlug,
      draft.scenarioSlug,
      afterFirst.etag,
      'May I see your passport?',
      2,
    );
    const unreviewed = await generateForReference(
      draft.unitSlug,
      draft.scenarioSlug,
      secondRef.reference.referenceKey,
      secondRef.etag,
    );
    expect(unreviewed.ok).toBe(true);
    if (!unreviewed.ok) return;
    expect(unreviewed.asset.assetId).not.toBe(first.asset.assetId);
    expect(synthesizeCalls).toBe(2);

    const firstGet = await getAsset(client.db, first.asset.assetId);
    expect(firstGet.ok).toBe(true);
    if (!firstGet.ok) return;
    const reviewed = await reviewAsset(
      client.db,
      first.asset.assetId,
      lecturerId,
      firstGet.etag,
    );
    expect(reviewed.ok).toBe(true);

    const afterSecond = await getActivityConfig(
      client.db,
      draft.unitSlug,
      draft.scenarioSlug,
      'vocab_focus',
    );
    if (!afterSecond.ok) throw new Error(afterSecond.failure.detail);
    const thirdRef = await createReference(
      draft.unitSlug,
      draft.scenarioSlug,
      afterSecond.etag,
      'May I see your passport?',
      3,
    );
    const reused = await generateForReference(
      draft.unitSlug,
      draft.scenarioSlug,
      thirdRef.reference.referenceKey,
      thirdRef.etag,
    );
    expect(reused.ok).toBe(true);
    if (!reused.ok) return;
    expect(reused.asset.assetId).toBe(first.asset.assetId);
    expect(synthesizeCalls).toBe(2);
    const [usageRows] = (await sql`
      SELECT count(*)::int AS count FROM app.ai_usage_records
      WHERE asset_id = ${first.asset.assetId}
    `) as Array<{ count: number }>;
    expect(usageRows?.count).toBe(1);

    const otherDraft = await createVocabDraft();
    const otherRef = await createReference(
      otherDraft.unitSlug,
      otherDraft.scenarioSlug,
      otherDraft.etag,
      'May I see your passport?',
    );
    const crossUnit = await generateForReference(
      otherDraft.unitSlug,
      otherDraft.scenarioSlug,
      otherRef.reference.referenceKey,
      otherRef.etag,
    );
    expect(crossUnit.ok).toBe(true);
    if (!crossUnit.ok) return;
    expect(crossUnit.asset.assetId).not.toBe(first.asset.assetId);
    expect(synthesizeCalls).toBe(3);
  });
});
