import type { ActivityType, SessionSummary } from './types';

/**
 * End reasons that do not represent a qualifying completed interaction even
 * when the interaction reached a terminal `finished` state.
 *
 * Cancelled and technical-failure sessions are already non-finished in normal
 * lifecycle flows; excluding their end reasons keeps the rule safe for legacy
 * or imported rows. Inactivity represents an abandoned attempt and is not
 * counted as completed learning progress.
 */
const NON_COMPLETION_END_REASONS: Readonly<Record<string, true>> = {
  cancelled: true,
  technical_failure: true,
  inactivity: true,
};

export function isQualifyingCompletedInteraction(
  status: SessionSummary['status'],
): boolean {
  if (status.interactionStatus !== 'finished') return false;
  if (status.endReason === null) return false;
  return NON_COMPLETION_END_REASONS[status.endReason] !== true;
}

export function activityIdentityKey(
  unitSlug: string,
  scenarioSlug: string,
  activityType: ActivityType,
): string {
  return `${unitSlug}\u0000${scenarioSlug}\u0000${activityType}`;
}

export function sessionIdentityKey(summary: SessionSummary): string {
  return activityIdentityKey(
    summary.unitSlug,
    summary.scenarioSlug,
    summary.status.activityType,
  );
}

export function compareSessionRecency(
  a: SessionSummary,
  b: SessionSummary,
): number {
  const createdDiff = b.status.createdAt.localeCompare(a.status.createdAt);
  if (createdDiff !== 0) return createdDiff;
  const updatedDiff = b.status.updatedAt.localeCompare(a.status.updatedAt);
  if (updatedDiff !== 0) return updatedDiff;
  return b.status.sessionSlug.localeCompare(a.status.sessionSlug);
}

export interface SessionOutcomeCounts {
  total: number;
  scored: number;
  pending: number;
  withheld: number;
  pendingOrWithheld: number;
  failedOrCancelled: number;
  withoutScore: number;
}

/**
 * Operational session counts shared by Student and Lecturer dashboards.
 * A completed interaction is independent from assessment completion, and a
 * missing score is never treated as numeric zero.
 */
export function summarizeSessionOutcomes(
  sessions: readonly SessionSummary[],
): SessionOutcomeCounts {
  let scored = 0;
  let pending = 0;
  let withheld = 0;
  let failedOrCancelled = 0;

  for (const session of sessions) {
    const { interactionStatus, assessmentStatus, endReason } = session.status;
    if (assessmentStatus === 'completed' && session.finalScore !== null) {
      scored += 1;
    }
    if (assessmentStatus === 'pending' || assessmentStatus === 'processing') {
      pending += 1;
    } else if (assessmentStatus === 'withheld') {
      withheld += 1;
    }
    if (
      interactionStatus === 'failed' ||
      interactionStatus === 'cancelled' ||
      endReason === 'cancelled' ||
      endReason === 'technical_failure' ||
      assessmentStatus === 'failed'
    ) {
      failedOrCancelled += 1;
    }
  }

  const total = sessions.length;
  return {
    total,
    scored,
    pending,
    withheld,
    pendingOrWithheld: pending + withheld,
    failedOrCancelled,
    withoutScore: total - scored,
  };
}
