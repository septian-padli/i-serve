import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { SQL } from 'bun';
import { activitySessionSchema } from '../../src/contracts/dto';
import { assertIsolatedTestDatabase } from '../../scripts/database/guard';
import { runMigrations } from '../../scripts/database/migrate';
import { createProfile } from '../database/helpers';
import {
  createPublishedActivityFixture,
  type SealedActivityFixture,
} from '../activity/helpers/sealed-activity-fixture';

const BASE_URL = 'http://localhost:3000';
const originalDevUrl = process.env.DATABASE_URL;
const testUrl = process.env.TEST_DATABASE_URL;
if (!testUrl) throw new Error('TEST_DATABASE_URL is required');
if (!originalDevUrl) throw new Error('DATABASE_URL is required');
assertIsolatedTestDatabase(testUrl, originalDevUrl);
process.env.DATABASE_URL = testUrl;

const password = 'Correct-Horse-Battery-9';
const ANSWER_KEY_KEYS = [
  'referenceAnswer',
  'reference_answer',
  'expectedPoints',
  'expected_points',
  'sourceKey',
  'source_key',
  'answerKey',
  'answer_key',
  'rubric',
  'assessmentInstructions',
];

let sql: SQL;
let fixture: SealedActivityFixture;
let auth: typeof import('../../src/infrastructure/auth');
let sessionsRoute: typeof import('../../src/app/api/v1/sessions/route');
let sessionDetailRoute: typeof import('../../src/app/api/v1/sessions/[sessionSlug]/route');
let learningUnitsRoute: typeof import('../../src/app/api/v1/learning/units/route');
let learningScenarioRoute: typeof import('../../src/app/api/v1/learning/units/[unitSlug]/scenarios/[scenarioSlug]/route');
let scenarioReadinessRoute: typeof import('../../src/app/api/v1/units/[unitSlug]/scenarios/[scenarioSlug]/readiness/route');
let activityConfigRoute: typeof import('../../src/app/api/v1/units/[unitSlug]/scenarios/[scenarioSlug]/activities/[activityType]/route');
let questionsRoute: typeof import('../../src/app/api/v1/units/[unitSlug]/scenarios/[scenarioSlug]/activities/activity/questions/route');
let studentCookie = '';
let lecturerCookie = '';

function cookieHeader(response: Response): string {
  return response.headers
    .getSetCookie()
    .map((value) => value.split(';', 1)[0])
    .filter(Boolean)
    .join('; ');
}

async function provisionUserCookie(
  role: 'student' | 'lecturer',
  email: string,
): Promise<string> {
  const info = await createProfile(sql, role);
  const { hashPassword } = await import('better-auth/crypto');
  await sql`UPDATE app.users SET email = ${email} WHERE id = ${info.authUserId}`;
  await sql`
    INSERT INTO app.accounts
      ("id", "accountId", "providerId", "userId", "password",
       "createdAt", "updatedAt")
    VALUES (
      ${`acc_${crypto.randomUUID()}`}, ${info.authUserId}, 'credential',
      ${info.authUserId}, ${await hashPassword(password)}, now(), now()
    )
  `;
  const res = await auth.getAuth().api.signInEmail({
    body: { email, password },
    asResponse: true,
  });
  expect(res.status).toBe(200);
  return cookieHeader(res);
}

function collectKeys(value: unknown, keys: Set<string>): void {
  if (Array.isArray(value)) {
    for (const item of value) collectKeys(item, keys);
    return;
  }
  if (value && typeof value === 'object') {
    for (const [key, entry] of Object.entries(value)) {
      keys.add(key);
      collectKeys(entry, keys);
    }
  }
}

function expectNoAnswerKey(payload: unknown, rawBody: string): void {
  const keys = new Set<string>();
  collectKeys(payload, keys);
  for (const forbidden of ANSWER_KEY_KEYS) {
    expect(keys.has(forbidden)).toBe(false);
  }
  expect(rawBody).not.toContain('Synthetic reference answer');
  expect(rawBody).not.toContain('synthetic question audio');
}

function request(path: string, cookie?: string): Request {
  return new Request(`${BASE_URL}${path}`, {
    headers: cookie ? { cookie } : undefined,
  });
}

beforeAll(async () => {
  sql = new SQL(testUrl, { max: 2 });
  await sql`DROP SCHEMA IF EXISTS app CASCADE`;
  await sql`DROP SCHEMA IF EXISTS drizzle CASCADE`;
  await sql`DROP SCHEMA IF EXISTS pgboss CASCADE`;
  await runMigrations(testUrl);
  auth = await import('../../src/infrastructure/auth');
  sessionsRoute = await import('../../src/app/api/v1/sessions/route');
  sessionDetailRoute =
    await import('../../src/app/api/v1/sessions/[sessionSlug]/route');
  learningUnitsRoute =
    await import('../../src/app/api/v1/learning/units/route');
  learningScenarioRoute =
    await import('../../src/app/api/v1/learning/units/[unitSlug]/scenarios/[scenarioSlug]/route');
  scenarioReadinessRoute =
    await import('../../src/app/api/v1/units/[unitSlug]/scenarios/[scenarioSlug]/readiness/route');
  activityConfigRoute =
    await import('../../src/app/api/v1/units/[unitSlug]/scenarios/[scenarioSlug]/activities/[activityType]/route');
  questionsRoute =
    await import('../../src/app/api/v1/units/[unitSlug]/scenarios/[scenarioSlug]/activities/activity/questions/route');
  const suffix = Date.now().toString(36);
  studentCookie = await provisionUserCookie(
    'student',
    `confidentiality.student.${suffix}@example.test`,
  );
  lecturerCookie = await provisionUserCookie(
    'lecturer',
    `confidentiality.lecturer.${suffix}@example.test`,
  );
  const lecturer = await createProfile(sql, 'lecturer');
  fixture = await createPublishedActivityFixture(sql, {
    questionCount: 7,
    showQuestionText: false,
    lecturerProfileId: lecturer.profileId,
  });
}, 30_000);

afterAll(async () => {
  await auth.closeAuth();
  await sql.close();
  process.env.DATABASE_URL = originalDevUrl;
});

describe('student answer-key confidentiality', () => {
  test('public catalog and scenario projections never expose answer keys', async () => {
    const anonymous = await learningUnitsRoute.GET(
      request('/api/v1/learning/units'),
    );
    expect(anonymous.status).toBe(401);

    const units = await learningUnitsRoute.GET(
      request('/api/v1/learning/units', studentCookie),
    );
    expect(units.status).toBe(200);
    const unitsBody = await units.text();
    expectNoAnswerKey(JSON.parse(unitsBody), unitsBody);

    const scenario = await learningScenarioRoute.GET(
      request(
        `/api/v1/learning/units/${fixture.unitSlug}/scenarios/${fixture.scenarioSlug}`,
        studentCookie,
      ),
      {
        params: Promise.resolve({
          unitSlug: fixture.unitSlug,
          scenarioSlug: fixture.scenarioSlug,
        }),
      },
    );
    expect(scenario.status).toBe(200);
    const scenarioBody = await scenario.text();
    const scenarioDto = JSON.parse(scenarioBody);
    expectNoAnswerKey(scenarioDto, scenarioBody);
    // The scenario context keeps only the public projection.
    expect(JSON.stringify(scenarioDto.context)).not.toContain('facts');
  });

  test('session responses hide question text and assessment references before submission', async () => {
    const created = await sessionsRoute.POST(
      new Request(`${BASE_URL}/api/v1/sessions`, {
        method: 'POST',
        headers: {
          origin: BASE_URL,
          cookie: studentCookie,
          'content-type': 'application/json',
          'idempotency-key': `confidentiality-${crypto.randomUUID()}`,
        },
        body: JSON.stringify({
          unitSlug: fixture.unitSlug,
          scenarioSlug: fixture.scenarioSlug,
          activityType: 'activity',
        }),
      }),
    );
    expect(created.status).toBe(201);
    const createdBody = await created.text();
    const session = activitySessionSchema.parse(JSON.parse(createdBody));
    expectNoAnswerKey(session, createdBody);
    for (const slot of session.progress.questions) {
      expect(slot.questionText).toBeNull();
      // B04 exposes the pinned category and modality so the Student can render
      // the right interaction, but never the assessor-facing answer key.
      expect(slot.questionType).toBeNull();
      expect(slot.answerType).toBe('audio');
      expect(slot.acceptedValue).toBeNull();
      expect(slot).not.toHaveProperty('referenceAnswer');
      expect(slot).not.toHaveProperty('expectedPoints');
      expect(slot).not.toHaveProperty('maxPoints');
      expect(slot).not.toHaveProperty('sourceKey');
    }

    const detail = await sessionDetailRoute.GET(
      request(
        `/api/v1/sessions/${session.summary.status.sessionSlug}`,
        studentCookie,
      ),
      {
        params: Promise.resolve({
          sessionSlug: session.summary.status.sessionSlug,
        }),
      },
    );
    expect(detail.status).toBe(200);
    const detailBody = await detail.text();
    const detailSession = activitySessionSchema.parse(JSON.parse(detailBody));
    expectNoAnswerKey(detailSession, detailBody);
    for (const slot of detailSession.progress.questions) {
      expect(slot.questionText).toBeNull();
    }
  });

  test('student and anonymous callers cannot read or mutate the Lecturer question bank', async () => {
    const paths = {
      activity: `/api/v1/units/${fixture.unitSlug}/scenarios/${fixture.scenarioSlug}/activities/activity`,
      questions: `/api/v1/units/${fixture.unitSlug}/scenarios/${fixture.scenarioSlug}/activities/activity/questions`,
      readiness: `/api/v1/units/${fixture.unitSlug}/scenarios/${fixture.scenarioSlug}/readiness`,
    };
    const params = Promise.resolve({
      unitSlug: fixture.unitSlug,
      scenarioSlug: fixture.scenarioSlug,
      activityType: 'activity',
    });
    const scenarioParams = Promise.resolve({
      unitSlug: fixture.unitSlug,
      scenarioSlug: fixture.scenarioSlug,
    });

    const anonymousReadiness = await scenarioReadinessRoute.GET(
      request(paths.readiness),
      { params: scenarioParams },
    );
    expect(anonymousReadiness.status).toBe(401);

    const studentReadiness = await scenarioReadinessRoute.GET(
      request(paths.readiness, studentCookie),
      { params: scenarioParams },
    );
    expect(studentReadiness.status).toBe(403);
    const studentReadinessBody = await studentReadiness.text();
    expectNoAnswerKey(JSON.parse(studentReadinessBody), studentReadinessBody);

    const studentConfig = await activityConfigRoute.GET(
      request(paths.activity, studentCookie),
      { params },
    );
    expect(studentConfig.status).toBe(403);

    const studentQuestions = await questionsRoute.GET(
      request(paths.questions, studentCookie),
      { params: scenarioParams },
    );
    expect(studentQuestions.status).toBe(403);

    const studentCreate = await questionsRoute.POST(
      new Request(`${BASE_URL}${paths.questions}`, {
        method: 'POST',
        headers: {
          origin: BASE_URL,
          cookie: studentCookie,
          'if-match': '"stale"',
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          questionText: 'Student-authored question?',
          questionType: 'short_answer',
          sourceKey: null,
          referenceAnswer: 'Injected.',
          expectedPoints: ['injected'],
          eligible: true,
          position: 99,
          audioAssetId: null,
        }),
      }),
      { params: scenarioParams },
    );
    expect(studentCreate.status).toBe(403);

    const anonymousCreate = await questionsRoute.POST(
      new Request(`${BASE_URL}${paths.questions}`, {
        method: 'POST',
        headers: {
          origin: BASE_URL,
          'content-type': 'application/json',
        },
        body: JSON.stringify({}),
      }),
      { params: scenarioParams },
    );
    expect(anonymousCreate.status).toBe(401);

    // Lecturers keep authorized access to the bank projection.
    const lecturerQuestions = await questionsRoute.GET(
      request(paths.questions, lecturerCookie),
      { params: scenarioParams },
    );
    expect(lecturerQuestions.status).toBe(200);
  });
});
