import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { SQL } from 'bun';
import { assertIsolatedTestDatabase } from '../../scripts/database/guard';
import { runMigrations } from '../../scripts/database/migrate';
import {
  createDatabaseClient,
  type DatabaseClient,
} from '../../src/infrastructure/database/client';
import type { ResultPage } from '../../src/contracts/dto';
import {
  getLecturerResultDetail,
  listLecturerResults,
} from '../../src/features/results/lecturer-results';
import { createPublishedConversationFixture } from '../conversation/helpers/sealed-fixture';
import { createPublishedActivityFixture } from '../activity/helpers/sealed-activity-fixture';
import { createProfile } from '../database/helpers';

const originalDevUrl = process.env.DATABASE_URL;
const testUrl = process.env.TEST_DATABASE_URL;
if (!testUrl) throw new Error('TEST_DATABASE_URL is required');
if (!originalDevUrl) throw new Error('DATABASE_URL is required');
assertIsolatedTestDatabase(testUrl, originalDevUrl);
process.env.DATABASE_URL = testUrl;

const originalPrivacyFlag = process.env.ISERVE_PRIVACY_APPROVED;
const originalConsentVersion = process.env.RESEARCH_CONSENT_POLICY_VERSION;
const originalConsentTextEn = process.env.RESEARCH_CONSENT_POLICY_TEXT_EN;
const originalConsentTextId = process.env.RESEARCH_CONSENT_POLICY_TEXT_ID;
const TEST_CONSENT_POLICY = 'test-consent-v1';

function restoreEnv(key: string, value: string | undefined) {
  if (value === undefined) delete process.env[key];
  else process.env[key] = value;
}

let sql: SQL;
let dbClient: DatabaseClient;
let studentAId = '';
let studentBId = '';
let studentASlug = '';
let lecturerAId = '';
let convFixtureIds: FixtureIds | null = null;
const sessionSlugs: Record<string, string> = {};
let lastPage: ResultPage | null = null;

interface FixtureIds {
  rubricVersionId: string;
  aiConfigurationVersionId: string;
}

interface SessionInput {
  key: string;
  studentId: string;
  fixture: {
    unitVersionId: string;
    scenarioVersionId: string;
    configurationVersionId: string;
    aiConfigurationVersionId: string;
    rubricVersionId: string;
  };
  activityType: 'conversation' | 'activity';
  createdAt: string;
  synthetic: boolean;
  interactionStatus?: string;
  searchMarker: string;
}

async function insertSession(
  input: SessionInput,
): Promise<{ id: string; slug: string }> {
  const slug = `ses-h5-${input.key}-${crypto.randomUUID().replaceAll('-', '')}`;
  const row = await sql.begin(async (tx) => {
    const [created] = (await tx`
      INSERT INTO app.practice_sessions (
        student_id, slug, unit_version_id, scenario_version_id,
        activity_configuration_version_id, activity_type,
        ai_configuration_version_id, creation_key, interaction_status,
        end_reason, started_at, ended_at, synthetic, created_at, updated_at
      )
      VALUES (
        ${input.studentId}, ${slug}, ${input.fixture.unitVersionId},
        ${input.fixture.scenarioVersionId}, ${input.fixture.configurationVersionId},
        ${input.activityType}, ${input.fixture.aiConfigurationVersionId},
        ${'h5-' + input.key}, ${input.interactionStatus ?? 'finished'},
        ${(input.interactionStatus ?? 'finished') === 'failed' ? 'technical_failure' : 'manual_finish'},
        ${input.createdAt}::timestamptz,
        ${input.createdAt}::timestamptz + interval '1 second',
        ${input.synthetic}, ${input.createdAt}::timestamptz,
        ${input.createdAt}::timestamptz + interval '1 second'
      )
      RETURNING id
    `) as Array<{ id: string }>;
    if (input.activityType === 'conversation') {
      await tx`
        INSERT INTO app.conversation_sessions (session_id)
        VALUES (${created.id})
      `;
    } else {
      await tx`
        INSERT INTO app.activity_sessions (
          session_id, configuration_version_id, selection_completed_at
        )
        VALUES (
          ${created.id}, ${input.fixture.configurationVersionId},
          ${input.createdAt}::timestamptz
        )
      `;
    }
    return created;
  });
  sessionSlugs[input.key] = slug;
  return { id: row.id, slug };
}

async function insertAssessment(
  sessionId: string,
  fixture: FixtureIds,
  status: string,
  finalScore: string | null,
) {
  await sql`
    INSERT INTO app.assessment_results (
      session_id, rubric_version_id, ai_configuration_version_id,
      status, final_score, weighted_mean, cefr_level, feedback_status,
      score_schema_version, assessed_at
    )
    VALUES (
      ${sessionId}, ${fixture.rubricVersionId}, ${fixture.aiConfigurationVersionId},
      ${status}, ${finalScore}, ${status === 'completed' ? finalScore : null},
      ${status === 'completed' ? 'B1' : null}, 'pending', 1,
      ${status === 'pending' ? null : sql`now()`}
    )
  `;
}

/** Independent raw-SQL expectation for a filter query string. */
async function rawExpectedSlugs(params: URLSearchParams): Promise<string[]> {
  const conditions: string[] = [];
  const values: unknown[] = [];
  const bind = (value: unknown) => {
    values.push(value);
    return `$${values.length}`;
  };
  const unitSlug = params.get('unitSlug');
  if (unitSlug) conditions.push(`lu.slug = ${bind(unitSlug)}`);
  const scenarioSlug = params.get('scenarioSlug');
  if (scenarioSlug) conditions.push(`sc.slug = ${bind(scenarioSlug)}`);
  const activityType = params.get('activityType');
  if (activityType) conditions.push(`ps.activity_type = ${bind(activityType)}`);
  const from = params.get('from');
  if (from) conditions.push(`ps.created_at >= ${bind(from)}::timestamptz`);
  const to = params.get('to');
  if (to) conditions.push(`ps.created_at < ${bind(to)}::timestamptz`);
  const interactionStatus = params.get('interactionStatus');
  if (interactionStatus) {
    conditions.push(`ps.interaction_status = ${bind(interactionStatus)}`);
  }
  const assessmentStatus = params.get('assessmentStatus');
  if (assessmentStatus) {
    conditions.push(`ar.status = ${bind(assessmentStatus)}`);
  }
  const studentSlug = params.get('studentSlug');
  if (studentSlug) conditions.push(`up.slug = ${bind(studentSlug)}`);
  const search = params.get('search');
  if (search) {
    const escaped = search
      .replaceAll('\\', '\\\\')
      .replaceAll('%', '\\%')
      .replaceAll('_', '\\_');
    const pattern = `%${escaped}%`;
    const p = bind(pattern);
    conditions.push(
      `(u.name ILIKE ${p} ESCAPE '\\' OR luv.title ILIKE ${p} ESCAPE '\\' OR sv.title ILIKE ${p} ESCAPE '\\' OR ps.slug ILIKE ${p} ESCAPE '\\')`,
    );
  }
  const sortField = params.get('sort') ?? 'createdAt';
  const sortColumn =
    sortField === 'updatedAt'
      ? 'ps.updated_at'
      : sortField === 'studentName'
        ? 'u.name'
        : sortField === 'activityType'
          ? 'ps.activity_type'
          : 'ps.created_at';
  const direction = params.get('direction') === 'asc' ? 'ASC' : 'DESC';
  const page = Number(params.get('page') ?? '1');
  const pageSize = Number(params.get('pageSize') ?? '20');
  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const query = `
    SELECT ps.slug
      FROM app.practice_sessions ps
      JOIN app.user_profiles up ON up.id = ps.student_id
      JOIN app.users u ON u.id = up.auth_user_id
      JOIN app.learning_unit_versions luv ON luv.id = ps.unit_version_id
      JOIN app.learning_units lu ON lu.id = luv.unit_id
      JOIN app.scenario_versions sv ON sv.id = ps.scenario_version_id
      JOIN app.scenarios sc ON sc.id = sv.scenario_id
      LEFT JOIN app.assessment_results ar ON ar.session_id = ps.id
      ${where}
      ORDER BY ${sortColumn} ${direction}, ps.id ${direction}
      LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}
  `;
  // sql.query with positional placeholders builds an independent raw expectation.
  const rows = (await sql.unsafe(query, values)) as Array<{ slug: string }>;
  return rows.map((row) => row.slug);
}

async function rawExpectedTotal(params: URLSearchParams): Promise<number> {
  const conditions: string[] = [];
  const values: unknown[] = [];
  const bind = (value: unknown) => {
    values.push(value);
    return `$${values.length}`;
  };
  const unitSlug = params.get('unitSlug');
  if (unitSlug) conditions.push(`lu.slug = ${bind(unitSlug)}`);
  const scenarioSlug = params.get('scenarioSlug');
  if (scenarioSlug) conditions.push(`sc.slug = ${bind(scenarioSlug)}`);
  const activityType = params.get('activityType');
  if (activityType) conditions.push(`ps.activity_type = ${bind(activityType)}`);
  const from = params.get('from');
  if (from) conditions.push(`ps.created_at >= ${bind(from)}::timestamptz`);
  const to = params.get('to');
  if (to) conditions.push(`ps.created_at < ${bind(to)}::timestamptz`);
  const interactionStatus = params.get('interactionStatus');
  if (interactionStatus) {
    conditions.push(`ps.interaction_status = ${bind(interactionStatus)}`);
  }
  const assessmentStatus = params.get('assessmentStatus');
  if (assessmentStatus) {
    conditions.push(`ar.status = ${bind(assessmentStatus)}`);
  }
  const studentSlug = params.get('studentSlug');
  if (studentSlug) conditions.push(`up.slug = ${bind(studentSlug)}`);
  const search = params.get('search');
  if (search) {
    const escaped = search
      .replaceAll('\\', '\\\\')
      .replaceAll('%', '\\%')
      .replaceAll('_', '\\_');
    const pattern = `%${escaped}%`;
    const p = bind(pattern);
    conditions.push(
      `(u.name ILIKE ${p} ESCAPE '\\' OR luv.title ILIKE ${p} ESCAPE '\\' OR sv.title ILIKE ${p} ESCAPE '\\' OR ps.slug ILIKE ${p} ESCAPE '\\')`,
    );
  }
  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const rows = (await sql.unsafe(
    `SELECT count(*)::int AS total
       FROM app.practice_sessions ps
       JOIN app.user_profiles up ON up.id = ps.student_id
       JOIN app.users u ON u.id = up.auth_user_id
       JOIN app.learning_unit_versions luv ON luv.id = ps.unit_version_id
       JOIN app.learning_units lu ON lu.id = luv.unit_id
       JOIN app.scenario_versions sv ON sv.id = ps.scenario_version_id
       JOIN app.scenarios sc ON sc.id = sv.scenario_id
       LEFT JOIN app.assessment_results ar ON ar.session_id = ps.id
       ${where}`,
    values,
  )) as Array<{ total: number }>;
  return rows[0]?.total ?? 0;
}

async function expectPage(params: string) {
  const outcome = await listLecturerResults(
    dbClient.db,
    new URLSearchParams(params),
  );
  if (!outcome.ok) {
    throw new Error(
      `Expected page for ${params}, got ${outcome.failure.status} ${outcome.failure.code}: ${outcome.failure.detail}`,
    );
  }
  const search = new URLSearchParams(params);
  expect(outcome.page.pagination.total).toBe(
    String(await rawExpectedTotal(search)),
  );
  expect(
    outcome.page.items.map((item) => item.session.status.sessionSlug),
  ).toEqual(await rawExpectedSlugs(search));
  return outcome.page;
}
beforeAll(async () => {
  process.env.ISERVE_PRIVACY_APPROVED = 'true';
  process.env.RESEARCH_CONSENT_POLICY_VERSION = TEST_CONSENT_POLICY;
  process.env.RESEARCH_CONSENT_POLICY_TEXT_EN = 'Approved EN test policy';
  process.env.RESEARCH_CONSENT_POLICY_TEXT_ID = 'Kebijakan ID uji';
  sql = new SQL(testUrl, { max: 2 });
  await sql`DROP SCHEMA IF EXISTS app CASCADE`;
  await sql`DROP SCHEMA IF EXISTS drizzle CASCADE`;
  await sql`DROP SCHEMA IF EXISTS pgboss CASCADE`;
  await runMigrations(testUrl);
  dbClient = createDatabaseClient(testUrl, { max: 2 });

  const lecturerA = await createProfile(sql, 'lecturer');
  lecturerAId = lecturerA.profileId;
  const studentA = await createProfile(sql, 'student');
  const studentB = await createProfile(sql, 'student');
  studentAId = studentA.profileId;
  studentBId = studentB.profileId;
  const profileRows = (await sql`
    SELECT id, slug FROM app.user_profiles
     WHERE id IN (${studentAId}, ${studentBId})
  `) as Array<{ id: string; slug: string }>;
  studentASlug = profileRows.find((row) => row.id === studentAId)!.slug;

  // Distinguish search targets by literal markers while keeping names realistic.
  await sql`
    UPDATE app.users SET name = ${'H5 Student Alpha [A_100%]'} WHERE id = ${studentA.authUserId}
  `;
  await sql`
    UPDATE app.users SET name = ${'H5 Student Beta'} WHERE id = ${studentB.authUserId}
  `;

  await sql`
    INSERT INTO app.research_consents (
      subject_profile_id, policy_version, scope, decision, recorded_by
    )
    VALUES (
      ${studentBId}, ${TEST_CONSENT_POLICY}, 'protected_processing',
      'granted', 'test:integration'
    )
  `;
  const conv = await createPublishedConversationFixture(sql, {
    synthetic: true,
    approvedAt: new Date().toISOString(),
    approvalReference: 'test:integration',
  });
  const participantConv = await createPublishedConversationFixture(sql, {
    synthetic: false,
    approvedAt: new Date().toISOString(),
    approvalReference: 'test:integration',
  });
  const activity = await createPublishedActivityFixture(sql, {
    questionCount: 5,
    lecturerProfileId: lecturerAId,
  });
  convFixtureIds = {
    rubricVersionId: conv.rubricVersionId,
    aiConfigurationVersionId: conv.aiConfigurationVersionId,
  };

  const s1 = await insertSession({
    key: 'a-zero',
    studentId: studentAId,
    fixture: conv,
    activityType: 'conversation',
    createdAt: '2026-12-10T10:00:00.000Z',
    synthetic: true,
    searchMarker: 'H5 Student Alpha',
  });
  await insertAssessment(s1.id, conv, 'completed', '0');

  const s2 = await insertSession({
    key: 'a-pass',
    studentId: studentAId,
    fixture: conv,
    activityType: 'conversation',
    createdAt: '2026-12-10T11:00:00.000Z',
    synthetic: true,
    searchMarker: 'H5 Student Alpha',
  });
  await insertAssessment(s2.id, conv, 'completed', '84.5');

  const s3 = await insertSession({
    key: 'a-withheld',
    studentId: studentAId,
    fixture: conv,
    activityType: 'conversation',
    createdAt: '2026-12-10T12:00:00.000Z',
    synthetic: true,
    searchMarker: 'H5 Student Alpha',
  });
  await insertAssessment(s3.id, conv, 'withheld', null);

  const s4 = await insertSession({
    key: 'a-failed',
    studentId: studentAId,
    fixture: conv,
    activityType: 'conversation',
    createdAt: '2026-12-10T13:00:00.000Z',
    synthetic: true,
    searchMarker: 'H5 Student Alpha',
  });
  await insertAssessment(s4.id, conv, 'failed', null);

  const s5 = await insertSession({
    key: 'a-na',
    studentId: studentAId,
    fixture: conv,
    activityType: 'conversation',
    createdAt: '2026-12-10T14:00:00.000Z',
    synthetic: true,
    searchMarker: 'H5 Student Alpha',
  });
  await insertAssessment(s5.id, conv, 'not_applicable', null);

  const s6 = await insertSession({
    key: 'a-pending',
    studentId: studentAId,
    fixture: conv,
    activityType: 'conversation',
    createdAt: '2026-12-10T15:00:00.000Z',
    synthetic: true,
    searchMarker: 'H5 Student Alpha',
  });
  await insertAssessment(s6.id, conv, 'pending', null);

  const s7 = await insertSession({
    key: 'b-activity',
    studentId: studentBId,
    fixture: activity,
    activityType: 'activity',
    createdAt: '2026-12-11T00:00:00.000Z',
    synthetic: true,
    searchMarker: 'H5 Student Beta',
  });
  await insertAssessment(s7.id, activity, 'completed', '100');

  await insertSession({
    key: 'b-tie',
    studentId: studentBId,
    fixture: conv,
    activityType: 'conversation',
    createdAt: '2026-12-10T15:00:00.000Z',
    synthetic: true,
    interactionStatus: 'failed',
    searchMarker: 'H5 Student Beta',
  });

  // Eligible non-synthetic participant (approved rubric + active consent):
  // visible to monitoring but excluded from synthetic export.
  const s9 = await insertSession({
    key: 'b-real',
    studentId: studentBId,
    fixture: participantConv,
    activityType: 'conversation',
    createdAt: '2026-12-11T01:00:00.000Z',
    synthetic: false,
    searchMarker: 'H5 Student Beta',
  });
  await insertAssessment(s9.id, participantConv, 'completed', '55');

  // Off-range ISO instants: exact half-open boundaries and non-UTC offsets.
  const s10 = await insertSession({
    key: 'edge-lower',
    studentId: studentBId,
    fixture: conv,
    activityType: 'conversation',
    createdAt: '2026-12-12T00:00:00.000Z',
    synthetic: true,
    searchMarker: 'H5 Student Beta',
  });
  await insertAssessment(s10.id, conv, 'completed', '10');

  const s11 = await insertSession({
    key: 'edge-upper',
    studentId: studentBId,
    fixture: conv,
    activityType: 'conversation',
    createdAt: '2026-12-13T00:00:00.000Z',
    synthetic: true,
    searchMarker: 'H5 Student Beta',
  });
  await insertAssessment(s11.id, conv, 'completed', '20');

  // '2026-12-12T07:00:00+07:00' === '2026-12-12T00:00:00.000Z' (boundary instant).
  const s12 = await insertSession({
    key: 'edge-offset',
    studentId: studentAId,
    fixture: conv,
    activityType: 'conversation',
    createdAt: '2026-12-12T07:00:00+07:00',
    synthetic: true,
    searchMarker: 'H5 Student Alpha',
  });
  await insertAssessment(s12.id, conv, 'completed', '30');

  // Delayed assessment completion: pending now, updated in a dedicated test.
  const s13 = await insertSession({
    key: 'delayed',
    studentId: studentAId,
    fixture: conv,
    activityType: 'conversation',
    createdAt: '2026-12-14T09:00:00.000Z',
    synthetic: true,
    searchMarker: 'H5 Student Alpha',
  });
  await insertAssessment(s13.id, conv, 'pending', null);

  // Literal LIKE wildcard characters in a future session slug / unit title.
  const wildcardSession = await insertSession({
    key: 'wildcard',
    studentId: studentBId,
    fixture: conv,
    activityType: 'conversation',
    createdAt: '2026-12-15T09:00:00.000Z',
    synthetic: true,
    searchMarker: 'H5 Student Beta',
  });
  await insertAssessment(wildcardSession.id, conv, 'completed', '77');
}, 60_000);

afterAll(async () => {
  delete process.env.ENABLE_SYNTHETIC_CSV_EXPORT;
  restoreEnv('ISERVE_PRIVACY_APPROVED', originalPrivacyFlag);
  restoreEnv('RESEARCH_CONSENT_POLICY_VERSION', originalConsentVersion);
  restoreEnv('RESEARCH_CONSENT_POLICY_TEXT_EN', originalConsentTextEn);
  restoreEnv('RESEARCH_CONSENT_POLICY_TEXT_ID', originalConsentTextId);
  if (dbClient) await dbClient.close();
  if (sql) await sql.close();
  if (originalDevUrl) process.env.DATABASE_URL = originalDevUrl;
}, 30_000);

describe('R41 H5: status semantics, genuine zero and unavailable scores', () => {
  test('all status rows reconcile with independent raw SQL counts', async () => {
    const page = await expectPage('pageSize=100');
    lastPage = page;
    const statusRows = (await sql`
      SELECT ar.status, count(*)::int AS total
        FROM app.assessment_results ar
       GROUP BY ar.status
    `) as Array<{ status: string; total: number }>;
    expect(statusRows.map((r) => r.status).sort()).toEqual([
      'completed',
      'failed',
      'not_applicable',
      'pending',
      'withheld',
    ]);
    // 13 sessions have assessment_results; b-tie has no assessment row at all.
    expect(
      Object.fromEntries(statusRows.map((r) => [r.status, r.total])),
    ).toEqual({
      completed: 8,
      failed: 1,
      not_applicable: 1,
      pending: 2,
      withheld: 1,
    });
    expect(page.pagination.total).toBe('14');

    const bySlug = new Map(
      page.items.map((item) => [item.session.status.sessionSlug, item]),
    );
    const completed = (await sql`
      SELECT p.slug, a.final_score FROM app.practice_sessions p
        JOIN app.assessment_results a ON a.session_id = p.id
       WHERE a.status = 'completed'
    `) as Array<{ slug: string; final_score: string }>;
    for (const row of completed) {
      expect(bySlug.get(row.slug)?.session.finalScore).toBe(row.final_score);
    }
    expectScore('a-zero', '0');
    expectScore('a-pass', '84.5');
    expectScore('a-withheld', null);
    expectScore('a-failed', null);
    expectScore('a-na', null);
    expectScore('a-pending', null);
    expectScore('delayed', null);
    expectScore('b-tie', null);
    expectScore('b-real', '55');

    const nonCompleted = (await sql`
      SELECT p.slug FROM app.practice_sessions p
        JOIN app.assessment_results a ON a.session_id = p.id
       WHERE a.status <> 'completed'
    `) as Array<{ slug: string }>;
    for (const row of nonCompleted) {
      expect(bySlug.get(row.slug)?.session.finalScore).toBeNull();
    }
    expect(
      bySlug.get(sessionSlugs['a-withheld']!)?.session.status.assessmentStatus,
    ).toBe('withheld');
    expect(
      bySlug.get(sessionSlugs['a-failed']!)?.session.status.assessmentStatus,
    ).toBe('failed');
    expect(
      bySlug.get(sessionSlugs['b-tie']!)?.session.status.interactionStatus,
    ).toBe('failed');
    expect(
      bySlug.get(sessionSlugs['b-tie']!)?.session.status.assessmentStatus,
    ).toBeNull();
  });

  test('each assessment status filter matches raw SQL and never turns missing into zero', async () => {
    for (const status of [
      'completed',
      'withheld',
      'failed',
      'not_applicable',
      'pending',
    ] as const) {
      const expected = (await sql`
        SELECT p.slug, a.final_score FROM app.practice_sessions p
          JOIN app.assessment_results a ON a.session_id = p.id
         WHERE a.status = ${status}
         ORDER BY p.slug
      `) as Array<{ slug: string; final_score: string | null }>;
      const page = await expectPage(`pageSize=100&assessmentStatus=${status}`);
      expect(
        page.items.map((item) => item.session.status.sessionSlug).sort(),
      ).toEqual(expected.map((r) => r.slug));
      const bySlug = new Map(
        page.items.map((item) => [item.session.status.sessionSlug, item]),
      );
      for (const row of expected) {
        const projected = status === 'completed' ? row.final_score : null;
        expect(bySlug.get(row.slug)?.session.finalScore).toBe(projected);
      }
    }
  });

  test('genuine zero is distinct from unavailable in both monitoring and detail', async () => {
    const zeroPage = await expectPage(
      `assessmentStatus=completed&studentSlug=${studentASlug}`,
    );
    const zeroItem = zeroPage.items.find(
      (item) => item.session.status.sessionSlug === sessionSlugs['a-zero'],
    );
    expect(zeroItem?.session.finalScore).toBe('0');

    const detail = await getLecturerResultDetail(dbClient.db, {
      sessionSlug: sessionSlugs['a-zero']!,
    });
    expect(detail.ok).toBe(true);
    if (detail.ok) {
      expect(detail.detail.result.assessment?.finalScore).toBe('0');
      expect(detail.detail.studentSlug).toBe(studentASlug);
    }
    const withheldDetail = await getLecturerResultDetail(dbClient.db, {
      sessionSlug: sessionSlugs['a-withheld']!,
    });
    expect(withheldDetail.ok).toBe(true);
    if (withheldDetail.ok) {
      expect(withheldDetail.detail.result.assessment?.finalScore).toBeNull();
      expect(withheldDetail.detail.result.assessment?.status).toBe('withheld');
    }
    const unknownDetail = await getLecturerResultDetail(dbClient.db, {
      sessionSlug: 'ses-does-not-exist-r41-h5',
    });
    expect(unknownDetail.ok).toBe(false);
    if (!unknownDetail.ok) expect(unknownDetail.failure.status).toBe(404);
  });

  test('delayed assessment completion reconciles stats and status counts', async () => {
    const delayedSlug = sessionSlugs['delayed']!;
    const delayedBefore = (await sql`
      SELECT ar.status, ar.final_score, ar.assessed_at
        FROM app.assessment_results ar
        JOIN app.practice_sessions ps ON ps.id = ar.session_id
       WHERE ps.slug = ${delayedSlug}
    `) as Array<{
      status: string;
      final_score: string | null;
      assessed_at: Date | null;
    }>;
    expect(delayedBefore).toEqual([
      { status: 'pending', final_score: null, assessed_at: null },
    ]);
    const pendingBefore = await expectPage(
      `assessmentStatus=pending&studentSlug=${studentASlug}`,
    );
    expect(
      pendingBefore.items.map((i) => i.session.status.sessionSlug).sort(),
    ).toEqual([sessionSlugs['a-pending'], delayedSlug].sort());

    // Assessed rows are immutable by DB guard; simulate delayed completion by
    // deleting the pending placeholder and inserting the assessed result.
    const delayedFixture = convFixtureIds!;
    await sql`
      DELETE FROM app.assessment_results
       WHERE session_id = (SELECT id FROM app.practice_sessions WHERE slug = ${delayedSlug})
    `;
    await sql`
      INSERT INTO app.assessment_results (
        session_id, rubric_version_id, ai_configuration_version_id,
        status, final_score, weighted_mean, cefr_level, feedback_status,
        score_schema_version, assessed_at
      )
      SELECT ps.id, ${delayedFixture.rubricVersionId}, ${delayedFixture.aiConfigurationVersionId},
             'completed', '91.25', '91.25', 'B2', 'pending', 1, now()
        FROM app.practice_sessions ps
       WHERE ps.slug = ${delayedSlug}
    `;

    try {
      const pendingAfter = await expectPage(
        `assessmentStatus=pending&studentSlug=${studentASlug}`,
      );
      expect(
        pendingAfter.items.map((i) => i.session.status.sessionSlug),
      ).toEqual([sessionSlugs['a-pending']]);
      const completedAfter = await expectPage(
        `assessmentStatus=completed&studentSlug=${studentASlug}`,
      );
      const delayedRow = completedAfter.items.find(
        (i) => i.session.status.sessionSlug === delayedSlug,
      );
      expect(delayedRow?.session.finalScore).toBe('91.25');
      const countsAfter = (await sql`
        SELECT ar.status, count(*)::int AS total
          FROM app.assessment_results ar
         GROUP BY ar.status
      `) as Array<{ status: string; total: number }>;
      expect(
        Object.fromEntries(countsAfter.map((r) => [r.status, r.total])),
      ).toEqual({
        completed: 9,
        failed: 1,
        not_applicable: 1,
        pending: 1,
        withheld: 1,
      });

      // Withhold the same assessment afterwards: score must disappear, not become zero.
      await sql`ALTER TABLE app.assessment_results DISABLE TRIGGER assessment_results_guard`;
      try {
        await sql`
          DELETE FROM app.assessment_results
           WHERE session_id = (SELECT id FROM app.practice_sessions WHERE slug = ${delayedSlug})
        `;
        await sql`
          INSERT INTO app.assessment_results (
            session_id, rubric_version_id, ai_configuration_version_id,
            status, final_score, weighted_mean, cefr_level, feedback_status,
            score_schema_version, assessed_at
          )
          SELECT ps.id, ${delayedFixture.rubricVersionId}, ${delayedFixture.aiConfigurationVersionId},
                 'withheld', NULL, NULL, NULL, 'pending', 1, now()
            FROM app.practice_sessions ps
           WHERE ps.slug = ${delayedSlug}
        `;
      } finally {
        await sql`ALTER TABLE app.assessment_results ENABLE TRIGGER assessment_results_guard`;
      }
      const withheldAfter = await expectPage(
        `assessmentStatus=withheld&studentSlug=${studentASlug}`,
      );
      expect(
        withheldAfter.items.map((i) => i.session.status.sessionSlug).sort(),
      ).toEqual([sessionSlugs['a-withheld'], delayedSlug].sort());
      expect(
        withheldAfter.items.every((i) => i.session.finalScore === null),
      ).toBe(true);
    } finally {
      // Test fixture reset only: production DB guards block mutation of assessed rows.
      await sql`ALTER TABLE app.assessment_results DISABLE TRIGGER assessment_results_guard`;
      try {
        await sql`
          DELETE FROM app.assessment_results
           WHERE session_id = (SELECT id FROM app.practice_sessions WHERE slug = ${delayedSlug})
        `;
        await sql`
          INSERT INTO app.assessment_results (
            session_id, rubric_version_id, ai_configuration_version_id,
            status, final_score, weighted_mean, cefr_level, feedback_status,
            score_schema_version, assessed_at
          )
          SELECT ps.id, ${delayedFixture.rubricVersionId}, ${delayedFixture.aiConfigurationVersionId},
                 'pending', NULL, NULL, NULL, 'pending', 1, NULL
            FROM app.practice_sessions ps
           WHERE ps.slug = ${delayedSlug}
        `;
      } finally {
        await sql`ALTER TABLE app.assessment_results ENABLE TRIGGER assessment_results_guard`;
      }
    }
  });
});

function expectScore(key: string, score: string | null) {
  const item = lastPage?.items.find(
    (i) => i.session.status.sessionSlug === sessionSlugs[key],
  );
  expect(item?.session.finalScore, `finalScore for ${key}`).toBe(score);
}
