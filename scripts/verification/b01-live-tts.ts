import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { SQL } from 'bun';
import {
  accessAsset,
  getAsset,
  loadMockAssetContent,
  reviewAsset,
} from '../../src/features/learning-content/asset-service';
import {
  putActivityConfig,
  getActivityConfig,
} from '../../src/features/learning-content/activity-config-service';
import {
  createQuestion,
  generateQuestionAudio,
} from '../../src/features/learning-content/question-bank-service';
import {
  createVocabReference,
  generateVocabReferenceAudio,
} from '../../src/features/learning-content/vocab-reference-service';
import { computeAudioSha256Hex } from '../../src/features/activity/audio-validation';
import { GEMINI_TTS_PROVIDER } from '../../src/infrastructure/ai/tts/gemini-tts-generator';
import { computeTtsSourceDigest } from '../../src/infrastructure/ai/tts/mock-tts-generator';
import {
  createDatabaseClient,
  type DatabaseClient,
} from '../../src/infrastructure/database/client';
import { getAssetStorage } from '../../src/infrastructure/storage';
import { assertIsolatedTestDatabase } from '../database/guard';
import { runMigrations } from '../database/migrate';
import {
  createProfile,
  createSealedScenario,
  createSealedUnit,
} from '../../tests/database/helpers';

/**
 * Opt-in live verification for B01 Gemini TTS (task budget: at most two real
 * provider requests per invocation, one Catch the Point question and one Vocab
 * Focus reference). Automatic retries are not performed by the adapter, and
 * this script never retries. Requires an isolated TEST_DATABASE_URL and
 * `LIVE_TTS_VERIFICATION=1`; never run against production data.
 */
const BUDGET_LIMIT = 2;
const GEMINI_RPM_SPACING_MS = 21_000;
const ARTIFACT_DIR = join('.tmp', 'b01-live-verification');

const VOCAB_CONFIG = {
  itemCount: 1,
  minimumScore: '80',
  maxAcademicAttempts: 2,
  selectionPolicy: null,
  progressionPolicy: null,
  referenceAudioEnabled: true,
  referenceAudioReplayLimit: 2,
};

const QUESTION_TEXT = 'Is breakfast included with the room?';
const REFERENCE_TEXT = 'Reservation';

interface AttemptEvidence {
  useCase: 'catch_the_point' | 'vocab_focus';
  attempt: number;
  ok: boolean;
  assetId?: string;
  byteSize?: number;
  sha256?: string;
  sourceDigest?: string;
  contentType?: string;
  provider?: unknown;
  model?: unknown;
  voiceName?: unknown;
  synthetic?: unknown;
  sampleRateHz?: unknown;
  channels?: unknown;
  bitsPerSample?: unknown;
  durationMs?: unknown;
  outputPath?: string;
  storedBytesMatch?: boolean;
  lecturerAccessOk?: boolean;
  reviewed?: boolean;
  usageRecords?: Array<Record<string, unknown>>;
  failure?: { status: number; code: string; detail: string };
}

function sleep(milliseconds: number): Promise<void> {
  const { promise, resolve } = Promise.withResolvers<void>();
  setTimeout(resolve, milliseconds);
  return promise;
}

function requireOptIn(): void {
  if (process.env.LIVE_TTS_VERIFICATION !== '1') {
    throw new Error(
      'Refusing to call Gemini: set LIVE_TTS_VERIFICATION=1 to opt in',
    );
  }
  if ((process.env.AI_TTS_MODE ?? '').trim() !== 'real') {
    throw new Error('Set AI_TTS_MODE=real for live verification');
  }
  if ((process.env.GEMINI_TTS_MODEL ?? '').trim() === '') {
    throw new Error('GEMINI_TTS_MODEL is required for live verification');
  }
  if ((process.env.GEMINI_API_KEY ?? '').trim() === '') {
    throw new Error('GEMINI_API_KEY is required for live verification');
  }
  const storageDriver = (process.env.ASSET_STORAGE_DRIVER ?? 'mock').trim();
  if (storageDriver !== 'mock') {
    throw new Error(
      'Live verification writes local mock storage only; set ASSET_STORAGE_DRIVER=mock',
    );
  }
  const configuredBudget = Number(process.env.LIVE_TTS_BUDGET ?? BUDGET_LIMIT);
  if (!Number.isInteger(configuredBudget) || configuredBudget < 1 || configuredBudget > BUDGET_LIMIT) {
    throw new Error(`LIVE_TTS_BUDGET must be 1..${BUDGET_LIMIT}`);
  }
  const testUrl = process.env.TEST_DATABASE_URL;
  const configuredDatabaseUrl = process.env.DATABASE_URL;
  if (!testUrl || !configuredDatabaseUrl) {
    throw new Error('TEST_DATABASE_URL and DATABASE_URL are required');
  }
  assertIsolatedTestDatabase(testUrl, configuredDatabaseUrl);
}

async function inspectAsset(
  db: DatabaseClient['db'],
  sql: SQL,
  lecturerId: string,
  assetId: string,
  useCase: AttemptEvidence['useCase'],
  attempt: number,
): Promise<AttemptEvidence> {
  const evidence: AttemptEvidence = {
    useCase,
    attempt,
    ok: false,
    assetId,
  };
  const assetRes = await getAsset(db, assetId);
  if (!assetRes.ok) {
    evidence.failure = {
      status: assetRes.failure.status,
      code: assetRes.failure.code,
      detail: assetRes.failure.detail,
    };
    return evidence;
  }
  const [row] = (await sql`
    SELECT bytes.byte_size, bytes.sha256, bytes.source_digest, bytes.content_type,
           bytes.generation_metadata, bytes.object_key
      FROM app.learning_assets bytes WHERE bytes.id = ${assetId}
  `) as Array<Record<string, unknown>>;
  if (!row) {
    evidence.failure = {
      status: 404,
      code: 'RESOURCE_NOT_FOUND',
      detail: 'Asset row missing after generation',
    };
    return evidence;
  }
  const metadata = row.generation_metadata as Record<string, unknown>;
  const audio = (metadata.audio ?? {}) as Record<string, unknown>;
  evidence.byteSize = Number(row.byte_size);
  evidence.sha256 = String(row.sha256);
  evidence.sourceDigest = String(row.source_digest);
  evidence.contentType = String(row.content_type);
  evidence.provider = metadata.provider;
  evidence.model = metadata.model;
  evidence.voiceName = metadata.voiceName;
  evidence.synthetic = metadata.synthetic;
  evidence.sampleRateHz = audio.sampleRateHz;
  evidence.channels = audio.channels;
  evidence.bitsPerSample = audio.bitsPerSample;
  evidence.durationMs = audio.durationMs;

  const stored = await getAssetStorage().getStoredObject(String(row.object_key));
  if (stored) {
    evidence.storedBytesMatch =
      computeAudioSha256Hex(stored.bytes) === row.sha256 &&
      stored.bytes.byteLength === Number(row.byte_size);
    mkdirSync(ARTIFACT_DIR, { recursive: true });
    const outputPath = join(ARTIFACT_DIR, `${useCase}-attempt-${attempt}.wav`);
    writeFileSync(outputPath, stored.bytes);
    evidence.outputPath = outputPath;
  }

  const access = await accessAsset(db, assetId, 'lecturer');
  evidence.lecturerAccessOk = access.ok;
  const content = await loadMockAssetContent(db, assetId, 'lecturer');
  if (content.ok) {
    evidence.storedBytesMatch =
      evidence.storedBytesMatch === true &&
      computeAudioSha256Hex(content.bytes) === row.sha256;
  }

  const reviewed = await reviewAsset(db, assetId, lecturerId, assetRes.etag);
  evidence.reviewed = reviewed.ok;

  const usage = (await sql`
    SELECT capability, provider, actual_model, status, usage_metrics
      FROM app.ai_usage_records WHERE asset_id = ${assetId}
  `) as Array<Record<string, unknown>>;
  evidence.usageRecords = usage.map((entry) => ({
    capability: entry.capability,
    provider: entry.provider,
    actual_model: entry.actual_model,
    status: entry.status,
    synthetic: (entry.usage_metrics as Record<string, unknown>)?.synthetic,
  }));

  const usageRow = evidence.usageRecords[0];
  evidence.ok =
    reviewed.ok &&
    access.ok &&
    evidence.storedBytesMatch === true &&
    row.source_digest ===
      computeTtsSourceDigest({
        text: useCase === 'catch_the_point' ? QUESTION_TEXT : REFERENCE_TEXT,
        kind:
          useCase === 'catch_the_point'
            ? 'activity_question_audio'
            : 'vocab_example_audio',
      }) &&
    metadata.provider === GEMINI_TTS_PROVIDER &&
    metadata.synthetic === false &&
    usageRow?.provider === GEMINI_TTS_PROVIDER &&
    usageRow?.status === 'succeeded';
  return evidence;
}

async function main(): Promise<void> {
  requireOptIn();
  const testUrl = process.env.TEST_DATABASE_URL!;
  const configuredBudget = Number(process.env.LIVE_TTS_BUDGET ?? BUDGET_LIMIT);
  rmSync(ARTIFACT_DIR, { recursive: true, force: true });
  await runMigrations(testUrl);
  const sql = new SQL(testUrl, { max: 2 });
  const client = createDatabaseClient(testUrl);
  let attempts = 0;
  const results: AttemptEvidence[] = [];
  try {
    const lecturer = await createProfile(sql, 'lecturer');
    const suffix = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

    // Attempt 1: Catch the Point question audio through the real pipeline.
    const questionUnitSlug = `b01-live-question-${suffix}`;
    const questionScenarioSlug = `b01-live-question-${suffix}`;
    const { unitId: questionUnitId } = await createSealedUnit(
      sql,
      questionUnitSlug,
    );
    await createSealedScenario(sql, questionUnitId, questionScenarioSlug);
    const activityConfig = await putActivityConfig(
      client.db,
      questionUnitSlug,
      questionScenarioSlug,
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
    if (!activityConfig.ok) throw new Error(activityConfig.failure.detail);
    const question = await createQuestion(
      client.db,
      questionUnitSlug,
      questionScenarioSlug,
      activityConfig.etag,
      {
        questionText: QUESTION_TEXT,
        questionType: 'short_answer',
        sourceKey: null,
        referenceAnswer: null,
        expectedPoints: [],
        eligible: true,
        position: 1,
        audioAssetId: null,
      },
    );
    if (!question.ok) throw new Error(question.failure.detail);
    attempts += 1;
    const questionOutcome = await generateQuestionAudio(client.db, {
      unitSlug: questionUnitSlug,
      scenarioSlug: questionScenarioSlug,
      questionKey: question.question.questionKey,
      lecturerProfileId: lecturer.profileId,
      idempotencyKey: `b01-live-question-${suffix}`,
      ifMatchHeader: question.etag,
      rawBody: {},
    });
    results.push(
      questionOutcome.ok
        ? await inspectAsset(
            client.db,
            sql,
            lecturer.profileId,
            questionOutcome.asset.assetId,
            'catch_the_point',
            1,
          )
        : {
            useCase: 'catch_the_point',
            attempt: 1,
            ok: false,
            failure: {
              status: questionOutcome.failure.status,
              code: questionOutcome.failure.code,
              detail: questionOutcome.failure.detail,
            },
          },
    );
    if (!questionOutcome.ok) {
      console.log(JSON.stringify({ attempts, results }, null, 2));
      return;
    }
    if (attempts >= configuredBudget) {
      console.log(
        JSON.stringify(
          { attempts, budgetLimit: configuredBudget, results },
          null,
          2,
        ),
      );
      return;
    }

    // Respect the 3 RPM account budget with wall spacing before attempt 2.
    await sleep(GEMINI_RPM_SPACING_MS);

    // Attempt 2: Vocab Focus reference audio through the real pipeline.
    const vocabUnitSlug = `b01-live-vocab-${suffix}`;
    const vocabScenarioSlug = `b01-live-vocab-${suffix}`;
    const { unitId: vocabUnitId } = await createSealedUnit(sql, vocabUnitSlug);
    await createSealedScenario(sql, vocabUnitId, vocabScenarioSlug);
    const vocabConfig = await putActivityConfig(
      client.db,
      vocabUnitSlug,
      vocabScenarioSlug,
      'vocab_focus',
      '*',
      null,
      { activityType: 'vocab_focus', configuration: VOCAB_CONFIG },
    );
    if (!vocabConfig.ok) throw new Error(vocabConfig.failure.detail);
    const reference = await createVocabReference(
      client.db,
      vocabUnitSlug,
      vocabScenarioSlug,
      vocabConfig.etag,
      {
        referenceText: REFERENCE_TEXT,
        textKind: 'word',
        eligible: true,
        position: 1,
        audioAssetId: null,
      },
    );
    if (!reference.ok) throw new Error(reference.failure.detail);
    const currentVocab = await getActivityConfig(
      client.db,
      vocabUnitSlug,
      vocabScenarioSlug,
      'vocab_focus',
    );
    if (!currentVocab.ok) throw new Error(currentVocab.failure.detail);
    attempts += 1;
    const vocabOutcome = await generateVocabReferenceAudio(client.db, {
      unitSlug: vocabUnitSlug,
      scenarioSlug: vocabScenarioSlug,
      referenceKey: reference.reference.referenceKey,
      lecturerProfileId: lecturer.profileId,
      idempotencyKey: `b01-live-vocab-${suffix}`,
      ifMatchHeader: currentVocab.etag,
      rawBody: {},
    });
    results.push(
      vocabOutcome.ok
        ? await inspectAsset(
            client.db,
            sql,
            lecturer.profileId,
            vocabOutcome.asset.assetId,
            'vocab_focus',
            2,
          )
        : {
            useCase: 'vocab_focus',
            attempt: 2,
            ok: false,
            failure: {
              status: vocabOutcome.failure.status,
              code: vocabOutcome.failure.code,
              detail: vocabOutcome.failure.detail,
            },
          },
    );
    console.log(
      JSON.stringify(
        {
          attempts,
          budgetLimit: configuredBudget,
          results,
        },
        null,
        2,
      ),
    );
  } finally {
    await client.close();
    await sql.close();
  }
}

await main();
