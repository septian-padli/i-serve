'use client';

import type { SessionStatus } from '@/contracts/dto';
import { ApiProblemError } from '@/features/learning-content/api-client';
import { SESSION_INVALIDATED_EVENT } from './cache-security';

/**
 * Shared assessment-status polling controller (R03).
 *
 * One pending loop exists per account+role+session attempt. Multiple views
 * subscribing to the same attempt share it, so no overlap or duplicate
 * request can occur. Terminal states, `pollAfterMs: null`, unmount, logout,
 * offline, hidden and non-retryable failures stop the loop. Transient errors
 * use bounded exponential backoff with jitter and honor Retry-After. A paused
 * loop resumes when the page becomes visible or the browser comes online.
 */

export interface AssessmentPollScope {
  readonly profileSlug: string;
  readonly role: 'student' | 'lecturer';
}

export type AssessmentPollTimerHandle = unknown;

export interface AssessmentPollRuntime {
  readonly setTimeout: (
    handler: () => void,
    ms: number,
  ) => AssessmentPollTimerHandle;
  readonly clearTimeout: (handle: AssessmentPollTimerHandle) => void;
  readonly random: () => number;
  readonly isOnline: () => boolean;
  readonly isHidden: () => boolean;
  readonly subscribeEnvironment: (
    handlers: {
      readonly onResume: () => void;
      readonly onStop: () => void;
      readonly onOffline: () => void;
    },
  ) => () => void;
}

export interface AssessmentPollOptions {
  readonly scope: AssessmentPollScope;
  readonly sessionSlug: string;
  /** Distinct attempts of the same scope/session must not share a loop. */
  readonly attemptKey?: string;
  readonly initialDelayMs?: number;
  readonly fetchStatus: (
    signal: AbortSignal,
  ) => Promise<{ readonly data: SessionStatus; readonly etag?: string | null }>;
  readonly onStatus?: (status: SessionStatus, etag: string | null) => void;
  readonly onTerminal?: (status: SessionStatus, etag: string | null) => void;
  readonly onError?: (error: unknown, retryable: boolean) => void;
  readonly runtime?: Partial<AssessmentPollRuntime>;
}

const MAX_BACKOFF_MS = 30_000;
const MAX_RETRY_AFTER_MS = 300_000;
const DEFAULT_INITIAL_DELAY_MS = 1_000;
const TRANSIENT_STATUSES: Record<number, true> = {
  408: true,
  429: true,
  500: true,
  502: true,
  503: true,
  504: true,
};
const TERMINAL_ASSESSMENT: Record<string, true> = {
  completed: true,
  withheld: true,
  failed: true,
  not_applicable: true,
};

export function isTerminalSessionStatus(status: SessionStatus): boolean {
  if (
    status.interactionStatus === 'failed' ||
    status.interactionStatus === 'cancelled'
  ) {
    return true;
  }
  if (status.interactionStatus !== 'finished') return false;
  const assessmentTerminal =
    status.assessmentStatus !== null &&
    TERMINAL_ASSESSMENT[status.assessmentStatus] === true;
  const feedbackPending =
    status.feedbackStatus === 'pending' ||
    status.feedbackStatus === 'processing';
  return assessmentTerminal && !feedbackPending;
}

export function isTransientPollError(error: unknown): boolean {
  if (error instanceof ApiProblemError) {
    return TRANSIENT_STATUSES[error.status] === true;
  }
  if (typeof DOMException !== 'undefined' && error instanceof DOMException) {
    return false;
  }
  if (error instanceof Error && error.name === 'AbortError') return false;
  return error instanceof TypeError;
}

export function retryAfterMsFromError(error: unknown): number | undefined {
  if (!(error instanceof ApiProblemError) || !error.headers) return undefined;
  const raw = error.headers.get('retry-after');
  if (!raw) return undefined;
  const seconds = Number(raw);
  if (Number.isFinite(seconds) && seconds >= 0) {
    return Math.min(seconds * 1_000, MAX_RETRY_AFTER_MS);
  }
  const dateMs = Date.parse(raw);
  if (Number.isFinite(dateMs)) {
    return Math.min(Math.max(dateMs - Date.now(), 0), MAX_RETRY_AFTER_MS);
  }
  return undefined;
}

function defaultRuntime(): AssessmentPollRuntime {
  return {
    setTimeout: (handler, ms) => globalThis.setTimeout(handler, ms),
    clearTimeout: (handle) =>
      globalThis.clearTimeout(
        handle as Parameters<typeof globalThis.clearTimeout>[0],
      ),
    random: () => Math.random(),
    isOnline: () =>
      typeof navigator === 'undefined' || navigator.onLine !== false,
    isHidden: () =>
      typeof document !== 'undefined' &&
      document.visibilityState === 'hidden',
    subscribeEnvironment: ({ onResume, onStop, onOffline }) => {
      if (typeof window === 'undefined') return () => {};
      const onVisibility = () => {
        if (document.visibilityState === 'visible') onResume();
      };
      const onOnline = () => onResume();
      const onOfflineEvent = () => onOffline();
      const onInvalidated = () => onStop();
      window.addEventListener('visibilitychange', onVisibility);
      window.addEventListener('online', onOnline);
      window.addEventListener('offline', onOfflineEvent);
      window.addEventListener(SESSION_INVALIDATED_EVENT, onInvalidated);
      window.addEventListener('pagehide', onInvalidated);
      return () => {
        window.removeEventListener('visibilitychange', onVisibility);
        window.removeEventListener('online', onOnline);
        window.removeEventListener('offline', onOfflineEvent);
        window.removeEventListener(SESSION_INVALIDATED_EVENT, onInvalidated);
        window.removeEventListener('pagehide', onInvalidated);
      };
    },
  };
}

type Subscriber = {
  readonly onStatus?: AssessmentPollOptions['onStatus'];
  readonly onTerminal?: AssessmentPollOptions['onTerminal'];
  readonly onError?: AssessmentPollOptions['onError'];
};

interface PollLoop {
  readonly key: string;
  readonly fetchStatus: AssessmentPollOptions['fetchStatus'];
  readonly runtime: AssessmentPollRuntime;
  readonly subscribers: Set<Subscriber>;
  timer: AssessmentPollTimerHandle | null;
  controller: AbortController | null;
  detachEnvironment: (() => void) | null;
  inflight: boolean;
  stopped: boolean;
  attempt: number;
}

const loops = new Map<string, PollLoop>();

function loopKey(
  scope: AssessmentPollScope,
  sessionSlug: string,
  attemptKey: string | undefined,
): string {
  return `${scope.profileSlug}:${scope.role}:${sessionSlug}:${attemptKey ?? sessionSlug}`;
}

function resolveRuntime(
  override: Partial<AssessmentPollRuntime> | undefined,
): AssessmentPollRuntime {
  return { ...defaultRuntime(), ...(override ?? {}) };
}

function stopLoop(loop: PollLoop): void {
  if (loop.stopped) return;
  loop.stopped = true;
  if (loop.timer !== null) {
    loop.runtime.clearTimeout(loop.timer);
    loop.timer = null;
  }
  loop.controller?.abort();
  loop.controller = null;
  loop.detachEnvironment?.();
  loop.detachEnvironment = null;
  loops.delete(loop.key);
}

function notifyError(loop: PollLoop, error: unknown, retryable: boolean): void {
  for (const subscriber of loop.subscribers) {
    try {
      subscriber.onError?.(error, retryable);
    } catch {
      // Subscriber callbacks must not break the shared loop.
    }
  }
}

function notifyStatus(
  loop: PollLoop,
  status: SessionStatus,
  etag: string | null,
): void {
  for (const subscriber of loop.subscribers) {
    try {
      subscriber.onStatus?.(status, etag);
    } catch {
      // Subscriber callbacks must not break the shared loop.
    }
  }
}

function notifyTerminal(
  loop: PollLoop,
  status: SessionStatus,
  etag: string | null,
): void {
  for (const subscriber of loop.subscribers) {
    try {
      subscriber.onTerminal?.(status, etag);
    } catch {
      // Subscriber callbacks must not break the shared loop.
    }
  }
}

function scheduleNext(loop: PollLoop, delayMs: number): void {
  if (loop.stopped) return;
  if (loop.timer !== null) {
    loop.runtime.clearTimeout(loop.timer);
    loop.timer = null;
  }
  if (!loop.runtime.isOnline() || loop.runtime.isHidden()) return;
  const safeDelay = Math.max(0, delayMs);
  loop.timer = loop.runtime.setTimeout(() => {
    loop.timer = null;
    void runPoll(loop);
  }, safeDelay);
}

function resumeIfPaused(loop: PollLoop): void {
  if (loop.stopped || loop.inflight) return;
  if (!loop.runtime.isOnline() || loop.runtime.isHidden()) return;
  if (loop.timer !== null) return;
  void runPoll(loop);
}

function pauseLoop(loop: PollLoop): void {
  if (loop.timer !== null) {
    loop.runtime.clearTimeout(loop.timer);
    loop.timer = null;
  }
}

async function runPoll(loop: PollLoop): Promise<void> {
  if (loop.stopped || loop.inflight) return;
  if (!loop.runtime.isOnline() || loop.runtime.isHidden()) return;
  loop.inflight = true;
  const controller = new AbortController();
  loop.controller = controller;
  try {
    const result = await loop.fetchStatus(controller.signal);
    if (loop.stopped || controller.signal.aborted) return;
    loop.inflight = false;
    loop.controller = null;
    loop.attempt = 0;
    const etag = result.etag ?? null;
    notifyStatus(loop, result.data, etag);
    if (isTerminalSessionStatus(result.data)) {
      notifyTerminal(loop, result.data, etag);
      stopLoop(loop);
      return;
    }
    if (result.data.pollAfterMs === null) {
      stopLoop(loop);
      return;
    }
    scheduleNext(loop, result.data.pollAfterMs);
  } catch (error) {
    if (loop.stopped || controller.signal.aborted) return;
    loop.inflight = false;
    loop.controller = null;
    const retryable = isTransientPollError(error);
    notifyError(loop, error, retryable);
    if (!retryable) {
      stopLoop(loop);
      return;
    }
    loop.attempt += 1;
    const hinted = retryAfterMsFromError(error);
    const exponential = Math.min(
      1_000 * 2 ** (loop.attempt - 1),
      MAX_BACKOFF_MS,
    );
    const jitter = 0.8 + loop.runtime.random() * 0.4;
    const delay =
      hinted ?? Math.min(Math.round(exponential * jitter), MAX_BACKOFF_MS);
    scheduleNext(loop, delay);
  }
}

/**
 * Subscribes to the single assessment polling loop for one attempt.
 * Returns an unsubscribe function that stops the loop when the last
 * subscriber leaves (and aborts any in-flight status request).
 */
export function subscribeAssessmentPolling(
  options: AssessmentPollOptions,
): () => void {
  const key = loopKey(options.scope, options.sessionSlug, options.attemptKey);
  const runtime = resolveRuntime(options.runtime);
  let loop = loops.get(key);
  if (!loop || loop.stopped) {
    const created: PollLoop = {
      key,
      fetchStatus: options.fetchStatus,
      runtime,
      subscribers: new Set(),
      timer: null,
      controller: null,
      detachEnvironment: null,
      inflight: false,
      stopped: false,
      attempt: 0,
    };
    created.detachEnvironment = runtime.subscribeEnvironment({
      onResume: () => resumeIfPaused(created),
      onOffline: () => pauseLoop(created),
      onStop: () => stopLoop(created),
    });
    loops.set(key, created);
    loop = created;
    scheduleNext(created, options.initialDelayMs ?? DEFAULT_INITIAL_DELAY_MS);
  }
  const subscriber: Subscriber = {
    onStatus: options.onStatus,
    onTerminal: options.onTerminal,
    onError: options.onError,
  };
  loop.subscribers.add(subscriber);
  const ownedLoop = loop;
  return () => {
    ownedLoop.subscribers.delete(subscriber);
    if (ownedLoop.subscribers.size === 0) {
      stopLoop(ownedLoop);
    }
  };
}

/** Test/cleanup helper: cancels every active polling loop. */
export function stopAllAssessmentPolling(): void {
  for (const loop of [...loops.values()]) stopLoop(loop);
}
