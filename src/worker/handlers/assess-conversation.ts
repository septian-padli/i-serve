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
import type {
  ConversationEvaluatorAdapter,
  EvaluatorCallResult,
} from '../../infrastructure/ai/evaluator/types';
import {
  classifyEvaluatorFailure,
  EVALUATOR_MAX_ATTEMPTS,
  runEvaluatorAttempts,
} from '../../infrastructure/ai/evaluator/retry-policy';
import type {
  SpeechAssessmentAdapter,
  SpeechAssessmentCallResult,
} from '../../infrastructure/ai/speech/types';
import {
  and,
  asc,
  eq,
  isNull,
  sql,
  aiUsageRecords,
  assessmentDimensionResults,
  assessmentResults,
  conversationConfigurations,
  conversationSessions,
  rubricCriteria,
  scenarioVersions,
  speechAssessments,
  temporaryEvidenceRefs,
  type DatabaseClient,
} from '../../infrastructure/database/client';
import type {
  SessionEvidenceSnapshot,
  TemporaryEvidenceStore,
} from '../../infrastructure/evidence/types';
import { getLogger } from '../../infrastructure/observability/logger';
import { enqueueRecomputeStatistics } from '../../infrastructure/queue/boss';
import {
  effectiveCapabilityProvider,
  recordedProvider,
} from '../../infrastructure/ai/provider-identity';
import {
  STATISTICS_ORDERING_LOCK_KEY,
  terminalAssessmentStatisticsRevision,
} from '../../features/statistics/statistics-service';
import { purgeSessionEvidence } from './cleanup-evidence';
import {
  assertProcessingPolicyAllowed,
  checkProcessingPolicy,
  markAssessmentWithheldByPolicy,
  ProcessingPolicyRevokedError,
} from './assessment-policy';
import { resolveSessionEvidencePolicy } from '../../features/policy/evidence-policy';

type AppDb = DatabaseClient['db'];

const TERMINAL_ASSESSMENT_STATUSES = new Set([
  'completed',
  'withheld',
  'failed',
  'not_applicable',
]);

export interface AssessConversationDependencies {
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

export const DEFAULT_ASSESSMENT_STALE_CLAIM_MS = 5 * 60_000;

export type AssessConversationOutcome =
  | { outcome: 'already_terminal' | 'not_ready'; status: string | null }
  | { outcome: 'completed'; resultId: string; cefrLevel: string }
  | { outcome: 'withheld'; resultId: string }
  | { outcome: 'failed'; resultId: string; failureCode: string };

interface ClaimedSessionContext {
  resultId: string;
  sessionId: string;
  processingRevision: number;
  rubricVersionId: string;
  aiConfigurationVersionId: string;
  scenarioTitle: string;
  scenarioContext: Record<string, unknown>;
  studentRole: string;
  meaning: string | null;
  rules: Array<{ key: string; text: string }>;
  objectiveOutcomes: Record<string, unknown> | null;
  criteria: RubricCriterionSpec[];
  hasDeletingRef: boolean;
  allRefsExpired: boolean;
}

async function claimAssessmentJob(
  db: AppDb,
  sessionId: string,
  staleClaimMs: number = DEFAULT_ASSESSMENT_STALE_CLAIM_MS,
): Promise<
  | { kind: 'claimed'; context: ClaimedSessionContext }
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
      activity_configuration_version_id: string;
      ai_configuration_version_id: string;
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
    if (!row || row.activity_type !== 'conversation') {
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

    const [convConfig] = await tx
      .select({
        studentRole: conversationConfigurations.studentRole,
        meaning: conversationConfigurations.meaning,
        rules: conversationConfigurations.rules,
      })
      .from(conversationConfigurations)
      .where(
        eq(
          conversationConfigurations.configurationVersionId,
          row.activity_configuration_version_id,
        ),
      )
      .limit(1);

    const [convSession] = await tx
      .select({ objectiveOutcomes: conversationSessions.objectiveOutcomes })
      .from(conversationSessions)
      .where(eq(conversationSessions.sessionId, sessionId))
      .limit(1);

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
        scenarioTitle: scenarioVersion?.title ?? '',
        scenarioContext: (scenarioVersion?.context ?? {}) as Record<
          string,
          unknown
        >,
        studentRole: convConfig?.studentRole ?? 'student',
        meaning: convConfig?.meaning ?? null,
        rules: (convConfig?.rules ?? []) as Array<{
          key: string;
          text: string;
        }>,
        objectiveOutcomes: (convSession?.objectiveOutcomes ?? null) as Record<
          string,
          unknown
        > | null,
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

async function markAssessmentFailed(
  db: AppDb,
  claimed: ClaimedSessionContext,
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
        assessedAt: sql`now()`,
        ...terminalAssessmentStatisticsRevision,
        feedbackAt: sql`now()`,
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

async function assessSpeechSegments(
  deps: AssessConversationDependencies,
  claimed: ClaimedSessionContext,
  evidence: SessionEvidenceSnapshot,
): Promise<NormalizedSpeechEvidence[]> {
  const results: NormalizedSpeechEvidence[] = [];

  for (const segment of evidence.segments) {
    throwIfAborted(deps.signal);
    const [existingValid] = await deps.db
      .select()
      .from(speechAssessments)
      .where(
        and(
          eq(speechAssessments.conversationSessionId, claimed.sessionId),
          eq(speechAssessments.segmentNo, segment.segmentNo),
          eq(speechAssessments.status, 'valid'),
        ),
      )
      .limit(1);
    throwIfAborted(deps.signal);

    if (existingValid && existingValid.pronunciationScore !== null) {
      results.push({
        sessionId: claimed.sessionId,
        aiConfigurationVersionId: existingValid.aiConfigurationVersionId,
        source: {
          kind: 'conversation',
          conversationSessionId: claimed.sessionId,
        },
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
    if (existingValid) {
      // A cached valid row with no pronunciation score cannot support the
      // pronunciation criterion; release the partial-valid slot so a fresh
      // provider assessment can supply the missing evidence.
      await deps.db
        .update(speechAssessments)
        .set({
          status: 'insufficient',
          failureCode: 'INSUFFICIENT_SPEECH',
        })
        .where(eq(speechAssessments.id, existingValid.id));
    }

    const requestKey = `speech:${claimed.sessionId}:rev:${claimed.processingRevision}:seg:${segment.segmentNo}`;
    const operationKey = requestKey;
    const startedAt = new Date();
    const pcmBytes = concatUint8Arrays(segment.pcmChunks, segment.byteSize);

    throwIfAborted(deps.signal);
    await assertProcessingPolicyAllowed(deps.db, claimed.sessionId);
    throwIfAborted(deps.signal);
    let callResult: SpeechAssessmentCallResult;
    try {
      callResult = await deps.speechAdapter.assessSegment({
        sessionId: claimed.sessionId,
        aiConfigurationVersionId: claimed.aiConfigurationVersionId,
        segmentNo: segment.segmentNo,
        startMs: segment.startMs,
        endMs: segment.endMs,
        sampleRateHz: segment.sampleRateHz,
        channels: segment.channels,
        pcmBytes,
        signal: deps.signal,
      });
      throwIfAborted(deps.signal);
    } catch {
      throwIfAborted(deps.signal);
      const endedAt = new Date(Math.max(Date.now(), startedAt.getTime()));
      await deps.db
        .insert(speechAssessments)
        .values({
          conversationSessionId: claimed.sessionId,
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
      continue;
    }
    const endedAt = new Date(Math.max(Date.now(), startedAt.getTime()));

    const validation = validateSpeechEvidence(callResult.evidence, {
      sessionId: claimed.sessionId,
      aiConfigurationVersionId: claimed.aiConfigurationVersionId,
      segmentNo: segment.segmentNo,
    });

    if (!validation.ok) {
      await deps.db
        .insert(speechAssessments)
        .values({
          conversationSessionId: claimed.sessionId,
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
        conversationSessionId: claimed.sessionId,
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

    results.push(ev);
  }

  return results;
}

async function runBoundedEvaluation(
  deps: AssessConversationDependencies,
  claimed: ClaimedSessionContext,
  evidence: SessionEvidenceSnapshot,
  speechEvidence: NormalizedSpeechEvidence[],
): Promise<
  { ok: true; judgment: ProviderJudgment } | { ok: false; failureCode: string }
> {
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
            studentRole: claimed.studentRole,
            meaning: claimed.meaning,
            rules: claimed.rules,
            objectiveOutcomes: claimed.objectiveOutcomes,
            timeline: evidence.timeline,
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

export async function processAssessConversationJob(
  deps: AssessConversationDependencies,
  payload: { sessionId: string },
): Promise<AssessConversationOutcome> {
  const logger = getLogger().child({
    component: 'assess-conversation-worker',
    sessionId: payload.sessionId,
  });

  throwIfAborted(deps.signal);
  const staleClaimMs = deps.staleClaimMs ?? DEFAULT_ASSESSMENT_STALE_CLAIM_MS;
  const claim = await claimAssessmentJob(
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
          'Conversation claim heartbeat failed',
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
        'Conversation assessment withheld by policy before processing',
      );
      return { outcome: 'withheld', resultId: claimed.resultId };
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
      (evidence.segments.length === 0 && evidence.timeline.length === 0);

    if (evidenceMissingOrExpired || !evidence) {
      const marked = await markAssessmentFailed(
        deps.db,
        claimed,
        'EVIDENCE_EXPIRED',
      );
      if (!marked) {
        logger.warn(
          { reason: 'STALE_CLAIM' },
          'Stale worker did not own the assessment outcome',
        );
        return { outcome: 'already_terminal', status: null };
      }
      shouldPurgeEvidence = true;
      await enqueueStatistics();
      logger.warn({ reason: 'EVIDENCE_EXPIRED' }, 'Assessment failed safely');
      return {
        outcome: 'failed',
        resultId: claimed.resultId,
        failureCode: 'EVIDENCE_EXPIRED',
      };
    }

    const speechEvidence = await assessSpeechSegments(deps, claimed, evidence);
    throwIfAborted(deps.signal);
    const evaluation = await runBoundedEvaluation(
      deps,
      claimed,
      evidence,
      speechEvidence,
    );
    throwIfAborted(deps.signal);

    if (!evaluation.ok) {
      const marked = await markAssessmentFailed(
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
      await enqueueStatistics();
      logger.warn(
        { failureCode: evaluation.failureCode },
        'Assessment failed after bounded retries',
      );
      return {
        outcome: 'failed',
        resultId: claimed.resultId,
        failureCode: evaluation.failureCode,
      };
    }

    throwIfAborted(deps.signal);
    const judgment = enforceSpeechPronunciationPolicy(
      evaluation.judgment,
      claimed.criteria,
      speechEvidence,
    );
    let scoreOutcome: ReturnType<typeof computeConversationScore>;
    try {
      scoreOutcome = computeConversationScore(
        claimed.criteria,
        judgment.judgments,
      );
    } catch (error) {
      logger.warn(
        {
          failureCode: 'ASSESSMENT_SCORING_FAILED',
          err: error instanceof Error ? error.message : String(error),
        },
        'Conversation scoring failed',
      );
      const marked = await markAssessmentFailed(
        deps.db,
        claimed,
        'ASSESSMENT_SCORING_FAILED',
      );
      if (!marked) {
        logger.warn(
          { reason: 'STALE_CLAIM' },
          'Stale worker did not own the assessment outcome',
        );
        return { outcome: 'already_terminal', status: null };
      }
      shouldPurgeEvidence = true;
      await enqueueStatistics();
      return {
        outcome: 'failed',
        resultId: claimed.resultId,
        failureCode: 'ASSESSMENT_SCORING_FAILED',
      };
    }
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
          assessedAt: sql`now()`,
          ...terminalAssessmentStatisticsRevision,
          feedbackAt: sql`now()`,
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
        'Conversation assessment withheld by policy at commit',
      );
      return { outcome: 'withheld', resultId: claimed.resultId };
    }

    logger.info(
      {
        status: scoreOutcome.status,
        cefrLevel: scoreOutcome.cefrLevel,
      },
      'Conversation assessment committed',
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
        'Conversation assessment withheld by policy before provider call',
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
        'Failed to release assessment claim after worker error',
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
