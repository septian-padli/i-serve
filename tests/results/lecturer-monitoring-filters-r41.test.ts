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
  exportLecturerResultsCsv,
  listLecturerResults,
} from '../../src/features/results/lecturer-results';
import { createPublishedConversationFixture } from '../conversation/helpers/sealed-fixture';
import { createProfile } from '../database/helpers';
import { createPublishedActivityFixture } from '../activity/helpers/sealed-activity-fixture';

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
let studentBSlug = '';
let convUnitSlug = '';
let convScenarioSlug = '';
let activityUnitSlug = '';
let activityScenarioSlug = '';
const sessionSlugs: Record<string, string> = {};

interface Fixture {
  unitSlug: string;
  scenarioSlug: string;
  unitVersionId: string;
  scenarioVersionId: string;
  configurationVersionId: string;
  aiConfigurationVersionId: string;
  rubricVersionId: string;
}

interface SessionInput {
  key: string;
  studentId: string;
  fixture: Fixture;
  activityType: 'conversation' | 'activity';
  createdAt: string;
  synthetic: boolean;
  interactionStatus?: string;
}

async function insertSession(input: SessionInput): Promise<string> {
  const slug = `ses-h5b-${input.key}-${crypto.randomUUID().replaceAll('-', '')}`;
  await sql.begin(async (tx) => {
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
        ${'h5b-' + input.key}, ${input.interactionStatus ?? 'finished'},
        ${(input.interactionStatus ?? 'finished') === 'failed' ? 'technical_failure' : 'manual_finish'},
        ${input.createdAt}::timestamptz,
        ${input.createdAt}::timestamptz + interval '1 second',
        ${input.synthetic}, ${input.createdAt}::timestamptz,
        ${input.createdAt}::timestamptz + interval '1 second'
      )
      RETURNING id
    `) as Array<{ id: string }>;
    if (input.activityType === 'conversation') {
      await tx`INSERT INTO app.conversation_sessions (session_id) VALUES (${created.id})`;
    } else {
      await tx`
        INSERT INTO app.activity_sessions (
          session_id, configuration_version_id, selection_completed_at
        )
        VALUES (${created.id}, ${input.fixture.configurationVersionId}, ${input.createdAt}::timestamptz)
      `;
    }
  });
  sessionSlugs[input.key] = slug;
  return slug;
}

async function insertAssessment(
  sessionSlug: string,
  fixture: Fixture,
  status: string,
  finalScore: string | null,
) {
  await sql`
    INSERT INTO app.assessment_results (
      session_id, rubric_version_id, ai_configuration_version_id,
      status, final_score, weighted_mean, cefr_level, feedback_status,
      score_schema_version, assessed_at
    )
    SELECT ps.id, ${fixture.rubricVersionId}, ${fixture.aiConfigurationVersionId},
           ${status}, ${finalScore}, ${status === 'completed' ? finalScore : null},
           ${status === 'completed' ? 'B1' : null}, 'pending', 1,
           ${status === 'pending' ? null : sql`now()`}
      FROM app.practice_sessions ps
     WHERE ps.slug = ${sessionSlug}
  `;
}

/** Independent raw-SQL predicate set — never calls production filter builders. */
function rawConditions(params: URLSearchParams): {
  where: string;
  values: unknown[];
} {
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
  return {
    where: conditions.length ? `WHERE ${conditions.join(' AND ')}` : '',
    values,
  };
}

const FROM_CLAUSE = `
  FROM app.practice_sessions ps
  JOIN app.user_profiles up ON up.id = ps.student_id
  JOIN app.users u ON u.id = up.auth_user_id
  JOIN app.learning_unit_versions luv ON luv.id = ps.unit_version_id
  JOIN app.learning_units lu ON lu.id = luv.unit_id
  JOIN app.scenario_versions sv ON sv.id = ps.scenario_version_id
  JOIN app.scenarios sc ON sc.id = sv.scenario_id
  LEFT JOIN app.assessment_results ar ON ar.session_id = ps.id
`;

async function rawExpected(params: URLSearchParams, syntheticOnly: boolean) {
  const { where, values } = rawConditions(params);
  const nextValues = [...values];
  const syntheticClause = syntheticOnly ? ` AND ps.synthetic = true` : '';
  const combined = `${where}${where ? ' AND' : 'WHERE'} true${syntheticClause}`;
  const sortField = params.get('sort') ?? 'createdAt';
  const sortColumn =
    sortField === 'updatedAt'
      ? 'ps.updated_at'
      : sortField === 'studentName'
        ? 'u.name'
        : sortField === 'activityType'
          ? 'ps.activity_type'
          : 'ps.created_at';
  const direction = syntheticOnly
    ? 'DESC'
    : params.get('direction') === 'asc'
      ? 'ASC'
      : 'DESC';
  const page = Number(params.get('page') ?? '1');
  const pageSize = Number(params.get('pageSize') ?? '20');
  const totalRows = (await sql.unsafe(
    `SELECT count(*)::int AS total ${FROM_CLAUSE} ${combined}`,
    nextValues,
  )) as Array<{ total: number }>;
  const rows = (await sql.unsafe(
    `SELECT ps.id, ps.slug ${FROM_CLAUSE} ${combined}
      ORDER BY ${sortColumn} ${direction}, ps.id ${direction}
      LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}`,
    nextValues,
  )) as Array<{ id: string; slug: string }>;
  return {
    total: totalRows[0]?.total ?? 0,
    slugs: rows.map((r) => r.slug),
    ids: rows.map((r) => r.id),
  };
}

async function expectPage(params: string): Promise<ResultPage> {
  const outcome = await listLecturerResults(
    dbClient.db,
    new URLSearchParams(params),
  );
  if (!outcome.ok) {
    throw new Error(
      `Expected page for ${params}, got ${outcome.failure.status} ${outcome.failure.code}: ${outcome.failure.detail}`,
    );
  }
  const expected = await rawExpected(new URLSearchParams(params), false);
  expect(outcome.page.pagination.total, `total for ${params}`).toBe(
    String(expected.total),
  );
  expect(
    outcome.page.items.map((item) => item.session.status.sessionSlug),
    `slugs for ${params}`,
  ).toEqual(expected.slugs);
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

  const lecturer = await createProfile(sql, 'lecturer');
  const studentA = await createProfile(sql, 'student');
  const studentB = await createProfile(sql, 'student');
  studentAId = studentA.profileId;
  studentBId = studentB.profileId;
  const profiles = (await sql`
    SELECT id, slug FROM app.user_profiles WHERE id IN (${studentAId}, ${studentBId})
  `) as Array<{ id: string; slug: string }>;
  studentASlug = profiles.find((p) => p.id === studentAId)!.slug;
  studentBSlug = profiles.find((p) => p.id === studentBId)!.slug;
  await sql`
    UPDATE app.users SET name = ${'H5B Searchable Alpha'}
     WHERE id = ${studentA.authUserId}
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
    lecturerProfileId: lecturer.profileId,
  });
  convUnitSlug = conv.unitSlug;
  convScenarioSlug = conv.scenarioSlug;
  activityUnitSlug = activity.unitSlug;
  activityScenarioSlug = activity.scenarioSlug;

  const s1 = await insertSession({
    key: 'a-1',
    studentId: studentAId,
    fixture: conv,
    activityType: 'conversation',
    createdAt: '2026-12-10T10:00:00.000Z',
    synthetic: true,
  });
  await insertAssessment(s1, conv, 'completed', '0');

  const s2 = await insertSession({
    key: 'a-2',
    studentId: studentAId,
    fixture: conv,
    activityType: 'conversation',
    createdAt: '2026-12-10T11:00:00.000Z',
    synthetic: true,
  });
  await insertAssessment(s2, conv, 'completed', '88');

  const s3 = await insertSession({
    key: 'a-3',
    studentId: studentAId,
    fixture: conv,
    activityType: 'conversation',
    createdAt: '2026-12-10T12:00:00.000Z',
    synthetic: true,
  });
  await insertAssessment(s3, conv, 'withheld', null);

  const s4 = await insertSession({
    key: 'a-4',
    studentId: studentAId,
    fixture: conv,
    activityType: 'conversation',
    createdAt: '2026-12-10T13:00:00.000Z',
    synthetic: true,
  });
  await insertAssessment(s4, conv, 'pending', null);

  const s5 = await insertSession({
    key: 'b-act',
    studentId: studentBId,
    fixture: activity,
    activityType: 'activity',
    createdAt: '2026-12-11T00:00:00.000Z',
    synthetic: true,
  });
  await insertAssessment(s5, activity, 'completed', '70');

  const s6 = await insertSession({
    key: 'b-real',
    studentId: studentBId,
    fixture: participantConv,
    activityType: 'conversation',
    createdAt: '2026-12-11T01:00:00.000Z',
    synthetic: false,
  });
  await insertAssessment(s6, participantConv, 'completed', '62');

  const s7 = await insertSession({
    key: 'edge-from',
    studentId: studentBId,
    fixture: conv,
    activityType: 'conversation',
    createdAt: '2026-12-12T00:00:00.000Z',
    synthetic: true,
    interactionStatus: 'failed',
  });
  await insertAssessment(s7, conv, 'completed', '50');

  const s8 = await insertSession({
    key: 'edge-to',
    studentId: studentBId,
    fixture: conv,
    activityType: 'conversation',
    createdAt: '2026-12-13T00:00:00.000Z',
    synthetic: true,
  });
  await insertAssessment(s8, conv, 'completed', '40');

  // Same instant as edge-from expressed in +07:00 offset.
  const s9 = await insertSession({
    key: 'edge-offset',
    studentId: studentAId,
    fixture: conv,
    activityType: 'conversation',
    createdAt: '2026-12-12T07:00:00+07:00',
    synthetic: true,
  });
  await insertAssessment(s9, conv, 'completed', '25');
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

describe('R41 H5: individual and combined filters, pagination, dates, export parity', () => {
  test('individual filters match independent raw SQL', async () => {
    const cases = [
      `unitSlug=${convUnitSlug}`,
      `unitSlug=${activityUnitSlug}`,
      `unitSlug=${convUnitSlug}&scenarioSlug=${convScenarioSlug}`,
      `unitSlug=${activityUnitSlug}&scenarioSlug=${activityScenarioSlug}`,
      'activityType=activity',
      'activityType=conversation',
      'assessmentStatus=completed',
      'assessmentStatus=withheld',
      'assessmentStatus=pending',
      'interactionStatus=failed',
      `studentSlug=${studentASlug}`,
      `studentSlug=${studentBSlug}`,
      'search=H5B Searchable Alpha',
      'search=ses-h5b-edge-from',
      'search=nonexistent-text',
      `from=2026-12-11T00:00:00.000Z`,
      `to=2026-12-11T00:00:00.000Z`,
    ];
    for (const query of cases) {
      await expectPage(`${query}&pageSize=100`);
    }
  });

  test('combined filters and empty result pages', async () => {
    const combined = [
      `unitSlug=${convUnitSlug}&scenarioSlug=${convScenarioSlug}&activityType=conversation&assessmentStatus=completed&studentSlug=${studentASlug}&search=H5B&from=2026-12-10T00:00:00.000Z&to=2026-12-11T00:00:00.000Z&pageSize=100`,
      `activityType=activity&assessmentStatus=completed&studentSlug=${studentBSlug}&pageSize=100`,
      `assessmentStatus=withheld&studentSlug=${studentBSlug}&pageSize=100`,
      `unitSlug=${activityUnitSlug}&search=H5B&pageSize=100`,
      `studentSlug=${studentASlug}&interactionStatus=failed&pageSize=100`,
    ];
    for (const query of combined) {
      await expectPage(query);
    }
    const empty = await expectPage('search=zzz-no-match-r41&page=3&pageSize=2');
    expect(empty.items).toEqual([]);
    expect(empty.pagination.total).toBe('0');
  });

  test('pagination and deterministic ordering with id tie-break', async () => {
    const all = await expectPage('pageSize=100');
    const ids = (await sql`
      SELECT id FROM app.practice_sessions
    `) as Array<{ id: string }>;
    expect(ids.length).toBe(all.items.length);
    const allSlugs = all.items.map((i) => i.session.status.sessionSlug);
    for (const [sort, direction] of [
      ['createdAt', 'desc'],
      ['createdAt', 'asc'],
      ['updatedAt', 'desc'],
      ['studentName', 'asc'],
      ['activityType', 'desc'],
    ]) {
      const params = new URLSearchParams({
        sort: sort!,
        direction: direction!,
        pageSize: '100',
      });
      const full = await expectPage(params.toString());
      const seen: string[] = [];
      for (let page = 1; page <= 4; page++) {
        params.set('page', String(page));
        params.set('pageSize', '3');
        const result = await expectPage(params.toString());
        seen.push(...result.items.map((i) => i.session.status.sessionSlug));
      }
      expect(seen).toEqual(full.items.map((i) => i.session.status.sessionSlug));
    }
    // Ties on createdAt must resolve by id consistently across page boundaries.
    const repeated = await expectPage(
      'sort=createdAt&direction=desc&page=1&pageSize=100',
    );
    expect(repeated.items.map((i) => i.session.status.sessionSlug)).toEqual(
      allSlugs,
    );
    expect(ids.length).toBe(allSlugs.length);
    // Re-query the exact tie group and confirm stable slug order on repeat.
    const tieGroup = await expectPage(
      'from=2026-12-12T00:00:00.000Z&to=2026-12-12T00:00:01.000Z&pageSize=100',
    );
    const tieRepeat = await expectPage(
      'from=2026-12-12T00:00:00.000Z&to=2026-12-12T00:00:01.000Z&page=1&pageSize=2',
    );
    expect(tieRepeat.items.map((i) => i.session.status.sessionSlug)).toEqual(
      tieGroup.items.slice(0, 2).map((i) => i.session.status.sessionSlug),
    );
  });

  test('date half-open [from,to) boundaries and ISO offset instants', async () => {
    // edge-from at exactly 2026-12-12T00:00:00Z included; edge-to at 13T00:00:00Z excluded.
    const window = await expectPage(
      'from=2026-12-12T00:00:00.000Z&to=2026-12-13T00:00:00.000Z&pageSize=100',
    );
    const slugs = window.items.map((i) => i.session.status.sessionSlug).sort();
    expect(slugs).toEqual(
      [sessionSlugs['edge-from'], sessionSlugs['edge-offset']].sort(),
    );

    // Equivalent +07:00 instants select the same rows.
    const offsetWindow = await expectPage(
      'from=2026-12-12T07:00:00%2B07:00&to=2026-12-12T23:59:59%2B07:00&pageSize=100',
    );
    expect(
      offsetWindow.items.map((i) => i.session.status.sessionSlug).sort(),
    ).toEqual(slugs);

    // Flipping from/to yields empty (half-open interval invalid via 422 handled elsewhere).
    const exactPoint = await expectPage(
      'from=2026-12-11T00:00:00.000Z&to=2026-12-12T00:00:00.000Z&pageSize=100',
    );
    expect(
      exactPoint.items.map((i) => i.session.status.sessionSlug).sort(),
    ).toEqual([sessionSlugs['b-act'], sessionSlugs['b-real']].sort());
  });

  test('literal % and _ in search are escaped, not wildcards', async () => {
    // Session slugs and student names here contain no '%' or '_' characters;
    // raw LIKE wildcards must not match every row.
    const percent = await expectPage('search=%25&pageSize=100');
    expect(percent.items).toEqual([]);
    const underscore = await expectPage('search=_&pageSize=100');
    expect(underscore.items).toEqual([]);
    const escapedName = await expectPage('search=Searchable&pageSize=100');
    expect(escapedName.items.length).toBeGreaterThan(0);
    expect(
      escapedName.items.every(
        (item) => item.studentName === 'H5B Searchable Alpha',
      ),
    ).toBe(true);
  });

  test('monitoring list and permitted synthetic CSV export agree for same filters', async () => {
    process.env.ENABLE_SYNTHETIC_CSV_EXPORT = 'true';
    const cases = [
      `studentSlug=${studentASlug}&activityType=conversation&pageSize=100`,
      `unitSlug=${convUnitSlug}&from=2026-12-10T00:00:00.000Z&to=2026-12-12T00:00:00.000Z&pageSize=100`,
      'assessmentStatus=completed&search=H5B&pageSize=100',
    ];
    try {
      for (const query of cases) {
        const listPage = await expectPage(query);
        const expected = await rawExpected(new URLSearchParams(query), true);
        const exported = await exportLecturerResultsCsv(
          dbClient.db,
          new URLSearchParams(query),
        );
        expect(exported.ok, `export for ${query}`).toBe(true);
        if (!exported.ok) continue;
        expect(exported.rowCount, `rowCount for ${query}`).toBe(expected.total);
        // Monitoring may include non-synthetic rows; permitted export is synthetic-only.
        expect(exported.rowCount).toBeLessThanOrEqual(listPage.items.length);
        const lines = exported.csv.split(/\r?\n/).filter(Boolean);
        expect(lines).toHaveLength(expected.total + 1);
        const header = lines[0]!.split(',');
        const scoreIndex = header.indexOf('"final_score"');
        const statusIndex = header.indexOf('"assessment_status"');
        const exportedPairs = new Map<string, number>();
        for (const line of lines.slice(1)) {
          const cells = line.split(',');
          const pair = `${cells[statusIndex!]!.replaceAll('"', '')}:${cells[scoreIndex!]!.replaceAll('"', '')}`;
          exportedPairs.set(pair, (exportedPairs.get(pair) ?? 0) + 1);
        }
        const { where, values } = rawConditions(new URLSearchParams(query));
        const combined = `${where}${where ? ' AND' : 'WHERE'} true AND ps.synthetic = true`;
        const rawPairs = (await sql.unsafe(
          `SELECT coalesce(ar.status, '') AS status, coalesce(ar.final_score::text, '') AS score
             ${FROM_CLAUSE} ${combined}`,
          values,
        )) as Array<{ status: string; score: string }>;
        const expectedPairs = new Map<string, number>();
        for (const row of rawPairs) {
          const pair = `${row.status}:${row.score}`;
          expectedPairs.set(pair, (expectedPairs.get(pair) ?? 0) + 1);
        }
        // Export writes pseudonymous record_id, not session_slug; compare count + status/score parity.
        expect(exportedPairs).toEqual(expectedPairs);
        for (const line of lines.slice(1)) {
          const cells = line.split(',');
          if (cells[statusIndex!] === '"withheld"') {
            expect(cells[scoreIndex!]).toBe('""');
          }
        }
      }
    } finally {
      delete process.env.ENABLE_SYNTHETIC_CSV_EXPORT;
    }
  });

  test('synthetic CSV export is closed when O-07/O-08 flag is unset', async () => {
    const exported = await exportLecturerResultsCsv(
      dbClient.db,
      new URLSearchParams('pageSize=100'),
    );
    expect(exported.ok).toBe(false);
    if (!exported.ok) expect(exported.failure.status).toBe(503);
  });
});
