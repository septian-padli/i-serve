import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { SQL } from 'bun';
import { assertIsolatedTestDatabase } from '../../scripts/database/guard';
import { runMigrations } from '../../scripts/database/migrate';
import {
  createDatabaseClient,
  type DatabaseClient,
} from '../../src/infrastructure/database/client';
import {
  exportLecturerResultsCsv,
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

beforeAll(async () => {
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
  const profileRows = (await sql`
    SELECT id, slug FROM app.user_profiles
     WHERE id IN (${studentAId}, ${studentBId})
  `) as Array<{ id: string; slug: string }>;
  studentASlug = profileRows.find((row) => row.id === studentAId)!.slug;
  studentBSlug = profileRows.find((row) => row.id === studentBId)!.slug;

  const conv = await createPublishedConversationFixture(sql, {
    synthetic: true,
  });
  const activity = await createPublishedActivityFixture(sql, {
    questionCount: 5,
    lecturerProfileId: lecturer.profileId,
  });
  convUnitSlug = conv.unitSlug;
  convScenarioSlug = conv.scenarioSlug;
  activityUnitSlug = activity.unitSlug;
  activityScenarioSlug = activity.scenarioSlug;

  const insertSession = async (input: {
    key: string;
    studentId: string;
    fixture: {
      unitVersionId: string;
      scenarioVersionId: string;
      configurationVersionId: string;
      aiConfigurationVersionId: string;
    };
    activityType: 'conversation' | 'activity';
    createdAt: string;
    synthetic: boolean;
    interactionStatus?: string;
  }) => {
    const slug = `ses-${input.key}-${crypto.randomUUID().replaceAll('-', '')}`;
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
          ${input.key}, ${input.interactionStatus ?? 'finished'},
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
  };

  const insertAssessment = async (
    sessionId: string,
    fixture: SealedFixtureIds,
    status: string,
    finalScore: string | null,
  ) => {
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
  };

  const s1 = await insertSession({
    key: 'a-zero',
    studentId: studentA.profileId,
    fixture: conv,
    activityType: 'conversation',
    createdAt: '2026-12-10T10:00:00.000Z',
    synthetic: true,
  });
  await insertAssessment(s1.id, conv, 'completed', '0');

  const s2 = await insertSession({
    key: 'a-pass',
    studentId: studentA.profileId,
    fixture: conv,
    activityType: 'conversation',
    createdAt: '2026-12-10T11:00:00.000Z',
    synthetic: true,
  });
  await insertAssessment(s2.id, conv, 'completed', '84.5');

  const s3 = await insertSession({
    key: 'a-withheld',
    studentId: studentA.profileId,
    fixture: conv,
    activityType: 'conversation',
    createdAt: '2026-12-10T12:00:00.000Z',
    synthetic: true,
  });
  await insertAssessment(s3.id, conv, 'withheld', null);

  const s4 = await insertSession({
    key: 'a-failed',
    studentId: studentA.profileId,
    fixture: conv,
    activityType: 'conversation',
    createdAt: '2026-12-10T13:00:00.000Z',
    synthetic: true,
  });
  await insertAssessment(s4.id, conv, 'failed', null);

  const s5 = await insertSession({
    key: 'a-na',
    studentId: studentA.profileId,
    fixture: conv,
    activityType: 'conversation',
    createdAt: '2026-12-10T14:00:00.000Z',
    synthetic: true,
  });
  await insertAssessment(s5.id, conv, 'not_applicable', null);

  const s6 = await insertSession({
    key: 'a-pending',
    studentId: studentA.profileId,
    fixture: conv,
    activityType: 'conversation',
    createdAt: '2026-12-10T15:00:00.000Z',
    synthetic: true,
  });
  await insertAssessment(s6.id, conv, 'pending', null);

  const s7 = await insertSession({
    key: 'b-activity',
    studentId: studentB.profileId,
    fixture: activity,
    activityType: 'activity',
    createdAt: '2026-12-11T00:00:00.000Z',
    synthetic: true,
  });
  await insertAssessment(s7.id, activity, 'completed', '100');

  await insertSession({
    key: 'b-tie',
    studentId: studentB.profileId,
    fixture: conv,
    activityType: 'conversation',
    createdAt: '2026-12-10T15:00:00.000Z',
    synthetic: true,
    interactionStatus: 'failed',
  });
}, 45_000);

interface SealedFixtureIds {
  rubricVersionId: string;
  aiConfigurationVersionId: string;
}

afterAll(async () => {
  delete process.env.ENABLE_SYNTHETIC_CSV_EXPORT;
  if (dbClient) await dbClient.close();
  if (sql) await sql.close();
  if (originalDevUrl) process.env.DATABASE_URL = originalDevUrl;
}, 30_000);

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
  return outcome.page;
}

describe('P17 lecturer monitoring reconciliation against independent DB expectations', () => {
  test('reconciles counts, status distinctions and zero-score projection', async () => {
    const page = await expectPage('pageSize=100');
    const [countRow] = (await sql`
      SELECT count(*)::int AS total FROM app.practice_sessions
    `) as Array<{ total: number }>;
    expect(page.pagination.total).toBe(String(countRow.total));
    expect(page.items).toHaveLength(8);

    const bySlug = new Map(
      page.items.map((item) => [item.session.status.sessionSlug, item]),
    );
    expect(bySlug.size).toBe(8);
    const expectScore = (key: string, score: string | null) => {
      expect(bySlug.get(sessionSlugs[key]!)?.session.finalScore).toBe(score);
    };
    expectScore('a-zero', '0');
    expectScore('a-pass', '84.5');
    expectScore('a-withheld', null);
    expectScore('a-failed', null);
    expectScore('a-na', null);
    expectScore('a-pending', null);
    expectScore('b-activity', '100');
    expectScore('b-tie', null);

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

  test('filters each assessment status without converting missing scores to zero', async () => {
    for (const status of [
      'completed',
      'withheld',
      'failed',
      'not_applicable',
      'pending',
    ] as const) {
      const expectedRows = (await sql`
        SELECT p.slug FROM app.practice_sessions p
          JOIN app.assessment_results a ON a.session_id = p.id
         WHERE a.status = ${status}
         ORDER BY p.slug
      `) as Array<{ slug: string }>;
      const page = await expectPage(`pageSize=100&assessmentStatus=${status}`);
      expect(page.pagination.total).toBe(String(expectedRows.length));
      expect(
        page.items.map((item) => item.session.status.sessionSlug).sort(),
      ).toEqual(expectedRows.map((row) => row.slug));
      for (const item of page.items) {
        if (status === 'completed') {
          expect(item.session.finalScore).not.toBeNull();
        } else {
          expect(item.session.finalScore).toBeNull();
        }
      }
    }
  });

  test('reconciles combined filters and half-open date boundaries', async () => {
    const page = await expectPage(
      [
        `unitSlug=${convUnitSlug}`,
        `scenarioSlug=${convScenarioSlug}`,
        'activityType=conversation',
        'from=2026-12-10T11:00:00.000Z',
        'to=2026-12-10T14:00:00.000Z',
      ].join('&'),
    );
    expect(page.pagination.total).toBe('3');
    expect(
      page.items.map((item) => item.session.status.sessionSlug).sort(),
    ).toEqual(
      [
        sessionSlugs['a-pass']!,
        sessionSlugs['a-withheld']!,
        sessionSlugs['a-failed']!,
      ].sort(),
    );

    const activityPage = await expectPage(
      `unitSlug=${activityUnitSlug}&scenarioSlug=${activityScenarioSlug}&activityType=activity`,
    );
    expect(activityPage.pagination.total).toBe('1');
    expect(activityPage.items[0]?.session.status.sessionSlug).toBe(
      sessionSlugs['b-activity'],
    );

    const wrongActivity = await expectPage('activityType=vocab_focus');
    expect(wrongActivity.pagination.total).toBe('0');
    expect(wrongActivity.items).toHaveLength(0);

    const studentAPage = await expectPage(
      `studentSlug=${studentASlug}&pageSize=100`,
    );
    const [studentACount] = (await sql`
      SELECT count(*)::int AS total FROM app.practice_sessions
       WHERE student_id = ${studentAId}
    `) as Array<{ total: number }>;
    expect(studentAPage.pagination.total).toBe(String(studentACount.total));
    expect(studentAPage.pagination.total).toBe('6');
    expect(
      studentAPage.items.every((item) => item.studentSlug === studentASlug),
    ).toBe(true);
    expect(
      studentAPage.items.some((item) => item.studentSlug === studentBSlug),
    ).toBe(false);
  });

  test('escapes search wildcards literally and stays deterministic across pages', async () => {
    const wildcard = await expectPage('search=%25');
    expect(wildcard.pagination.total).toBe('0');
    const underscore = await expectPage('search=_');
    expect(underscore.pagination.total).toBe('0');

    const rawOrder = (await sql`
      SELECT slug FROM app.practice_sessions
       ORDER BY created_at DESC, id DESC
    `) as Array<{ slug: string }>;
    const full = await expectPage('pageSize=100&sort=createdAt&direction=desc');
    expect(full.items.map((item) => item.session.status.sessionSlug)).toEqual(
      rawOrder.map((row) => row.slug),
    );

    const first = await expectPage(
      'page=1&pageSize=3&sort=createdAt&direction=desc',
    );
    const second = await expectPage(
      'page=2&pageSize=3&sort=createdAt&direction=desc',
    );
    const third = await expectPage(
      'page=3&pageSize=3&sort=createdAt&direction=desc',
    );
    const seen = [...first.items, ...second.items, ...third.items].map(
      (item) => item.session.status.sessionSlug,
    );
    expect(new Set(seen).size).toBe(seen.length);
    expect(first.pagination.total).toBe('8');
    expect(second.pagination.total).toBe('8');
    expect(third.pagination.total).toBe('8');
    expect(seen).toEqual(rawOrder.slice(0, 8).map((row) => row.slug));

    const beyond = await expectPage('page=99&pageSize=10');
    expect(beyond.items).toHaveLength(0);
    expect(beyond.pagination.total).toBe('8');
  });

  test('rejects malformed filters and keeps synthetic export consistent', async () => {
    const invalidQueries = [
      'page=0',
      'pageSize=101',
      'sort=unknown',
      'direction=sideways',
      'from=not-a-date',
      'from=2026-12-10T12:00:00.000Z&to=2026-12-10T12:00:00.000Z',
      `scenarioSlug=${convScenarioSlug}`,
      'assessmentStatus=unknown',
      'interactionStatus=unknown',
      'search=',
    ];
    for (const query of invalidQueries) {
      const outcome = await listLecturerResults(
        dbClient.db,
        new URLSearchParams(query),
      );
      expect(outcome.ok).toBe(false);
      if (!outcome.ok) {
        expect(outcome.failure.status).toBe(422);
        expect(outcome.failure.code).toBe('VALIDATION_FAILED');
      }
    }

    const filteredParams = `studentSlug=${studentASlug}&activityType=conversation&pageSize=100`;
    const listPage = await expectPage(filteredParams);
    process.env.ENABLE_SYNTHETIC_CSV_EXPORT = 'true';
    const exported = await exportLecturerResultsCsv(
      dbClient.db,
      new URLSearchParams(filteredParams),
    );
    expect(exported.ok).toBe(true);
    if (exported.ok) {
      expect(exported.rowCount).toBe(listPage.items.length);
      expect(exported.rowCount).toBe(6);
      const lines = exported.csv.split('\r\n');
      expect(lines).toHaveLength(7);
      const header = lines[0]!.split(',');
      const scoreIndex = header.indexOf('"final_score"');
      const statusIndex = header.indexOf('"assessment_status"');
      const rows = lines.slice(1).map((line) => line.split(','));
      const completedZero = rows.find((row) => row[scoreIndex!]!.includes('0'));
      expect(completedZero?.[statusIndex!]).toBe('"completed"');
      const withheld = rows.filter((row) =>
        row[statusIndex!]!.includes('withheld'),
      );
      expect(withheld).toHaveLength(1);
      expect(withheld[0]?.[scoreIndex!]).toBe('""');
      // Timestamps carry the offset of the default account zone.
      const createdIndex = header.indexOf('"created_at"');
      expect(rows[0]![createdIndex]).toEndWith('+08:00"');
    }
    delete process.env.ENABLE_SYNTHETIC_CSV_EXPORT;
  });
});
