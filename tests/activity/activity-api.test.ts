import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { SQL } from 'bun';
import {
  activitySessionSchema,
  answerSubmissionSchema,
  audioAccessSchema,
  problemSchema,
  resultDetailSchema,
  sessionStatusSchema,
} from '../../src/contracts/dto';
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
const originalTempEvidenceDir = process.env.TEMPORARY_EVIDENCE_DIR;
const testUrl = process.env.TEST_DATABASE_URL;
let tempEvidenceDir: string | null = null;

if (!testUrl) throw new Error('TEST_DATABASE_URL is required');
if (!originalDevUrl) throw new Error('DATABASE_URL is required');
assertIsolatedTestDatabase(testUrl, originalDevUrl);

let sql: SQL;
let auth: typeof import('../../src/infrastructure/auth');
let authRoute: typeof import('../../src/app/api/auth/[...all]/route');
let sessionsRoute: typeof import('../../src/app/api/v1/sessions/route');
let sessionDetailRoute: typeof import('../../src/app/api/v1/sessions/[sessionSlug]/route');
let finishRoute: typeof import('../../src/app/api/v1/sessions/[sessionSlug]/finish/route');
let resultRoute: typeof import('../../src/app/api/v1/sessions/[sessionSlug]/result/route');
let audioRoute: typeof import('../../src/app/api/v1/sessions/[sessionSlug]/activity/questions/[position]/audio/route');
let answersRoute: typeof import('../../src/app/api/v1/sessions/[sessionSlug]/activity/questions/[position]/answers/route');
let answerDetailRoute: typeof import('../../src/app/api/v1/sessions/[sessionSlug]/activity/questions/[position]/answers/[submissionNo]/route');
let answerLookupRoute: typeof import('../../src/app/api/v1/sessions/[sessionSlug]/activity/questions/[position]/answers/lookup/route');
let mockContentRoute: typeof import('../../src/app/api/v1/assets/[assetId]/mock-content/route');

let student1Cookie = '';
let student2Cookie = '';
let fixture: SealedActivityFixture;
let limitedFixture: SealedActivityFixture;
let insufficientFixture: SealedActivityFixture;

const password = 'Correct-Horse-Battery-9';

function cookieHeader(response: Response): string {
  return response.headers
    .getSetCookie()
    .map((value) => value.split(';', 1)[0])
    .filter(Boolean)
    .join('; ');
}

async function signUpStudent(email: string, name: string) {
  const response = await authRoute.POST(
    new Request(`${BASE_URL}/api/auth/sign-up/email`, {
      method: 'POST',
      headers: { origin: BASE_URL, 'content-type': 'application/json' },
      body: JSON.stringify({ email, password, name }),
    }),
  );
  expect(response.status).toBe(200);
  expect(cookieHeader(response)).toBe('');
  await markFixtureAccountVerified(auth.getAuthDb(), email);
  // Registration issues no session until the address is verified.
  const signInResponse = await authRoute.POST(
    new Request(`${BASE_URL}/api/auth/sign-in/email`, {
      method: 'POST',
      headers: { origin: BASE_URL, 'content-type': 'application/json' },
      body: JSON.stringify({ email, password }),
    }),
  );
  expect(signInResponse.status).toBe(200);
  return cookieHeader(signInResponse);
}

function makeAudioFile(size = 640, type = 'audio/wav') {
  const sampleRate = 16_000;
  const frames = Math.max(1, Math.floor((Math.max(size, 46) - 44) / 2));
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
  bytes.fill(42, 44);
  return new File([bytes.buffer as ArrayBuffer], 'answer.wav', { type });
}

beforeAll(async () => {
  // Mutate only at run time: sibling test files share module evaluation and
  // compare DATABASE_URL against TEST_DATABASE_URL for isolation.
  process.env.DATABASE_URL = testUrl;
  tempEvidenceDir = mkdtempSync(join(tmpdir(), 'iserve-m04-api-'));
  process.env.TEMPORARY_EVIDENCE_DIR = tempEvidenceDir;
  sql = new SQL(testUrl, { max: 2 });
  await sql`DROP SCHEMA IF EXISTS app CASCADE`;
  await sql`DROP SCHEMA IF EXISTS drizzle CASCADE`;
  await sql`DROP SCHEMA IF EXISTS pgboss CASCADE`;
  await runMigrations(testUrl);

  auth = await import('../../src/infrastructure/auth');
  authRoute = await import('../../src/app/api/auth/[...all]/route');
  sessionsRoute = await import('../../src/app/api/v1/sessions/route');
  sessionDetailRoute =
    await import('../../src/app/api/v1/sessions/[sessionSlug]/route');
  finishRoute =
    await import('../../src/app/api/v1/sessions/[sessionSlug]/finish/route');
  resultRoute =
    await import('../../src/app/api/v1/sessions/[sessionSlug]/result/route');
  audioRoute =
    await import('../../src/app/api/v1/sessions/[sessionSlug]/activity/questions/[position]/audio/route');
  answersRoute =
    await import('../../src/app/api/v1/sessions/[sessionSlug]/activity/questions/[position]/answers/route');
  answerDetailRoute =
    await import('../../src/app/api/v1/sessions/[sessionSlug]/activity/questions/[position]/answers/[submissionNo]/route');
  answerLookupRoute =
    await import('../../src/app/api/v1/sessions/[sessionSlug]/activity/questions/[position]/answers/lookup/route');
  mockContentRoute =
    await import('../../src/app/api/v1/assets/[assetId]/mock-content/route');

  const suffix = Date.now().toString(36);
  student1Cookie = await signUpStudent(
    `act1.${suffix}@example.test`,
    'Act One',
  );
  student2Cookie = await signUpStudent(
    `act2.${suffix}@example.test`,
    'Act Two',
  );

  const lecturer = await createProfile(sql, 'lecturer');
  fixture = await createPublishedActivityFixture(sql, {
    questionCount: 7,
    showQuestionText: true,
    lecturerProfileId: lecturer.profileId,
  });
  limitedFixture = await createPublishedActivityFixture(sql, {
    questionCount: 5,
    replayLimit: 0,
    maxAnswerSubmissions: 2,
    showQuestionText: false,
    lecturerProfileId: lecturer.profileId,
  });
  insufficientFixture = await createPublishedActivityFixture(sql, {
    questionCount: 4,
    lecturerProfileId: lecturer.profileId,
  });
}, 30_000);

afterAll(async () => {
  await auth.closeAuth();
  await sql.close();
  process.env.DATABASE_URL = originalDevUrl;
  if (originalTempEvidenceDir === undefined) {
    delete process.env.TEMPORARY_EVIDENCE_DIR;
  } else {
    process.env.TEMPORARY_EVIDENCE_DIR = originalTempEvidenceDir;
  }
  if (tempEvidenceDir) {
    rmSync(tempEvidenceDir, { recursive: true, force: true });
    tempEvidenceDir = null;
  }
});

describe('M04 AI Activity REST lifecycle', () => {
  test('selects 5 unique eligible questions, replays idempotently, and rejects <5 bank', async () => {
    const idemKey = `act-create-${crypto.randomUUID()}`;
    const createRes = await sessionsRoute.POST(
      new Request(`${BASE_URL}/api/v1/sessions`, {
        method: 'POST',
        headers: {
          origin: BASE_URL,
          cookie: student1Cookie,
          'content-type': 'application/json',
          'idempotency-key': idemKey,
        },
        body: JSON.stringify({
          unitSlug: fixture.unitSlug,
          scenarioSlug: fixture.scenarioSlug,
          activityType: 'activity',
        }),
      }),
    );
    expect(createRes.status).toBe(201);
    const created = activitySessionSchema.parse(await createRes.json());
    expect(created.progress.questions).toHaveLength(5);
    expect(created.progress.acceptedCount).toBe(0);
    expect(created.progress.currentPosition).toBe(1);
    expect(created.progress.questions[0].questionText).toContain('[SYNTHETIC]');

    // Idempotent replay returns identical session
    const replayRes = await sessionsRoute.POST(
      new Request(`${BASE_URL}/api/v1/sessions`, {
        method: 'POST',
        headers: {
          origin: BASE_URL,
          cookie: student1Cookie,
          'content-type': 'application/json',
          'idempotency-key': idemKey,
        },
        body: JSON.stringify({
          unitSlug: fixture.unitSlug,
          scenarioSlug: fixture.scenarioSlug,
          activityType: 'activity',
        }),
      }),
    );
    expect(replayRes.status).toBe(201);
    const replayed = activitySessionSchema.parse(await replayRes.json());
    expect(replayed.summary.status.sessionSlug).toBe(
      created.summary.status.sessionSlug,
    );

    // IDOR check for another student
    const idorRes = await sessionDetailRoute.GET(
      new Request(
        `${BASE_URL}/api/v1/sessions/${created.summary.status.sessionSlug}`,
        { headers: { cookie: student2Cookie } },
      ),
      {
        params: Promise.resolve({
          sessionSlug: created.summary.status.sessionSlug,
        }),
      },
    );
    expect(idorRes.status).toBe(404);

    // <5 questions fails closed with CONTENT_NOT_AVAILABLE / READINESS_FAILED
    const badRes = await sessionsRoute.POST(
      new Request(`${BASE_URL}/api/v1/sessions`, {
        method: 'POST',
        headers: {
          origin: BASE_URL,
          cookie: student1Cookie,
          'content-type': 'application/json',
          'idempotency-key': `act-bad-${crypto.randomUUID()}`,
        },
        body: JSON.stringify({
          unitSlug: insufficientFixture.unitSlug,
          scenarioSlug: insufficientFixture.scenarioSlug,
          activityType: 'activity',
        }),
      }),
    );
    expect(badRes.status).toBe(409);
  });

  test('enforces audio replay limits, scoped playback access, answer supersede, lookup, and 5-answer finish', async () => {
    const createRes = await sessionsRoute.POST(
      new Request(`${BASE_URL}/api/v1/sessions`, {
        method: 'POST',
        headers: {
          origin: BASE_URL,
          cookie: student1Cookie,
          'content-type': 'application/json',
          'idempotency-key': `act-lim-${crypto.randomUUID()}`,
        },
        body: JSON.stringify({
          unitSlug: limitedFixture.unitSlug,
          scenarioSlug: limitedFixture.scenarioSlug,
          activityType: 'activity',
        }),
      }),
    );
    expect(createRes.status).toBe(201);
    let etag = createRes.headers.get('etag')!;
    const created = activitySessionSchema.parse(await createRes.json());
    const slug = created.summary.status.sessionSlug;
    // showQuestionText=false hides prompt text
    expect(created.progress.questions[0].questionText).toBeNull();

    // Authorize playback on slot 1
    const audioRes = await audioRoute.POST(
      new Request(
        `${BASE_URL}/api/v1/sessions/${slug}/activity/questions/1/audio`,
        {
          method: 'POST',
          headers: {
            origin: BASE_URL,
            cookie: student1Cookie,
            'if-match': etag,
          },
        },
      ),
      { params: Promise.resolve({ sessionSlug: slug, position: '1' }) },
    );
    expect(audioRes.status).toBe(200);
    etag = audioRes.headers.get('etag')!;
    const access = audioAccessSchema.parse(await audioRes.json());

    // Fetch the pinned slot asset through the returned authorized URL. The
    // local mock driver streams through `/mock-content`; a configured object
    // store returns a presigned URL that is fetched directly. Both must serve
    // the same ready asset without exposing an unrestricted storage URL.
    const [slotAsset] = (await sql`
      SELECT a.audio_asset_id
        FROM app.activity_session_questions q
        JOIN app.activity_questions a ON a.id = q.question_id
        JOIN app.practice_sessions p ON p.id = q.session_id
       WHERE p.slug = ${slug} AND q.position = 1
    `) as Array<{ audio_asset_id: string }>;
    const assetId = slotAsset.audio_asset_id;
    if (access.url.includes('/mock-content')) {
      const streamOk = await mockContentRoute.GET(
        new Request(access.url, { headers: { cookie: student1Cookie } }),
        { params: Promise.resolve({ assetId }) },
      );
      expect(streamOk.status).toBe(200);
    } else {
      const streamOk = await fetch(access.url);
      expect(streamOk.status).toBe(200);
      expect((await streamOk.arrayBuffer()).byteLength).toBeGreaterThan(0);
    }

    // Unscoped direct access by student must still be 403
    const streamForbidden = await mockContentRoute.GET(
      new Request(`${BASE_URL}/api/v1/assets/${assetId}/mock-content`, {
        headers: { cookie: student1Cookie },
      }),
      { params: Promise.resolve({ assetId }) },
    );
    expect(streamForbidden.status).toBe(403);

    // replayLimit=0 blocks second play
    const replayBlocked = await audioRoute.POST(
      new Request(
        `${BASE_URL}/api/v1/sessions/${slug}/activity/questions/1/audio`,
        {
          method: 'POST',
          headers: {
            origin: BASE_URL,
            cookie: student1Cookie,
            'if-match': etag,
          },
        },
      ),
      { params: Promise.resolve({ sessionSlug: slug, position: '1' }) },
    );
    expect(replayBlocked.status).toBe(409);
    expect(problemSchema.parse(await replayBlocked.json()).code).toBe(
      'RETRY_NOT_ALLOWED',
    );

    // Submit answer #1 for slot 1
    const subKey1 = `sub-1-${crypto.randomUUID()}`;
    const form1 = new FormData();
    form1.append('audio', makeAudioFile());
    const ans1Res = await answersRoute.POST(
      new Request(
        `${BASE_URL}/api/v1/sessions/${slug}/activity/questions/1/answers`,
        {
          method: 'POST',
          headers: {
            origin: BASE_URL,
            cookie: student1Cookie,
            'if-match': etag,
            'idempotency-key': subKey1,
          },
          body: form1,
        },
      ),
      { params: Promise.resolve({ sessionSlug: slug, position: '1' }) },
    );
    expect(ans1Res.status).toBe(201);
    etag = ans1Res.headers.get('etag')!;
    const ans1 = answerSubmissionSchema.parse(await ans1Res.json());
    expect(ans1.submissionNo).toBe(1);
    expect(ans1.status).toBe('accepted');

    // Re-record slot 1 -> submissionNo 2 accepted, submissionNo 1 superseded
    const subKey2 = `sub-2-${crypto.randomUUID()}`;
    const form2 = new FormData();
    form2.append('audio', makeAudioFile());
    const ans2Res = await answersRoute.POST(
      new Request(
        `${BASE_URL}/api/v1/sessions/${slug}/activity/questions/1/answers`,
        {
          method: 'POST',
          headers: {
            origin: BASE_URL,
            cookie: student1Cookie,
            'if-match': etag,
            'idempotency-key': subKey2,
          },
          body: form2,
        },
      ),
      { params: Promise.resolve({ sessionSlug: slug, position: '1' }) },
    );
    expect(ans2Res.status).toBe(201);
    etag = ans2Res.headers.get('etag')!;
    expect(
      answerSubmissionSchema.parse(await ans2Res.json()).submissionNo,
    ).toBe(2);

    // GET submission #1 shows superseded
    const getSub1 = await answerDetailRoute.GET(
      new Request(
        `${BASE_URL}/api/v1/sessions/${slug}/activity/questions/1/answers/1`,
        { headers: { cookie: student1Cookie } },
      ),
      {
        params: Promise.resolve({
          sessionSlug: slug,
          position: '1',
          submissionNo: '1',
        }),
      },
    );
    expect(getSub1.status).toBe(200);
    expect(answerSubmissionSchema.parse(await getSub1.json()).status).toBe(
      'superseded',
    );

    // Lookup by Idempotency-Key recovers submission #2
    const lookupRes = await answerLookupRoute.GET(
      new Request(
        `${BASE_URL}/api/v1/sessions/${slug}/activity/questions/1/answers/lookup`,
        {
          headers: { cookie: student1Cookie, 'idempotency-key': subKey2 },
        },
      ),
      { params: Promise.resolve({ sessionSlug: slug, position: '1' }) },
    );
    expect(lookupRes.status).toBe(200);
    expect(
      answerSubmissionSchema.parse(await lookupRes.json()).submissionNo,
    ).toBe(2);

    // Premature finish with <5 answers -> 409 INVALID_TRANSITION
    const earlyFinish = await finishRoute.POST(
      new Request(`${BASE_URL}/api/v1/sessions/${slug}/finish`, {
        method: 'POST',
        headers: {
          origin: BASE_URL,
          cookie: student1Cookie,
          'if-match': etag,
          'content-type': 'application/json',
        },
        body: '{}',
      }),
      { params: Promise.resolve({ sessionSlug: slug }) },
    );
    expect(earlyFinish.status).toBe(409);

    // Submit slots 2..5
    for (let pos = 2; pos <= 5; pos += 1) {
      const form = new FormData();
      form.append('audio', makeAudioFile());
      const res = await answersRoute.POST(
        new Request(
          `${BASE_URL}/api/v1/sessions/${slug}/activity/questions/${pos}/answers`,
          {
            method: 'POST',
            headers: {
              origin: BASE_URL,
              cookie: student1Cookie,
              'if-match': etag,
              'idempotency-key': `sub-${pos}-${crypto.randomUUID()}`,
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

    // Finish now succeeds with 202 all_answers
    const finishRes = await finishRoute.POST(
      new Request(`${BASE_URL}/api/v1/sessions/${slug}/finish`, {
        method: 'POST',
        headers: {
          origin: BASE_URL,
          cookie: student1Cookie,
          'if-match': etag,
          'content-type': 'application/json',
        },
        body: '{}',
      }),
      { params: Promise.resolve({ sessionSlug: slug }) },
    );
    expect(finishRes.status).toBe(202);
    const finishedStatus = sessionStatusSchema.parse(await finishRes.json());
    expect(finishedStatus.endReason).toBe('all_answers');
    expect(finishedStatus.assessmentStatus).toBe('pending');

    // Result projection renders 5 slots with questionText hidden
    const resultRes = await resultRoute.GET(
      new Request(`${BASE_URL}/api/v1/sessions/${slug}/result`, {
        headers: { cookie: student1Cookie },
      }),
      { params: Promise.resolve({ sessionSlug: slug }) },
    );
    expect(resultRes.status).toBe(200);
    const result = resultDetailSchema.parse(await resultRes.json());
    expect(result.activityQuestions).toHaveLength(5);
    expect(result.activityQuestions[0].questionText).toBeNull();
    expect(result.activityQuestions[0].acceptedSubmissionNo).toBe(2);
  });
});
