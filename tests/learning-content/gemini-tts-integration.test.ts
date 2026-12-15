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
import { audioAccessSchema } from '../../src/contracts/dto';
import {
  createVocabReference,
  generateVocabReferenceAudio,
} from '../../src/features/learning-content/vocab-reference-service';
import {
  createQuestion,
  generateMissingQuestionAudio,
  generateQuestionAudio,
} from '../../src/features/learning-content/question-bank-service';
import {
  putActivityConfig,
  getActivityConfig,
} from '../../src/features/learning-content/activity-config-service';
import {
  accessAsset,
  getAsset,
  loadMockAssetContent,
  reviewAsset,
  signScopedAudioAccessToken,
} from '../../src/features/learning-content/asset-service';
import {
  computeTtsSourceDigest,
  DEFAULT_TTS_VOICE_KEY,
} from '../../src/infrastructure/ai/tts/mock-tts-generator';
import { GeminiTtsGenerator } from '../../src/infrastructure/ai/tts/gemini-tts-generator';
import { setTtsGeneratorForTest } from '../../src/infrastructure/ai/tts';
import {
  TtsConfigurationError,
  TtsProviderError,
} from '../../src/infrastructure/ai/tts/types';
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

const MODEL = 'gemini-3.8-flash-lite-tts';
const VOICE = 'Kore';
const VOCAB_CONFIG = {
  itemCount: 1,
  minimumScore: '80',
  maxAcademicAttempts: 2,
  selectionPolicy: null,
  progressionPolicy: null,
  referenceAudioEnabled: true,
  referenceAudioReplayLimit: 2,
};

function buildWav(pcm: Uint8Array, sampleRateHz = 24_000): Uint8Array {
  const bytes = new Uint8Array(44 + pcm.byteLength);
  const view = new DataView(bytes.buffer);
  const writeAscii = (offset: number, value: string) => {
    for (let index = 0; index < value.length; index += 1) {
      view.setUint8(offset + index, value.charCodeAt(index));
    }
  };
  writeAscii(0, 'RIFF');
  view.setUint32(4, 36 + pcm.byteLength, true);
  writeAscii(8, 'WAVE');
  writeAscii(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRateHz, true);
  view.setUint32(28, sampleRateHz * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeAscii(36, 'data');
  view.setUint32(40, pcm.byteLength, true);
  bytes.set(pcm, 44);
  return bytes;
}

const WAV_BYTES = buildWav(new Uint8Array(480).fill(11));
const WAV_BASE64 = Buffer.from(WAV_BYTES).toString('base64');

function successBody(): string {
  return JSON.stringify({
    steps: [
      { type: 'user_input' },
      {
        type: 'model_output',
        content: [{ type: 'audio', data: WAV_BASE64, mime_type: 'audio/wav' }],
      },
    ],
  });
}

interface FetchState {
  calls: number;
  responder: () => Response;
}

function installGeminiAdapter(state: FetchState): void {
  const fetchImpl = (async () => {
    state.calls += 1;
    return state.responder();
  }) as unknown as typeof fetch;
  setTtsGeneratorForTest(
    new GeminiTtsGenerator(
      {
        apiKey: 'integration-test-placeholder',
        model: MODEL,
        voice: VOICE,
        timeoutMs: 15_000,
        requestsPerMinute: 60,
        maxQueueWaitMs: 1_500,
      },
      { fetchImpl },
    ),
  );
}

function okResponse(): Response {
  return new Response(successBody(), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });
}

function failureResponse(status: number, retryAfter?: string): Response {
  return new Response(JSON.stringify({ error: { status: 'UPSTREAM_ERROR' } }), {
    status,
    headers: {
      'content-type': 'application/json',
      ...(retryAfter ? { 'retry-after': retryAfter } : {}),
    },
  });
}

interface Draft {
  unitSlug: string;
  scenarioSlug: string;
  scenarioId: string;
  itemKey: string;
  etag: string;
}

class TrackingStorage extends LocalMockAssetStorage {
  readonly writtenKeys: string[] = [];

  override async putGeneratedObject(input: {
    objectKey: string;
    bytes: Uint8Array;
    contentType: string;
  }): Promise<{ byteSize: number; sha256: string }> {
    this.writtenKeys.push(input.objectKey);
    return super.putGeneratedObject(input);
  }
}

let sql: SQL;
let client: DatabaseClient;
let lecturerId = '';
let state: FetchState;
const originalStorageDriver = process.env.ASSET_STORAGE_DRIVER;

function suffix(): string {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

async function createQuestionDraft(
  text = 'What is the soup of the day?',
): Promise<Draft> {
  const tag = suffix();
  const unitSlug = `b01-q-unit-${tag}`;
  const scenarioSlug = `b01-q-scenario-${tag}`;
  const { unitId } = await createSealedUnit(sql, unitSlug);
  const { scenarioId } = await createSealedScenario(sql, unitId, scenarioSlug);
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
      questionText: text,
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
  return {
    unitSlug,
    scenarioSlug,
    scenarioId,
    itemKey: created.question.questionKey,
    etag: created.etag,
  };
}

async function createVocabDraft(text = 'Reservation'): Promise<Draft> {
  const tag = suffix();
  const unitSlug = `b01-v-unit-${tag}`;
  const scenarioSlug = `b01-v-scenario-${tag}`;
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
  const reference = await createVocabReference(
    client.db,
    unitSlug,
    scenarioSlug,
    config.etag,
    {
      referenceText: text,
      textKind: 'word',
      eligible: true,
      position: 1,
      audioAssetId: null,
    },
  );
  if (!reference.ok) throw new Error(reference.failure.detail);
  return {
    unitSlug,
    scenarioSlug,
    scenarioId,
    itemKey: reference.reference.referenceKey,
    etag: reference.etag,
  };
}

function generateQuestion(
  draft: Draft,
  idempotencyKey = `b01-q-gen-${crypto.randomUUID()}`,
) {
  return generateQuestionAudio(client.db, {
    unitSlug: draft.unitSlug,
    scenarioSlug: draft.scenarioSlug,
    questionKey: draft.itemKey,
    lecturerProfileId: lecturerId,
    idempotencyKey,
    ifMatchHeader: draft.etag,
    rawBody: {},
  });
}

function generateReference(
  draft: Draft,
  idempotencyKey = `b01-v-gen-${crypto.randomUUID()}`,
) {
  return generateVocabReferenceAudio(client.db, {
    unitSlug: draft.unitSlug,
    scenarioSlug: draft.scenarioSlug,
    referenceKey: draft.itemKey,
    lecturerProfileId: lecturerId,
    idempotencyKey,
    ifMatchHeader: draft.etag,
    rawBody: {},
  });
}

async function persistenceCounts(): Promise<{
  assets: number;
  orphans: number;
}> {
  const [assets] = (await sql`
    SELECT count(*)::int AS count FROM app.learning_assets
  `) as Array<{ count: number }>;
  // Resolved ledger rows are durable evidence of cleanup, not pending work.
  const [orphans] = (await sql`
    SELECT count(*)::int AS count FROM app.audio_orphan_objects
     WHERE state = 'pending'
  `) as Array<{ count: number }>;
  return { assets: assets.count, orphans: orphans.count };
}

async function assertNoPersistenceEvidence(
  draft: Draft,
  storage: TrackingStorage,
  before: { assets: number; orphans: number },
): Promise<void> {
  const after = await persistenceCounts();
  expect(after.assets).toBe(before.assets);
  expect(after.orphans).toBe(before.orphans);
  const [config] = (await sql`
    SELECT ac.id FROM app.activity_configurations ac
     WHERE ac.scenario_id = ${draft.scenarioId}
     LIMIT 1
  `) as Array<{ id: string }>;
  expect(config).toBeTruthy();
  const configId = config!.id;
  const [scopedAssets] = (await sql`
    SELECT count(*)::int AS count FROM app.learning_assets
     WHERE generation_metadata->>'configId' = ${configId}
  `) as Array<{ count: number }>;
  expect(scopedAssets.count).toBe(0);
  const [scopedOrphans] = (await sql`
    SELECT count(*)::int AS count FROM app.audio_orphan_objects
     WHERE state = 'pending'
       AND object_key LIKE ${`tts/%/${configId}/%`}
  `) as Array<{ count: number }>;
  expect(scopedOrphans.count).toBe(0);
  expect(storage.writtenKeys).toEqual([]);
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
  resetAssetStorageForTests();
  setTtsGeneratorForTest(null);
  state = { calls: 0, responder: okResponse };
  installGeminiAdapter(state);
});

afterEach(() => {
  setTtsGeneratorForTest(null);
  resetAssetStorageForTests();
});

describe('B01 Gemini TTS integration through the shared pipeline', () => {
  test('AI Activity (Catch the Point) question audio carries Gemini provenance', async () => {
    const draft = await createQuestionDraft();
    const generated = await generateQuestion(draft);
    if (!generated.ok) throw new Error(generated.failure.detail);
    expect(state.calls).toBe(1);
    const asset = generated.asset;
    expect(asset.state).toBe('ready');
    expect(asset.kind).toBe('activity_question_audio');
    expect(asset.contentType).toBe('audio/wav');

    const [row] = (await sql`
      SELECT object_key, sha256, source_digest, content_type, generation_metadata
        FROM app.learning_assets WHERE id = ${asset.assetId}
    `) as Array<Record<string, unknown>>;
    expect(row.content_type).toBe('audio/wav');
    expect(row.source_digest).toBe(
      computeTtsSourceDigest({
        text: 'What is the soup of the day?',
        kind: 'activity_question_audio',
      }),
    );
    const stored = await getAssetStorage().getStoredObject(
      String(row.object_key),
    );
    expect(stored).not.toBeNull();
    expect(stored!.bytes).toEqual(WAV_BYTES);
    expect(row.sha256).toBe(computeAudioSha256Hex(stored!.bytes));
    const metadata = row.generation_metadata as Record<string, unknown>;
    expect(metadata.provider).toBe('google');
    expect(metadata.synthetic).toBe(false);
    expect(metadata.model).toBe(MODEL);
    expect(metadata.voiceName).toBe(VOICE);
    expect(metadata.voiceKey).toBe(DEFAULT_TTS_VOICE_KEY);
    expect(metadata.locale).toBe('en-US');

    const [usage] = (await sql`
      SELECT capability, provider, status, actual_model FROM app.ai_usage_records
       WHERE asset_id = ${asset.assetId}
    `) as Array<Record<string, unknown>>;
    expect(usage.capability).toBe('tts');
    expect(usage.provider).toBe('google');
    expect(usage.status).toBe('succeeded');
    expect(usage.actual_model).toBe(MODEL);
  });

  test('Vocab Focus reference audio goes through the same Gemini adapter', async () => {
    const draft = await createVocabDraft('Concierge desk');
    const generated = await generateReference(draft);
    if (!generated.ok) throw new Error(generated.failure.detail);
    expect(state.calls).toBe(1);
    const asset = generated.asset;
    expect(asset.state).toBe('ready');
    expect(asset.kind).toBe('vocab_example_audio');
    expect(asset.contentType).toBe('audio/wav');

    const [row] = (await sql`
      SELECT object_key, sha256, source_digest, generation_metadata
        FROM app.learning_assets WHERE id = ${asset.assetId}
    `) as Array<Record<string, unknown>>;
    expect(row.source_digest).toBe(
      computeTtsSourceDigest({
        text: 'Concierge desk',
        kind: 'vocab_example_audio',
      }),
    );
    const stored = await getAssetStorage().getStoredObject(
      String(row.object_key),
    );
    expect(stored!.bytes).toEqual(WAV_BYTES);
    expect(row.sha256).toBe(computeAudioSha256Hex(stored!.bytes));
    const metadata = row.generation_metadata as Record<string, unknown>;
    expect(metadata.provider).toBe('google');
    expect(metadata.synthetic).toBe(false);
    expect(metadata.voiceName).toBe(VOICE);
    const [usage] = (await sql`
      SELECT capability, provider, status FROM app.ai_usage_records
       WHERE asset_id = ${asset.assetId}
    `) as Array<Record<string, unknown>>;
    expect(usage.capability).toBe('tts');
    expect(usage.provider).toBe('google');
    expect(usage.status).toBe('succeeded');
  });

  test('review approves; lecturer and signed student access retrieve the bytes', async () => {
    const draft = await createVocabDraft('Reservation');
    const generated = await generateReference(draft);
    if (!generated.ok) throw new Error(generated.failure.detail);
    const assetId = generated.asset.assetId;

    const lecturerAccess = await accessAsset(client.db, assetId, 'lecturer');
    expect(lecturerAccess.ok).toBe(true);
    const studentDirect = await accessAsset(client.db, assetId, 'student');
    expect(studentDirect.ok).toBe(false);
    if (!studentDirect.ok) expect(studentDirect.failure.status).toBe(403);
    const studentUnsigned = await loadMockAssetContent(
      client.db,
      assetId,
      'student',
    );
    expect(studentUnsigned.ok).toBe(false);

    const assetGet = await getAsset(client.db, assetId);
    expect(assetGet.ok).toBe(true);
    if (!assetGet.ok) return;
    const reviewed = await reviewAsset(
      client.db,
      assetId,
      lecturerId,
      assetGet.etag,
    );
    expect(reviewed.ok).toBe(true);
    if (!reviewed.ok) return;
    expect(reviewed.asset.reviewedAt).not.toBeNull();

    const [row] = (await sql`
      SELECT object_key, sha256 FROM app.learning_assets WHERE id = ${assetId}
    `) as Array<{ object_key: string; sha256: string }>;
    const lecturerBytes = await loadMockAssetContent(
      client.db,
      assetId,
      'lecturer',
    );
    expect(lecturerBytes.ok).toBe(true);
    if (lecturerBytes.ok) {
      expect(lecturerBytes.bytes).toEqual(WAV_BYTES);
      expect(computeAudioSha256Hex(lecturerBytes.bytes)).toBe(row.sha256);
      expect(lecturerBytes.contentType).toBe('audio/wav');
    }

    const signedAccess = await getAssetStorage().createAccessUrl({
      assetId,
      objectKey: row.object_key,
      contentType: 'audio/wav',
    });
    const expiresMs = signedAccess.expiresAt.getTime();
    const signedUrl = new URL(signedAccess.url);
    signedUrl.searchParams.set('expires', String(expiresMs));
    signedUrl.searchParams.set(
      'sig',
      signScopedAudioAccessToken({
        assetId,
        studentId: lecturerId,
        expiresMs,
      }),
    );
    const scoped = await loadMockAssetContent(client.db, assetId, 'student', {
      studentId: lecturerId,
      expires: signedUrl.searchParams.get('expires'),
      sig: signedUrl.searchParams.get('sig'),
    });
    expect(scoped.ok).toBe(true);
    if (scoped.ok) {
      expect(scoped.bytes).toEqual(WAV_BYTES);
      expect(scoped.contentType).toBe('audio/wav');
    }
    const forged = await loadMockAssetContent(client.db, assetId, 'student', {
      studentId: lecturerId,
      expires: signedUrl.searchParams.get('expires'),
      sig: 'forged-signature',
    });
    expect(forged.ok).toBe(false);
    const audioAccess = audioAccessSchema.parse({
      url: signedUrl.toString(),
      expiresAt: signedAccess.expiresAt.toISOString(),
      contentType: signedAccess.contentType,
      stateRevision: '0',
    });
    expect(audioAccess.url).toContain('/mock-content');
  });

  test('idempotent replay returns the same asset without a second fetch', async () => {
    const draft = await createQuestionDraft();
    const key = `b01-idem-${crypto.randomUUID()}`;
    const first = await generateQuestion(draft, key);
    if (!first.ok) throw new Error(first.failure.detail);
    expect(state.calls).toBe(1);
    const current = await getActivityConfig(
      client.db,
      draft.unitSlug,
      draft.scenarioSlug,
      'activity',
    );
    if (!current.ok) throw new Error(current.failure.detail);
    const replay = await generateQuestionAudio(client.db, {
      unitSlug: draft.unitSlug,
      scenarioSlug: draft.scenarioSlug,
      questionKey: draft.itemKey,
      lecturerProfileId: lecturerId,
      idempotencyKey: key,
      ifMatchHeader: current.etag,
      rawBody: {},
    });
    expect(replay.ok).toBe(true);
    if (!replay.ok) return;
    expect(replay.asset.assetId).toBe(first.asset.assetId);
    expect(state.calls).toBe(1);
    const [usageCount] = (await sql`
      SELECT count(*)::int AS count FROM app.ai_usage_records
       WHERE asset_id = ${first.asset.assetId}
    `) as Array<{ count: number }>;
    expect(usageCount.count).toBe(1);
  });

  test('provider 500 returns 503 PROVIDER_UNAVAILABLE with no persistence evidence', async () => {
    state.responder = () => failureResponse(500);
    const draft = await createQuestionDraft();
    const storage = new TrackingStorage();
    setAssetStorageForTests(storage);
    const before = await persistenceCounts();
    const generated = await generateQuestion(draft);
    expect(generated.ok).toBe(false);
    if (!generated.ok) {
      expect(generated.failure.status).toBe(503);
      expect(generated.failure.code).toBe('PROVIDER_UNAVAILABLE');
    }
    expect(state.calls).toBe(1);
    await assertNoPersistenceEvidence(draft, storage, before);
  });

  test('provider 429 returns 429 RATE_LIMITED with retry-after and no persistence evidence', async () => {
    state.responder = () => failureResponse(429, '7');
    const draft = await createVocabDraft();
    const storage = new TrackingStorage();
    setAssetStorageForTests(storage);
    const before = await persistenceCounts();
    const generated = await generateReference(draft);
    expect(generated.ok).toBe(false);
    if (!generated.ok) {
      expect(generated.failure.status).toBe(429);
      expect(generated.failure.code).toBe('RATE_LIMITED');
      expect(generated.failure.headers?.['retry-after']).toBe('7');
    }
    expect(state.calls).toBe(1);
    await assertNoPersistenceEvidence(draft, storage, before);
  });

  test('a missing provider configuration is a 503 without persistence', async () => {
    setTtsGeneratorForTest({
      async synthesize() {
        throw new TtsConfigurationError(
          'Invalid TTS configuration: GEMINI_API_KEY is required when TTS_PROVIDER=gemini',
        );
      },
    });
    const draft = await createVocabDraft();
    const storage = new TrackingStorage();
    setAssetStorageForTests(storage);
    const before = await persistenceCounts();
    const generated = await generateReference(draft);
    expect(generated.ok).toBe(false);
    if (!generated.ok) {
      expect(generated.failure.status).toBe(503);
      expect(generated.failure.code).toBe('PROVIDER_UNAVAILABLE');
      expect(generated.failure.detail).toContain('not configured');
    }
    await assertNoPersistenceEvidence(draft, storage, before);
  });

  test('rejected credentials and provider timeouts map to 503 without persistence', async () => {
    state.calls = 0;
    state.responder = () => failureResponse(401);
    installGeminiAdapter(state);
    const unauthorizedDraft = await createVocabDraft();
    const unauthorizedStorage = new TrackingStorage();
    setAssetStorageForTests(unauthorizedStorage);
    const unauthorizedBefore = await persistenceCounts();
    const unauthorized = await generateReference(unauthorizedDraft);
    expect(unauthorized.ok).toBe(false);
    if (!unauthorized.ok) {
      expect(unauthorized.failure.status).toBe(503);
      expect(unauthorized.failure.code).toBe('PROVIDER_UNAVAILABLE');
    }
    expect(state.calls).toBe(1);
    await assertNoPersistenceEvidence(
      unauthorizedDraft,
      unauthorizedStorage,
      unauthorizedBefore,
    );

    setTtsGeneratorForTest({
      async synthesize() {
        throw new TtsProviderError('timeout', 'Gemini TTS request timed out');
      },
    });
    const timeoutDraft = await createVocabDraft();
    const timeoutStorage = new TrackingStorage();
    setAssetStorageForTests(timeoutStorage);
    const timeoutBefore = await persistenceCounts();
    const timedOut = await generateReference(timeoutDraft);
    expect(timedOut.ok).toBe(false);
    if (!timedOut.ok) {
      expect(timedOut.failure.status).toBe(503);
      expect(timedOut.failure.code).toBe('PROVIDER_UNAVAILABLE');
      expect(timedOut.failure.detail).toContain('timed out');
    }
    await assertNoPersistenceEvidence(
      timeoutDraft,
      timeoutStorage,
      timeoutBefore,
    );
  });

  test('a storage failure after synthesis leaves no ready asset or pending orphan', async () => {
    state.calls = 0;
    state.responder = okResponse;
    installGeminiAdapter(state);
    class FailingStorage extends TrackingStorage {
      override async putGeneratedObject(): Promise<{
        byteSize: number;
        sha256: string;
      }> {
        throw new Error('storage offline');
      }
    }
    const draft = await createVocabDraft();
    const storage = new FailingStorage();
    setAssetStorageForTests(storage);
    const before = await persistenceCounts();
    const generated = await generateReference(draft);
    expect(generated.ok).toBe(false);
    if (!generated.ok) {
      expect(generated.failure.status).toBe(500);
      expect(generated.failure.code).toBe('TECHNICAL_FAILURE');
      expect(generated.failure.detail).toContain('upload failed');
    }
    expect(state.calls).toBe(1);
    await assertNoPersistenceEvidence(draft, storage, before);
  });

  test('provenance naming an unsupported provider is rejected before upload', async () => {
    setTtsGeneratorForTest({
      async synthesize(input) {
        return {
          audioBytes: WAV_BYTES,
          contentType: 'audio/wav',
          sha256: computeAudioSha256Hex(WAV_BYTES),
          sourceDigest: computeTtsSourceDigest(input),
          generationMetadata: {
            provider: 'gemini',
            synthetic: false,
            model: MODEL,
            voiceName: VOICE,
          },
        };
      },
    });
    const draft = await createVocabDraft();
    const storage = new TrackingStorage();
    setAssetStorageForTests(storage);
    const before = await persistenceCounts();
    const generated = await generateReference(draft);
    expect(generated.ok).toBe(false);
    if (!generated.ok) {
      expect(generated.failure.status).toBe(500);
      expect(generated.failure.code).toBe('TECHNICAL_FAILURE');
      expect(generated.failure.detail).toContain('unsupported provider');
    }
    await assertNoPersistenceEvidence(draft, storage, before);
  });

  test('bulk generation reports per-item quota failure and resumes missing audio', async () => {
    const tag = suffix();
    const unitSlug = `b01-bulk-unit-${tag}`;
    const scenarioSlug = `b01-bulk-scenario-${tag}`;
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
    let etag = config.etag;
    const questionKeys: string[] = [];
    const texts = [
      'Is breakfast included?',
      'Where is the lift?',
      'Can I have the bill?',
    ];
    for (const [index, text] of texts.entries()) {
      const created = await createQuestion(
        client.db,
        unitSlug,
        scenarioSlug,
        etag,
        {
          questionText: text,
          questionType: 'short_answer',
          sourceKey: null,
          referenceAnswer: null,
          expectedPoints: [],
          eligible: true,
          position: index + 1,
          audioAssetId: null,
        },
      );
      if (!created.ok) throw new Error(created.failure.detail);
      etag = created.etag;
      questionKeys.push(created.question.questionKey);
    }

    let providerCalls = 0;
    const fetchImpl = (async () => {
      providerCalls += 1;
      return providerCalls === 1 ? okResponse() : failureResponse(429, '20');
    }) as unknown as typeof fetch;
    setTtsGeneratorForTest(
      new GeminiTtsGenerator(
        {
          apiKey: 'integration-test-placeholder',
          model: MODEL,
          voice: VOICE,
          timeoutMs: 15_000,
          requestsPerMinute: 600,
          maxQueueWaitMs: 1_500,
        },
        { fetchImpl },
      ),
    );

    const first = await generateMissingQuestionAudio(client.db, {
      unitSlug,
      scenarioSlug,
      lecturerProfileId: lecturerId,
      idempotencyKey: `b01-bulk-first-${tag}`,
      ifMatchHeader: etag,
      rawBody: {},
    });
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(first.results.map((result) => result.status)).toEqual([
      'generated',
      'failed',
      'failed',
    ]);
    expect(first.results[1]?.detail).toContain('quota');
    expect(first.results[2]?.detail).toContain('quota');
    expect(providerCalls).toBe(3);

    providerCalls = 0;
    const resumedFetch = (async () => {
      providerCalls += 1;
      return okResponse();
    }) as unknown as typeof fetch;
    setTtsGeneratorForTest(
      new GeminiTtsGenerator(
        {
          apiKey: 'integration-test-placeholder',
          model: MODEL,
          voice: VOICE,
          timeoutMs: 15_000,
          requestsPerMinute: 600,
          maxQueueWaitMs: 1_500,
        },
        { fetchImpl: resumedFetch },
      ),
    );
    const resumed = await generateMissingQuestionAudio(client.db, {
      unitSlug,
      scenarioSlug,
      lecturerProfileId: lecturerId,
      idempotencyKey: `b01-bulk-second-${tag}`,
      ifMatchHeader: first.configEtag,
      rawBody: {},
    });
    expect(resumed.ok).toBe(true);
    if (!resumed.ok) return;
    expect(resumed.results.map((result) => result.status)).toEqual([
      'generated',
      'generated',
    ]);
    expect(providerCalls).toBe(2);

    const [stored] = (await sql`
      SELECT count(*)::int AS total FROM app.learning_assets
       WHERE kind = 'activity_question_audio'
         AND generation_metadata->>'itemKey' IN (
           ${questionKeys[0]}, ${questionKeys[1]}, ${questionKeys[2]}
         )
    `) as Array<{ total: number }>;
    expect(stored.total).toBe(3);
  });

  test('inconsistent provenance is a 500 TECHNICAL_FAILURE', async () => {
    setTtsGeneratorForTest({
      async synthesize(input) {
        return {
          audioBytes: WAV_BYTES,
          contentType: 'audio/wav',
          sha256: computeAudioSha256Hex(WAV_BYTES),
          sourceDigest: computeTtsSourceDigest(input),
          generationMetadata: {
            provider: 'google',
            synthetic: true,
            model: MODEL,
            voiceName: VOICE,
          },
        };
      },
    });
    const draft = await createVocabDraft();
    const storage = new TrackingStorage();
    setAssetStorageForTests(storage);
    const before = await persistenceCounts();
    const generated = await generateReference(draft);
    expect(generated.ok).toBe(false);
    if (!generated.ok) {
      expect(generated.failure.status).toBe(500);
      expect(generated.failure.code).toBe('TECHNICAL_FAILURE');
    }
    expect(state.calls).toBe(0);
    await assertNoPersistenceEvidence(draft, storage, before);
  });
});
