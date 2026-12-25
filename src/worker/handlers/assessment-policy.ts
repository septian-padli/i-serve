import { eq, sql } from 'drizzle-orm';
import {
  assessmentResults,
  type DatabaseClient,
} from '../../infrastructure/database/client';
import {
  resolveSessionEvidencePolicy,
  type PolicyReason,
} from '../../features/policy/evidence-policy';
import {
  STATISTICS_ORDERING_LOCK_KEY,
  terminalAssessmentStatisticsRevision,
} from '../../features/statistics/statistics-service';

type AppDb = DatabaseClient['db'];

export type ProcessingPolicyResult =
  { allowed: true } | { allowed: false; withholdReason: PolicyReason };
export class ProcessingPolicyRevokedError extends Error {
  readonly withholdReason: PolicyReason;
  constructor(withholdReason: PolicyReason) {
    super(`Processing policy denied: ${withholdReason}`);
    this.name = 'ProcessingPolicyRevokedError';
    this.withholdReason = withholdReason;
  }
}

/**
 * Re-checks trusted provenance and consent immediately before protected
 * processing (provider calls). A queued job whose consent was withdrawn or
 * whose provenance contradicts the pinned tuple must stop before any provider
 * request and preserve a withheld outcome.
 */
export async function checkProcessingPolicy(
  db: Pick<AppDb, 'select'>,
  sessionId: string,
): Promise<ProcessingPolicyResult> {
  const resolved = await resolveSessionEvidencePolicy(db, sessionId);
  if (!resolved) {
    return { allowed: false, withholdReason: 'provenance_unverified' };
  }
  if (!resolved.decision.processing.allowed) {
    return {
      allowed: false,
      withholdReason:
        resolved.decision.processing.withholdReason ?? 'consent_required',
    };
  }
  return { allowed: true };
}

export async function assertProcessingPolicyAllowed(
  db: Pick<AppDb, 'select'>,
  sessionId: string,
): Promise<void> {
  const policy = await checkProcessingPolicy(db, sessionId);
  if (!policy.allowed) {
    throw new ProcessingPolicyRevokedError(policy.withholdReason);
  }
}
export interface WithheldClaim {
  resultId: string;
  processingRevision: number;
}

/**
 * Commits a terminal withheld outcome for a policy denial without inventing a
 * score. Uses the same advisory ordering lock and stale-claim guard as the
 * scoring workers so exactly one logical attempt owns the terminal write.
 */
export async function markAssessmentWithheldByPolicy(
  db: AppDb,
  claimed: WithheldClaim,
  reason: PolicyReason,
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
          withheldReason: reason,
          withheldPolicy: 'evidence-policy-v1',
        },
      })
      .where(eq(assessmentResults.id, claimed.resultId));
    return true;
  });
}
