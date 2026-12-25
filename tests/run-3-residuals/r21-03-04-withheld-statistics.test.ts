import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { SQL } from 'bun';
import { assertIsolatedTestDatabase } from '../../scripts/database/guard';
import {
  createDatabaseClient,
  type DatabaseClient,
} from '../../src/infrastructure/database/client';
import { MockGeminiEvaluatorAdapter } from '../../src/infrastructure/ai/evaluator/mock-gemini-evaluator-adapter';
import { MockAzureSpeechAdapter } from '../../src/infrastructure/ai/speech/mock-azure-speech-adapter';
import { MemoryEvidenceStore } from '../../src/infrastructure/evidence/memory-evidence-store';
import { recomputeStatisticsForSession } from '../../src/features/statistics/statistics-service';
import { processAssessConversationJob } from '../../src/worker/handlers/assess-conversation';
import { reconcileConversationAssessments } from '../../src/worker/handlers/reconcile-assessments';
import { createConversationSessionFixture } from '../activity/helpers/conversation-fixture';
import { createProfile, resetAndMigrate } from '../database/helpers';
import { createPublishedConversationFixture } from '../conversation/helpers/sealed-fixture';

const originalDevUrl = process.env.DATABASE_URL;
const testUrl = process.env.TEST_DATABASE_URL;
if (!testUrl) throw new Error('TEST_DATABASE_URL is required');
if (!originalDevUrl) throw new Error('DATABASE_URL is required');
assertIsolatedTestDatabase(testUrl, originalDevUrl);

let sql: SQL;
let dbClient: DatabaseClient;

beforeAll(async () => {
  sql = new SQL(testUrl, { max: 4 });
  await resetAndMigrate(sql);
  dbClient = createDatabaseClient(testUrl);
}, 60_000);

afterAll(async () => {
  await dbClient.close();
  await sql.close();
});

async function seedEvidence(
  store: MemoryEvidenceStore,
  sessionId: string,
): Promise<void> {
  const pcm = new Uint8Array(3200);
  for (let i = 0; i < pcm.length; i += 1) {
    pcm[i] = i % 2 === 0 ? 0x10 : 0x20;
  }
  await store.appendStudentAudio(sessionId, 1, pcm, {
    startMs: 0,
    endMs: 100,
    sampleRateHz: 16_000,
    channels: 1,
    ttlMs: 60_000,
  });
  await store.saveTimeline(
    sessionId,
    [
      {
        turnNo: 1,
        speaker: 'student',
        text: 'Good afternoon, may I take your order?',
        startedAtMs: 0,
        endedAtMs: 100,
      },
    ],
    60_000,
  );
}

interface PendingAssessment {
  fixture: Awaited<ReturnType<typeof createPublishedConversationFixture>>;
  sessionId: string;
  studentProfileId: string;
  store: MemoryEvidenceStore;
}

async function createPendingAssessment(): Promise<PendingAssessment> {
  const fixture = await createPublishedConversationFixture(sql, {
    synthetic: true,
    initiator: 'ai',
    enabled: true,
    publishUnit: true,
  });
  const student = await createProfile(sql, 'student');
  const session = await createConversationSessionFixture(sql, {
    studentProfileId: student.profileId,
    unitVersionId: fixture.unitVersionId,
    scenarioVersionId: fixture.scenarioVersionId,
    scenarioId: fixture.scenarioId,
  });
  await sql`
    INSERT INTO app.assessment_results
      (session_id, rubric_version_id, ai_configuration_version_id, status,
       feedback_status, processing_revision, updated_at)
    VALUES (
      ${session.sessionId}, ${fixture.rubricVersionId},
      ${fixture.aiConfigurationVersionId},
      'pending', 'pending', 0, now()
    )
  `;
  const store = new MemoryEvidenceStore();
  await seedEvidence(store, session.sessionId);
  return {
    fixture,
    sessionId: session.sessionId,
    studentProfileId: student.profileId,
    store,
  };
}

function baseDeps(pending: PendingAssessment) {
  return {
    db: dbClient.db,
    evidenceStore: pending.store,
    speechAdapter: new MockAzureSpeechAdapter({ defaultMode: 'valid' }),
    evaluatorAdapter: new MockGeminiEvaluatorAdapter({
      defaultStep: { mode: 'worked_example' },
    }),
  };
}

describe('R21-03 / R21-04 withheld-specific statistics and terminal projection', () => {
  test('worker-produced withheld result is excluded from scores and reconciled into withheld status counts', async () => {
    const pending = await createPendingAssessment();
    const deps = baseDeps(pending);
    deps.evaluatorAdapter = new MockGeminiEvaluatorAdapter({
      defaultStep: { mode: 'ne', neKey: 'pronunciation' },
    });
    const outcome = await processAssessConversationJob(deps, {
      sessionId: pending.sessionId,
    });
    expect(outcome.outcome).toBe('withheld');

    const [assessment] = (await sql`
      SELECT status, final_score, weighted_mean, cefr_level, assessed_at,
             feedback_status
        FROM app.assessment_results
       WHERE session_id = ${pending.sessionId}
    `) as Array<{
      status: string;
      final_score: string | null;
      weighted_mean: string | null;
      cefr_level: string | null;
      assessed_at: Date | null;
      feedback_status: string;
    }>;
    expect(assessment.status).toBe('withheld');
    expect(assessment.final_score).toBeNull();
    expect(assessment.weighted_mean).toBeNull();
    expect(assessment.cefr_level).toBeNull();
    expect(assessment.assessed_at).not.toBeNull();

    const boss = {
      async send(): Promise<string> {
        throw new Error('statistics enqueue unavailable');
      },
    } as never;
    // No aggregate row exists yet: reconciliation detects the withheld row and
    // attempts to enqueue a recomputation.
    const [beforeCount] = (await sql`
      SELECT count(*)::int AS count FROM app.student_statistics
       WHERE student_id = ${pending.studentProfileId}
    `) as Array<{ count: number }>;
    expect(beforeCount.count).toBe(0);
    const reconciledBefore = await reconcileConversationAssessments(
      dbClient.db,
      boss,
    );
    expect(reconciledBefore.enqueuedStatistics).toBe(0);
    expect(reconciledBefore.failed).toBeGreaterThanOrEqual(1);

    // Reconciliation detects the withheld row again only while no aggregate
    // snapshot is newer than assessed_at. Recompute, then assert idempotence.
    expect(
      await recomputeStatisticsForSession(dbClient.db, pending.sessionId),
    ).toBe(true);

    const [studentStat] = (await sql`
      SELECT status_counts, scored_session_count, source_session_count,
             score_series, calculated_at
        FROM app.student_statistics
       WHERE student_id = ${pending.studentProfileId}
    `) as Array<{
      status_counts: { assessment?: Record<string, string> };
      scored_session_count: number | string;
      source_session_count: number | string;
      score_series: unknown[];
      calculated_at: Date;
    }>;
    expect(studentStat.status_counts.assessment?.withheld).toBe('1');
    expect(studentStat.status_counts.assessment?.completed).toBeUndefined();
    expect(Number(studentStat.scored_session_count)).toBe(0);
    expect(Number(studentStat.source_session_count)).toBeGreaterThanOrEqual(1);
    expect(studentStat.score_series).toEqual([]);
    expect(studentStat.calculated_at.getTime()).toBeGreaterThanOrEqual(
      assessment.assessed_at!.getTime(),
    );

    const reconciledAfter = await reconcileConversationAssessments(
      dbClient.db,
      boss,
    );
    expect(reconciledAfter.enqueuedStatistics).toBe(0);
    expect(reconciledAfter.failed).toBe(0);
  }, 30_000);

  test('worker-produced failed result is represented in failed status counts with no numeric score', async () => {
    const pending = await createPendingAssessment();
    const deps = baseDeps(pending);
    deps.evaluatorAdapter = Object.assign(
      new MockGeminiEvaluatorAdapter({
        defaultStep: { mode: 'worked_example' },
      }),
      {
        async evaluate(): Promise<never> {
          throw new Error('EVALUATOR_PROVIDER_ERROR');
        },
      },
    );
    const outcome = await processAssessConversationJob(deps, {
      sessionId: pending.sessionId,
    });
    expect(outcome.outcome).toBe('failed');
    expect(
      await recomputeStatisticsForSession(dbClient.db, pending.sessionId),
    ).toBe(true);
    const [stat] = (await sql`
      SELECT status_counts, scored_session_count, score_series
        FROM app.student_statistics
       WHERE student_id = ${pending.studentProfileId}
    `) as Array<{
      status_counts: { assessment?: Record<string, string> };
      scored_session_count: number | string;
      score_series: unknown[];
    }>;
    expect(stat.status_counts.assessment?.failed).toBe('1');
    expect(Number(stat.scored_session_count)).toBe(0);
    expect(stat.score_series).toEqual([]);
  }, 30_000);
});
