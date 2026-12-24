/**
 * R03 serial polling benchmark.
 *
 * Uses real timers and the production shared polling controller with a
 * synthetic status feed. Measures 20 cycles of pending -> terminal, request
 * counts, overlap, post-terminal silence, duplicate completion latency and
 * transient Retry-After handling. No server, database or provider is touched.
 */
import type { SessionStatus } from '@/contracts/dto';
import { ApiProblemError } from '@/features/learning-content/api-client';
import {
  stopAllAssessmentPolling,
  subscribeAssessmentPolling,
} from '@/lib/query/assessment-polling';

const CYCLES = 20;
const POLL_MS = 25;
const POST_TERMINAL_WAIT_MS = POLL_MS * 3;

function status(overrides: Partial<SessionStatus> = {}): SessionStatus {
  return {
    sessionSlug: 'session-bench',
    activityType: 'conversation',
    interactionStatus: 'finished',
    endReason: 'manual_finish',
    assessmentStatus: 'processing',
    feedbackStatus: null,
    stateRevision: '2',
    startedAt: '2026-01-01T00:00:00.000Z',
    endedAt: '2026-01-01T00:01:00.000Z',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:01:00.000Z',
    pollAfterMs: POLL_MS,
    ...overrides,
  };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function percentile(values: number[], p: number): number {
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(
    sorted.length - 1,
    Math.ceil((p / 100) * sorted.length) - 1,
  );
  return sorted[index] ?? 0;
}

interface PendingCycle {
  requests: number;
  overlaps: number;
  firstCallbackMs: number;
  secondCallbackMs: number;
  duplicateTerminalCalls: number;
  postTerminalRequests: number;
  terminalToFirstListenerMs: number;
  terminalToSecondListenerMs: number;
}

async function runPendingCycle(cycle: number): Promise<PendingCycle> {
  const slug = `session-bench-${cycle}`;
  let requests = 0;
  let active = 0;
  let overlaps = 0;
  let duplicateTerminalCalls = 0;
  let postTerminalRequests = 0;
  let completed = false;
  let terminalAvailableAt = 0;
  let firstCallbackAt = 0;
  let secondCallbackAt = 0;
  const terminalCallCounts = [0, 0];
  const completedWaiter = Promise.withResolvers<void>();

  const fetchStatus = async () => {
    if (completed) postTerminalRequests += 1;
    requests += 1;
    active += 1;
    if (active > 1) overlaps += 1;
    await Promise.resolve();
    active -= 1;
    if (requests >= 3) {
      terminalAvailableAt = performance.now();
      return {
        data: status({
          sessionSlug: slug,
          assessmentStatus: 'completed',
          feedbackStatus: 'completed',
        }),
        etag: '"terminal"',
      };
    }
    return { data: status({ sessionSlug: slug }), etag: '"pending"' };
  };

  const onTerminal = (index: number) => () => {
    if (terminalCallCounts[index] >= 1) duplicateTerminalCalls += 1;
    completed = true;
    terminalCallCounts[index] += 1;
    const now = performance.now();
    if (index === 0) firstCallbackAt = now;
    if (index === 1) secondCallbackAt = now;
    if (terminalCallCounts[0] === 1 && terminalCallCounts[1] === 1) {
      completedWaiter.resolve();
    }
  };

  const stopFirst = subscribeAssessmentPolling({
    scope: { profileSlug: `student-${cycle}`, role: 'student' },
    sessionSlug: slug,
    initialDelayMs: 0,
    fetchStatus,
    onTerminal: onTerminal(0),
  });
  const stopSecond = subscribeAssessmentPolling({
    scope: { profileSlug: `student-${cycle}`, role: 'student' },
    sessionSlug: slug,
    initialDelayMs: 0,
    fetchStatus,
    onTerminal: onTerminal(1),
  });

  await Promise.race([completedWaiter.promise, sleep(2_000)]);
  await sleep(POST_TERMINAL_WAIT_MS);
  stopFirst();
  stopSecond();

  return {
    requests,
    overlaps,
    firstCallbackMs: Math.max(0, firstCallbackAt - terminalAvailableAt),
    secondCallbackMs: Math.max(0, secondCallbackAt - terminalAvailableAt),
    duplicateTerminalCalls,
    postTerminalRequests,
    terminalToFirstListenerMs: firstCallbackAt - terminalAvailableAt,
    terminalToSecondListenerMs: secondCallbackAt - terminalAvailableAt,
  };
}

interface RetryCycle {
  requests: number;
  firstRetryDelayMs: number;
  totalMs: number;
  duplicateTerminalCalls: number;
}

async function runRetryCycle(cycle: number): Promise<RetryCycle> {
  const slug = `session-retry-${cycle}`;
  let requests = 0;
  let firstRequestAt = 0;
  let secondRequestAt = 0;
  let terminalCalls = 0;
  let duplicateTerminalCalls = 0;
  const completed = Promise.withResolvers<void>();

  const stop = subscribeAssessmentPolling({
    scope: { profileSlug: `student-retry-${cycle}`, role: 'student' },
    sessionSlug: slug,
    initialDelayMs: 0,
    fetchStatus: async () => {
      requests += 1;
      if (requests === 1) {
        firstRequestAt = performance.now();
        throw new ApiProblemError(
          { status: 503, code: 'TECHNICAL_FAILURE' },
          new Headers({ 'retry-after': '0.02' }),
        );
      }
      secondRequestAt = performance.now();
      return {
        data: status({
          sessionSlug: slug,
          assessmentStatus: 'completed',
          feedbackStatus: 'completed',
        }),
        etag: '"terminal"',
      };
    },
    onTerminal: () => {
      if (terminalCalls >= 1) duplicateTerminalCalls += 1;
      terminalCalls += 1;
      completed.resolve();
    },
  });

  await Promise.race([completed.promise, sleep(2_000)]);
  stop();

  return {
    requests,
    firstRetryDelayMs: secondRequestAt - firstRequestAt,
    totalMs: secondRequestAt - firstRequestAt,
    duplicateTerminalCalls,
  };
}

const startedAt = performance.now();
const pendingCycles: PendingCycle[] = [];
for (let cycle = 0; cycle < CYCLES; cycle += 1) {
  pendingCycles.push(await runPendingCycle(cycle));
}
const retryCycles: RetryCycle[] = [];
for (let cycle = 0; cycle < CYCLES; cycle += 1) {
  retryCycles.push(await runRetryCycle(cycle));
}
stopAllAssessmentPolling();

const summarize = {
  cycles: CYCLES,
  wallMs: Math.round(performance.now() - startedAt),
  pollAfterMs: POLL_MS,
  postTerminalWaitMs: POST_TERMINAL_WAIT_MS,
  pending: {
    requestsPerCycle: pendingCycles.map((cycle) => cycle.requests),
    totalRequests: pendingCycles.reduce((sum, c) => sum + c.requests, 0),
    meanRequests:
      pendingCycles.reduce((sum, c) => sum + c.requests, 0) / CYCLES,
    overlapEvents: pendingCycles.reduce((sum, c) => sum + c.overlaps, 0),
    duplicateTerminalCallbacks: pendingCycles.reduce(
      (sum, c) => sum + c.duplicateTerminalCalls,
      0,
    ),
    postTerminalRequests: pendingCycles.reduce(
      (sum, c) => sum + c.postTerminalRequests,
      0,
    ),
    terminalToFirstListenerMs: {
      p50: percentile(
        pendingCycles.map((c) => c.terminalToFirstListenerMs),
        50,
      ),
      p95: percentile(
        pendingCycles.map((c) => c.terminalToFirstListenerMs),
        95,
      ),
      max: Math.max(...pendingCycles.map((c) => c.terminalToFirstListenerMs)),
    },
    terminalToSecondListenerMs: {
      p50: percentile(
        pendingCycles.map((c) => c.terminalToSecondListenerMs),
        50,
      ),
      p95: percentile(
        pendingCycles.map((c) => c.terminalToSecondListenerMs),
        95,
      ),
      max: Math.max(...pendingCycles.map((c) => c.terminalToSecondListenerMs)),
    },
  },
  retry: {
    requestsPerCycle: retryCycles.map((cycle) => cycle.requests),
    totalRequests: retryCycles.reduce((sum, c) => sum + c.requests, 0),
    firstRetryDelayMs: {
      p50: percentile(
        retryCycles.map((c) => c.firstRetryDelayMs),
        50,
      ),
      min: Math.min(...retryCycles.map((c) => c.firstRetryDelayMs)),
      max: Math.max(...retryCycles.map((c) => c.firstRetryDelayMs)),
    },
    duplicateTerminalCallbacks: retryCycles.reduce(
      (sum, c) => sum + c.duplicateTerminalCalls,
      0,
    ),
  },
};

console.log(
  JSON.stringify(
    { generatedAt: new Date().toISOString(), ...summarize },
    null,
    2,
  ),
);
