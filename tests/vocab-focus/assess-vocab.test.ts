import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { SQL } from 'bun';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  resultDetailSchema,
  vocabSessionSchema,
} from '../../src/contracts/dto';
import { MockGeminiEvaluatorAdapter } from '../../src/infrastructure/ai/evaluator/mock-gemini-evaluator-adapter';
import { setSharedSpeechAssessmentAdapterForTest } from '../../src/infrastructure/ai/runtime';
import { MockAzureSpeechAdapter } from '../../src/infrastructure/ai/speech/mock-azure-speech-adapter';
import { createDatabaseClient } from '../../src/infrastructure/database/client';
import { LocalFileEvidenceStore } from '../../src/infrastructure/evidence/local-file-evidence-store';
import {
  closeDispatchBoss,
  createQueueBoss,
} from '../../src/infrastructure/queue/boss';
import { createConversationWorker } from '../../src/worker';
import { processAssessVocabJob } from '../../src/worker/handlers/assess-vocab';
import { assertIsolatedTestDatabase } from '../../scripts/database/guard';
import { runMigrations } from '../../scripts/database/migrate';
import { resetAssetStorageForTests } from '../../src/infrastructure/storage';
import { createProfile } from '../database/helpers';
import {
  createPublishedVocabFixture,
  type SealedVocabFixture,
} from './helpers/sealed-vocab-fixture';
import {
  createNonSyntheticVocabSession,
  seedLegacyAssessedAttempts,
} from './helpers/real-vocab-session';
import { markFixtureAccountVerified } from '../auth/support/verified-accounts';

const BASE_URL = 'http://localhost:3000';
const originalDevUrl = process.env.DATABASE_URL;
const originalQueueDispatch = process.env.ENABLE_QUEUE_DISPATCH;
const originalTempEvidenceDir = process.env.TEMPORARY_EVIDENCE_DIR;
const testUrl = process.env.TEST_DATABASE_URL;

if (!testUrl) throw new Error('TEST_DATABASE_URL is required');
if (!originalDevUrl) throw new Error('DATABASE_URL is required');
assertIsolatedTestDatabase(testUrl, originalDevUrl);
process.env.DATABASE_URL = testUrl;
const originalStorageDriver = process.env.ASSET_STORAGE_DRIVER;
process.env.ASSET_STORAGE_DRIVER = 'mock';

let sql: SQL;
let tempEvidenceDir: string;
let fixture: SealedVocabFixture;
let studentCookie = '';
let studentProfileId = '';
let auth: typeof import('../../src/infrastructure/auth');
let authRoute: typeof import('../../src/app/api/auth/[...all]/route');
let sessionsRoute: typeof import('../../src/app/api/v1/sessions/route');
let attemptsRoute: typeof import('../../src/app/api/v1/sessions/[sessionSlug]/vocab-focus/items/[position]/attempts/route');
let finishRoute: typeof import('../../src/app/api/v1/sessions/[sessionSlug]/finish/route');
let resultRoute: typeof import('../../src/app/api/v1/sessions/[sessionSlug]/result/route');

const password = 'Correct-Horse-Battery-9';

function makeAudioFile(durationMs = 400): File {
  const sampleRate = 16_000;
  const samples = Math.max(1, Math.floor((sampleRate * durationMs) / 1000));
  const dataSize = samples * 2;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);
  const write = (offset: number, value: string) => {
    for (let i = 0; i < value.length; i += 1) {
      view.setUint8(offset + i, value.charCodeAt(i));
    }
  };
  write(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  write(8, 'WAVE');
  write(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  write(36, 'data');
  view.setUint32(40, dataSize, true);
  return new File([buffer], 'reading.wav', { type: 'audio/wav' });
}

function cookieHeader(response: Response): string {
  return response.headers
    .getSetCookie()
    .map((value) => value.split(';', 1)[0])
    .filter(Boolean)
    .join('; ');
}

beforeAll(async () => {
  sql = new SQL(testUrl, { max: 2 });
  await sql`DROP SCHEMA IF EXISTS app CASCADE`;
  await sql`DROP SCHEMA IF EXISTS drizzle CASCADE`;
  await sql`DROP SCHEMA IF EXISTS pgboss CASCADE`;
  await runMigrations(testUrl);

  tempEvidenceDir = await mkdtemp(join(tmpdir(), 'iserve-voc-worker-'));
  process.env.TEMPORARY_EVIDENCE_DIR = tempEvidenceDir;
  process.env.ENABLE_QUEUE_DISPATCH = 'true';

  auth = await import('../../src/infrastructure/auth');
  authRoute = await import('../../src/app/api/auth/[...all]/route');
  sessionsRoute = await import('../../src/app/api/v1/sessions/route');
  attemptsRoute =
    await import('../../src/app/api/v1/sessions/[sessionSlug]/vocab-focus/items/[position]/attempts/route');
  finishRoute =
    await import('../../src/app/api/v1/sessions/[sessionSlug]/finish/route');
  resultRoute =
    await import('../../src/app/api/v1/sessions/[sessionSlug]/result/route');

  const suffix = Date.now().toString(36);
  const email = `vocworker.${suffix}@example.test`;
  const signUpRes = await authRoute.POST(
    new Request(`${BASE_URL}/api/auth/sign-up/email`, {
      method: 'POST',
      headers: { origin: BASE_URL, 'content-type': 'application/json' },
      body: JSON.stringify({
        email,
        password,
        name: 'Vocab Worker Student',
      }),
    }),
  );
  expect(signUpRes.status).toBe(200);
  expect(cookieHeader(signUpRes)).toBe('');
  await markFixtureAccountVerified(auth.getAuthDb(), email);
  // Registration issues no session until the address is verified.
  const signInRes = await authRoute.POST(
    new Request(`${BASE_URL}/api/auth/sign-in/email`, {
      method: 'POST',
      headers: { origin: BASE_URL, 'content-type': 'application/json' },
      body: JSON.stringify({ email, password }),
    }),
  );
  expect(signInRes.status).toBe(200);
  studentCookie = cookieHeader(signInRes);
  const [studentProfile] = (await sql`
    SELECT id FROM app.user_profiles WHERE auth_user_id IS NOT NULL
    ORDER BY created_at DESC LIMIT 1
  `) as Array<{ id: string }>;
  const [studentRow] = (await sql`
    SELECT up.id
      FROM app.user_profiles up
      JOIN app.users u ON u.id = up.auth_user_id
     WHERE u.email = ${email}
  `) as Array<{ id: string }>;
  studentProfileId = studentRow?.id ?? studentProfile.id;

  const lecturer = await createProfile(sql, 'lecturer');
  fixture = await createPublishedVocabFixture(sql, {
    referenceCount: 3,
    itemCount: 3,
    minimumScore: '80',
    maxAcademicAttempts: 2,
    referenceAudioEnabled: true,
    withAudioAssets: true,
    lecturerProfileId: lecturer.profileId,
  });
}, 30_000);

afterAll(async () => {
  setSharedSpeechAssessmentAdapterForTest(null);
  resetAssetStorageForTests();
  if (originalStorageDriver === undefined) {
    delete process.env.ASSET_STORAGE_DRIVER;
  } else {
    process.env.ASSET_STORAGE_DRIVER = originalStorageDriver;
  }
  await closeDispatchBoss();
  await auth.closeAuth();
  await sql.close();
  if (tempEvidenceDir) {
    await rm(tempEvidenceDir, { recursive: true, force: true });
  }
  process.env.DATABASE_URL = originalDevUrl;
  if (originalQueueDispatch === undefined) {
    delete process.env.ENABLE_QUEUE_DISPATCH;
  } else {
    process.env.ENABLE_QUEUE_DISPATCH = originalQueueDispatch;
  }
  if (originalTempEvidenceDir === undefined) {
    delete process.env.TEMPORARY_EVIDENCE_DIR;
  } else {
    process.env.TEMPORARY_EVIDENCE_DIR = originalTempEvidenceDir;
  }
});

describe('M05 pg-boss assess-vocab worker E2E', () => {
  test('aggregates deterministic session score without CEFR and projects vocabItems + provenance', async () => {
    const speechAdapter = new MockAzureSpeechAdapter();
    speechAdapter.enqueueScores(84, 90, 96); // mean = 90
    setSharedSpeechAssessmentAdapterForTest(speechAdapter);

    const createRes = await sessionsRoute.POST(
      new Request(`${BASE_URL}/api/v1/sessions`, {
        method: 'POST',
        headers: {
          origin: BASE_URL,
          cookie: studentCookie,
          'content-type': 'application/json',
          'idempotency-key': `voc-w-create-${crypto.randomUUID()}`,
        },
        body: JSON.stringify({
          unitSlug: fixture.unitSlug,
          scenarioSlug: fixture.scenarioSlug,
          activityType: 'vocab_focus',
        }),
      }),
    );
    expect(createRes.status).toBe(201);
    const created = vocabSessionSchema.parse(await createRes.json());
    const slug = created.summary.status.sessionSlug;
    let etag = createRes.headers.get('etag')!;

    for (let pos = 1; pos <= 3; pos += 1) {
      const form = new FormData();
      form.append('audio', makeAudioFile());
      const res = await attemptsRoute.POST(
        new Request(
          `${BASE_URL}/api/v1/sessions/${slug}/vocab-focus/items/${pos}/attempts`,
          {
            method: 'POST',
            headers: {
              origin: BASE_URL,
              cookie: studentCookie,
              'if-match': etag,
              'idempotency-key': `voc-w-p${pos}-${crypto.randomUUID()}`,
            },
            body: form,
          },
        ),
        {
          params: Promise.resolve({ sessionSlug: slug, position: String(pos) }),
        },
      );
      expect(res.status).toBe(201);
      etag = res.headers.get('etag')!;
    }

    const dbClient = createDatabaseClient(testUrl);
    const boss = createQueueBoss(sql);
    await boss.start();
    const worker = createConversationWorker({
      db: dbClient.db,
      boss,
      evidenceStore: new LocalFileEvidenceStore(tempEvidenceDir),
      speechAdapter,
      evaluatorAdapter: new MockGeminiEvaluatorAdapter(),
      pollingIntervalSeconds: 0.5,
    });
    await worker.start();

    try {
      const finishRes = await finishRoute.POST(
        new Request(`${BASE_URL}/api/v1/sessions/${slug}/finish`, {
          method: 'POST',
          headers: {
            origin: BASE_URL,
            cookie: studentCookie,
            'if-match': etag,
            'content-type': 'application/json',
          },
          body: '{}',
        }),
        { params: Promise.resolve({ sessionSlug: slug }) },
      );
      expect(finishRes.status).toBe(202);

      let resultData: ReturnType<typeof resultDetailSchema.parse> | null = null;
      const deadline = Date.now() + 15000;
      while (Date.now() < deadline) {
        const res = await resultRoute.GET(
          new Request(`${BASE_URL}/api/v1/sessions/${slug}/result`, {
            headers: { cookie: studentCookie },
          }),
          { params: Promise.resolve({ sessionSlug: slug }) },
        );
        expect(res.status).toBe(200);
        const parsed = resultDetailSchema.parse(await res.json());
        if (parsed.assessment?.status === 'completed') {
          resultData = parsed;
          break;
        }
        await Bun.sleep(150);
      }

      expect(resultData).not.toBeNull();
      expect(resultData!.assessment?.status).toBe('completed');
      expect(resultData!.assessment?.finalScore).toBe('90');
      expect(resultData!.assessment?.weightedMean).toBeNull();
      expect(resultData!.assessment?.cefrLevel).toBeNull();
      expect(resultData!.vocabItems).toHaveLength(3);
      expect(resultData!.vocabItems[0].selectedSubmissionNo).toBe(1);
      expect(resultData!.speechMetrics).toHaveLength(3);
      expect(resultData!.speechMetrics[0].source.kind).toBe('vocab_attempt');
      expect(resultData!.provenance).toMatchObject({
        rubricVersion: expect.any(Number),
        aiConfigurationVersion: expect.any(Number),
      });
      expect('capabilities' in (resultData!.provenance ?? {})).toBe(false);
    } finally {
      await worker.stop();
      await boss.stop({ graceful: true, close: false });
      await dbClient.close();
    }
  });

  test('withholds final aggregation for non-synthetic sessions even when mock attempts exist', async () => {
    const speechAdapter = new MockAzureSpeechAdapter();
    speechAdapter.enqueueScores(90, 90, 90);
    setSharedSpeechAssessmentAdapterForTest(speechAdapter);
    const direct = await createNonSyntheticVocabSession(sql, fixture, {
      studentId: studentProfileId,
      itemCount: 3,
    });
    const slug = direct.slug;
    await seedLegacyAssessedAttempts(sql, direct.sessionId);
    const finishRes = await finishRoute.POST(
      new Request(`${BASE_URL}/api/v1/sessions/${slug}/finish`, {
        method: 'POST',
        headers: {
          origin: BASE_URL,
          cookie: studentCookie,
          'if-match': direct.etag,
          'content-type': 'application/json',
        },
        body: '{}',
      }),
      { params: Promise.resolve({ sessionSlug: slug }) },
    );
    expect(finishRes.status, await finishRes.clone().text()).toBe(202);
    const dbClient = createDatabaseClient(testUrl);
    try {
      const outcome = await processAssessVocabJob(
        { db: dbClient.db },
        { sessionId: direct.sessionId },
      );
      expect(outcome.outcome).toBe('withheld');
      const resultRes = await resultRoute.GET(
        new Request(`${BASE_URL}/api/v1/sessions/${slug}/result`, {
          headers: { cookie: studentCookie },
        }),
        { params: Promise.resolve({ sessionSlug: slug }) },
      );
      expect(resultRes.status).toBe(200);
      const parsed = resultDetailSchema.parse(await resultRes.json());
      expect(parsed.assessment?.status).toBe('withheld');
      expect(parsed.assessment?.finalScore).toBeNull();
      const [resultRow] = (await sql`
        SELECT feedback_status, feedback
          FROM app.assessment_results
         WHERE session_id = ${direct.sessionId}
      `) as Array<{ feedback_status: string; feedback: string | null }>;
      expect(resultRow?.feedback_status).toBe('not_applicable');
      expect(resultRow?.feedback).toBeNull();
      const [usageRow] = (await sql`
        SELECT count(*)::int AS count
          FROM app.ai_usage_records
         WHERE session_id = ${direct.sessionId}
      `) as Array<{ count: number }>;
      expect(usageRow?.count).toBe(0);
    } finally {
      await dbClient.close();
      await closeDispatchBoss();
    }
  });
});
