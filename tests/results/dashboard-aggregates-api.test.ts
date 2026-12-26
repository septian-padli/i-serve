import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { SQL } from 'bun';
import {
  lecturerDashboardSchema,
  problemSchema,
  studentDashboardSchema,
} from '../../src/contracts/dto';
import { assertIsolatedTestDatabase } from '../../scripts/database/guard';
import { runMigrations } from '../../scripts/database/migrate';
import { createPublishedActivityFixture } from '../activity/helpers/sealed-activity-fixture';
import { markFixtureAccountVerified } from '../auth/support/verified-accounts';
import { recomputeStatisticsForSession } from '../../src/features/statistics/statistics-service';

const BASE_URL = 'http://localhost:3000';
const originalDevUrl = process.env.DATABASE_URL;
const testUrl = process.env.TEST_DATABASE_URL;
if (!testUrl) throw new Error('TEST_DATABASE_URL is required');
if (!originalDevUrl) throw new Error('DATABASE_URL is required');
assertIsolatedTestDatabase(testUrl, originalDevUrl);
process.env.DATABASE_URL = testUrl;

const password = 'Correct-Horse-Battery-9';
let sql: SQL;
let auth: typeof import('../../src/infrastructure/auth');
let authRoute: typeof import('../../src/app/api/auth/[...all]/route');
let studentDashboardRoute: typeof import('../../src/app/api/v1/me/dashboard/route');
let lecturerDashboardRoute: typeof import('../../src/app/api/v1/statistics/dashboard/route');
let resultsRoute: typeof import('../../src/app/api/v1/results/route');
let databaseClient: typeof import('../../src/infrastructure/database/client');
let dbClient: ReturnType<
  (typeof import('../../src/infrastructure/database/client'))['createDatabaseClient']
>;
let studentACookie = '';
let studentAId = '';
let studentASlug = '';
let studentAEmail = '';
let studentBCookie = '';
let studentBId = '';
let studentBEmail = '';
let lecturerCookie = '';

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
  const body = (await response.json()) as { user: { id: string } };
  const [profile] = (await sql`
    SELECT id, slug FROM app.user_profiles WHERE auth_user_id = ${body.user.id}
  `) as Array<{ id: string; slug: string }>;
  await markFixtureAccountVerified(auth.getAuthDb(), email);
  const signIn = await authRoute.POST(
    new Request(`${BASE_URL}/api/auth/sign-in/email`, {
      method: 'POST',
      headers: { origin: BASE_URL, 'content-type': 'application/json' },
      body: JSON.stringify({ email, password }),
    }),
  );
  expect(signIn.status).toBe(200);
  return {
    cookie: cookieHeader(signIn),
    profileId: profile.id,
    slug: profile.slug,
  };
}

interface SeedSessionInput {
  studentId: string;
  fixture: Awaited<ReturnType<typeof createPublishedActivityFixture>>;
  createdAt: Date;
  interactionStatus?: 'finished' | 'cancelled';
  endReason?: 'all_answers' | 'inactivity' | 'cancelled';
  assessment?:
    | { status: 'completed'; finalScore: string }
    | { status: 'pending' }
    | { status: 'processing' }
    | { status: 'withheld' }
    | { status: 'failed' };
}

async function seedSession(input: SeedSessionInput): Promise<{
  sessionId: string;
  slug: string;
}> {
  const slug = `ses-${crypto.randomUUID().replaceAll('-', '')}`;
  const interactionStatus = input.interactionStatus ?? 'finished';
  const endReason = input.endReason ?? 'all_answers';
  const startedAt = new Date(input.createdAt.getTime() + 1_000);
  const endedAt = new Date(input.createdAt.getTime() + 2_000);
  const row = await sql.begin(async (tx) => {
    const [inserted] = (await tx`
      INSERT INTO app.practice_sessions (
        student_id, slug, unit_version_id, scenario_version_id,
        activity_configuration_version_id, activity_type,
        ai_configuration_version_id, creation_key, interaction_status,
        end_reason, started_at, ended_at, last_activity_at, state_revision,
        synthetic, created_at, updated_at
      )
      VALUES (
        ${input.studentId}, ${slug}, ${input.fixture.unitVersionId},
        ${input.fixture.scenarioVersionId},
        ${input.fixture.configurationVersionId}, 'activity',
        ${input.fixture.aiConfigurationVersionId},
        ${`dash-${crypto.randomUUID()}`}, ${interactionStatus},
        ${endReason}, ${startedAt}, ${endedAt}, ${endedAt}, 2,
        true, ${input.createdAt}, ${endedAt}
      )
      RETURNING id
    `) as Array<{ id: string }>;
    await tx`
      INSERT INTO app.activity_sessions (
        session_id, configuration_version_id, selection_completed_at
      )
      VALUES (
        ${inserted.id}, ${input.fixture.configurationVersionId}, ${input.createdAt}
      )
    `;
    if (input.assessment) {
      const status = input.assessment.status;
      const score =
        input.assessment.status === 'completed'
          ? input.assessment.finalScore
          : null;
      const assessedAt =
        status === 'pending' || status === 'processing'
          ? null
          : new Date(input.createdAt.getTime() + 3_000);
      await tx`
        INSERT INTO app.assessment_results (
          session_id, rubric_version_id, ai_configuration_version_id,
          status, final_score, weighted_mean, cefr_level, feedback_status,
          score_schema_version, assessed_at, feedback_at, failure_code
        )
        VALUES (
          ${inserted.id}, ${input.fixture.rubricVersionId},
          ${input.fixture.aiConfigurationVersionId}, ${status}, ${score},
          NULL, NULL, 'pending', 1, ${assessedAt}, NULL,
          ${status === 'failed' ? 'fixture_failure' : null}
        )
      `;
    }
    return inserted;
  });
  return { sessionId: row.id, slug };
}

async function getStudentDashboard(cookie: string, query = '') {
  return studentDashboardRoute.GET(
    new Request(`${BASE_URL}/api/v1/me/dashboard${query}`, {
      headers: { cookie },
    }),
  );
}

async function getLecturerDashboard(cookie: string, query = '') {
  return lecturerDashboardRoute.GET(
    new Request(`${BASE_URL}/api/v1/statistics/dashboard${query}`, {
      headers: { cookie },
    }),
  );
}

beforeAll(async () => {
  sql = new SQL(testUrl, { max: 2 });
  await sql`DROP SCHEMA IF EXISTS app CASCADE`;
  await sql`DROP SCHEMA IF EXISTS drizzle CASCADE`;
  await sql`DROP SCHEMA IF EXISTS pgboss CASCADE`;
  await runMigrations(testUrl);
  databaseClient = await import('../../src/infrastructure/database/client');
  dbClient = databaseClient.createDatabaseClient(testUrl);
  auth = await import('../../src/infrastructure/auth');
  authRoute = await import('../../src/app/api/auth/[...all]/route');
  studentDashboardRoute =
    await import('../../src/app/api/v1/me/dashboard/route');
  lecturerDashboardRoute =
    await import('../../src/app/api/v1/statistics/dashboard/route');
  resultsRoute = await import('../../src/app/api/v1/results/route');
  const suffix = Date.now().toString(36);
  studentAEmail = `dash.a.${suffix}@example.test`;
  studentBEmail = `dash.b.${suffix}@example.test`;
  const studentA = await signUp(studentAEmail, 'Dashboard Student A');
  studentACookie = studentA.cookie;
  studentAId = studentA.profileId;
  studentASlug = studentA.slug;
  const studentB = await signUp(studentBEmail, 'Dashboard Student B');
  studentBCookie = studentB.cookie;
  studentBId = studentB.profileId;
  const lecturer = await signUp(
    `dash.lect.${suffix}@example.test`,
    'Dashboard Lecturer',
  );
  lecturerCookie = lecturer.cookie;
  await sql`
    UPDATE app.user_profiles SET role = 'lecturer' WHERE id = ${lecturer.profileId}
  `;
}, 30_000);

afterAll(async () => {
  if (dbClient) await dbClient.close();
  if (auth) await auth.closeAuth();
  if (sql) await sql.close();
  process.env.DATABASE_URL = originalDevUrl;
});

describe('B12 dashboard aggregate endpoints', () => {
  test('student dashboard returns bounded unique progress, outcomes and cross-student isolation', async () => {
    const [lecturerRow] = (await sql`
      SELECT id FROM app.user_profiles WHERE role = 'lecturer' LIMIT 1
    `) as Array<{ id: string }>;
    const fixtureA = await createPublishedActivityFixture(sql, {
      questionCount: 5,
      lecturerProfileId: lecturerRow.id,
      rubricKey: `dash-rubric-a-${Date.now()}`,
      formulaKey: 'dash-formula',
      scoreMin: '0',
      scoreMax: '10',
    });
    const fixtureB = await createPublishedActivityFixture(sql, {
      questionCount: 5,
      lecturerProfileId: lecturerRow.id,
      rubricKey: `dash-rubric-b-${Date.now()}`,
      rubricVersionNo: 2,
      formulaKey: 'dash-formula',
      scoreMin: '0',
      scoreMax: '100',
    });
    const base = Date.parse('2026-12-11T00:00:00.000Z');
    const aScored = await seedSession({
      studentId: studentAId,
      fixture: fixtureA,
      createdAt: new Date(base),
      assessment: { status: 'completed', finalScore: '8' },
    });
    const aPending = await seedSession({
      studentId: studentAId,
      fixture: fixtureA,
      createdAt: new Date(base + 60_000),
      assessment: { status: 'pending' },
    });
    await seedSession({
      studentId: studentAId,
      fixture: fixtureA,
      createdAt: new Date(base + 120_000),
      interactionStatus: 'cancelled',
      endReason: 'cancelled',
    });
    await seedSession({
      studentId: studentAId,
      fixture: fixtureB,
      createdAt: new Date(base + 180_000),
      assessment: { status: 'withheld' },
    });
    // Excluded end reason: finished but inactivity.
    await seedSession({
      studentId: studentAId,
      fixture: fixtureB,
      createdAt: new Date(base + 200_000),
      endReason: 'inactivity',
    });
    const bSession = await seedSession({
      studentId: studentBId,
      fixture: fixtureA,
      createdAt: new Date(base + 300_000),
      assessment: { status: 'completed', finalScore: '6' },
    });
    const bSessionB = await seedSession({
      studentId: studentBId,
      fixture: fixtureB,
      createdAt: new Date(base + 360_000),
      assessment: { status: 'completed', finalScore: '80' },
    });
    await recomputeStatisticsForSession(dbClient.db, aScored.sessionId);
    await recomputeStatisticsForSession(dbClient.db, bSession.sessionId);
    const resA = await getStudentDashboard(studentACookie);
    expect(resA.status).toBe(200);
    const dashA = studentDashboardSchema.parse(await resA.json());
    expect(dashA.progress.status).toBe('ready');
    expect(dashA.progress.completedActivities).toBe('2');
    expect(dashA.progress.totalActivities).toBe('2');
    expect(dashA.progress.percent).toBe(100);
    expect(Object.keys(dashA.progress.byUnit)).toHaveLength(2);
    expect(dashA.attemptSummary.sessionCount).toBe('5');
    expect(dashA.attemptSummary.scoredCount).toBe('1');
    expect(dashA.attemptSummary.pendingCount).toBe('1');
    expect(dashA.attemptSummary.withheldCount).toBe('1');
    expect(dashA.attemptSummary.failedOrCancelledCount).toBe('1');
    expect(dashA.recentActivities).toHaveLength(5);
    expect(dashA.recentActivities[0].finalScore).toBeNull();
    const pending = dashA.recentActivities.find(
      (item) => item.status.sessionSlug === aPending.slug,
    );
    expect(pending?.finalScore).toBeNull();
    expect(
      dashA.recentActivities.some(
        (item) =>
          item.status.sessionSlug === aScored.slug && item.finalScore === '8',
      ),
    ).toBe(true);
    expect(dashA.activityStatistics.activities).toHaveLength(3);

    const resB = await getStudentDashboard(studentBCookie);
    expect(resB.status).toBe(200);
    const dashB = studentDashboardSchema.parse(await resB.json());
    expect(dashB.progress.completedActivities).toBe('2');
    expect(dashB.progress.totalActivities).toBe('2');
    expect(dashB.attemptSummary.sessionCount).toBe('2');
    expect(dashB.recentActivities).toHaveLength(2);
    expect(
      dashB.recentActivities.some(
        (item) =>
          item.status.sessionSlug === bSession.slug ||
          item.status.sessionSlug === bSessionB.slug,
      ),
    ).toBe(true);
  });

  test('lecturer dashboard applies one UTC [from, to) period consistently and preserves score comparability', async () => {
    const res = await getLecturerDashboard(lecturerCookie);
    expect(res.status).toBe(200);
    const dashboard = lecturerDashboardSchema.parse(await res.json());
    expect(dashboard.reportingPeriod).toEqual({
      from: null,
      to: null,
      timezone: 'Asia/Makassar',
    });
    expect(dashboard.summary.participantCount).toBe('2');
    expect(dashboard.summary.totalSessions).toBe('7');
    expect(dashboard.summary.completedInteractionCount).toBe('5');
    expect(dashboard.summary.scoredSessionCount).toBe('3');
    expect(dashboard.summary.statusCounts.interaction.finished).toBe('6');
    expect(dashboard.summary.statusCounts.interaction.cancelled).toBe('1');
    expect(dashboard.summary.statusCounts.assessment.completed).toBe('3');
    expect(dashboard.summary.statusCounts.assessment.withheld).toBe('1');
    expect(dashboard.summary.statusCounts.assessment.pending).toBe('1');
    expect(dashboard.recentActivities).toHaveLength(5);
    expect(dashboard.studentStatistics).toHaveLength(2);
    expect(dashboard.tableLimits.unitStatistics.returnedCount).toBe(
      String(dashboard.unitStatistics.length),
    );
    expect(
      Number(dashboard.tableLimits.unitStatistics.totalCount),
    ).toBeGreaterThanOrEqual(dashboard.unitStatistics.length);
    expect(dashboard.tableLimits.studentStatistics.returnedCount).toBe(
      String(dashboard.studentStatistics.length),
    );
    expect(dashboard.tableLimits.studentStatistics.totalCount).toBe(
      dashboard.summary.participantCount,
    );
    expect(dashboard.tableLimits.studentStatistics.truncated).toBe(
      Number(dashboard.summary.participantCount) >
        dashboard.studentStatistics.length,
    );
    const activity = dashboard.activityStatistics.activities.find(
      (entry) => entry.activityType === 'activity',
    );
    expect(activity?.statistics.status).toBe('ready');
    const series = activity?.statistics.aggregate?.scoreSeries ?? [];
    expect(series).toHaveLength(2);
    expect(
      series.find((entry) => entry.comparisonKey.endsWith(':0-10:synthetic')),
    ).toMatchObject({
      activityType: 'activity',
      eligibleCount: '2',
      averageScore: '7',
      synthetic: true,
    });
    expect(
      series.find((entry) => entry.comparisonKey.endsWith(':0-100:synthetic')),
    ).toMatchObject({
      eligibleCount: '1',
      averageScore: '80',
      synthetic: true,
    });

    const rangeRes = await getLecturerDashboard(
      lecturerCookie,
      '?from=2026-12-11T00:00:00.000Z&to=2026-12-11T00:03:00.000Z',
    );
    expect(rangeRes.status).toBe(200);
    const ranged = lecturerDashboardSchema.parse(await rangeRes.json());
    expect(ranged.reportingPeriod).toEqual({
      from: '2026-12-11T00:00:00.000Z',
      to: '2026-12-11T00:03:00.000Z',
      timezone: 'Asia/Makassar',
    });
    expect(ranged.summary.totalSessions).toBe('3');
    expect(ranged.summary.participantCount).toBe('1');
    expect(ranged.summary.completedInteractionCount).toBe('2');
    expect(ranged.summary.scoredSessionCount).toBe('1');
    expect(ranged.recentActivities).toHaveLength(3);
    expect(
      ranged.recentActivities.every(
        (entry) =>
          entry.session.status.createdAt >= '2026-12-11T00:00:00.000Z' &&
          entry.session.status.createdAt < '2026-12-11T00:03:00.000Z',
      ),
    ).toBe(true);
    const emptyRange = await getLecturerDashboard(
      lecturerCookie,
      '?from=2027-01-01T00:00:00.000Z&to=2027-01-02T00:00:00.000Z',
    );
    expect(emptyRange.status).toBe(200);
    const empty = lecturerDashboardSchema.parse(await emptyRange.json());
    expect(empty.summary.totalSessions).toBe('0');
    expect(empty.studentStatistics).toEqual([]);
    expect(empty.activityStatistics.status).toBe('unavailable');

    const inverted = await getLecturerDashboard(
      lecturerCookie,
      '?from=2026-12-12T00:00:00.000Z&to=2026-12-11T00:00:00.000Z',
    );
    expect(inverted.status).toBe(422);
    expect(problemSchema.parse(await inverted.json()).code).toBe(
      'VALIDATION_FAILED',
    );
    const malformed = await getLecturerDashboard(
      lecturerCookie,
      '?from=not-a-date',
    );
    expect(malformed.status).toBe(422);
  });

  test('buckets the daily trend by the calendar day of the Lecturer zone', async () => {
    // 16:30 UTC is still 10 December in WIB and already 11 December in WITA.
    const from = '2026-12-10T16:00:00.000Z';
    const to = '2026-12-10T17:00:00.000Z';
    const [session] = (await sql`
      SELECT id, created_at::text AS created_at FROM app.practice_sessions
      WHERE created_at >= '2026-12-11T00:00:00Z' ORDER BY created_at LIMIT 1
    `) as Array<{ id: string; created_at: string }>;
    await sql`UPDATE app.practice_sessions SET created_at = '2026-12-10T16:30:00Z' WHERE id = ${session!.id}`;
    try {
      const days: string[] = [];
      for (const zone of ['Asia/Makassar', 'Asia/Jakarta'] as const) {
        await sql`UPDATE app.user_profiles SET preferred_time_zone = ${zone} WHERE role = 'lecturer'`;
        const res = await getLecturerDashboard(
          lecturerCookie,
          `?from=${from}&to=${to}`,
        );
        const dashboard = lecturerDashboardSchema.parse(await res.json());
        expect(dashboard.reportingPeriod.timezone).toBe(zone);
        days.push(dashboard.dailyActivityTrend[0]!.date);
      }
      expect(days).toEqual(['2026-12-11', '2026-12-10']);
    } finally {
      await sql`UPDATE app.user_profiles SET preferred_time_zone = 'Asia/Makassar' WHERE role = 'lecturer'`;
      await sql`UPDATE app.practice_sessions SET created_at = ${session!.created_at} WHERE id = ${session!.id}`;
    }
  });

  test('non-scored counts follow total minus scored across assessment states', async () => {
    const [lecturerRow] = (await sql`
      SELECT id FROM app.user_profiles WHERE role = 'lecturer' LIMIT 1
    `) as Array<{ id: string }>;
    const fixture = await createPublishedActivityFixture(sql, {
      questionCount: 5,
      lecturerProfileId: lecturerRow.id,
      rubricKey: `dash-rubric-status-${Date.now()}`,
      formulaKey: 'dash-status-formula',
      scoreMin: '0',
      scoreMax: '100',
    });
    const base = Date.parse('2026-12-20T00:00:00.000Z');
    const assessments: Array<SeedSessionInput['assessment']> = [
      undefined,
      { status: 'pending' },
      { status: 'processing' },
      { status: 'withheld' },
      { status: 'failed' },
      { status: 'completed', finalScore: '0' },
      { status: 'completed', finalScore: '7' },
    ];
    for (const [offset, assessment] of assessments.entries()) {
      await seedSession({
        studentId: studentAId,
        fixture,
        createdAt: new Date(base + offset * 60_000),
        assessment,
      });
    }
    const response = await getLecturerDashboard(
      lecturerCookie,
      '?from=2026-12-20T00:00:00.000Z&to=2026-12-20T01:00:00.000Z',
    );
    expect(response.status).toBe(200);
    const dashboard = lecturerDashboardSchema.parse(await response.json());
    expect(dashboard.summary.totalSessions).toBe('7');
    expect(dashboard.summary.scoredSessionCount).toBe('2');
    expect(dashboard.dailyActivityTrend).toEqual([
      {
        date: '2026-12-20',
        totalSessions: '7',
        conversationSessions: '0',
        activitySessions: '7',
        vocabFocusSessions: '0',
        completedInteractions: '7',
      },
    ]);
    expect(dashboard.workspaceSummary.activeStudents).toBeDefined();
    expect(dashboard.tableLimits.dailyActivityTrend).toEqual({
      returnedCount: '1',
      totalCount: '1',
      truncated: false,
    });
    expect(dashboard.summary.statusCounts.assessment.pending).toBe('1');
    expect(dashboard.summary.statusCounts.assessment.processing).toBe('1');
    expect(dashboard.summary.statusCounts.assessment.withheld).toBe('1');
    expect(dashboard.summary.statusCounts.assessment.failed).toBe('1');
    expect(dashboard.summary.statusCounts.assessment.completed).toBe('2');
    const student = dashboard.studentStatistics.find(
      (entry) => entry.studentSlug === studentASlug,
    );
    expect(student?.sessionCount).toBe('7');
    expect(student?.nonScoredSessions).toBe('5');
    expect(
      Number(student?.sessionCount) - Number(student?.nonScoredSessions),
    ).toBe(2);
    const activity = dashboard.activityStatistics.activities.find(
      (entry) => entry.activityType === 'activity',
    );
    expect(activity?.statistics.aggregate?.scoredSessionCount).toBe('2');
    expect(activity?.statistics.aggregate?.sourceSessionCount).toBe('7');
  });

  test('enforces role boundaries and bounds response size beyond one API page', async () => {
    const unauthenticatedStudent = await studentDashboardRoute.GET(
      new Request(`${BASE_URL}/api/v1/me/dashboard`),
    );
    expect(unauthenticatedStudent.status).toBe(401);
    const wrongRoleStudent = await studentDashboardRoute.GET(
      new Request(`${BASE_URL}/api/v1/me/dashboard`, {
        headers: { cookie: lecturerCookie },
      }),
    );
    expect(wrongRoleStudent.status).toBe(403);
    const wrongRoleLecturer = await getLecturerDashboard(studentACookie);
    expect(wrongRoleLecturer.status).toBe(403);

    const [lecturerRow] = (await sql`
      SELECT id FROM app.user_profiles WHERE role = 'lecturer' LIMIT 1
    `) as Array<{ id: string }>;
    const fixture = await createPublishedActivityFixture(sql, {
      questionCount: 5,
      lecturerProfileId: lecturerRow.id,
      rubricKey: `dash-rubric-volume-${Date.now()}`,
      formulaKey: 'dash-formula',
      scoreMin: '0',
      scoreMax: '100',
    });
    const beforeRes = await getLecturerDashboard(
      lecturerCookie,
      '?from=2026-12-11T00:00:00.000Z&to=2026-12-11T00:02:30.000Z',
    );
    const beforeText = await beforeRes.text();
    const baseTime = Date.parse('2026-12-11T00:05:00.000Z');
    for (let index = 0; index < 110; index += 1) {
      await seedSession({
        studentId: studentBId,
        fixture,
        createdAt: new Date(baseTime + index * 1_000),
        assessment: { status: 'completed', finalScore: '80' },
      });
    }
    const afterRes = await getLecturerDashboard(
      lecturerCookie,
      '?from=2026-12-11T00:00:00.000Z&to=2026-12-11T00:08:00.000Z',
    );
    expect(afterRes.status).toBe(200);
    const afterText = await afterRes.text();
    const after = lecturerDashboardSchema.parse(JSON.parse(afterText));
    expect(after.summary.totalSessions).toBe('117');
    expect(after.recentActivities).toHaveLength(5);
    expect(after.studentStatistics.length).toBeLessThanOrEqual(100);
    // Aggregate payload carries only the bounded recent window and summary rows
    // even though the authorized history exceeds one 100-row results page.
    expect(afterText.match(/"sessionSlug"/g) ?? []).toHaveLength(5);
    expect(beforeText.match(/"sessionSlug"/g) ?? []).toHaveLength(3);
    expect(afterText.length).toBeLessThan(beforeText.length * 2);
    const legacyResultsPage = async (pageNumber: number) => {
      const response = await resultsRoute.GET(
        new Request(
          `${BASE_URL}/api/v1/results?from=2026-12-11T00:00:00.000Z&to=2026-12-11T00:08:00.000Z&page=${pageNumber}&pageSize=100`,
          { headers: { cookie: lecturerCookie } },
        ),
      );
      expect(response.status).toBe(200);
      const text = await response.text();
      return {
        text,
        body: JSON.parse(text) as {
          items: unknown[];
          pagination: { total: string };
        },
      };
    };
    const firstPage = await legacyResultsPage(1);
    const secondPage = await legacyResultsPage(2);
    expect(firstPage.body.items).toHaveLength(100);
    expect(secondPage.body.items).toHaveLength(17);
    expect(secondPage.body.pagination.total).toBe('117');
    const legacyResultBytes = firstPage.text.length + secondPage.text.length;
    expect(afterText.length).toBeLessThan(legacyResultBytes);

    const studentBRes = await getStudentDashboard(studentBCookie);
    expect(studentBRes.status).toBe(200);
    const studentBText = await studentBRes.text();
    const studentB = studentDashboardSchema.parse(JSON.parse(studentBText));
    expect(studentB.recentActivities).toHaveLength(5);
    expect(studentBText.match(/"sessionSlug"/g) ?? []).toHaveLength(5);
  }, 30_000);

  test('bounded learning projection keeps the newest attempt and own-student data', async () => {
    const [lecturerRow] = (await sql`
      SELECT id FROM app.user_profiles WHERE role = 'lecturer' LIMIT 1
    `) as Array<{ id: string }>;
    const fixture = await createPublishedActivityFixture(sql, {
      questionCount: 5,
      lecturerProfileId: lecturerRow.id,
      rubricKey: `dash-rubric-projection-${Date.now()}`,
      formulaKey: 'dash-projection-formula',
      scoreMin: '0',
      scoreMax: '100',
    });
    const base = Date.parse('2026-12-21T00:00:00.000Z');
    for (let index = 0; index < 120; index += 1) {
      await seedSession({
        studentId: studentBId,
        fixture,
        createdAt: new Date(base + index * 1_000),
        assessment: { status: 'completed', finalScore: '80' },
      });
    }
    await seedSession({
      studentId: studentAId,
      fixture,
      createdAt: new Date(base + 200_000),
      assessment: { status: 'completed', finalScore: '91' },
    });
    const pending = await seedSession({
      studentId: studentBId,
      fixture,
      createdAt: new Date(base + 300_000),
      assessment: { status: 'pending' },
    });
    const response = await getStudentDashboard(
      studentBCookie,
      `?unitSlugs=${fixture.unitSlug}`,
    );
    expect(response.status).toBe(200);
    const text = await response.text();
    const dashboard = studentDashboardSchema.parse(JSON.parse(text));
    expect(dashboard.learningProjection.activities).toHaveLength(1);
    const activity = dashboard.learningProjection.activities[0];
    expect(activity?.unitSlug).toBe(fixture.unitSlug);
    expect(activity?.scenarioSlug).toBe(fixture.scenarioSlug);
    expect(activity?.completed).toBe(true);
    expect(activity?.latestAttempt.status.sessionSlug).toBe(pending.slug);
    expect(activity?.latestAttempt.status.assessmentStatus).toBe('pending');
    expect(activity?.latestAttempt.finalScore).toBeNull();
    expect(
      dashboard.learningProjection.unitAttemptSummaries[fixture.unitSlug]
        ?.sessionCount,
    ).toBe('121');
    expect(
      dashboard.learningProjection.unitAttemptSummaries[fixture.unitSlug]
        ?.withoutScoreCount,
    ).toBe('1');
    // Only the bounded recent window plus one projection row carry session slugs.
    expect(text.match(/"sessionSlug"/g) ?? []).toHaveLength(6);

    const invalid = await getStudentDashboard(
      studentBCookie,
      '?unitSlugs=INVALID_SLUG',
    );
    expect(invalid.status).toBe(422);
    const tooMany = await getStudentDashboard(
      studentBCookie,
      `?unitSlugs=${Array.from({ length: 11 }, (_, index) => `unit-${index}`).join(',')}`,
    );
    expect(tooMany.status).toBe(422);
  }, 30_000);

  test('reports truthful unit truncation metadata above the 100-row bound', async () => {
    const suffix = Date.now().toString(36);
    await sql`
      INSERT INTO app.learning_units (slug)
      SELECT 'bounded-unit-' || ${suffix} || '-' || lpad(i::text, 3, '0')
        FROM generate_series(1, 101) AS series(i)
    `;
    const response = await getLecturerDashboard(lecturerCookie);
    expect(response.status).toBe(200);
    const dashboard = lecturerDashboardSchema.parse(await response.json());
    expect(dashboard.unitStatistics).toHaveLength(100);
    expect(dashboard.tableLimits.unitStatistics.returnedCount).toBe('100');
    expect(
      Number(dashboard.tableLimits.unitStatistics.totalCount),
    ).toBeGreaterThan(100);
    expect(dashboard.tableLimits.unitStatistics.truncated).toBe(true);
  });
});
