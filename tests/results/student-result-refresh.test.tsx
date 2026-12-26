import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  test,
} from 'bun:test';
import { SQL } from 'bun';
import { renderToStaticMarkup } from 'react-dom/server';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import {
  PathnameContext,
  SearchParamsContext,
} from 'next/dist/shared/lib/hooks-client-context.shared-runtime';
import type { ResultDetail, SessionStatus } from '@/contracts/dto';
import type { Profile } from '@/contracts/dto/profile';
import { StudentProtectedDashboard } from '@/features/application/student-protected-dashboard';
import { getOwnResult } from '@/features/conversation/result-projection';
import { ResultDetailView } from '@/features/student/result-detail-view';
import { getStudentUiCopy } from '@/features/student/student-copy';
import { assertIsolatedTestDatabase } from '../../scripts/database/guard';
import { runMigrations } from '../../scripts/database/migrate';
import {
  createDatabaseClient,
  type DatabaseClient,
} from '../../src/infrastructure/database/client';
import { createPublishedConversationFixture } from '../conversation/helpers/sealed-fixture';
import { createProfile } from '../database/helpers';
import {
  SESSION_INVALIDATED_EVENT,
  isSessionInvalidatingFailure,
} from '@/lib/query/cache-security';
import {
  stopAllAssessmentPolling,
  subscribeAssessmentPolling,
} from '@/lib/query/assessment-polling';

const originalDevUrl = process.env.DATABASE_URL;
const testUrl = process.env.TEST_DATABASE_URL;
if (!testUrl) throw new Error('TEST_DATABASE_URL is required');
if (!originalDevUrl) throw new Error('DATABASE_URL is required');
assertIsolatedTestDatabase(testUrl, originalDevUrl);
process.env.DATABASE_URL = testUrl;

const PROFILE: Profile = {
  slug: 'usr-h4-student-results',
  name: 'H4 Student',
  email: 'h4-student@example.test',
  image: null,
  role: 'student',
  status: 'active',
  preferredLocale: 'en',
  preferredTheme: 'dark',
  preferredTimeZone: 'Asia/Jakarta',
  createdAt: '2026-12-01T00:00:00Z',
  updatedAt: '2026-12-09T00:00:00Z',
};

const MOCK_APP_ROUTER = {
  back: () => {},
  forward: () => {},
  refresh: () => {},
  push: () => {},
  replace: () => {},
  prefetch: () => {},
  bfcacheId: 'test-bfcache',
};

function baseStatus(overrides: Partial<SessionStatus> = {}): SessionStatus {
  return {
    sessionSlug: 'ses-h4-a',
    activityType: 'conversation',
    interactionStatus: 'finished',
    endReason: 'manual_finish',
    assessmentStatus: 'pending',
    feedbackStatus: null,
    stateRevision: '2',
    startedAt: '2026-12-10T10:00:00.000Z',
    endedAt: '2026-12-10T10:01:00.000Z',
    createdAt: '2026-12-10T10:00:00.000Z',
    updatedAt: '2026-12-10T10:01:00.000Z',
    pollAfterMs: 1_000,
    ...overrides,
  };
}

function baseResult(overrides: Partial<ResultDetail> = {}): ResultDetail {
  const status = overrides.session?.status ?? baseStatus();
  return {
    session: {
      unitSlug: 'unit-h4',
      unitTitle: '[SYNTHETIC] Unit H4',
      scenarioSlug: 'scenario-h4',
      scenarioTitle: 'Scenario H4',
      finalScore: null,
      status,
    },
    assessment: null,
    speechMetrics: [],
    activityQuestions: [],
    vocabItems: [],
    versions: {
      unitVersion: 1,
      scenarioVersion: 1,
      configurationVersion: 1,
      rubricVersionId: 'rubric-v1',
      aiConfigurationVersionId: 'ai-v1',
    },
    provenance: null,
    ...overrides,
  };
}

async function flush() {
  for (let i = 0; i < 8; i += 1) await Promise.resolve();
}

function fakeRuntime() {
  let now = 0;
  let nextId = 1;
  const timers = new Map<number, { at: number; handler: () => void }>();
  let envHandlers: {
    onResume: () => void;
    onStop: () => void;
    onOffline: () => void;
  } | null = null;
  const runtime = {
    setTimeout: (handler: () => void, ms: number) => {
      const id = nextId++;
      timers.set(id, { at: now + ms, handler });
      return id;
    },
    clearTimeout: (handle: unknown) => {
      timers.delete(handle as number);
    },
    random: () => 0.5,
    isOnline: () => true,
    isHidden: () => false,
    subscribeEnvironment: (handlers: {
      onResume: () => void;
      onStop: () => void;
      onOffline: () => void;
    }) => {
      envHandlers = handlers;
      return () => {
        envHandlers = null;
      };
    },
  };
  return {
    runtime,
    pendingTimers: () => timers.size,
    advance: async (ms: number) => {
      const target = now + ms;
      while (true) {
        const next = [...timers.entries()]
          .filter(([, timer]) => timer.at <= target)
          .sort((a, b) => a[1].at - b[1].at)[0];
        if (!next) break;
        timers.delete(next[0]);
        now = next[1].at;
        next[1].handler();
        await flush();
      }
      now = target;
    },
    triggerStop: () => envHandlers?.onStop(),
  };
}
let sql: SQL;
let dbClient: DatabaseClient;
let studentId = '';
const dbSlugs: Record<string, string> = {};

beforeAll(async () => {
  sql = new SQL(testUrl, { max: 2 });
  const schema =
    await sql`SELECT to_regclass('app.practice_sessions') AS sessions`;
  if (!schema[0]?.sessions) {
    await runMigrations(testUrl);
  }
  dbClient = createDatabaseClient(testUrl, { max: 2 });
  const owner = await createProfile(sql, 'student');
  studentId = owner.profileId;
  const fixture = await createPublishedConversationFixture(sql, {
    synthetic: true,
  });
  const insert = async (
    key: string,
    status: string,
    finalScore: string | null,
  ) => {
    const slug = `ses-h4-db-${key}-${crypto.randomUUID().replaceAll('-', '')}`;
    const created = await sql.begin(async (tx) => {
      const [session] = (await tx`
        INSERT INTO app.practice_sessions (
          student_id, slug, unit_version_id, scenario_version_id,
          activity_configuration_version_id, activity_type,
          ai_configuration_version_id, creation_key, interaction_status,
          end_reason, started_at, ended_at, synthetic, created_at, updated_at
        )
        VALUES (
          ${studentId}, ${slug}, ${fixture.unitVersionId},
          ${fixture.scenarioVersionId}, ${fixture.configurationVersionId},
          'conversation', ${fixture.aiConfigurationVersionId},
          ${key}, 'finished', 'manual_finish',
          ${sql`now() - interval '2 minutes'`}, ${sql`now() - interval '1 minute'`},
          true, ${sql`now() - interval '2 minutes'`}, ${sql`now() - interval '1 minute'`}
        )
        RETURNING id
      `) as Array<{ id: string }>;
      await tx`
        INSERT INTO app.conversation_sessions (session_id)
        VALUES (${session.id})
      `;
      return session.id;
    });
    await sql`
      INSERT INTO app.assessment_results (
        session_id, rubric_version_id, ai_configuration_version_id,
        status, final_score, weighted_mean, cefr_level, feedback_status,
        score_schema_version, assessed_at
      )
      VALUES (
        ${created}, ${fixture.rubricVersionId}, ${fixture.aiConfigurationVersionId},
        ${status}, ${finalScore},
        ${status === 'completed' ? finalScore : null},
        ${status === 'completed' ? 'B1' : null}, 'pending', 1,
        ${status === 'pending' ? null : sql`now()`}
      )
    `;
    dbSlugs[key] = slug;
  };
  await insert('zero', 'completed', '0');
  await insert('withheld', 'withheld', null);
  await insert('failed', 'failed', null);
  await insert('na', 'not_applicable', null);
  await insert('pending', 'pending', null);
}, 45_000);

afterAll(async () => {
  if (dbClient) await dbClient.close();
  if (sql) await sql.close();
  if (originalDevUrl) process.env.DATABASE_URL = originalDevUrl;
}, 30_000);

afterEach(() => {
  stopAllAssessmentPolling();
});
describe('H4 terminal polling lifecycle and navigation safety', () => {
  test('poll controller stops after every terminal status and never polls again', async () => {
    for (const terminal of [
      'completed',
      'withheld',
      'failed',
      'not_applicable',
    ] as const) {
      const env = fakeRuntime();
      let statusCalls = 0;
      let terminalCalls = 0;
      const stop = subscribeAssessmentPolling({
        scope: { profileSlug: PROFILE.slug, role: 'student' },
        sessionSlug: `ses-h4-terminal-${terminal}`,
        initialDelayMs: 500,
        fetchStatus: async () => {
          statusCalls += 1;
          return {
            data: baseStatus({
              assessmentStatus: terminal,
              feedbackStatus: null,
              pollAfterMs: null,
            }),
          };
        },
        onTerminal: () => {
          terminalCalls += 1;
        },
        runtime: env.runtime,
      });
      await env.advance(500);
      await env.advance(60_000);
      expect(statusCalls).toBe(1);
      expect(terminalCalls).toBe(1);
      expect(env.pendingTimers()).toBe(0);
      stop();
    }
  });

  test('terminal refresh abort on session invalidation and error classification', () => {
    const unauthenticated = Object.assign(new Error('Unauthenticated'), {
      status: 401,
    });
    const inactive403 = Object.assign(new Error('Inactive'), {
      status: 403,
      code: 'ACCOUNT_INACTIVE',
    });
    const denial403 = Object.assign(new Error('Forbidden'), {
      status: 403,
      code: 'RESOURCE_NOT_FOUND',
    });
    expect(isSessionInvalidatingFailure(unauthenticated)).toBe(true);
    expect(isSessionInvalidatingFailure(inactive403)).toBe(true);
    expect(isSessionInvalidatingFailure(denial403)).toBe(false);
    expect(typeof SESSION_INVALIDATED_EVENT).toBe('string');
  });
});

describe('H4 DB-backed result state projections', () => {
  test('genuine zero, withheld, failed and not-applicable stay distinct with version pins', async () => {
    const expectations = [
      { key: 'zero', status: 'completed', finalScore: '0' },
      { key: 'withheld', status: 'withheld', finalScore: null },
      { key: 'failed', status: 'failed', finalScore: null },
      { key: 'na', status: 'not_applicable', finalScore: null },
      { key: 'pending', status: 'pending', finalScore: null },
    ] as const;
    for (const expected of expectations) {
      const outcome = await getOwnResult(dbClient.db, {
        studentId,
        sessionSlug: dbSlugs[expected.key]!,
      });
      expect(outcome.ok).toBe(true);
      if (!outcome.ok) continue;
      expect(outcome.result.session.status.assessmentStatus).toBe(
        expected.status,
      );
      expect(outcome.result.assessment?.status).toBe(expected.status);
      expect(outcome.result.assessment?.finalScore).toBe(
        expected.status === 'completed' ? expected.finalScore : null,
      );
      if (expected.status !== 'completed') {
        expect(outcome.result.assessment?.weightedMean).toBeNull();
        expect(outcome.result.assessment?.cefrLevel).toBeNull();
      }
      expect(outcome.result.versions.rubricVersionId).toBeTruthy();
      expect(outcome.result.versions.aiConfigurationVersionId).toBeTruthy();
    }
  });
});
describe('H4 student result state rendering', () => {
  test.each(['en', 'id'] as const)(
    'renders state notices and next steps without internal errors or fabricated scores (%s)',
    (locale) => {
      const copy = getStudentUiCopy(locale);
      const render = (detail: ResultDetail) =>
        renderToStaticMarkup(
          <AppRouterContext.Provider value={MOCK_APP_ROUTER}>
            <PathnameContext.Provider value="/app/history">
              <SearchParamsContext.Provider value={new URLSearchParams()}>
                <StudentProtectedDashboard
                  profile={{ ...PROFILE, preferredLocale: locale }}
                  preferredLocale={locale}
                >
                  <ResultDetailView
                    sessionSlug={detail.session.status.sessionSlug}
                    initialDetail={detail}
                  />
                </StudentProtectedDashboard>
              </SearchParamsContext.Provider>
            </PathnameContext.Provider>
          </AppRouterContext.Provider>,
        );

      const withheld = render(
        baseResult({
          session: {
            unitSlug: 'unit-h4',
            unitTitle: '[SYNTHETIC] Unit H4',
            scenarioSlug: 'scenario-h4',
            scenarioTitle: 'Scenario H4',
            finalScore: null,
            status: baseStatus({
              assessmentStatus: 'withheld',
              pollAfterMs: null,
            }),
          },
        }),
      );
      expect(withheld).toContain(copy.resultDetail.withheldNotice);
      expect(withheld).toContain(copy.common.noScore);
      expect(withheld).not.toContain(copy.resultDetail.zeroScoreNote);
      expect(withheld).toContain('role="status"');

      const failed = render(
        baseResult({
          session: {
            unitSlug: 'unit-h4',
            unitTitle: '[SYNTHETIC] Unit H4',
            scenarioSlug: 'scenario-h4',
            scenarioTitle: 'Scenario H4',
            finalScore: null,
            status: baseStatus({
              assessmentStatus: 'failed',
              pollAfterMs: null,
            }),
          },
        }),
      );
      expect(failed).toContain(copy.resultDetail.failedNotice);
      expect(failed).toContain(copy.resultDetail.failedNextStep);
      expect(failed).toContain('role="alert"');
      expect(failed).toContain(copy.common.noScore);
      expect(failed).not.toContain(copy.resultDetail.zeroScoreNote);
      expect(failed).not.toMatch(/stack trace|SQL|provider error|Gemini/i);

      const na = render(
        baseResult({
          session: {
            unitSlug: 'unit-h4',
            unitTitle: '[SYNTHETIC] Unit H4',
            scenarioSlug: 'scenario-h4',
            scenarioTitle: 'Scenario H4',
            finalScore: null,
            status: baseStatus({
              assessmentStatus: 'not_applicable',
              pollAfterMs: null,
            }),
          },
        }),
      );
      expect(na).toContain(copy.resultDetail.notApplicableNotice);
      expect(na).not.toContain(copy.resultDetail.cancelledNotice);
      expect(na).toContain(copy.common.noScore);

      const zero = render(
        baseResult({
          session: {
            unitSlug: 'unit-h4',
            unitTitle: '[SYNTHETIC] Unit H4',
            scenarioSlug: 'scenario-h4',
            scenarioTitle: 'Scenario H4',
            finalScore: '0',
            status: baseStatus({
              assessmentStatus: 'completed',
              pollAfterMs: null,
            }),
          },
          assessment: {
            status: 'completed',
            finalScore: '0',
            weightedMean: null,
            cefrLevel: null,
            feedback: null,
            feedbackStatus: 'pending',
            feedbackLanguage: 'en',
            assessedAt: '2026-12-10T10:05:00.000Z',
            dimensions: [],
          },
        }),
      );
      expect(zero).toContain(copy.resultDetail.zeroScoreNote);
      expect(zero).toContain(copy.resultDetail.unresolvedMetric);
      expect(zero).not.toContain(copy.resultDetail.withheldNotice);
      expect(zero).not.toContain('rubric-v1');
      expect(zero).not.toContain('ai-v1');
      expect(zero).not.toContain('[SYNTHETIC]');
      expect(zero).toContain('Unit H4');
    },
  );
});
