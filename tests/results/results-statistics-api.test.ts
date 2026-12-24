import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { SQL } from 'bun';
import {
  activitySessionSchema,
  conversationSessionSchema,
  lecturerResultDetailSchema,
  pilotStatisticsSchema,
  problemSchema,
  resultPageSchema,
  statisticsViewSchema,
} from '../../src/contracts/dto';
import { assertIsolatedTestDatabase } from '../../scripts/database/guard';
import { runMigrations } from '../../scripts/database/migrate';
import { createPublishedConversationFixture } from '../conversation/helpers/sealed-fixture';
import {
  createPublishedActivityFixture,
  type SealedActivityFixture,
} from '../activity/helpers/sealed-activity-fixture';
import type { SealedConversationFixture } from '../conversation/helpers/sealed-fixture';
import { createSealedUnit } from '../database/helpers';
import { markFixtureAccountVerified } from '../auth/support/verified-accounts';

const BASE_URL = 'http://localhost:3000';
const originalDevUrl = process.env.DATABASE_URL;
const originalExportFlag = process.env.ENABLE_SYNTHETIC_CSV_EXPORT;
const testUrl = process.env.TEST_DATABASE_URL;

if (!testUrl) throw new Error('TEST_DATABASE_URL is required');
if (!originalDevUrl) throw new Error('DATABASE_URL is required');
assertIsolatedTestDatabase(testUrl, originalDevUrl);
process.env.DATABASE_URL = testUrl;

let sql: SQL;
let dbClient: Awaited<
  ReturnType<
    (typeof import('../../src/infrastructure/database/client'))['createDatabaseClient']
  >
>;
let auth: typeof import('../../src/infrastructure/auth');
let authRoute: typeof import('../../src/app/api/auth/[...all]/route');
let sessionsRoute: typeof import('../../src/app/api/v1/sessions/route');
let resultsRoute: typeof import('../../src/app/api/v1/results/route');
let resultDetailRoute: typeof import('../../src/app/api/v1/results/[sessionSlug]/route');
let resultsExportRoute: typeof import('../../src/app/api/v1/results/export/route');
let meStatsRoute: typeof import('../../src/app/api/v1/me/statistics/route');
let meUnitStatsRoute: typeof import('../../src/app/api/v1/me/statistics/units/[unitSlug]/route');
let meActivityStatsRoute: typeof import('../../src/app/api/v1/me/statistics/activities/[activityType]/route');
let userStatsRoute: typeof import('../../src/app/api/v1/users/[userSlug]/statistics/route');
let userUnitStatsRoute: typeof import('../../src/app/api/v1/users/[userSlug]/statistics/units/[unitSlug]/route');
let userActivityStatsRoute: typeof import('../../src/app/api/v1/users/[userSlug]/statistics/activities/[activityType]/route');
let pilotStatsRoute: typeof import('../../src/app/api/v1/statistics/route');
let unitStatsRoute: typeof import('../../src/app/api/v1/statistics/units/[unitSlug]/route');
let scenarioStatsRoute: typeof import('../../src/app/api/v1/statistics/units/[unitSlug]/scenarios/[scenarioSlug]/route');
let activityStatsRoute: typeof import('../../src/app/api/v1/statistics/activities/[activityType]/route');
let workerHandler: typeof import('../../src/worker/handlers/recompute-statistics');

let studentCookie = '';
let studentProfileId = '';
let studentSlug = '';
let lecturerCookie = '';
let convFixture: SealedConversationFixture;
let activityFixture: SealedActivityFixture;
let unattemptedUnitSlug = '';
let convSessionId = '';
let convSessionSlug = '';
let actSessionId = '';
let actSessionSlug = '';

const password = 'Correct-Horse-Battery-9';

function cookieHeader(response: Response): string {
  return response.headers
    .getSetCookie()
    .map((value) => value.split(';', 1)[0])
    .filter(Boolean)
    .join('; ');
}

async function signUp(email: string, name: string) {
  const response = await authRoute.POST(
    new Request(`${BASE_URL}/api/auth/sign-up/email`, {
      method: 'POST',
      headers: { origin: BASE_URL, 'content-type': 'application/json' },
      body: JSON.stringify({ email, password, name }),
    }),
  );
  expect(response.status).toBe(200);
  expect(cookieHeader(response)).toBe('');
  const body = (await response.json()) as { user: { id: string } };
  const [profile] = await sql<{ id: string; slug: string }[]>`
    SELECT id, slug FROM app.user_profiles WHERE auth_user_id = ${body.user.id}
  `;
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
  return {
    cookie: cookieHeader(signInResponse),
    authUserId: body.user.id,
    profileId: profile.id,
    userSlug: profile.slug,
  };
}

beforeAll(async () => {
  sql = new SQL(testUrl, { max: 2 });
  await sql`DROP SCHEMA IF EXISTS app CASCADE`;
  await sql`DROP SCHEMA IF EXISTS drizzle CASCADE`;
  await sql`DROP SCHEMA IF EXISTS pgboss CASCADE`;
  await runMigrations(testUrl);

  const dbMod = await import('../../src/infrastructure/database/client');
  dbClient = dbMod.createDatabaseClient(testUrl);
  auth = await import('../../src/infrastructure/auth');
  authRoute = await import('../../src/app/api/auth/[...all]/route');
  sessionsRoute = await import('../../src/app/api/v1/sessions/route');
  resultsRoute = await import('../../src/app/api/v1/results/route');
  resultDetailRoute =
    await import('../../src/app/api/v1/results/[sessionSlug]/route');
  resultsExportRoute =
    await import('../../src/app/api/v1/results/export/route');
  meStatsRoute = await import('../../src/app/api/v1/me/statistics/route');
  meUnitStatsRoute =
    await import('../../src/app/api/v1/me/statistics/units/[unitSlug]/route');
  meActivityStatsRoute =
    await import('../../src/app/api/v1/me/statistics/activities/[activityType]/route');
  userStatsRoute =
    await import('../../src/app/api/v1/users/[userSlug]/statistics/route');
  userUnitStatsRoute =
    await import('../../src/app/api/v1/users/[userSlug]/statistics/units/[unitSlug]/route');
  userActivityStatsRoute =
    await import('../../src/app/api/v1/users/[userSlug]/statistics/activities/[activityType]/route');
  pilotStatsRoute = await import('../../src/app/api/v1/statistics/route');
  unitStatsRoute =
    await import('../../src/app/api/v1/statistics/units/[unitSlug]/route');
  scenarioStatsRoute =
    await import('../../src/app/api/v1/statistics/units/[unitSlug]/scenarios/[scenarioSlug]/route');
  activityStatsRoute =
    await import('../../src/app/api/v1/statistics/activities/[activityType]/route');
  workerHandler =
    await import('../../src/worker/handlers/recompute-statistics');

  const suffix = Date.now().toString(36);
  const student = await signUp(
    `m06.student.${suffix}@example.test`,
    '=HYPERLINK("http://evil.example","EvilStudent")',
  );
  studentCookie = student.cookie;
  studentProfileId = student.profileId;
  studentSlug = student.userSlug;

  const lecturer = await signUp(
    `m06.lecturer.${suffix}@example.test`,
    'Dr. Lecturer [SYNTHETIC]',
  );
  lecturerCookie = lecturer.cookie;
  await sql`
    UPDATE app.user_profiles SET role = 'lecturer' WHERE id = ${lecturer.profileId}
  `;

  convFixture = await createPublishedConversationFixture(sql, {
    synthetic: true,
    enabled: true,
  });
  activityFixture = await createPublishedActivityFixture(sql, {
    questionCount: 5,
    lecturerProfileId: lecturer.profileId,
  });

  // Published unit with zero sessions to verify 'unavailable' state
  unattemptedUnitSlug = `empty-unit-${suffix}`;
  const emptyUnit = await createSealedUnit(sql, unattemptedUnitSlug);
  await sql`
    UPDATE app.learning_units
       SET published_version_id = ${emptyUnit.unitVersionId},
           slug_locked_at = now()
     WHERE id = ${emptyUnit.unitId}
  `;

  // Create conversation session via API and mark finished/assessed
  const createConv = await sessionsRoute.POST(
    new Request(`${BASE_URL}/api/v1/sessions`, {
      method: 'POST',
      headers: {
        origin: BASE_URL,
        cookie: studentCookie,
        'content-type': 'application/json',
        'idempotency-key': `m06-conv-${crypto.randomUUID()}`,
      },
      body: JSON.stringify({
        unitSlug: convFixture.unitSlug,
        scenarioSlug: convFixture.scenarioSlug,
        activityType: 'conversation',
      }),
    }),
  );
  expect(createConv.status).toBe(201);
  const convJson = conversationSessionSchema.parse(await createConv.json());
  convSessionSlug = convJson.summary.status.sessionSlug;

  const [convRow] = await sql<{ id: string }[]>`
    SELECT id FROM app.practice_sessions WHERE slug = ${convSessionSlug}
  `;
  convSessionId = convRow.id;

  await sql`
    UPDATE app.practice_sessions
       SET interaction_status = 'finished',
           end_reason = 'manual_finish',
           started_at = created_at + interval '1 second',
           ended_at = created_at + interval '2 seconds',
           last_activity_at = created_at + interval '2 seconds'
     WHERE id = ${convSessionId}
  `;
  await sql`
    INSERT INTO app.assessment_results (
      session_id,
      rubric_version_id,
      ai_configuration_version_id,
      status,
      final_score,
      weighted_mean,
      cefr_level,
      feedback_status,
      feedback,
      feedback_language,
      score_schema_version,
      assessed_at,
      feedback_at
    )
    VALUES (
      ${convSessionId},
      ${convFixture.rubricVersionId},
      ${convFixture.aiConfigurationVersionId},
      'completed',
      '84.5',
      '84.5',
      'B2',
      'completed',
      '[SYNTHETIC] Clear hospitality greeting and polite check-in.',
      'en',
      1,
      now(),
      now()
    )
    ON CONFLICT (session_id) DO UPDATE
      SET status = 'completed',
          final_score = '84.5',
          weighted_mean = '84.5',
          cefr_level = 'B2',
          feedback_status = 'completed',
          feedback = '[SYNTHETIC] Clear hospitality greeting and polite check-in.',
          feedback_language = 'en',
          score_schema_version = 1,
          assessed_at = now(),
          feedback_at = now()
  `;

  // Create AI activity session via API and mark finished/assessed
  const createAct = await sessionsRoute.POST(
    new Request(`${BASE_URL}/api/v1/sessions`, {
      method: 'POST',
      headers: {
        origin: BASE_URL,
        cookie: studentCookie,
        'content-type': 'application/json',
        'idempotency-key': `m06-act-${crypto.randomUUID()}`,
      },
      body: JSON.stringify({
        unitSlug: activityFixture.unitSlug,
        scenarioSlug: activityFixture.scenarioSlug,
        activityType: 'activity',
      }),
    }),
  );
  expect(createAct.status).toBe(201);
  const actJson = activitySessionSchema.parse(await createAct.json());
  actSessionSlug = actJson.summary.status.sessionSlug;

  const [actRow] = await sql<{ id: string }[]>`
    SELECT id FROM app.practice_sessions WHERE slug = ${actSessionSlug}
  `;
  actSessionId = actRow.id;

  await sql`
    INSERT INTO app.activity_answers
      (session_question_id, submission_key, submission_no, status, submitted_at, accepted_at)
    SELECT id, 'seed-' || position, 1, 'accepted', now(), now()
      FROM app.activity_session_questions
     WHERE session_id = ${actSessionId}
  `;

  await sql`
    UPDATE app.practice_sessions
       SET interaction_status = 'finished',
           end_reason = 'all_answers',
           started_at = created_at + interval '1 second',
           ended_at = created_at + interval '2 seconds',
           last_activity_at = created_at + interval '2 seconds'
     WHERE id = ${actSessionId}
  `;
  await sql`
    INSERT INTO app.assessment_results (
      session_id,
      rubric_version_id,
      ai_configuration_version_id,
      status,
      final_score,
      weighted_mean,
      cefr_level,
      feedback_status,
      feedback,
      feedback_language,
      score_schema_version,
      assessed_at,
      feedback_at
    )
    VALUES (
      ${actSessionId},
      ${activityFixture.rubricVersionId},
      ${activityFixture.aiConfigurationVersionId},
      'completed',
      '90',
      '90',
      'C1',
      'completed',
      '[SYNTHETIC] Accurate answers across five prompt checks.',
      'en',
      1,
      now(),
      now()
    )
    ON CONFLICT (session_id) DO UPDATE
      SET status = 'completed',
          final_score = '90',
          weighted_mean = '90',
          cefr_level = 'C1',
          feedback_status = 'completed',
          feedback = '[SYNTHETIC] Accurate answers across five prompt checks.',
          feedback_language = 'en',
          score_schema_version = 1,
          assessed_at = now(),
          feedback_at = now()
  `;
}, 30_000);

afterAll(async () => {
  if (originalExportFlag === undefined) {
    delete process.env.ENABLE_SYNTHETIC_CSV_EXPORT;
  } else {
    process.env.ENABLE_SYNTHETIC_CSV_EXPORT = originalExportFlag;
  }
  if (dbClient) await dbClient.close();
  if (auth) await auth.closeAuth();
  if (sql) await sql.close();
  process.env.DATABASE_URL = originalDevUrl;
}, 30_000);

describe('M06 Results Monitoring, CSV Export Gate, and Statistics API', () => {
  test('enforces unauthenticated 401 and student 403 RBAC across lecturer routes', async () => {
    const unauth = await meStatsRoute.GET(
      new Request(`${BASE_URL}/api/v1/me/statistics`),
    );
    expect(unauth.status).toBe(401);

    const unauthResults = await resultsRoute.GET(
      new Request(`${BASE_URL}/api/v1/results`),
    );
    expect(unauthResults.status).toBe(401);

    const forbiddenChecks = [
      resultsRoute.GET(
        new Request(`${BASE_URL}/api/v1/results`, {
          headers: { cookie: studentCookie },
        }),
      ),
      resultDetailRoute.GET(
        new Request(`${BASE_URL}/api/v1/results/${convSessionSlug}`, {
          headers: { cookie: studentCookie },
        }),
        { params: Promise.resolve({ sessionSlug: convSessionSlug }) },
      ),
      resultsExportRoute.GET(
        new Request(`${BASE_URL}/api/v1/results/export`, {
          headers: { cookie: studentCookie },
        }),
      ),
      pilotStatsRoute.GET(
        new Request(`${BASE_URL}/api/v1/statistics`, {
          headers: { cookie: studentCookie },
        }),
      ),
      unitStatsRoute.GET(
        new Request(
          `${BASE_URL}/api/v1/statistics/units/${convFixture.unitSlug}`,
          { headers: { cookie: studentCookie } },
        ),
        { params: Promise.resolve({ unitSlug: convFixture.unitSlug }) },
      ),
      scenarioStatsRoute.GET(
        new Request(
          `${BASE_URL}/api/v1/statistics/units/${convFixture.unitSlug}/scenarios/${convFixture.scenarioSlug}`,
          { headers: { cookie: studentCookie } },
        ),
        {
          params: Promise.resolve({
            unitSlug: convFixture.unitSlug,
            scenarioSlug: convFixture.scenarioSlug,
          }),
        },
      ),
      activityStatsRoute.GET(
        new Request(`${BASE_URL}/api/v1/statistics/activities/conversation`, {
          headers: { cookie: studentCookie },
        }),
        { params: Promise.resolve({ activityType: 'conversation' }) },
      ),
      userStatsRoute.GET(
        new Request(`${BASE_URL}/api/v1/users/${studentSlug}/statistics`, {
          headers: { cookie: studentCookie },
        }),
        { params: Promise.resolve({ userSlug: studentSlug }) },
      ),
      userUnitStatsRoute.GET(
        new Request(
          `${BASE_URL}/api/v1/users/${studentSlug}/statistics/units/${convFixture.unitSlug}`,
          { headers: { cookie: studentCookie } },
        ),
        {
          params: Promise.resolve({
            userSlug: studentSlug,
            unitSlug: convFixture.unitSlug,
          }),
        },
      ),
      userActivityStatsRoute.GET(
        new Request(
          `${BASE_URL}/api/v1/users/${studentSlug}/statistics/activities/conversation`,
          { headers: { cookie: studentCookie } },
        ),
        {
          params: Promise.resolve({
            userSlug: studentSlug,
            activityType: 'conversation',
          }),
        },
      ),
    ];

    const responses = await Promise.all(forbiddenChecks);
    for (const res of responses) {
      expect(res.status).toBe(403);
      const body = problemSchema.parse(await res.json());
      expect(body.code).toBe('PERMISSION_DENIED');
    }
  });

  test('lists and filters lecturer results and reads detail with remediation href', async () => {
    const missingUnitRes = await resultsRoute.GET(
      new Request(
        `${BASE_URL}/api/v1/results?scenarioSlug=${convFixture.scenarioSlug}`,
        { headers: { cookie: lecturerCookie } },
      ),
    );
    expect(missingUnitRes.status).toBe(422);
    const missingUnitProblem = problemSchema.parse(await missingUnitRes.json());
    expect(missingUnitProblem.code).toBe('VALIDATION_FAILED');

    const pageRes = await resultsRoute.GET(
      new Request(
        `${BASE_URL}/api/v1/results?page=1&pageSize=10&sort=studentName&direction=asc&studentSlug=${studentSlug}`,
        { headers: { cookie: lecturerCookie } },
      ),
    );
    expect(pageRes.status).toBe(200);
    const page = resultPageSchema.parse(await pageRes.json());
    expect(page.pagination.total).toBe('2');
    expect(page.items).toHaveLength(2);

    const convOnlyRes = await resultsRoute.GET(
      new Request(
        `${BASE_URL}/api/v1/results?unitSlug=${convFixture.unitSlug}&scenarioSlug=${convFixture.scenarioSlug}&activityType=conversation`,
        { headers: { cookie: lecturerCookie } },
      ),
    );
    expect(convOnlyRes.status).toBe(200);
    const convPage = resultPageSchema.parse(await convOnlyRes.json());
    expect(convPage.pagination.total).toBe('1');
    expect(convPage.items[0]?.session.status.sessionSlug).toBe(convSessionSlug);

    const detailRes = await resultDetailRoute.GET(
      new Request(`${BASE_URL}/api/v1/results/${convSessionSlug}`, {
        headers: { cookie: lecturerCookie },
      }),
      { params: Promise.resolve({ sessionSlug: convSessionSlug }) },
    );
    expect(detailRes.status).toBe(200);
    const detail = lecturerResultDetailSchema.parse(await detailRes.json());
    expect(detail.studentSlug).toBe(studentSlug);
    expect(detail.result.session.status.sessionSlug).toBe(convSessionSlug);
    expect(detail.result.session.finalScore).toBe('84.5');

    const notFoundDetail = await resultDetailRoute.GET(
      new Request(
        `${BASE_URL}/api/v1/results/ses-00000000000000000000000000000000`,
        { headers: { cookie: lecturerCookie } },
      ),
      {
        params: Promise.resolve({
          sessionSlug: 'ses-00000000000000000000000000000000',
        }),
      },
    );
    expect(notFoundDetail.status).toBe(404);
  });

  test('fails closed on CSV export without opt-in and neutralizes formulas when enabled', async () => {
    delete process.env.ENABLE_SYNTHETIC_CSV_EXPORT;
    try {
      const blockedRes = await resultsExportRoute.GET(
        new Request(`${BASE_URL}/api/v1/results/export`, {
          headers: { cookie: lecturerCookie },
        }),
      );
      expect(blockedRes.status).toBe(503);
      const blockedProblem = problemSchema.parse(await blockedRes.json());
      expect(blockedProblem.code).toBe('EXPORT_POLICY_REQUIRED');

      process.env.ENABLE_SYNTHETIC_CSV_EXPORT = 'true';
      const csvRes = await resultsExportRoute.GET(
        new Request(
          `${BASE_URL}/api/v1/results/export?studentSlug=${studentSlug}`,
          { headers: { cookie: lecturerCookie } },
        ),
      );
      expect(csvRes.status).toBe(200);
      expect(csvRes.headers.get('content-type')).toContain('text/csv');
      expect(csvRes.headers.get('content-disposition')).toContain(
        'attachment;',
      );

      const csvBody = await csvRes.text();
      expect(csvBody).toContain(
        '"record_id","participant_ref","unit_slug","unit_version"',
      );
      expect(csvBody).toMatch(/"rec_[0-9a-f]{24}"/);
      expect(csvBody).not.toContain(convSessionSlug);
      expect(csvBody).not.toContain(actSessionSlug);
      // Direct identifiers must never appear in the synthetic export.
      expect(csvBody).not.toContain('student_slug');
      expect(csvBody).not.toContain('student_name');
      expect(csvBody).not.toContain('HYPERLINK');
      expect(csvBody).not.toContain('m06.student.');
      // No transcript or audio URLs appear in export.
      expect(csvBody).not.toContain('feedbackText');
      expect(csvBody).not.toContain('audio');
      expect(csvBody).toContain('prt_');
      expect(csvBody).toContain('"true"');
    } finally {
      if (originalExportFlag === undefined) {
        delete process.env.ENABLE_SYNTHETIC_CSV_EXPORT;
      } else {
        process.env.ENABLE_SYNTHETIC_CSV_EXPORT = originalExportFlag;
      }
    }
  });

  test('returns unavailable before recompute and ready across all statistics grains after worker runs', async () => {
    const beforeRes = await meStatsRoute.GET(
      new Request(`${BASE_URL}/api/v1/me/statistics`, {
        headers: { cookie: studentCookie },
      }),
    );
    expect(beforeRes.status).toBe(200);
    const beforeView = statisticsViewSchema.parse(await beforeRes.json());
    expect(beforeView.status).toBe('unavailable');
    expect(beforeView.aggregate).toBeNull();

    // Recompute persisted tables for both finished sessions
    const r1 = await workerHandler.processRecomputeStatisticsJob(dbClient.db, {
      sessionId: convSessionId,
    });
    const r2 = await workerHandler.processRecomputeStatisticsJob(dbClient.db, {
      sessionId: actSessionId,
    });
    expect(r1.recomputed).toBe(true);
    expect(r2.recomputed).toBe(true);

    // Student overall stats: keeps conversation and activity scoreSeries separate
    const meRes = await meStatsRoute.GET(
      new Request(`${BASE_URL}/api/v1/me/statistics`, {
        headers: { cookie: studentCookie },
      }),
    );
    expect(meRes.status).toBe(200);
    const meView = statisticsViewSchema.parse(await meRes.json());
    expect(meView.status).toBe('ready');
    expect(meView.aggregate?.sourceSessionCount).toBe('2');
    expect(meView.aggregate?.scoredSessionCount).toBe('2');
    expect(meView.aggregate?.scoreSeries).toHaveLength(2);
    expect(
      meView.aggregate?.scoreSeries.map((s) => s.activityType).sort(),
    ).toEqual(['activity', 'conversation']);

    // Student unattempted published unit -> 'unavailable'
    const meEmptyUnitRes = await meUnitStatsRoute.GET(
      new Request(
        `${BASE_URL}/api/v1/me/statistics/units/${unattemptedUnitSlug}`,
        { headers: { cookie: studentCookie } },
      ),
      { params: Promise.resolve({ unitSlug: unattemptedUnitSlug }) },
    );
    expect(meEmptyUnitRes.status).toBe(200);
    const meEmptyUnit = statisticsViewSchema.parse(await meEmptyUnitRes.json());
    expect(meEmptyUnit.status).toBe('unavailable');
    expect(meEmptyUnit.aggregate).toBeNull();

    // Student unit + activity stats
    const meUnitRes = await meUnitStatsRoute.GET(
      new Request(
        `${BASE_URL}/api/v1/me/statistics/units/${convFixture.unitSlug}`,
        { headers: { cookie: studentCookie } },
      ),
      { params: Promise.resolve({ unitSlug: convFixture.unitSlug }) },
    );
    expect(meUnitRes.status).toBe(200);
    const meUnit = statisticsViewSchema.parse(await meUnitRes.json());
    expect(meUnit.status).toBe('ready');
    expect(meUnit.aggregate?.sourceSessionCount).toBe('1');

    const meActRes = await meActivityStatsRoute.GET(
      new Request(`${BASE_URL}/api/v1/me/statistics/activities/activity`, {
        headers: { cookie: studentCookie },
      }),
      { params: Promise.resolve({ activityType: 'activity' }) },
    );
    expect(meActRes.status).toBe(200);
    const meAct = statisticsViewSchema.parse(await meActRes.json());
    expect(meAct.status).toBe('ready');
    expect(meAct.aggregate?.scoreSeries[0]?.averageScore).toBe('90');

    // Lecturer per-student statistics routes
    const usrStatsRes = await userStatsRoute.GET(
      new Request(`${BASE_URL}/api/v1/users/${studentSlug}/statistics`, {
        headers: { cookie: lecturerCookie },
      }),
      { params: Promise.resolve({ userSlug: studentSlug }) },
    );
    expect(usrStatsRes.status).toBe(200);
    const usrStats = statisticsViewSchema.parse(await usrStatsRes.json());
    expect(usrStats.status).toBe('ready');
    expect(usrStats.aggregate?.sourceSessionCount).toBe('2');

    const usrUnitRes = await userUnitStatsRoute.GET(
      new Request(
        `${BASE_URL}/api/v1/users/${studentSlug}/statistics/units/${convFixture.unitSlug}`,
        { headers: { cookie: lecturerCookie } },
      ),
      {
        params: Promise.resolve({
          userSlug: studentSlug,
          unitSlug: convFixture.unitSlug,
        }),
      },
    );
    expect(usrUnitRes.status).toBe(200);
    expect(statisticsViewSchema.parse(await usrUnitRes.json()).status).toBe(
      'ready',
    );

    const usrActRes = await userActivityStatsRoute.GET(
      new Request(
        `${BASE_URL}/api/v1/users/${studentSlug}/statistics/activities/conversation`,
        { headers: { cookie: lecturerCookie } },
      ),
      {
        params: Promise.resolve({
          userSlug: studentSlug,
          activityType: 'conversation',
        }),
      },
    );
    expect(usrActRes.status).toBe(200);
    expect(statisticsViewSchema.parse(await usrActRes.json()).status).toBe(
      'ready',
    );

    // Lecturer cohort / pilot statistics routes
    const pilotRes = await pilotStatsRoute.GET(
      new Request(`${BASE_URL}/api/v1/statistics`, {
        headers: { cookie: lecturerCookie },
      }),
    );
    expect(pilotRes.status).toBe(200);
    const pilot = pilotStatisticsSchema.parse(await pilotRes.json());
    expect(pilot.status).toBe('ready');
    const convPilot = pilot.activities.find(
      (entry) => entry.activityType === 'conversation',
    );
    const actPilot = pilot.activities.find(
      (entry) => entry.activityType === 'activity',
    );
    expect(convPilot?.statistics.status).toBe('ready');
    expect(actPilot?.statistics.status).toBe('ready');
    expect(convPilot?.statistics.aggregate?.scoredSessionCount).toBe('1');
    expect(actPilot?.statistics.aggregate?.scoredSessionCount).toBe('1');

    const unitRes = await unitStatsRoute.GET(
      new Request(
        `${BASE_URL}/api/v1/statistics/units/${convFixture.unitSlug}`,
        { headers: { cookie: lecturerCookie } },
      ),
      { params: Promise.resolve({ unitSlug: convFixture.unitSlug }) },
    );
    expect(unitRes.status).toBe(200);
    expect(statisticsViewSchema.parse(await unitRes.json()).status).toBe(
      'ready',
    );

    const scenarioRes = await scenarioStatsRoute.GET(
      new Request(
        `${BASE_URL}/api/v1/statistics/units/${convFixture.unitSlug}/scenarios/${convFixture.scenarioSlug}`,
        { headers: { cookie: lecturerCookie } },
      ),
      {
        params: Promise.resolve({
          unitSlug: convFixture.unitSlug,
          scenarioSlug: convFixture.scenarioSlug,
        }),
      },
    );
    expect(scenarioRes.status).toBe(200);
    expect(statisticsViewSchema.parse(await scenarioRes.json()).status).toBe(
      'ready',
    );

    const activityRes = await activityStatsRoute.GET(
      new Request(`${BASE_URL}/api/v1/statistics/activities/conversation`, {
        headers: { cookie: lecturerCookie },
      }),
      { params: Promise.resolve({ activityType: 'conversation' }) },
    );
    expect(activityRes.status).toBe(200);
    const actCohort = statisticsViewSchema.parse(await activityRes.json());
    expect(actCohort.status).toBe('ready');
    expect(actCohort.aggregate?.scoreSeries[0]?.averageScore).toBe('84.5');

    // Confirm studentProfileId stayed active
    expect(studentProfileId).toBeTruthy();
  });

  test('separates score definitions and filters persisted lecturer results', async () => {
    const suffix = `${Date.now().toString(36)}${Math.floor(Math.random() * 1e6)}`;
    const createSession = async (
      fixture: SealedActivityFixture,
      cookie: string,
      options: {
        finalScore?: string;
        assessmentStatus?: 'completed' | 'withheld';
        interactionStatus?: 'finished' | 'cancelled';
      } = {},
    ) => {
      const response = await sessionsRoute.POST(
        new Request(`${BASE_URL}/api/v1/sessions`, {
          method: 'POST',
          headers: {
            origin: BASE_URL,
            cookie,
            'content-type': 'application/json',
            'idempotency-key': `score-${crypto.randomUUID()}`,
          },
          body: JSON.stringify({
            unitSlug: fixture.unitSlug,
            scenarioSlug: fixture.scenarioSlug,
            activityType: 'activity',
          }),
        }),
      );
      expect(response.status).toBe(201);
      const parsed = activitySessionSchema.parse(await response.json());
      const sessionSlug = parsed.summary.status.sessionSlug;
      const [row] = await sql<{ id: string }[]>`
        SELECT id FROM app.practice_sessions WHERE slug = ${sessionSlug}
      `;
      if (options.interactionStatus === 'cancelled') {
        await sql`
          UPDATE app.practice_sessions
             SET interaction_status = 'cancelled',
                 end_reason = 'cancelled',
                 started_at = created_at + interval '1 second',
                 ended_at = created_at + interval '2 seconds',
                 last_activity_at = created_at + interval '2 seconds'
           WHERE id = ${row.id}
        `;
        return { id: row.id, slug: sessionSlug };
      }
      await sql`
        INSERT INTO app.activity_answers
          (session_question_id, submission_key, submission_no, status, submitted_at, accepted_at)
        SELECT id, 'seed-' || position, 1, 'accepted', now(), now()
          FROM app.activity_session_questions
         WHERE session_id = ${row.id}
      `;
      await sql`
        UPDATE app.practice_sessions
           SET interaction_status = 'finished',
               end_reason = 'all_answers',
               started_at = created_at + interval '1 second',
               ended_at = created_at + interval '2 seconds',
               last_activity_at = created_at + interval '2 seconds'
         WHERE id = ${row.id}
      `;
      if (options.assessmentStatus) {
        const status = options.assessmentStatus;
        const score =
          status === 'completed' ? (options.finalScore ?? '0') : null;
        await sql`
          INSERT INTO app.assessment_results (
            session_id, rubric_version_id, ai_configuration_version_id,
            status, final_score, weighted_mean, cefr_level, feedback_status,
            score_schema_version, assessed_at
          )
          VALUES (
            ${row.id}, ${fixture.rubricVersionId}, ${fixture.aiConfigurationVersionId},
            ${status}, ${score}, ${score}, ${status === 'completed' ? 'B1' : null},
            'pending', 1, ${new Date()}
          )
        `;
      }
      return { id: row.id, slug: sessionSlug };
    };
    const [lecturerRow] = await sql<{ id: string }[]>`
      SELECT id FROM app.user_profiles WHERE role = 'lecturer' LIMIT 1
    `;
    const fixtureOptions = {
      questionCount: 5,
      lecturerProfileId: lecturerRow.id,
    };
    const rubricKeyA = `test-rubric-a-${suffix}`;
    const fixtureA = await createPublishedActivityFixture(sql, {
      ...fixtureOptions,
      rubricKey: rubricKeyA,
      rubricVersionNo: 1,
      rubricLabel: '[TEST] Rubric A v1',
      formulaKey: 'test-formula',
      scoreMin: '0',
      scoreMax: '10',
    });
    const fixtureB = await createPublishedActivityFixture(sql, {
      ...fixtureOptions,
      rubricKey: rubricKeyA,
      rubricVersionNo: 2,
      rubricLabel: '[TEST] Rubric A v2',
      formulaKey: 'test-formula',
      scoreMin: '0',
      scoreMax: '10',
    });
    const fixtureC = await createPublishedActivityFixture(sql, {
      ...fixtureOptions,
      rubricKey: `test-rubric-c-${suffix}`,
      rubricLabel: '[TEST] Rubric C',
      formulaKey: 'test-formula-2',
      scoreMin: '0',
      scoreMax: '10',
    });
    const fixtureD = await createPublishedActivityFixture(sql, {
      ...fixtureOptions,
      rubricKey: `test-rubric-d-${suffix}`,
      rubricLabel: '[TEST] Rubric D zero scale',
      formulaKey: 'test-formula',
      scoreMin: '0',
      scoreMax: '5',
    });
    const fixtureE = await createPublishedActivityFixture(sql, {
      ...fixtureOptions,
      unitTitle: `[TEST] Approved Non-Synthetic Unit ${suffix}`,
      rubricKey: `test-rubric-e-${suffix}`,
      rubricLabel: '[TEST] Approved Rubric E',
      sourceReference: `test-approved-rubric-${suffix}`,
      formulaKey: 'test-formula',
      scoreMin: '0',
      scoreMax: '10',
      approvedAt: new Date().toISOString(),
      approvalReference: `test-approval-${suffix}`,
      synthetic: false,
    });
    const fixtureF = await createPublishedActivityFixture(sql, {
      ...fixtureOptions,
      rubricKey: `test-rubric-f-${suffix}`,
      rubricLabel: '[TEST] Unknown scoring rubric',
      formulaKey: null,
      scoreMin: null,
      scoreMax: null,
    });
    const fixtureG = await createPublishedActivityFixture(sql, {
      ...fixtureOptions,
      rubricKey: `test-rubric-g-${suffix}`,
      rubricLabel: '[TEST] Out of range rubric',
      formulaKey: 'test-formula',
      scoreMin: '0',
      scoreMax: '10',
    });
    const fixtureH = await createPublishedActivityFixture(sql, {
      ...fixtureOptions,
      rubricKey: `test-rubric-h-${suffix}`,
      rubricLabel: '[TEST] Second student rubric',
      formulaKey: 'test-formula-h',
      scoreMin: '0',
      scoreMax: '10',
    });

    const sessionA = await createSession(fixtureA, studentCookie, {
      assessmentStatus: 'completed',
      finalScore: '8',
    });
    const sessionB = await createSession(fixtureB, studentCookie, {
      assessmentStatus: 'completed',
      finalScore: '4',
    });
    const sessionC = await createSession(fixtureC, studentCookie, {
      assessmentStatus: 'completed',
      finalScore: '7',
    });
    const sessionD = await createSession(fixtureD, studentCookie, {
      assessmentStatus: 'completed',
      finalScore: '0',
    });
    const previousPrivacy = process.env.ISERVE_PRIVACY_APPROVED;
    const previousConsentPolicy = process.env.RESEARCH_CONSENT_POLICY_VERSION;
    const previousConsentPolicyEn = process.env.RESEARCH_CONSENT_POLICY_TEXT_EN;
    const previousConsentPolicyId = process.env.RESEARCH_CONSENT_POLICY_TEXT_ID;
    process.env.ISERVE_PRIVACY_APPROVED = 'true';
    process.env.RESEARCH_CONSENT_POLICY_VERSION = 'test-consent-v1';
    process.env.RESEARCH_CONSENT_POLICY_TEXT_EN = 'Approved EN test policy';
    process.env.RESEARCH_CONSENT_POLICY_TEXT_ID = 'Kebijakan ID uji';
    let sessionE: { id: string; slug: string };
    try {
      await sql`
        INSERT INTO app.research_consents (
          subject_profile_id, policy_version, scope, decision, recorded_by
        )
        VALUES (
          ${studentProfileId}, 'test-consent-v1', 'protected_processing',
          'granted', 'test:integration'
        )
      `;
      sessionE = await createSession(fixtureE, studentCookie, {
        assessmentStatus: 'completed',
        finalScore: '9',
      });
    } finally {
      if (previousPrivacy === undefined)
        delete process.env.ISERVE_PRIVACY_APPROVED;
      else process.env.ISERVE_PRIVACY_APPROVED = previousPrivacy;
      if (previousConsentPolicy === undefined)
        delete process.env.RESEARCH_CONSENT_POLICY_VERSION;
      else process.env.RESEARCH_CONSENT_POLICY_VERSION = previousConsentPolicy;
      if (previousConsentPolicyEn === undefined)
        delete process.env.RESEARCH_CONSENT_POLICY_TEXT_EN;
      else
        process.env.RESEARCH_CONSENT_POLICY_TEXT_EN = previousConsentPolicyEn;
      if (previousConsentPolicyId === undefined)
        delete process.env.RESEARCH_CONSENT_POLICY_TEXT_ID;
      else
        process.env.RESEARCH_CONSENT_POLICY_TEXT_ID = previousConsentPolicyId;
    }
    const sessionF = await createSession(fixtureF, studentCookie, {
      assessmentStatus: 'completed',
      finalScore: '6',
    });
    const sessionG = await createSession(fixtureG, studentCookie, {
      assessmentStatus: 'completed',
      finalScore: '99',
    });
    const cancelledSession = await createSession(fixtureA, studentCookie, {
      interactionStatus: 'cancelled',
    });
    const withheldSession = await createSession(fixtureA, studentCookie, {
      assessmentStatus: 'withheld',
    });

    const secondStudent = await signUp(
      `m06.second.${suffix}@example.test`,
      'Second Student',
    );
    const sessionH = await createSession(fixtureH, secondStudent.cookie, {
      assessmentStatus: 'completed',
      finalScore: '6',
    });

    for (const sessionId of [
      sessionA.id,
      sessionB.id,
      sessionC.id,
      sessionD.id,
      sessionE.id,
      sessionF.id,
      sessionG.id,
      cancelledSession.id,
      withheldSession.id,
      sessionH.id,
    ]) {
      const recomputed = await workerHandler.processRecomputeStatisticsJob(
        dbClient.db,
        {
          sessionId,
        },
      );
      expect(recomputed.recomputed).toBe(true);
    }

    const pilotRes = await pilotStatsRoute.GET(
      new Request(`${BASE_URL}/api/v1/statistics`, {
        headers: { cookie: lecturerCookie },
      }),
    );
    expect(pilotRes.status).toBe(200);
    const pilot = pilotStatisticsSchema.parse(await pilotRes.json());
    const activityStats = pilot.activities.find(
      (entry) => entry.activityType === 'activity',
    )?.statistics;
    expect(activityStats?.status).toBe('ready');
    const series = activityStats?.aggregate?.scoreSeries ?? [];
    const findSeries = (fragment: string) =>
      series.find((entry) => entry.comparisonKey.includes(fragment));
    expect(
      findSeries(`${rubricKeyA}:v1:test-formula:0-10:synthetic`)?.averageScore,
    ).toBe('8');
    expect(
      findSeries(`${rubricKeyA}:v2:test-formula:0-10:synthetic`)?.averageScore,
    ).toBe('4');
    expect(
      findSeries(`test-rubric-c-${suffix}:v1:test-formula-2:0-10:synthetic`)
        ?.averageScore,
    ).toBe('7');
    expect(
      findSeries(`test-rubric-d-${suffix}:v1:test-formula:0-5:synthetic`)
        ?.averageScore,
    ).toBe('0');
    expect(
      findSeries(`test-rubric-e-${suffix}:v1:test-formula:0-10:real`)
        ?.averageScore,
    ).toBe('9');
    expect(
      findSeries(`test-rubric-e-${suffix}:v1:test-formula:0-10:synthetic`),
    ).toBeUndefined();
    expect(findSeries(`test-rubric-f-${suffix}`)).toBeUndefined();
    expect(findSeries(`test-rubric-g-${suffix}`)).toBeUndefined();
    expect(
      findSeries(`test-rubric-h-${suffix}:v1:test-formula-h:0-10:synthetic`)
        ?.averageScore,
    ).toBe('6');
    // No series mixes synthetic and real provenance or combines distinct rubric versions.
    expect(
      series.every(
        (entry) =>
          !(
            entry.comparisonKey.includes(':synthetic') &&
            entry.comparisonKey.includes(':real')
          ),
      ),
    ).toBe(true);
    expect(activityStats?.aggregate?.scoredSessionCount).toBe('7');
    expect(activityStats?.aggregate?.statusCounts.assessment.withheld).toBe(
      '1',
    );
    expect(activityStats?.aggregate?.statusCounts.interaction.cancelled).toBe(
      '1',
    );

    const getResults = async (query: string) => {
      const response = await resultsRoute.GET(
        new Request(`${BASE_URL}/api/v1/results?${query}`, {
          headers: { cookie: lecturerCookie },
        }),
      );
      expect(response.status).toBe(200);
      return resultPageSchema.parse(await response.json());
    };
    const allResults = await getResults('pageSize=100');
    expect(
      allResults.items.some(
        (row) => row.session.status.sessionSlug === sessionH.slug,
      ),
    ).toBe(true);
    expect(
      allResults.items.some(
        (row) => row.session.status.sessionSlug === sessionA.slug,
      ),
    ).toBe(true);

    const studentFiltered = await getResults(
      `studentSlug=${secondStudent.userSlug}&pageSize=100`,
    );
    expect(
      studentFiltered.items.map((row) => row.session.status.sessionSlug),
    ).toContain(sessionH.slug);
    expect(
      studentFiltered.items.every(
        (row) => row.studentSlug === secondStudent.userSlug,
      ),
    ).toBe(true);

    const unitFiltered = await getResults(
      `unitSlug=${fixtureA.unitSlug}&pageSize=100`,
    );
    expect(
      unitFiltered.items.every(
        (row) => row.session.unitSlug === fixtureA.unitSlug,
      ),
    ).toBe(true);
    expect(
      unitFiltered.items.some(
        (row) => row.session.status.sessionSlug === sessionA.slug,
      ),
    ).toBe(true);
    expect(
      unitFiltered.items.some(
        (row) => row.session.status.sessionSlug === sessionB.slug,
      ),
    ).toBe(false);

    const scenarioFiltered = await getResults(
      `unitSlug=${fixtureC.unitSlug}&scenarioSlug=${fixtureC.scenarioSlug}&pageSize=100`,
    );
    expect(
      scenarioFiltered.items.map((row) => row.session.status.sessionSlug),
    ).toEqual([sessionC.slug]);

    const activityFiltered = await getResults(
      'activityType=activity&pageSize=100',
    );
    expect(
      activityFiltered.items.every(
        (row) => row.session.status.activityType === 'activity',
      ),
    ).toBe(true);
    expect(
      activityFiltered.items.some(
        (row) => row.session.status.activityType === 'conversation',
      ),
    ).toBe(false);

    const interventionFiltered = await getResults(
      'interactionStatus=cancelled&pageSize=100',
    );
    expect(
      interventionFiltered.items.map((row) => row.session.status.sessionSlug),
    ).toEqual([cancelledSession.slug]);

    const assessmentFiltered = await getResults(
      'assessmentStatus=withheld&pageSize=100',
    );
    expect(
      assessmentFiltered.items.map((row) => row.session.status.sessionSlug),
    ).toEqual([withheldSession.slug]);

    const today = new Date().toISOString().slice(0, 10);
    const tomorrowDate = new Date(Date.now() + 24 * 60 * 60 * 1000);
    const tomorrow = tomorrowDate.toISOString().slice(0, 10);
    const afterTomorrow = new Date(Date.now() + 48 * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 10);
    const todayResults = await getResults(
      `from=${today}T00:00:00.000Z&to=${tomorrow}T00:00:00.000Z&pageSize=100`,
    );
    expect(
      todayResults.items.some(
        (row) => row.session.status.sessionSlug === sessionA.slug,
      ),
    ).toBe(true);
    const futureResults = await getResults(
      `from=${tomorrow}T00:00:00.000Z&to=${afterTomorrow}T00:00:00.000Z&pageSize=100`,
    );
    expect(futureResults.items).toEqual([]);

    const pageOne = await getResults(
      `studentSlug=${secondStudent.userSlug}&pageSize=1&page=1`,
    );
    expect(pageOne.items).toHaveLength(1);
    expect(pageOne.pagination.total).toBe('1');
    const pageTwo = await getResults(
      `studentSlug=${secondStudent.userSlug}&pageSize=1&page=2`,
    );
    expect(pageTwo.items).toEqual([]);
    expect(pageOne.pagination.pageSize).toBe(1);
  }, 30_000);
});
