import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { SQL } from 'bun';
import {
  audioAccessSchema,
  problemSchema,
  resultDetailSchema,
  sessionStatusSchema,
  vocabAttemptSchema,
  vocabSessionSchema,
} from '../../src/contracts/dto';
import { setSharedSpeechAssessmentAdapterForTest } from '../../src/infrastructure/ai/runtime';
import { MockAzureSpeechAdapter } from '../../src/infrastructure/ai/speech/mock-azure-speech-adapter';
import { assertIsolatedTestDatabase } from '../../scripts/database/guard';
import { runMigrations } from '../../scripts/database/migrate';
import { resetAssetStorageForTests } from '../../src/infrastructure/storage';
import { createProfile } from '../database/helpers';
import {
  createPublishedVocabFixture,
  type SealedVocabFixture,
} from './helpers/sealed-vocab-fixture';
import { createNonSyntheticVocabSession } from './helpers/real-vocab-session';
import { markFixtureAccountVerified } from '../auth/support/verified-accounts';

const BASE_URL = 'http://localhost:3000';
const originalDevUrl = process.env.DATABASE_URL;
const testUrl = process.env.TEST_DATABASE_URL;

if (!testUrl) throw new Error('TEST_DATABASE_URL is required');
if (!originalDevUrl) throw new Error('DATABASE_URL is required');
assertIsolatedTestDatabase(testUrl, originalDevUrl);
process.env.DATABASE_URL = testUrl;
const originalStorageDriver = process.env.ASSET_STORAGE_DRIVER;
process.env.ASSET_STORAGE_DRIVER = 'mock';

let sql: SQL;
let auth: typeof import('../../src/infrastructure/auth');
let authRoute: typeof import('../../src/app/api/auth/[...all]/route');
let sessionsRoute: typeof import('../../src/app/api/v1/sessions/route');
let sessionDetailRoute: typeof import('../../src/app/api/v1/sessions/[sessionSlug]/route');
let finishRoute: typeof import('../../src/app/api/v1/sessions/[sessionSlug]/finish/route');
let resultRoute: typeof import('../../src/app/api/v1/sessions/[sessionSlug]/result/route');
let audioRoute: typeof import('../../src/app/api/v1/sessions/[sessionSlug]/vocab-focus/items/[position]/audio/route');
let attemptsRoute: typeof import('../../src/app/api/v1/sessions/[sessionSlug]/vocab-focus/items/[position]/attempts/route');
let attemptDetailRoute: typeof import('../../src/app/api/v1/sessions/[sessionSlug]/vocab-focus/items/[position]/attempts/[submissionNo]/route');
let attemptLookupRoute: typeof import('../../src/app/api/v1/sessions/[sessionSlug]/vocab-focus/items/[position]/attempts/lookup/route');
let mockContentRoute: typeof import('../../src/app/api/v1/assets/[assetId]/mock-content/route');

let student1Cookie = '';
let student2Cookie = '';
let fixture: SealedVocabFixture;
let unresolvedPolicyFixture: SealedVocabFixture;
let insufficientAudioFixture: SealedVocabFixture;
let realParticipantFixture: SealedVocabFixture;
let student1ProfileId = '';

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

function makeAudioFile(durationMs = 400, type = 'audio/wav') {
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
  return new File([buffer], 'reading.wav', { type });
}

beforeAll(async () => {
  resetAssetStorageForTests();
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
    await import('../../src/app/api/v1/sessions/[sessionSlug]/vocab-focus/items/[position]/audio/route');
  attemptsRoute =
    await import('../../src/app/api/v1/sessions/[sessionSlug]/vocab-focus/items/[position]/attempts/route');
  attemptDetailRoute =
    await import('../../src/app/api/v1/sessions/[sessionSlug]/vocab-focus/items/[position]/attempts/[submissionNo]/route');
  attemptLookupRoute =
    await import('../../src/app/api/v1/sessions/[sessionSlug]/vocab-focus/items/[position]/attempts/lookup/route');
  mockContentRoute =
    await import('../../src/app/api/v1/assets/[assetId]/mock-content/route');

  const suffix = Date.now().toString(36);
  const student1Email = `voc1.${suffix}@example.test`;
  student1Cookie = await signUpStudent(student1Email, 'Vocab One');
  student2Cookie = await signUpStudent(
    `voc2.${suffix}@example.test`,
    'Vocab Two',
  );

  const [student1Profile] = (await sql`
    SELECT up.id
      FROM app.user_profiles up
      JOIN app.users u ON u.id = up.auth_user_id
     WHERE u.email = ${student1Email}
  `) as Array<{ id: string }>;
  student1ProfileId = student1Profile.id;
  const lecturer = await createProfile(sql, 'lecturer');
  fixture = await createPublishedVocabFixture(sql, {
    referenceCount: 5,
    itemCount: 3,
    minimumScore: '80',
    maxAcademicAttempts: 2,
    referenceAudioEnabled: true,
    withAudioAssets: true,
    lecturerProfileId: lecturer.profileId,
  });

  insufficientAudioFixture = await createPublishedVocabFixture(sql, {
    referenceCount: 2,
    itemCount: 2,
    minimumScore: '80',
    maxAcademicAttempts: 2,
    referenceAudioEnabled: true,
    withAudioAssets: false,
    lecturerProfileId: lecturer.profileId,
  });
  unresolvedPolicyFixture = await createPublishedVocabFixture(sql, {
    referenceCount: 2,
    itemCount: 2,
    minimumScore: null,
    maxAcademicAttempts: null,
    referenceAudioEnabled: true,
    withAudioAssets: true,
    lecturerProfileId: lecturer.profileId,
  });
  realParticipantFixture = await createPublishedVocabFixture(sql, {
    referenceCount: 3,
    itemCount: 2,
    minimumScore: '80',
    maxAcademicAttempts: 2,
    referenceAudioEnabled: true,
    withAudioAssets: true,
    synthetic: false,
    rubricApproved: true,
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
  await auth.closeAuth();
  await sql.close();
  process.env.DATABASE_URL = originalDevUrl;
});

describe('M05 Vocab Focus REST lifecycle', () => {
  test('creates Vocab Focus session idempotently and enforces policy check on unset thresholds', async () => {
    const idemKey = `voc-create-${crypto.randomUUID()}`;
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
          activityType: 'vocab_focus',
        }),
      }),
    );
    expect(createRes.status, await createRes.clone().text()).toBe(201);
    const created = vocabSessionSchema.parse(await createRes.json());
    expect(created.progress.targetItemCount).toBe(3);
    expect(created.progress.items).toHaveLength(3);
    expect(created.progress.currentPosition).toBe(1);
    expect(created.progress.items[0].audioAvailable).toBe(true);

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
          activityType: 'vocab_focus',
        }),
      }),
    );
    expect(replayRes.status).toBe(201);
    const replayed = vocabSessionSchema.parse(await replayRes.json());
    expect(replayed.summary.status.sessionSlug).toBe(
      created.summary.status.sessionSlug,
    );

    // Null minimum_score / max_academic_attempts fails closed on attempt submit
    const policyRes = await sessionsRoute.POST(
      new Request(`${BASE_URL}/api/v1/sessions`, {
        method: 'POST',
        headers: {
          origin: BASE_URL,
          cookie: student1Cookie,
          'content-type': 'application/json',
          'idempotency-key': `voc-nopolicy-${crypto.randomUUID()}`,
        },
        body: JSON.stringify({
          unitSlug: unresolvedPolicyFixture.unitSlug,
          scenarioSlug: unresolvedPolicyFixture.scenarioSlug,
          activityType: 'vocab_focus',
        }),
      }),
    );
    expect(policyRes.status).toBe(201);
    const policySlug = vocabSessionSchema.parse(await policyRes.json()).summary
      .status.sessionSlug;
    const policyEtag = policyRes.headers.get('etag')!;

    const form = new FormData();
    form.append('audio', makeAudioFile());
    const rejectedSubmit = await attemptsRoute.POST(
      new Request(
        `${BASE_URL}/api/v1/sessions/${policySlug}/vocab-focus/items/1/attempts`,
        {
          method: 'POST',
          headers: {
            origin: BASE_URL,
            cookie: student1Cookie,
            'if-match': policyEtag,
            'idempotency-key': `voc-nopol-sub-${crypto.randomUUID()}`,
          },
          body: form,
        },
      ),
      { params: Promise.resolve({ sessionSlug: policySlug, position: '1' }) },
    );
    expect(rejectedSubmit.status).toBe(409);
    expect(problemSchema.parse(await rejectedSubmit.json()).code).toBe(
      'ACADEMIC_POLICY_REQUIRED',
    );
  });

  test('fails closed for real-participant Vocab sessions even with privacy, rubric approval, and thresholds', async () => {
    const previousPrivacy = process.env.ISERVE_PRIVACY_APPROVED;
    const previousConsentPolicy = process.env.RESEARCH_CONSENT_POLICY_VERSION;
    const previousConsentPolicyEn = process.env.RESEARCH_CONSENT_POLICY_TEXT_EN;
    const previousConsentPolicyId = process.env.RESEARCH_CONSENT_POLICY_TEXT_ID;
    process.env.ISERVE_PRIVACY_APPROVED = 'true';
    process.env.RESEARCH_CONSENT_POLICY_VERSION = 'test-consent-v1';
    process.env.RESEARCH_CONSENT_POLICY_TEXT_EN = 'Approved EN test policy';
    process.env.RESEARCH_CONSENT_POLICY_TEXT_ID = 'Kebijakan ID uji';
    const requestRealSession = () =>
      sessionsRoute.POST(
        new Request(`${BASE_URL}/api/v1/sessions`, {
          method: 'POST',
          headers: {
            origin: BASE_URL,
            cookie: student1Cookie,
            'content-type': 'application/json',
            'idempotency-key': `voc-real-policy-${crypto.randomUUID()}`,
          },
          body: JSON.stringify({
            unitSlug: realParticipantFixture.unitSlug,
            scenarioSlug: realParticipantFixture.scenarioSlug,
            activityType: 'vocab_focus',
          }),
        }),
      );
    try {
      const withoutConsent = await requestRealSession();
      expect(withoutConsent.status).toBe(403);
      expect(problemSchema.parse(await withoutConsent.json()).code).toBe(
        'PRIVACY_APPROVAL_REQUIRED',
      );
      await sql`
        INSERT INTO app.research_consents (
          subject_profile_id, policy_version, scope, decision, recorded_by
        )
        VALUES (
          ${student1ProfileId}, 'test-consent-v1', 'protected_processing',
          'granted', 'test:integration'
        )
      `;
      const response = await requestRealSession();
      expect(response.status, await response.clone().text()).toBe(409);
      expect(problemSchema.parse(await response.json()).code).toBe(
        'ACADEMIC_POLICY_REQUIRED',
      );
      const sessions = (await sql`
        SELECT count(*)::int AS count
          FROM app.practice_sessions
         WHERE scenario_version_id = ${realParticipantFixture.scenarioVersionId}
      `) as Array<{ count: number }>;
      expect(sessions[0].count).toBe(0);
    } finally {
      if (previousPrivacy === undefined) {
        delete process.env.ISERVE_PRIVACY_APPROVED;
      } else {
        process.env.ISERVE_PRIVACY_APPROVED = previousPrivacy;
      }
      if (previousConsentPolicy === undefined) {
        delete process.env.RESEARCH_CONSENT_POLICY_VERSION;
      } else {
        process.env.RESEARCH_CONSENT_POLICY_VERSION = previousConsentPolicy;
      }
      if (previousConsentPolicyEn === undefined) {
        delete process.env.RESEARCH_CONSENT_POLICY_TEXT_EN;
      } else {
        process.env.RESEARCH_CONSENT_POLICY_TEXT_EN = previousConsentPolicyEn;
      }
      if (previousConsentPolicyId === undefined) {
        delete process.env.RESEARCH_CONSENT_POLICY_TEXT_ID;
      } else {
        process.env.RESEARCH_CONSENT_POLICY_TEXT_ID = previousConsentPolicyId;
      }
    }
  });
  test('rechecks the scoring gate on direct submission before invoking a mock provider', async () => {
    const direct = await createNonSyntheticVocabSession(sql, fixture, {
      studentId: student1ProfileId,
      itemCount: 2,
    });
    const adapter = new MockAzureSpeechAdapter();
    setSharedSpeechAssessmentAdapterForTest(adapter);
    const form = new FormData();
    form.append('audio', makeAudioFile());
    const res = await attemptsRoute.POST(
      new Request(
        `${BASE_URL}/api/v1/sessions/${direct.slug}/vocab-focus/items/1/attempts`,
        {
          method: 'POST',
          headers: {
            origin: BASE_URL,
            cookie: student1Cookie,
            'if-match': direct.etag,
            'idempotency-key': `voc-bypass-attempt-${crypto.randomUUID()}`,
          },
          body: form,
        },
      ),
      { params: Promise.resolve({ sessionSlug: direct.slug, position: '1' }) },
    );
    expect(res.status, await res.clone().text()).toBe(409);
    expect(problemSchema.parse(await res.json()).code).toBe(
      'ACADEMIC_POLICY_REQUIRED',
    );
    expect(adapter.recordedCalls).toHaveLength(0);
    const attempts = (await sql`
      SELECT count(*)::int AS count
        FROM app.vocab_item_attempts via
        JOIN app.vocab_session_items vsi ON vsi.id = via.item_id
        JOIN app.practice_sessions ps ON ps.id = vsi.session_id
       WHERE ps.slug = ${direct.slug}
    `) as Array<{ count: number }>;
    expect(attempts[0].count).toBe(0);
  });
  test('enforces scoped audio, retry/pass/exhaustion rules, tech failure preservation, lookup, and finish', async () => {
    const adapter = new MockAzureSpeechAdapter();
    setSharedSpeechAssessmentAdapterForTest(adapter);

    const createRes = await sessionsRoute.POST(
      new Request(`${BASE_URL}/api/v1/sessions`, {
        method: 'POST',
        headers: {
          origin: BASE_URL,
          cookie: student1Cookie,
          'content-type': 'application/json',
          'idempotency-key': `voc-flow-${crypto.randomUUID()}`,
        },
        body: JSON.stringify({
          unitSlug: fixture.unitSlug,
          scenarioSlug: fixture.scenarioSlug,
          activityType: 'vocab_focus',
        }),
      }),
    );
    expect(createRes.status, await createRes.clone().text()).toBe(201);
    let etag = createRes.headers.get('etag')!;
    const created = vocabSessionSchema.parse(await createRes.json());
    const slug = created.summary.status.sessionSlug;

    // Direct mock-content access without scoped signature -> 403
    const directDenied = await mockContentRoute.GET(
      new Request(
        `${BASE_URL}/api/v1/assets/${fixture.audioAssetIds[0]}/mock-content`,
        { headers: { cookie: student1Cookie } },
      ),
      { params: Promise.resolve({ assetId: fixture.audioAssetIds[0] }) },
    );
    expect(directDenied.status).toBe(403);

    // Play reference audio -> scoped URL succeeds for owner, fails for student2
    const audioRes = await audioRoute.POST(
      new Request(
        `${BASE_URL}/api/v1/sessions/${slug}/vocab-focus/items/1/audio`,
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

    const signedUrl = new URL(access.url, BASE_URL);
    const assetMatch = signedUrl.pathname.match(
      /assets\/([^/]+)\/mock-content/,
    );
    expect(assetMatch).not.toBeNull();
    const grantedStream = await mockContentRoute.GET(
      new Request(signedUrl.toString(), {
        headers: { cookie: student1Cookie },
      }),
      { params: Promise.resolve({ assetId: assetMatch![1] }) },
    );
    expect(grantedStream.status).toBe(200);

    const otherStudentStream = await mockContentRoute.GET(
      new Request(signedUrl.toString(), {
        headers: { cookie: student2Cookie },
      }),
      { params: Promise.resolve({ assetId: assetMatch![1] }) },
    );
    expect(otherStudentStream.status).toBe(403);

    // Item 1: (1) technical_failed -> does NOT consume academic retry
    adapter.enqueueModes('technical_failed');
    const techKey = `voc-i1-tech-${crypto.randomUUID()}`;
    const f1 = new FormData();
    f1.append('audio', makeAudioFile());
    const techRes = await attemptsRoute.POST(
      new Request(
        `${BASE_URL}/api/v1/sessions/${slug}/vocab-focus/items/1/attempts`,
        {
          method: 'POST',
          headers: {
            origin: BASE_URL,
            cookie: student1Cookie,
            'if-match': etag,
            'idempotency-key': techKey,
          },
          body: f1,
        },
      ),
      { params: Promise.resolve({ sessionSlug: slug, position: '1' }) },
    );
    expect(techRes.status).toBe(201);
    etag = techRes.headers.get('etag')!;
    const techDto = vocabAttemptSchema.parse(await techRes.json());
    expect(techDto.status).toBe('technical_failed');
    expect(techDto.academicAttemptNo).toBeNull();

    // Item 1: (2) below threshold (65 < 80) -> academicAttemptNo=1, item in_progress
    adapter.enqueueScores(65);
    const belowKey = `voc-i1-low-${crypto.randomUUID()}`;
    const f2 = new FormData();
    f2.append('audio', makeAudioFile());
    const lowRes = await attemptsRoute.POST(
      new Request(
        `${BASE_URL}/api/v1/sessions/${slug}/vocab-focus/items/1/attempts`,
        {
          method: 'POST',
          headers: {
            origin: BASE_URL,
            cookie: student1Cookie,
            'if-match': etag,
            'idempotency-key': belowKey,
          },
          body: f2,
        },
      ),
      { params: Promise.resolve({ sessionSlug: slug, position: '1' }) },
    );
    expect(lowRes.status).toBe(201);
    etag = lowRes.headers.get('etag')!;
    const lowDto = vocabAttemptSchema.parse(await lowRes.json());
    expect(lowDto.status).toBe('assessed');
    expect(lowDto.academicAttemptNo).toBe(1);
    expect(lowDto.meetsThreshold).toBe(false);
    expect(lowDto.itemScore).toBe('65');

    // Lookup recovers lowDto cleanly; GET by submissionNo works
    const lookupRes = await attemptLookupRoute.GET(
      new Request(
        `${BASE_URL}/api/v1/sessions/${slug}/vocab-focus/items/1/attempts/lookup`,
        {
          headers: { cookie: student1Cookie, 'idempotency-key': belowKey },
        },
      ),
      { params: Promise.resolve({ sessionSlug: slug, position: '1' }) },
    );
    expect(lookupRes.status).toBe(200);
    expect(vocabAttemptSchema.parse(await lookupRes.json()).submissionNo).toBe(
      lowDto.submissionNo,
    );

    const detailRes = await attemptDetailRoute.GET(
      new Request(
        `${BASE_URL}/api/v1/sessions/${slug}/vocab-focus/items/1/attempts/${lowDto.submissionNo}`,
        { headers: { cookie: student1Cookie } },
      ),
      {
        params: Promise.resolve({
          sessionSlug: slug,
          position: '1',
          submissionNo: String(lowDto.submissionNo),
        }),
      },
    );
    expect(detailRes.status).toBe(200);

    // Item 1: (3) insufficient speech -> still does NOT consume retry #2
    adapter.enqueueModes('insufficient');
    const f3 = new FormData();
    f3.append('audio', makeAudioFile());
    const insufRes = await attemptsRoute.POST(
      new Request(
        `${BASE_URL}/api/v1/sessions/${slug}/vocab-focus/items/1/attempts`,
        {
          method: 'POST',
          headers: {
            origin: BASE_URL,
            cookie: student1Cookie,
            'if-match': etag,
            'idempotency-key': `voc-i1-ins-${crypto.randomUUID()}`,
          },
          body: f3,
        },
      ),
      { params: Promise.resolve({ sessionSlug: slug, position: '1' }) },
    );
    expect(insufRes.status).toBe(201);
    etag = insufRes.headers.get('etag')!;
    const insufDto = vocabAttemptSchema.parse(await insufRes.json());
    expect(insufDto.status).toBe('insufficient');
    expect(insufDto.academicAttemptNo).toBeNull();

    // Item 1: (4) pass (88 >= 80) -> academicAttemptNo=2, item passed
    adapter.enqueueScores(88);
    const f4 = new FormData();
    f4.append('audio', makeAudioFile());
    const passRes = await attemptsRoute.POST(
      new Request(
        `${BASE_URL}/api/v1/sessions/${slug}/vocab-focus/items/1/attempts`,
        {
          method: 'POST',
          headers: {
            origin: BASE_URL,
            cookie: student1Cookie,
            'if-match': etag,
            'idempotency-key': `voc-i1-pass-${crypto.randomUUID()}`,
          },
          body: f4,
        },
      ),
      { params: Promise.resolve({ sessionSlug: slug, position: '1' }) },
    );
    expect(passRes.status).toBe(201);
    etag = passRes.headers.get('etag')!;
    const passDto = vocabAttemptSchema.parse(await passRes.json());
    expect(passDto.meetsThreshold).toBe(true);
    expect(passDto.academicAttemptNo).toBe(2);

    // Further submit on passed item -> 409 RETRY_NOT_ALLOWED
    const fExtra = new FormData();
    fExtra.append('audio', makeAudioFile());
    const blockedRes = await attemptsRoute.POST(
      new Request(
        `${BASE_URL}/api/v1/sessions/${slug}/vocab-focus/items/1/attempts`,
        {
          method: 'POST',
          headers: {
            origin: BASE_URL,
            cookie: student1Cookie,
            'if-match': etag,
            'idempotency-key': `voc-i1-extra-${crypto.randomUUID()}`,
          },
          body: fExtra,
        },
      ),
      { params: Promise.resolve({ sessionSlug: slug, position: '1' }) },
    );
    expect(blockedRes.status).toBe(409);
    expect(problemSchema.parse(await blockedRes.json()).code).toBe(
      'RETRY_NOT_ALLOWED',
    );

    // Premature finish with unresolved items 2 and 3 -> 409 INVALID_TRANSITION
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

    // Item 2: exhaust retries (70, then 74 -> status = exhausted)
    adapter.enqueueScores(70, 74);
    for (let k = 1; k <= 2; k += 1) {
      const f = new FormData();
      f.append('audio', makeAudioFile());
      const res = await attemptsRoute.POST(
        new Request(
          `${BASE_URL}/api/v1/sessions/${slug}/vocab-focus/items/2/attempts`,
          {
            method: 'POST',
            headers: {
              origin: BASE_URL,
              cookie: student1Cookie,
              'if-match': etag,
              'idempotency-key': `voc-i2-a${k}-${crypto.randomUUID()}`,
            },
            body: f,
          },
        ),
        { params: Promise.resolve({ sessionSlug: slug, position: '2' }) },
      );
      expect(res.status).toBe(201);
      etag = res.headers.get('etag')!;
    }

    // Item 3: pass immediately (90 >= 80)
    adapter.enqueueScores(90);
    const fItem3 = new FormData();
    fItem3.append('audio', makeAudioFile());
    const i3Res = await attemptsRoute.POST(
      new Request(
        `${BASE_URL}/api/v1/sessions/${slug}/vocab-focus/items/3/attempts`,
        {
          method: 'POST',
          headers: {
            origin: BASE_URL,
            cookie: student1Cookie,
            'if-match': etag,
            'idempotency-key': `voc-i3-pass-${crypto.randomUUID()}`,
          },
          body: fItem3,
        },
      ),
      { params: Promise.resolve({ sessionSlug: slug, position: '3' }) },
    );
    expect(i3Res.status).toBe(201);
    etag = i3Res.headers.get('etag')!;

    // Verify GET /sessions/{slug} shows currentPosition = null & statuses
    const getSess = await sessionDetailRoute.GET(
      new Request(`${BASE_URL}/api/v1/sessions/${slug}`, {
        headers: { cookie: student1Cookie },
      }),
      { params: Promise.resolve({ sessionSlug: slug }) },
    );
    expect(getSess.status).toBe(200);
    const sessionDto = vocabSessionSchema.parse(await getSess.json());
    expect(sessionDto.progress.currentPosition).toBeNull();
    expect(sessionDto.progress.items.map((i) => i.status)).toEqual([
      'passed',
      'exhausted',
      'passed',
    ]);

    // Finish session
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
    const finishStatus = sessionStatusSchema.parse(await finishRes.json());
    expect(finishStatus.interactionStatus).toBe('finished');
    expect(finishStatus.endReason).toBe('vocab_policy');

    const resBeforeWorker = await resultRoute.GET(
      new Request(`${BASE_URL}/api/v1/sessions/${slug}/result`, {
        headers: { cookie: student1Cookie },
      }),
      { params: Promise.resolve({ sessionSlug: slug }) },
    );
    expect(resBeforeWorker.status).toBe(200);
    const detail = resultDetailSchema.parse(await resBeforeWorker.json());
    expect(detail.assessment?.status).toBe('pending');
    expect(detail.vocabItems).toHaveLength(3);
  });

  test('failed selection creates no cycle history or session', async () => {
    const response = await sessionsRoute.POST(
      new Request(`${BASE_URL}/api/v1/sessions`, {
        method: 'POST',
        headers: {
          origin: BASE_URL,
          cookie: student2Cookie,
          'content-type': 'application/json',
          'idempotency-key': `voc-fail-${crypto.randomUUID()}`,
        },
        body: JSON.stringify({
          unitSlug: insufficientAudioFixture.unitSlug,
          scenarioSlug: insufficientAudioFixture.scenarioSlug,
          activityType: 'vocab_focus',
        }),
      }),
    );
    expect(response.status).toBe(409);
    expect(problemSchema.parse(await response.json()).code).toBe(
      'READINESS_FAILED',
    );
    const cycles = (await sql`
      SELECT count(*)::int AS count
        FROM app.vocab_selection_cycles
       WHERE scenario_id = ${insufficientAudioFixture.scenarioId}
    `) as Array<{ count: number }>;
    expect(cycles[0]?.count).toBe(0);
    const sessions = (await sql`
      SELECT count(*)::int AS count
        FROM app.practice_sessions
       WHERE scenario_version_id = ${insufficientAudioFixture.scenarioVersionId}
    `) as Array<{ count: number }>;
    expect(sessions[0]?.count).toBe(0);
  });

  test('prioritizes unused vocabulary and renews the cycle without repeats in one session', async () => {
    const create = async () => {
      const response = await sessionsRoute.POST(
        new Request(`${BASE_URL}/api/v1/sessions`, {
          method: 'POST',
          headers: {
            origin: BASE_URL,
            cookie: student2Cookie,
            'content-type': 'application/json',
            'idempotency-key': `voc-cycle-${crypto.randomUUID()}`,
          },
          body: JSON.stringify({
            unitSlug: fixture.unitSlug,
            scenarioSlug: fixture.scenarioSlug,
            activityType: 'vocab_focus',
          }),
        }),
      );
      expect(response.status).toBe(201);
      return vocabSessionSchema.parse(await response.json());
    };

    const first = await create();
    const second = await create();
    const firstTexts = first.progress.items.map((item) => item.referenceText);
    const secondTexts = second.progress.items.map((item) => item.referenceText);
    expect(new Set(firstTexts).size).toBe(3);
    expect(new Set(secondTexts).size).toBe(3);
    expect(
      secondTexts.filter((text) => firstTexts.includes(text)),
    ).toHaveLength(1);
  });
});
