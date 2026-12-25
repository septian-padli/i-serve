import type { PgBoss } from 'pg-boss';
import {
  aggregateVocabScores,
  validateVocabAssessmentPolicy,
  type VocabAssessmentPolicy,
} from '../../features/vocab-focus/vocab-scoring';
import {
  and,
  asc,
  eq,
  isNull,
  sql,
  aiUsageRecords,
  assessmentResults,
  vocabItemAttempts,
  vocabReferences,
  vocabSessionItems,
  type DatabaseClient,
} from '../../infrastructure/database/client';
import { getLogger } from '../../infrastructure/observability/logger';
import { enqueueRecomputeStatistics } from '../../infrastructure/queue/boss';
import {
  STATISTICS_ORDERING_LOCK_KEY,
  terminalAssessmentStatisticsRevision,
} from '../../features/statistics/statistics-service';
import { DEFAULT_ASSESSMENT_STALE_CLAIM_MS } from './assess-conversation';
import {
  effectiveCapabilityProvider,
  recordedProvider,
} from '../../infrastructure/ai/provider-identity';
import {
  checkProcessingPolicy,
  markAssessmentWithheldByPolicy,
} from './assessment-policy';
import { resolveSessionEvidencePolicy } from '../../features/policy/evidence-policy';

type AppDb = DatabaseClient['db'];

const TERMINAL_ASSESSMENT_STATUSES = new Set([
  'completed',
  'withheld',
  'failed',
  'not_applicable',
]);

export interface VocabFeedbackItemSummary {
  position: number;
  referenceText: string;
  textKind: string;
  status: string;
  itemScore: string | null;
  meetsThreshold: boolean | null;
  academicAttempts: number;
}

export interface VocabFeedbackCallResult {
  feedback: string;
  actualModel: string | null;
  providerRequestId: string | null;
  /** Authoritative adapter provenance; omitted by test doubles. */
  providerKind?: 'mock' | 'live';
  usageMetrics: Record<string, unknown>;
}

export interface AssessVocabDependencies {
  db: AppDb;
  boss?: PgBoss;
  /** Processing claims older than this are eligible for reconciliation. */
  staleClaimMs?: number;
  /** pg-boss job abort signal; an aborted job must not write late results. */
  signal?: AbortSignal;
  feedbackGenerator?: (input: {
    sessionId: string;
    finalScore: string | null;
    items: VocabFeedbackItemSummary[];
    signal?: AbortSignal;
  }) => Promise<VocabFeedbackCallResult>;
}

export type AssessVocabOutcome =
  | { outcome: 'already_terminal' | 'not_ready'; status: string | null }
  | { outcome: 'completed'; resultId: string; finalScore: string }
  | { outcome: 'withheld'; resultId: string }
  | { outcome: 'failed'; resultId: string; failureCode: string };

interface ClaimedVocabContext {
  resultId: string;
  sessionId: string;
  processingRevision: number;
  aiConfigurationVersionId: string;
  synthetic: boolean;
  policy: VocabAssessmentPolicy | null;
}

function throwIfAborted(signal: AbortSignal | undefined): void {
  if (signal?.aborted) {
    throw signal.reason ?? new DOMException('Aborted', 'AbortError');
  }
}

async function defaultVocabFeedbackGenerator(input: {
  sessionId: string;
  finalScore: string | null;
  items: VocabFeedbackItemSummary[];
  signal?: AbortSignal;
}): Promise<VocabFeedbackCallResult> {
  const passedCount = input.items.filter((i) => i.status === 'passed').length;
  const exhaustedCount = input.items.filter(
    (i) => i.status === 'exhausted',
  ).length;
  const weakItems = input.items
    .filter((i) => i.meetsThreshold === false)
    .map((i) => `"${i.referenceText}" (${i.itemScore ?? 'unscored'})`);

  const feedback =
    input.finalScore === null
      ? 'No scorable vocabulary items were recorded in this session.'
      : [
          `Session summary: score ${input.finalScore} across ${input.items.length} items (${passedCount} passed, ${exhaustedCount} exhausted).`,
          weakItems.length > 0
            ? `Review pronunciation on: ${weakItems.join(', ')}.`
            : 'All assessed vocabulary items met the configured minimum score.',
        ].join(' ');

  return {
    feedback,
    actualModel: 'gemini-vocab-feedback-mock-v1',
    providerRequestId: `mock-vf-${crypto.randomUUID()}`,
    providerKind: 'mock',
    usageMetrics: { itemCount: input.items.length, mock: true },
  };
}

async function claimVocabAssessmentJob(
  db: AppDb,
  sessionId: string,
  staleClaimMs: number = DEFAULT_ASSESSMENT_STALE_CLAIM_MS,
): Promise<
  | { kind: 'claimed'; context: ClaimedVocabContext }
  | {
      kind: 'skip';
      outcome: 'already_terminal' | 'not_ready' | 'failed';
      status: string | null;
      resultId?: string;
      failureCode?: string;
    }
> {
  return db.transaction(async (tx) => {
    const rows = await tx.execute<{
      session_id: string;
      activity_type: string;
      interaction_status: string;
      ai_configuration_version_id: string;
      result_id: string;
      assessment_status: string;
      assessed_at: Date | null;
      processing_revision: number | string;
      updated_at: Date;
      claim_stale: boolean;
      synthetic: boolean;
      item_count: number | null;
      minimum_score: string | null;
      max_academic_attempts: number | null;
      selection_policy: unknown;
      progression_policy: unknown;
    }>(sql`
      SELECT ps.id AS session_id,
             ps.activity_type,
             ps.interaction_status,
             ps.ai_configuration_version_id,
             ps.synthetic,
             vc.item_count,
             vc.minimum_score,
             vc.max_academic_attempts,
             vc.selection_policy,
             vc.progression_policy,
             ar.id AS result_id,
             ar.status AS assessment_status,
             ar.assessed_at,
             ar.processing_revision,
             ar.updated_at,
             (ar.updated_at <= now() - (${staleClaimMs}::double precision * interval '1 millisecond')) AS claim_stale
        FROM app.practice_sessions ps
        JOIN app.assessment_results ar ON ar.session_id = ps.id
        JOIN app.activity_configuration_versions acv
          ON acv.id = ps.activity_configuration_version_id
        JOIN app.vocab_configurations vc
          ON vc.configuration_version_id = acv.id
       WHERE ps.id = ${sessionId}
       FOR UPDATE
    `);

    const row = rows[0];
    if (!row || row.activity_type !== 'vocab_focus') {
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
    const policyValidation = validateVocabAssessmentPolicy({
      itemCount: row.item_count,
      minimumScore: row.minimum_score,
      maxAcademicAttempts: row.max_academic_attempts,
      selectionPolicy: row.selection_policy,
      progressionPolicy: row.progression_policy,
    });
    if (!policyValidation.ok) {
      const counted = await tx
        .update(assessmentResults)
        .set({
          status: 'failed',
          feedbackStatus: 'not_applicable',
          assessedAt: sql`now()`,
          ...terminalAssessmentStatisticsRevision,
          feedbackAt: sql`now()`,
          failureCode: 'ACADEMIC_POLICY_INVALID',
        })
        .where(
          and(
            eq(assessmentResults.id, row.result_id),
            isNull(assessmentResults.assessedAt),
          ),
        )
        .returning({ id: assessmentResults.id });
      if (counted.length > 0) {
        return {
          kind: 'skip',
          outcome: 'failed',
          status: 'failed',
          resultId: row.result_id,
          failureCode: 'ACADEMIC_POLICY_INVALID',
        };
      }
      return {
        kind: 'skip',
        outcome: 'already_terminal',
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

    return {
      kind: 'claimed',
      context: {
        resultId: row.result_id,
        sessionId: row.session_id,
        processingRevision: nextRevision,
        aiConfigurationVersionId: row.ai_configuration_version_id,
        synthetic: row.synthetic,
        policy: policyValidation.policy,
      },
    };
  });
}

export async function processAssessVocabJob(
  deps: AssessVocabDependencies,
  payload: { sessionId: string },
): Promise<AssessVocabOutcome> {
  const logger = getLogger().child({
    component: 'assess-vocab-worker',
    sessionId: payload.sessionId,
  });

  throwIfAborted(deps.signal);
  const staleClaimMs = deps.staleClaimMs ?? DEFAULT_ASSESSMENT_STALE_CLAIM_MS;
  const claim = await claimVocabAssessmentJob(
    deps.db,
    payload.sessionId,
    staleClaimMs,
  );
  if (claim.kind === 'skip') {
    if (claim.outcome === 'failed') {
      return {
        outcome: 'failed',
        resultId: claim.resultId ?? '',
        failureCode: claim.failureCode ?? 'ACADEMIC_POLICY_INVALID',
      };
    }
    return { outcome: claim.outcome, status: claim.status };
  }

  const claimed = claim.context;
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
          'Vocab claim heartbeat failed',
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
      await enqueueStatistics();
      logger.info(
        {
          withholdReason: processingPolicy.withholdReason,
          withheldPolicy: 'evidence-policy-v1',
        },
        'Language Boost assessment withheld by policy before processing',
      );
      return { outcome: 'withheld', resultId: claimed.resultId };
    }

    // Existing synthetic sessions without an explicit policy retain the
    // provisional average aggregation; real sessions never aggregate.
    const effectivePolicy: VocabAssessmentPolicy | null = claimed.synthetic
      ? (claimed.policy ??
        ({
          aggregation: 'average',
          roundingDecimals: 0,
        } as VocabAssessmentPolicy))
      : null;

    const itemRows = await deps.db
      .select({
        itemId: vocabSessionItems.id,
        position: vocabSessionItems.position,
        status: vocabSessionItems.status,
        selectedAttemptId: vocabSessionItems.selectedAttemptId,
        referenceText: vocabReferences.referenceText,
        textKind: vocabReferences.textKind,
      })
      .from(vocabSessionItems)
      .innerJoin(
        vocabReferences,
        eq(vocabReferences.id, vocabSessionItems.referenceId),
      )
      .where(eq(vocabSessionItems.sessionId, claimed.sessionId))
      .orderBy(asc(vocabSessionItems.position));

    const attemptRows = await deps.db
      .select({
        id: vocabItemAttempts.id,
        itemId: vocabItemAttempts.itemId,
        academicAttemptNo: vocabItemAttempts.academicAttemptNo,
        status: vocabItemAttempts.status,
        itemScore: vocabItemAttempts.itemScore,
        meetsThreshold: vocabItemAttempts.meetsThreshold,
      })
      .from(vocabItemAttempts)
      .innerJoin(
        vocabSessionItems,
        eq(vocabSessionItems.id, vocabItemAttempts.itemId),
      )
      .where(eq(vocabSessionItems.sessionId, claimed.sessionId));

    const attemptsById = new Map<string, (typeof attemptRows)[number]>();
    const academicCounts = new Map<string, number>();
    for (const row of attemptRows) {
      attemptsById.set(row.id, row);
      if (row.academicAttemptNo !== null) {
        academicCounts.set(
          row.itemId,
          (academicCounts.get(row.itemId) ?? 0) + 1,
        );
      }
    }

    const summaries: VocabFeedbackItemSummary[] = [];
    const scorableValues: number[] = [];

    for (const item of itemRows) {
      const selected = item.selectedAttemptId
        ? attemptsById.get(item.selectedAttemptId)
        : undefined;
      const rawScore =
        selected &&
        selected.status === 'assessed' &&
        selected.itemScore !== null
          ? Number(selected.itemScore)
          : NaN;
      if (Number.isFinite(rawScore) && rawScore >= 0) {
        scorableValues.push(rawScore);
      }
      summaries.push({
        position: item.position,
        referenceText: item.referenceText,
        textKind: item.textKind,
        status: item.status,
        itemScore:
          selected && selected.status === 'assessed'
            ? selected.itemScore
            : null,
        meetsThreshold:
          selected && selected.status === 'assessed'
            ? selected.meetsThreshold
            : null,
        academicAttempts: academicCounts.get(item.itemId) ?? 0,
      });
    }

    // A09 owns the final aggregation policy. Until it is approved, only
    // explicitly synthetic sessions receive the provisional mock aggregation;
    // real-content sessions remain withheld rather than presenting an invented
    // final score as academically valid.
    const finalScore =
      claimed.synthetic && effectivePolicy && scorableValues.length > 0
        ? aggregateVocabScores(scorableValues, effectivePolicy)
        : null;

    const generateFeedback =
      deps.feedbackGenerator ?? defaultVocabFeedbackGenerator;
    let feedbackText: string | null = null;
    let feedbackSucceeded = false;

    // Real-participant sessions are withheld pending the approved A09 policy;
    // they must not receive fabricated mock feedback or a provider provenance
    // row until a real feedback integration exists.
    if (claimed.synthetic) {
      throwIfAborted(deps.signal);
      const startedAt = new Date();
      try {
        const generated = await generateFeedback({
          sessionId: claimed.sessionId,
          finalScore,
          items: summaries,
          signal: deps.signal,
        });
        throwIfAborted(deps.signal);
        const endedAt = new Date(Math.max(Date.now(), startedAt.getTime()));
        const trimmed = generated.feedback.trim();
        if (trimmed.length > 0) {
          feedbackText = trimmed;
          feedbackSucceeded = true;
        }

        await deps.db
          .insert(aiUsageRecords)
          .values({
            sessionId: claimed.sessionId,
            aiConfigurationVersionId: claimed.aiConfigurationVersionId,
            operationKey: `vocab-feedback:${claimed.sessionId}:rev:${claimed.processingRevision}`,
            capability: 'vocab_feedback',
            provider: recordedProvider('google', generated.providerKind),
            actualModel: generated.actualModel,
            providerRequestId: generated.providerRequestId,
            status: feedbackSucceeded ? 'succeeded' : 'failed',
            startedAt,
            endedAt,
            usageMetrics: generated.usageMetrics,
            failureCode: feedbackSucceeded ? null : 'EMPTY_FEEDBACK',
          })
          .onConflictDoNothing({ target: aiUsageRecords.operationKey });
      } catch {
        throwIfAborted(deps.signal);
        const endedAt = new Date(Math.max(Date.now(), startedAt.getTime()));
        await deps.db
          .insert(aiUsageRecords)
          .values({
            sessionId: claimed.sessionId,
            aiConfigurationVersionId: claimed.aiConfigurationVersionId,
            operationKey: `vocab-feedback:${claimed.sessionId}:rev:${claimed.processingRevision}`,
            capability: 'vocab_feedback',
            provider: effectiveCapabilityProvider('evaluator', 'google'),
            status: 'failed',
            startedAt,
            endedAt,
            failureCode: 'FEEDBACK_PROVIDER_ERROR',
          })
          .onConflictDoNothing({ target: aiUsageRecords.operationKey });
      }
    }

    throwIfAborted(deps.signal);
    const now = new Date();
    const commitOutcome = await deps.db.transaction(async (tx) => {
      await tx.execute(
        sql`SELECT pg_advisory_xact_lock(${STATISTICS_ORDERING_LOCK_KEY})`,
      );
      throwIfAborted(deps.signal);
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
            scoreDetails: {
              withheldReason: withholdReason,
              withheldPolicy: 'evidence-policy-v1',
            },
            assessedAt: now,
            ...terminalAssessmentStatisticsRevision,
            feedbackAt: now,
            failureCode: null,
          })
          .where(eq(assessmentResults.id, claimed.resultId));
        return { kind: 'withheld' as const, reason: withholdReason };
      }

      await tx
        .update(assessmentResults)
        .set({
          status: finalScore !== null ? 'completed' : 'withheld',
          finalScore,
          weightedMean: null,
          cefrLevel: null,
          feedbackStatus: claimed.synthetic
            ? feedbackSucceeded
              ? 'completed'
              : 'failed'
            : 'not_applicable',
          feedback:
            claimed.synthetic && feedbackSucceeded ? feedbackText : null,
          feedbackLanguage: 'en',
          scoreDetails: {
            kind: 'vocab_focus',
            itemCount: summaries.length,
            scoredItemCount: scorableValues.length,
            passedCount: summaries.filter((s) => s.status === 'passed').length,
            exhaustedCount: summaries.filter((s) => s.status === 'exhausted')
              .length,
          },
          assessedAt: now,
          ...terminalAssessmentStatisticsRevision,
          feedbackAt: now,
          failureCode: null,
        })
        .where(eq(assessmentResults.id, claimed.resultId));

      return { kind: 'committed' as const };
    });

    if (commitOutcome.kind === 'stale') {
      return { outcome: 'already_terminal', status: null };
    }

    await enqueueStatistics();

    if (commitOutcome.kind === 'withheld') {
      logger.info(
        {
          withholdReason: commitOutcome.reason,
          withheldPolicy: 'evidence-policy-v1',
        },
        'Language Boost assessment withheld by policy at commit',
      );
      return { outcome: 'withheld', resultId: claimed.resultId };
    }

    logger.info(
      {
        status: finalScore !== null ? 'completed' : 'withheld',
        finalScore,
      },
      'Language Boost assessment committed',
    );

    if (finalScore === null) {
      return { outcome: 'withheld', resultId: claimed.resultId };
    }

    return {
      outcome: 'completed',
      resultId: claimed.resultId,
      finalScore,
    };
  } catch (error) {
    clearInterval(claimHeartbeat);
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
        'Failed to release vocab assessment claim after worker error',
      );
    }
    throw error;
  } finally {
    clearInterval(claimHeartbeat);
  }
}
