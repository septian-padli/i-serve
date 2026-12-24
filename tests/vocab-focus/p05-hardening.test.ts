import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { SQL } from 'bun';
import { resultDetailSchema } from '../../src/contracts/dto';
import { sessionEtag } from '../../src/features/conversation/session-etag';
import { VOCAB_POLICY_VERSION } from '../../src/features/vocab-focus/vocab-scoring';
import {
  createVocabSession,
  finishVocabSession,
  loadVocabSessionDetail,
  submitVocabAttempt,
} from '../../src/features/vocab-focus/vocab-lifecycle';
import { getLecturerResultDetail } from '../../src/features/results/lecturer-results';
import {
  PROTECTED_PROCESSING_CONSENT_SCOPE,
  RESEARCH_CONSENT_POLICY_TEXT_EN_ENV,
  RESEARCH_CONSENT_POLICY_TEXT_ID_ENV,
  RESEARCH_CONSENT_POLICY_VERSION_ENV,
  recordResearchConsent,
} from '../../src/features/privacy/research-consent';
import { getOwnResult } from '../../src/features/conversation/result-projection';
import { setSharedSpeechAssessmentAdapterForTest } from '../../src/infrastructure/ai/runtime';
import { MockAzureSpeechAdapter } from '../../src/infrastructure/ai/speech/mock-azure-speech-adapter';
import type {
  SpeechAssessmentAdapter,
  SpeechAssessmentCallResult,
  SpeechSegmentInput,
} from '../../src/infrastructure/ai/speech/types';
import {
  createDatabaseClient,
  type DatabaseClient,
} from '../../src/infrastructure/database/client';
import { assertIsolatedTestDatabase } from '../../scripts/database/guard';
import { runMigrations } from '../../scripts/database/migrate';
import { resetAssetStorageForTests } from '../../src/infrastructure/storage';
import { processAssessVocabJob } from '../../src/worker/handlers/assess-vocab';
import { createProfile } from '../database/helpers';
import {
  createPublishedVocabFixture,
  type SealedVocabFixture,
} from './helpers/sealed-vocab-fixture';
import {
  createNonSyntheticVocabSession,
  seedLegacyAssessedAttempts,
} from './helpers/real-vocab-session';

const originalDevUrl = process.env.DATABASE_URL;
const originalStorageDriver = process.env.ASSET_STORAGE_DRIVER;
const testUrl = process.env.TEST_DATABASE_URL;

if (!testUrl) throw new Error('TEST_DATABASE_URL is required');
if (!originalDevUrl) throw new Error('DATABASE_URL is required');
assertIsolatedTestDatabase(testUrl, originalDevUrl);
process.env.DATABASE_URL = testUrl;
process.env.ASSET_STORAGE_DRIVER = 'mock';

let sql: SQL;
let clientA: DatabaseClient;
let clientB: DatabaseClient;
let lecturerProfileId = '';
let studentProfileId = '';
let student2ProfileId = '';
const observedTiming: Record<string, unknown> = {};
let lockAcrossProviderObservation: {
  providerDelayMs: number;
  providerCallMs: number;
  totalSerializedMs: number;
  firstOk: boolean;
  secondCode: string;
} | null = null;

function makeAudioFile(durationMs = 400): File {
  const sampleRate = 16_000;
  const samples = Math.max(1, Math.floor((sampleRate * durationMs) / 1000));
  const dataSize = samples * 2;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);
  const write = (offset: number, value: string) => {
    for (let i = 0; i < value.length; i += 1) {
      view.setUint8(offset + i, value.charCodeAt(i));
    }
  };
  write(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  write(8, 'WAVE');
  write(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  write(36, 'data');
  view.setUint32(40, dataSize, true);
  return new File([buffer], 'reading.wav', { type: 'audio/wav' });
}

function syntheticPolicy(overrides: Record<string, unknown> = {}) {
  return {
    version: VOCAB_POLICY_VERSION,
    approvalState: 'synthetic_fixture',
    scope: 'synthetic_only',
    itemCount: 2,
    maxAcademicAttempts: 3,
    minimumScore: '80',
    retryThreshold: '70',
    aggregation: 'average',
    roundingDecimals: 2,
    textKinds: ['word', 'phrase', 'sentence'],
    ...overrides,
  };
}

/**
 * Test-only policy injection: the production DB blocks all mutation of sealed
 * configuration versions, so a fixture policy is written by temporarily
 * disabling the two immutability triggers inside one transaction.
 */
async function setPolicy(
  fixture: SealedVocabFixture,
  selectionPolicy: unknown,
  progressionPolicy: unknown = { policyKey: 'synthetic-v1' },
): Promise<void> {
  await clientA.sql.begin(async (tx) => {
    await tx`ALTER TABLE app.vocab_configurations DISABLE TRIGGER vocab_configurations_guard`;
    const selectionJson =
      selectionPolicy === null ? null : JSON.stringify(selectionPolicy);
    const progressionJson =
      progressionPolicy === null ? null : JSON.stringify(progressionPolicy);
    if (selectionJson === null || progressionJson === null) {
      throw new Error('setPolicy requires non-null policy JSON');
    }
    const quotedSelection = selectionJson.replaceAll("'", "''");
    const quotedProgression = progressionJson.replaceAll("'", "''");
    await tx.unsafe(
      `UPDATE app.vocab_configurations
          SET selection_policy = '${quotedSelection}'::jsonb,
              progression_policy = '${quotedProgression}'::jsonb
        WHERE configuration_version_id = '${fixture.configurationVersionId}'`,
    );
    await tx`ALTER TABLE app.vocab_configurations ENABLE TRIGGER vocab_configurations_guard`;
  });
}

async function createSession(
  fixture: SealedVocabFixture,
  studentId: string,
): Promise<{ slug: string; etag: string; sessionId: string }> {
  const outcome = await createVocabSession(clientA.db, {
    studentId,
    creationKey: `p05h-${crypto.randomUUID()}`,
    rawBody: {
      activityType: 'vocab_focus',
      unitSlug: fixture.unitSlug,
      scenarioSlug: fixture.scenarioSlug,
    },
  });
  expect(outcome.ok, JSON.stringify(outcome)).toBe(true);
  if (!outcome.ok) throw new Error('unreachable');
  const [row] = (await sql`
    SELECT id FROM app.practice_sessions WHERE slug = ${outcome.session.summary.status.sessionSlug}
  `) as Array<{ id: string }>;
  return {
    slug: outcome.session.summary.status.sessionSlug,
    etag: outcome.etag,
    sessionId: row.id,
  };
}

async function submit(
  db: DatabaseClient['db'],
  studentId: string,
  slug: string,
  position: number,
  etag: string,
  key: string,
  adapter: SpeechAssessmentAdapter,
) {
  return submitVocabAttempt(db, {
    studentId,
    sessionSlug: slug,
    position,
    ifMatchHeader: etag,
    idempotencyKey: key,
    audioFile: makeAudioFile(),
    speechAdapter: adapter,
  });
}

async function attemptRows(sessionId: string, position = 1) {
  return (await sql`
    SELECT via.id, via.submission_no, via.academic_attempt_no, via.status,
           via.item_score, via.meets_threshold, via.failure_code, via.submission_key
      FROM app.vocab_item_attempts via
      JOIN app.vocab_session_items vsi ON vsi.id = via.item_id
     WHERE vsi.session_id = ${sessionId} AND vsi.position = ${position}
     ORDER BY via.submission_no ASC
  `) as Array<{
    id: string;
    submission_no: number;
    academic_attempt_no: number | null;
    status: string;
    item_score: string | null;
    meets_threshold: boolean | null;
    failure_code: string | null;
    submission_key: string;
  }>;
}

async function finishAndAssess(
  sessionId: string,
  latestEtag: string,
  studentId: string,
) {
  const finished = await finishVocabSession(clientA.db, {
    studentId,
    sessionSlug: (
      await sql`SELECT slug FROM app.practice_sessions WHERE id = ${sessionId}`
    )[0].slug,
    ifMatchHeader: latestEtag,
  });
  expect(finished.ok, JSON.stringify(finished)).toBe(true);
  return processAssessVocabJob({ db: clientA.db }, { sessionId });
}

class BarrierAdapter implements SpeechAssessmentAdapter {
  private readonly arrivedGate = Promise.withResolvers<void>();
  private readonly releaseGate = Promise.withResolvers<void>();
  readonly arrived = this.arrivedGate.promise;
  readonly calls: Array<{ startedAt: number; endedAt: number | null }> = [];
  private readonly delegate = new MockAzureSpeechAdapter();
  private readonly score: number;
  private readonly delayMs: number;
  private readonly expectedCalls: number;
  private arrivals = 0;

  constructor(
    options: { score?: number; delayMs?: number; expectedCalls?: number } = {},
  ) {
    this.score = options.score ?? 84;
    this.delayMs = options.delayMs ?? 150;
    this.expectedCalls = options.expectedCalls ?? 1;
    this.delegate.enqueueScores(this.score);
  }

  async assessSegment(
    input: SpeechSegmentInput,
  ): Promise<SpeechAssessmentCallResult> {
    const startedAt = Date.now();
    const entry = { startedAt, endedAt: null as number | null };
    this.calls.push(entry);
    this.arrivals += 1;
    if (this.arrivals >= this.expectedCalls) this.arrivedGate.resolve();
    await this.releaseGate.promise;
    // Integration timing check: real provider delay is the condition under
    // test, so fake timers cannot replace the platform clock here.
    await Bun.sleep(this.delayMs);
    entry.endedAt = Date.now();
    return this.delegate.assessSegment(input);
  }

  openGate(): void {
    this.releaseGate.resolve();
  }
}

beforeAll(async () => {
  resetAssetStorageForTests();
  sql = new SQL(testUrl, { max: 4 });
  await sql`DROP SCHEMA IF EXISTS app CASCADE`;
  await sql`DROP SCHEMA IF EXISTS drizzle CASCADE`;
  await sql`DROP SCHEMA IF EXISTS pgboss CASCADE`;
  await runMigrations(testUrl);
  clientA = createDatabaseClient(testUrl, { max: 2 });
  clientB = createDatabaseClient(testUrl, { max: 2 });
  lecturerProfileId = (await createProfile(sql, 'lecturer')).profileId;
  studentProfileId = (await createProfile(sql, 'student')).profileId;
  student2ProfileId = (await createProfile(sql, 'student')).profileId;
}, 30_000);

afterAll(async () => {
  setSharedSpeechAssessmentAdapterForTest(null);
  resetAssetStorageForTests();
  await clientA.close();
  await clientB.close();
  await sql.close();
  if (originalStorageDriver === undefined) {
    delete process.env.ASSET_STORAGE_DRIVER;
  } else {
    process.env.ASSET_STORAGE_DRIVER = originalStorageDriver;
  }
  process.env.DATABASE_URL = originalDevUrl;
});

describe('P05-A15/P05-A19/I2-07 DB-backed hardening', () => {
  test('concurrent attempts on two DB connections respect attempt cap and append-only history', async () => {
    const fixture = await createPublishedVocabFixture(sql, {
      referenceCount: 2,
      itemCount: 2,
      minimumScore: '80',
      maxAcademicAttempts: 2,
      lecturerProfileId,
    });
    await setPolicy(fixture, {
      policyKey: 'synthetic-v1',
      assessmentPolicy: syntheticPolicy({
        itemCount: 2,
        maxAcademicAttempts: 2,
      }),
    });
    const session = await createSession(fixture, studentProfileId);
    // Deterministic two-phase provider barrier: the first transaction holds
    // FOR UPDATE on the session while parked in the provider, so the second
    // connection is blocked on that row lock before the gate opens.
    const adapter = new BarrierAdapter({ score: 60, delayMs: 1 });

    const keyA = `p05-conc-a-${crypto.randomUUID()}`;
    const keyB = `p05-conc-b-${crypto.randomUUID()}`;
    const outcomeA = submit(
      clientA.db,
      studentProfileId,
      session.slug,
      1,
      session.etag,
      keyA,
      adapter,
    );
    const outcomeB = submit(
      clientB.db,
      studentProfileId,
      session.slug,
      1,
      session.etag,
      keyB,
      adapter,
    );

    // I2-07: serialize real provider calls across the session row lock by
    // releasing the first call only after it completes, so the second call
    // can acquire the row lock and reach the provider before gate release.
    await Bun.sleep(150);
    adapter.openGate();
    const [first, second] = await Promise.all([outcomeA, outcomeB]);
    observedTiming.concurrentBarrier = {
      providerDelayMs: 1,
      providerCallMs:
        (adapter.calls[0]?.endedAt ?? 0) - (adapter.calls[0]?.startedAt ?? 0),
      firstOutcome: first.ok ? 'OK' : first.failure.code,
      secondOutcome: second.ok ? 'OK' : second.failure.code,
    };

    const results = [first, second];
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    const rejected = results.find((r) => !r.ok);
    expect(rejected?.ok).toBe(false);
    if (rejected && !rejected.ok) {
      expect(['RETRY_NOT_ALLOWED', 'STALE_VERSION']).toContain(
        rejected.failure.code,
      );
    }
    const rows = await attemptRows(session.sessionId);
    expect(rows).toHaveLength(1);
    expect(rows[0].academic_attempt_no).toBe(1);
    expect(rows[0].status).toBe('assessed');
    expect(rows[0].item_score).toBe('60');

    expect(adapter.calls).toHaveLength(1);
  }, 15_000);

  test('concurrent identical idempotency keys replay one attempt on two connections', async () => {
    const fixture = await createPublishedVocabFixture(sql, {
      referenceCount: 2,
      itemCount: 2,
      minimumScore: '80',
      maxAcademicAttempts: 2,
      lecturerProfileId,
    });
    const session = await createSession(fixture, studentProfileId);
    const adapter = new BarrierAdapter({ score: 88, delayMs: 1 });
    const key = `p05-same-key-${crypto.randomUUID()}`;

    const first = submit(
      clientA.db,
      studentProfileId,
      session.slug,
      1,
      session.etag,
      key,
      adapter,
    );
    // I2-07: first transaction holds FOR UPDATE until its provider call ends.
    await adapter.arrived;
    await Bun.sleep(150);
    adapter.openGate();
    const second = submit(
      clientB.db,
      studentProfileId,
      session.slug,
      1,
      session.etag,
      key,
      adapter,
    );
    const [outcomeA, outcomeB] = await Promise.all([first, second]);
    expect(outcomeA.ok).toBe(true);
    expect(outcomeB.ok).toBe(true);
    if (outcomeA.ok && outcomeB.ok) {
      expect(outcomeA.attempt.submissionNo).toBe(outcomeB.attempt.submissionNo);
      expect([outcomeA.replayed, outcomeB.replayed].sort()).toEqual([
        false,
        true,
      ]);
    }
    const rows = await attemptRows(session.sessionId);
    expect(rows).toHaveLength(1);
    expect(rows[0].submission_key).toBe(key);
    expect(adapter.calls).toHaveLength(1);
  }, 15_000);

  test('provider lock spans provider call: second connection serializes and rejects with STALE_VERSION', async () => {
    const fixture = await createPublishedVocabFixture(sql, {
      referenceCount: 2,
      itemCount: 2,
      minimumScore: '80',
      maxAcademicAttempts: 2,
      lecturerProfileId,
    });
    await setPolicy(fixture, {
      policyKey: 'synthetic-v1',
      assessmentPolicy: syntheticPolicy({
        itemCount: 2,
        maxAcademicAttempts: 2,
      }),
    });
    const session = await createSession(fixture, studentProfileId);
    const providerDelayMs = 150;
    const adapter = new BarrierAdapter({ score: 84, delayMs: providerDelayMs });
    const startedAt = Date.now();
    const first = submit(
      clientA.db,
      studentProfileId,
      session.slug,
      1,
      session.etag,
      `p05-lock-a-${crypto.randomUUID()}`,
      adapter,
    );
    // First connection holds the session FOR UPDATE lock inside its provider
    // call; release only after its provider delay has elapsed.
    await adapter.arrived;
    await Bun.sleep(providerDelayMs + 30);
    adapter.openGate();
    const second = submit(
      clientB.db,
      studentProfileId,
      session.slug,
      1,
      session.etag,
      `p05-lock-b-${crypto.randomUUID()}`,
      adapter,
    );
    const [outcomeA, outcomeB] = await Promise.all([first, second]);
    const elapsedMs = Date.now() - startedAt;
    const call = adapter.calls[0];
    lockAcrossProviderObservation = {
      providerDelayMs,
      providerCallMs: (call.endedAt ?? 0) - call.startedAt,
      totalSerializedMs: elapsedMs,
      firstOk: outcomeA.ok,
      secondCode: outcomeB.ok ? 'OK' : outcomeB.failure.code,
    };
    expect(outcomeA.ok).toBe(true);
    expect(outcomeB.ok).toBe(false);
    if (!outcomeB.ok) expect(outcomeB.failure.code).toBe('STALE_VERSION');
    expect(adapter.calls).toHaveLength(1);
    expect(elapsedMs).toBeGreaterThanOrEqual(providerDelayMs);
    expect(lockAcrossProviderObservation).not.toBeNull();
    if (lockAcrossProviderObservation) {
      expect(elapsedMs).toBeGreaterThanOrEqual(
        lockAcrossProviderObservation.providerCallMs,
      );
    }
  }, 15_000);

  test('max attempt exhaustion via actual session lifecycle preserves history', async () => {
    const fixture = await createPublishedVocabFixture(sql, {
      referenceCount: 4,
      itemCount: 3,
      minimumScore: '80',
      maxAcademicAttempts: 2,
      lecturerProfileId,
    });
    await setPolicy(fixture, {
      policyKey: 'synthetic-v1',
      assessmentPolicy: syntheticPolicy({
        itemCount: 3,
        maxAcademicAttempts: 2,
        minimumScore: '80',
        retryThreshold: '70',
        aggregation: 'average',
        roundingDecimals: 2,
      }),
    });
    const session = await createSession(fixture, studentProfileId);
    const score = async (
      item: number,
      value: number,
      tag: string,
      etag: string,
    ) => {
      const result = await submit(
        clientA.db,
        studentProfileId,
        session.slug,
        item,
        etag,
        `p05-bound-${tag}-${crypto.randomUUID()}`,
        new MockAzureSpeechAdapter({ defaultPronunciationScore: value }),
      );
      return { result, etag: result.ok ? result.etag : etag };
    };

    const below = await score(1, 69, 'below', session.etag);
    expect(below.result.ok, JSON.stringify(below.result)).toBe(true);
    const rowsItem1 = await attemptRows(session.sessionId, 1);
    expect(rowsItem1.map((r) => r.academic_attempt_no)).toEqual([1]);
    expect(rowsItem1[0].status).toBe('assessed');
    expect(rowsItem1[0].item_score).toBe('69');

    const atThreshold = await score(2, 70, 'thr', below.etag);
    expect(atThreshold.result.ok, JSON.stringify(atThreshold.result)).toBe(
      true,
    );
    const belowMin = await score(2, 79, 'belowmin', atThreshold.etag);
    expect(belowMin.result.ok, JSON.stringify(belowMin.result)).toBe(true);
    const rowsItem2 = await attemptRows(session.sessionId, 2);
    expect(rowsItem2.map((r) => r.academic_attempt_no)).toEqual([1, 2]);
    expect(rowsItem2.map((r) => r.status)).toEqual(['assessed', 'assessed']);
    const [slot2] = (await sql`
      SELECT status, selected_attempt_id
        FROM app.vocab_session_items
       WHERE session_id = ${session.sessionId} AND position = 2
    `) as Array<{ status: string; selected_attempt_id: string | null }>;
    expect(slot2.status).toBe('exhausted');
    expect(slot2.selected_attempt_id).toBe(rowsItem2[1].id);

    const atMin = await score(3, 80, 'atmin', belowMin.etag);
    expect(atMin.result.ok, JSON.stringify(atMin.result)).toBe(true);
    const rowsItem3 = await attemptRows(session.sessionId, 3);
    expect(rowsItem3.map((r) => r.status)).toEqual(['assessed']);
    expect(rowsItem3[0].meets_threshold).toBe(true);
    const [slot3] = (await sql`
      SELECT status, selected_attempt_id
        FROM app.vocab_session_items
       WHERE session_id = ${session.sessionId} AND position = 3
    `) as Array<{ status: string; selected_attempt_id: string | null }>;
    expect(slot3.status).toBe('passed');

    const outcome = await finishAndAssess(
      session.sessionId,
      atMin.etag,
      studentProfileId,
    );
    expect(outcome.outcome, JSON.stringify(outcome)).toBe('completed');
    if (outcome.outcome === 'completed') {
      // Average of selected scores (69, 79, 80) = 76.
      expect(outcome.finalScore).toBe('76.00');
    }
  }, 15_000);

  test('malformed, unsupported-version and invalid-threshold policies fail closed', async () => {
    const fixture = await createPublishedVocabFixture(sql, {
      referenceCount: 2,
      itemCount: 2,
      minimumScore: '80',
      maxAcademicAttempts: 2,
      lecturerProfileId,
    });
    const session = await createSession(fixture, studentProfileId);
    const invalidCases: Array<{ label: string; policy: unknown }> = [
      {
        label: 'malformed',
        policy: { policyKey: 'synthetic-v1', assessmentPolicy: { version: 1 } },
      },
      {
        label: 'unsupported-version',
        policy: {
          policyKey: 'synthetic-v1',
          assessmentPolicy: syntheticPolicy({ version: 99 }),
        },
      },
      {
        label: 'invalid-threshold',
        policy: {
          policyKey: 'synthetic-v1',
          assessmentPolicy: syntheticPolicy({
            retryThreshold: '95',
            minimumScore: '80',
          }),
        },
      },
    ];
    for (const { label, policy } of invalidCases) {
      await setPolicy(fixture, policy);
      const result = await submit(
        clientA.db,
        studentProfileId,
        session.slug,
        1,
        session.etag,
        `p05-invalid-${label}-${crypto.randomUUID()}`,
        new MockAzureSpeechAdapter({ defaultPronunciationScore: 90 }),
      );
      expect(result.ok, label).toBe(false);
      if (!result.ok) {
        expect(result.failure.code, label).toBe('ACADEMIC_POLICY_REQUIRED');
      }
    }
    expect(await attemptRows(session.sessionId)).toHaveLength(0);

    // Valid policy before submission, then corrupt persisted policy before
    // worker runs: worker must fail closed with ACADEMIC_POLICY_INVALID.
    await setPolicy(fixture, {
      policyKey: 'synthetic-v1',
      assessmentPolicy: syntheticPolicy({
        itemCount: 2,
        maxAcademicAttempts: 2,
      }),
    });
    const accepted = await submit(
      clientA.db,
      studentProfileId,
      session.slug,
      1,
      session.etag,
      `p05-valid-before-corrupt-${crypto.randomUUID()}`,
      new MockAzureSpeechAdapter({ defaultPronunciationScore: 90 }),
    );
    expect(accepted.ok, JSON.stringify(accepted)).toBe(true);
    const secondItem = await submit(
      clientA.db,
      studentProfileId,
      session.slug,
      2,
      accepted.ok ? accepted.etag : session.etag,
      `p05-valid-before-corrupt-2-${crypto.randomUUID()}`,
      new MockAzureSpeechAdapter({ defaultPronunciationScore: 90 }),
    );
    expect(secondItem.ok, JSON.stringify(secondItem)).toBe(true);
    await setPolicy(fixture, {
      policyKey: 'synthetic-v1',
      assessmentPolicy: syntheticPolicy({
        itemCount: 2,
        maxAcademicAttempts: 2,
        retryThreshold: '99',
        minimumScore: '80',
      }),
    });
    const finished = await finishVocabSession(clientA.db, {
      studentId: studentProfileId,
      sessionSlug: session.slug,
      ifMatchHeader: secondItem.ok
        ? secondItem.etag
        : accepted.ok
          ? accepted.etag
          : session.etag,
    });
    expect(finished.ok, JSON.stringify(finished)).toBe(true);
    const worker = await processAssessVocabJob(
      { db: clientA.db },
      { sessionId: session.sessionId },
    );
    expect(worker.outcome, JSON.stringify(worker)).toBe('failed');
    const [resultRow] = (await sql`
      SELECT final_score, status, failure_code
        FROM app.assessment_results WHERE session_id = ${session.sessionId}
    `) as Array<{
      final_score: string | null;
      status: string;
      failure_code: string | null;
    }>;
    expect(resultRow.final_score).toBeNull();
    expect(resultRow.failure_code).toBe('ACADEMIC_POLICY_INVALID');
  }, 15_000);

  test('non-synthetic sessions withhold finalScore and create no feedback usage row', async () => {
    const fixture = await createPublishedVocabFixture(sql, {
      referenceCount: 3,
      itemCount: 3,
      minimumScore: '80',
      maxAcademicAttempts: 2,
      lecturerProfileId,
      synthetic: false,
    });
    const real = await createNonSyntheticVocabSession(sql, fixture, {
      studentId: student2ProfileId,
      itemCount: 3,
    });
    await seedLegacyAssessedAttempts(sql, real.sessionId, '90');
    const finished = await finishVocabSession(clientA.db, {
      studentId: student2ProfileId,
      sessionSlug: real.slug,
      ifMatchHeader: real.etag,
    });
    expect(finished.ok, JSON.stringify(finished)).toBe(true);
    const outcome = await processAssessVocabJob(
      { db: clientA.db },
      { sessionId: real.sessionId },
    );
    expect(outcome.outcome).toBe('withheld');
    const [resultRow] = (await sql`
      SELECT final_score, status, feedback_status, feedback
        FROM app.assessment_results WHERE session_id = ${real.sessionId}
    `) as Array<{
      final_score: string | null;
      status: string;
      feedback_status: string;
      feedback: string | null;
    }>;
    expect(resultRow.final_score).toBeNull();
    expect(resultRow.status).toBe('withheld');
    expect(resultRow.feedback_status).toBe('not_applicable');
    expect(resultRow.feedback).toBeNull();
    const [usage] = (await sql`
      SELECT count(*)::int AS count FROM app.ai_usage_records
       WHERE session_id = ${real.sessionId} AND capability = 'vocab_feedback'
    `) as Array<{ count: number }>;
    expect(usage.count).toBe(0);
    observedTiming.withheldReal = {
      finalScore: resultRow.final_score,
      feedbackUsageCount: usage.count,
    };
  }, 15_000);

  test('technical failure and insufficient evidence are distinct from a zero score', async () => {
    const fixture = await createPublishedVocabFixture(sql, {
      referenceCount: 4,
      itemCount: 3,
      minimumScore: '80',
      maxAcademicAttempts: 3,
      lecturerProfileId,
    });
    await setPolicy(fixture, {
      policyKey: 'synthetic-v1',
      assessmentPolicy: syntheticPolicy({
        itemCount: 3,
        maxAcademicAttempts: 3,
        minimumScore: '80',
        retryThreshold: '70',
        aggregation: 'best',
        roundingDecimals: 1,
      }),
    });
    const session = await createSession(fixture, studentProfileId);
    const technical = new MockAzureSpeechAdapter({
      defaultMode: 'technical_failed',
    });
    const first = await submit(
      clientA.db,
      studentProfileId,
      session.slug,
      1,
      session.etag,
      `p05-tech-${crypto.randomUUID()}`,
      technical,
    );
    expect(first.ok, JSON.stringify(first)).toBe(true);
    const insufficient = new MockAzureSpeechAdapter({
      defaultMode: 'insufficient',
    });
    const second = await submit(
      clientA.db,
      studentProfileId,
      session.slug,
      2,
      first.ok ? first.etag : session.etag,
      `p05-insuff-${crypto.randomUUID()}`,
      insufficient,
    );
    expect(second.ok, JSON.stringify(second)).toBe(true);
    const rows = (await sql`
      SELECT via.status, via.academic_attempt_no, via.item_score, via.failure_code
        FROM app.vocab_item_attempts via
        JOIN app.vocab_session_items vsi ON vsi.id = via.item_id
       WHERE vsi.session_id = ${session.sessionId}
       ORDER BY via.submission_no ASC
    `) as Array<{
      status: string;
      academic_attempt_no: number | null;
      item_score: string | null;
      failure_code: string | null;
    }>;
    expect(rows.map((r) => r.status)).toEqual([
      'technical_failed',
      'insufficient',
    ]);
    expect(rows.map((r) => r.academic_attempt_no)).toEqual([null, null]);
    expect(rows.map((r) => r.item_score)).toEqual([null, null]);
    expect(rows[0].failure_code).toBe('SPEECH_PROVIDER_TIMEOUT');
    expect(rows[1].failure_code).toBe('INSUFFICIENT_SPEECH');
    // Non-academic attempts do not consume the academic attempt budget.
    const scored = await submit(
      clientA.db,
      studentProfileId,
      session.slug,
      1,
      second.ok ? second.etag : first.ok ? first.etag : session.etag,
      `p05-real-score-${crypto.randomUUID()}`,
      new MockAzureSpeechAdapter({ defaultPronunciationScore: 88 }),
    );
    expect(scored.ok, JSON.stringify(scored)).toBe(true);
    const item1Rows = await attemptRows(session.sessionId, 1);
    const academic = item1Rows.filter((r) => r.academic_attempt_no !== null);
    expect(academic).toHaveLength(1);
    expect(academic[0].academic_attempt_no).toBe(1);
    expect(academic[0].item_score).toBe('88');
  }, 15_000);

  test('configured aggregation modes aggregate and round deterministically via worker', async () => {
    // First retryThreshold=70 exhausts attempts 1-3 (all below 70) and
    // selects the last attempt; the other modes use retryThreshold=60 so
    // every attempt stays in_progress and the configured aggregator picks
    // the expected selected score.
    const fixtures: Array<{
      mode: string;
      decimals: number;
      retryThreshold: string;
      scores: number[];
      expected: string;
    }> = [
      {
        mode: 'first',
        decimals: 2,
        retryThreshold: '60',
        scores: [66.665, 72, 75],
        expected: '75.00',
      },
      {
        mode: 'latest',
        decimals: 0,
        retryThreshold: '60',
        scores: [71, 62, 79],
        expected: '95',
      },
      {
        mode: 'best',
        decimals: 1,
        retryThreshold: '60',
        scores: [75, 72, 79],
        expected: '95.0',
      },
      {
        mode: 'average',
        decimals: 0,
        retryThreshold: '60',
        scores: [70, 71, 72],
        expected: '87',
      },
    ];
    const observations: Array<Record<string, unknown>> = [];
    for (const spec of fixtures) {
      const fixture = await createPublishedVocabFixture(sql, {
        referenceCount: 4,
        itemCount: 3,
        minimumScore: '80',
        maxAcademicAttempts: 3,
        lecturerProfileId,
      });
      await setPolicy(fixture, {
        policyKey: 'synthetic-v1',
        assessmentPolicy: syntheticPolicy({
          itemCount: 3,
          maxAcademicAttempts: 3,
          minimumScore: '80',
          retryThreshold: spec.retryThreshold,
          aggregation: spec.mode,
          roundingDecimals: spec.decimals,
        }),
      });
      const session = await createSession(fixture, studentProfileId);
      let etag = session.etag;
      for (let i = 0; i < 3; i += 1) {
        const [sessionRow] = (await sql`
          SELECT state_revision FROM app.practice_sessions WHERE id = ${session.sessionId}
        `) as Array<{ state_revision: number }>;
        const currentEtag = sessionEtag(
          session.sessionId,
          Number(sessionRow.state_revision),
        );
        const res = await submit(
          clientA.db,
          studentProfileId,
          session.slug,
          1,
          currentEtag,
          `p05-agg-${spec.mode}-${i}-${crypto.randomUUID()}`,
          (() => {
            const a = new MockAzureSpeechAdapter();
            a.enqueueScores(spec.scores[i]);
            return a;
          })(),
        );
        expect(
          res.ok,
          `${spec.mode} attempt ${i}: ${JSON.stringify(res)}`,
        ).toBe(true);
        if (res.ok) etag = res.etag;
      }
      // Pass other two items so the session can finish; refresh etag from DB
      // to avoid stale-version races after item 1 resolves.
      for (const item of [2, 3]) {
        const [sessionRow] = (await sql`
          SELECT state_revision FROM app.practice_sessions WHERE id = ${session.sessionId}
        `) as Array<{ state_revision: number }>;
        const currentEtag = sessionEtag(
          session.sessionId,
          Number(sessionRow.state_revision),
        );
        const res = await submit(
          clientA.db,
          studentProfileId,
          session.slug,
          item,
          currentEtag,
          `p05-agg-${spec.mode}-item${item}-${crypto.randomUUID()}`,
          (() => {
            const a = new MockAzureSpeechAdapter();
            a.enqueueScores(95);
            return a;
          })(),
        );
        expect(
          res.ok,
          `${spec.mode} item ${item}: ${JSON.stringify(res)}`,
        ).toBe(true);
        if (res.ok) etag = res.etag;
      }
      const outcome = await finishAndAssess(
        session.sessionId,
        etag,
        studentProfileId,
      );
      expect(outcome.outcome, `${spec.mode}: ${JSON.stringify(outcome)}`).toBe(
        'completed',
      );
      if (outcome.outcome === 'completed') {
        observations.push({
          mode: spec.mode,
          expected: spec.expected,
          actual: outcome.finalScore,
        });
        expect(
          outcome.finalScore,
          `${spec.mode}: ${JSON.stringify(observations)}`,
        ).toBe(spec.expected);
      }
    }
    observedTiming.aggregation = observations;
  }, 30_000);

  test('student and lecturer projections expose synthetic score and withheld real result', async () => {
    const fixture = await createPublishedVocabFixture(sql, {
      referenceCount: 4,
      itemCount: 3,
      minimumScore: '80',
      maxAcademicAttempts: 2,
      lecturerProfileId,
    });
    await setPolicy(fixture, {
      policyKey: 'synthetic-v1',
      assessmentPolicy: syntheticPolicy({
        itemCount: 3,
        maxAcademicAttempts: 2,
        minimumScore: '80',
        retryThreshold: '70',
        aggregation: 'average',
        roundingDecimals: 1,
      }),
    });
    const synthetic = await createSession(fixture, studentProfileId);
    let etag = synthetic.etag;
    for (const item of [1, 2, 3]) {
      const res = await submit(
        clientA.db,
        studentProfileId,
        synthetic.slug,
        item,
        etag,
        `p05-proj-s-${item}-${crypto.randomUUID()}`,
        new MockAzureSpeechAdapter({ defaultPronunciationScore: 80 + item }),
      );
      expect(res.ok).toBe(true);
      if (res.ok) etag = res.etag;
    }
    await finishAndAssess(synthetic.sessionId, etag, studentProfileId);
    const studentProjection = await getOwnResult(clientA.db, {
      studentId: studentProfileId,
      sessionSlug: synthetic.slug,
    });
    expect(studentProjection.ok).toBe(true);
    if (studentProjection.ok) {
      const parsed = resultDetailSchema.parse(studentProjection.result);
      expect(parsed.assessment?.status).toBe('completed');
      expect(parsed.assessment?.finalScore).toBe('82.0');
    }
    const lecturerProjection = await getLecturerResultDetail(clientA.db, {
      sessionSlug: synthetic.slug,
    });
    expect(lecturerProjection.ok).toBe(true);
    if (lecturerProjection.ok) {
      expect(lecturerProjection.detail.result.assessment?.finalScore).toBe(
        '82.0',
      );
    }
    const detail = await loadVocabSessionDetail(clientA.db, {
      studentId: studentProfileId,
      sessionSlug: synthetic.slug,
    });
    expect(detail.ok).toBe(true);

    // Reporting eligibility requires an eligible consented participant with an
    // approved rubric; the withheld result must still stay visible as withheld.
    process.env.ISERVE_PRIVACY_APPROVED = 'true';
    process.env[RESEARCH_CONSENT_POLICY_VERSION_ENV] = 'p05-hardening-v1';
    process.env[RESEARCH_CONSENT_POLICY_TEXT_EN_ENV] =
      'Approved EN policy for p05 hardening';
    process.env[RESEARCH_CONSENT_POLICY_TEXT_ID_ENV] =
      'Kebijakan uji p05 hardening';
    const consentOutcome = await recordResearchConsent(clientA.db, {
      subjectProfileId: student2ProfileId,
      policyVersion: 'p05-hardening-v1',
      scope: PROTECTED_PROCESSING_CONSENT_SCOPE,
      decision: 'granted',
      recordedBy: 'test:p05-hardening',
    });
    expect(consentOutcome.ok).toBe(true);
    const realFixture = await createPublishedVocabFixture(sql, {
      referenceCount: 3,
      itemCount: 3,
      minimumScore: '80',
      maxAcademicAttempts: 2,
      lecturerProfileId,
      synthetic: false,
      rubricApproved: true,
    });
    const real = await createNonSyntheticVocabSession(sql, realFixture, {
      studentId: student2ProfileId,
      itemCount: 3,
    });
    await seedLegacyAssessedAttempts(sql, real.sessionId, '90');
    const realFinished = await finishVocabSession(clientA.db, {
      studentId: student2ProfileId,
      sessionSlug: real.slug,
      ifMatchHeader: real.etag,
    });
    expect(realFinished.ok, JSON.stringify(realFinished)).toBe(true);
    expect(
      (
        await processAssessVocabJob(
          { db: clientA.db },
          { sessionId: real.sessionId },
        )
      ).outcome,
    ).toBe('withheld');
    const withheldStudent = await getOwnResult(clientA.db, {
      studentId: student2ProfileId,
      sessionSlug: real.slug,
    });
    expect(withheldStudent.ok).toBe(true);
    if (withheldStudent.ok) {
      const parsed = resultDetailSchema.parse(withheldStudent.result);
      expect(parsed.assessment?.status).toBe('withheld');
      expect(parsed.assessment?.finalScore).toBeNull();
    }
    const withheldLecturer = await getLecturerResultDetail(clientA.db, {
      sessionSlug: real.slug,
    });
    expect(withheldLecturer.ok).toBe(true);
    if (withheldLecturer.ok) {
      expect(withheldLecturer.detail.result.assessment?.status).toBe(
        'withheld',
      );
      expect(withheldLecturer.detail.result.assessment?.finalScore).toBeNull();
    }
    observedTiming.projections = {
      syntheticFinalScore: '82.0',
      realFinalScore: null,
    };
  }, 20_000);
});
