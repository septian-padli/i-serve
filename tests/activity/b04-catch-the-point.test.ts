import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { SQL } from 'bun';
import {
  activitySessionSchema,
  answerSubmissionSchema,
  problemSchema,
} from '../../src/contracts/dto';
import { assertIsolatedTestDatabase } from '../../scripts/database/guard';
import { runMigrations } from '../../scripts/database/migrate';
import {
  checkActivityReadiness,
  getActivityConfig,
  publishActivityConfig,
  putActivityConfig,
} from '../../src/features/learning-content/activity-config-service';
import {
  createDatabaseClient,
  type DatabaseClient,
} from '../../src/infrastructure/database/client';
import { createProfile } from '../database/helpers';
import {
  createPublishedActivityFixture,
  type SealedActivityFixture,
} from './helpers/sealed-activity-fixture';
import { createConversationSessionFixture } from './helpers/conversation-fixture';
import { markFixtureAccountVerified } from '../auth/support/verified-accounts';
import { loadQuestionPool } from '../../src/features/learning-content/question-eligibility';
import { computeTtsSourceDigest } from '../../src/infrastructure/ai/tts/mock-tts-generator';
import { selectCategorizedQuestionPackage } from '../../src/features/activity/question-selection';

const BASE_URL = 'http://localhost:3000';
const originalDevUrl = process.env.DATABASE_URL;
const testUrl = process.env.TEST_DATABASE_URL;
let tempEvidenceDir: string | null = null;

if (!testUrl) throw new Error('TEST_DATABASE_URL is required');
if (!originalDevUrl) throw new Error('DATABASE_URL is required');
assertIsolatedTestDatabase(testUrl, originalDevUrl);
type QuestionType =
  'true_false' | 'short_answer' | 'sentence_completion' | 'case_study';

const CATEGORY_POOL = (count: number): QuestionType[] => [
  ...Array<QuestionType>(count).fill('true_false'),
  ...Array<QuestionType>(count).fill('short_answer'),
  ...Array<QuestionType>(count).fill('sentence_completion'),
  ...Array<QuestionType>(count).fill('case_study'),
];

let sql: SQL;
let dbClient: DatabaseClient;
let auth: typeof import('../../src/infrastructure/auth');
let authRoute: typeof import('../../src/app/api/auth/[...all]/route');
let sessionsRoute: typeof import('../../src/app/api/v1/sessions/route');
let sessionDetailRoute: typeof import('../../src/app/api/v1/sessions/[sessionSlug]/route');
let finishRoute: typeof import('../../src/app/api/v1/sessions/[sessionSlug]/finish/route');
let answersRoute: typeof import('../../src/app/api/v1/sessions/[sessionSlug]/activity/questions/[position]/answers/route');
let student1Cookie = '';
let student2Cookie = '';
let student1ProfileId = '';
let student2ProfileId = '';
let lecturerProfileId = '';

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
  await markFixtureAccountVerified(auth.getAuthDb(), email);
  const signInResponse = await authRoute.POST(
    new Request(`${BASE_URL}/api/auth/sign-in/email`, {
      method: 'POST',
      headers: { origin: BASE_URL, 'content-type': 'application/json' },
      body: JSON.stringify({ email, password }),
    }),
  );
  expect(signInResponse.status).toBe(200);
  const [profile] = (await sql`
    SELECT p.id FROM app.user_profiles p
      JOIN app.users u ON u.id = p.auth_user_id
     WHERE u.email = ${email}
  `) as Array<{ id: string }>;
  return { cookie: cookieHeader(signInResponse), profileId: profile.id };
}

function makeWav(durationMs: number): Uint8Array {
  const sampleRate = 16_000;
  const samples = Math.max(1, Math.floor((sampleRate * durationMs) / 1000));
  const bytes = new Uint8Array(44 + samples * 2);
  const view = new DataView(bytes.buffer);
  const write = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i += 1) {
      view.setUint8(offset + i, text.charCodeAt(i));
    }
  };
  write(0, 'RIFF');
  view.setUint32(4, 36 + samples * 2, true);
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
  view.setUint32(40, samples * 2, true);
  return bytes;
}

async function createSession(
  unitSlug: string,
  scenarioSlug: string,
  cookie = student1Cookie,
  idempotencyKey = `b04-${crypto.randomUUID()}`,
) {
  const response = await sessionsRoute.POST(
    new Request(`${BASE_URL}/api/v1/sessions`, {
      method: 'POST',
      headers: {
        origin: BASE_URL,
        cookie,
        'content-type': 'application/json',
        'idempotency-key': idempotencyKey,
      },
      body: JSON.stringify({
        unitSlug,
        scenarioSlug,
        activityType: 'activity',
      }),
    }),
  );
  return { response, idempotencyKey };
}

async function categoryFixture(
  poolsPerCategory = 5,
  extra: {
    maxAnswerDurationMs?: number | null;
    maxAnswerSubmissions?: number | null;
    replayLimit?: number | null;
    nonSynthetic?: boolean;
  } = {},
): Promise<SealedActivityFixture> {
  const questionTypes = CATEGORY_POOL(poolsPerCategory);
  return createPublishedActivityFixture(sql, {
    questionCount: poolsPerCategory * 4,
    showQuestionText: true,
    questionTypes,
    referenceAnswers: questionTypes.map((type) =>
      type === 'true_false' ? 'True' : null,
    ),
    questionBankMode: 'categorized',
    lecturerProfileId,
    maxAnswerDurationMs: extra.maxAnswerDurationMs ?? null,
    maxAnswerSubmissions: extra.maxAnswerSubmissions ?? null,
    replayLimit: extra.replayLimit ?? null,
    ...(extra.nonSynthetic
      ? {
          synthetic: false,
          unitTitle: 'Non-synthetic Activity Unit',
          sourceReference: 'researcher-approved-rubric',
          approvedAt: '2026-01-01T00:00:00.000Z',
          approvalReference: 'run3-local-test',
        }
      : {}),
  });
}

async function completeConversation(
  fixture: SealedActivityFixture,
  profileId = student1ProfileId,
  state: {
    interactionStatus?: string;
    endReason?: string | null;
    startedAt?: Date | null;
    endedAt?: Date | null;
  } = {},
) {
  return createConversationSessionFixture(sql, {
    studentProfileId: profileId,
    unitVersionId: fixture.unitVersionId,
    scenarioVersionId: fixture.scenarioVersionId,
    scenarioId: fixture.scenarioId,
    ...state,
  });
}

async function submitBoolean(
  slug: string,
  position: number,
  etag: string,
  value: boolean,
  idempotencyKey = `bool-${crypto.randomUUID()}`,
) {
  return answersRoute.POST(
    new Request(
      `${BASE_URL}/api/v1/sessions/${slug}/activity/questions/${position}/answers`,
      {
        method: 'POST',
        headers: {
          origin: BASE_URL,
          cookie: student1Cookie,
          'content-type': 'application/json',
          'if-match': etag,
          'idempotency-key': idempotencyKey,
        },
        body: JSON.stringify({ value }),
      },
    ),
    {
      params: Promise.resolve({
        sessionSlug: slug,
        position: String(position),
      }),
    },
  );
}

async function submitAudio(
  slug: string,
  position: number,
  etag: string,
  cookie = student1Cookie,
  durationMs = 400,
  options: {
    idempotencyKey?: string;
    clientDurationMs?: number;
    bytes?: Uint8Array;
    contentType?: string;
  } = {},
) {
  const form = new FormData();
  form.append(
    'audio',
    new File(
      [(options.bytes ?? makeWav(durationMs)).buffer as ArrayBuffer],
      'answer.wav',
      { type: options.contentType ?? 'audio/wav' },
    ),
  );
  if (options.clientDurationMs !== undefined) {
    form.append('durationMs', String(options.clientDurationMs));
  }
  return answersRoute.POST(
    new Request(
      `${BASE_URL}/api/v1/sessions/${slug}/activity/questions/${position}/answers`,
      {
        method: 'POST',
        headers: {
          origin: BASE_URL,
          cookie,
          'if-match': etag,
          'idempotency-key':
            options.idempotencyKey ?? `audio-${crypto.randomUUID()}`,
        },
        body: form,
      },
    ),
    {
      params: Promise.resolve({
        sessionSlug: slug,
        position: String(position),
      }),
    },
  );
}

beforeAll(async () => {
  // Mutate only at run time: sibling test files share module evaluation and
  // compare DATABASE_URL against TEST_DATABASE_URL for isolation.
  process.env.DATABASE_URL = testUrl;
  tempEvidenceDir = mkdtempSync(join(tmpdir(), 'iserve-b04-flow-'));
  process.env.TEMPORARY_EVIDENCE_DIR = tempEvidenceDir;
  sql = new SQL(testUrl, { max: 2 });
  await sql`DROP SCHEMA IF EXISTS app CASCADE`;
  await sql`DROP SCHEMA IF EXISTS drizzle CASCADE`;
  await sql`DROP SCHEMA IF EXISTS pgboss CASCADE`;
  await runMigrations(testUrl);

  dbClient = createDatabaseClient(testUrl);
  auth = await import('../../src/infrastructure/auth');
  authRoute = await import('../../src/app/api/auth/[...all]/route');
  sessionsRoute = await import('../../src/app/api/v1/sessions/route');
  sessionDetailRoute =
    await import('../../src/app/api/v1/sessions/[sessionSlug]/route');
  finishRoute =
    await import('../../src/app/api/v1/sessions/[sessionSlug]/finish/route');
  answersRoute =
    await import('../../src/app/api/v1/sessions/[sessionSlug]/activity/questions/[position]/answers/route');

  const suffix = Date.now().toString(36);
  const student1 = await signUpStudent(
    `b04-s1.${suffix}@example.test`,
    'B04 One',
  );
  const student2 = await signUpStudent(
    `b04-s2.${suffix}@example.test`,
    'B04 Two',
  );
  student1Cookie = student1.cookie;
  student1ProfileId = student1.profileId;
  student2Cookie = student2.cookie;
  student2ProfileId = student2.profileId;
  const lecturer = await createProfile(sql, 'lecturer');
  lecturerProfileId = lecturer.profileId;
}, 60_000);

afterAll(async () => {
  await dbClient.close();
  await auth.closeAuth();
  await sql.close();
  if (tempEvidenceDir)
    rmSync(tempEvidenceDir, { recursive: true, force: true });
  delete process.env.TEMPORARY_EVIDENCE_DIR;
  process.env.DATABASE_URL = originalDevUrl;
});

describe('B04 Catch the Point categorized flow', () => {
  test('requires a completed same-scenario Conversation before starting', async () => {
    const fixture = await categoryFixture();
    const noConversation = await createSession(
      fixture.unitSlug,
      fixture.scenarioSlug,
    );
    expect(noConversation.response.status).toBe(409);
    expect(problemSchema.parse(await noConversation.response.json()).code).toBe(
      'CONVERSATION_PREREQUISITE_REQUIRED',
    );

    await completeConversation(fixture, student1ProfileId, {
      interactionStatus: 'active',
      endReason: null,
      endedAt: null,
    });
    const activeOnly = await createSession(
      fixture.unitSlug,
      fixture.scenarioSlug,
    );
    expect(activeOnly.response.status).toBe(409);

    await completeConversation(fixture, student1ProfileId, {
      interactionStatus: 'cancelled',
      endReason: 'cancelled',
    });
    const cancelledOnly = await createSession(
      fixture.unitSlug,
      fixture.scenarioSlug,
    );
    expect(cancelledOnly.response.status).toBe(409);

    const completed = await completeConversation(fixture);
    const unlocked = await createSession(
      fixture.unitSlug,
      fixture.scenarioSlug,
    );
    expect(unlocked.response.status).toBe(201);
    const body = activitySessionSchema.parse(await unlocked.response.json());
    const [association] = (await sql`
      SELECT a.prerequisite_conversation_session_id
        FROM app.activity_sessions a
        JOIN app.practice_sessions p ON p.id = a.session_id
       WHERE p.slug = ${body.summary.status.sessionSlug}
    `) as Array<{ prerequisite_conversation_session_id: string }>;
    expect(association.prerequisite_conversation_session_id).toBe(
      completed.sessionId,
    );

    // The same qualifying Conversation unlocks further attempts.
    const secondAttempt = await createSession(
      fixture.unitSlug,
      fixture.scenarioSlug,
    );
    expect(secondAttempt.response.status).toBe(201);
  });

  test('rejects a Conversation from another Scenario, Student or content version', async () => {
    const fixture = await categoryFixture();
    const otherScenario = await categoryFixture();
    const foreignConversation = await completeConversation(
      otherScenario,
      student1ProfileId,
    );
    expect(foreignConversation.sessionId).toBeDefined();
    const crossScenario = await createSession(
      fixture.unitSlug,
      fixture.scenarioSlug,
    );
    expect(crossScenario.response.status).toBe(409);

    await completeConversation(fixture, student1ProfileId, {
      interactionStatus: 'finished',
      endReason: 'objectives_met',
    });
    const otherStudentAttempt = await createSession(
      fixture.unitSlug,
      fixture.scenarioSlug,
      student2Cookie,
    );
    expect(otherStudentAttempt.response.status).toBe(409);
  });

  test('selects exactly the documented composition in fixed order', async () => {
    const fixture = await categoryFixture();
    await completeConversation(fixture);
    const { response } = await createSession(
      fixture.unitSlug,
      fixture.scenarioSlug,
    );
    expect(response.status).toBe(201);
    const body = activitySessionSchema.parse(await response.json());
    expect(body.progress.questions.map((slot) => slot.questionType)).toEqual([
      'true_false',
      'short_answer',
      'sentence_completion',
      'case_study',
      'case_study',
    ]);
    expect(body.progress.questions.map((slot) => slot.answerType)).toEqual([
      'boolean',
      'audio',
      'audio',
      'audio',
      'audio',
    ]);
    expect(
      new Set(body.progress.questions.map((q) => q.questionText)).size,
    ).toBe(5);
    expect(body.progress.questions[0].acceptedValue).toBeNull();

    const resumed = await sessionDetailRoute.GET(
      new Request(
        `${BASE_URL}/api/v1/sessions/${body.summary.status.sessionSlug}`,
        { headers: { cookie: student1Cookie } },
      ),
      {
        params: Promise.resolve({
          sessionSlug: body.summary.status.sessionSlug,
        }),
      },
    );
    const resumedBody = activitySessionSchema.parse(await resumed.json());
    expect(
      resumedBody.progress.questions.map((slot) => slot.questionText),
    ).toEqual(body.progress.questions.map((slot) => slot.questionText));
  });

  test('advances category cycles without repeating unused questions', async () => {
    const fixture = await categoryFixture(5);
    await completeConversation(fixture);
    const attemptCaseStudies: string[][] = [];
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const { response } = await createSession(
        fixture.unitSlug,
        fixture.scenarioSlug,
      );
      expect(response.status).toBe(201);
      const body = activitySessionSchema.parse(await response.json());
      const texts = body.progress.questions.map((slot) => slot.questionText);
      const caseStudies = [texts[3], texts[4]] as string[];
      expect(new Set(caseStudies).size).toBe(2);
      attemptCaseStudies.push(caseStudies);
    }
    const [first, second, third] = attemptCaseStudies;
    expect(new Set([...first, ...second]).size).toBe(4);
    // The third attempt must prioritise the remaining unused Case Study (E)
    // before starting a new cycle for one more question.
    const remaining = third.filter(
      (text) => !first.includes(text) && !second.includes(text),
    );
    expect(remaining).toHaveLength(1);
  });

  test('serializes a concurrent idempotent replay onto one attempt', async () => {
    const fixture = await categoryFixture(3);
    await completeConversation(fixture);
    const key = `b04-race-${crypto.randomUUID()}`;
    const [first, second] = await Promise.all([
      createSession(
        fixture.unitSlug,
        fixture.scenarioSlug,
        student1Cookie,
        key,
      ),
      createSession(
        fixture.unitSlug,
        fixture.scenarioSlug,
        student1Cookie,
        key,
      ),
    ]);
    expect(first.response.status).toBe(201);
    expect(second.response.status).toBe(201);
    const [firstBody, secondBody] = await Promise.all(
      [first, second].map(async (result) =>
        activitySessionSchema.parse(await result.response.json()),
      ),
    );
    expect(secondBody.summary.status.sessionSlug).toBe(
      firstBody.summary.status.sessionSlug,
    );
    const [used] = (await sql`
      SELECT count(*)::int AS used
        FROM app.activity_selection_cycle_questions q
        JOIN app.activity_selection_cycles c ON c.id = q.cycle_id
       WHERE c.scenario_id = ${fixture.scenarioId}
         AND c.student_id = ${student1ProfileId}
    `) as Array<{ used: number }>;
    expect(used.used).toBe(5);
  });

  test('serializes concurrent creation without corrupting cycle history', async () => {
    const fixture = await categoryFixture(5);
    await completeConversation(fixture);
    const [first, second] = await Promise.all([
      createSession(fixture.unitSlug, fixture.scenarioSlug),
      createSession(fixture.unitSlug, fixture.scenarioSlug),
    ]);
    expect(first.response.status).toBe(201);
    expect(second.response.status).toBe(201);
    const bodies = await Promise.all(
      [first, second].map(async (result) =>
        activitySessionSchema.parse(await result.response.json()),
      ),
    );
    for (const body of bodies) {
      expect(
        new Set(body.progress.questions.map((q) => q.questionText)).size,
      ).toBe(5);
    }
    const [used] = (await sql`
      SELECT count(*)::int AS used
        FROM app.activity_selection_cycle_questions q
        JOIN app.activity_selection_cycles c ON c.id = q.cycle_id
       WHERE c.scenario_id = ${fixture.scenarioId}
         AND c.student_id = ${student1ProfileId}
    `) as Array<{ used: number }>;
    expect(used.used).toBe(10);
  });

  test('keeps randomization history independent per Student and Scenario', async () => {
    const fixture = await categoryFixture(2);
    await completeConversation(fixture);
    const firstStudent = await createSession(
      fixture.unitSlug,
      fixture.scenarioSlug,
    );
    expect(firstStudent.response.status).toBe(201);
    await completeConversation(fixture, student2ProfileId);
    const secondStudent = await createSession(
      fixture.unitSlug,
      fixture.scenarioSlug,
      student2Cookie,
    );
    expect(secondStudent.response.status).toBe(201);
    const cycles = (await sql`
      SELECT student_id, count(*)::int AS cycles
        FROM app.activity_selection_cycles
       WHERE scenario_id = ${fixture.scenarioId}
       GROUP BY student_id
    `) as Array<{ student_id: string; cycles: number }>;
    expect(cycles).toHaveLength(2);

    const otherScenario = await categoryFixture(2);
    await completeConversation(otherScenario);
    const crossScenarioAttempt = await createSession(
      otherScenario.unitSlug,
      otherScenario.scenarioSlug,
    );
    expect(crossScenarioAttempt.response.status).toBe(201);
    const scopes = (await sql`
      SELECT scenario_id, count(*)::int AS cycles
        FROM app.activity_selection_cycles
       WHERE student_id = ${student1ProfileId}
         AND scenario_id IN (${fixture.scenarioId}, ${otherScenario.scenarioId})
       GROUP BY scenario_id
    `) as Array<{ scenario_id: string; cycles: number }>;
    expect(scopes).toHaveLength(2);
    expect(scopes.every((row) => row.cycles === 4)).toBe(true);
  });

  test('idempotent creation replays the same attempt without consuming questions', async () => {
    const fixture = await categoryFixture(3);
    await completeConversation(fixture);
    const key = `b04-idem-${crypto.randomUUID()}`;
    const first = await createSession(
      fixture.unitSlug,
      fixture.scenarioSlug,
      student1Cookie,
      key,
    );
    const second = await createSession(
      fixture.unitSlug,
      fixture.scenarioSlug,
      student1Cookie,
      key,
    );
    expect(first.response.status).toBe(201);
    expect(second.response.status).toBe(201);
    const firstSlug = activitySessionSchema.parse(await first.response.json())
      .summary.status.sessionSlug;
    const secondSlug = activitySessionSchema.parse(await second.response.json())
      .summary.status.sessionSlug;
    expect(secondSlug).toBe(firstSlug);
    const [used] = (await sql`
      SELECT count(*)::int AS used
        FROM app.activity_selection_cycle_questions q
        JOIN app.activity_selection_cycles c ON c.id = q.cycle_id
       WHERE c.scenario_id = ${fixture.scenarioId}
         AND c.student_id = ${student1ProfileId}
    `) as Array<{ used: number }>;
    expect(used.used).toBe(5);
  });

  test('persists boolean answers, preserves false and rejects wrong modality', async () => {
    const fixture = await categoryFixture();
    await completeConversation(fixture);
    const { response } = await createSession(
      fixture.unitSlug,
      fixture.scenarioSlug,
    );
    const created = activitySessionSchema.parse(await response.json());
    const slug = created.summary.status.sessionSlug;
    let etag = response.headers.get('etag')!;

    const audioOnBoolean = await submitAudio(slug, 1, etag);
    expect(audioOnBoolean.status).toBe(415);

    const booleanOnSpoken = await submitBoolean(slug, 2, etag, true);
    expect(booleanOnSpoken.status).toBe(415);

    const answer = await submitBoolean(slug, 1, etag, false);
    expect(answer.status).toBe(201);
    const accepted = answerSubmissionSchema.parse(await answer.json());
    expect(accepted.answerType).toBe('boolean');
    expect(accepted.booleanValue).toBe(false);
    etag = answer.headers.get('etag')!;

    const detail = await sessionDetailRoute.GET(
      new Request(`${BASE_URL}/api/v1/sessions/${slug}`, {
        headers: { cookie: student1Cookie },
      }),
      { params: Promise.resolve({ sessionSlug: slug }) },
    );
    const resumed = activitySessionSchema.parse(await detail.json());
    expect(resumed.progress.questions[0].accepted).toBe(true);
    expect(resumed.progress.questions[0].acceptedValue).toBe(false);
    expect(resumed.progress.questions[0].accepted).toBe(true);
    expect(resumed.progress.currentPosition).toBe(2);

    const evidence = await sql`
      SELECT r.id FROM app.temporary_evidence_refs r
        JOIN app.activity_answers a ON a.id = r.activity_answer_id
        JOIN app.activity_session_questions q
          ON q.id = a.session_question_id
       WHERE q.session_id = (
         SELECT id FROM app.practice_sessions WHERE slug = ${slug}
       )
    `;
    expect(evidence).toHaveLength(0);

    const wrongShape = await answersRoute.POST(
      new Request(
        `${BASE_URL}/api/v1/sessions/${slug}/activity/questions/3/answers`,
        {
          method: 'POST',
          headers: {
            origin: BASE_URL,
            cookie: student1Cookie,
            'content-type': 'application/json',
            'if-match': etag,
            'idempotency-key': `bool-bad-${crypto.randomUUID()}`,
          },
          body: JSON.stringify({ value: 'true' }),
        },
      ),
      { params: Promise.resolve({ sessionSlug: slug, position: '3' }) },
    );
    expect(wrongShape.status).toBe(422);
  });

  test('enforces the configured answer duration from WAV evidence', async () => {
    const fixture = await categoryFixture(2, { maxAnswerDurationMs: 1000 });
    await completeConversation(fixture);
    const { response } = await createSession(
      fixture.unitSlug,
      fixture.scenarioSlug,
    );
    const created = activitySessionSchema.parse(await response.json());
    const slug = created.summary.status.sessionSlug;
    const etag = response.headers.get('etag')!;

    const tooLong = await submitAudio(slug, 2, etag, student1Cookie, 1500);
    expect(tooLong.status).toBe(422);
    expect(problemSchema.parse(await tooLong.json()).detail).toContain(
      'duration',
    );

    const withinLimit = await submitAudio(slug, 2, etag, student1Cookie, 400);
    expect(withinLimit.status).toBe(201);
    const [duration] = (await sql`
      SELECT a.duration_ms FROM app.activity_answers a
        JOIN app.activity_session_questions q ON q.id = a.session_question_id
        JOIN app.practice_sessions p ON p.id = q.session_id
       WHERE p.slug = ${slug} AND q.position = 2
       ORDER BY a.submission_no DESC LIMIT 1
    `) as Array<{ duration_ms: number }>;
    expect(Number(duration.duration_ms)).toBeGreaterThan(300);
  });

  test('completes the five-slot session and withholds the unapproved final formula while keeping separated evidence', async () => {
    const previousPrivacy = process.env.ISERVE_PRIVACY_APPROVED;
    const previousConsentPolicy = process.env.RESEARCH_CONSENT_POLICY_VERSION;
    const previousConsentPolicyEn = process.env.RESEARCH_CONSENT_POLICY_TEXT_EN;
    const previousConsentPolicyId = process.env.RESEARCH_CONSENT_POLICY_TEXT_ID;
    process.env.ISERVE_PRIVACY_APPROVED = 'true';
    process.env.RESEARCH_CONSENT_POLICY_VERSION = 'test-consent-v1';
    process.env.RESEARCH_CONSENT_POLICY_TEXT_EN = 'Approved EN test policy';
    process.env.RESEARCH_CONSENT_POLICY_TEXT_ID = 'Kebijakan ID uji';
    try {
      await sql`
        INSERT INTO app.research_consents (
          subject_profile_id, policy_version, scope, decision, recorded_by
        )
        VALUES (
          ${student1ProfileId}, 'test-consent-v1', 'protected_processing',
          'granted', 'test:integration'
        )
      `;
      const fixture = await categoryFixture(5, { nonSynthetic: true });
      await completeConversation(fixture);
      const { response } = await createSession(
        fixture.unitSlug,
        fixture.scenarioSlug,
      );
      const created = activitySessionSchema.parse(await response.json());
      const slug = created.summary.status.sessionSlug;
      let etag = response.headers.get('etag')!;

      const earlyFinish = await finishRoute.POST(
        new Request(`${BASE_URL}/api/v1/sessions/${slug}/finish`, {
          method: 'POST',
          headers: {
            origin: BASE_URL,
            cookie: student1Cookie,
            'content-type': 'application/json',
            'if-match': etag,
          },
          body: '{}',
        }),
        { params: Promise.resolve({ sessionSlug: slug }) },
      );
      expect(earlyFinish.status).toBe(409);

      const booleanAnswer = await submitBoolean(slug, 1, etag, true);
      expect(booleanAnswer.status).toBe(201);
      etag = booleanAnswer.headers.get('etag')!;
      for (const position of [2, 3, 4, 5]) {
        const submitted = await submitAudio(slug, position, etag);
        expect(submitted.status).toBe(201);
        etag = submitted.headers.get('etag')!;
      }

      const finish = await finishRoute.POST(
        new Request(`${BASE_URL}/api/v1/sessions/${slug}/finish`, {
          method: 'POST',
          headers: {
            origin: BASE_URL,
            cookie: student1Cookie,
            'content-type': 'application/json',
            'if-match': etag,
          },
          body: '{}',
        }),
        { params: Promise.resolve({ sessionSlug: slug }) },
      );
      expect(finish.status).toBe(202);

      const { LocalFileEvidenceStore } =
        await import('../../src/infrastructure/evidence/local-file-evidence-store');
      const { MockAzureSpeechAdapter } =
        await import('../../src/infrastructure/ai/speech/mock-azure-speech-adapter');
      const { MockGeminiEvaluatorAdapter } =
        await import('../../src/infrastructure/ai/evaluator/mock-gemini-evaluator-adapter');
      const { processAssessActivityJob } =
        await import('../../src/worker/handlers/assess-activity');
      {
        const [session] = (await sql`
        SELECT id FROM app.practice_sessions WHERE slug = ${slug}
      `) as Array<{ id: string }>;
        const speechAdapter = new MockAzureSpeechAdapter();
        const outcome = await processAssessActivityJob(
          {
            db: dbClient.db,
            evidenceStore: new LocalFileEvidenceStore(tempEvidenceDir!),
            speechAdapter,
            evaluatorAdapter: new MockGeminiEvaluatorAdapter(),
          },
          { sessionId: session.id },
        );
        expect(outcome.outcome).toBe('withheld');
        expect(speechAdapter.recordedCalls).toHaveLength(4);
        const [result] = (await sql`
        SELECT status, final_score, feedback_status, score_details
          FROM app.assessment_results
         WHERE session_id = ${session.id}
      `) as Array<{
          status: string;
          final_score: string | null;
          feedback_status: string;
          score_details: Record<string, unknown>;
        }>;
        expect(result.status).toBe('withheld');
        expect(result.final_score).toBeNull();
        expect(result.score_details).toMatchObject({
          kind: 'activity_mixed_answer',
          approvedForRealParticipants: false,
        });
        expect(result.score_details.withheldReason).toBe(
          'mixed_answer_final_formula_unapproved_v1',
        );
        expect(result.score_details.comprehension).toMatchObject({
          kind: 'comprehension',
          status: 'scored',
          answered: 1,
          correct: 1,
        });
        expect(result.score_details.speaking).toMatchObject({
          kind: 'speaking',
          status: 'not_scored',
          audioSlotCount: 4,
          assessedAudioSlotCount: 4,
        });
      }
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
  test('synthetic mixed session completes with provisional comprehension score and separated speaking evidence', async () => {
    const fixture = await categoryFixture(5);
    await completeConversation(fixture);
    const { response } = await createSession(
      fixture.unitSlug,
      fixture.scenarioSlug,
    );
    const created = activitySessionSchema.parse(await response.json());
    const slug = created.summary.status.sessionSlug;
    let etag = response.headers.get('etag')!;
    const booleanAnswer = await submitBoolean(slug, 1, etag, true);
    expect(booleanAnswer.status).toBe(201);
    etag = booleanAnswer.headers.get('etag')!;
    for (const position of [2, 3, 4, 5]) {
      const submitted = await submitAudio(slug, position, etag);
      expect(submitted.status).toBe(201);
      etag = submitted.headers.get('etag')!;
    }
    const finish = await finishRoute.POST(
      new Request(`${BASE_URL}/api/v1/sessions/${slug}/finish`, {
        method: 'POST',
        headers: {
          origin: BASE_URL,
          cookie: student1Cookie,
          'content-type': 'application/json',
          'if-match': etag,
        },
        body: '{}',
      }),
      { params: Promise.resolve({ sessionSlug: slug }) },
    );
    expect(finish.status).toBe(202);
    const { LocalFileEvidenceStore } =
      await import('../../src/infrastructure/evidence/local-file-evidence-store');
    const { MockAzureSpeechAdapter } =
      await import('../../src/infrastructure/ai/speech/mock-azure-speech-adapter');
    const { MockGeminiEvaluatorAdapter } =
      await import('../../src/infrastructure/ai/evaluator/mock-gemini-evaluator-adapter');
    const { processAssessActivityJob } =
      await import('../../src/worker/handlers/assess-activity');
    const [session] = (await sql`
      SELECT id FROM app.practice_sessions WHERE slug = ${slug}
    `) as Array<{ id: string }>;
    const evidenceStore = new LocalFileEvidenceStore(tempEvidenceDir!);
    const speechAdapter = new MockAzureSpeechAdapter();
    const outcome = await processAssessActivityJob(
      {
        db: dbClient.db,
        evidenceStore,
        speechAdapter,
        evaluatorAdapter: new MockGeminiEvaluatorAdapter(),
      },
      { sessionId: session.id },
    );
    expect(outcome.outcome).toBe('completed');
    expect(speechAdapter.recordedCalls).toHaveLength(4);
    expect(evidenceStore.hasSession(session.id)).toBe(false);
    const [result] = (await sql`
      SELECT status, final_score, cefr_level, score_details
        FROM app.assessment_results
       WHERE session_id = ${session.id}
    `) as Array<{
      status: string;
      final_score: string | null;
      cefr_level: string | null;
      score_details: Record<string, unknown>;
    }>;
    expect(result.status).toBe('completed');
    expect(result.final_score).toBe('100');
    expect(result.cefr_level).toBeNull();
    expect(result.score_details).toMatchObject({
      kind: 'activity_mixed_answer',
      synthetic: true,
      provisionalSyntheticFinalScore: '100',
      comprehension: {
        status: 'scored',
        correct: 1,
        maxComprehensionPoints: 1,
      },
      speaking: { status: 'not_scored', assessedAudioSlotCount: 4 },
    });
  });

  test('publishes a categorized draft only with per-category reviewed audio', async () => {
    const fixture = await categoryFixture();
    const readiness = await checkActivityReadiness(
      dbClient.db,
      fixture.unitSlug,
      fixture.scenarioSlug,
      'activity',
    );
    expect(readiness.ok).toBe(true);
    if (!readiness.ok) return;
    const codes = readiness.readiness.issues.map((issue) => issue.code);
    expect(codes).not.toContain('CATEGORY_SELECTION_PENDING');
    expect(codes).not.toContain('INSUFFICIENT_CATEGORY_AUDIO');
    expect(readiness.readiness.ready).toBe(true);

    const config = await getActivityConfig(
      dbClient.db,
      fixture.unitSlug,
      fixture.scenarioSlug,
      'activity',
    );
    expect(config.ok).toBe(true);
    if (!config.ok) return;
    const forked = await putActivityConfig(
      dbClient.db,
      fixture.unitSlug,
      fixture.scenarioSlug,
      'activity',
      null,
      config.etag,
      {
        activityType: 'activity',
        configuration: {
          replayLimit: 1,
          showQuestionText: true,
          maxAnswerDurationMs: null,
          maxAnswerSubmissions: 3,
        },
      },
    );
    expect(forked.ok).toBe(true);
    if (!forked.ok) return;
    const published = await publishActivityConfig(
      dbClient.db,
      fixture.unitSlug,
      fixture.scenarioSlug,
      'activity',
      forked.etag,
    );
    expect(published.ok).toBe(true);

    await completeConversation(fixture);
    const started = await createSession(fixture.unitSlug, fixture.scenarioSlug);
    expect(started.response.status).toBe(201);
  });

  test('blocks publication when one required category lacks reviewed audio', async () => {
    const fixture = await categoryFixture();
    await sql`
      UPDATE app.learning_assets
         SET reviewed_at = NULL, reviewed_by = NULL
       WHERE id IN (
         SELECT a.audio_asset_id
           FROM app.activity_questions a
          WHERE a.configuration_version_id = ${fixture.configurationVersionId}
            AND a.question_type = 'case_study'
            AND a.audio_asset_id IS NOT NULL
       )
    `;
    const readiness = await checkActivityReadiness(
      dbClient.db,
      fixture.unitSlug,
      fixture.scenarioSlug,
      'activity',
    );
    expect(readiness.ok).toBe(true);
    if (!readiness.ok) return;
    const codes = readiness.readiness.issues.map((issue) => issue.code);
    expect(codes).toContain('INSUFFICIENT_CATEGORY_AUDIO');
    expect(readiness.readiness.ready).toBe(false);
  });

  test('keeps legacy banks on the unconstrained selector without a prerequisite', async () => {
    const legacy = await createPublishedActivityFixture(sql, {
      questionCount: 5,
      showQuestionText: true,
      lecturerProfileId,
    });
    const { response } = await createSession(
      legacy.unitSlug,
      legacy.scenarioSlug,
    );
    expect(response.status).toBe(201);
    const body = activitySessionSchema.parse(await response.json());
    expect(
      body.progress.questions.every((slot) => slot.answerType === 'audio'),
    ).toBe(true);
    const [association] = (await sql`
      SELECT a.prerequisite_conversation_session_id
        FROM app.activity_sessions a
        JOIN app.practice_sessions p ON p.id = a.session_id
       WHERE p.slug = ${body.summary.status.sessionSlug}
    `) as Array<{ prerequisite_conversation_session_id: string | null }>;
    expect(association.prerequisite_conversation_session_id).toBeNull();
  });

  test('rejects cross-student session access', async () => {
    const fixture = await categoryFixture();
    await completeConversation(fixture);
    const { response } = await createSession(
      fixture.unitSlug,
      fixture.scenarioSlug,
    );
    const created = activitySessionSchema.parse(await response.json());
    const slug = created.summary.status.sessionSlug;
    const foreign = await sessionDetailRoute.GET(
      new Request(`${BASE_URL}/api/v1/sessions/${slug}`, {
        headers: { cookie: student2Cookie },
      }),
      { params: Promise.resolve({ sessionSlug: slug }) },
    );
    expect(foreign.status).toBe(404);
  });
  test('consumes no question history when a later category is insufficient', async () => {
    const fixture = await createPublishedActivityFixture(sql, {
      questionCount: 7,
      showQuestionText: true,
      questionTypes: [
        'true_false',
        'true_false',
        'short_answer',
        'short_answer',
        'sentence_completion',
        'sentence_completion',
        'case_study',
      ],
      questionBankMode: 'categorized',
      lecturerProfileId,
    });
    await completeConversation(fixture);
    const failed = await createSession(fixture.unitSlug, fixture.scenarioSlug);
    expect(failed.response.status).toBe(409);
    expect(problemSchema.parse(await failed.response.json()).code).toBe(
      'READINESS_FAILED',
    );
    const [countsBefore] = (await sql`
      SELECT
        (SELECT count(*)::int FROM app.activity_selection_cycles
          WHERE scenario_id = ${fixture.scenarioId}
            AND student_id = ${student1ProfileId}) AS cycles,
        (SELECT count(*)::int FROM app.activity_selection_cycle_questions q
          JOIN app.activity_selection_cycles c ON c.id = q.cycle_id
         WHERE c.scenario_id = ${fixture.scenarioId}
           AND c.student_id = ${student1ProfileId}) AS usage,
        (SELECT count(*)::int FROM app.practice_sessions
          WHERE scenario_version_id = ${fixture.scenarioVersionId}
            AND student_id = ${student1ProfileId}
            AND activity_type = 'activity') AS sessions
    `) as Array<{ cycles: number; usage: number; sessions: number }>;
    expect(countsBefore).toEqual({ cycles: 0, usage: 0, sessions: 0 });

    const [caseStudy] = (await sql`
      SELECT audio_asset_id, position
        FROM app.activity_questions
       WHERE configuration_version_id = ${fixture.configurationVersionId}
         AND question_type = 'case_study'
       LIMIT 1
    `) as Array<{ audio_asset_id: string; position: number }>;
    const baseConfig = await getActivityConfig(
      dbClient.db,
      fixture.unitSlug,
      fixture.scenarioSlug,
      'activity',
    );
    expect(baseConfig.ok).toBe(true);
    if (!baseConfig.ok) return;
    const drafted = await putActivityConfig(
      dbClient.db,
      fixture.unitSlug,
      fixture.scenarioSlug,
      'activity',
      null,
      baseConfig.etag,
      {
        activityType: 'activity',
        configuration: {
          replayLimit: null,
          showQuestionText: true,
          maxAnswerDurationMs: null,
          maxAnswerSubmissions: null,
        },
      },
    );
    expect(drafted.ok).toBe(true);
    if (!drafted.ok) return;
    const [draftVersion] = (await sql`
      SELECT v.id
        FROM app.activity_configuration_versions v
        JOIN app.activity_configurations c ON c.id = v.configuration_id
       WHERE c.scenario_id = ${fixture.scenarioId}
         AND c.activity_type = 'activity'
         AND v.sealed_at IS NULL
       LIMIT 1
    `) as Array<{ id: string }>;
    const extraQuestionText = '[SYNTHETIC] Question: additional case study';
    const extraAssetId = Bun.randomUUIDv7();
    await sql`
      INSERT INTO app.learning_assets (
        id, object_key, kind, content_type, byte_size, sha256, state,
        verified_at, source_digest, ai_configuration_version_id,
        generation_metadata, created_by, reviewed_by, reviewed_at
      )
      SELECT
        ${extraAssetId},
        ${`synthetic/questions/extra-${crypto.randomUUID()}.wav`},
        kind, content_type, byte_size, sha256, 'ready',
        now(), ${computeTtsSourceDigest({
          text: extraQuestionText,
          kind: 'activity_question_audio',
        })},
        ai_configuration_version_id, generation_metadata, created_by,
        ${lecturerProfileId}, now()
      FROM app.learning_assets
      WHERE id = ${caseStudy.audio_asset_id}
    `;
    await sql`
      INSERT INTO app.activity_questions (
        configuration_version_id, position, question_text, question_type,
        source_key, audio_asset_id, eligible
      )
      VALUES (
        ${draftVersion.id},
        ${caseStudy.position + 10},
        ${extraQuestionText},
        'case_study',
        ${`ACT-EXTRA-${crypto.randomUUID()}`},
        ${extraAssetId},
        true
      )
    `;
    const refreshedForPublish = await getActivityConfig(
      dbClient.db,
      fixture.unitSlug,
      fixture.scenarioSlug,
      'activity',
    );
    expect(refreshedForPublish.ok).toBe(true);
    if (!refreshedForPublish.ok) return;
    const published = await publishActivityConfig(
      dbClient.db,
      fixture.unitSlug,
      fixture.scenarioSlug,
      'activity',
      refreshedForPublish.etag,
    );
    expect(published.ok).toBe(true);
    const valid = await createSession(fixture.unitSlug, fixture.scenarioSlug);
    expect(valid.response.status).toBe(201);
    const body = activitySessionSchema.parse(await valid.response.json());
    expect(body.progress.questions.map((slot) => slot.questionType)).toEqual([
      'true_false',
      'short_answer',
      'sentence_completion',
      'case_study',
      'case_study',
    ]);
    expect(
      new Set(body.progress.questions.map((q) => q.questionText)).size,
    ).toBe(5);
    const [countsAfter] = (await sql`
      SELECT
        (SELECT count(*)::int FROM app.activity_selection_cycles
          WHERE scenario_id = ${fixture.scenarioId}
            AND student_id = ${student1ProfileId}) AS cycles,
        (SELECT count(*)::int FROM app.activity_selection_cycle_questions q
          JOIN app.activity_selection_cycles c ON c.id = q.cycle_id
         WHERE c.scenario_id = ${fixture.scenarioId}
           AND c.student_id = ${student1ProfileId}) AS usage
    `) as Array<{ cycles: number; usage: number }>;
    expect(countsAfter).toEqual({ cycles: 4, usage: 5 });
  });
  test('rolls back selection history when a transaction fails after writes', async () => {
    const fixture = await categoryFixture(3);
    const pool = await loadQuestionPool(
      dbClient.db,
      fixture.configurationVersionId,
    );
    await expect(
      dbClient.db.transaction(async (tx) => {
        const selection = await selectCategorizedQuestionPackage(tx, {
          studentId: student1ProfileId,
          scenarioId: fixture.scenarioId,
          pool,
          random: () => 0,
        });
        expect(selection.ok).toBe(true);
        throw new Error('simulated post-selection failure');
      }),
    ).rejects.toThrow('simulated post-selection failure');
    const [counts] = (await sql`
      SELECT
        (SELECT count(*)::int FROM app.activity_selection_cycles
          WHERE scenario_id = ${fixture.scenarioId}
            AND student_id = ${student1ProfileId}) AS cycles,
        (SELECT count(*)::int FROM app.activity_selection_cycle_questions q
          JOIN app.activity_selection_cycles c ON c.id = q.cycle_id
         WHERE c.scenario_id = ${fixture.scenarioId}
           AND c.student_id = ${student1ProfileId}) AS usage
    `) as Array<{ cycles: number; usage: number }>;
    expect(counts).toEqual({ cycles: 0, usage: 0 });
  });
  test('validates PCM WAV bytes and ignores forged client duration', async () => {
    const fixture = await categoryFixture(2, { maxAnswerDurationMs: 1000 });
    await completeConversation(fixture);
    const { response } = await createSession(
      fixture.unitSlug,
      fixture.scenarioSlug,
    );
    const created = activitySessionSchema.parse(await response.json());
    const slug = created.summary.status.sessionSlug;
    let etag = response.headers.get('etag')!;

    const invalidBytes = await submitAudio(slug, 2, etag, student1Cookie, 400, {
      bytes: new TextEncoder().encode('not audio data at all'),
      contentType: 'audio/wav',
    });
    expect(invalidBytes.status).toBe(415);
    const unsupportedCodec = await submitAudio(
      slug,
      2,
      etag,
      student1Cookie,
      400,
      {
        bytes: new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0, 0, 0, 0]),
        contentType: 'audio/webm',
      },
    );
    expect(unsupportedCodec.status).toBe(415);
    const truncated = makeWav(400).slice(0, 200);
    const malformed = await submitAudio(slug, 2, etag, student1Cookie, 400, {
      bytes: truncated,
      contentType: 'audio/wav',
    });
    expect(malformed.status).toBe(415);

    const forgedShort = await submitAudio(slug, 2, etag, student1Cookie, 1500, {
      clientDurationMs: 100,
    });
    expect(forgedShort.status).toBe(422);
    const forgedLong = await submitAudio(slug, 2, etag, student1Cookie, 400, {
      clientDurationMs: 5000,
    });
    expect(forgedLong.status).toBe(201);
    etag = forgedLong.headers.get('etag')!;
    const [counts] = (await sql`
      SELECT
        (SELECT count(*)::int FROM app.activity_answers a
          JOIN app.activity_session_questions q ON q.id = a.session_question_id
          JOIN app.practice_sessions p ON p.id = q.session_id
         WHERE p.slug = ${slug} AND q.position = 2) AS answers,
        (SELECT count(*)::int FROM app.temporary_evidence_refs r
          JOIN app.practice_sessions p ON p.id = r.session_id
         WHERE p.slug = ${slug}) AS evidence
    `) as Array<{ answers: number; evidence: number }>;
    expect(counts).toEqual({ answers: 1, evidence: 1 });
    const [duration] = (await sql`
      SELECT a.duration_ms FROM app.activity_answers a
        JOIN app.activity_session_questions q ON q.id = a.session_question_id
        JOIN app.practice_sessions p ON p.id = q.session_id
       WHERE p.slug = ${slug} AND q.position = 2
       ORDER BY a.submission_no DESC LIMIT 1
    `) as Array<{ duration_ms: number }>;
    expect(Number(duration.duration_ms)).toBe(400);
  });
  test('replays idempotent answers, rejects conflicting payloads and enforces submission allowance', async () => {
    const fixture = await categoryFixture(2, { maxAnswerSubmissions: 2 });
    await completeConversation(fixture);
    const { response } = await createSession(
      fixture.unitSlug,
      fixture.scenarioSlug,
    );
    const created = activitySessionSchema.parse(await response.json());
    const slug = created.summary.status.sessionSlug;
    let etag = response.headers.get('etag')!;
    const boolKey = `bool-idem-${crypto.randomUUID()}`;
    const first = await submitBoolean(slug, 1, etag, false, boolKey);
    expect(first.status).toBe(201);
    const firstBody = answerSubmissionSchema.parse(await first.json());
    expect(firstBody.booleanValue).toBe(false);
    etag = first.headers.get('etag')!;
    const replay = await submitBoolean(slug, 1, etag, false, boolKey);
    expect(replay.status).toBe(201);
    expect(answerSubmissionSchema.parse(await replay.json()).submissionNo).toBe(
      firstBody.submissionNo,
    );
    const conflict = await submitBoolean(slug, 1, etag, true, boolKey);
    expect(conflict.status).toBe(409);
    expect(problemSchema.parse(await conflict.json()).code).toBe(
      'IDEMPOTENCY_CONFLICT',
    );

    const audioKey = `audio-idem-${crypto.randomUUID()}`;
    const firstAudio = await submitAudio(slug, 2, etag, student1Cookie, 400, {
      idempotencyKey: audioKey,
    });
    expect(firstAudio.status).toBe(201);
    etag = firstAudio.headers.get('etag')!;
    const replayAudio = await submitAudio(slug, 2, etag, student1Cookie, 400, {
      idempotencyKey: audioKey,
    });
    expect(replayAudio.status).toBe(201);
    const conflictAudio = await submitAudio(
      slug,
      2,
      etag,
      student1Cookie,
      600,
      { idempotencyKey: audioKey },
    );
    expect(conflictAudio.status).toBe(409);
    const [audioCounts] = (await sql`
      SELECT
        (SELECT count(*)::int FROM app.activity_answers a
          JOIN app.activity_session_questions q ON q.id = a.session_question_id
          JOIN app.practice_sessions p ON p.id = q.session_id
         WHERE p.slug = ${slug} AND q.position = 2) AS answers,
        (SELECT count(*)::int FROM app.temporary_evidence_refs r
          JOIN app.practice_sessions p ON p.id = r.session_id
         WHERE p.slug = ${slug}) AS evidence
    `) as Array<{ answers: number; evidence: number }>;
    expect(audioCounts).toEqual({ answers: 1, evidence: 1 });

    const deliberate = await submitBoolean(
      slug,
      1,
      etag,
      true,
      `bool-new-${crypto.randomUUID()}`,
    );
    expect(deliberate.status).toBe(201);
    etag = deliberate.headers.get('etag')!;
    const overLimit = await submitBoolean(
      slug,
      1,
      etag,
      false,
      `bool-over-${crypto.randomUUID()}`,
    );
    expect(overLimit.status).toBe(409);
    expect(problemSchema.parse(await overLimit.json()).code).toBe(
      'RETRY_NOT_ALLOWED',
    );
  });
  test('distinguishes metadata-identical audio payloads by content digest and keeps historical answers readable', async () => {
    const fixture = await categoryFixture(2, { maxAnswerSubmissions: 2 });
    await completeConversation(fixture);
    const { response } = await createSession(
      fixture.unitSlug,
      fixture.scenarioSlug,
    );
    const created = activitySessionSchema.parse(await response.json());
    const slug = created.summary.status.sessionSlug;
    let etag = response.headers.get('etag')!;
    const audioKey = `audio-digest-${crypto.randomUUID()}`;
    const firstBytes = makeWav(400);
    const alternateBytes = firstBytes.slice();
    alternateBytes[44] = (alternateBytes[44] ?? 0) ^ 0x7f;

    const first = await submitAudio(slug, 2, etag, student1Cookie, 400, {
      idempotencyKey: audioKey,
      bytes: firstBytes,
    });
    expect(first.status).toBe(201);
    const firstBody = answerSubmissionSchema.parse(await first.json());
    etag = first.headers.get('etag')!;
    const dbo = (await sql`
      SELECT a.audio_sha256, a.duration_ms, r.byte_size, r.content_type
        FROM app.activity_answers a
        JOIN app.activity_session_questions q ON q.id = a.session_question_id
        JOIN app.practice_sessions p ON p.id = q.session_id
        LEFT JOIN app.temporary_evidence_refs r ON r.activity_answer_id = a.id
       WHERE p.slug = ${slug} AND q.position = 2
       ORDER BY a.submission_no DESC LIMIT 1
    `) as Array<{
      audio_sha256: string;
      duration_ms: number;
      byte_size: number;
      content_type: string;
    }>;
    expect(dbo[0]?.audio_sha256).toMatch(/^[0-9a-f]{64}$/);

    const replay = await submitAudio(slug, 2, etag, student1Cookie, 400, {
      idempotencyKey: audioKey,
      bytes: firstBytes,
    });
    expect(replay.status).toBe(201);
    expect(answerSubmissionSchema.parse(await replay.json()).submissionNo).toBe(
      firstBody.submissionNo,
    );
    const sameMetadataDifferentBytes = await submitAudio(
      slug,
      2,
      etag,
      student1Cookie,
      400,
      {
        idempotencyKey: audioKey,
        bytes: alternateBytes,
      },
    );
    expect(sameMetadataDifferentBytes.status).toBe(409);
    const conflictProblem = problemSchema.parse(
      await sameMetadataDifferentBytes.json(),
    );
    expect(conflictProblem.code).toBe('IDEMPOTENCY_CONFLICT');
    const [counts] = (await sql`
      SELECT
        (SELECT count(*)::int FROM app.activity_answers a
          JOIN app.activity_session_questions q ON q.id = a.session_question_id
          JOIN app.practice_sessions p ON p.id = q.session_id
         WHERE p.slug = ${slug} AND q.position = 2) AS answers,
        (SELECT count(*)::int FROM app.temporary_evidence_refs r
          JOIN app.practice_sessions p ON p.id = r.session_id
         WHERE p.slug = ${slug}) AS evidence
    `) as Array<{ answers: number; evidence: number }>;
    expect(counts).toEqual({ answers: 1, evidence: 1 });

    // Historical rows without a digest remain readable and replay through the
    // documented metadata compatibility path.
    await sql`
      UPDATE app.activity_answers a
         SET audio_sha256 = NULL
        FROM app.activity_session_questions q, app.practice_sessions p
       WHERE q.id = a.session_question_id AND p.id = q.session_id
         AND p.slug = ${slug} AND q.position = 2
    `;
    const detail = await sessionDetailRoute.GET(
      new Request(`${BASE_URL}/api/v1/sessions/${slug}`, {
        headers: { cookie: student1Cookie },
      }),
      { params: Promise.resolve({ sessionSlug: slug }) },
    );
    expect(detail.status).toBe(200);
    expect(
      activitySessionSchema.parse(await detail.json()).summary.status
        .sessionSlug,
    ).toBe(slug);
    const legacyReplay = await submitAudio(slug, 2, etag, student1Cookie, 400, {
      idempotencyKey: audioKey,
      bytes: firstBytes,
    });
    expect(legacyReplay.status).toBe(201);
  });
  test('serializes concurrent duplicate submissions under the same idempotency key', async () => {
    const fixture = await categoryFixture(2);
    await completeConversation(fixture);
    const { response } = await createSession(
      fixture.unitSlug,
      fixture.scenarioSlug,
    );
    const created = activitySessionSchema.parse(await response.json());
    const slug = created.summary.status.sessionSlug;
    const etag = response.headers.get('etag')!;
    const key = `bool-concurrent-${crypto.randomUUID()}`;
    const [a, b] = await Promise.all([
      submitBoolean(slug, 1, etag, false, key),
      submitBoolean(slug, 1, etag, false, key),
    ]);
    expect(a.status).toBe(201);
    expect(b.status).toBe(201);
    const bodies = await Promise.all([
      answerSubmissionSchema.parse(await a.json()),
      answerSubmissionSchema.parse(await b.json()),
    ]);
    expect(bodies[0]!.submissionNo).toBe(bodies[1]!.submissionNo);
    expect(bodies[0]!.booleanValue).toBe(false);
    const [count] = (await sql`
      SELECT count(*)::int AS answers FROM app.activity_answers a
        JOIN app.activity_session_questions q ON q.id = a.session_question_id
        JOIN app.practice_sessions p ON p.id = q.session_id
       WHERE p.slug = ${slug} AND q.position = 1
    `) as Array<{ answers: number }>;
    expect(count.answers).toBe(1);
  });
  test('rejects stale ETag submissions without overwriting another accepted answer', async () => {
    const fixture = await categoryFixture(2);
    await completeConversation(fixture);
    const { response } = await createSession(
      fixture.unitSlug,
      fixture.scenarioSlug,
    );
    const created = activitySessionSchema.parse(await response.json());
    const slug = created.summary.status.sessionSlug;
    const staleEtag = response.headers.get('etag')!;
    const accepted = await submitBoolean(
      slug,
      1,
      staleEtag,
      false,
      `bool-a-${crypto.randomUUID()}`,
    );
    expect(accepted.status).toBe(201);
    const stale = await submitBoolean(
      slug,
      1,
      staleEtag,
      true,
      `bool-b-${crypto.randomUUID()}`,
    );
    expect(stale.status).toBe(412);
    const rows = (await sql`
      SELECT boolean_value, status FROM app.activity_answers a
        JOIN app.activity_session_questions q ON q.id = a.session_question_id
        JOIN app.practice_sessions p ON p.id = q.session_id
       WHERE p.slug = ${slug} AND q.position = 1
       ORDER BY a.submission_no
    `) as Array<{ boolean_value: boolean; status: string }>;
    expect(rows).toEqual([{ boolean_value: false, status: 'accepted' }]);
  });
  test('lists own resumable activity sessions for recovery and rejects foreign access', async () => {
    const fixture = await categoryFixture(2);
    await completeConversation(fixture);
    const { response } = await createSession(
      fixture.unitSlug,
      fixture.scenarioSlug,
    );
    const created = activitySessionSchema.parse(await response.json());
    const slug = created.summary.status.sessionSlug;
    const own = await sessionsRoute.GET(
      new Request(
        `${BASE_URL}/api/v1/sessions?unitSlug=${fixture.unitSlug}&scenarioSlug=${fixture.scenarioSlug}&activityType=activity`,
        { headers: { cookie: student1Cookie } },
      ),
    );
    expect(own.status).toBe(200);
    const ownBody = (await own.json()) as {
      items: Array<{
        status: { sessionSlug: string; interactionStatus: string };
        unitSlug: string;
        scenarioSlug: string;
      }>;
    };
    expect(
      ownBody.items.some(
        (item) =>
          item.status.sessionSlug === slug &&
          item.status.interactionStatus === 'created' &&
          item.unitSlug === fixture.unitSlug &&
          item.scenarioSlug === fixture.scenarioSlug,
      ),
    ).toBe(true);
    const foreign = await sessionsRoute.GET(
      new Request(
        `${BASE_URL}/api/v1/sessions?unitSlug=${fixture.unitSlug}&scenarioSlug=${fixture.scenarioSlug}&activityType=activity`,
        { headers: { cookie: student2Cookie } },
      ),
    );
    expect(foreign.status).toBe(200);
    const foreignBody = (await foreign.json()) as { items: unknown[] };
    expect(foreignBody.items).toHaveLength(0);
    const otherScenario = await sessionsRoute.GET(
      new Request(
        `${BASE_URL}/api/v1/sessions?unitSlug=${fixture.unitSlug}&scenarioSlug=other-scenario&activityType=activity`,
        { headers: { cookie: student1Cookie } },
      ),
    );
    expect(otherScenario.status).toBe(200);
    const otherBody = (await otherScenario.json()) as { items: unknown[] };
    expect(otherBody.items).toHaveLength(0);
  });
  test('saves editable lecturer settings while existing sessions keep pinned values', async () => {
    const fixture = await categoryFixture(2);
    await completeConversation(fixture);
    const before = await getActivityConfig(
      dbClient.db,
      fixture.unitSlug,
      fixture.scenarioSlug,
      'activity',
    );
    expect(before.ok).toBe(true);
    if (!before.ok) return;
    const createdBefore = await createSession(
      fixture.unitSlug,
      fixture.scenarioSlug,
    );
    expect(createdBefore.response.status).toBe(201);
    const beforeBody = activitySessionSchema.parse(
      await createdBefore.response.json(),
    );
    const beforeSlug = beforeBody.summary.status.sessionSlug;
    const beforeEtag = createdBefore.response.headers.get('etag')!;
    expect(beforeBody.limits).toEqual({
      replayLimit: null,
      maxAnswerDurationMs: null,
      maxAnswerSubmissions: null,
      showQuestionText: true,
    });

    const updated = await putActivityConfig(
      dbClient.db,
      fixture.unitSlug,
      fixture.scenarioSlug,
      'activity',
      null,
      before.etag,
      {
        activityType: 'activity',
        configuration: {
          replayLimit: 3,
          showQuestionText: false,
          maxAnswerDurationMs: '500',
          maxAnswerSubmissions: 2,
        },
      },
    );
    expect(updated.ok).toBe(true);
    if (!updated.ok) return;
    expect(updated.config.draft?.content.activityType).toBe('activity');
    if (updated.config.draft?.content.activityType === 'activity') {
      expect(updated.config.draft.content.configuration).toEqual({
        replayLimit: 3,
        showQuestionText: false,
        maxAnswerDurationMs: '500',
        maxAnswerSubmissions: 2,
      });
    }
    const published = await publishActivityConfig(
      dbClient.db,
      fixture.unitSlug,
      fixture.scenarioSlug,
      'activity',
      updated.etag,
    );
    expect(published.ok).toBe(true);
    const [questionsAfter] = (await sql`
      SELECT
        count(*)::int AS total,
        count(DISTINCT question_key)::int AS distinct_keys,
        count(audio_asset_id)::int AS with_audio
      FROM app.activity_questions
      WHERE configuration_version_id = ${fixture.configurationVersionId}
    `) as Array<{ total: number; distinct_keys: number; with_audio: number }>;
    expect(questionsAfter).toEqual({
      total: 8,
      distinct_keys: 8,
      with_audio: 8,
    });

    const afterCreate = await createSession(
      fixture.unitSlug,
      fixture.scenarioSlug,
    );
    expect(afterCreate.response.status).toBe(201);
    const afterBody = activitySessionSchema.parse(
      await afterCreate.response.json(),
    );
    expect(afterBody.limits).toEqual({
      replayLimit: 3,
      maxAnswerDurationMs: 500,
      maxAnswerSubmissions: 2,
      showQuestionText: false,
    });

    const pinnedDetail = await sessionDetailRoute.GET(
      new Request(`${BASE_URL}/api/v1/sessions/${beforeSlug}`, {
        headers: { cookie: student1Cookie },
      }),
      { params: Promise.resolve({ sessionSlug: beforeSlug }) },
    );
    expect(pinnedDetail.status).toBe(200);
    const pinnedBody = activitySessionSchema.parse(await pinnedDetail.json());
    expect(pinnedBody.limits).toEqual({
      replayLimit: null,
      maxAnswerDurationMs: null,
      maxAnswerSubmissions: null,
      showQuestionText: true,
    });
    const pinnedAnswer = await submitAudio(
      beforeSlug,
      2,
      beforeEtag,
      student1Cookie,
      900,
    );
    expect(pinnedAnswer.status).toBe(201);
    const newSessionSlug = afterBody.summary.status.sessionSlug;
    const newEtag = afterCreate.response.headers.get('etag')!;
    const rejected = await submitAudio(
      newSessionSlug,
      2,
      newEtag,
      student1Cookie,
      900,
    );
    expect(rejected.status).toBe(422);
  });
});
