import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { SQL } from 'bun';
import { assertIsolatedTestDatabase } from '../../scripts/database/guard';
import { runMigrations } from '../../scripts/database/migrate';
import {
  createDatabaseClient,
  type DatabaseClient,
} from '../../src/infrastructure/database/client';
import { getOwnResult } from '../../src/features/conversation/result-projection';
import { listOwnHistory } from '../../src/features/conversation/session-read';
import { createPublishedConversationFixture } from '../conversation/helpers/sealed-fixture';
import { createProfile } from '../database/helpers';

const originalDevUrl = process.env.DATABASE_URL;
const testUrl = process.env.TEST_DATABASE_URL;
if (!testUrl) throw new Error('TEST_DATABASE_URL is required');
if (!originalDevUrl) throw new Error('DATABASE_URL is required');
assertIsolatedTestDatabase(testUrl, originalDevUrl);
process.env.DATABASE_URL = testUrl;

let sql: SQL;
let dbClient: DatabaseClient;
let ownerId = '';
let foreignId = '';
const sessionSlugs: Record<string, string> = {};

beforeAll(async () => {
  sql = new SQL(testUrl, { max: 2 });
  await sql`DROP SCHEMA IF EXISTS app CASCADE`;
  await sql`DROP SCHEMA IF EXISTS drizzle CASCADE`;
  await sql`DROP SCHEMA IF EXISTS pgboss CASCADE`;
  await runMigrations(testUrl);
  dbClient = createDatabaseClient(testUrl, { max: 2 });
  const owner = await createProfile(sql, 'student');
  const foreign = await createProfile(sql, 'student');
  ownerId = owner.profileId;
  foreignId = foreign.profileId;
  const fixture = await createPublishedConversationFixture(sql, {
    synthetic: true,
  });
  const insertSession = async (input: {
    key: string;
    status: string;
    finalScore: string | null;
    createdAt: string;
  }) => {
    const slug = `ses-p16-${input.key}-${crypto.randomUUID().replaceAll('-', '')}`;
    const created = await sql.begin(async (tx) => {
      const [session] = (await tx`
        INSERT INTO app.practice_sessions (
          student_id, slug, unit_version_id, scenario_version_id,
          activity_configuration_version_id, activity_type,
          ai_configuration_version_id, creation_key, interaction_status,
          end_reason, started_at, ended_at, synthetic, created_at, updated_at
        )
        VALUES (
          ${ownerId}, ${slug}, ${fixture.unitVersionId},
          ${fixture.scenarioVersionId}, ${fixture.configurationVersionId},
          'conversation', ${fixture.aiConfigurationVersionId},
          ${input.key}, 'finished', 'manual_finish',
          ${input.createdAt}::timestamptz,
          ${input.createdAt}::timestamptz + interval '1 second',
          true, ${input.createdAt}::timestamptz,
          ${input.createdAt}::timestamptz + interval '1 second'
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
        ${input.status}, ${input.finalScore},
        ${input.status === 'completed' ? input.finalScore : null},
        ${input.status === 'completed' ? 'B1' : null}, 'pending', 1,
        ${input.status === 'pending' ? null : sql`now()`}
      )
    `;
    sessionSlugs[input.key] = slug;
  };
  await insertSession({
    key: 'zero',
    status: 'completed',
    finalScore: '0',
    createdAt: '2026-12-10T10:00:00.000Z',
  });
  await insertSession({
    key: 'scored',
    status: 'completed',
    finalScore: '76.6666666667',
    createdAt: '2026-12-10T11:00:00.000Z',
  });
  await insertSession({
    key: 'withheld',
    status: 'withheld',
    finalScore: null,
    createdAt: '2026-12-10T12:00:00.000Z',
  });
  await insertSession({
    key: 'failed',
    status: 'failed',
    finalScore: null,
    createdAt: '2026-12-10T13:00:00.000Z',
  });
  await insertSession({
    key: 'na',
    status: 'not_applicable',
    finalScore: null,
    createdAt: '2026-12-10T14:00:00.000Z',
  });
  await insertSession({
    key: 'pending',
    status: 'pending',
    finalScore: null,
    createdAt: '2026-12-10T15:00:00.000Z',
  });
}, 45_000);

afterAll(async () => {
  if (dbClient) await dbClient.close();
  if (sql) await sql.close();
  if (originalDevUrl) process.env.DATABASE_URL = originalDevUrl;
}, 30_000);

describe('P16 student result projection states', () => {
  test('projects each terminal and non-terminal state without collapsing missing scores to zero', async () => {
    const expectations: Array<{
      key: string;
      status:
        'completed' | 'withheld' | 'failed' | 'not_applicable' | 'pending';
      finalScore: string | null;
    }> = [
      { key: 'zero', status: 'completed', finalScore: '0' },
      { key: 'scored', status: 'completed', finalScore: '76.6666666667' },
      { key: 'withheld', status: 'withheld', finalScore: null },
      { key: 'failed', status: 'failed', finalScore: null },
      { key: 'na', status: 'not_applicable', finalScore: null },
      { key: 'pending', status: 'pending', finalScore: null },
    ];
    for (const expected of expectations) {
      const outcome = await getOwnResult(dbClient.db, {
        studentId: ownerId,
        sessionSlug: sessionSlugs[expected.key]!,
      });
      expect(outcome.ok).toBe(true);
      if (!outcome.ok) continue;
      expect(outcome.result.assessment?.status).toBe(expected.status);
      expect(outcome.result.assessment?.finalScore).toBe(expected.finalScore);
      expect(outcome.result.session.status.assessmentStatus).toBe(
        expected.status,
      );
      expect(outcome.result.session.status.sessionSlug).toBe(
        sessionSlugs[expected.key],
      );
      expect(outcome.result.versions.rubricVersionId).toBeTruthy();
      if (expected.status === 'completed') {
        expect(outcome.result.assessment?.assessedAt).not.toBeNull();
      } else {
        expect(outcome.result.assessment?.weightedMean).toBeNull();
        expect(outcome.result.assessment?.cefrLevel).toBeNull();
      }
    }
  });

  test('rejects cross-account result access and keeps history consistent', async () => {
    const foreign = await getOwnResult(dbClient.db, {
      studentId: foreignId,
      sessionSlug: sessionSlugs.zero!,
    });
    expect(foreign.ok).toBe(false);
    if (!foreign.ok) {
      expect(foreign.failure.status).toBe(404);
      expect(foreign.failure.code).toBe('RESOURCE_NOT_FOUND');
    }

    const history = await listOwnHistory(dbClient.db, {
      studentId: ownerId,
      searchParams: new URLSearchParams(''),
      cursorSecret: 'test-history-cursor-secret-0123456789',
    });
    expect(history.ok).toBe(true);
    if (!history.ok) return;
    expect(history.page.items).toHaveLength(6);
    expect(history.page.summary).toEqual({
      total: 6,
      scored: 2,
      pendingOrWithheld: 2,
      failedOrCancelled: 2,
    });
    const bySlug = new Map(
      history.page.items.map((item) => [item.status.sessionSlug, item]),
    );
    expect(bySlug.get(sessionSlugs.zero!)?.finalScore).toBe('0');
    expect(bySlug.get(sessionSlugs.withheld!)?.finalScore).toBeNull();
    expect(bySlug.get(sessionSlugs.failed!)?.finalScore).toBeNull();
    expect(bySlug.get(sessionSlugs.na!)?.finalScore).toBeNull();
    expect(bySlug.get(sessionSlugs.pending!)?.finalScore).toBeNull();
    expect(bySlug.get(sessionSlugs.zero!)?.status.assessmentStatus).toBe(
      'completed',
    );
    expect(bySlug.get(sessionSlugs.withheld!)?.status.assessmentStatus).toBe(
      'withheld',
    );
  });
});
