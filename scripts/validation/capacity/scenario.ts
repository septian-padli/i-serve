import { z } from 'zod';

/** Hard resource ceilings for offline capacity verification. */
export const CAPACITY_BOUNDS = {
  maxSessions: 32,
  maxIterations: 200,
  maxDurationMs: 30_000,
  maxRetries: 3,
  maxFixtures: 64,
  maxScenarioBytes: 16_384,
} as const;

export const CAPACITY_PROFILE = {
  /** Operations attributed per synthetic session and iteration. */
  operationsPerIteration: 4,
  /** Synthetic service cost weights (abstract units, not wall-clock seconds). */
  serviceWeights: {
    app: 1,
    realtime: 2,
    db: 1,
    queue: 1,
    storage: 1,
    ai: 3,
  },
  /** Synthetic failure probability ceiling used by seeded simulation. */
  maxFailureRate: 0.25,
} as const;

export const capacityServiceSchema = z.enum([
  'app',
  'realtime',
  'worker',
  'db',
  'queue',
  'storage',
  'email',
  'ai',
]);
export type CapacityService = z.infer<typeof capacityServiceSchema>;

/** Scenario schema: deterministic, bounded, offline-safe workload description. */
export const capacityScenarioSchema = z.object({
  id: z
    .string()
    .min(1)
    .max(64)
    .regex(/^[a-z0-9][a-z0-9_-]*$/),
  description: z.string().min(1).max(240),
  seed: z.number().int().min(0).max(2_147_483_647),
  maxSessions: z.number().int().min(1).max(CAPACITY_BOUNDS.maxSessions),
  iterations: z.number().int().min(1).max(CAPACITY_BOUNDS.maxIterations),
  maxDurationMs: z.number().int().min(1).max(CAPACITY_BOUNDS.maxDurationMs),
  maxRetries: z.number().int().min(0).max(CAPACITY_BOUNDS.maxRetries),
  failureRate: z.number().min(0).max(CAPACITY_PROFILE.maxFailureRate),
  services: z.array(capacityServiceSchema).min(1).max(8),
  activities: z
    .array(z.enum(['conversation', 'activity', 'vocab_focus']))
    .min(1)
    .max(3),
  target: z.string().min(1).max(128),
  /** Opt-in loopback smoke mode; never enabled by default. */
  smokeEnabled: z.boolean().default(false),
});

export type CapacityScenario = z.infer<typeof capacityScenarioSchema>;

export class ScenarioValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ScenarioValidationError';
  }
}

/** Parse untrusted scenario input and enforce semantic bounds. */
export function parseCapacityScenario(input: unknown): CapacityScenario {
  const result = capacityScenarioSchema.safeParse(input);
  if (!result.success) {
    throw new ScenarioValidationError(
      result.error.issues
        .map(
          (issue) => `${issue.path.join('.') || 'scenario'}: ${issue.message}`,
        )
        .join('; '),
    );
  }
  const scenario = result.data;
  if (new Set(scenario.services).size !== scenario.services.length) {
    throw new ScenarioValidationError('services must be unique');
  }
  if (new Set(scenario.activities).size !== scenario.activities.length) {
    throw new ScenarioValidationError('activities must be unique');
  }
  return scenario;
}

export const DEFAULT_SCENARIO: CapacityScenario = {
  id: 'offline-baseline',
  description: 'Bounded offline simulation of synthetic concurrent sessions',
  seed: 20261224,
  maxSessions: 8,
  iterations: 12,
  maxDurationMs: 5_000,
  maxRetries: 2,
  failureRate: 0.05,
  services: ['app', 'realtime', 'db', 'queue', 'storage'],
  activities: ['conversation', 'activity', 'vocab_focus'],
  target: 'simulation://local',
  smokeEnabled: false,
};
