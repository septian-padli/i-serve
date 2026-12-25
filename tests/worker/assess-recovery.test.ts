import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import type { PgBoss } from 'pg-boss';
import { SQL } from 'bun';
import { assertIsolatedTestDatabase } from '../../scripts/database/guard';
import { MockGeminiEvaluatorAdapter } from '../../src/infrastructure/ai/evaluator/mock-gemini-evaluator-adapter';
import type { SpeechSegmentInput } from '../../src/infrastructure/ai/speech/types';
import { MockAzureSpeechAdapter } from '../../src/infrastructure/ai/speech/mock-azure-speech-adapter';
import { MemoryEvidenceStore } from '../../src/infrastructure/evidence/memory-evidence-store';
import {
  createDatabaseClient,
  speechAssessments,
  type DatabaseClient,
} from '../../src/infrastructure/database/client';
import { recomputeStatisticsForSession } from '../../src/features/statistics/statistics-service';
import {
  ASSESS_ACTIVITY_QUEUE,
  ASSESS_VOCAB_QUEUE,
  createQueueBoss,
} from '../../src/infrastructure/queue/boss';
import { createConversationWorker } from '../../src/worker';
import { processAssessActivityJob } from '../../src/worker/handlers/assess-activity';
import { processAssessConversationJob } from '../../src/worker/handlers/assess-conversation';
import { processAssessVocabJob } from '../../src/worker/handlers/assess-vocab';
import { reconcileConversationAssessments } from '../../src/worker/handlers/reconcile-assessments';
import { createConversationSessionFixture } from '../activity/helpers/conversation-fixture';
import {
  createPublishedActivityFixture,
  type SealedActivityFixture,
} from '../activity/helpers/sealed-activity-fixture';
import { createProfile, resetAndMigrate } from '../database/helpers';
import { createPublishedConversationFixture } from '../conversation/helpers/sealed-fixture';
import {
  createPublishedVocabFixture,
  type SealedVocabFixture,
} from '../vocab-focus/helpers/sealed-vocab-fixture';

const originalDevUrl = process.env.DATABASE_URL;
const testUrl = process.env.TEST_DATABASE_URL;
if (!testUrl) throw new Error('TEST_DATABASE_URL is required');
if (!originalDevUrl) throw new Error('DATABASE_URL is required');
assertIsolatedTestDatabase(testUrl, originalDevUrl);

let sql: SQL;
let dbClient: DatabaseClient;
let activityFixture: SealedActivityFixture;
let vocabFixture: SealedVocabFixture;

beforeAll(async () => {
  sql = new SQL(testUrl, { max: 2 });
  await resetAndMigrate(sql);
  dbClient = createDatabaseClient(testUrl);
  const lecturer = await createProfile(sql, 'lecturer');
  activityFixture = await createPublishedActivityFixture(sql, {
    questionCount: 5,
    lecturerProfileId: lecturer.profileId,
  });
  vocabFixture = await createPublishedVocabFixture(sql, {
    referenceCount: 1,
    itemCount: 1,
    lecturerProfileId: lecturer.profileId,
    withAudioAssets: false,
  });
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

async function createPendingAssessment(
  options: {
    status?: 'pending' | 'processing';
    processingRevision?: number;
    staleUpdatedAt?: boolean;
    withEvidence?: MemoryEvidenceStore;
  } = {},
): Promise<{
  fixture: Awaited<ReturnType<typeof createPublishedConversationFixture>>;
  sessionId: string;
  studentProfileId: string;
  store: MemoryEvidenceStore;
}> {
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
  const staleUpdatedAt = options.staleUpdatedAt === true;
  await sql`
    INSERT INTO app.assessment_results
      (session_id, rubric_version_id, ai_configuration_version_id, status,
       feedback_status, processing_revision, updated_at)
    VALUES (
      ${session.sessionId}, ${fixture.rubricVersionId},
      ${fixture.aiConfigurationVersionId},
      ${options.status ?? 'pending'}, 'pending',
      ${options.processingRevision ?? 0},
      CASE WHEN ${staleUpdatedAt} THEN now() - interval '10 minutes' ELSE now() END
    )
  `;
  const store = options.withEvidence ?? new MemoryEvidenceStore();
  await seedEvidence(store, session.sessionId);
  return {
    fixture,
    sessionId: session.sessionId,
    studentProfileId: student.profileId,
    store,
  };
}

async function createPendingActivityAssessment(
  options: {
    status?: 'pending' | 'processing';
    processingRevision?: number;
    staleUpdatedAt?: boolean;
  } = {},
): Promise<{ sessionId: string }> {
  const student = await createProfile(sql, 'student');
  const slug = `ses-${crypto.randomUUID().replaceAll('-', '').slice(0, 24)}`;
  const createdAt = new Date(Date.now() - 60_000);
  const endedAt = new Date();
  const session = await sql.begin(async (tx) => {
    const [created] = (await tx`
      INSERT INTO app.practice_sessions (
        student_id, slug, unit_version_id, scenario_version_id,
        activity_configuration_version_id, activity_type,
        ai_configuration_version_id, creation_key, interaction_status,
        end_reason, started_at, ended_at, last_activity_at, created_at, updated_at,
        synthetic
      )
      VALUES (
        ${student.profileId}, ${slug}, ${activityFixture.unitVersionId},
        ${activityFixture.scenarioVersionId},
        ${activityFixture.configurationVersionId}, 'activity',
        ${activityFixture.aiConfigurationVersionId},
        ${`act-session-${crypto.randomUUID()}`}, 'finished', 'manual_finish',
        ${createdAt}, ${endedAt}, ${endedAt}, ${createdAt}, ${createdAt}, true
      )
      RETURNING id
    `) as Array<{ id: string }>;
    await tx`
      INSERT INTO app.activity_sessions (
        session_id, configuration_version_id, selection_completed_at
      )
      VALUES (
        ${created!.id}, ${activityFixture.configurationVersionId}, ${endedAt}
      )
    `;
    return created!;
  });
  const staleUpdatedAt = options.staleUpdatedAt === true;
  await sql`
    INSERT INTO app.assessment_results
      (session_id, rubric_version_id, ai_configuration_version_id, status,
       feedback_status, processing_revision, updated_at)
    VALUES (
      ${session!.id}, ${activityFixture.rubricVersionId},
      ${activityFixture.aiConfigurationVersionId},
      ${options.status ?? 'pending'}, 'pending',
      ${options.processingRevision ?? 0},
      CASE WHEN ${staleUpdatedAt} THEN now() - interval '10 minutes' ELSE now() END
    )
  `;
  return { sessionId: session!.id };
}

async function createPendingVocabAssessment(
  options: {
    status?: 'pending' | 'processing';
    processingRevision?: number;
    staleUpdatedAt?: boolean;
    synthetic?: boolean;
  } = {},
): Promise<{ sessionId: string }> {
  const student = await createProfile(sql, 'student');
  const slug = `ses-${crypto.randomUUID().replaceAll('-', '').slice(0, 24)}`;
  const createdAt = new Date(Date.now() - 60_000);
  const endedAt = new Date();
  const session = await sql.begin(async (tx) => {
    const [created] = (await tx`
      INSERT INTO app.practice_sessions (
        student_id, slug, unit_version_id, scenario_version_id,
        activity_configuration_version_id, activity_type,
        ai_configuration_version_id, creation_key, interaction_status,
        end_reason, started_at, ended_at, last_activity_at, created_at, updated_at,
        synthetic
      )
      VALUES (
        ${student.profileId}, ${slug}, ${vocabFixture.unitVersionId},
        ${vocabFixture.scenarioVersionId}, ${vocabFixture.configurationVersionId},
        'vocab_focus', ${vocabFixture.aiConfigurationVersionId},
        ${`voc-session-${crypto.randomUUID()}`}, 'finished', 'manual_finish',
        ${createdAt}, ${endedAt}, ${endedAt}, ${createdAt}, ${createdAt},
        ${options.synthetic === true}
      )
      RETURNING id
    `) as Array<{ id: string }>;
    await tx`
      INSERT INTO app.vocab_sessions (
        session_id, configuration_version_id, target_item_count
      )
      VALUES (${created!.id}, ${vocabFixture.configurationVersionId}, 1)
    `;
    return created!;
  });
  const staleUpdatedAt = options.staleUpdatedAt === true;
  await sql`
    INSERT INTO app.assessment_results
      (session_id, rubric_version_id, ai_configuration_version_id, status,
       feedback_status, processing_revision, updated_at)
    VALUES (
      ${session!.id}, ${vocabFixture.rubricVersionId},
      ${vocabFixture.aiConfigurationVersionId},
      ${options.status ?? 'pending'}, 'pending',
      ${options.processingRevision ?? 0},
      CASE WHEN ${staleUpdatedAt} THEN now() - interval '10 minutes' ELSE now() END
    )
  `;
  return { sessionId: session!.id };
}

describe('P14 conversation worker recovery', () => {
  test('reconciles a missed dispatch and processes the durable pending assessment', async () => {
    const pending = await createPendingAssessment();
    const boss = createQueueBoss(sql);
    await boss.start();
    const processed = Promise.withResolvers<string>();
    const statsProcessed = Promise.withResolvers<string>();
    const worker = createConversationWorker({
      db: dbClient.db,
      boss,
      evidenceStore: pending.store,
      speechAdapter: new MockAzureSpeechAdapter({ defaultMode: 'valid' }),
      evaluatorAdapter: new MockGeminiEvaluatorAdapter({
        defaultStep: { mode: 'worked_example' },
      }),
      pollingIntervalSeconds: 0.5,
      onAssessmentProcessed: (sessionId) => processed.resolve(sessionId),
      onStatisticsRecomputed: (sessionId) => statsProcessed.resolve(sessionId),
    });
    await worker.start();
    try {
      const first = await reconcileConversationAssessments(dbClient.db, boss);
      expect(first.enqueuedPending).toBeGreaterThanOrEqual(1);
      expect(await processed.promise).toBe(pending.sessionId);
      expect(await statsProcessed.promise).toBe(pending.sessionId);
      const [row] = (await sql`
        SELECT status, final_score, assessed_at
          FROM app.assessment_results
         WHERE session_id = ${pending.sessionId}
      `) as Array<{
        status: string;
        final_score: string | null;
        assessed_at: Date | null;
      }>;
      expect(row.assessed_at).not.toBeNull();
      expect(row.status).toBe('completed');
      expect(row.final_score).toBe('60.833333333333');
      const [dimensions] = (await sql`
        SELECT count(*)::int AS count
          FROM app.assessment_dimension_results d
          JOIN app.assessment_results ar ON ar.id = d.result_id
         WHERE ar.session_id = ${pending.sessionId}
      `) as Array<{ count: number }>;
      expect(dimensions.count).toBe(6);
      expect(pending.store.hasSession(pending.sessionId)).toBe(false);
    } finally {
      await worker.stop();
      await boss.stop({ graceful: true, close: false }).catch(() => undefined);
    }
  }, 30_000);

  test('reclaims a stale processing claim, processes once, and ignores duplicate delivery', async () => {
    const stale = await createPendingAssessment({
      status: 'processing',
      processingRevision: 1,
      staleUpdatedAt: true,
    });
    const boss = createQueueBoss(sql);
    await boss.start();
    const processed = Promise.withResolvers<string>();
    const statsProcessed = Promise.withResolvers<string>();
    const worker = createConversationWorker({
      db: dbClient.db,
      boss,
      evidenceStore: stale.store,
      speechAdapter: new MockAzureSpeechAdapter({ defaultMode: 'valid' }),
      evaluatorAdapter: new MockGeminiEvaluatorAdapter({
        defaultStep: { mode: 'worked_example' },
      }),
      pollingIntervalSeconds: 0.5,
      assessmentStaleClaimMs: 60_000,
      onAssessmentProcessed: (sessionId) => processed.resolve(sessionId),
      onStatisticsRecomputed: (sessionId) => statsProcessed.resolve(sessionId),
    });
    await worker.start();
    try {
      const reconciled = await reconcileConversationAssessments(
        dbClient.db,
        boss,
        { staleClaimMs: 60_000 },
      );
      expect(reconciled.enqueuedStaleProcessing).toBeGreaterThanOrEqual(1);
      expect(await processed.promise).toBe(stale.sessionId);
      expect(await statsProcessed.promise).toBe(stale.sessionId);
      const [row] = (await sql`
        SELECT status, processing_revision, assessed_at
          FROM app.assessment_results
         WHERE session_id = ${stale.sessionId}
      `) as Array<{
        status: string;
        processing_revision: number | string;
        assessed_at: Date | null;
      }>;
      expect(row.assessed_at).not.toBeNull();
      expect(row.status).toBe('completed');
      expect(Number(row.processing_revision)).toBe(2);
      const duplicate = await processAssessConversationJob(
        {
          db: dbClient.db,
          evidenceStore: stale.store,
          speechAdapter: new MockAzureSpeechAdapter({ defaultMode: 'valid' }),
          evaluatorAdapter: new MockGeminiEvaluatorAdapter({
            defaultStep: { mode: 'worked_example' },
          }),
        },
        { sessionId: stale.sessionId },
      );
      expect(duplicate.outcome).toBe('already_terminal');
      const [dimensions] = (await sql`
        SELECT count(*)::int AS count
          FROM app.assessment_dimension_results d
          JOIN app.assessment_results ar ON ar.id = d.result_id
         WHERE ar.session_id = ${stale.sessionId}
      `) as Array<{ count: number }>;
      expect(dimensions.count).toBe(6);
    } finally {
      await worker.stop();
      await boss.stop({ graceful: true, close: false }).catch(() => undefined);
    }
  }, 30_000);

  test('does not reclaim or invalidate a fresh processing claim', async () => {
    const fresh = await createPendingAssessment({
      status: 'processing',
      processingRevision: 3,
    });
    const outcome = await processAssessConversationJob(
      {
        db: dbClient.db,
        evidenceStore: fresh.store,
        speechAdapter: new MockAzureSpeechAdapter({ defaultMode: 'valid' }),
        evaluatorAdapter: new MockGeminiEvaluatorAdapter({
          defaultStep: { mode: 'worked_example' },
        }),
        staleClaimMs: 60_000,
      },
      { sessionId: fresh.sessionId },
    );
    expect(outcome.outcome).toBe('not_ready');
    const [row] = (await sql`
      SELECT status, processing_revision, assessed_at
        FROM app.assessment_results
       WHERE session_id = ${fresh.sessionId}
    `) as Array<{
      status: string;
      processing_revision: number | string;
      assessed_at: Date | null;
    }>;
    expect(row.status).toBe('processing');
    expect(Number(row.processing_revision)).toBe(3);
    expect(row.assessed_at).toBeNull();
    expect(fresh.store.hasSession(fresh.sessionId)).toBe(true);
  }, 30_000);

  test('a stale worker failure does not purge evidence owned by a newer claim', async () => {
    const pending = await createPendingAssessment();
    const staleEvaluator = {
      async evaluate(input: { sessionId: string }): Promise<never> {
        await sql`
          UPDATE app.assessment_results
             SET processing_revision = processing_revision + 1
           WHERE session_id = ${input.sessionId}
        `;
        throw new Error('EVALUATOR_PROVIDER_ERROR');
      },
    };
    const outcome = await processAssessConversationJob(
      {
        db: dbClient.db,
        evidenceStore: pending.store,
        speechAdapter: new MockAzureSpeechAdapter({ defaultMode: 'valid' }),
        evaluatorAdapter: staleEvaluator,
        maxEvaluatorRetries: 0,
      },
      { sessionId: pending.sessionId },
    );
    expect(outcome.outcome).toBe('already_terminal');
    const [row] = (await sql`
      SELECT status, processing_revision, assessed_at, failure_code
        FROM app.assessment_results
       WHERE session_id = ${pending.sessionId}
    `) as Array<{
      status: string;
      processing_revision: number | string;
      assessed_at: Date | null;
      failure_code: string | null;
    }>;
    expect(row.status).toBe('processing');
    expect(Number(row.processing_revision)).toBe(2);
    expect(row.assessed_at).toBeNull();
    expect(row.failure_code).toBeNull();
    expect(pending.store.hasSession(pending.sessionId)).toBe(true);
  }, 30_000);

  test('reassesses a cached valid speech row that lacks pronunciation evidence', async () => {
    const pending = await createPendingAssessment();
    await sql`
      INSERT INTO app.speech_assessments
        (conversation_session_id, ai_configuration_version_id, segment_no,
         request_key, status, provider, actual_model, locale, assessment_mode,
         segment_start_ms, segment_end_ms)
      VALUES (
        ${pending.sessionId}, ${pending.fixture.aiConfigurationVersionId},
        1, ${`cached-${crypto.randomUUID()}`}, 'valid', 'azure',
        'cached-model', 'en-US', 'unscripted', 0, 100
      )
    `;
    const speech = new MockAzureSpeechAdapter({ defaultMode: 'valid' });
    const outcome = await processAssessConversationJob(
      {
        db: dbClient.db,
        evidenceStore: pending.store,
        speechAdapter: speech,
        evaluatorAdapter: new MockGeminiEvaluatorAdapter({
          defaultStep: { mode: 'worked_example' },
        }),
      },
      { sessionId: pending.sessionId },
    );
    expect(outcome.outcome).toBe('completed');
    expect(speech.recordedCalls).toHaveLength(1);
    const rows = (await sql`
      SELECT status, pronunciation_score
        FROM app.speech_assessments
       WHERE conversation_session_id = ${pending.sessionId}
       ORDER BY assessed_at ASC
    `) as Array<{
      status: string;
      pronunciation_score: string | null;
    }>;
    expect(
      rows.some(
        (row) => row.status === 'valid' && row.pronunciation_score !== null,
      ),
    ).toBe(true);
    expect(rows.some((row) => row.status === 'insufficient')).toBe(true);
    await recomputeStatisticsForSession(dbClient.db, pending.sessionId);
  }, 30_000);

  test('keeps a long-running claim fresh via heartbeat and blocks a competing worker', async () => {
    const pending = await createPendingAssessment();
    const entered = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    const baseEvaluator = new MockGeminiEvaluatorAdapter({
      defaultStep: { mode: 'worked_example' },
    });
    const slowEvaluator = {
      async evaluate(input: Parameters<typeof baseEvaluator.evaluate>[0]) {
        entered.resolve();
        await release.promise;
        return baseEvaluator.evaluate(input);
      },
    };
    const deps = {
      db: dbClient.db,
      evidenceStore: pending.store,
      speechAdapter: new MockAzureSpeechAdapter({ defaultMode: 'valid' }),
      evaluatorAdapter: slowEvaluator,
      staleClaimMs: 1_500,
    };
    const first = processAssessConversationJob(deps, {
      sessionId: pending.sessionId,
    });
    await entered.promise;
    await Bun.sleep(1_700);
    const competing = await processAssessConversationJob(deps, {
      sessionId: pending.sessionId,
    });
    expect(competing.outcome).toBe('not_ready');
    release.resolve();
    const outcome = await first;
    expect(outcome.outcome).toBe('completed');
    const [row] = (await sql`
      SELECT status, processing_revision, assessed_at
        FROM app.assessment_results
       WHERE session_id = ${pending.sessionId}
    `) as Array<{
      status: string;
      processing_revision: number | string;
      assessed_at: Date | null;
    }>;
    expect(row.status).toBe('completed');
    expect(Number(row.processing_revision)).toBe(1);
    expect(row.assessed_at).not.toBeNull();
  }, 30_000);

  test('releases a claim after an unexpected processing error so a retry can run immediately', async () => {
    const pending = await createPendingAssessment();
    let failOnce = true;
    const flakyStore = new Proxy(pending.store, {
      get(target, prop) {
        if (prop === 'loadSessionEvidence') {
          return (...args: Parameters<typeof target.loadSessionEvidence>) => {
            if (failOnce) {
              failOnce = false;
              throw new Error('EVIDENCE_STORE_UNAVAILABLE');
            }
            return target.loadSessionEvidence(...args);
          };
        }
        const value = Reflect.get(target, prop, target);
        return typeof value === 'function' ? value.bind(target) : value;
      },
    });
    await expect(
      processAssessConversationJob(
        {
          db: dbClient.db,
          evidenceStore: flakyStore,
          speechAdapter: new MockAzureSpeechAdapter({ defaultMode: 'valid' }),
          evaluatorAdapter: new MockGeminiEvaluatorAdapter({
            defaultStep: { mode: 'worked_example' },
          }),
        },
        { sessionId: pending.sessionId },
      ),
    ).rejects.toThrow('EVIDENCE_STORE_UNAVAILABLE');
    const [released] = (await sql`
      SELECT status, processing_revision, assessed_at
        FROM app.assessment_results
       WHERE session_id = ${pending.sessionId}
    `) as Array<{
      status: string;
      processing_revision: number | string;
      assessed_at: Date | null;
    }>;
    expect(released.status).toBe('pending');
    expect(Number(released.processing_revision)).toBe(1);
    expect(released.assessed_at).toBeNull();
    expect(pending.store.hasSession(pending.sessionId)).toBe(true);

    const retry = await processAssessConversationJob(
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
    expect(retry.outcome).toBe('completed');
    expect(pending.store.hasSession(pending.sessionId)).toBe(false);
  }, 30_000);

  test('propagates speech persistence failure and preserves evidence for retry', async () => {
    const pending = await createPendingAssessment();
    let failOnce = true;
    const flakyDb = new Proxy(dbClient.db, {
      get(target, prop) {
        if (prop === 'insert') {
          return (...args: unknown[]) => {
            const table = args[0];
            if (failOnce && table === speechAssessments) {
              failOnce = false;
              throw new Error('SPEECH_INSERT_FAILED');
            }
            return (target.insert as (...input: unknown[]) => unknown)(...args);
          };
        }
        const value = Reflect.get(target, prop, target);
        return typeof value === 'function' ? value.bind(target) : value;
      },
    });
    const deps = {
      db: flakyDb as typeof dbClient.db,
      evidenceStore: pending.store,
      speechAdapter: new MockAzureSpeechAdapter({ defaultMode: 'valid' }),
      evaluatorAdapter: new MockGeminiEvaluatorAdapter({
        defaultStep: { mode: 'worked_example' },
      }),
    };
    await expect(
      processAssessConversationJob(deps, { sessionId: pending.sessionId }),
    ).rejects.toThrow('SPEECH_INSERT_FAILED');
    expect(pending.store.hasSession(pending.sessionId)).toBe(true);
    const [row] = (await sql`
      SELECT status, assessed_at
        FROM app.assessment_results
       WHERE session_id = ${pending.sessionId}
    `) as Array<{ status: string; assessed_at: Date | null }>;
    expect(row.status).toBe('pending');
    expect(row.assessed_at).toBeNull();

    const retry = await processAssessConversationJob(
      { ...deps, db: dbClient.db },
      { sessionId: pending.sessionId },
    );
    expect(retry.outcome).toBe('completed');
    const [dimensions] = (await sql`
      SELECT count(*)::int AS count
        FROM app.assessment_dimension_results d
        JOIN app.assessment_results ar ON ar.id = d.result_id
       WHERE ar.session_id = ${pending.sessionId}
    `) as Array<{ count: number }>;
    expect(dimensions.count).toBe(6);
    expect(pending.store.hasSession(pending.sessionId)).toBe(false);
  }, 30_000);

  test('a reclaimed claim prevents stale worker success from overwriting the newer result', async () => {
    const pending = await createPendingAssessment();
    const entered = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    const baseEvaluator = new MockGeminiEvaluatorAdapter({
      defaultStep: { mode: 'worked_example' },
    });
    const slowEvaluator = {
      async evaluate(input: Parameters<typeof baseEvaluator.evaluate>[0]) {
        entered.resolve();
        await release.promise;
        return baseEvaluator.evaluate(input);
      },
    };
    const deps = {
      db: dbClient.db,
      evidenceStore: pending.store,
      speechAdapter: new MockAzureSpeechAdapter({ defaultMode: 'valid' }),
      evaluatorAdapter: slowEvaluator,
      staleClaimMs: 300,
    };
    const stale = processAssessConversationJob(deps, {
      sessionId: pending.sessionId,
    });
    await entered.promise;
    await Bun.sleep(400);
    const fresh = await processAssessConversationJob(
      { ...deps, evaluatorAdapter: baseEvaluator },
      { sessionId: pending.sessionId },
    );
    expect(fresh.outcome).toBe('completed');
    release.resolve();
    const staleOutcome = await stale;
    expect(staleOutcome.outcome).toBe('already_terminal');

    const [result] = (await sql`
      SELECT status, processing_revision
        FROM app.assessment_results
       WHERE session_id = ${pending.sessionId}
    `) as Array<{
      status: string;
      processing_revision: number | string;
    }>;
    expect(result.status).toBe('completed');
    expect(Number(result.processing_revision)).toBe(2);
    const [dimensions] = (await sql`
      SELECT count(*)::int AS count
        FROM app.assessment_dimension_results d
        JOIN app.assessment_results ar ON ar.id = d.result_id
       WHERE ar.session_id = ${pending.sessionId}
    `) as Array<{ count: number }>;
    expect(dimensions.count).toBe(6);
  }, 30_000);

  test('records failed terminal assessments in statistics and reconciliation recovers them', async () => {
    const pending = await createPendingAssessment();
    const failingEvaluator = {
      async evaluate(): Promise<never> {
        throw new Error('EVALUATOR_PROVIDER_ERROR');
      },
    };
    const outcome = await processAssessConversationJob(
      {
        db: dbClient.db,
        evidenceStore: pending.store,
        speechAdapter: new MockAzureSpeechAdapter({ defaultMode: 'valid' }),
        evaluatorAdapter: failingEvaluator,
        maxEvaluatorRetries: 0,
      },
      { sessionId: pending.sessionId },
    );
    expect(outcome.outcome).toBe('failed');
    const [assessment] = (await sql`
      SELECT status, assessed_at, failure_code
        FROM app.assessment_results
       WHERE session_id = ${pending.sessionId}
    `) as Array<{
      status: string;
      assessed_at: Date | null;
      failure_code: string | null;
    }>;
    expect(assessment.status).toBe('failed');
    expect(assessment.assessed_at).not.toBeNull();
    expect(assessment.failure_code).not.toBeNull();

    const boss = createQueueBoss(sql);
    await boss.start();
    const statsDone = Promise.withResolvers<string>();
    const worker = createConversationWorker({
      db: dbClient.db,
      boss,
      evidenceStore: pending.store,
      speechAdapter: new MockAzureSpeechAdapter({ defaultMode: 'valid' }),
      evaluatorAdapter: new MockGeminiEvaluatorAdapter({
        defaultStep: { mode: 'worked_example' },
      }),
      pollingIntervalSeconds: 0.5,
      onStatisticsRecomputed: (sessionId) => {
        if (sessionId === pending.sessionId) statsDone.resolve(sessionId);
      },
    });
    await worker.start();
    try {
      const reconciled = await reconcileConversationAssessments(
        dbClient.db,
        boss,
      );
      expect(reconciled.enqueuedStatistics).toBeGreaterThanOrEqual(1);
      expect(await statsDone.promise).toBe(pending.sessionId);
      const [stat] = (await sql`
        SELECT status_counts
          FROM app.student_statistics
         WHERE student_id = ${pending.studentProfileId}
      `) as Array<{ status_counts: { assessment?: Record<string, string> } }>;
      expect(stat?.status_counts.assessment?.failed).toBe('1');
      const after = await reconcileConversationAssessments(dbClient.db, boss);
      expect(after.enqueuedStatistics).toBe(0);
    } finally {
      await worker.stop();
      await boss.stop({ graceful: true, close: false }).catch(() => undefined);
    }
  }, 30_000);

  test('marks an invalid rubric scoring failure terminal and purges evidence', async () => {
    const pending = await createPendingAssessment();
    const [emptyRubric] = (await sql`
      INSERT INTO app.rubric_versions
        (activity_type, rubric_key, version_no, label, source_reference,
         score_min, score_max, formula_key, sealed_at)
      VALUES (
        'conversation', ${`empty-rubric-${crypto.randomUUID()}`}, 1,
        '[SYNTHETIC] Empty Rubric', 'synthetic-empty-rubric',
        '0', '100', 'cefr-weighted-v1', now()
      )
      RETURNING id
    `) as Array<{ id: string }>;
    await sql`
      UPDATE app.assessment_results
         SET rubric_version_id = ${emptyRubric!.id}
       WHERE session_id = ${pending.sessionId}
    `;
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
    expect(outcome.outcome).toBe('failed');
    if (outcome.outcome !== 'failed') return;
    expect(outcome.failureCode).toBe('ASSESSMENT_SCORING_FAILED');
    const [row] = (await sql`
      SELECT status, assessed_at, failure_code
        FROM app.assessment_results
       WHERE session_id = ${pending.sessionId}
    `) as Array<{
      status: string;
      assessed_at: Date | null;
      failure_code: string | null;
    }>;
    expect(row.status).toBe('failed');
    expect(row.assessed_at).not.toBeNull();
    expect(row.failure_code).toBe('ASSESSMENT_SCORING_FAILED');
    expect(pending.store.hasSession(pending.sessionId)).toBe(false);
  }, 30_000);

  test('activity and vocab fresh processing claims are not duplicated', async () => {
    const activity = await createPendingActivityAssessment({
      status: 'processing',
      processingRevision: 3,
    });
    const activityOutcome = await processAssessActivityJob(
      {
        db: dbClient.db,
        evidenceStore: new MemoryEvidenceStore(),
        speechAdapter: new MockAzureSpeechAdapter({ defaultMode: 'valid' }),
        evaluatorAdapter: new MockGeminiEvaluatorAdapter({
          defaultStep: { mode: 'worked_example' },
        }),
        staleClaimMs: 60_000,
      },
      { sessionId: activity.sessionId },
    );
    expect(activityOutcome.outcome).toBe('not_ready');

    const vocab = await createPendingVocabAssessment({
      status: 'processing',
      processingRevision: 2,
    });
    const vocabOutcome = await processAssessVocabJob(
      { db: dbClient.db, staleClaimMs: 60_000 },
      { sessionId: vocab.sessionId },
    );
    expect(vocabOutcome.outcome).toBe('not_ready');

    for (const [sessionId, revision] of [
      [activity.sessionId, 3],
      [vocab.sessionId, 2],
    ] as const) {
      const [row] = (await sql`
        SELECT status, processing_revision, assessed_at
          FROM app.assessment_results
         WHERE session_id = ${sessionId}
      `) as Array<{
        status: string;
        processing_revision: number | string;
        assessed_at: Date | null;
      }>;
      expect(row?.status).toBe('processing');
      expect(Number(row?.processing_revision)).toBe(revision);
      expect(row?.assessed_at).toBeNull();
    }
  }, 30_000);

  test('activity and vocab stale processing claims are reclaimed', async () => {
    const activity = await createPendingActivityAssessment({
      status: 'processing',
      processingRevision: 1,
      staleUpdatedAt: true,
    });
    const activityOutcome = await processAssessActivityJob(
      {
        db: dbClient.db,
        evidenceStore: new MemoryEvidenceStore(),
        speechAdapter: new MockAzureSpeechAdapter({ defaultMode: 'valid' }),
        evaluatorAdapter: new MockGeminiEvaluatorAdapter({
          defaultStep: { mode: 'worked_example' },
        }),
        staleClaimMs: 60_000,
      },
      { sessionId: activity.sessionId },
    );
    expect(activityOutcome.outcome).toBe('failed');

    const vocab = await createPendingVocabAssessment({
      status: 'processing',
      processingRevision: 1,
      staleUpdatedAt: true,
    });
    const vocabOutcome = await processAssessVocabJob(
      { db: dbClient.db, staleClaimMs: 60_000 },
      { sessionId: vocab.sessionId },
    );
    expect(vocabOutcome.outcome).toBe('withheld');

    for (const [sessionId, expectedStatus] of [
      [activity.sessionId, 'failed'],
      [vocab.sessionId, 'withheld'],
    ] as const) {
      const [row] = (await sql`
        SELECT status, processing_revision, assessed_at
          FROM app.assessment_results
         WHERE session_id = ${sessionId}
      `) as Array<{
        status: string;
        processing_revision: number | string;
        assessed_at: Date | null;
      }>;
      expect(row?.status).toBe(expectedStatus);
      expect(Number(row?.processing_revision)).toBe(2);
      expect(row?.assessed_at).not.toBeNull();
    }
    await recomputeStatisticsForSession(dbClient.db, activity.sessionId);
    await recomputeStatisticsForSession(dbClient.db, vocab.sessionId);
  }, 30_000);

  test('reconciliation enqueues activity and vocab pending and stale claims to their own queues', async () => {
    const activityPending = await createPendingActivityAssessment();
    const activityStale = await createPendingActivityAssessment({
      status: 'processing',
      processingRevision: 1,
      staleUpdatedAt: true,
    });
    const activityFresh = await createPendingActivityAssessment({
      status: 'processing',
      processingRevision: 1,
    });
    const vocabPending = await createPendingVocabAssessment();
    const vocabStale = await createPendingVocabAssessment({
      status: 'processing',
      processingRevision: 1,
      staleUpdatedAt: true,
    });
    const vocabFresh = await createPendingVocabAssessment({
      status: 'processing',
      processingRevision: 1,
    });
    const sent: Array<{
      queue: string;
      sessionId: string;
      options: unknown;
    }> = [];
    const boss = {
      async send(
        queue: string,
        data: { sessionId: string },
        options?: unknown,
      ): Promise<string> {
        sent.push({ queue, sessionId: data.sessionId, options });
        return `job-${sent.length}`;
      },
    } as unknown as PgBoss;
    const reconciled = await reconcileConversationAssessments(
      dbClient.db,
      boss,
      { staleClaimMs: 60_000, batchLimit: 1000 },
    );
    expect(reconciled.enqueuedPending).toBeGreaterThanOrEqual(2);
    expect(reconciled.enqueuedStaleProcessing).toBeGreaterThanOrEqual(2);

    for (const [sessionId, queue] of [
      [activityPending.sessionId, ASSESS_ACTIVITY_QUEUE],
      [activityStale.sessionId, ASSESS_ACTIVITY_QUEUE],
      [vocabPending.sessionId, ASSESS_VOCAB_QUEUE],
      [vocabStale.sessionId, ASSESS_VOCAB_QUEUE],
    ] as const) {
      expect(sent).toContainEqual({
        queue,
        sessionId,
        options: { singletonKey: sessionId },
      });
    }
    expect(
      sent.some(
        (entry) =>
          entry.sessionId === activityFresh.sessionId ||
          entry.sessionId === vocabFresh.sessionId,
      ),
    ).toBe(false);
    await sql`
      DELETE FROM app.practice_sessions
       WHERE id IN (
         ${activityPending.sessionId}, ${activityStale.sessionId},
         ${activityFresh.sessionId}, ${vocabPending.sessionId},
         ${vocabStale.sessionId}, ${vocabFresh.sessionId}
       )
    `;
  }, 30_000);

  test('aborted job signal suppresses late speech, usage and terminal assessment writes', async () => {
    const pending = await createPendingAssessment();
    const entered = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    const baseSpeech = new MockAzureSpeechAdapter({ defaultMode: 'valid' });
    const slowSpeech = {
      async assessSegment(input: SpeechSegmentInput) {
        entered.resolve();
        await release.promise;
        // Simulate a provider that ignores cancellation and returns late.
        return baseSpeech.assessSegment({ ...input, signal: undefined });
      },
    };
    const controller = new AbortController();
    const pendingJob = processAssessConversationJob(
      {
        db: dbClient.db,
        evidenceStore: pending.store,
        speechAdapter: slowSpeech,
        evaluatorAdapter: new MockGeminiEvaluatorAdapter({
          defaultStep: { mode: 'worked_example' },
        }),
        signal: controller.signal,
      },
      { sessionId: pending.sessionId },
    );
    await entered.promise;
    controller.abort();
    release.resolve();
    await expect(pendingJob).rejects.toMatchObject({ name: 'AbortError' });

    const [assessment] = (await sql`
      SELECT status, assessed_at, failure_code
        FROM app.assessment_results
       WHERE session_id = ${pending.sessionId}
    `) as Array<{
      status: string;
      assessed_at: Date | null;
      failure_code: string | null;
    }>;
    expect(assessment.status).toBe('pending');
    expect(assessment.assessed_at).toBeNull();
    expect(assessment.failure_code).toBeNull();
    const [speechCount] = (await sql`
      SELECT count(*)::int AS count
        FROM app.speech_assessments
       WHERE conversation_session_id = ${pending.sessionId}
    `) as Array<{ count: number }>;
    expect(speechCount.count).toBe(0);
    const [usageCount] = (await sql`
      SELECT count(*)::int AS count
        FROM app.ai_usage_records
       WHERE session_id = ${pending.sessionId}
    `) as Array<{ count: number }>;
    expect(usageCount.count).toBe(0);
    expect(pending.store.hasSession(pending.sessionId)).toBe(true);
  }, 30_000);
  test('aborted vocab job releases claim without late feedback or usage write', async () => {
    const pending = await createPendingVocabAssessment({ synthetic: true });
    const entered = Promise.withResolvers<void>();
    const release = Promise.withResolvers<{
      feedback: string;
      actualModel: string | null;
      providerRequestId: string | null;
      usageMetrics: Record<string, unknown>;
    }>();
    const controller = new AbortController();
    const job = processAssessVocabJob(
      {
        db: dbClient.db,
        feedbackGenerator: async () => {
          entered.resolve();
          return await release.promise;
        },
        signal: controller.signal,
      },
      { sessionId: pending.sessionId },
    );
    await entered.promise;
    controller.abort();
    release.resolve({
      feedback: 'late feedback must not persist',
      actualModel: 'mock',
      providerRequestId: 'mock-late',
      usageMetrics: { mock: true },
    });
    await expect(job).rejects.toMatchObject({ name: 'AbortError' });
    const [assessment] = (await sql`
      SELECT status, assessed_at
        FROM app.assessment_results
       WHERE session_id = ${pending.sessionId}
    `) as Array<{ status: string; assessed_at: Date | null }>;
    expect(assessment?.status).toBe('pending');
    expect(assessment?.assessed_at).toBeNull();
    const [usageCount] = (await sql`
      SELECT count(*)::int AS count
        FROM app.ai_usage_records
       WHERE session_id = ${pending.sessionId}
    `) as Array<{ count: number }>;
    expect(usageCount?.count).toBe(0);
    await sql`DELETE FROM app.practice_sessions WHERE id = ${pending.sessionId}`;
  }, 30_000);
  test('a statistics enqueue failure after commit keeps the result and reconciliation recovers statistics', async () => {
    const pending = await createPendingAssessment();
    const failingBoss = {
      async send(): Promise<string> {
        throw new Error('queue unavailable');
      },
    } as unknown as PgBoss;
    const outcome = await processAssessConversationJob(
      {
        db: dbClient.db,
        boss: failingBoss,
        evidenceStore: pending.store,
        speechAdapter: new MockAzureSpeechAdapter({ defaultMode: 'valid' }),
        evaluatorAdapter: new MockGeminiEvaluatorAdapter({
          defaultStep: { mode: 'worked_example' },
        }),
      },
      { sessionId: pending.sessionId },
    );
    expect(outcome.outcome).toBe('completed');
    const [assessment] = (await sql`
      SELECT status, final_score, feedback_status
        FROM app.assessment_results
       WHERE session_id = ${pending.sessionId}
    `) as Array<{
      status: string;
      final_score: string | null;
      feedback_status: string;
    }>;
    expect(assessment.status).toBe('completed');
    expect(assessment.final_score).toBe('60.833333333333');
    expect(assessment.feedback_status).toBe('completed');
    expect(pending.store.hasSession(pending.sessionId)).toBe(false);

    const boss = createQueueBoss(sql);
    await boss.start();
    const statsDone = Promise.withResolvers<string>();
    const worker = createConversationWorker({
      db: dbClient.db,
      boss,
      evidenceStore: pending.store,
      speechAdapter: new MockAzureSpeechAdapter({ defaultMode: 'valid' }),
      evaluatorAdapter: new MockGeminiEvaluatorAdapter({
        defaultStep: { mode: 'worked_example' },
      }),
      pollingIntervalSeconds: 0.5,
      onStatisticsRecomputed: (sessionId) => {
        if (sessionId === pending.sessionId) statsDone.resolve(sessionId);
      },
    });
    await worker.start();
    try {
      const reconciled = await reconcileConversationAssessments(
        dbClient.db,
        boss,
      );
      expect(reconciled.enqueuedStatistics).toBeGreaterThanOrEqual(1);
      expect(await statsDone.promise).toBe(pending.sessionId);
      const [stat] = (await sql`
        SELECT calculated_at
          FROM app.student_statistics
         WHERE student_id = ${pending.studentProfileId}
      `) as Array<{ calculated_at: Date | null }>;
      expect(stat?.calculated_at).not.toBeNull();
      const after = await reconcileConversationAssessments(dbClient.db, boss);
      expect(after.enqueuedStatistics).toBe(0);
    } finally {
      await worker.stop();
      await boss.stop({ graceful: true, close: false }).catch(() => undefined);
    }
  }, 30_000);
});
