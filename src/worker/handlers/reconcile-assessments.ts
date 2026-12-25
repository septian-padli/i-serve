import type { PgBoss } from 'pg-boss';
import type { DatabaseClient } from '../../infrastructure/database/client';
import { sql } from '../../infrastructure/database/client';
import { getLogger } from '../../infrastructure/observability/logger';
import {
  enqueueAssessActivity,
  enqueueAssessConversation,
  enqueueAssessVocab,
  enqueueRecomputeStatistics,
} from '../../infrastructure/queue/boss';
import { DEFAULT_ASSESSMENT_STALE_CLAIM_MS } from './assess-conversation';
import { reportingEligibilitySql } from '../../features/policy/reporting-eligibility';

type AppDb = DatabaseClient['db'];

export const DEFAULT_ASSESSMENT_RECONCILE_BATCH_LIMIT = 25;

export interface AssessmentReconcileOptions {
  staleClaimMs?: number;
  batchLimit?: number;
}

export interface AssessmentReconcileResult {
  enqueuedPending: number;
  enqueuedStaleProcessing: number;
  enqueuedStatistics: number;
  failed: number;
}

type AssessableActivityType = 'conversation' | 'activity' | 'vocab_focus';

const assessEnqueuers: Record<
  AssessableActivityType,
  (boss: PgBoss, payload: { sessionId: string }) => Promise<string | null>
> = {
  conversation: enqueueAssessConversation,
  activity: enqueueAssessActivity,
  vocab_focus: enqueueAssessVocab,
};

/**
 * Repairs durable assessment work for conversation, activity and vocab_focus
 * sessions that missed a queue dispatch, was interrupted after a claim, or
 * committed before its statistics recomputation was enqueued.
 *
 * - `pending` rows with no job are safely re-enqueued to their activity queue;
 *   the queue's short singleton key deduplicates a job still waiting in
 *   `created`.
 * - `processing` rows are reclaimed only after `staleClaimMs`; a fresh claim
 *   from another worker is left untouched.
 * - Terminal results that affect aggregates (`completed`, `withheld`,
 *   `failed`, `not_applicable`) re-enqueue statistics only when a stored
 *   aggregate row is missing or has a lower `applied_revision` than the
 *   result's commit-ordered `statistics_revision`.
 *
 * All transitions remain guarded by `processing_revision` in the worker, so
 * duplicate delivery cannot commit two logical results.
 */
export async function reconcileConversationAssessments(
  db: AppDb,
  boss: PgBoss,
  options: AssessmentReconcileOptions = {},
): Promise<AssessmentReconcileResult> {
  const logger = getLogger().child({ component: 'assessment-reconcile' });
  const staleClaimMs =
    options.staleClaimMs ?? DEFAULT_ASSESSMENT_STALE_CLAIM_MS;
  const batchLimit =
    options.batchLimit ?? DEFAULT_ASSESSMENT_RECONCILE_BATCH_LIMIT;
  const result: AssessmentReconcileResult = {
    enqueuedPending: 0,
    enqueuedStaleProcessing: 0,
    enqueuedStatistics: 0,
    failed: 0,
  };

  let assessmentRows: Array<{
    session_id: string;
    status: string;
    activity_type: AssessableActivityType;
  }> = [];
  try {
    assessmentRows = (await db.execute(sql`
      SELECT ar.session_id, ar.status, ps.activity_type
        FROM app.assessment_results ar
        JOIN app.practice_sessions ps ON ps.id = ar.session_id
       WHERE ps.activity_type IN ('conversation', 'activity', 'vocab_focus')
         AND ps.interaction_status = 'finished'
         AND ar.assessed_at IS NULL
         AND (
           ar.status = 'pending'
           OR (
             ar.status = 'processing'
             AND ar.updated_at <= now() - (${staleClaimMs}::double precision * interval '1 millisecond')
           )
         )
       ORDER BY ar.updated_at ASC
       LIMIT ${batchLimit}
    `)) as unknown as Array<{
      session_id: string;
      status: string;
      activity_type: AssessableActivityType;
    }>;
  } catch (error) {
    result.failed += 1;
    logger.warn(
      { err: error instanceof Error ? error.message : String(error) },
      'Assessment pending reconciliation query failed',
    );
  }

  for (const row of assessmentRows) {
    try {
      const enqueue = assessEnqueuers[row.activity_type];
      if (!enqueue) {
        result.failed += 1;
        continue;
      }
      const jobId = await enqueue(boss, {
        sessionId: row.session_id,
      });
      if (row.status === 'pending') {
        if (jobId !== null) result.enqueuedPending += 1;
      } else if (row.status === 'processing') {
        if (jobId !== null) result.enqueuedStaleProcessing += 1;
      }
      if (jobId !== null) {
        logger.info(
          {
            sessionId: row.session_id,
            activityType: row.activity_type,
            previousStatus: row.status,
          },
          'Re-enqueued recoverable assessment',
        );
      }
    } catch (error) {
      result.failed += 1;
      logger.warn(
        {
          sessionId: row.session_id,
          err: error instanceof Error ? error.message : String(error),
        },
        'Assessment reconciliation enqueue failed',
      );
    }
  }

  let statisticsRows: Array<{ session_id: string }> = [];
  try {
    statisticsRows = (await db.execute(sql`
      SELECT ar.session_id
        FROM app.assessment_results ar
        JOIN app.practice_sessions ps ON ps.id = ar.session_id
        JOIN app.learning_unit_versions luv ON luv.id = ps.unit_version_id
        JOIN app.scenario_versions sv ON sv.id = ps.scenario_version_id
        WHERE ar.assessed_at IS NOT NULL
         AND ar.statistics_revision IS NOT NULL
         AND ar.status IN ('completed', 'withheld', 'failed', 'not_applicable')
         AND (
          ps.id IN (SELECT id FROM app.practice_sessions WHERE ${reportingEligibilitySql()})
          OR (
            EXISTS (
              SELECT 1 FROM app.student_statistics ss
              WHERE ss.student_id = ps.student_id
            )
            AND EXISTS (
              SELECT 1 FROM app.student_unit_statistics sus
              WHERE sus.student_id = ps.student_id AND sus.unit_id = luv.unit_id
            )
            AND EXISTS (
              SELECT 1 FROM app.student_activity_statistics sas
              WHERE sas.student_id = ps.student_id
                AND sas.activity_type = ps.activity_type
            )
            AND EXISTS (
              SELECT 1 FROM app.unit_statistics ust
              WHERE ust.unit_id = luv.unit_id
            )
            AND EXISTS (
              SELECT 1 FROM app.scenario_statistics scs
              WHERE scs.scenario_id = sv.scenario_id
            )
            AND EXISTS (
              SELECT 1 FROM app.activity_statistics acs
              WHERE acs.activity_type = ps.activity_type
            )
          )
         )
         AND (
           NOT EXISTS (
             SELECT 1 FROM app.student_statistics st
              WHERE st.student_id = ps.student_id
                AND st.applied_revision >= ar.statistics_revision
           )
           OR NOT EXISTS (
             SELECT 1 FROM app.student_unit_statistics sust
              WHERE sust.student_id = ps.student_id
                AND sust.unit_id = luv.unit_id
                AND sust.applied_revision >= ar.statistics_revision
           )
           OR NOT EXISTS (
             SELECT 1 FROM app.student_activity_statistics sast
              WHERE sast.student_id = ps.student_id
                AND sast.activity_type = ps.activity_type
                AND sast.applied_revision >= ar.statistics_revision
           )
           OR NOT EXISTS (
             SELECT 1 FROM app.unit_statistics ust
              WHERE ust.unit_id = luv.unit_id
                AND ust.applied_revision >= ar.statistics_revision
           )
           OR NOT EXISTS (
             SELECT 1 FROM app.scenario_statistics scst
              WHERE scst.scenario_id = sv.scenario_id
                AND scst.applied_revision >= ar.statistics_revision
           )
           OR NOT EXISTS (
             SELECT 1 FROM app.activity_statistics ast
              WHERE ast.activity_type = ps.activity_type
                AND ast.applied_revision >= ar.statistics_revision
           )
         )
       ORDER BY ar.statistics_revision ASC
       LIMIT ${batchLimit}
    `)) as unknown as Array<{ session_id: string }>;
  } catch (error) {
    result.failed += 1;
    logger.warn(
      { err: error instanceof Error ? error.message : String(error) },
      'Statistics reconciliation query failed',
    );
  }

  for (const row of statisticsRows) {
    try {
      const jobId = await enqueueRecomputeStatistics(boss, {
        sessionId: row.session_id,
      });
      if (jobId !== null) {
        result.enqueuedStatistics += 1;
        logger.info(
          { sessionId: row.session_id },
          'Re-enqueued statistics recomputation for assessed session',
        );
      }
    } catch (error) {
      result.failed += 1;
      logger.warn(
        {
          sessionId: row.session_id,
          err: error instanceof Error ? error.message : String(error),
        },
        'Statistics reconciliation enqueue failed',
      );
    }
  }

  return result;
}
