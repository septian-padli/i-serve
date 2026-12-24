import type { PgBoss } from 'pg-boss';
import type {
  NormalizedSpeechEvidence,
  ProviderJudgment,
} from '../../contracts/dto';
import {
  enforceSpeechPronunciationPolicy,
  validateProviderJudgment,
  validateSpeechEvidence,
} from '../../features/conversation/judgment-validator';
import {
  computeConversationScore,
  type RubricCriterionSpec,
} from '../../features/conversation/scoring';
import { resolveSyntheticProvenance } from '../../features/conversation/synthetic-provenance';
import {
  evaluateMixedAnswerAssessment,
  type ComprehensionSlotInput,
  type MixedAnswerResult,
} from '../../features/activity/mixed-answer-assessment';
import type {
  ConversationEvaluatorAdapter,
  EvaluatorCallResult,
} from '../../infrastructure/ai/evaluator/types';
import {
  classifyEvaluatorFailure,
  EVALUATOR_MAX_ATTEMPTS,
  runEvaluatorAttempts,
} from '../../infrastructure/ai/evaluator/retry-policy';
import type { SpeechAssessmentAdapter } from '../../infrastructure/ai/speech/types';
import {
  and,
  asc,
  eq,
  isNull,
  sql,
  activityAnswers,
  activityQuestions,
  activitySessionQuestions,
  aiUsageRecords,
  assessmentDimensionResults,
  assessmentResults,
  learningUnitVersions,
  rubricCriteria,
  rubricVersions,
  scenarioVersions,
  speechAssessments,
  temporaryEvidenceRefs,
  type DatabaseClient,
} from '../../infrastructure/database/client';
import type {
  SessionEvidenceSnapshot,
  TemporaryEvidenceStore,
  TimelineEntry,
} from '../../infrastructure/evidence/types';
import { getLogger } from '../../infrastructure/observability/logger';
import { enqueueRecomputeStatistics } from '../../infrastructure/queue/boss';
import {
  STATISTICS_ORDERING_LOCK_KEY,
  terminalAssessmentStatisticsRevision,
} from '../../features/statistics/statistics-service';
import { purgeSessionEvidence } from './cleanup-evidence';
import { DEFAULT_ASSESSMENT_STALE_CLAIM_MS } from './assess-conversation';
import {
  assertProcessingPolicyAllowed,
  checkProcessingPolicy,
  markAssessmentWithheldByPolicy,
  ProcessingPolicyRevokedError,
} from './assessment-policy';
import { resolveSessionEvidencePolicy } from '../../features/policy/evidence-policy';
import {
  effectiveCapabilityProvider,
  recordedProvider,
} from '../../infrastructure/ai/provider-identity';

type AppDb = DatabaseClient['db'];

const TERMINAL_ASSESSMENT_STATUSES = new Set([
  'completed',
  'withheld',
  'failed',
  'not_applicable',
]);

export interface AssessActivityDependencies {
  db: AppDb;
  evidenceStore: TemporaryEvidenceStore;
  speechAdapter: SpeechAssessmentAdapter;
  evaluatorAdapter: ConversationEvaluatorAdapter;
  boss?: PgBoss;
  maxEvaluatorRetries?: number;
  /** Processing claims older than this are eligible for reconciliation. */
  staleClaimMs?: number;
  /** pg-boss job abort signal; an aborted job must not write late results. */
  signal?: AbortSignal;
  /** Injectable clock for evaluator retry policy tests. */
  now?: () => number;
  /** Injectable abortable delay for evaluator retry backoff. */
  sleep?: (delayMs: number, signal?: AbortSignal) => Promise<void>;
  /** Operation deadline for evaluator attempts; defaults to 60000 ms. */
  evaluatorOperationDeadlineMs?: number;
}

function throwIfAborted(signal: AbortSignal | undefined): void {
  if (signal?.aborted) {
    throw signal.reason ?? new DOMException('Aborted', 'AbortError');
  }
}

export type AssessActivityOutcome =
  | { outcome: 'already_terminal' | 'not_ready'; status: string | null }
  | { outcome: 'completed'; resultId: string; cefrLevel: string }
  | { outcome: 'withheld'; resultId: string }
  | { outcome: 'failed'; resultId: string; failureCode: string };

interface ClaimedActivitySlot {
  position: number;
  questionId: string;
  questionText: string;
  questionType: string | null;
  configurationVersionId: string;
  referenceAnswer: string | null;
  acceptedAnswerId: string | null;
  answerType: string | null;
  answerStatus: string | null;
  booleanValue: boolean | null;
}

interface ClaimedActivityContext {
  resultId: string;
  sessionId: string;
  processingRevision: number;
  rubricVersionId: string;
  aiConfigurationVersionId: string;
  unitVersionId: string;
  scenarioVersionId: string;
  configurationVersionId: string;
  scenarioTitle: string;
  scenarioContext: Record<string, unknown>;
  unitTitle: string;
  rubricApprovedAt: Date | null;
  synthetic: boolean;
  interactionStatus: string;
  endReason: string | null;
  speechEvidenceCount: number;
  slots: ClaimedActivitySlot[];
  criteria: RubricCriterionSpec[];
  hasDeletingRef: boolean;
  allRefsExpired: boolean;
}

async function claimActivityAssessmentJob(
  db: AppDb,
  sessionId: string,
  staleClaimMs: number = DEFAULT_ASSESSMENT_STALE_CLAIM_MS,
): Promise<
  | { kind: 'claimed'; context: ClaimedActivityContext }
  | {
      kind: 'skip';
      outcome: 'already_terminal' | 'not_ready';
      status: string | null;
    }
> {
  return db.transaction(async (tx) => {
    const rows = await tx.execute<{
      session_id: string;
      activity_type: string;
      interaction_status: string;
      scenario_version_id: string;
      unit_version_id: string;
      activity_configuration_version_id: string;
      ai_configuration_version_id: string;
      end_reason: string | null;
      synthetic: boolean;
      result_id: string;
      rubric_version_id: string;
      assessment_status: string;
      assessed_at: Date | null;
      processing_revision: number | string;
      updated_at: Date;
      claim_stale: boolean;
    }>(sql`
      SELECT ps.id AS session_id,
             ps.activity_type,
             ps.interaction_status,
             ps.end_reason,
             ps.synthetic,
             ps.unit_version_id,
             ps.scenario_version_id,
             ps.activity_configuration_version_id,
             ps.ai_configuration_version_id,
             ar.id AS result_id,
             ar.rubric_version_id,
             ar.status AS assessment_status,
             ar.assessed_at,
             ar.processing_revision,
             ar.updated_at,
             (ar.updated_at <= now() - (${staleClaimMs}::double precision * interval '1 millisecond')) AS claim_stale
        FROM app.practice_sessions ps
        JOIN app.assessment_results ar ON ar.session_id = ps.id
       WHERE ps.id = ${sessionId}
       FOR UPDATE
    `);

    const row = rows[0];
    if (!row || row.activity_type !== 'activity') {
      return { kind: 'skip', outcome: 'not_ready', status: null };
    }
    if (
      row.assessed_at !== null ||
      TERMINAL_ASSESSMENT_STATUSES.has(row.assessment_status)
    ) {
      return {
        kind: 'skip',
        outcome: 'already_terminal',
        status: row.assessment_status,
      };
    }
    if (row.interaction_status !== 'finished') {
      return {
        kind: 'skip',
        outcome: 'not_ready',
        status: row.assessment_status,
      };
    }
    if (row.assessment_status === 'processing' && !row.claim_stale) {
      // Another worker still owns a fresh claim; duplicate delivery must not
      // invalidate it. Stale claims are reclaimed after `staleClaimMs`.
      return {
        kind: 'skip',
        outcome: 'not_ready',
        status: row.assessment_status,
      };
    }

    const nextRevision = Number(row.processing_revision) + 1;
    await tx
      .update(assessmentResults)
      .set({
        status: 'processing',
        feedbackStatus: 'processing',
        processingRevision: nextRevision,
      })
      .where(
        and(
          eq(assessmentResults.id, row.result_id),
          isNull(assessmentResults.assessedAt),
        ),
      );

    const [scenarioVersion] = await tx
      .select({
        title: scenarioVersions.title,
        context: scenarioVersions.context,
      })
      .from(scenarioVersions)
      .where(eq(scenarioVersions.id, row.scenario_version_id))
      .limit(1);

    const [unitVersion] = await tx
      .select({ title: learningUnitVersions.title })
      .from(learningUnitVersions)
      .where(eq(learningUnitVersions.id, row.unit_version_id))
      .limit(1);

    const [rubricVersion] = await tx
      .select({
        approvedAt: rubricVersions.approvedAt,
      })
      .from(rubricVersions)
      .where(eq(rubricVersions.id, row.rubric_version_id))
      .limit(1);

    // Every selected question slot must belong to this session's pinned
    // published configuration version; accepted answers are the only ones
    // that count, missing/unanswered slots stay missing.
    const slotRows = await tx
      .select({
        position: activitySessionQuestions.position,
        questionId: activityQuestions.id,
        configurationVersionId: activitySessionQuestions.configurationVersionId,
        questionText: activityQuestions.questionText,
        questionType: activityQuestions.questionType,
        referenceAnswer: activityQuestions.referenceAnswer,
        acceptedAnswerId: activityAnswers.id,
        answerType: activityAnswers.answerType,
        answerStatus: activityAnswers.status,
        booleanValue: activityAnswers.booleanValue,
      })
      .from(activitySessionQuestions)
      .innerJoin(
        activityQuestions,
        and(
          eq(activityQuestions.id, activitySessionQuestions.questionId),
          eq(
            activityQuestions.configurationVersionId,
            activitySessionQuestions.configurationVersionId,
          ),
        ),
      )
      .leftJoin(
        activityAnswers,
        and(
          eq(activityAnswers.sessionQuestionId, activitySessionQuestions.id),
          eq(activityAnswers.status, 'accepted'),
        ),
      )
      .where(eq(activitySessionQuestions.sessionId, sessionId))
      .orderBy(asc(activitySessionQuestions.position));

    const criteriaRows = await tx
      .select({
        id: rubricCriteria.id,
        criterionKey: rubricCriteria.criterionKey,
        required: rubricCriteria.required,
        ratingMin: rubricCriteria.ratingMin,
        ratingMax: rubricCriteria.ratingMax,
        ratingStep: rubricCriteria.ratingStep,
        weight: rubricCriteria.weight,
      })
      .from(rubricCriteria)
      .where(eq(rubricCriteria.rubricVersionId, row.rubric_version_id))
      .orderBy(asc(rubricCriteria.position));

    const refRows = await tx
      .select({
        state: temporaryEvidenceRefs.state,
        expiresAt: temporaryEvidenceRefs.expiresAt,
      })
      .from(temporaryEvidenceRefs)
      .where(eq(temporaryEvidenceRefs.sessionId, sessionId));

    const nowMs = Date.now();
    const hasDeletingRef = refRows.some((r) => r.state === 'deleting');
    const allRefsExpired =
      refRows.length > 0 &&
      refRows.every((r) => r.expiresAt.getTime() <= nowMs);

    return {
      kind: 'claimed',
      context: {
        resultId: row.result_id,
        sessionId: row.session_id,
        processingRevision: nextRevision,
        rubricVersionId: row.rubric_version_id,
        aiConfigurationVersionId: row.ai_configuration_version_id,
        unitVersionId: row.unit_version_id,
        scenarioVersionId: row.scenario_version_id,
        configurationVersionId: row.activity_configuration_version_id,
        scenarioTitle: scenarioVersion?.title ?? '',
        scenarioContext: (scenarioVersion?.context ?? {}) as Record<
          string,
          unknown
        >,
        unitTitle: unitVersion?.title ?? '',
        rubricApprovedAt: rubricVersion?.approvedAt ?? null,
        synthetic: row.synthetic,
        interactionStatus: row.interaction_status,
        endReason: row.end_reason,
        speechEvidenceCount: 0,
        slots: slotRows,
        criteria: criteriaRows.map((c) => ({
          id: c.id,
          criterionKey: c.criterionKey,
          required: c.required,
          ratingMin: c.ratingMin ?? '1',
          ratingMax: c.ratingMax ?? '6',
          ratingStep: c.ratingStep ?? '1',
          weight: c.weight ?? '0',
        })),
        hasDeletingRef,
        allRefsExpired,
      },
    };
  });
}

/**
 * Commits a terminal withheld outcome without inventing a final score.
 * `scoreDetails` keeps separated comprehension and speaking evidence.
 */
async function markActivityAssessmentWithheld(
  db: AppDb,
  claimed: ClaimedActivityContext,
  result: MixedAnswerResult,
): Promise<boolean> {
  if (result.kind !== 'withheld') {
    throw new Error('Expected withheld mixed-answer result');
  }
  return db.transaction(async (tx) => {
    await tx.execute(
      sql`SELECT pg_advisory_xact_lock(${STATISTICS_ORDERING_LOCK_KEY})`,
    );
    const locked = await tx.execute<{
      assessed_at: Date | null;
      processing_revision: number | string;
    }>(sql`
      SELECT assessed_at, processing_revision
        FROM app.assessment_results
       WHERE id = ${claimed.resultId}
       FOR UPDATE
    `);
    const current = locked[0];
    if (
      !current ||
      current.assessed_at !== null ||
      Number(current.processing_revision) !== claimed.processingRevision
    ) {
      return false;
    }

    const now = new Date();
    await tx
      .update(assessmentResults)
      .set({
        status: 'withheld',
        finalScore: null,
        weightedMean: null,
        cefrLevel: null,
        feedbackStatus: 'not_applicable',
        feedback: null,
        feedbackLanguage: null,
        assessedAt: now,
        ...terminalAssessmentStatisticsRevision,
        feedbackAt: now,
        failureCode: null,
        scoreDetails: result.scoreDetails,
      })
      .where(eq(assessmentResults.id, claimed.resultId));

    return true;
  });
}

async function markActivityAssessmentFailed(
  db: AppDb,
  claimed: ClaimedActivityContext,
  failureCode: string,
): Promise<boolean> {
  return db.transaction(async (tx) => {
    await tx.execute(
      sql`SELECT pg_advisory_xact_lock(${STATISTICS_ORDERING_LOCK_KEY})`,
    );
    const locked = await tx.execute<{
      assessed_at: Date | null;
      processing_revision: number | string;
    }>(sql`
      SELECT assessed_at, processing_revision
        FROM app.assessment_results
       WHERE id = ${claimed.resultId}
       FOR UPDATE
    `);
    const current = locked[0];
    if (
      !current ||
      current.assessed_at !== null ||
      Number(current.processing_revision) !== claimed.processingRevision
    ) {
      return false;
    }
    const now = new Date();
    await tx
      .update(assessmentResults)
      .set({
        status: 'failed',
        finalScore: null,
        weightedMean: null,
        cefrLevel: null,
        feedbackStatus: 'failed',
        feedback: null,
        feedbackLanguage: null,
        assessedAt: now,
        ...terminalAssessmentStatisticsRevision,
        feedbackAt: now,
        failureCode,
      })
      .where(eq(assessmentResults.id, claimed.resultId));

    return true;
  });
}

function concatUint8Arrays(
  chunks: Uint8Array[],
  totalBytes: number,
): Uint8Array {
  const out = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

async function assessActivityAnswers(
  deps: AssessActivityDependencies,
  claimed: ClaimedActivityContext,
  evidence: SessionEvidenceSnapshot,
): Promise<NormalizedSpeechEvidence[]> {
  const results: NormalizedSpeechEvidence[] = [];
  const segmentByPos = new Map(
    evidence.segments.map((seg) => [seg.segmentNo, seg]),
  );
  let validSpeechEvidenceCount = 0;

  for (const slot of claimed.slots) {
    throwIfAborted(deps.signal);
    // Boolean answers never carry audio or pronunciation evidence.
    if (slot.answerType !== 'audio' || slot.acceptedAnswerId === null) continue;
    const segment = segmentByPos.get(slot.position);
    if (!segment) continue;

    const [existingValid] = await deps.db
      .select()
      .from(speechAssessments)
      .where(
        and(
          eq(speechAssessments.activityAnswerId, slot.acceptedAnswerId),
          eq(speechAssessments.segmentNo, segment.segmentNo),
          eq(speechAssessments.status, 'valid'),
        ),
      )
      .limit(1);
    throwIfAborted(deps.signal);

    const expectedSource = {
      kind: 'activity_answer' as const,
      activityAnswerId: slot.acceptedAnswerId,
    };

    if (existingValid) {
      validSpeechEvidenceCount += 1;
      results.push({
        sessionId: claimed.sessionId,
        aiConfigurationVersionId: existingValid.aiConfigurationVersionId,
        source: expectedSource,
        segmentNo: existingValid.segmentNo,
        status: 'valid',
        provider: 'azure',
        actualModel: existingValid.actualModel,
        locale: existingValid.locale,
        assessmentMode: existingValid.assessmentMode as
          'scripted' | 'unscripted',
        metrics: {
          accuracyScore: existingValid.accuracyScore,
          fluencyScore: existingValid.fluencyScore,
          completenessScore: existingValid.completenessScore,
          prosodyScore: existingValid.prosodyScore,
          pronunciationScore: existingValid.pronunciationScore,
          words: [],
        },
        audioDurationMs:
          existingValid.audioDurationMs !== null
            ? String(existingValid.audioDurationMs)
            : null,
        failureCode: null,
      });
      continue;
    }

    const requestKey = `speech:${claimed.sessionId}:ans:${slot.acceptedAnswerId}:rev:${claimed.processingRevision}:seg:${segment.segmentNo}`;
    const operationKey = requestKey;
    const startedAt = new Date();
    const pcmBytes = concatUint8Arrays(segment.pcmChunks, segment.byteSize);

    throwIfAborted(deps.signal);
    await assertProcessingPolicyAllowed(deps.db, claimed.sessionId);
    throwIfAborted(deps.signal);
    try {
      const callResult = await deps.speechAdapter.assessSegment({
        sessionId: claimed.sessionId,
        aiConfigurationVersionId: claimed.aiConfigurationVersionId,
        source: expectedSource,
        segmentNo: segment.segmentNo,
        startMs: segment.startMs,
        endMs: segment.endMs,
        sampleRateHz: segment.sampleRateHz,
        channels: segment.channels,
        pcmBytes,
        signal: deps.signal,
      });
      throwIfAborted(deps.signal);
      const endedAt = new Date(Math.max(Date.now(), startedAt.getTime()));

      const validation = validateSpeechEvidence(callResult.evidence, {
        sessionId: claimed.sessionId,
        aiConfigurationVersionId: claimed.aiConfigurationVersionId,
        segmentNo: segment.segmentNo,
        source: expectedSource,
      });

      if (!validation.ok) {
        await deps.db
          .insert(speechAssessments)
          .values({
            activityAnswerId: slot.acceptedAnswerId,
            aiConfigurationVersionId: claimed.aiConfigurationVersionId,
            segmentNo: segment.segmentNo,
            requestKey,
            status: 'technical_failed',
            provider: 'azure',
            actualModel: callResult.actualModel,
            locale: 'en-US',
            assessmentMode: 'unscripted',
            segmentStartMs: Math.max(0, Math.trunc(segment.startMs)),
            segmentEndMs: Math.max(
              Math.max(0, Math.trunc(segment.startMs)),
              Math.trunc(segment.endMs),
            ),
            failureCode: validation.code,
          })
          .onConflictDoNothing({ target: speechAssessments.requestKey });
        await deps.db
          .insert(aiUsageRecords)
          .values({
            sessionId: claimed.sessionId,
            aiConfigurationVersionId: claimed.aiConfigurationVersionId,
            operationKey,
            capability: 'speech_assessment',
            provider: recordedProvider('azure', callResult.providerKind),
            actualModel: callResult.actualModel,
            providerRequestId: callResult.providerRequestId,
            status: 'failed',
            startedAt,
            endedAt,
            usageMetrics: callResult.usageMetrics,
            failureCode: validation.code,
          })
          .onConflictDoNothing({ target: aiUsageRecords.operationKey });
        continue;
      }

      const ev = validation.evidence;
      const isTechnicalFailed = ev.status === 'technical_failed';
      await deps.db
        .insert(speechAssessments)
        .values({
          activityAnswerId: slot.acceptedAnswerId,
          aiConfigurationVersionId: claimed.aiConfigurationVersionId,
          segmentNo: ev.segmentNo,
          requestKey,
          status: ev.status,
          provider: ev.provider,
          actualModel: ev.actualModel,
          locale: ev.locale,
          assessmentMode: ev.assessmentMode,
          accuracyScore: isTechnicalFailed
            ? null
            : (ev.metrics?.accuracyScore ?? null),
          fluencyScore: isTechnicalFailed
            ? null
            : (ev.metrics?.fluencyScore ?? null),
          completenessScore: isTechnicalFailed
            ? null
            : (ev.metrics?.completenessScore ?? null),
          prosodyScore: isTechnicalFailed
            ? null
            : (ev.metrics?.prosodyScore ?? null),
          pronunciationScore: isTechnicalFailed
            ? null
            : (ev.metrics?.pronunciationScore ?? null),
          audioDurationMs:
            ev.audioDurationMs !== null ? Number(ev.audioDurationMs) : null,
          segmentStartMs: Math.max(0, Math.trunc(segment.startMs)),
          segmentEndMs: Math.max(
            Math.max(0, Math.trunc(segment.startMs)),
            Math.trunc(segment.endMs),
          ),
          metricsDetails: isTechnicalFailed
            ? null
            : { words: ev.metrics?.words ?? [] },
          failureCode: ev.status === 'valid' ? null : ev.failureCode,
        })
        .onConflictDoNothing({ target: speechAssessments.requestKey });

      await deps.db
        .insert(aiUsageRecords)
        .values({
          sessionId: claimed.sessionId,
          aiConfigurationVersionId: claimed.aiConfigurationVersionId,
          operationKey,
          capability: 'speech_assessment',
          provider: recordedProvider('azure', callResult.providerKind),
          actualModel: ev.actualModel ?? callResult.actualModel,
          providerRequestId: callResult.providerRequestId,
          status: isTechnicalFailed ? 'failed' : 'succeeded',
          startedAt,
          endedAt,
          usageMetrics: callResult.usageMetrics,
          failureCode: isTechnicalFailed
            ? (ev.failureCode ?? 'SPEECH_PROVIDER_ERROR')
            : null,
        })
        .onConflictDoNothing({ target: aiUsageRecords.operationKey });
      if (ev.status === 'valid') {
        validSpeechEvidenceCount += 1;
      }
      results.push(ev);
    } catch {
      throwIfAborted(deps.signal);
      const endedAt = new Date(Math.max(Date.now(), startedAt.getTime()));
      await deps.db
        .insert(speechAssessments)
        .values({
          activityAnswerId: slot.acceptedAnswerId,
          aiConfigurationVersionId: claimed.aiConfigurationVersionId,
          segmentNo: segment.segmentNo,
          requestKey,
          status: 'technical_failed',
          provider: 'azure',
          locale: 'en-US',
          assessmentMode: 'unscripted',
          segmentStartMs: Math.max(0, Math.trunc(segment.startMs)),
          segmentEndMs: Math.max(
            Math.max(0, Math.trunc(segment.startMs)),
            Math.trunc(segment.endMs),
          ),
          failureCode: 'SPEECH_PROVIDER_ERROR',
        })
        .onConflictDoNothing({ target: speechAssessments.requestKey });
      await deps.db
        .insert(aiUsageRecords)
        .values({
          sessionId: claimed.sessionId,
          aiConfigurationVersionId: claimed.aiConfigurationVersionId,
          operationKey,
          capability: 'speech_assessment',
          provider: effectiveCapabilityProvider('speech', 'azure'),
          status: 'failed',
          startedAt,
          endedAt,
          failureCode: 'SPEECH_PROVIDER_ERROR',
        })
        .onConflictDoNothing({ target: aiUsageRecords.operationKey });
    }
  }

  claimed.speechEvidenceCount = validSpeechEvidenceCount;
  return results;
}

async function runBoundedActivityEvaluation(
  deps: AssessActivityDependencies,
  claimed: ClaimedActivityContext,
  speechEvidence: NormalizedSpeechEvidence[],
): Promise<
  { ok: true; judgment: ProviderJudgment } | { ok: false; failureCode: string }
> {
  const speakingSlots = claimed.slots.filter(
    (slot) => slot.answerType === 'audio' && slot.acceptedAnswerId !== null,
  );
  const syntheticTimeline: TimelineEntry[] = speakingSlots.flatMap((slot) => [
    {
      turnNo: slot.position * 2 - 1,
      speaker: 'guest' as const,
      text: slot.questionText,
      startedAtMs: (slot.position - 1) * 1000,
      endedAtMs: (slot.position - 1) * 1000 + 500,
    },
    {
      turnNo: slot.position * 2,
      speaker: 'student' as const,
      text: `[ACTIVITY ANSWER SLOT ${slot.position}]`,
      startedAtMs: (slot.position - 1) * 1000 + 500,
      endedAtMs: slot.position * 1000,
    },
  ]);

  const maxAttempts = Math.min(
    EVALUATOR_MAX_ATTEMPTS,
    1 + Math.max(0, Math.floor(deps.maxEvaluatorRetries ?? 2)),
  );
  const clock = deps.now ?? (() => Date.now());
  const result = await runEvaluatorAttempts<ProviderJudgment>({
    maxAttempts,
    operationDeadlineMs: deps.evaluatorOperationDeadlineMs,
    now: deps.now,
    sleep: deps.sleep,
    signal: deps.signal,
    attempt: async ({ attempt, deadlineAtMs }) => {
      throwIfAborted(deps.signal);
      const operationKey = `eval:${claimed.sessionId}:rev:${claimed.processingRevision}:attempt:${attempt}`;
      const startedAtMs = clock();
      const startedAt = new Date(startedAtMs);

      await assertProcessingPolicyAllowed(deps.db, claimed.sessionId);
      throwIfAborted(deps.signal);
      let callResult: EvaluatorCallResult;
      try {
        callResult = await deps.evaluatorAdapter.evaluate(
          {
            sessionId: claimed.sessionId,
            rubricVersionId: claimed.rubricVersionId,
            aiConfigurationVersionId: claimed.aiConfigurationVersionId,
            scenarioTitle: claimed.scenarioTitle,
            scenarioContext: claimed.scenarioContext,
            studentRole: 'student',
            meaning: 'Five-question spoken Catch the Point assessment',
            rules: [],
            objectiveOutcomes: null,
            timeline: syntheticTimeline,
            speechEvidence,
            criteria: claimed.criteria,
            signal: deps.signal,
          },
          { signal: deps.signal, deadlineAtMs },
        );
      } catch (error) {
        throwIfAborted(deps.signal);
        const endedAt = new Date(Math.max(clock(), startedAtMs));
        const classified = classifyEvaluatorFailure(error);
        const failureCode = 'EVALUATOR_PROVIDER_ERROR';
        await deps.db
          .insert(aiUsageRecords)
          .values({
            sessionId: claimed.sessionId,
            aiConfigurationVersionId: claimed.aiConfigurationVersionId,
            operationKey,
            capability: 'evaluator',
            provider: effectiveCapabilityProvider('evaluator', 'google'),
            status: 'failed',
            startedAt,
            endedAt,
            failureCode,
          })
          .onConflictDoNothing({ target: aiUsageRecords.operationKey });
        throwIfAborted(deps.signal);
        return {
          ok: false,
          failure: {
            failureClass: classified.failureClass,
            failureCode,
            ...(classified.retryAfterMs === undefined
              ? {}
              : { retryAfterMs: classified.retryAfterMs }),
          },
        };
      }

      throwIfAborted(deps.signal);
      const endedAt = new Date(Math.max(clock(), startedAtMs));
      const validation = validateProviderJudgment(callResult.rawJudgment, {
        sessionId: claimed.sessionId,
        rubricVersionId: claimed.rubricVersionId,
        aiConfigurationVersionId: claimed.aiConfigurationVersionId,
        criteria: claimed.criteria,
      });

      if (!validation.ok) {
        await deps.db
          .insert(aiUsageRecords)
          .values({
            sessionId: claimed.sessionId,
            aiConfigurationVersionId: claimed.aiConfigurationVersionId,
            operationKey,
            capability: 'evaluator',
            provider: recordedProvider('google', callResult.providerKind),
            actualModel: callResult.actualModel,
            providerRequestId: callResult.providerRequestId,
            status: 'failed',
            startedAt,
            endedAt,
            usageMetrics: callResult.usageMetrics,
            failureCode: validation.code,
          })
          .onConflictDoNothing({ target: aiUsageRecords.operationKey });
        throwIfAborted(deps.signal);
        return {
          ok: false,
          failure: {
            failureClass: 'malformed',
            failureCode: validation.code,
          },
        };
      }

      await deps.db
        .insert(aiUsageRecords)
        .values({
          sessionId: claimed.sessionId,
          aiConfigurationVersionId: claimed.aiConfigurationVersionId,
          operationKey,
          capability: 'evaluator',
          provider: recordedProvider('google', callResult.providerKind),
          actualModel: callResult.actualModel,
          providerRequestId: callResult.providerRequestId,
          status: 'succeeded',
          startedAt,
          endedAt,
          usageMetrics: callResult.usageMetrics,
          failureCode: null,
        })
        .onConflictDoNothing({ target: aiUsageRecords.operationKey });
      throwIfAborted(deps.signal);
      return { ok: true, value: validation.judgment };
    },
  });

  if (result.ok) return { ok: true, judgment: result.value };
  return { ok: false, failureCode: result.failureCode };
}

export async function processAssessActivityJob(
  deps: AssessActivityDependencies,
  payload: { sessionId: string },
): Promise<AssessActivityOutcome> {
  const logger = getLogger().child({
    component: 'assess-activity-worker',
    sessionId: payload.sessionId,
  });

  throwIfAborted(deps.signal);
  const staleClaimMs = deps.staleClaimMs ?? DEFAULT_ASSESSMENT_STALE_CLAIM_MS;
  const claim = await claimActivityAssessmentJob(
    deps.db,
    payload.sessionId,
    staleClaimMs,
  );
  if (claim.kind === 'skip') {
    return { outcome: claim.outcome, status: claim.status };
  }

  const claimed = claim.context;
  let shouldPurgeEvidence = false;
  const enqueueStatistics = async (): Promise<void> => {
    if (!deps.boss) return;
    try {
      await enqueueRecomputeStatistics(deps.boss, {
        sessionId: claimed.sessionId,
      });
    } catch (error) {
      // The terminal assessment is durable. Reconciliation re-enqueues a
      // statistics recomputation when the stored aggregate lags behind it.
      logger.warn(
        {
          err: error instanceof Error ? error.message : String(error),
        },
        'Statistics recompute enqueue failed; reconciliation will retry',
      );
    }
  };
  const claimHeartbeatMs = Math.max(1000, Math.floor(staleClaimMs / 3));
  const claimHeartbeat = setInterval(() => {
    void deps.db
      .execute(
        sql`
        UPDATE app.assessment_results
           SET updated_at = now()
         WHERE id = ${claimed.resultId}
           AND processing_revision = ${claimed.processingRevision}
           AND status = 'processing'
           AND assessed_at IS NULL
      `,
      )
      .catch((error: unknown) => {
        logger.warn(
          {
            sessionId: claimed.sessionId,
            err: error instanceof Error ? error.message : String(error),
          },
          'Activity claim heartbeat failed',
        );
      });
  }, claimHeartbeatMs);
  claimHeartbeat.unref?.();

  try {
    throwIfAborted(deps.signal);
    const processingPolicy = await checkProcessingPolicy(
      deps.db,
      claimed.sessionId,
    );
    if (!processingPolicy.allowed) {
      const marked = await markAssessmentWithheldByPolicy(
        deps.db,
        claimed,
        processingPolicy.withholdReason,
      );
      if (!marked) {
        logger.warn(
          {
            reason: 'STALE_CLAIM',
            withholdReason: processingPolicy.withholdReason,
          },
          'Stale worker did not own the assessment outcome',
        );
        return { outcome: 'already_terminal', status: null };
      }
      shouldPurgeEvidence = true;
      await enqueueStatistics();
      logger.info(
        {
          withholdReason: processingPolicy.withholdReason,
          withheldPolicy: 'evidence-policy-v1',
        },
        'Activity assessment withheld by policy before processing',
      );
      return { outcome: 'withheld', resultId: claimed.resultId };
    }

    if (claimed.criteria.length === 0) {
      const marked = await markActivityAssessmentFailed(
        deps.db,
        claimed,
        'RUBRIC_CRITERIA_MISSING',
      );
      if (!marked) {
        logger.warn(
          { reason: 'STALE_CLAIM', failureCode: 'RUBRIC_CRITERIA_MISSING' },
          'Stale worker did not own the assessment outcome',
        );
        return { outcome: 'already_terminal', status: null };
      }
      shouldPurgeEvidence = true;
      return {
        outcome: 'failed',
        resultId: claimed.resultId,
        failureCode: 'RUBRIC_CRITERIA_MISSING',
      };
    }

    const spokenSlots = claimed.slots.filter(
      (slot) => slot.answerType === 'audio' && slot.acceptedAnswerId !== null,
    );
    const hasBooleanAnswer = claimed.slots.some(
      (slot) =>
        slot.answerType === 'boolean' && slot.answerStatus === 'accepted',
    );

    if (hasBooleanAnswer) {
      // Mixed answers are processed independently: Boolean slots carry
      // comprehension evidence only, never speech evidence.
      const slotInputs: ComprehensionSlotInput[] = claimed.slots.map(
        (slot) => ({
          position: slot.position,
          questionId: slot.questionId,
          questionType: slot.questionType,
          configurationVersionId: slot.configurationVersionId,
          referenceAnswer: slot.referenceAnswer,
          answerType: slot.answerType ?? 'audio',
          status: slot.answerStatus ?? 'pending',
          booleanValue: slot.booleanValue,
        }),
      );
      // Collect speaking evidence for accepted audio slots before the policy
      // evaluation so the speaking/comprehension separation reflects real
      // evidence. Boolean slots are never passed to the speech adapter.
      if (spokenSlots.length > 0) {
        const evidence = await deps.evidenceStore.loadSessionEvidence(
          claimed.sessionId,
        );
        throwIfAborted(deps.signal);
        const nowMs = Date.now();
        const evidenceMissingOrExpired =
          claimed.hasDeletingRef ||
          claimed.allRefsExpired ||
          evidence === null ||
          evidence.expiresAt.getTime() <= nowMs ||
          evidence.segments.length < spokenSlots.length;
        if (!evidenceMissingOrExpired && evidence) {
          await assessActivityAnswers(deps, claimed, evidence);
          throwIfAborted(deps.signal);
        }
      }
      const provenance = await resolveSyntheticProvenance(deps.db, {
        activityType: 'activity',
        unitVersionId: claimed.unitVersionId,
        scenarioVersionId: claimed.scenarioVersionId,
        configurationVersionId: claimed.configurationVersionId,
        aiConfigurationVersionId: claimed.aiConfigurationVersionId,
        rubricVersionId: claimed.rubricVersionId,
      });
      throwIfAborted(deps.signal);
      const finalResult = evaluateMixedAnswerAssessment({
        synthetic: claimed.synthetic,
        policyCheck: { provenance, rubricApprovedAt: claimed.rubricApprovedAt },
        interactionStatus: claimed.interactionStatus,
        endReason: claimed.endReason,
        slots: slotInputs,
        speechEvidenceCount: claimed.speechEvidenceCount,
      });
      const postProcessingPolicy = await checkProcessingPolicy(
        deps.db,
        claimed.sessionId,
      );
      if (!postProcessingPolicy.allowed) {
        const marked = await markAssessmentWithheldByPolicy(
          deps.db,
          claimed,
          postProcessingPolicy.withholdReason,
        );
        if (!marked) {
          return { outcome: 'already_terminal', status: null };
        }
        shouldPurgeEvidence = true;
        await enqueueStatistics();
        logger.info(
          {
            withholdReason: postProcessingPolicy.withholdReason,
            withheldPolicy: 'evidence-policy-v1',
          },
          'Activity assessment withheld by policy before commit',
        );
        return { outcome: 'withheld', resultId: claimed.resultId };
      }
      if (finalResult.kind === 'withheld') {
        throwIfAborted(deps.signal);
        const marked = await markActivityAssessmentWithheld(
          deps.db,
          claimed,
          finalResult,
        );
        if (!marked) {
          return { outcome: 'already_terminal', status: null };
        }
        // Withheld is terminal: purge temporary evidence and refresh
        // statistics just like other terminal outcomes.
        shouldPurgeEvidence = true;
        await enqueueStatistics();
        logger.info(
          { reason: finalResult.reason },
          'Mixed-answer activity assessment withheld',
        );
        return { outcome: 'withheld', resultId: claimed.resultId };
      }

      throwIfAborted(deps.signal);
      const mixedOutcome = await deps.db.transaction(async (tx) => {
        throwIfAborted(deps.signal);
        await tx.execute(
          sql`SELECT pg_advisory_xact_lock(${STATISTICS_ORDERING_LOCK_KEY})`,
        );
        const locked = await tx.execute<{
          assessed_at: Date | null;
          processing_revision: number | string;
        }>(sql`
          SELECT assessed_at, processing_revision
            FROM app.assessment_results
           WHERE id = ${claimed.resultId}
           FOR UPDATE
        `);
        const current = locked[0];
        if (
          !current ||
          current.assessed_at !== null ||
          Number(current.processing_revision) !== claimed.processingRevision
        ) {
          return { kind: 'stale' as const };
        }
        throwIfAborted(deps.signal);
        const policy = await resolveSessionEvidencePolicy(
          tx,
          claimed.sessionId,
        );
        const withholdReason = policy?.decision.processing.allowed
          ? null
          : (policy?.decision.processing.withholdReason ??
            'provenance_unverified');
        if (withholdReason) {
          const now = new Date();
          await tx
            .update(assessmentResults)
            .set({
              status: 'withheld',
              finalScore: null,
              weightedMean: null,
              cefrLevel: null,
              feedbackStatus: 'not_applicable',
              feedback: null,
              feedbackLanguage: null,
              assessedAt: now,
              ...terminalAssessmentStatisticsRevision,
              feedbackAt: now,
              failureCode: null,
              scoreDetails: {
                withheldReason: withholdReason,
                withheldPolicy: 'evidence-policy-v1',
              },
            })
            .where(eq(assessmentResults.id, claimed.resultId));
          return { kind: 'withheld' as const, reason: withholdReason };
        }
        const now = new Date();
        await tx
          .update(assessmentResults)
          .set({
            status: 'completed',
            finalScore: finalResult.finalScore,
            weightedMean: finalResult.weightedMean,
            cefrLevel: null,
            feedbackStatus: 'not_applicable',
            feedback: null,
            feedbackLanguage: null,
            assessedAt: now,
            ...terminalAssessmentStatisticsRevision,
            feedbackAt: now,
            scoreDetails: finalResult.scoreDetails,
            failureCode: null,
          })
          .where(eq(assessmentResults.id, claimed.resultId));
        return { kind: 'committed' as const };
      });

      if (mixedOutcome.kind === 'stale') {
        return { outcome: 'already_terminal', status: null };
      }
      shouldPurgeEvidence = true;
      await enqueueStatistics();
      if (mixedOutcome.kind === 'withheld') {
        logger.info(
          {
            withholdReason: mixedOutcome.reason,
            withheldPolicy: 'evidence-policy-v1',
          },
          'Activity mixed-answer assessment withheld by policy at commit',
        );
        return { outcome: 'withheld', resultId: claimed.resultId };
      }
      logger.info(
        { policyId: finalResult.scoreDetails.policyId },
        'Synthetic-only provisional mixed-answer assessment committed',
      );
      return {
        outcome: 'completed',
        resultId: claimed.resultId,
        cefrLevel: '',
      };
    }

    const evidence = await deps.evidenceStore.loadSessionEvidence(
      claimed.sessionId,
    );
    throwIfAborted(deps.signal);
    const nowMs = Date.now();
    const evidenceMissingOrExpired =
      claimed.hasDeletingRef ||
      claimed.allRefsExpired ||
      evidence === null ||
      evidence.expiresAt.getTime() <= nowMs ||
      evidence.segments.length < 5;

    if (evidenceMissingOrExpired || !evidence) {
      throwIfAborted(deps.signal);
      const marked = await markActivityAssessmentFailed(
        deps.db,
        claimed,
        'EVIDENCE_EXPIRED',
      );
      if (!marked) {
        logger.warn(
          { reason: 'STALE_CLAIM', failureCode: 'EVIDENCE_EXPIRED' },
          'Stale worker did not own the assessment outcome',
        );
        return { outcome: 'already_terminal', status: null };
      }
      shouldPurgeEvidence = true;
      logger.warn({ reason: 'EVIDENCE_EXPIRED' }, 'Activity assessment failed');
      return {
        outcome: 'failed',
        resultId: claimed.resultId,
        failureCode: 'EVIDENCE_EXPIRED',
      };
    }

    const speechEvidence = await assessActivityAnswers(deps, claimed, evidence);
    throwIfAborted(deps.signal);
    const evaluation = await runBoundedActivityEvaluation(
      deps,
      claimed,
      speechEvidence,
    );
    throwIfAborted(deps.signal);

    if (!evaluation.ok) {
      throwIfAborted(deps.signal);
      const marked = await markActivityAssessmentFailed(
        deps.db,
        claimed,
        evaluation.failureCode,
      );
      if (!marked) {
        logger.warn(
          { reason: 'STALE_CLAIM', failureCode: evaluation.failureCode },
          'Stale worker did not own the assessment outcome',
        );
        return { outcome: 'already_terminal', status: null };
      }
      shouldPurgeEvidence = true;
      logger.warn(
        { failureCode: evaluation.failureCode },
        'Activity assessment failed after bounded retries',
      );
      return {
        outcome: 'failed',
        resultId: claimed.resultId,
        failureCode: evaluation.failureCode,
      };
    }

    const judgment = enforceSpeechPronunciationPolicy(
      evaluation.judgment,
      claimed.criteria,
      speechEvidence,
    );
    const scoreOutcome = computeConversationScore(
      claimed.criteria,
      judgment.judgments,
    );
    const feedbackText =
      judgment.feedback !== null && judgment.feedback.trim().length > 0
        ? judgment.feedback
        : null;

    throwIfAborted(deps.signal);
    const commitOutcome = await deps.db.transaction(async (tx) => {
      throwIfAborted(deps.signal);
      await tx.execute(
        sql`SELECT pg_advisory_xact_lock(${STATISTICS_ORDERING_LOCK_KEY})`,
      );
      const locked = await tx.execute<{
        assessed_at: Date | null;
        processing_revision: number | string;
      }>(sql`
        SELECT assessed_at, processing_revision
          FROM app.assessment_results
         WHERE id = ${claimed.resultId}
         FOR UPDATE
      `);
      const current = locked[0];
      if (
        !current ||
        current.assessed_at !== null ||
        Number(current.processing_revision) !== claimed.processingRevision
      ) {
        return { kind: 'stale' as const };
      }

      throwIfAborted(deps.signal);
      const policy = await resolveSessionEvidencePolicy(tx, claimed.sessionId);
      const withholdReason = policy?.decision.processing.allowed
        ? null
        : (policy?.decision.processing.withholdReason ??
          'provenance_unverified');
      if (withholdReason) {
        const now = new Date();
        await tx
          .update(assessmentResults)
          .set({
            status: 'withheld',
            finalScore: null,
            weightedMean: null,
            cefrLevel: null,
            feedbackStatus: 'not_applicable',
            feedback: null,
            feedbackLanguage: null,
            assessedAt: now,
            ...terminalAssessmentStatisticsRevision,
            feedbackAt: now,
            failureCode: null,
            scoreDetails: {
              withheldReason: withholdReason,
              withheldPolicy: 'evidence-policy-v1',
            },
          })
          .where(eq(assessmentResults.id, claimed.resultId));
        return { kind: 'withheld' as const, reason: withholdReason };
      }

      await tx.insert(assessmentDimensionResults).values(
        scoreOutcome.dimensionScores.map((dim) => ({
          resultId: claimed.resultId,
          rubricVersionId: claimed.rubricVersionId,
          criterionId: dim.criterionId,
          evidenceStatus: dim.evidenceStatus,
          rating: dim.rating,
          weightedScore: dim.weightedScore,
          feedback: dim.feedback,
          evidenceDetails: { supportingReferences: dim.supportingReferences },
        })),
      );

      const now = new Date();
      await tx
        .update(assessmentResults)
        .set({
          status: scoreOutcome.status,
          finalScore: scoreOutcome.finalScore,
          weightedMean: scoreOutcome.weightedMean,
          cefrLevel: scoreOutcome.cefrLevel,
          feedbackStatus:
            feedbackText !== null ? 'completed' : 'not_applicable',
          feedback: feedbackText,
          feedbackLanguage: feedbackText !== null ? 'en' : null,
          assessedAt: now,
          ...terminalAssessmentStatisticsRevision,
          feedbackAt: now,
          scoreDetails: {
            formulaKey: 'cefr-weighted-v1',
            exactRational: scoreOutcome.exactRational,
          },
          failureCode: null,
        })
        .where(eq(assessmentResults.id, claimed.resultId));

      return { kind: 'committed' as const };
    });

    if (commitOutcome.kind === 'stale') {
      return { outcome: 'already_terminal', status: null };
    }

    shouldPurgeEvidence = true;

    await enqueueStatistics();

    if (commitOutcome.kind === 'withheld') {
      logger.info(
        {
          withholdReason: commitOutcome.reason,
          withheldPolicy: 'evidence-policy-v1',
        },
        'Activity assessment withheld by policy at commit',
      );
      return { outcome: 'withheld', resultId: claimed.resultId };
    }

    logger.info(
      {
        status: scoreOutcome.status,
        cefrLevel: scoreOutcome.cefrLevel,
      },
      'Activity assessment committed',
    );

    if (scoreOutcome.status === 'withheld') {
      return { outcome: 'withheld', resultId: claimed.resultId };
    }
    return {
      outcome: 'completed',
      resultId: claimed.resultId,
      cefrLevel: scoreOutcome.cefrLevel,
    };
  } catch (error) {
    clearInterval(claimHeartbeat);
    if (error instanceof ProcessingPolicyRevokedError) {
      const marked = await markAssessmentWithheldByPolicy(
        deps.db,
        claimed,
        error.withholdReason,
      );
      if (!marked) {
        logger.warn(
          { reason: 'STALE_CLAIM', withholdReason: error.withholdReason },
          'Stale worker did not own the assessment outcome',
        );
        return { outcome: 'already_terminal', status: null };
      }
      shouldPurgeEvidence = true;
      await enqueueStatistics();
      logger.info(
        {
          withholdReason: error.withholdReason,
          withheldPolicy: 'evidence-policy-v1',
        },
        'Activity assessment withheld by policy before provider call',
      );
      return { outcome: 'withheld', resultId: claimed.resultId };
    }
    try {
      await deps.db
        .update(assessmentResults)
        .set({ status: 'pending', feedbackStatus: 'pending' })
        .where(
          and(
            eq(assessmentResults.id, claimed.resultId),
            eq(
              assessmentResults.processingRevision,
              claimed.processingRevision,
            ),
            isNull(assessmentResults.assessedAt),
          ),
        );
    } catch (releaseError) {
      logger.warn(
        {
          err:
            releaseError instanceof Error
              ? releaseError.message
              : String(releaseError),
        },
        'Failed to release activity assessment claim after worker error',
      );
    }
    throw error;
  } finally {
    clearInterval(claimHeartbeat);
    if (shouldPurgeEvidence) {
      await purgeSessionEvidence(
        deps.db,
        deps.evidenceStore,
        claimed.sessionId,
      );
    }
  }
}
