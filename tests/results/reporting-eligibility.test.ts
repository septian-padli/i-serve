import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { SQL } from 'bun';
import { assertIsolatedTestDatabase } from '../../scripts/database/guard';
import { runMigrations } from '../../scripts/database/migrate';
import {
  createDatabaseClient,
  type DatabaseClient,
} from '../../src/infrastructure/database/client';
import {
  createPublishedConversationFixture,
  type SealedConversationFixture,
} from '../conversation/helpers/sealed-fixture';
import { createProfile } from '../database/helpers';
import {
  exportLecturerResultsCsv,
  getLecturerResultDetail,
  listLecturerResults,
} from '../../src/features/results/lecturer-results';
import { getLecturerDashboard } from '../../src/features/lecturer/lecturer-dashboard-service';
import {
  getActivityStatisticsView,
  getStudentStatisticsView,
  recomputeStatisticsForSession,
} from '../../src/features/statistics/statistics-service';
import { getStudentDashboard } from '../../src/features/student/student-dashboard-service';

const originalDevUrl = process.env.DATABASE_URL;
const originalExportFlag = process.env.ENABLE_SYNTHETIC_CSV_EXPORT;
const originalPrivacyFlag = process.env.ISERVE_PRIVACY_APPROVED;
const originalConsentVersion = process.env.RESEARCH_CONSENT_POLICY_VERSION;
const originalConsentTextEn = process.env.RESEARCH_CONSENT_POLICY_TEXT_EN;
const originalConsentTextId = process.env.RESEARCH_CONSENT_POLICY_TEXT_ID;
const testUrl = process.env.TEST_DATABASE_URL;
if (!testUrl) throw new Error('TEST_DATABASE_URL is required');
if (!originalDevUrl) throw new Error('DATABASE_URL is required');
assertIsolatedTestDatabase(testUrl, originalDevUrl);
process.env.DATABASE_URL = testUrl;

const TEST_CONSENT_POLICY = 'test-consent-v1';

function restoreEnv(key: string, value: string | undefined) {
  if (value === undefined) delete process.env[key];
  else process.env[key] = value;
}

let sql: SQL;
let dbClient: DatabaseClient;
let syntheticFixture: SealedConversationFixture;
let contradictoryAiFixture: SealedConversationFixture;
let approvedFixture: SealedConversationFixture;

type SessionKey =
  | 'syntheticQa'
  | 'contradictoryParticipant'
  | 'consentedParticipant'
  | 'withdrawnParticipant'
  | 'noConsentParticipant'
  | 'contradictoryProvenance'
  | 'mixedProviderParticipant';
const sessionSlugs: Record<SessionKey, string> = {
  syntheticQa: '',
  contradictoryParticipant: '',
  consentedParticipant: '',
  withdrawnParticipant: '',
  noConsentParticipant: '',
  contradictoryProvenance: '',
  mixedProviderParticipant: '',
};
const sessionIds: Record<SessionKey, string> = {
  syntheticQa: '',
  contradictoryParticipant: '',
  consentedParticipant: '',
  withdrawnParticipant: '',
  noConsentParticipant: '',
  contradictoryProvenance: '',
  mixedProviderParticipant: '',
};

let studentAId = '';
let studentBId = '';
let studentCId = '';
let studentDId = '';
let studentEId = '';
let studentASlug = '';
let studentBSlug = '';
let studentCSlug = '';
let studentDSlug = '';
let studentESlug = '';

interface SessionFixtureRef {
  unitVersionId: string;
  scenarioVersionId: string;
  configurationVersionId: string;
  aiConfigurationVersionId: string;
  rubricVersionId: string;
}

async function insertSession(input: {
  key: SessionKey;
  studentId: string;
  fixture: SessionFixtureRef;
  aiConfigurationVersionId?: string;
  rubricVersionId?: string;
  synthetic: boolean;
  createdAt: string;
  finalScore: string;
  cefrLevel: string;
}): Promise<string> {
  const slug = `ses-rep-${input.key.toLowerCase()}-${crypto.randomUUID().replaceAll('-', '')}`;
  const aiConfigurationVersionId =
    input.aiConfigurationVersionId ?? input.fixture.aiConfigurationVersionId;
  const rubricVersionId =
    input.rubricVersionId ?? input.fixture.rubricVersionId;
  const sessionId = await sql.begin(async (tx) => {
    const [created] = (await tx`
      INSERT INTO app.practice_sessions (
        student_id, slug, unit_version_id, scenario_version_id,
        activity_configuration_version_id, activity_type,
        ai_configuration_version_id, creation_key, interaction_status,
        end_reason, started_at, ended_at, last_activity_at,
        synthetic, created_at, updated_at
      )
      VALUES (
        ${input.studentId}, ${slug}, ${input.fixture.unitVersionId},
        ${input.fixture.scenarioVersionId},
        ${input.fixture.configurationVersionId}, 'conversation',
        ${aiConfigurationVersionId}, ${`rep-${input.key}`}, 'finished',
        'objectives_met',
        ${input.createdAt}::timestamptz,
        ${input.createdAt}::timestamptz + interval '2 seconds',
        ${input.createdAt}::timestamptz + interval '2 seconds',
        ${input.synthetic}, ${input.createdAt}::timestamptz,
        ${input.createdAt}::timestamptz + interval '2 seconds'
      )
      RETURNING id
    `) as Array<{ id: string }>;
    await tx`
      INSERT INTO app.conversation_sessions (session_id)
      VALUES (${created!.id})
    `;
    await tx`
      INSERT INTO app.assessment_results (
        session_id, rubric_version_id, ai_configuration_version_id,
        status, final_score, weighted_mean, cefr_level, feedback_status,
        score_schema_version, assessed_at
      )
      VALUES (
        ${created!.id}, ${rubricVersionId}, ${aiConfigurationVersionId},
        'completed', ${input.finalScore}, ${input.finalScore},
        ${input.cefrLevel}, 'pending', 1, ${input.createdAt}::timestamptz
      )
    `;
    return created!.id;
  });
  sessionSlugs[input.key] = slug;
  sessionIds[input.key] = sessionId;
  return sessionId;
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

  const studentA = await createProfile(sql, 'student');
  const studentB = await createProfile(sql, 'student');
  const studentC = await createProfile(sql, 'student');
  const studentD = await createProfile(sql, 'student');
  const studentE = await createProfile(sql, 'student');
  studentAId = studentA.profileId;
  studentBId = studentB.profileId;
  studentCId = studentC.profileId;
  studentDId = studentD.profileId;
  studentEId = studentE.profileId;
  const profileRows = (await sql`
    SELECT id, slug FROM app.user_profiles
     WHERE id IN (${studentAId}, ${studentBId}, ${studentCId}, ${studentDId}, ${studentEId})
  `) as Array<{ id: string; slug: string }>;
  studentASlug = profileRows.find((row) => row.id === studentAId)!.slug;
  studentBSlug = profileRows.find((row) => row.id === studentBId)!.slug;
  studentCSlug = profileRows.find((row) => row.id === studentCId)!.slug;
  studentDSlug = profileRows.find((row) => row.id === studentDId)!.slug;
  studentESlug = profileRows.find((row) => row.id === studentEId)!.slug;

  syntheticFixture = await createPublishedConversationFixture(sql, {
    synthetic: true,
  });
  contradictoryAiFixture = await createPublishedConversationFixture(sql, {
    synthetic: true,
  });
  approvedFixture = await createPublishedConversationFixture(sql, {
    synthetic: false,
    approvedAt: new Date().toISOString(),
    approvalReference: 'test:reporting-eligibility',
  });

  await sql`
    INSERT INTO app.research_consents (
      subject_profile_id, policy_version, scope, decision, recorded_by,
      recorded_at
    )
    VALUES
      (
        ${studentBId}, ${TEST_CONSENT_POLICY}, 'protected_processing',
        'granted', 'test:integration', '2026-12-01T00:00:00.000Z'::timestamptz
      ),
      (
        ${studentCId}, ${TEST_CONSENT_POLICY}, 'protected_processing',
        'granted', 'test:integration', '2026-12-01T00:00:00.000Z'::timestamptz
      ),
      (
        ${studentCId}, ${TEST_CONSENT_POLICY}, 'protected_processing',
        'withdrawn', 'test:integration', '2026-12-02T00:00:00.000Z'::timestamptz
      ),
      (
        ${studentEId}, ${TEST_CONSENT_POLICY}, 'protected_processing',
        'granted', 'test:integration', '2026-12-01T00:00:00.000Z'::timestamptz
      )
  `;

  // Eligible internal QA fixture (synthetic provenance tuple matches).
  await insertSession({
    key: 'syntheticQa',
    studentId: studentAId,
    fixture: syntheticFixture,
    synthetic: true,
    createdAt: '2026-12-15T00:00:00.000Z',
    finalScore: '80',
    cefrLevel: 'B1',
  });

  // Authorized synthetic provenance tuple marked as a participant session is
  // contradictory under the shared evidence origin rules and stays excluded.
  await insertSession({
    key: 'contradictoryParticipant',
    studentId: studentAId,
    fixture: syntheticFixture,
    synthetic: false,
    createdAt: '2026-12-15T00:00:30.000Z',
    finalScore: '75',
    cefrLevel: 'B1',
  });
  // Eligible participant: approved rubric + active current-policy consent.
  await insertSession({
    key: 'consentedParticipant',
    studentId: studentBId,
    fixture: approvedFixture,
    synthetic: false,
    createdAt: '2026-12-15T00:01:00.000Z',
    finalScore: '70',
    cefrLevel: 'B1',
  });

  // Withdrawn consent: latest decision is withdrawn, so excluded.
  await insertSession({
    key: 'withdrawnParticipant',
    studentId: studentCId,
    fixture: approvedFixture,
    synthetic: false,
    createdAt: '2026-12-15T00:02:00.000Z',
    finalScore: '60',
    cefrLevel: 'C1',
  });

  // Non-synthetic legacy participant with no consent record: excluded.
  await insertSession({
    key: 'noConsentParticipant',
    studentId: studentDId,
    fixture: approvedFixture,
    synthetic: false,
    createdAt: '2026-12-15T00:03:00.000Z',
    finalScore: '50',
    cefrLevel: 'C1',
  });

  // Contradictory provenance: unit/scenario/config come from the synthetic
  // fixture but the pinned AI bundle belongs to another tuple. The unit has a
  // provenance row, yet none matches the session tuple, so it is excluded
  // even though the session is marked synthetic.
  await insertSession({
    key: 'contradictoryProvenance',
    studentId: studentAId,
    fixture: syntheticFixture,
    aiConfigurationVersionId: contradictoryAiFixture.aiConfigurationVersionId,
    rubricVersionId: contradictoryAiFixture.rubricVersionId,
    synthetic: true,
    createdAt: '2026-12-15T00:04:00.000Z',
    finalScore: '90',
    cefrLevel: 'C1',
  });

  // Mixed provider evidence on an otherwise eligible participant. Ordinary
  // reporting includes the row; the synthetic-only QA preview must exclude it.
  await insertSession({
    key: 'mixedProviderParticipant',
    studentId: studentEId,
    fixture: approvedFixture,
    synthetic: false,
    createdAt: '2026-12-15T00:05:00.000Z',
    finalScore: '65',
    cefrLevel: 'B1',
  });
  await sql`
    INSERT INTO app.ai_usage_records (
      session_id, ai_configuration_version_id, operation_key, capability,
      provider, actual_model, status, ended_at
    )
    VALUES
      (
        ${sessionIds.mixedProviderParticipant},
        ${approvedFixture.aiConfigurationVersionId},
        ${`rep-op-${crypto.randomUUID()}`}, 'evaluator', 'google',
        'test-real-model', 'succeeded', now()
      ),
      (
        ${sessionIds.mixedProviderParticipant},
        ${approvedFixture.aiConfigurationVersionId},
        ${`rep-op-${crypto.randomUUID()}`}, 'evaluator', 'mock-google',
        'test-mock-model', 'succeeded', now()
      )
  `;

  for (const sessionId of Object.values(sessionIds)) {
    expect(await recomputeStatisticsForSession(dbClient.db, sessionId)).toBe(
      true,
    );
  }
}, 60_000);

afterAll(async () => {
  restoreEnv('ENABLE_SYNTHETIC_CSV_EXPORT', originalExportFlag);
  restoreEnv('ISERVE_PRIVACY_APPROVED', originalPrivacyFlag);
  restoreEnv('RESEARCH_CONSENT_POLICY_VERSION', originalConsentVersion);
  restoreEnv('RESEARCH_CONSENT_POLICY_TEXT_EN', originalConsentTextEn);
  restoreEnv('RESEARCH_CONSENT_POLICY_TEXT_ID', originalConsentTextId);
  if (dbClient) await dbClient.close();
  if (sql) await sql.close();
  if (originalDevUrl) process.env.DATABASE_URL = originalDevUrl;
}, 30_000);

const eligibleKeys = [
  'syntheticQa',
  'consentedParticipant',
  'mixedProviderParticipant',
] as const;
const excludedKeys = [
  'withdrawnParticipant',
  'noConsentParticipant',
  'contradictoryProvenance',
  'contradictoryParticipant',
] as const;

describe('server-side reporting eligibility across reporting surfaces', () => {
  test('list rows and totals exclude ineligible sessions before pagination', async () => {
    const page = await listLecturerResults(
      dbClient.db,
      new URLSearchParams('pageSize=100'),
    );
    expect(page.ok).toBe(true);
    if (!page.ok) return;
    const slugs = page.page.items.map(
      (item) => item.session.status.sessionSlug,
    );
    expect(slugs.sort()).toEqual(
      eligibleKeys.map((key) => sessionSlugs[key]).sort(),
    );
    expect(page.page.pagination.total).toBe('3');
    for (const key of excludedKeys) {
      expect(slugs).not.toContain(sessionSlugs[key]);
    }

    const secondPage = await listLecturerResults(
      dbClient.db,
      new URLSearchParams('pageSize=1&page=2'),
    );
    expect(secondPage.ok).toBe(true);
    if (secondPage.ok) {
      expect(secondPage.page.items).toHaveLength(1);
      expect(secondPage.page.pagination.total).toBe('3');
    }

    // Offset past the end uses the fallback count query; it must apply the
    // same eligibility predicate.
    const beyond = await listLecturerResults(
      dbClient.db,
      new URLSearchParams('pageSize=1&page=4'),
    );
    expect(beyond.ok).toBe(true);
    if (beyond.ok) {
      expect(beyond.page.items).toEqual([]);
      expect(beyond.page.pagination.total).toBe('3');
    }

    const excludedStudent = await listLecturerResults(
      dbClient.db,
      new URLSearchParams(`studentSlug=${studentCSlug}&pageSize=10&page=2`),
    );
    expect(excludedStudent.ok).toBe(true);
    if (excludedStudent.ok) {
      expect(excludedStudent.page.items).toEqual([]);
      expect(excludedStudent.page.pagination.total).toBe('0');
    }

    const eligibleStudent = await listLecturerResults(
      dbClient.db,
      new URLSearchParams(`studentSlug=${studentASlug}&pageSize=10`),
    );
    expect(eligibleStudent.ok).toBe(true);
    if (eligibleStudent.ok) {
      expect(
        eligibleStudent.page.items.map(
          (item) => item.session.status.sessionSlug,
        ),
      ).toEqual([sessionSlugs.syntheticQa]);
      expect(eligibleStudent.page.pagination.total).toBe('1');
    }
  });

  test('result detail hides ineligible sessions with the existing not-found shape', async () => {
    const eligible = await getLecturerResultDetail(dbClient.db, {
      sessionSlug: sessionSlugs.consentedParticipant,
    });
    expect(eligible.ok).toBe(true);

    for (const key of excludedKeys) {
      const excluded = await getLecturerResultDetail(dbClient.db, {
        sessionSlug: sessionSlugs[key],
      });
      expect(excluded.ok).toBe(false);
      if (!excluded.ok) {
        expect(excluded.failure).toEqual({
          status: 404,
          code: 'RESOURCE_NOT_FOUND',
          detail: 'Practice session was not found',
        });
      }
    }
  });

  test('lecturer dashboard filters all aggregates and series before limits', async () => {
    const outcome = await getLecturerDashboard(
      dbClient.db,
      new URLSearchParams(),
    );
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    const { dashboard } = outcome;

    expect(dashboard.summary.totalSessions).toBe('3');
    expect(dashboard.summary.participantCount).toBe('3');
    expect(dashboard.summary.completedInteractionCount).toBe('3');
    expect(dashboard.summary.scoredSessionCount).toBe('3');
    expect(dashboard.summary.statusCounts.interaction.finished).toBe('3');
    expect(dashboard.summary.statusCounts.assessment.completed).toBe('3');

    expect(dashboard.recentActivities).toHaveLength(3);
    expect(
      dashboard.recentActivities
        .map((entry) => entry.session.status.sessionSlug)
        .sort(),
    ).toEqual(eligibleKeys.map((key) => sessionSlugs[key]).sort());

    const studentSlugs = dashboard.studentStatistics
      .map((entry) => entry.studentSlug)
      .sort();
    expect(studentSlugs).toEqual(
      [studentASlug, studentBSlug, studentESlug].sort(),
    );
    expect(studentSlugs).not.toContain(studentCSlug);
    expect(studentSlugs).not.toContain(studentDSlug);
    expect(
      dashboard.studentStatistics.every((entry) => entry.sessionCount === '1'),
    ).toBe(true);

    const syntheticUnit = dashboard.unitStatistics.find(
      (entry) => entry.unitSlug === syntheticFixture.unitSlug,
    );
    const approvedUnit = dashboard.unitStatistics.find(
      (entry) => entry.unitSlug === approvedFixture.unitSlug,
    );
    expect(syntheticUnit?.sessionCount).toBe('1');
    expect(approvedUnit?.sessionCount).toBe('2');

    expect(dashboard.dailyActivityTrend).toEqual([
      {
        date: '2026-12-15',
        totalSessions: '3',
        conversationSessions: '3',
        activitySessions: '0',
        vocabFocusSessions: '0',
        completedInteractions: '3',
      },
    ]);
    expect(dashboard.cefrDistribution).toEqual([
      {
        cefrLevel: 'B1',
        totalCount: '3',
        conversationCount: '3',
        activityCount: '0',
        vocabFocusCount: '0',
      },
    ]);

    const conversation = dashboard.activityStatistics.activities.find(
      (entry) => entry.activityType === 'conversation',
    );
    expect(conversation?.statistics.status).toBe('ready');
    const aggregate = conversation?.statistics.aggregate;
    expect(aggregate?.sourceSessionCount).toBe('3');
    expect(aggregate?.scoredSessionCount).toBe('3');
    expect(aggregate?.scoreSeries).toHaveLength(2);
    const syntheticSeries = aggregate?.scoreSeries.find((entry) =>
      entry.comparisonKey.endsWith(':synthetic'),
    );
    expect(syntheticSeries).toMatchObject({
      eligibleCount: '1',
      averageScore: '80',
      synthetic: true,
    });
    const realSeries = aggregate?.scoreSeries.find((entry) =>
      entry.comparisonKey.endsWith(':real'),
    );
    expect(realSeries).toMatchObject({
      eligibleCount: '2',
      synthetic: false,
    });
    expect(Number(realSeries?.averageScore)).toBe(67.5);
  });

  test('persisted statistics exclude ineligible sessions and keep provenance series separate', async () => {
    const activity = await getActivityStatisticsView(
      dbClient.db,
      'conversation',
    );
    expect(activity.ok).toBe(true);
    if (!activity.ok) return;
    expect(activity.view.status).toBe('ready');
    const aggregate = activity.view.aggregate;
    expect(aggregate?.sourceSessionCount).toBe('3');
    expect(aggregate?.scoredSessionCount).toBe('3');
    expect(aggregate?.statusCounts.assessment.completed).toBe('3');
    expect(aggregate?.scoreSeries).toHaveLength(2);
    const syntheticSeries = aggregate?.scoreSeries.find((entry) =>
      entry.comparisonKey.endsWith(':synthetic'),
    );
    expect(syntheticSeries?.eligibleCount).toBe('1');
    expect(syntheticSeries?.averageScore).toBe('80');
    const realSeries = aggregate?.scoreSeries.find((entry) =>
      entry.comparisonKey.endsWith(':real'),
    );
    expect(realSeries?.eligibleCount).toBe('2');
    expect(Number(realSeries?.averageScore)).toBe(67.5);

    for (const studentId of [studentAId, studentBId, studentEId]) {
      const view = await getStudentStatisticsView(dbClient.db, studentId);
      expect(view.ok).toBe(true);
      if (view.ok) {
        expect(view.view.status).toBe('ready');
        expect(view.view.aggregate?.sourceSessionCount).toBe('1');
        expect(view.view.aggregate?.scoredSessionCount).toBe('1');
      }
    }
    for (const studentId of [studentCId, studentDId]) {
      const view = await getStudentStatisticsView(dbClient.db, studentId);
      expect(view.ok).toBe(true);
      if (view.ok) {
        expect(view.view.aggregate?.sourceSessionCount ?? '0').toBe('0');
        expect(view.view.aggregate?.scoredSessionCount ?? '0').toBe('0');
        expect(view.view.aggregate?.scoreSeries ?? []).toEqual([]);
      }
    }
  });

  test('student dashboard bounded outcome aggregate filters ineligible sessions', async () => {
    const expectations: Array<[string, string, string]> = [
      [studentAId, '1', '1'],
      [studentBId, '1', '1'],
      [studentCId, '0', '0'],
      [studentDId, '0', '0'],
      [studentEId, '1', '1'],
    ];
    for (const [studentId, sessionCount, scoredCount] of expectations) {
      const dashboard = await getStudentDashboard(dbClient.db, studentId);
      expect(dashboard.attemptSummary.sessionCount).toBe(sessionCount);
      expect(dashboard.attemptSummary.scoredCount).toBe(scoredCount);
      expect(
        Number(dashboard.attemptSummary.sessionCount) -
          Number(dashboard.attemptSummary.scoredCount),
      ).toBe(Number(dashboard.attemptSummary.withoutScoreCount));
    }
  });

  test('synthetic-only CSV boundary excludes participant and contradictory rows even with filters', async () => {
    delete process.env.ENABLE_SYNTHETIC_CSV_EXPORT;
    const disabled = await exportLecturerResultsCsv(
      dbClient.db,
      new URLSearchParams(),
    );
    expect(disabled.ok).toBe(false);
    if (!disabled.ok) expect(disabled.failure.status).toBe(503);

    process.env.ENABLE_SYNTHETIC_CSV_EXPORT = 'true';
    try {
      const all = await exportLecturerResultsCsv(
        dbClient.db,
        new URLSearchParams(),
      );
      expect(all.ok).toBe(true);
      if (!all.ok) return;
      expect(all.rowCount).toBe(1);
      expect(all.csv.split('\r\n')).toHaveLength(2);
      for (const key of excludedKeys) {
        expect(all.csv).not.toContain(sessionSlugs[key]);
      }
      for (const key of [
        'consentedParticipant',
        'mixedProviderParticipant',
      ] as const) {
        expect(all.csv).not.toContain(sessionSlugs[key]);
      }

      // Filters that match an eligible participant still cannot enter export.
      for (const query of [
        `studentSlug=${studentASlug}&activityType=conversation`,
        `studentSlug=${studentCSlug}`,
      ] as const) {
        const filtered = await exportLecturerResultsCsv(
          dbClient.db,
          new URLSearchParams(query),
        );
        expect(filtered.ok).toBe(true);
        if (filtered.ok) {
          expect(filtered.rowCount).toBe(query.includes(studentASlug) ? 1 : 0);
          expect(filtered.csv.split('\r\n')).toHaveLength(
            filtered.rowCount + 1,
          );
        }
      }

      const participantFilter = await exportLecturerResultsCsv(
        dbClient.db,
        new URLSearchParams('activityType=conversation'),
      );
      expect(participantFilter.ok).toBe(true);
      if (participantFilter.ok) {
        expect(participantFilter.rowCount).toBe(1);
      }
    } finally {
      restoreEnv('ENABLE_SYNTHETIC_CSV_EXPORT', originalExportFlag);
    }
  });
});
