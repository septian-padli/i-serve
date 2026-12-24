import { expect, test, type Page } from '@playwright/test';
import { SQL } from 'bun';
import { randomUUID } from 'node:crypto';
import { e2eDatabaseUrl } from '../tests/integration/helpers';
import {
  createPublishedActivityFixture,
  type SealedActivityFixture,
} from '../tests/activity/helpers/sealed-activity-fixture';
import { createConversationSessionFixture } from '../tests/activity/helpers/conversation-fixture';
import { signInAsNewStudent } from './support/run-3-1-h5r';

/**
 * RUN 4.1 FA03/P12-A19 Catch the Point contextual eligibility browser journeys.
 *
 * Covers:
 * - missing qualifying conversation prerequisite -> explicit actionable
 *   prerequisite recovery UI and no session created;
 * - qualifying conversation + insufficient eligible question bank -> explicit
 *   actionable insufficient-questions recovery UI and no session created;
 * - qualifying conversation + sufficient categorized bank -> real browser
 *   session creation and a persisted five-question package reconciled with DB.
 *
 * The draft contextual rule-set engine (`ISERVE_CONTEXTUAL_ELIGIBILITY_DRAFT`)
 * is default OFF and has no persistence layer; its activation behavior remains
 * covered by tests/activity/p12-hardening.test.ts and
 * tests/learning-content/p12-contextual-eligibility.test.ts. Browser coverage
 * here exercises the approved prerequisite/eligibility paths only.
 *
 * All fixtures are labeled synthetic E2E data; no live providers are used.
 */
process.env.ASSET_STORAGE_DRIVER = 'mock';

const PREREQUISITE_TITLE = 'Meet the Guest required first';
const PREREQUISITE_ACTION = 'Open Meet the Guest';
const INSUFFICIENT_QUESTIONS_COPY =
  'Catch the Point requires exactly five distinct eligible questions. No replacement questions are generated.';

async function withSql<T>(work: (sql: SQL) => Promise<T>): Promise<T> {
  const sql = new SQL(e2eDatabaseUrl(), { max: 2 });
  try {
    return await work(sql);
  } finally {
    await sql.close({ timeout: 1 });
  }
}

async function lecturerProfileId(sql: SQL): Promise<string> {
  const rows = (await sql`
    SELECT id FROM app.user_profiles
     WHERE role = 'lecturer'
     ORDER BY created_at ASC
     LIMIT 1
  `) as Array<{ id: string }>;
  expect(rows.length).toBe(1);
  return rows[0]!.id;
}

async function studentProfileId(sql: SQL, email: string): Promise<string> {
  const rows = (await sql`
    SELECT profile.id
      FROM app.user_profiles AS profile
      JOIN app.users AS auth_user ON auth_user.id = profile.auth_user_id
     WHERE auth_user.email = ${email}
       AND profile.role = 'student'
     LIMIT 1
  `) as Array<{ id: string }>;
  expect(rows.length, `student profile missing for ${email}`).toBe(1);
  return rows[0]!.id;
}

async function createCategorizedFixture(
  questionCount: number,
  questionTypes: string[],
): Promise<SealedActivityFixture> {
  return withSql(async (sql) => {
    return createPublishedActivityFixture(sql, {
      questionCount,
      showQuestionText: true,
      questionTypes,
      questionBankMode: 'categorized',
      lecturerProfileId: await lecturerProfileId(sql),
      synthetic: true,
    });
  });
}

async function qualifiedConversation(
  fixture: SealedActivityFixture,
  studentId: string,
): Promise<string> {
  const created = await withSql((sql) =>
    createConversationSessionFixture(sql, {
      studentProfileId: studentId,
      unitVersionId: fixture.unitVersionId,
      scenarioVersionId: fixture.scenarioVersionId,
      scenarioId: fixture.scenarioId,
      interactionStatus: 'finished',
      endReason: 'objectives_met',
    }),
  );
  return created.slug;
}

async function activitySessionCount(
  sql: SQL,
  studentId: string,
  fixture: SealedActivityFixture,
): Promise<number> {
  const rows = (await sql`
    SELECT count(*)::int AS total
      FROM app.practice_sessions
     WHERE student_id = ${studentId}
       AND scenario_version_id = ${fixture.scenarioVersionId}
       AND activity_type = 'activity'
  `) as Array<{ total: number }>;
  return rows[0]!.total;
}

async function openActivityAndStart(
  page: Page,
  fixture: SealedActivityFixture,
): Promise<void> {
  await page.goto(
    `/app/learning/${fixture.unitSlug}/${fixture.scenarioSlug}/activity`,
  );
  const start = page.getByRole('button', { name: 'Start Catch the Point' });
  await expect(start).toBeEnabled({ timeout: 30_000 });
  await start.click();
}

test.describe
  .serial('FA03/P12-A19 Catch the Point contextual eligibility', () => {
  test('B04/B06: insufficient eligible questions shows actionable recovery UI and creates no session', async ({
    page,
  }) => {
    test.setTimeout(180_000);
    const email = await signInAsNewStudent(page);
    // 5 total eligible questions but only 1 case_study (quorum is 2).
    const fixture = await createCategorizedFixture(5, [
      'true_false',
      'short_answer',
      'sentence_completion',
      'case_study',
      'true_false',
    ]);
    const studentId = await withSql((sql) => studentProfileId(sql, email));
    await qualifiedConversation(fixture, studentId);

    const before = await withSql((sql) =>
      activitySessionCount(sql, studentId, fixture),
    );
    const problem = await page.request.post('/api/v1/sessions', {
      headers: { 'idempotency-key': `r41-ctx-insufficient-${randomUUID()}` },
      data: {
        unitSlug: fixture.unitSlug,
        scenarioSlug: fixture.scenarioSlug,
        activityType: 'activity',
      },
    });
    expect(problem.status()).toBe(409);
    const body = (await problem.json()) as {
      code?: string;
      issues?: Array<{ code?: string }>;
    };
    expect(body.code).toBe('READINESS_FAILED');
    expect(body.issues?.[0]?.code).toBe('INSUFFICIENT_QUESTION_CATEGORIES');

    await openActivityAndStart(page, fixture);
    await expect(
      page.getByText(INSUFFICIENT_QUESTIONS_COPY, { exact: true }).first(),
    ).toBeVisible({ timeout: 30_000 });
    await expect(
      page.getByRole('link', { name: 'Return to unit' }).first(),
    ).toBeVisible();
    expect(
      await withSql((sql) => activitySessionCount(sql, studentId, fixture)),
    ).toBe(before);
  });

  test('B05: missing qualifying conversation shows prerequisite recovery and creates no session', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const email = await signInAsNewStudent(page);
    const fixture = await createCategorizedFixture(5, [
      'true_false',
      'short_answer',
      'sentence_completion',
      'case_study',
      'true_false',
    ]);
    const studentId = await withSql((sql) => studentProfileId(sql, email));
    const before = await withSql((sql) =>
      activitySessionCount(sql, studentId, fixture),
    );
    const problem = await page.request.post('/api/v1/sessions', {
      headers: { 'idempotency-key': `r41-ctx-prereq-${randomUUID()}` },
      data: {
        unitSlug: fixture.unitSlug,
        scenarioSlug: fixture.scenarioSlug,
        activityType: 'activity',
      },
    });
    expect(problem.status()).toBe(409);
    expect(((await problem.json()) as { code?: string }).code).toBe(
      'CONVERSATION_PREREQUISITE_REQUIRED',
    );

    await openActivityAndStart(page, fixture);
    await expect(
      page.getByText(PREREQUISITE_TITLE, { exact: true }),
    ).toBeVisible({ timeout: 30_000 });
    await expect(
      page.getByRole('link', { name: PREREQUISITE_ACTION }).first(),
    ).toBeVisible();
    expect(
      await withSql((sql) => activitySessionCount(sql, studentId, fixture)),
    ).toBe(before);
  });

  test('B05/B06: verified conversation creates a valid five-question package reconciled with DB', async ({
    page,
  }) => {
    test.setTimeout(180_000);
    const email = await signInAsNewStudent(page);
    const fixture = await createCategorizedFixture(8, [
      'true_false',
      'true_false',
      'short_answer',
      'short_answer',
      'sentence_completion',
      'sentence_completion',
      'case_study',
      'case_study',
    ]);
    const studentId = await withSql((sql) => studentProfileId(sql, email));
    await qualifiedConversation(fixture, studentId);
    const before = await withSql((sql) =>
      activitySessionCount(sql, studentId, fixture),
    );

    await openActivityAndStart(page, fixture);
    await expect(
      page.getByRole('region', { name: 'Question 1 of 5' }).first(),
    ).toBeVisible({ timeout: 30_000 });

    const created = await withSql(async (sql) => {
      const sessions = (await sql`
        SELECT id, slug
          FROM app.practice_sessions
         WHERE student_id = ${studentId}
           AND scenario_version_id = ${fixture.scenarioVersionId}
           AND activity_type = 'activity'
         ORDER BY created_at DESC
         LIMIT 1
      `) as Array<{ id: string; slug: string }>;
      expect(sessions.length).toBe(1);
      const rows = (await sql`
        SELECT count(*)::int AS total,
               count(DISTINCT question_id)::int AS unique_questions
          FROM app.activity_session_questions
         WHERE session_id = ${sessions[0]!.id}
      `) as Array<{ total: number; unique_questions: number }>;
      return {
        sessions: sessions.length,
        total: rows[0]!.total,
        unique: rows[0]!.unique_questions,
      };
    });
    expect(created.sessions).toBe(1);
    expect(created.total).toBe(5);
    expect(created.unique).toBe(5);
    expect(
      await withSql((sql) => activitySessionCount(sql, studentId, fixture)),
    ).toBe(before + 1);
  });
});
