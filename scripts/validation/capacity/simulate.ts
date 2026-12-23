import { CAPACITY_PROFILE, type CapacityScenario } from './scenario';
import {
  assertAllowedLocalTarget,
  assertSmokeAllowed,
  isSmokeTarget,
} from './targets';
import { assertScenarioWithinBounds } from './runtime';

export interface SessionOutcome {
  sessionId: string;
  activity: CapacityScenario['activities'][number];
  /** Iterations that actually executed, excluding budget cutoffs. */
  iterations: number;
  operations: number;
  retries: number;
  /** Sum of simulated step latencies for this session only, in ms. */
  durationMs: number;
  /** Throughput of this session in simulated operations per simulated second. */
  throughputOpsPerSec: number;
  cancelled: boolean;
  error: string | null;
  /** Sanitized log lines produced by this session, never containing secrets. */
  diagnostics: string[];
}

export interface SimulationMetrics {
  scenarioId: string;
  seed: number;
  mode: 'simulation' | 'smoke' | 'smoke-simulated';
  /** False until a real local smoke measurement tier is implemented and executed. */
  networkIo: boolean;
  /** Explicit measurement-tier provenance; never wall-clock service latency. */
  provenance:
    'deterministic-simulation' | 'opt-in-smoke-simulation-not-measured';
  target: string;
  startedAt: string;
  /** Global wall-clock CLI duration; non-deterministic and not a service metric. */
  elapsedMs: number;
  /** Global cumulative simulated virtual time across all sessions. */
  globalSimulatedDurationMs: number;
  plannedSessions: number;
  completedSessions: number;
  cancelledSessions: number;
  failedSessions: number;
  retries: number;
  operations: number;
  /** Deterministic synthetic throughput in operations per simulated second. */
  throughputOpsPerSec: number;
  /** Deterministic synthetic p95 latency in milliseconds (not wall-clock). */
  p95SimulatedLatencyMs: number;
  serviceDemand: Record<string, number>;
  sessions: SessionOutcome[];
  diagnostics: string[];
}

export interface SimulationLimits {
  /** Injects a deterministic cancellation after N session completions (0..maxSessions). */
  cancelAfterSessions?: number;
  /** Monotonic clock injected for deterministic tests. */
  now?: () => number;
  /** Explicit measurement tier provenance for simulated smoke profiles. */
  mode?: 'smoke-simulated';
}

/** Small deterministic PRNG (Mulberry32) so seeds reproduce exact outcomes. */
export function createSeededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

/**
 * Redacts tokens, passwords, emails, cookies and raw data from any diagnostic
 * string before it is emitted or persisted.
 */
export function redactDiagnostic(text: string): string {
  return text
    .replace(
      /(cookie|set-cookie|token|secret|api[_-]?key|password|passphrase)\s*[:=]\s*\S+/gi,
      '$1=[REDACTED]',
    )
    .replace(
      /\bauthorization\s*[:=]\s*(?:bearer\s+)?\S+/gi,
      'authorization=[REDACTED]',
    )
    .replace(/bearer\s+\S+/gi, 'bearer [REDACTED]')
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[REDACTED_EMAIL]')
    .replace(/(?:127\.0\.0\.1|\[::1\]|localhost):\d+/gi, '[LOOPBACK_ENDPOINT]');
}

function simulatedLatency(random: () => number, services: string[]): number {
  const weightSum = services.reduce(
    (sum, service) =>
      sum +
      (CAPACITY_PROFILE.serviceWeights[
        service as keyof typeof CAPACITY_PROFILE.serviceWeights
      ] ?? 1),
    0,
  );
  const base = 18 + weightSum * 6;
  return Math.round(base + random() * 40);
}

/**
 * Pure deterministic capacity simulation. Performs no network, database,
 * Docker, provider or filesystem I/O and never schedules timers.
 */
export function runCapacitySimulation(
  scenario: CapacityScenario,
  limits: SimulationLimits = {},
): SimulationMetrics {
  assertScenarioWithinBounds(scenario);
  if (
    limits.cancelAfterSessions !== undefined &&
    (!Number.isInteger(limits.cancelAfterSessions) ||
      limits.cancelAfterSessions < 0 ||
      limits.cancelAfterSessions > scenario.maxSessions)
  ) {
    throw new Error('cancelAfterSessions must be an integer in 0..maxSessions');
  }
  const target = assertAllowedLocalTarget(scenario.target);
  assertSmokeAllowed(target, scenario.smokeEnabled);
  if (isSmokeTarget(target) || scenario.smokeEnabled) {
    throw new Error(
      'smoke mode is opt-in and not executed by runCapacitySimulation; use the tiny optional smoke adapter',
    );
  }

  const random = createSeededRandom(scenario.seed);
  const now = limits.now ?? (() => Date.now());
  const startedAt = new Date(now()).toISOString();
  const startedMs = now();
  const sessions: SessionOutcome[] = [];
  const serviceDemand: Record<string, number> = {};
  for (const service of scenario.services) serviceDemand[service] = 0;

  let totalRetries = 0;
  let totalOperations = 0;
  let simulatedElapsed = 0;
  const diagnosticLines: string[] = [
    redactDiagnostic(
      `mode=simulation target=${scenario.target} seed=${scenario.seed}`,
    ),
  ];

  for (let index = 0; index < scenario.maxSessions; index += 1) {
    if (
      limits.cancelAfterSessions !== undefined &&
      sessions.length >= limits.cancelAfterSessions
    ) {
      diagnosticLines.push(`cancelled_before_session=${index}`);
      break;
    }
    if (simulatedElapsed >= scenario.maxDurationMs) {
      diagnosticLines.push(`duration_budget_reached_at_session=${index}`);
      break;
    }

    const sessionId = `sim-${scenario.seed}-${String(index).padStart(3, '0')}`;
    const activity =
      scenario.activities[index % scenario.activities.length] ?? 'conversation';
    const iterations = Math.min(
      scenario.iterations,
      Math.max(1, Math.floor((scenario.maxDurationMs - simulatedElapsed) / 25)),
    );
    let retries = 0;
    let operations = 0;
    let actualIterations = 0;
    let sessionDurationMs = 0;
    const diagnostics: string[] = [];
    let error: string | null = null;
    let cancelled = false;

    for (let step = 0; step < iterations; step += 1) {
      const roll = random();
      if (roll < scenario.failureRate) {
        if (retries < scenario.maxRetries) {
          retries += 1;
          totalRetries += 1;
          diagnostics.push(
            redactDiagnostic(
              `session=${sessionId} retry=${retries} cause=transient`,
            ),
          );
        } else {
          error = 'retry_budget_exhausted';
          diagnostics.push(
            redactDiagnostic(`session=${sessionId} error=${error}`),
          );
          break;
        }
      }
      const latency = simulatedLatency(random, scenario.services);
      simulatedElapsed += latency;
      sessionDurationMs += latency;
      actualIterations += 1;
      operations += CAPACITY_PROFILE.operationsPerIteration;
      for (const service of scenario.services) {
        serviceDemand[service] = (serviceDemand[service] ?? 0) + 1;
      }
      if (simulatedElapsed >= scenario.maxDurationMs) {
        cancelled = true;
        diagnostics.push(
          redactDiagnostic(`session=${sessionId} cancelled=duration_budget`),
        );
        break;
      }
    }

    totalOperations += operations;
    sessions.push({
      sessionId,
      activity,
      iterations: actualIterations,
      operations,
      retries,
      durationMs: sessionDurationMs,
      throughputOpsPerSec: Number(
        (operations / (Math.max(sessionDurationMs, 1) / 1000)).toFixed(3),
      ),
      cancelled,
      error,
      diagnostics,
    });
  }

  const completedSessions = sessions.filter(
    (s) => !s.cancelled && !s.error,
  ).length;
  const cancelledSessions = sessions.filter((s) => s.cancelled).length;
  const failedSessions = sessions.filter((s) => s.error !== null).length;
  const observedSessionLatencies = sessions
    .map((s) => s.durationMs)
    .sort((a, b) => a - b);
  const p95Index = Math.min(
    observedSessionLatencies.length - 1,
    Math.ceil(observedSessionLatencies.length * 0.95) - 1,
  );

  return {
    scenarioId: scenario.id,
    seed: scenario.seed,
    mode: limits.mode ?? 'simulation',
    networkIo: false,
    provenance:
      limits.mode === 'smoke-simulated'
        ? 'opt-in-smoke-simulation-not-measured'
        : 'deterministic-simulation',
    target: scenario.target,
    startedAt,
    elapsedMs: Math.max(0, now() - startedMs),
    globalSimulatedDurationMs: simulatedElapsed,
    plannedSessions: scenario.maxSessions,
    completedSessions,
    cancelledSessions,
    failedSessions,
    retries: totalRetries,
    operations: totalOperations,
    throughputOpsPerSec: Number(
      (totalOperations / (Math.max(simulatedElapsed, 1) / 1000)).toFixed(3),
    ),
    p95SimulatedLatencyMs: observedSessionLatencies[p95Index] ?? 0,
    serviceDemand,
    sessions,
    diagnostics: [
      ...diagnosticLines,
      ...sessions.flatMap((s) => s.diagnostics),
    ],
  };
}
