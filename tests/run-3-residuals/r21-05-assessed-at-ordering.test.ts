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
  sql = new SQL(testUrl, { max: 6 });
  await resetAndMigrate(sql);
  dbClient = createDatabaseClient(testUrl);
}, 60_000);

afterAll(async () => {
  await dbClient.close();
  await sql.close();
});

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
  const pcm = new Uint8Array(3200);
  for (let i = 0; i < pcm.length; i += 1) {
    pcm[i] = i % 2 === 0 ? 0x10 : 0x20;
  }
  await store.appendStudentAudio(session.sessionId, 1, pcm, {
    startMs: 0,
    endMs: 100,
    sampleRateHz: 16_000,
    channels: 1,
    ttlMs: 60_000,
  });
  await store.saveTimeline(
    session.sessionId,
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
  return {
    fixture,
    sessionId: session.sessionId,
    studentProfileId: student.profileId,
    store,
  };
}

describe('R21-05 assessed_at transaction-start ordering', () => {
  test('sequential worker commit then statistics recompute yields a fresh snapshot watermark', async () => {
    const pending = await createPendingAssessment();
    const outcome = await processAssessConversationJob(
      {
        db: dbClient.db,
        evidenceStore: pending.store,
        speechAdapter: new MockAzureSpeechAdapter({ defaultMode: 'valid' }),
        evaluatorAdapter: new MockGeminiEvaluatorAdapter({
          defaultStep: { mode: 'worked_example' },
        }),
      },
      { sessionId: pending.sessionId },
    );
    expect(outcome.outcome).toBe('completed');
    expect(
      await recomputeStatisticsForSession(dbClient.db, pending.sessionId),
    ).toBe(true);

    const [row] = (await sql`
      SELECT ar.assessed_at, st.calculated_at
        FROM app.assessment_results ar
        JOIN app.student_statistics st
          ON st.student_id = (SELECT student_id FROM app.practice_sessions WHERE id = ar.session_id)
       WHERE ar.session_id = ${pending.sessionId}
    `) as Array<{ assessed_at: Date; calculated_at: Date }>;
    expect(row.calculated_at.getTime()).toBeGreaterThanOrEqual(
      row.assessed_at.getTime(),
    );
  }, 30_000);

  test('REGRESSION GUARD for transaction-start assessed_at edge: a concurrent stats snapshot must not suppress reconciliation', async () => {
    // Baseline (before R3.1-02): the UPDATE below omitted statistics_revision,
    // so reconciliation compared calculated_at > assessed_at and treated this
    // stale aggregate as fresh (enqueuedStatistics === 0, withheld missing).
    // With commit-ordered revisions, this same stale snapshot is detected and
    // its enqueue is attempted.
    const pending = await createPendingAssessment();
    const tx = new SQL(testUrl, { max: 1 });
    await tx`BEGIN`;
    try {
      // Deliberately bypass the shared ordering lock to reproduce the
      // historical assessed_at-behind-calculated_at defect: the statistics
      // snapshot is taken while this terminal write is uncommitted.
      // Simulate an assessed_at stamped at transaction start (now()) that is
      // strictly behind the later statistics statement_timestamp() by using
      // an explicit 2-second-back stamp, avoiding a wall-clock sleep.
      await tx`
        UPDATE app.assessment_results
           SET status = 'withheld', assessed_at = now() - interval '2 seconds',
               feedback_status = 'not_applicable', feedback_at = now(),
               statistics_revision = nextval('app.assessment_statistics_revision_seq'),
               statistics_revision_at = statement_timestamp()
         WHERE session_id = ${pending.sessionId}
      `;
      // A separate statistics recompute uses statement_timestamp() > assessed_at,
      // yet MVCC hides the uncommitted terminal assessment from its snapshot.
      expect(
        await recomputeStatisticsForSession(dbClient.db, pending.sessionId),
      ).toBe(true);
      await tx`COMMIT`;

      const [row] = (await sql`
        SELECT ar.assessed_at, ar.statistics_revision, st.calculated_at,
               st.applied_revision, st.status_counts
          FROM app.assessment_results ar
          JOIN app.student_statistics st
            ON st.student_id = ${pending.studentProfileId}
         WHERE ar.session_id = ${pending.sessionId}
      `) as Array<{
        assessed_at: Date;
        statistics_revision: number | string;
        calculated_at: Date;
        applied_revision: number | string;
        status_counts: { assessment?: Record<string, string> };
      }>;
      expect(row.calculated_at.getTime()).toBeGreaterThan(
        row.assessed_at.getTime(),
      );
      expect(Number(row.applied_revision)).toBeLessThan(
        Number(row.statistics_revision),
      );
      expect(row.status_counts.assessment?.withheld).toBeUndefined();

      const boss = {
        async send(): Promise<string> {
          throw new Error('statistics enqueue unavailable');
        },
      } as never;
      const reconciled = await reconcileConversationAssessments(
        dbClient.db,
        boss,
      );
      // Corrected behavior: the stale aggregate is detected; send() is
      // attempted and fails, so enqueuedStatistics stays 0 while failed >= 1.
      expect(reconciled.enqueuedStatistics).toBe(0);
      expect(reconciled.failed).toBeGreaterThanOrEqual(1);
    } finally {
      try {
        await tx`ROLLBACK`;
      } catch {
        // Already committed.
      }
      await tx.close();
    }
  }, 30_000);
});
