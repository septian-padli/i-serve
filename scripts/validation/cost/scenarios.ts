import { z } from 'zod';
import { validateUsageEvent } from './calculator';
import { loadIllustrativeFixture, simulateCost } from './simulation';
import type { BudgetPolicy, UsageEvent } from './types';

/** Opaque report-safe text: forbids '@', backslashes and control chars; hygiene markers are rejected separately. */
const OPAQUE_TEXT = /^[A-Za-z0-9_ .:,;()=\[\]{}+<>'"/-]{1,240}$/;
const OPAQUE_ID = /^[A-Za-z0-9_.:-]{1,128}$/;

/** Report-safe opaque text: rejects PII/credential markers even inside allowed characters. */
const HYGIENE_MARKER =
  /(?:@|password|secret|api[_-]?key|bearer|transcript|authorization|credential|token=)/i;

const ScenarioEventSchema = z
  .strictObject({
    operationKey: z.string().regex(OPAQUE_ID),
    correlationKey: z.string().regex(OPAQUE_ID).optional(),
    provider: z.enum(['google', 'azure', 'mock-tts']),
    capability: z.enum([
      'live',
      'evaluator',
      'speech_assessment',
      'tts',
      'vocab_feedback',
    ]),
    actualModel: z.string().regex(OPAQUE_ID).nullable(),
    status: z.enum(['started', 'succeeded', 'failed', 'uncertain']),
    upstreamAttempted: z.boolean().nullable(),
    usage: z
      .strictObject(
        Object.fromEntries(
          [
            'inputTokens',
            'outputTokens',
            'audioDurationMs',
            'requests',
            'ttsCharacters',
            'liveInputAudioMs',
            'liveOutputAudioMs',
          ].map((unit) => [
            unit,
            z.number().int().nonnegative().finite().optional(),
          ]),
        ),
      )
      .nullable(),
    usageComplete: z.boolean().optional(),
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
    replayOf: z.string().regex(OPAQUE_ID).optional(),
    retryOf: z.string().regex(OPAQUE_ID).optional(),
    studentRef: z.string().optional(),
    classRef: z.string().optional(),
    cohort: z.string().optional(),
  })
  .transform((value) => validateUsageEvent(value));

const OpaqueTextSchema = z
  .string()
  .regex(OPAQUE_TEXT)
  .refine(
    (value) => !HYGIENE_MARKER.test(value),
    'report text must not contain PII or credential markers',
  );

export const ScenarioFileSchema = z.strictObject({
  scenarioId: z.string().regex(OPAQUE_ID),
  description: OpaqueTextSchema,
  assumptions: z.array(OpaqueTextSchema).min(1),
  budget: z
    .strictObject({
      currency: z.string().regex(/^[A-Z]{3}$/),
      limitMicroUnits: z.string().regex(/^(0|[1-9][0-9]*)$/),
      onExceed: z.enum(['block', 'warn']),
      blockOnUnknownCost: z.boolean().optional(),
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
        blockOnUnknownCost: scenario.budget.blockOnUnknownCost,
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
