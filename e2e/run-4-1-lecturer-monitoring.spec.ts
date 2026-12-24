import { expect, test, type Page } from '@playwright/test';
import { SQL } from 'bun';
import { randomUUID } from 'node:crypto';
import { createPublishedConversationFixture } from '../tests/conversation/helpers/sealed-fixture';
import {
  createPublishedActivityFixture,
  type SealedActivityFixture,
} from '../tests/activity/helpers/sealed-activity-fixture';
import { e2eDatabaseUrl } from '../tests/integration/helpers';
import { createProfile } from '../tests/database/helpers';
import { registerStudent } from './support/auth';
import { signInAsLecturer } from './support/run-3-1-h5r';
import { readResearchConsentPolicyConfig } from '../src/features/privacy/research-consent';

const MARKER = `H5R41-${randomUUID().slice(0, 8)}`;
const CREATED_AT = '2026-12-18';

interface ExpectedRow {
  slug: string;
  student: string;
  activity: string;
  unit: string;
  status: string;
  score: string;
  createdAt: string;
  scenarioTitle: string;
  unitTitle: string;
}

interface RawRow {
  slug: string;
  name: string;
  activity_type: string;
  unit_slug: string;
  scenario_title: string;
  unit_title: string;
  assessment_status: string | null;
  final_score: string | null;
  created_at: Date;
}

const MONTH_NAMES_EN = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;
function formatExpectedScore(raw: string | null): string {
  if (raw === null || raw.trim() === '') return '';
  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) return '';
  const rounded = Math.round(parsed * 1000) / 1000;
  return String(rounded);
}
function formatEnUtcTimestamp(value: Date): string {
  const hours = String(value.getUTCHours()).padStart(2, '0');
  const minutes = String(value.getUTCMinutes()).padStart(2, '0');
  return `${MONTH_NAMES_EN[value.getUTCMonth()]} ${value.getUTCDate()}, ${value.getUTCFullYear()}, ${hours}:${minutes} UTC`;
}

/**
 * Independent raw SQL expectation for the browser-visible /admin/results rows.
 * Does not call any production list/statistics function.
 */
async function expectedRows(filters: {
  search?: string;
  student?: string;
  activity?: string;
  status?: string;
  fromDate?: string;
  toDate?: string;
  pageSize?: number;
  page?: number;
}): Promise<{ total: number; rows: ExpectedRow[] }> {
  const sql = new SQL(e2eDatabaseUrl(), { max: 1 });
  try {
    const conditions: string[] = [];
    const values: unknown[] = [];
    if (filters.student) {
      values.push(filters.student);
      conditions.push(`u.name = $${values.length}`);
    }
    if (filters.search) {
      values.push(`%${filters.search}%`);
      conditions.push(`(
          u.name ILIKE $${values.length} ESCAPE '\\'
          OR luv.title ILIKE $${values.length} ESCAPE '\\'
          OR sv.title ILIKE $${values.length} ESCAPE '\\'
          OR ps.slug ILIKE $${values.length} ESCAPE '\\'
        )`);
    }
    if (filters.activity) {
      values.push(filters.activity);
      conditions.push(`ps.activity_type = $${values.length}`);
    }
    if (filters.status) {
      values.push(filters.status);
      conditions.push(`ar.status = $${values.length}`);
    }
    if (filters.fromDate) {
      values.push(`${filters.fromDate}T00:00:00.000Z`);
      conditions.push(`ps.created_at >= $${values.length}::timestamptz`);
    }
    if (filters.toDate) {
      values.push(`${filters.toDate}T00:00:00.000Z`);
      conditions.push(
        `ps.created_at < ($${values.length}::timestamptz + interval '1 day')`,
      );
    }
    const policy = readResearchConsentPolicyConfig({
      ...process.env,
      RESEARCH_CONSENT_POLICY_VERSION:
        process.env.RESEARCH_CONSENT_POLICY_VERSION ?? 'r41-browser-consent-v1',
      RESEARCH_CONSENT_POLICY_TEXT_EN:
        process.env.RESEARCH_CONSENT_POLICY_TEXT_EN ?? 'e2e-test-policy',
      RESEARCH_CONSENT_POLICY_TEXT_ID:
        process.env.RESEARCH_CONSENT_POLICY_TEXT_ID ?? 'e2e-test-policy',
    });
    // Playwright's E2E server forces ISERVE_PRIVACY_APPROVED=true.
    const privacyApproved = true;
    if (privacyApproved && policy.configured && policy.version) {
      values.push(policy.version, policy.scope);
      conditions.push(`(
        ps.synthetic = true
        OR (
          EXISTS (
            SELECT 1 FROM app.ai_configuration_versions aiv_pin
            JOIN app.rubric_versions rv_pin
              ON rv_pin.id = aiv_pin.rubric_version_id
            WHERE aiv_pin.id = ps.ai_configuration_version_id
              AND rv_pin.approved_at IS NOT NULL
          )
          AND EXISTS (
            SELECT 1 FROM app.research_consents rc_active
            WHERE rc_active.subject_profile_id = ps.student_id
              AND rc_active.scope = $${values.length}
              AND rc_active.policy_version = $${values.length - 1}
              AND rc_active.decision = 'granted'
              AND rc_active.id = (
                SELECT rc_latest.id FROM app.research_consents rc_latest
                WHERE rc_latest.subject_profile_id = ps.student_id
                  AND rc_latest.scope = $${values.length}
                  AND rc_latest.policy_version = $${values.length - 1}
                ORDER BY rc_latest.recorded_at DESC, rc_latest.id DESC
                LIMIT 1
              )
          )
        )
      )`);
    } else {
      conditions.push('ps.synthetic = true');
    }
    conditions.push(`NOT (
      EXISTS (
        SELECT 1 FROM app.synthetic_provenance sp_any
        WHERE sp_any.unit_version_id = ps.unit_version_id
      )
      AND NOT (
        ps.synthetic = true
        AND EXISTS (
          SELECT 1 FROM app.synthetic_provenance sp_match
          WHERE sp_match.unit_version_id = ps.unit_version_id
            AND sp_match.activity_type = ps.activity_type
            AND sp_match.scenario_version_id = ps.scenario_version_id
            AND sp_match.configuration_version_id = ps.activity_configuration_version_id
            AND sp_match.ai_configuration_version_id = ps.ai_configuration_version_id
            AND sp_match.rubric_version_id = (
              SELECT aiv.rubric_version_id FROM app.ai_configuration_versions aiv
              WHERE aiv.id = ps.ai_configuration_version_id
            )
        )
      )
    )`);
    const where = conditions.length > 0 ? conditions.join(' AND ') : 'true';
    const from = `
      FROM app.practice_sessions ps
      JOIN app.user_profiles up ON up.id = ps.student_id
      JOIN app.users u ON u.id = up.auth_user_id
      JOIN app.learning_unit_versions luv ON luv.id = ps.unit_version_id
      JOIN app.learning_units lu ON lu.id = luv.unit_id
      JOIN app.scenario_versions sv ON sv.id = ps.scenario_version_id
      JOIN app.scenarios sc ON sc.id = sv.scenario_id
      LEFT JOIN app.assessment_results ar ON ar.session_id = ps.id
    `;
    const totalRows = (await sql.unsafe(
      `SELECT count(*)::int AS total ${from} WHERE ${where}`,
      values,
    )) as Array<{ total: number }>;
    const pageSize = filters.pageSize ?? 10;
    const offset = ((filters.page ?? 1) - 1) * pageSize;
    const rows = (await sql.unsafe(
      `SELECT ps.slug, u.name, ps.activity_type, lu.slug AS unit_slug,
              sv.title AS scenario_title, luv.title AS unit_title,
              ar.status AS assessment_status, ar.final_score::text, ps.created_at
         ${from} WHERE ${where}
        ORDER BY ps.created_at DESC, ps.id DESC
        LIMIT ${pageSize} OFFSET ${offset}`,
      values,
    )) as RawRow[];
    return {
      total: totalRows[0]?.total ?? 0,
      rows: rows.map((row) => ({
        slug: row.slug,
        student: row.name,
        activity:
          row.activity_type === 'conversation'
            ? 'Meet the Guest'
            : row.activity_type === 'activity'
              ? 'Catch the Point'
              : 'Language Boost',
        unit: row.unit_slug,
        scenarioTitle: row.scenario_title.replace(/^\[SYNTHETIC\]\s*/i, ''),
        unitTitle: row.unit_title.replace(/^\[SYNTHETIC\]\s*/i, ''),
        status: row.assessment_status ?? 'Pending',
        score: formatExpectedScore(row.final_score),
        createdAt: formatEnUtcTimestamp(row.created_at),
      })),
    };
  } finally {
    await sql.close({ timeout: 1 });
  }
}

interface SeededFixture {
  unitVersionId: string;
  scenarioVersionId: string;
  configurationVersionId: string;
  aiConfigurationVersionId: string;
  rubricVersionId: string;
}

async function seedBrowserRows(sql: SQL, studentId: string): Promise<void> {
  const conv = await createPublishedConversationFixture(sql, {
    synthetic: true,
  });
  const [lecturer] = (await sql`
    SELECT id FROM app.user_profiles WHERE role = 'lecturer' LIMIT 1
  `) as Array<{ id: string }>;
  const activity: SealedActivityFixture = await createPublishedActivityFixture(
    sql,
    {
      questionCount: 5,
      lecturerProfileId: lecturer!.id,
    },
  );

  const insertSession = async (input: {
    key: string;
    fixture: SeededFixture;
    activityType: 'conversation' | 'activity';
    assessment: { status: string; score: string | null } | null;
    createdAt: string;
  }) => {
    const slug = `ses-h5r41-${input.key}-${randomUUID().replaceAll('-', '')}`;
    await sql.begin(async (tx) => {
      const [session] = (await tx`
        INSERT INTO app.practice_sessions (
          student_id, slug, unit_version_id, scenario_version_id,
          activity_configuration_version_id, activity_type,
          ai_configuration_version_id, creation_key, interaction_status,
          end_reason, started_at, ended_at, synthetic, created_at, updated_at
        ) VALUES (
          ${studentId}, ${slug}, ${input.fixture.unitVersionId},
          ${input.fixture.scenarioVersionId}, ${input.fixture.configurationVersionId},
          ${input.activityType}, ${input.fixture.aiConfigurationVersionId},
          ${'h5r41-' + input.key}, 'finished', 'manual_finish',
          ${input.createdAt}::timestamptz, ${input.createdAt}::timestamptz + interval '1 second',
          true, ${input.createdAt}::timestamptz, ${input.createdAt}::timestamptz + interval '1 second'
        ) RETURNING id
      `) as Array<{ id: string }>;
      if (input.activityType === 'conversation') {
        await tx`
          INSERT INTO app.conversation_sessions (session_id) VALUES (${session.id})
        `;
      } else {
        await tx`
          INSERT INTO app.activity_sessions (
            session_id, configuration_version_id, selection_completed_at
          ) VALUES (
            ${session.id}, ${input.fixture.configurationVersionId},
            ${input.createdAt}::timestamptz
          )
        `;
      }
      if (input.assessment) {
        await tx`
          INSERT INTO app.assessment_results (
            session_id, rubric_version_id, ai_configuration_version_id,
            status, final_score, weighted_mean, cefr_level, feedback_status,
            score_schema_version, assessed_at
          ) VALUES (
            ${session.id}, ${input.fixture.rubricVersionId},
            ${input.fixture.aiConfigurationVersionId},
            ${input.assessment.status}, ${input.assessment.score},
            ${input.assessment.status === 'completed' ? input.assessment.score : null},
            ${input.assessment.status === 'completed' ? 'B1' : null}, 'pending', 1, now()
          )
        `;
      }
    });
    return slug;
  };

  // 5 rows: 2 conversations, 2 activities, 1 pending; distinct UTC dates for date filters.
  await insertSession({
    key: 'conv-completed',
    fixture: conv,
    activityType: 'conversation',
    assessment: { status: 'completed', score: '88' },
    createdAt: `${CREATED_AT}T10:00:00.000Z`,
  });
  await insertSession({
    key: 'conv-zero',
    fixture: conv,
    activityType: 'conversation',
    assessment: { status: 'completed', score: '0' },
    createdAt: `${CREATED_AT}T11:00:00.000Z`,
  });
  await insertSession({
    key: 'conv-withheld',
    fixture: conv,
    activityType: 'conversation',
    assessment: { status: 'withheld', score: null },
    createdAt: `${CREATED_AT}T12:00:00.000Z`,
  });
  await insertSession({
    key: 'act-completed',
    fixture: activity,
    activityType: 'activity',
    assessment: { status: 'completed', score: '72' },
    createdAt: '2026-12-19T09:00:00.000Z',
  });
  await insertSession({
    key: 'act-pending',
    fixture: activity,
    activityType: 'activity',
    assessment: null,
    createdAt: '2026-12-19T10:00:00.000Z',
  });
}

async function expectRowsMatch(
  page: Page,
  filters: Parameters<typeof expectedRows>[0],
): Promise<void> {
  const expected = await expectedRows(filters);
  const matchingCard = page
    .getByText('Matching results', { exact: true })
    .locator('xpath=ancestor::div[.//dd][1]');
  await expect(matchingCard.locator('dd').first()).toHaveText(
    String(expected.total),
  );
  if (expected.rows.length === 0) {
    await expect(
      page.getByText('No results match these filters', { exact: true }),
    ).toBeVisible();
    return;
  }
  for (const expectedRow of expected.rows) {
    const row = page
      .getByRole('row')
      .filter({ hasText: expectedRow.slug })
      .first();
    await expect(row).toBeVisible();
    await expect(row).toContainText(expectedRow.student);
    await expect(row).toContainText(expectedRow.activity);
    await expect(row).toContainText(expectedRow.scenarioTitle);
    await expect(row).toContainText(expectedRow.unitTitle);
    await expect(row).toContainText(expectedRow.createdAt);
    if (expectedRow.status !== 'Pending') {
      await expect(row).toContainText(new RegExp(expectedRow.status, 'i'));
    }
    if (expectedRow.score) {
      await expect(row).toContainText(expectedRow.score);
    }
  }
}

test.describe
  .serial('RUN 4.1 H5 lecturer monitoring browser reconciliation', () => {
  test('filters, pagination, reset and role access reconcile with independent SQL', async ({
    browser,
    page,
  }) => {
    const sql = new SQL(e2eDatabaseUrl(), { max: 1 });
    try {
      // Unsigned-in access is rejected before any role check.
      const anonymousContext = await browser.newContext();
      const anonymousPage = await anonymousContext.newPage();
      try {
        const denied = await anonymousPage.request.get('/api/v1/results');
        expect(denied.status()).toBe(401);
        await anonymousPage.goto('/admin/results');
        await expect(anonymousPage).toHaveURL(/\/login/);
      } finally {
        await anonymousContext.close();
      }

      // Real student-role account is denied 403 and cannot open admin results.
      const studentContext = await browser.newContext();
      const studentPage = await studentContext.newPage();
      try {
        await studentPage.goto('/register');
        await registerStudent(
          studentPage,
          'H5R41 Denied Student',
          `h5r41-denied-${MARKER.toLowerCase()}@example.test`,
        );
        const denied = await studentPage.request.get('/api/v1/results');
        expect(denied.status()).toBe(403);
        await studentPage
          .goto('/admin/results', { waitUntil: 'commit' })
          .catch(() => undefined);
        await expect(
          studentPage.getByText('Access denied', { exact: false }).first(),
        ).toBeVisible({ timeout: 15_000 });
        await expect(
          studentPage.getByRole('heading', { name: 'Learning Results' }),
        ).toHaveCount(0);
      } finally {
        await studentContext.close();
      }

      const student = await createProfile(sql, 'student');
      await sql`
        UPDATE app.users SET name = ${MARKER} WHERE id = ${student.authUserId}
      `;
      await seedBrowserRows(sql, student.profileId);
      await signInAsLecturer(page);
      await page.goto('/admin/results');
      await expect(
        page.getByRole('heading', { name: 'Learning Results' }),
      ).toBeVisible();

      // Baseline with no filters: all seeded rows are visible and match SQL.
      await expectRowsMatch(page, {});

      // Activity filter.
      await page.getByRole('combobox', { name: 'Activity' }).click();
      await page.getByRole('option', { name: 'Meet the Guest' }).click();
      await expectRowsMatch(page, { activity: 'conversation' });

      // Assessment status filter combined with activity.
      await page.getByRole('combobox', { name: 'Assessment status' }).click();
      await page.getByRole('option', { name: 'Completed' }).click();
      await expectRowsMatch(page, {
        activity: 'conversation',
        status: 'completed',
      });

      // Date range filter (half-open UTC days).
      await page
        .getByRole('textbox', { name: 'From date (UTC)' })
        .fill('2026-12-19');
      await page
        .getByRole('textbox', { name: 'To date (UTC, inclusive)' })
        .fill('2026-12-19');
      await expectRowsMatch(page, {
        activity: 'conversation',
        status: 'completed',
        fromDate: '2026-12-19',
        toDate: '2026-12-19',
      });

      // Reset all filters then search by literal session marker.
      await page.getByRole('button', { name: 'Reset filters' }).first().click();
      await expectRowsMatch(page, {});
      const search = page.getByPlaceholder('Name, unit, scenario');
      await search.fill('conv-zero');
      await expectRowsMatch(page, { search: 'conv-zero' });
      await search.fill('');
      await expectRowsMatch(page, {});

      // Pagination: default 10 per page -> page 1 then page 2 when needed.
      const totalRows = (await expectedRows({})).total;
      await expectRowsMatch(page, { pageSize: 10, page: 1 });
      if (totalRows > 10) {
        await page.getByRole('button', { name: 'Next', exact: true }).click();
        await expectRowsMatch(page, { pageSize: 10, page: 2 });
      }

      // Locale switch when available.
      const idLink = page
        .getByRole('link', { name: /Bahasa Indonesia|ID/ })
        .first();
      if (await idLink.count()) {
        await idLink.click();
        await expect(
          page.getByRole('heading', { name: 'Hasil Pembelajaran' }),
        ).toBeVisible();
      }
    } finally {
      await sql.close({ timeout: 1 });
    }
  });
});
