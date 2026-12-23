import { expect, test, type Page } from '@playwright/test';
import { SQL } from 'bun';
import { e2eDatabaseUrl } from '../tests/integration/helpers';
import { startTestSmtpServer } from '../tests/setup/test-smtp-server';
import { seedE2eLearningFixtures } from './support/seed-learning';
import {
  completeConversation,
  createConversation,
  enqueueAssessment,
  finishSession,
  readResultRow,
  signInAsNewStudent,
  waitForResultStatus,
} from './support/run-3-1-h5r';

/**
 * FA03/P12-A19 browser journeys for Catch the Point contextual eligibility.
 *
 * Covers:
 * - no qualifying conversation -> explicit actionable prerequisite recovery;
 * - fewer than five eligible bank questions -> explicit insufficient-questions
 *   recovery UI with no fabricated session;
 * - qualifying conversation evidence plus a valid five-question bank ->
 *   real browser session creation and worker-produced result reconciled with DB.
 *
 * All evidence is labeled synthetic E2E fixture data. No live providers.
 */
const PREREQUISITE_TITLE = 'Meet the Guest required first';
const PREREQUISITE_ACTION = 'Open Meet the Guest';
const INSUFFICIENT_QUESTIONS_COPY =
  'Catch the Point requires exactly five distinct eligible questions. No replacement questions are generated.';
const INSUFFICIENT_QUESTIONS_API =
  'Catch the Point does not have five eligible bank questions.';

async function withSql<T>(work: (sql: SQL) => Promise<T>): Promise<T> {
  const sql = new SQL(e2eDatabaseUrl(), { max: 2 });
  try {
    return await work(sql);
  } finally {
    await sql.close({ timeout: 1 });
  }
}

async function getPublishedActivityVersionId(
  sql: SQL,
  unitSlug: string,
  scenarioSlug: string,
): Promise<string> {
  const rows = (await sql`
    SELECT acv.id
      FROM app.activity_configuration_versions acv
      JOIN app.activity_configurations ac ON ac.id = acv.configuration_id
      JOIN app.scenarios s ON s.id = ac.scenario_id
      JOIN app.learning_units u ON u.id = s.unit_id
     WHERE u.slug = ${unitSlug}
       AND s.slug = ${scenarioSlug}
       AND ac.activity_type = 'activity'
       AND ac.enabled = true
       AND acv.sealed_at IS NOT NULL
       AND acv.id = ac.published_version_id
     ORDER BY acv.version_no DESC
     LIMIT 1
  `) as Array<{ id: string }>;
  expect(
    rows.length,
    `published activity version missing for ${unitSlug}/${scenarioSlug}`,
  ).toBe(1);
  return rows[0]!.id;
}

/** Toggles eligibility of published Catch the Point question bank rows. */
async function setPublishedQuestionEligibility(
  sql: SQL,
  configurationVersionId: string,
  eligibleCount: number,
): Promise<void> {
  await sql`
    UPDATE app.activity_questions
       SET eligible = false
     WHERE configuration_version_id = ${configurationVersionId}
  `;
  if (eligibleCount > 0) {
    await sql`
      UPDATE app.activity_questions
         SET eligible = true
       WHERE id IN (
         SELECT id FROM app.activity_questions
          WHERE configuration_version_id = ${configurationVersionId}
          ORDER BY position ASC
          LIMIT ${eligibleCount}
       )
    `;
  }
}

async function countActivitySessions(sql: SQL): Promise<number> {
  const rows = (await sql`
    SELECT count(*)::int AS total FROM app.practice_sessions
     WHERE activity_type = 'activity'
  `) as Array<{ total: number }>;
  return rows[0]!.total;
}

async function startCatchThePointFromBrowser(
  page: Page,
  unitSlug = 'telephone-courtesy',
  scenarioSlug = 'reservation-call',
): Promise<void> {
  await page.goto(`/app/practice/${unitSlug}/${scenarioSlug}/activity`);
  await expect(
    page
      .getByRole('heading', { name: /meet the guest|catch the point/i })
      .first(),
  ).toBeVisible({ timeout: 30_000 });
  // The practice page auto-creates or recovers a session when five eligible
  // questions and qualifying conversation evidence are present.
}

test.describe
  .serial('FA03/P12-A19 Catch the Point contextual eligibility', () => {
  test.beforeAll(async () => {
    const smtp = await startTestSmtpServer();
    await seedE2eLearningFixtures(e2eDatabaseUrl());
    (test.info().project as unknown as Record<string, unknown>).__r41CtxSmtp =
      smtp;
  });

  test.afterAll(async () => {
    const extra = test.info().project as unknown as Record<string, unknown>;
    await (
      extra.__r41CtxSmtp as { close: () => Promise<void> } | undefined
    )?.close();
  });

  test('B04: insufficient eligible bank questions shows actionable recovery UI and creates no session', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await signInAsNewStudent(page);
    const before = await withSql(async (sql) => {
      const versionId = await getPublishedActivityVersionId(
        sql,
        'telephone-courtesy',
        'reservation-call',
      );
      await setPublishedQuestionEligibility(sql, versionId, 4);
      return countActivitySessions(sql);
    });

    // Route-level proof of the exact server-side insufficient-eligibility code.
    const problemResponse = await page.request.post('/api/v1/sessions', {
      data: {
        unitSlug: 'telephone-courtesy',
        scenarioSlug: 'reservation-call',
        activityType: 'activity',
      },
    });
    expect(problemResponse.status()).toBe(409);
    const problem = (await problemResponse.json()) as {
      code?: string;
      detail?: string;
      issues?: Array<{ code?: string; message?: string }>;
    };
    expect(problem.code).toBe('READINESS_FAILED');
    expect(problem.issues?.[0]?.code).toBe('INSUFFICIENT_QUESTION_CATEGORIES');
    expect(problem.detail).toContain('eligible question(s)');

    await startCatchThePointFromBrowser(page);
    await expect(
      page.getByText(INSUFFICIENT_QUESTIONS_COPY, { exact: true }).first(),
    ).toBeVisible({ timeout: 30_000 });
    await expect(
      page.getByRole('button', { name: 'Return to unit' }).first(),
    ).toBeVisible();
    await expect(
      page.getByText(INSUFFICIENT_QUESTIONS_API, { exact: true }),
    ).toHaveCount(0);
    expect(await withSql(countActivitySessions)).toBe(before);
  });

  test('B05: missing qualifying conversation shows prerequisite recovery and no session', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await signInAsNewStudent(page);
    const before = await withSql(async (sql) => {
      const versionId = await getPublishedActivityVersionId(
        sql,
        'telephone-courtesy',
        'reservation-call',
      );
      await setPublishedQuestionEligibility(sql, versionId, 5);
      return countActivitySessions(sql);
    });

    const problemResponse = await page.request.post('/api/v1/sessions', {
      data: {
        unitSlug: 'telephone-courtesy',
        scenarioSlug: 'reservation-call',
        activityType: 'activity',
      },
    });
    expect(problemResponse.status()).toBe(409);
    const problem = (await problemResponse.json()) as { code?: string };
    expect(problem.code).toBe('CONVERSATION_PREREQUISITE_REQUIRED');

    await startCatchThePointFromBrowser(page);
    await expect(
      page.getByText(PREREQUISITE_TITLE, { exact: true }),
    ).toBeVisible({
      timeout: 30_000,
    });
    await expect(
      page.getByRole('link', { name: PREREQUISITE_ACTION }),
    ).toBeVisible();
    expect(await withSql(countActivitySessions)).toBe(before);
  });

  test('B06: verified conversation evidence creates valid five-question package reconciled with DB', async ({
    page,
  }) => {
    test.setTimeout(180_000);
    await signInAsNewStudent(page);
    await withSql(async (sql) => {
      const versionId = await getPublishedActivityVersionId(
        sql,
        'telephone-courtesy',
        'reservation-call',
      );
      await setPublishedQuestionEligibility(sql, versionId, 5);
    });

    const conversationSlug = await createConversation(page, 'r41-ctx-prereq');
    await completeConversation(page, conversationSlug);

    await startCatchThePointFromBrowser(page);
    await expect
      .poll(
        async () =>
          withSql(async (sql) => {
            const rows = (await sql`
              SELECT slug FROM app.practice_sessions
               WHERE activity_type = 'activity'
               ORDER BY created_at DESC LIMIT 1
            `) as Array<{ slug: string }>;
            return rows[0]?.slug ?? null;
          }),
        { timeout: 30_000 },
      )
      .not.toBeNull();
    const activitySlug = await withSql(async (sql) => {
      const rows = (await sql`
        SELECT slug FROM app.practice_sessions
         WHERE activity_type = 'activity'
         ORDER BY created_at DESC LIMIT 1
      `) as Array<{ slug: string }>;
      return rows[0]!.slug;
    });

    const persisted = await withSql(async (sql) => {
      const rows = (await sql`
        SELECT ps.slug, ps.interaction_status, count(aq.session_id)::int AS question_count,
               count(DISTINCT aq.question_id)::int AS unique_questions
          FROM app.practice_sessions ps
          LEFT JOIN app.activity_session_questions aq ON aq.session_id = ps.id
         WHERE ps.slug = ${activitySlug}
         GROUP BY ps.slug, ps.interaction_status
      `) as Array<{
        slug: string;
        interaction_status: string;
        question_count: number;
        unique_questions: number;
      }>;
      return rows[0]!;
    });
    expect(persisted.slug).toBe(activitySlug);
    expect(persisted.question_count).toBe(5);
    expect(persisted.unique_questions).toBe(5);

    await page.goto(`/app/history/${activitySlug}`);
    await expect(
      page.getByText('Catch the Point', { exact: true }).first(),
    ).toBeVisible({ timeout: 30_000 });

    // Complete five deterministic answers via API and let the worker assess.
    for (let position = 1; position <= 5; position += 1) {
      const response = await page.request.post(
        `/api/v1/sessions/${activitySlug}/activity/answers`,
        {
          headers: {
            'idempotency-key': `r41-ctx-ans-${activitySlug}-${position}`,
          },
          data: { position, value: position % 2 === 0 },
        },
      );
      expect(
        response.ok(),
        `answer ${position} failed (${response.status()}): ${await response.text()}`,
      ).toBe(true);
    }
    await finishSession(page, activitySlug);
    await enqueueAssessment('activity', activitySlug);
    await waitForResultStatus(activitySlug, [
      'completed',
      'withheld',
      'failed',
    ]);
    const dbResult = await readResultRow(activitySlug);
    expect(['completed', 'withheld', 'failed']).toContain(dbResult.status);
    await page.goto(`/app/history/${activitySlug}`);
    const badge =
      dbResult.status === 'completed'
        ? 'Assessed'
        : dbResult.status === 'withheld'
          ? 'Withheld (NE)'
          : 'Assessment failed';
    await expect(page.getByText(badge, { exact: true }).first()).toBeVisible({
      timeout: 30_000,
    });
    expect(conversationSlug).toMatch(/^ses-/);
  });
});
