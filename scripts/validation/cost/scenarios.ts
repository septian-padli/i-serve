import { z } from 'zod';
import { validateUsageEvent } from './calculator';
import { loadIllustrativeFixture, simulateCost } from './simulation';
import type { BudgetPolicy, UsageEvent } from './types';

const ScenarioEventSchema = z
  .object({
    operationKey: z.string(),
    correlationKey: z.string().optional(),
    provider: z.enum(['google', 'azure', 'mock-tts']),
    capability: z.enum([
      'live',
      'evaluator',
      'speech_assessment',
      'tts',
      'vocab_feedback',
    ]),
    actualModel: z.string().nullable(),
    status: z.enum(['succeeded', 'failed', 'uncertain']),
    upstreamAttempted: z.boolean().nullable(),
    usage: z
      .partialRecord(
        z.enum([
          'inputTokens',
          'outputTokens',
          'audioDurationMs',
          'requests',
          'ttsCharacters',
          'liveInputAudioMs',
          'liveOutputAudioMs',
        ]),
        z.number().int().nonnegative(),
      )
      .nullable(),
    activityType: z
      .enum([
        'meet_the_guest',
        'catch_the_point',
        'language_boost',
        'learning_tts',
        'speech_assessment',
      ])
      .optional(),
    cacheHit: z.boolean().optional(),
    replayOf: z.string().optional(),
    retryOf: z.string().optional(),
    studentRef: z.string().optional(),
    classRef: z.string().optional(),
    cohort: z.string().optional(),
  })
  .transform((value) => validateUsageEvent(value));

export const ScenarioFileSchema = z.object({
  scenarioId: z.string().min(1),
  description: z.string().min(1),
  assumptions: z.array(z.string()).min(1),
  budget: z
    .object({
      currency: z.string().regex(/^[A-Z]{3}$/),
      limitMicroUnits: z.string().regex(/^[0-9]+$/),
      onExceed: z.enum(['block', 'warn']),
    })
    .nullable()
    .optional(),
  events: z.array(ScenarioEventSchema).min(1),
});

export type ScenarioFile = z.infer<typeof ScenarioFileSchema>;

/** Parses an external scenario file through Zod before simulation. */
export function parseScenarioFile(raw: unknown): ScenarioFile {
  return ScenarioFileSchema.parse(raw);
}

export function runScenario(raw: unknown) {
  const scenario = parseScenarioFile(raw);
  const fixture = loadIllustrativeFixture();
  const budget: BudgetPolicy | null = scenario.budget
    ? {
        currency: scenario.budget.currency,
        limitMicroUnits: BigInt(scenario.budget.limitMicroUnits),
        onExceed: scenario.budget.onExceed,
      }
    : null;
  const result = simulateCost({
    events: scenario.events as UsageEvent[],
    fixture,
    budget,
    mode: 'illustrative',
  });
  return {
    scenarioId: scenario.scenarioId,
    description: scenario.description,
    assumptions: scenario.assumptions,
    ...result,
  };
}
