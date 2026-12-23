export type TerminalResultState =
  'completed' | 'withheld' | 'failed' | 'not_applicable';

export interface ResultSnapshotStatus {
  interactionStatus: string;
  assessmentStatus: string | null;
  pollAfterMs: number | null;
}

export interface ResultRefreshSnapshot {
  detail: { session: { status: ResultSnapshotStatus } } | null;
  loadState: 'loading' | 'ready' | 'error' | 'not_found';
}

export type ResultRefreshAction =
  | { kind: 'poll'; initialDelayMs: number }
  | { kind: 'stop' }
  | { kind: 'recoverable_error' }
  | { kind: 'not_found' };

const POLL_MIN_MS = 500;
const POLL_DEFAULT_MS = 1_200;

export function isTerminalResultState(
  status: string,
): status is TerminalResultState {
  return (
    status === 'completed' ||
    status === 'withheld' ||
    status === 'failed' ||
    status === 'not_applicable'
  );
}

export function filterTerminalState(
  snapshot: ResultSnapshotStatus,
): TerminalResultState | null {
  if (isTerminalResultState(snapshot.assessmentStatus ?? '')) {
    return snapshot.assessmentStatus as TerminalResultState;
  }
  return null;
}

export function formatSafePollDelay(delayMs: number | null): number {
  if (delayMs === null || !Number.isFinite(delayMs) || delayMs < POLL_MIN_MS) {
    return POLL_DEFAULT_MS;
  }
  return delayMs;
}

export function resolveResultRefreshAction(
  snapshot: ResultRefreshSnapshot,
): ResultRefreshAction {
  if (snapshot.loadState === 'not_found') return { kind: 'not_found' };
  if (snapshot.loadState === 'error') return { kind: 'recoverable_error' };
  if (snapshot.loadState !== 'ready' || !snapshot.detail) {
    return { kind: 'poll', initialDelayMs: POLL_DEFAULT_MS };
  }
  if (filterTerminalState(snapshot.detail.session.status)) {
    return { kind: 'stop' };
  }
  return {
    kind: 'poll',
    initialDelayMs: formatSafePollDelay(
      snapshot.detail.session.status.pollAfterMs,
    ),
  };
}
