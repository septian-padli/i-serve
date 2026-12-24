import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { SQL } from 'bun';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { resultDetailSchema } from '../../src/contracts/dto';
import { MockGeminiEvaluatorAdapter } from '../../src/infrastructure/ai/evaluator/mock-gemini-evaluator-adapter';
import { MockAzureSpeechAdapter } from '../../src/infrastructure/ai/speech/mock-azure-speech-adapter';
import { createDatabaseClient } from '../../src/infrastructure/database/client';
import { LocalFileEvidenceStore } from '../../src/infrastructure/evidence/local-file-evidence-store';
import { createQueueBoss } from '../../src/infrastructure/queue/boss';
import { createConversationWorker } from '../../src/worker';
import { assertIsolatedTestDatabase } from '../../scripts/database/guard';
import { runMigrations } from '../../scripts/database/migrate';
import { createProfile } from '../database/helpers';
import {
  createPublishedActivityFixture,
  type SealedActivityFixture,
} from './helpers/sealed-activity-fixture';
import { markFixtureAccountVerified } from '../auth/support/verified-accounts';

const BASE_URL = 'http://localhost:3000';
const originalDevUrl = process.env.DATABASE_URL;
const testUrl = process.env.TEST_DATABASE_URL;

if (!testUrl) throw new Error('TEST_DATABASE_URL is required');
if (!originalDevUrl) throw new Error('DATABASE_URL is required');
assertIsolatedTestDatabase(testUrl, originalDevUrl);

let sql: SQL;
let tempEvidenceDir: string;
let fixture: SealedActivityFixture;
let studentCookie = '';
let auth: typeof import('../../src/infrastructure/auth');
let authRoute: typeof import('../../src/app/api/auth/[...all]/route');
let sessionsRoute: typeof import('../../src/app/api/v1/sessions/route');
let answersRoute: typeof import('../../src/app/api/v1/sessions/[sessionSlug]/activity/questions/[position]/answers/route');
let finishRoute: typeof import('../../src/app/api/v1/sessions/[sessionSlug]/finish/route');
let resultRoute: typeof import('../../src/app/api/v1/sessions/[sessionSlug]/result/route');

const password = 'Correct-Horse-Battery-9';

function cookieHeader(response: Response): string {
  return response.headers
    .getSetCookie()
    .map((value) => value.split(';', 1)[0])
    .filter(Boolean)
    .join('; ');
}

beforeAll(async () => {
  // Mutate only at run time: sibling test files share module evaluation and
  // compare DATABASE_URL against TEST_DATABASE_URL for isolation.
  process.env.DATABASE_URL = testUrl;
  sql = new SQL(testUrl, { max: 2 });
  await sql`DROP SCHEMA IF EXISTS app CASCADE`;
  await sql`DROP SCHEMA IF EXISTS drizzle CASCADE`;
  await sql`DROP SCHEMA IF EXISTS pgboss CASCADE`;
  await runMigrations(testUrl);

  tempEvidenceDir = await mkdtemp(join(tmpdir(), 'iserve-act-worker-'));
  process.env.TEMPORARY_EVIDENCE_DIR = tempEvidenceDir;
  process.env.ENABLE_QUEUE_DISPATCH = 'true';

  auth = await import('../../src/infrastructure/auth');
  authRoute = await import('../../src/app/api/auth/[...all]/route');
  sessionsRoute = await import('../../src/app/api/v1/sessions/route');
  answersRoute =
    await import('../../src/app/api/v1/sessions/[sessionSlug]/activity/questions/[position]/answers/route');
  finishRoute =
    await import('../../src/app/api/v1/sessions/[sessionSlug]/finish/route');
  resultRoute =
    await import('../../src/app/api/v1/sessions/[sessionSlug]/result/route');

  const suffix = Date.now().toString(36);
  const email = `actworker.${suffix}@example.test`;
  const signUpRes = await authRoute.POST(
    new Request(`${BASE_URL}/api/auth/sign-up/email`, {
      method: 'POST',
      headers: { origin: BASE_URL, 'content-type': 'application/json' },
      body: JSON.stringify({
        email,
        password,
        name: 'Activity Worker Student',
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

  const lecturer = await createProfile(sql, 'lecturer');
  fixture = await createPublishedActivityFixture(sql, {
    questionCount: 5,
    showQuestionText: true,
    lecturerProfileId: lecturer.profileId,
  });
}, 30_000);

afterAll(async () => {
  const bossModule = await import('../../src/infrastructure/queue/boss');
  await bossModule.closeDispatchBoss();
  await auth.closeAuth();
  await sql.close();
  await rm(tempEvidenceDir, { recursive: true, force: true });
  delete process.env.TEMPORARY_EVIDENCE_DIR;
  delete process.env.ENABLE_QUEUE_DISPATCH;
  process.env.DATABASE_URL = originalDevUrl;
});

function makePcmWav(fillByte: number): Uint8Array {
  const sampleRate = 16_000;
  const frames = 320;
  const dataSize = frames * 2;
  const bytes = new Uint8Array(44 + dataSize);
  const view = new DataView(bytes.buffer);
  const write = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i += 1) {
      view.setUint8(offset + i, text.charCodeAt(i));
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
  bytes.fill(fillByte, 44);
  return bytes;
}
describe('M04 pg-boss assess-activity worker E2E', () => {
  test('processes 5 submitted answers, persists CEFR score + speech evidence, and purges temp files', async () => {
    const dbClient = createDatabaseClient(testUrl!);
    const boss = createQueueBoss(dbClient.sql);
    await boss.start();

    const evidenceStore = new LocalFileEvidenceStore(tempEvidenceDir);
    const speechAdapter = new MockAzureSpeechAdapter();
    const evaluatorAdapter = new MockGeminiEvaluatorAdapter();
    const worker = createConversationWorker({
      db: dbClient.db,
      boss,
      evidenceStore,
      speechAdapter,
      evaluatorAdapter,
      pollingIntervalSeconds: 0.5,
    });
    await worker.start();

    try {
      const createRes = await sessionsRoute.POST(
        new Request(`${BASE_URL}/api/v1/sessions`, {
          method: 'POST',
          headers: {
            origin: BASE_URL,
            cookie: studentCookie,
            'content-type': 'application/json',
            'idempotency-key': `act-e2e-${crypto.randomUUID()}`,
          },
          body: JSON.stringify({
            unitSlug: fixture.unitSlug,
            scenarioSlug: fixture.scenarioSlug,
            activityType: 'activity',
          }),
        }),
      );
      expect(createRes.status).toBe(201);
      let etag = createRes.headers.get('etag')!;
      const sessionJson = (await createRes.json()) as {
        summary: { status: { sessionSlug: string } };
      };
      const slug = sessionJson.summary.status.sessionSlug;

      for (let pos = 1; pos <= 5; pos += 1) {
        const form = new FormData();
        form.append(
          'audio',
          new File([makePcmWav(pos).buffer as ArrayBuffer], `ans-${pos}.wav`, {
            type: 'audio/wav',
          }),
        );
        const res = await answersRoute.POST(
          new Request(
            `${BASE_URL}/api/v1/sessions/${slug}/activity/questions/${pos}/answers`,
            {
              method: 'POST',
              headers: {
                origin: BASE_URL,
                cookie: studentCookie,
                'if-match': etag,
                'idempotency-key': `e2e-ans-${pos}-${crypto.randomUUID()}`,
              },
              body: form,
            },
          ),
          {
            params: Promise.resolve({
              sessionSlug: slug,
              position: String(pos),
            }),
          },
        );
        expect(res.status).toBe(201);
        etag = res.headers.get('etag')!;
      }

      const [sessionRow] = await sql`
        SELECT id FROM app.practice_sessions WHERE slug = ${slug} LIMIT 1
      `;
      const sessionId = sessionRow.id as string;
      expect(evidenceStore.hasSession(sessionId)).toBe(true);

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

      // Poll until worker commits completed assessment
      let result: ReturnType<typeof resultDetailSchema.parse> | null = null;
      for (let i = 0; i < 40; i += 1) {
        const res = await resultRoute.GET(
          new Request(`${BASE_URL}/api/v1/sessions/${slug}/result`, {
            headers: { cookie: studentCookie },
          }),
          { params: Promise.resolve({ sessionSlug: slug }) },
        );
        expect(res.status).toBe(200);
        const parsed = resultDetailSchema.parse(await res.json());
        if (parsed.assessment?.status === 'completed') {
          result = parsed;
          break;
        }
        await Bun.sleep(250);
      }

      expect(result).not.toBeNull();
      expect(result!.assessment?.cefrLevel).toBe('B2');
      expect(result!.speechMetrics).toHaveLength(5);
      expect(result!.speechMetrics[0].source.kind).toBe('activity_answer');
      expect(evidenceStore.hasSession(sessionId)).toBe(false);
    } finally {
      await worker.stop();
      await boss.stop({ graceful: true, close: false });
      await dbClient.close();
    }
  });
});
