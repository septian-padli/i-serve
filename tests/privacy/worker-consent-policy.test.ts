import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { SQL } from 'bun';
import type { PgBoss } from 'pg-boss';
import { assertIsolatedTestDatabase } from '../../scripts/database/guard';
import { runMigrations } from '../../scripts/database/migrate';
import {
  createDatabaseClient,
  type DatabaseClient,
} from '../../src/infrastructure/database/client';
import { MemoryEvidenceStore } from '../../src/infrastructure/evidence/memory-evidence-store';
import { MockAzureSpeechAdapter } from '../../src/infrastructure/ai/speech/mock-azure-speech-adapter';
import { MockGeminiEvaluatorAdapter } from '../../src/infrastructure/ai/evaluator/mock-gemini-evaluator-adapter';
import { RECOMPUTE_STATISTICS_QUEUE } from '../../src/infrastructure/queue/boss';
import { processAssessConversationJob } from '../../src/worker/handlers/assess-conversation';
import { processAssessActivityJob } from '../../src/worker/handlers/assess-activity';
import { processAssessVocabJob } from '../../src/worker/handlers/assess-vocab';
import { markAssessmentWithheldByPolicy } from '../../src/worker/handlers/assessment-policy';
import { resolveSessionEvidencePolicy } from '../../src/features/policy/evidence-policy';
import {
  PROTECTED_PROCESSING_CONSENT_SCOPE,
  RESEARCH_CONSENT_POLICY_TEXT_EN_ENV,
  RESEARCH_CONSENT_POLICY_TEXT_ID_ENV,
  RESEARCH_CONSENT_POLICY_VERSION_ENV,
  readResearchConsentRecords,
  recordResearchConsent,
} from '../../src/features/privacy/research-consent';
import {
  createPublishedConversationFixture,
  type SealedConversationFixture,
} from '../conversation/helpers/sealed-fixture';
import {
  createPublishedActivityFixture,
  type SealedActivityFixture,
} from '../activity/helpers/sealed-activity-fixture';
import {
  createPublishedVocabFixture,
  type SealedVocabFixture,
} from '../vocab-focus/helpers/sealed-vocab-fixture';
import { createProfile } from '../database/helpers';

const originalDevUrl = process.env.DATABASE_URL;
const originalPrivacyFlag = process.env.ISERVE_PRIVACY_APPROVED;
const originalPolicyVersion = process.env[RESEARCH_CONSENT_POLICY_VERSION_ENV];
const originalPolicyTextEn = process.env[RESEARCH_CONSENT_POLICY_TEXT_EN_ENV];
const originalPolicyTextId = process.env[RESEARCH_CONSENT_POLICY_TEXT_ID_ENV];
const testUrl = process.env.TEST_DATABASE_URL;
if (!testUrl) throw new Error('TEST_DATABASE_URL is required');
if (!originalDevUrl) throw new Error('DATABASE_URL is required');
assertIsolatedTestDatabase(testUrl, originalDevUrl);

const POLICY_VERSION = 'ua-worker-consent-v1';

let sql: SQL;
let dbClient: DatabaseClient;
let lecturerProfileId: string;
let nonSyntheticConversationFixture: SealedConversationFixture;
let syntheticConversationFixture: SealedConversationFixture;
let nonSyntheticActivityFixture: SealedActivityFixture;
let syntheticActivityFixture: SealedActivityFixture;
let nonSyntheticVocabFixture: SealedVocabFixture;

beforeAll(async () => {
  process.env.DATABASE_URL = testUrl;
  sql = new SQL(testUrl, { max: 2 });
  await sql`DROP SCHEMA IF EXISTS app CASCADE`;
  await sql`DROP SCHEMA IF EXISTS drizzle CASCADE`;
  await sql`DROP SCHEMA IF EXISTS pgboss CASCADE`;
  await runMigrations(testUrl);
  dbClient = createDatabaseClient(testUrl, { max: 2 });

  process.env.ISERVE_PRIVACY_APPROVED = 'true';
  process.env[RESEARCH_CONSENT_POLICY_VERSION_ENV] = POLICY_VERSION;
  process.env[RESEARCH_CONSENT_POLICY_TEXT_EN_ENV] =
    'Approved EN worker consent policy';
  process.env[RESEARCH_CONSENT_POLICY_TEXT_ID_ENV] =
    'Kebijakan persetujuan uji pekerja';

  const lecturer = await createProfile(sql, 'lecturer');
  lecturerProfileId = lecturer.profileId;

  nonSyntheticConversationFixture = await createPublishedConversationFixture(
    sql,
    {
      synthetic: false,
      approvedAt: '2026-01-01T00:00:00.000Z',
      approvalReference: 'ua-worker-test-approval',
    },
  );
  syntheticConversationFixture = await createPublishedConversationFixture(sql, {
    synthetic: true,
    initiator: 'student',
  });
  nonSyntheticActivityFixture = await createPublishedActivityFixture(sql, {
    synthetic: false,
    questionCount: 5,
    showQuestionText: true,
    approvedAt: '2026-01-01T00:00:00.000Z',
    approvalReference: 'ua-worker-test-approval',
    lecturerProfileId,
  });
  syntheticActivityFixture = await createPublishedActivityFixture(sql, {
    synthetic: true,
    questionCount: 5,
    showQuestionText: true,
    lecturerProfileId,
  });
  nonSyntheticVocabFixture = await createPublishedVocabFixture(sql, {
    synthetic: false,
    rubricApproved: true,
    withAudioAssets: false,
    referenceCount: 2,
    itemCount: 2,
    minimumScore: '80',
    maxAcademicAttempts: 2,
    lecturerProfileId,
  });
}, 60_000);

afterAll(async () => {
  if (originalPrivacyFlag === undefined) {
    delete process.env.ISERVE_PRIVACY_APPROVED;
  } else {
    process.env.ISERVE_PRIVACY_APPROVED = originalPrivacyFlag;
  }
  if (originalPolicyVersion === undefined) {
    delete process.env[RESEARCH_CONSENT_POLICY_VERSION_ENV];
  } else {
    process.env[RESEARCH_CONSENT_POLICY_VERSION_ENV] = originalPolicyVersion;
  }
  if (originalPolicyTextEn === undefined) {
    delete process.env[RESEARCH_CONSENT_POLICY_TEXT_EN_ENV];
  } else {
    process.env[RESEARCH_CONSENT_POLICY_TEXT_EN_ENV] = originalPolicyTextEn;
  }
  if (originalPolicyTextId === undefined) {
    delete process.env[RESEARCH_CONSENT_POLICY_TEXT_ID_ENV];
  } else {
    process.env[RESEARCH_CONSENT_POLICY_TEXT_ID_ENV] = originalPolicyTextId;
  }
  if (originalDevUrl) process.env.DATABASE_URL = originalDevUrl;
  await dbClient.close();
  await sql.close();
}, 30_000);

function sessionSlug(): string {
  return `ses-${crypto.randomUUID().replaceAll('-', '')}`;
}

function createBossSpy(): {
  boss: PgBoss;
  sent: Array<{ queue: string; data: unknown }>;
} {
  const sent: Array<{ queue: string; data: unknown }> = [];
  const boss = {
    async send(queue: string, data: unknown): Promise<string> {
      sent.push({ queue, data });
      return `job-${sent.length}`;
    },
  } as unknown as PgBoss;
  return { boss, sent };
}

async function createConversationSession(params: {
  fixture: SealedConversationFixture;
  studentId: string;
  synthetic: boolean;
}): Promise<string> {
  return sql.begin(async (tx) => {
    const [created] = (await tx`
      INSERT INTO app.practice_sessions (
        student_id, slug, unit_version_id, scenario_version_id,
        activity_configuration_version_id, activity_type,
        ai_configuration_version_id, creation_key, interaction_status,
        end_reason, started_at, ended_at, last_activity_at, created_at, updated_at,
        synthetic
      )
      VALUES (
        ${params.studentId}, ${sessionSlug()}, ${params.fixture.unitVersionId},
        ${params.fixture.scenarioVersionId}, ${params.fixture.configurationVersionId},
        'conversation', ${params.fixture.aiConfigurationVersionId},
        ${`worker-policy-${crypto.randomUUID()}`}, 'finished', 'manual_finish',
        now() - interval '60 seconds', now(), now(), now() - interval '60 seconds',
        now(), ${params.synthetic}
      )
      RETURNING id
    `) as Array<{ id: string }>;
    const sessionId = created!.id;
    await tx`
      INSERT INTO app.conversation_sessions (session_id)
      VALUES (${sessionId})
    `;
    await tx`
      INSERT INTO app.assessment_results
        (session_id, rubric_version_id, ai_configuration_version_id, status,
         feedback_status, processing_revision)
      VALUES (
        ${sessionId}, ${params.fixture.rubricVersionId},
        ${params.fixture.aiConfigurationVersionId}, 'pending', 'pending', 0
      )
    `;
    return sessionId;
  });
}
async function createActivitySession(params: {
  fixture: SealedActivityFixture;
  studentId: string;
  synthetic: boolean;
  mixed?: boolean;
}): Promise<string> {
  return sql.begin(async (tx) => {
    const [created] = (await tx`
      INSERT INTO app.practice_sessions (
        student_id, slug, unit_version_id, scenario_version_id,
        activity_configuration_version_id, activity_type,
        ai_configuration_version_id, creation_key, interaction_status,
        end_reason, started_at, ended_at, last_activity_at, created_at, updated_at,
        synthetic
      )
      VALUES (
        ${params.studentId}, ${sessionSlug()}, ${params.fixture.unitVersionId},
        ${params.fixture.scenarioVersionId}, ${params.fixture.configurationVersionId},
        'activity', ${params.fixture.aiConfigurationVersionId},
        ${`worker-policy-${crypto.randomUUID()}`}, 'created', null,
        null, null, now() - interval '60 seconds', now() - interval '60 seconds',
        now(), ${params.synthetic}
      )
      RETURNING id
    `) as Array<{ id: string }>;
    const sessionId = created!.id;
    await tx`
      INSERT INTO app.activity_sessions
        (session_id, configuration_version_id, selection_completed_at)
      VALUES (${sessionId}, ${params.fixture.configurationVersionId}, now())
    `;
    const questions = (await tx`
      SELECT id
        FROM app.activity_questions
       WHERE configuration_version_id = ${params.fixture.configurationVersionId}
       ORDER BY position ASC
       LIMIT 5
    `) as Array<{ id: string }>;
    if (questions.length !== 5) {
      throw new Error('Expected five activity questions');
    }
    for (let index = 0; index < questions.length; index += 1) {
      const [slot] = (await tx`
        INSERT INTO app.activity_session_questions
          (session_id, configuration_version_id, question_id, position)
        VALUES (
          ${sessionId}, ${params.fixture.configurationVersionId},
          ${questions[index]!.id}, ${index + 1}
        )
        RETURNING id
      `) as Array<{ id: string }>;
      if (params.mixed === true && index === 0) {
        await tx`
          INSERT INTO app.activity_answers
            (session_question_id, submission_key, submission_no, status,
             answer_type, boolean_value, accepted_at)
          VALUES (
            ${slot!.id}, ${`answer-${crypto.randomUUID()}`}, 1, 'accepted',
            'boolean', true, now()
          )
        `;
      } else {
        await tx`
          INSERT INTO app.activity_answers
            (session_question_id, submission_key, submission_no, status,
             answer_type, accepted_at)
          VALUES (
            ${slot!.id}, ${`answer-${crypto.randomUUID()}`}, 1, 'accepted',
            'audio', now()
          )
        `;
      }
    }
    await tx`
      UPDATE app.practice_sessions
         SET interaction_status = 'finished',
             end_reason = 'manual_finish',
             started_at = now() - interval '60 seconds',
             ended_at = now(),
             last_activity_at = now()
       WHERE id = ${sessionId}
    `;
    await tx`
      INSERT INTO app.assessment_results
        (session_id, rubric_version_id, ai_configuration_version_id, status,
         feedback_status, processing_revision)
      VALUES (
        ${sessionId}, ${params.fixture.rubricVersionId},
        ${params.fixture.aiConfigurationVersionId}, 'pending', 'pending', 0
      )
    `;
    return sessionId;
  });
}
async function createVocabSession(params: {
  fixture: SealedVocabFixture;
  studentId: string;
  synthetic: boolean;
}): Promise<string> {
  return sql.begin(async (tx) => {
    const [created] = (await tx`
      INSERT INTO app.practice_sessions (
        student_id, slug, unit_version_id, scenario_version_id,
        activity_configuration_version_id, activity_type,
        ai_configuration_version_id, creation_key, interaction_status,
        end_reason, started_at, ended_at, last_activity_at, created_at, updated_at,
        synthetic
      )
      VALUES (
        ${params.studentId}, ${sessionSlug()}, ${params.fixture.unitVersionId},
        ${params.fixture.scenarioVersionId}, ${params.fixture.configurationVersionId},
        'vocab_focus', ${params.fixture.aiConfigurationVersionId},
        ${`worker-policy-${crypto.randomUUID()}`}, 'finished', 'manual_finish',
        now() - interval '60 seconds', now(), now(), now() - interval '60 seconds',
        now(), ${params.synthetic}
      )
      RETURNING id
    `) as Array<{ id: string }>;
    const sessionId = created!.id;
    await tx`
      INSERT INTO app.vocab_sessions
        (session_id, configuration_version_id, target_item_count)
      VALUES (${sessionId}, ${params.fixture.configurationVersionId}, 1)
    `;
    await tx`
      INSERT INTO app.assessment_results
        (session_id, rubric_version_id, ai_configuration_version_id, status,
         feedback_status, processing_revision)
      VALUES (
        ${sessionId}, ${params.fixture.rubricVersionId},
        ${params.fixture.aiConfigurationVersionId}, 'pending', 'pending', 0
      )
    `;
    return sessionId;
  });
}
async function seedConversationEvidence(
  store: MemoryEvidenceStore,
  sessionId: string,
): Promise<void> {
  const pcm = new Uint8Array(3200);
  for (let index = 0; index < pcm.length; index += 1) {
    pcm[index] = index % 2 === 0 ? 0x10 : 0x20;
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

async function seedActivityEvidence(
  store: MemoryEvidenceStore,
  sessionId: string,
  segmentNos: number[],
): Promise<void> {
  const pcm = new Uint8Array(3200);
  for (let index = 0; index < pcm.length; index += 1) {
    pcm[index] = index % 2 === 0 ? 0x11 : 0x22;
  }
  for (const segmentNo of segmentNos) {
    await store.appendStudentAudio(sessionId, segmentNo, pcm, {
      startMs: (segmentNo - 1) * 100,
      endMs: segmentNo * 100,
      sampleRateHz: 16_000,
      channels: 1,
      ttlMs: 60_000,
    });
  }
}

async function recordConsent(params: {
  subjectProfileId: string;
  decision: 'granted' | 'withdrawn';
  recordedAt: Date;
}): Promise<void> {
  const outcome = await recordResearchConsent(dbClient.db, {
    subjectProfileId: params.subjectProfileId,
    policyVersion: POLICY_VERSION,
    scope: PROTECTED_PROCESSING_CONSENT_SCOPE,
    decision: params.decision,
    recordedBy: 'test:worker-consent-policy',
    recordedAt: params.recordedAt,
  });
  expect(outcome.ok, JSON.stringify(outcome)).toBe(true);
}

async function assertWithheldByPolicy(
  sessionId: string,
  reason: string,
): Promise<void> {
  const [row] = (await sql`
    SELECT status, final_score, weighted_mean, cefr_level, feedback_status,
           feedback, score_details
      FROM app.assessment_results
     WHERE session_id = ${sessionId}
  `) as Array<{
    status: string;
    final_score: string | null;
    weighted_mean: string | null;
    cefr_level: string | null;
    feedback_status: string;
    feedback: string | null;
    score_details: Record<string, unknown>;
  }>;
  expect(row?.status).toBe('withheld');
  expect(row?.final_score).toBeNull();
  expect(row?.weighted_mean).toBeNull();
  expect(row?.cefr_level).toBeNull();
  expect(row?.feedback_status).toBe('not_applicable');
  expect(row?.feedback).toBeNull();
  expect(row?.score_details).toEqual({
    withheldReason: reason,
    withheldPolicy: 'evidence-policy-v1',
  });
  const [dimensions] = (await sql`
    SELECT count(*)::int AS count
      FROM app.assessment_dimension_results adr
      JOIN app.assessment_results ar ON ar.id = adr.result_id
     WHERE ar.session_id = ${sessionId}
  `) as Array<{ count: number }>;
  expect(dimensions?.count).toBe(0);
  const [usage] = (await sql`
    SELECT count(*)::int AS count
      FROM app.ai_usage_records
     WHERE session_id = ${sessionId}
  `) as Array<{ count: number }>;
  expect(usage?.count).toBe(0);
}

function expectStatisticsEnqueued(
  sent: Array<{ queue: string; data: unknown }>,
  sessionId: string,
): void {
  expect(sent).toContainEqual({
    queue: RECOMPUTE_STATISTICS_QUEUE,
    data: { sessionId },
  });
}

describe('trusted worker policy rechecks', () => {
  test('V08 conversation: participant without active consent is withheld before any provider call', async () => {
    const student = await createProfile(sql, 'student');
    const sessionId = await createConversationSession({
      fixture: nonSyntheticConversationFixture,
      studentId: student.profileId,
      synthetic: false,
    });
    const evidenceStore = new MemoryEvidenceStore();
    await seedConversationEvidence(evidenceStore, sessionId);
    const speechAdapter = new MockAzureSpeechAdapter();
    const evaluatorAdapter = new MockGeminiEvaluatorAdapter();
    const { boss, sent } = createBossSpy();

    const outcome = await processAssessConversationJob(
      {
        db: dbClient.db,
        boss,
        evidenceStore,
        speechAdapter,
        evaluatorAdapter,
      },
      { sessionId },
    );

    expect(outcome.outcome).toBe('withheld');
    expect(speechAdapter.recordedCalls).toHaveLength(0);
    expect(evaluatorAdapter.recordedCalls).toHaveLength(0);
    await assertWithheldByPolicy(sessionId, 'consent_required');
    expect(evidenceStore.hasSession(sessionId)).toBe(false);
    expectStatisticsEnqueued(sent, sessionId);
  });

  test('V09 conversation: consent withdrawn while queued stops before provider and preserves the consent ledger', async () => {
    const student = await createProfile(sql, 'student');
    await recordConsent({
      subjectProfileId: student.profileId,
      decision: 'granted',
      recordedAt: new Date(Date.now() - 1000),
    });
    const sessionId = await createConversationSession({
      fixture: nonSyntheticConversationFixture,
      studentId: student.profileId,
      synthetic: false,
    });
    await recordConsent({
      subjectProfileId: student.profileId,
      decision: 'withdrawn',
      recordedAt: new Date(),
    });
    const evidenceStore = new MemoryEvidenceStore();
    await seedConversationEvidence(evidenceStore, sessionId);
    const speechAdapter = new MockAzureSpeechAdapter();
    const evaluatorAdapter = new MockGeminiEvaluatorAdapter();
    const { boss, sent } = createBossSpy();

    const outcome = await processAssessConversationJob(
      {
        db: dbClient.db,
        boss,
        evidenceStore,
        speechAdapter,
        evaluatorAdapter,
      },
      { sessionId },
    );

    expect(outcome.outcome).toBe('withheld');
    expect(speechAdapter.recordedCalls).toHaveLength(0);
    expect(evaluatorAdapter.recordedCalls).toHaveLength(0);
    await assertWithheldByPolicy(sessionId, 'consent_withdrawn');
    expect(evidenceStore.hasSession(sessionId)).toBe(false);
    expectStatisticsEnqueued(sent, sessionId);
    const ledger = await readResearchConsentRecords(dbClient.db, {
      subjectProfileId: student.profileId,
      scope: PROTECTED_PROCESSING_CONSENT_SCOPE,
    });
    expect(ledger.map((row) => row.decision)).toEqual(['withdrawn', 'granted']);
  });

  test('duplicate delivery yields one terminal result and late writes remain guarded', async () => {
    const student = await createProfile(sql, 'student');
    const sessionId = await createConversationSession({
      fixture: nonSyntheticConversationFixture,
      studentId: student.profileId,
      synthetic: false,
    });
    const evidenceStore = new MemoryEvidenceStore();
    await seedConversationEvidence(evidenceStore, sessionId);
    const speechAdapter = new MockAzureSpeechAdapter();
    const evaluatorAdapter = new MockGeminiEvaluatorAdapter();
    const deps = {
      db: dbClient.db,
      evidenceStore,
      speechAdapter,
      evaluatorAdapter,
    };

    const first = await processAssessConversationJob(deps, { sessionId });
    expect(first.outcome).toBe('withheld');
    const second = await processAssessConversationJob(deps, { sessionId });
    expect(second).toEqual({
      outcome: 'already_terminal',
      status: 'withheld',
    });
    expect(speechAdapter.recordedCalls).toHaveLength(0);
    expect(evaluatorAdapter.recordedCalls).toHaveLength(0);
    const [counts] = (await sql`
      SELECT
        (SELECT count(*)::int FROM app.assessment_results
          WHERE session_id = ${sessionId}) AS result_count,
        (SELECT count(*)::int FROM app.assessment_dimension_results adr
           JOIN app.assessment_results ar ON ar.id = adr.result_id
          WHERE ar.session_id = ${sessionId}) AS dimension_count
    `) as Array<{ result_count: number; dimension_count: number }>;
    expect(counts).toEqual({ result_count: 1, dimension_count: 0 });

    const [before] = (await sql`
      SELECT id, processing_revision, score_details
        FROM app.assessment_results
       WHERE session_id = ${sessionId}
    `) as Array<{
      id: string;
      processing_revision: number | string;
      score_details: Record<string, unknown>;
    }>;
    const lateWrite = await markAssessmentWithheldByPolicy(
      dbClient.db,
      { resultId: before!.id, processingRevision: 0 },
      'consent_required',
    );
    expect(lateWrite).toBe(false);
    const [after] = (await sql`
      SELECT processing_revision, status, score_details
        FROM app.assessment_results
       WHERE id = ${before!.id}
    `) as Array<{
      processing_revision: number | string;
      status: string;
      score_details: Record<string, unknown>;
    }>;
    expect(Number(after!.processing_revision)).toBe(
      Number(before!.processing_revision),
    );
    expect(after!.status).toBe('withheld');
    expect(after!.score_details).toEqual(before!.score_details);
  });

  test('V07 contradictory provenance fails closed before provider for conversation and activity', async () => {
    const conversationStudent = await createProfile(sql, 'student');
    const conversationSessionId = await createConversationSession({
      fixture: syntheticConversationFixture,
      studentId: conversationStudent.profileId,
      synthetic: false,
    });
    const conversationStore = new MemoryEvidenceStore();
    await seedConversationEvidence(conversationStore, conversationSessionId);
    const speechAdapter = new MockAzureSpeechAdapter();
    const evaluatorAdapter = new MockGeminiEvaluatorAdapter();
    const conversationOutcome = await processAssessConversationJob(
      {
        db: dbClient.db,
        evidenceStore: conversationStore,
        speechAdapter,
        evaluatorAdapter,
      },
      { sessionId: conversationSessionId },
    );
    expect(conversationOutcome.outcome).toBe('withheld');
    expect(speechAdapter.recordedCalls).toHaveLength(0);
    expect(evaluatorAdapter.recordedCalls).toHaveLength(0);
    await assertWithheldByPolicy(
      conversationSessionId,
      'provenance_contradictory',
    );
    expect(conversationStore.hasSession(conversationSessionId)).toBe(false);

    const activityStudent = await createProfile(sql, 'student');
    const activitySessionId = await createActivitySession({
      fixture: syntheticActivityFixture,
      studentId: activityStudent.profileId,
      synthetic: false,
    });
    const activityStore = new MemoryEvidenceStore();
    await seedActivityEvidence(
      activityStore,
      activitySessionId,
      [1, 2, 3, 4, 5],
    );
    const activitySpeech = new MockAzureSpeechAdapter();
    const activityEvaluator = new MockGeminiEvaluatorAdapter();
    const activityOutcome = await processAssessActivityJob(
      {
        db: dbClient.db,
        evidenceStore: activityStore,
        speechAdapter: activitySpeech,
        evaluatorAdapter: activityEvaluator,
      },
      { sessionId: activitySessionId },
    );
    expect(activityOutcome.outcome).toBe('withheld');
    expect(activitySpeech.recordedCalls).toHaveLength(0);
    expect(activityEvaluator.recordedCalls).toHaveLength(0);
    await assertWithheldByPolicy(activitySessionId, 'provenance_contradictory');
    expect(activityStore.hasSession(activitySessionId)).toBe(false);
  });

  test('synthetic fixture still processes without consent', async () => {
    const student = await createProfile(sql, 'student');
    const sessionId = await createConversationSession({
      fixture: syntheticConversationFixture,
      studentId: student.profileId,
      synthetic: true,
    });
    const evidenceStore = new MemoryEvidenceStore();
    await seedConversationEvidence(evidenceStore, sessionId);
    const speechAdapter = new MockAzureSpeechAdapter();
    const evaluatorAdapter = new MockGeminiEvaluatorAdapter();

    const outcome = await processAssessConversationJob(
      {
        db: dbClient.db,
        evidenceStore,
        speechAdapter,
        evaluatorAdapter,
      },
      { sessionId },
    );

    expect(outcome.outcome).toBe('completed');
    expect(speechAdapter.recordedCalls.length).toBeGreaterThan(0);
    expect(evaluatorAdapter.recordedCalls.length).toBeGreaterThan(0);
    const ledger = await readResearchConsentRecords(dbClient.db, {
      subjectProfileId: student.profileId,
      scope: PROTECTED_PROCESSING_CONSENT_SCOPE,
    });
    expect(ledger).toHaveLength(0);
    const [row] = (await sql`
      SELECT status, final_score, cefr_level
        FROM app.assessment_results
       WHERE session_id = ${sessionId}
    `) as Array<{
      status: string;
      final_score: string | null;
      cefr_level: string | null;
    }>;
    expect(row?.status).toBe('completed');
    expect(row?.final_score).not.toBeNull();
    expect(evidenceStore.hasSession(sessionId)).toBe(false);
  });

  test('V08 activity: participant without active consent is withheld before any speech or evaluator call', async () => {
    const student = await createProfile(sql, 'student');
    const sessionId = await createActivitySession({
      fixture: nonSyntheticActivityFixture,
      studentId: student.profileId,
      synthetic: false,
    });
    const evidenceStore = new MemoryEvidenceStore();
    await seedActivityEvidence(evidenceStore, sessionId, [1, 2, 3, 4, 5]);
    const speechAdapter = new MockAzureSpeechAdapter();
    const evaluatorAdapter = new MockGeminiEvaluatorAdapter();
    const { boss, sent } = createBossSpy();

    const outcome = await processAssessActivityJob(
      {
        db: dbClient.db,
        boss,
        evidenceStore,
        speechAdapter,
        evaluatorAdapter,
      },
      { sessionId },
    );

    expect(outcome.outcome).toBe('withheld');
    expect(speechAdapter.recordedCalls).toHaveLength(0);
    expect(evaluatorAdapter.recordedCalls).toHaveLength(0);
    await assertWithheldByPolicy(sessionId, 'consent_required');
    expect(evidenceStore.hasSession(sessionId)).toBe(false);
    expectStatisticsEnqueued(sent, sessionId);
  });

  test('V09 activity: consent withdrawn while queued stops mixed-answer processing before provider and preserves the ledger', async () => {
    const student = await createProfile(sql, 'student');
    await recordConsent({
      subjectProfileId: student.profileId,
      decision: 'granted',
      recordedAt: new Date(Date.now() - 1000),
    });
    const sessionId = await createActivitySession({
      fixture: nonSyntheticActivityFixture,
      studentId: student.profileId,
      synthetic: false,
      mixed: true,
    });
    await recordConsent({
      subjectProfileId: student.profileId,
      decision: 'withdrawn',
      recordedAt: new Date(),
    });
    const evidenceStore = new MemoryEvidenceStore();
    await seedActivityEvidence(evidenceStore, sessionId, [2, 3, 4, 5]);
    const speechAdapter = new MockAzureSpeechAdapter();
    const evaluatorAdapter = new MockGeminiEvaluatorAdapter();
    const { boss, sent } = createBossSpy();

    const outcome = await processAssessActivityJob(
      {
        db: dbClient.db,
        boss,
        evidenceStore,
        speechAdapter,
        evaluatorAdapter,
      },
      { sessionId },
    );

    expect(outcome.outcome).toBe('withheld');
    expect(speechAdapter.recordedCalls).toHaveLength(0);
    expect(evaluatorAdapter.recordedCalls).toHaveLength(0);
    await assertWithheldByPolicy(sessionId, 'consent_withdrawn');
    expect(evidenceStore.hasSession(sessionId)).toBe(false);
    expectStatisticsEnqueued(sent, sessionId);
    const ledger = await readResearchConsentRecords(dbClient.db, {
      subjectProfileId: student.profileId,
      scope: PROTECTED_PROCESSING_CONSENT_SCOPE,
    });
    expect(ledger.map((row) => row.decision)).toEqual(['withdrawn', 'granted']);
  });

  test('synthetic activity fixture still processes without consent', async () => {
    const student = await createProfile(sql, 'student');
    const sessionId = await createActivitySession({
      fixture: syntheticActivityFixture,
      studentId: student.profileId,
      synthetic: true,
    });
    const evidenceStore = new MemoryEvidenceStore();
    await seedActivityEvidence(evidenceStore, sessionId, [1, 2, 3, 4, 5]);
    const speechAdapter = new MockAzureSpeechAdapter();
    const evaluatorAdapter = new MockGeminiEvaluatorAdapter();

    const outcome = await processAssessActivityJob(
      {
        db: dbClient.db,
        evidenceStore,
        speechAdapter,
        evaluatorAdapter,
      },
      { sessionId },
    );

    expect(outcome.outcome).toBe('completed');
    expect(speechAdapter.recordedCalls.length).toBeGreaterThan(0);
    expect(evaluatorAdapter.recordedCalls.length).toBeGreaterThan(0);
    const [row] = (await sql`
      SELECT status, final_score
        FROM app.assessment_results
       WHERE session_id = ${sessionId}
    `) as Array<{ status: string; final_score: string | null }>;
    expect(row?.status).toBe('completed');
    expect(row?.final_score).not.toBeNull();
    expect(evidenceStore.hasSession(sessionId)).toBe(false);
  });

  test('V08/V09 vocab: participant without consent or with withdrawn consent withholds before feedback and keeps the provisional gate', async () => {
    const missingStudent = await createProfile(sql, 'student');
    const missingSessionId = await createVocabSession({
      fixture: nonSyntheticVocabFixture,
      studentId: missingStudent.profileId,
      synthetic: false,
    });
    let missingFeedbackCalls = 0;
    const missingOutcome = await processAssessVocabJob(
      {
        db: dbClient.db,
        feedbackGenerator: async () => {
          missingFeedbackCalls += 1;
          throw new Error('feedback provider must not be called');
        },
      },
      { sessionId: missingSessionId },
    );
    expect(missingOutcome.outcome).toBe('withheld');
    expect(missingFeedbackCalls).toBe(0);
    await assertWithheldByPolicy(missingSessionId, 'consent_required');

    const withdrawnStudent = await createProfile(sql, 'student');
    await recordConsent({
      subjectProfileId: withdrawnStudent.profileId,
      decision: 'granted',
      recordedAt: new Date(Date.now() - 1000),
    });
    const withdrawnSessionId = await createVocabSession({
      fixture: nonSyntheticVocabFixture,
      studentId: withdrawnStudent.profileId,
      synthetic: false,
    });
    await recordConsent({
      subjectProfileId: withdrawnStudent.profileId,
      decision: 'withdrawn',
      recordedAt: new Date(),
    });
    let withdrawnFeedbackCalls = 0;
    const { boss, sent } = createBossSpy();
    const withdrawnOutcome = await processAssessVocabJob(
      {
        db: dbClient.db,
        boss,
        feedbackGenerator: async () => {
          withdrawnFeedbackCalls += 1;
          throw new Error('feedback provider must not be called');
        },
      },
      { sessionId: withdrawnSessionId },
    );
    expect(withdrawnOutcome.outcome).toBe('withheld');
    expect(withdrawnFeedbackCalls).toBe(0);
    await assertWithheldByPolicy(withdrawnSessionId, 'consent_withdrawn');
    expectStatisticsEnqueued(sent, withdrawnSessionId);
    const ledger = await readResearchConsentRecords(dbClient.db, {
      subjectProfileId: withdrawnStudent.profileId,
      scope: PROTECTED_PROCESSING_CONSENT_SCOPE,
    });
    expect(ledger.map((row) => row.decision)).toEqual(['withdrawn', 'granted']);

    const activeStudent = await createProfile(sql, 'student');
    await recordConsent({
      subjectProfileId: activeStudent.profileId,
      decision: 'granted',
      recordedAt: new Date(),
    });
    const activeSessionId = await createVocabSession({
      fixture: nonSyntheticVocabFixture,
      studentId: activeStudent.profileId,
      synthetic: false,
    });
    let activeFeedbackCalls = 0;
    const activeOutcome = await processAssessVocabJob(
      {
        db: dbClient.db,
        feedbackGenerator: async () => {
          activeFeedbackCalls += 1;
          throw new Error('real-participant feedback must remain disabled');
        },
      },
      { sessionId: activeSessionId },
    );
    expect(activeOutcome.outcome).toBe('withheld');
    expect(activeFeedbackCalls).toBe(0);
    const [activeRow] = (await sql`
      SELECT status, final_score, score_details
        FROM app.assessment_results
       WHERE session_id = ${activeSessionId}
    `) as Array<{
      status: string;
      final_score: string | null;
      score_details: Record<string, unknown>;
    }>;
    expect(activeRow?.status).toBe('withheld');
    expect(activeRow?.final_score).toBeNull();
    expect(activeRow?.score_details).toMatchObject({ kind: 'vocab_focus' });
    expect(activeRow?.score_details).not.toHaveProperty('withheldPolicy');
    const [usage] = (await sql`
      SELECT count(*)::int AS count
        FROM app.ai_usage_records
       WHERE session_id = ${activeSessionId}
    `) as Array<{ count: number }>;
    expect(usage?.count).toBe(0);
  });

  test('V16 legacy replay: synthetic legacy stays reviewable internal QA without relabeling', async () => {
    // A sealed tuple without a provenance row marked synthetic represents a
    // pre-policy legacy record; provenance rows are immutable and never deleted.
    const student = await createProfile(sql, 'student');
    const sessionId = await createConversationSession({
      fixture: nonSyntheticConversationFixture,
      studentId: student.profileId,
      synthetic: true,
    });
    const resolved = await resolveSessionEvidencePolicy(dbClient.db, sessionId);
    expect(resolved).not.toBeNull();
    expect(resolved!.sessionSynthetic).toBe(true);
    expect(resolved!.decision.origin).toBe('legacy_unknown');
    expect(resolved!.decision.reporting).toEqual({
      scope: 'internal_qa',
      eligible: true,
      requiresReview: true,
      reason: 'legacy_review_required',
    });
    expect(resolved!.decision.processing.allowed).toBe(true);
    const [row] = (await sql`
      SELECT synthetic FROM app.practice_sessions WHERE id = ${sessionId}
    `) as Array<{ synthetic: boolean }>;
    expect(row?.synthetic).toBe(true);
  });

  test('V16 legacy replay: non-synthetic no-consent record stays excluded and is never relabeled', async () => {
    const student = await createProfile(sql, 'student');
    const sessionId = await createConversationSession({
      fixture: nonSyntheticConversationFixture,
      studentId: student.profileId,
      synthetic: false,
    });
    const resolved = await resolveSessionEvidencePolicy(dbClient.db, sessionId);
    expect(resolved).not.toBeNull();
    expect(resolved!.sessionSynthetic).toBe(false);
    expect(resolved!.decision.origin).toBe('legacy_unknown');
    expect(resolved!.decision.processing).toEqual({
      allowed: false,
      withholdReason: 'consent_required',
    });
    expect(resolved!.decision.reporting).toEqual({
      scope: 'excluded',
      eligible: false,
      requiresReview: true,
      reason: 'consent_required',
    });
    const [row] = (await sql`
      SELECT synthetic FROM app.practice_sessions WHERE id = ${sessionId}
    `) as Array<{ synthetic: boolean }>;
    expect(row?.synthetic).toBe(false);
  });
});
