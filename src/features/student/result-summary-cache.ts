import type { QueryClient } from '@tanstack/react-query';
import type {
  AccessSnapshot,
  ResultDetail,
  SessionSummary,
} from '@/contracts/dto';
import {
  accessSnapshotRevision,
  type AccessRequest,
} from '@/lib/query/access-client';
import { keys } from '@/lib/query/keys';
import { CACHE_TTL_MS } from '@/lib/query/query-client';

/**
 * Allowlisted safe fields for the finalized result summary cache. It is
 * deliberately a hand-written projection: speech evidence, transcripts,
 * rubric dimensions, feedback, recordings and question content can never
 * leak into the shared QueryClient through this path.
 */
export interface SafeFinalizedResultSummary {
  readonly sessionSlug: string;
  readonly activityType: SessionSummary['status']['activityType'];
  readonly interactionStatus: 'finished';
  readonly assessmentStatus: SessionSummary['status']['assessmentStatus'];
  readonly feedbackStatus: SessionSummary['status']['feedbackStatus'];
  readonly unitSlug: string;
  readonly unitTitle: string;
  readonly scenarioSlug: string;
  readonly scenarioTitle: string;
  readonly finalScore: string | null;
  readonly startedAt: string | null;
  readonly endedAt: string | null;
  readonly updatedAt: string;
}

export interface ResultSummaryEnvelope {
  readonly value: SafeFinalizedResultSummary;
  readonly accessRequest: AccessRequest;
  readonly revision: string;
}

export function resultSummaryAccessRequest(sessionSlug: string): AccessRequest {
  return { resultSlugs: [sessionSlug] };
}

function effectiveAssessmentStatus(
  detail: ResultDetail,
): SessionSummary['status']['assessmentStatus'] {
  return detail.assessment?.status ?? detail.session.status.assessmentStatus;
}

/**
 * Finalization gate matching the server access rule: the interaction must be
 * finished and the assessment completed, or a finished vocab-focus session
 * with no assessment (its outcome is inherently final).
 */
export function isFinalizedResultCacheable(detail: ResultDetail): boolean {
  const { interactionStatus, activityType } = detail.session.status;
  if (interactionStatus !== 'finished') return false;
  const assessmentStatus = effectiveAssessmentStatus(detail);
  if (assessmentStatus === 'completed') return true;
  return activityType === 'vocab_focus' && assessmentStatus === null;
}

export function toSafeFinalizedResultSummary(
  detail: ResultDetail,
): SafeFinalizedResultSummary | null {
  if (!isFinalizedResultCacheable(detail)) return null;
  const status = detail.session.status;
  return {
    sessionSlug: status.sessionSlug,
    activityType: status.activityType,
    interactionStatus: 'finished',
    assessmentStatus: status.assessmentStatus,
    feedbackStatus: status.feedbackStatus,
    unitSlug: detail.session.unitSlug,
    unitTitle: detail.session.unitTitle,
    scenarioSlug: detail.session.scenarioSlug,
    scenarioTitle: detail.session.scenarioTitle,
    finalScore: detail.session.finalScore,
    startedAt: status.startedAt,
    endedAt: status.endedAt,
    updatedAt: status.updatedAt,
  };
}

export function clearResultSummary(
  client: QueryClient,
  profileSlug: string,
  sessionSlug: string,
): void {
  client.removeQueries({
    queryKey: keys.studentResultSummary(profileSlug, sessionSlug),
    exact: true,
  });
}

/**
 * Returns the cached summary only when it is within TTL and a fresh snapshot
 * confirms the exact result is still available, finalized and at the same
 * revision. Any mismatch removes the entry instead of serving it.
 */
export function readValidatedResultSummary(
  client: QueryClient,
  profileSlug: string,
  sessionSlug: string,
  snapshot: AccessSnapshot,
  now: number,
): SafeFinalizedResultSummary | null {
  const key = keys.studentResultSummary(profileSlug, sessionSlug);
  const envelope = client.getQueryData<ResultSummaryEnvelope>(key);
  if (!envelope) return null;
  const dataUpdatedAt = client.getQueryState(key)?.dataUpdatedAt ?? 0;
  const request = resultSummaryAccessRequest(sessionSlug);
  const entry = snapshot.results.find((r) => r.sessionSlug === sessionSlug);
  const valid =
    now - dataUpdatedAt <= CACHE_TTL_MS.finalizedResult &&
    entry?.available === true &&
    entry.finalized === true &&
    envelope.value.sessionSlug === sessionSlug &&
    JSON.stringify(envelope.accessRequest) === JSON.stringify(request) &&
    envelope.revision === accessSnapshotRevision(snapshot, request);
  if (!valid) {
    clearResultSummary(client, profileSlug, sessionSlug);
    return null;
  }
  return envelope.value;
}

/**
 * Stores the allowlisted summary only for a finalized, still-available result
 * validated by the given snapshot. Non-finalized details clear any prior copy.
 */
export function writeValidatedResultSummary(
  client: QueryClient,
  profileSlug: string,
  sessionSlug: string,
  detail: ResultDetail,
  snapshot: AccessSnapshot,
  now: number,
): SafeFinalizedResultSummary | null {
  const summary = toSafeFinalizedResultSummary(detail);
  if (!summary || summary.sessionSlug !== sessionSlug) {
    clearResultSummary(client, profileSlug, sessionSlug);
    return null;
  }
  const request = resultSummaryAccessRequest(sessionSlug);
  const entry = snapshot.results.find((r) => r.sessionSlug === sessionSlug);
  if (entry?.available !== true || entry.finalized !== true) {
    clearResultSummary(client, profileSlug, sessionSlug);
    return null;
  }
  const envelope: ResultSummaryEnvelope = {
    value: summary,
    accessRequest: request,
    revision: accessSnapshotRevision(snapshot, request),
  };
  client.setQueryData(
    keys.studentResultSummary(profileSlug, sessionSlug),
    envelope,
    { updatedAt: now },
  );
  return summary;
}
