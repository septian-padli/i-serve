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
import {
  recomputeStatisticsForSession,
  STATISTICS_ORDERING_LOCK_KEY,
} from '../../src/features/statistics/statistics-service';
import {
  processAssessConversationJob,
  type AssessConversationDependencies,
} from '../../src/worker/handlers/assess-conversation';
import { processRecomputeStatisticsJob } from '../../src/worker/handlers/recompute-statistics';
import { reconcileConversationAssessments } from '../../src/worker/handlers/reconcile-assessments';
import { createConversationSessionFixture } from '../activity/helpers/conversation-fixture';
import { createProfile, resetAndMigrate } from '../database/helpers';
import {
  createPublishedConversationFixture,
  type SealedConversationFixture,
} from '../conversation/helpers/sealed-fixture';

const originalDevUrl = process.env.DATABASE_URL;
const testUrl = process.env.TEST_DATABASE_URL;
if (!testUrl) throw new Error('TEST_DATABASE_URL is required');
if (!originalDevUrl) throw new Error('DATABASE_URL is required');
assertIsolatedTestDatabase(testUrl, originalDevUrl);

const BARRIER_TIMEOUT_MS = 10_000;

interface TestBarrier {
  waitForArrival(): Promise<void>;
  arriveAndWait(): Promise<void>;
  arrive(): void;
  release(): void;
}

function createBarrier(): TestBarrier {
  const opened = Promise.withResolvers<void>();
  const arrived = Promise.withResolvers<void>();
  const timer = setTimeout(() => {
    arrived.reject(new Error('Deterministic barrier arrival timed out'));
  }, BARRIER_TIMEOUT_MS);
  timer.unref?.();
  return {
    async waitForArrival(): Promise<void> {
      await arrived.promise;
    },
    async arriveAndWait(): Promise<void> {
      clearTimeout(timer);
      arrived.resolve();
      await opened.promise;
    },
    arrive(): void {
      clearTimeout(timer);
      arrived.resolve();
    },
    release(): void {
      clearTimeout(timer);
      opened.resolve();
    },
  };
}

function failingStatisticsBoss(): never {
  return {
    async send(): Promise<string> {
      throw new Error('statistics enqueue unavailable');
    },
  } as never;
}

interface PendingAssessment {
  fixture: SealedConversationFixture;
  sessionId: string;
  studentProfileId: string;
  store: MemoryEvidenceStore;
}

let sharedSql: SQL;
let sharedDb: DatabaseClient;
let statsSql: SQL;
let statsDb: DatabaseClient;
let assessmentSql: SQL;

beforeAll(async () => {
  sharedSql = new SQL(testUrl, { max: 6 });
  await resetAndMigrate(sharedSql);
  sharedDb = createDatabaseClient(testUrl, { max: 4 });
  // Three separate pools: statistics consumer, assessment writer, and test
  // observer. Each has its own MVCC snapshot boundary.
  statsSql = new SQL(testUrl, { max: 2 });
  statsDb = createDatabaseClient(testUrl, { max: 2 });
  assessmentSql = new SQL(testUrl, { max: 1 });
}, 60_000);

afterAll(async () => {
  await Promise.all([sharedDb.close(), statsDb.close()]);
  await Promise.all([
    sharedSql.close(),
    statsSql.close(),
    assessmentSql.close(),
  ]);
});

async function createPendingAssessment(): Promise<PendingAssessment> {
  const fixture = await createPublishedConversationFixture(sharedSql, {
    synthetic: true,
    initiator: 'ai',
    enabled: true,
    publishUnit: true,
  });
  const student = await createProfile(sharedSql, 'student');
  const session = await createConversationSessionFixture(sharedSql, {
    studentProfileId: student.profileId,
    unitVersionId: fixture.unitVersionId,
    scenarioVersionId: fixture.scenarioVersionId,
    scenarioId: fixture.scenarioId,
  });
  await sharedSql`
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

function workerDeps(
  pending: PendingAssessment,
  boss?: AssessConversationDependencies['boss'],
): AssessConversationDependencies {
  return {
    db: sharedDb.db,
    boss,
    evidenceStore: pending.store,
    speechAdapter: new MockAzureSpeechAdapter({ defaultMode: 'valid' }),
    evaluatorAdapter: new MockGeminiEvaluatorAdapter({
      defaultStep: { mode: 'worked_example' },
    }),
  };
}

interface StudentStatRow {
  student_id: string;
  status_counts: { assessment?: Record<string, string> };
  source_session_count: number | string;
  scored_session_count: number | string;
  score_series: unknown[];
  calculated_at: Date;
  applied_revision: number | string;
}

async function studentStat(studentProfileId: string) {
  const [row] = (await sharedSql`
    SELECT student_id, status_counts, source_session_count, scored_session_count,
           score_series, calculated_at, applied_revision
      FROM app.student_statistics
     WHERE student_id = ${studentProfileId}
  `) as StudentStatRow[];
  return row;
}

async function studentStatsByStudent(): Promise<Map<string, StudentStatRow>> {
  const rows = (await sharedSql`
    SELECT student_id, status_counts, source_session_count, scored_session_count,
           score_series, calculated_at, applied_revision
      FROM app.student_statistics
  `) as StudentStatRow[];
  return new Map(rows.map((row) => [row.student_id, row]));
}

describe('RUN 3.1 H2 — R3.1-02 R21-05 statistics ordering correction', () => {
  test('T01/T02/T03/T04/T06/T14/T15: uncommitted terminal result with behind assessed_at is not treated as fresh', async () => {
    const pending = await createPendingAssessment();
    const barrier = createBarrier();

    // Connection 1 is a raw writer without the shared lock: it allocates a
    // low revision and holds an uncommitted terminal result with assessed_at
    // behind the statistics timestamp. Connection 2 is a statistics recompute
    // that acquires the shared lock and snapshots while R1 is uncommitted.
    const writer = (async () => {
      await assessmentSql`BEGIN`;
      await assessmentSql`
        UPDATE app.assessment_results
           SET status = 'withheld',
               assessed_at = now() - interval '2 seconds',
               feedback_status = 'not_applicable',
               feedback_at = now(),
               statistics_revision = nextval('app.assessment_statistics_revision_seq'),
               statistics_revision_at = statement_timestamp()
         WHERE session_id = ${pending.sessionId}
      `;
      await barrier.arriveAndWait();
      await assessmentSql`COMMIT`;
    })();

    try {
      await barrier.waitForArrival();
      // Unlocked writer holds revision R1 uncommitted; locked recompute takes
      // its snapshot with no terminal result visible (applied_revision 0).
      expect(
        await recomputeStatisticsForSession(statsDb.db, pending.sessionId),
      ).toBe(true);
    } finally {
      barrier.release();
      await writer;
    }

    const [result] = (await sharedSql`
      SELECT assessed_at, statistics_revision
        FROM app.assessment_results
       WHERE session_id = ${pending.sessionId}
    `) as Array<{ assessed_at: Date; statistics_revision: number | string }>;
    const staleStat = await studentStat(pending.studentProfileId);
    expect(staleStat).toBeDefined();
    // Timestamp-only freshness would call this snapshot fresh; the revision
    // proves it is stale.
    expect(staleStat!.calculated_at.getTime()).toBeGreaterThan(
      result.assessed_at.getTime(),
    );
    expect(Number(staleStat!.applied_revision)).toBeLessThan(
      Number(result.statistics_revision),
    );
    expect(staleStat!.status_counts.assessment?.withheld).toBeUndefined();

    const boss = failingStatisticsBoss();
    const reconciled = await reconcileConversationAssessments(
      sharedDb.db,
      boss,
    );
    expect(reconciled.enqueuedStatistics).toBe(0);
    expect(reconciled.failed).toBeGreaterThanOrEqual(1);

    // After recompute, the withheld result is represented exactly once and
    // reconciliation becomes idempotent.
    expect(
      await recomputeStatisticsForSession(statsDb.db, pending.sessionId),
    ).toBe(true);
    const freshStat = await studentStat(pending.studentProfileId);
    expect(Number(freshStat!.applied_revision)).toBeGreaterThanOrEqual(
      Number(result.statistics_revision),
    );
    expect(freshStat!.status_counts.assessment?.withheld).toBe('1');
    expect(Number(freshStat!.scored_session_count)).toBe(0);
    expect(freshStat!.score_series).toEqual([]);

    const after = await reconcileConversationAssessments(sharedDb.db, boss);
    expect(after.enqueuedStatistics).toBe(0);
    expect(after.failed).toBe(0);
  }, 30_000);

  test('T07/T18/T15: simultaneous completed results on two connections counted exactly once', async () => {
    const first = await createPendingAssessment();
    const second = await createPendingAssessment();
    const barrier = createBarrier();

    // connA holds the shared ordering lock; connB blocks on it. Revisions
    // are allocated and committed in lock order, never out of commit order.
    const connA = new SQL(testUrl, { max: 1 });
    const connB = new SQL(testUrl, { max: 1 });
    await connA`BEGIN`;
    await connA`SELECT pg_advisory_xact_lock(${STATISTICS_ORDERING_LOCK_KEY})`;
    // Start connB only after connA owns the lock, so connB deterministically
    // blocks waiting for connA rather than racing to acquire it first.
    const startedB = connB`BEGIN`.then(
      () =>
        connB`SELECT pg_advisory_xact_lock(${STATISTICS_ORDERING_LOCK_KEY})`,
    );
    // Wait until connB is actually blocked on the advisory lock.
    const lockDeadline = Date.now() + BARRIER_TIMEOUT_MS;
    for (;;) {
      const [row] = (await statsSql`
        SELECT count(*)::int AS blocked
          FROM pg_stat_activity
         WHERE datname = current_database()
           AND wait_event_type = 'Lock'
           AND wait_event = 'advisory'
      `) as Array<{ blocked: number }>;
      if (row.blocked >= 1) break;
      if (Date.now() > lockDeadline) {
        throw new Error('Advisory lock contention barrier timed out');
      }
      await Bun.sleep(5);
    }
    barrier.arrive();
    await connA`
      UPDATE app.assessment_results
         SET status = 'completed',
             final_score = 80,
             weighted_mean = 80,
             cefr_level = 'B2',
             feedback_status = 'not_applicable',
             assessed_at = now(),
             feedback_at = now(),
             statistics_revision = nextval('app.assessment_statistics_revision_seq'),
             statistics_revision_at = statement_timestamp()
       WHERE session_id = ${first.sessionId}
    `;
    await connA`COMMIT`;
    await startedB;
    await connB`
      UPDATE app.assessment_results
         SET status = 'completed',
             final_score = 80,
             weighted_mean = 80,
             cefr_level = 'B2',
             feedback_status = 'not_applicable',
             assessed_at = now(),
             feedback_at = now(),
             statistics_revision = nextval('app.assessment_statistics_revision_seq'),
             statistics_revision_at = statement_timestamp()
       WHERE session_id = ${second.sessionId}
    `;
    await connB`COMMIT`;
    await Promise.all([connA.close(), connB.close()]);

    expect(
      await recomputeStatisticsForSession(statsDb.db, first.sessionId),
    ).toBe(true);
    expect(
      await recomputeStatisticsForSession(statsDb.db, second.sessionId),
    ).toBe(true);
    const stats = await studentStatsByStudent();
    const firstStat = stats.get(first.studentProfileId);
    const secondStat = stats.get(second.studentProfileId);
    expect(firstStat).toBeDefined();
    expect(secondStat).toBeDefined();
    expect(Number(firstStat!.status_counts.assessment?.completed)).toBe(1);
    expect(Number(secondStat!.status_counts.assessment?.completed)).toBe(1);
    expect(firstStat!.score_series.length).toBe(1);
    expect(secondStat!.score_series.length).toBe(1);

    const boss = failingStatisticsBoss();
    expect(
      (await reconcileConversationAssessments(sharedDb.db, boss))
        .enqueuedStatistics,
    ).toBe(0);
    expect(
      (await reconcileConversationAssessments(sharedDb.db, boss)).failed,
    ).toBe(0);
  }, 30_000);

  test('T08/T09/T10/T11/T12/T13/T16/T17/T18: worker writes, stale replay, duplicate dispatch, ties', async () => {
    const completed = await createPendingAssessment();
    const withheld = await createPendingAssessment();
    const failed = await createPendingAssessment();
    const notApplicable = await createPendingAssessment();

    // T11/T08/T09/T10: real worker terminal writes on independent connections.
    const deps = workerDeps(completed, failingStatisticsBoss());
    const evaluated = await processAssessConversationJob(deps, {
      sessionId: completed.sessionId,
    });
    expect(evaluated.outcome).toBe('completed');

    await assessmentSql`BEGIN`;
    try {
      await assessmentSql`
        UPDATE app.assessment_results
           SET status = 'withheld',
               assessed_at = now(),
               feedback_status = 'not_applicable',
               feedback_at = now(),
               statistics_revision = nextval('app.assessment_statistics_revision_seq'),
               statistics_revision_at = statement_timestamp()
         WHERE session_id = ${withheld.sessionId}
      `;
      await assessmentSql`
        UPDATE app.assessment_results
           SET status = 'failed',
               assessed_at = now(),
               feedback_status = 'failed',
               feedback_at = now(),
               failure_code = 'EVALUATOR_PROVIDER_ERROR',
               statistics_revision = nextval('app.assessment_statistics_revision_seq'),
               statistics_revision_at = statement_timestamp()
         WHERE session_id = ${failed.sessionId}
      `;
      await assessmentSql`
        UPDATE app.assessment_results
           SET status = 'not_applicable',
               assessed_at = now(),
               feedback_status = 'not_applicable',
               feedback_at = now(),
               statistics_revision = nextval('app.assessment_statistics_revision_seq'),
               statistics_revision_at = statement_timestamp()
         WHERE session_id = ${notApplicable.sessionId}
      `;
      await assessmentSql`COMMIT`;
    } catch (error) {
      await assessmentSql`ROLLBACK`;
      throw error;
    }

    // T14/T15/T17: application clock and assessed_at are irrelevant to
    // reconciliation freshness; the stat rows start at applied_revision 0.
    const boss = failingStatisticsBoss();
    const firstPass = await reconcileConversationAssessments(sharedDb.db, boss);
    expect(firstPass.failed).toBeGreaterThanOrEqual(4);
    expect(firstPass.enqueuedStatistics).toBe(0);
    // T12/T13: replaying an already-terminal assessment and duplicate dispatch
    // must not change the terminal state or create extra revisions.
    const replay = await processAssessConversationJob(
      workerDeps(completed, failingStatisticsBoss()),
      { sessionId: completed.sessionId },
    );
    expect(replay.outcome).toBe('already_terminal');
    expect(
      await processRecomputeStatisticsJob(statsDb.db, {
        sessionId: completed.sessionId,
      }),
    ).toEqual({ recomputed: true });
    for (const pending of [withheld, failed, notApplicable]) {
      await processRecomputeStatisticsJob(statsDb.db, {
        sessionId: pending.sessionId,
      });
    }
    await processRecomputeStatisticsJob(statsDb.db, {
      sessionId: completed.sessionId,
    });

    const after = await studentStatsByStudent();
    expect(
      Number(
        after.get(completed.studentProfileId)?.status_counts.assessment
          ?.completed,
      ),
    ).toBe(1);
    expect(
      Number(
        after.get(withheld.studentProfileId)?.status_counts.assessment
          ?.withheld,
      ),
    ).toBe(1);
    expect(
      Number(
        after.get(failed.studentProfileId)?.status_counts.assessment?.failed,
      ),
    ).toBe(1);
    expect(
      Number(
        after.get(notApplicable.studentProfileId)?.status_counts.assessment
          ?.not_applicable,
      ),
    ).toBe(1);
    expect(
      Number(after.get(completed.studentProfileId)?.applied_revision),
    ).toBeGreaterThanOrEqual(1);

    // T16: timestamp ties (identical assessed_at and calculated_at) and
    // sub-millisecond DB precision cannot suppress a lower-applied_revision
    // aggregate.
    const tiedTimestamp = after.get(completed.studentProfileId)!.calculated_at;
    const tiePending = await createPendingAssessment();
    await assessmentSql`
      UPDATE app.assessment_results
         SET status = 'withheld',
             assessed_at = ${tiedTimestamp},
             feedback_status = 'not_applicable',
             feedback_at = ${tiedTimestamp},
             statistics_revision = nextval('app.assessment_statistics_revision_seq'),
             statistics_revision_at = ${tiedTimestamp}
       WHERE session_id = ${tiePending.sessionId}
    `;
    const tieReconciled = await reconcileConversationAssessments(
      sharedDb.db,
      boss,
    );
    expect(tieReconciled.failed).toBeGreaterThanOrEqual(1);
    expect(tieReconciled.enqueuedStatistics).toBe(0);
    await processRecomputeStatisticsJob(statsDb.db, {
      sessionId: tiePending.sessionId,
    });
    expect(
      Number(
        (await studentStat(tiePending.studentProfileId))?.status_counts
          .assessment?.withheld,
      ),
    ).toBe(1);
  }, 30_000);
});
