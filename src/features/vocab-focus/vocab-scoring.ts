import { z } from 'zod';
import type { NormalizedSpeechEvidence } from '../../contracts/dto';
import type { DomainFailure } from '../conversation/policy-gate';

/**
 * Authoritative scoring-policy metadata. A09 final scoring formulas and
 * best-attempt aggregation remain unapproved, so only explicitly synthetic
 * sessions may use this provisional item-decision policy.
 */

export const PROVISIONAL_VOCAB_SCORING_POLICY = {
  id: 'synthetic-provisional-v0',
  scope: 'synthetic_only',
  approvedForRealParticipants: false,
} as const;

export const VOCAB_POLICY_VERSION = 1 as const;

export const VOCAB_AGGREGATION_MODES = [
  'best',
  'latest',
  'average',
  'first',
] as const;

export type VocabAggregationMode = (typeof VOCAB_AGGREGATION_MODES)[number];

/** Exact decimal string in [0, 100]; avoids float drift in persisted policy. */

const decimalStringSchema = z
  .string()
  .regex(/^(0|[1-9][0-9]*)(\.[0-9]+)?$/)
  .refine((value) => {
    const [whole, fraction = ''] = value.split('.');
    return whole.length <= 3 && fraction.length <= 6 && Number(value) <= 100;
  }, 'Decimal score must be within 0..100 with at most 6 fractional digits');

type ExactDecimal = { units: bigint; scale: number };

function parseExactDecimal(value: string | number): ExactDecimal {
  const text = typeof value === 'number' ? String(value) : value;
  if (!/^(0|[1-9][0-9]*)(\.[0-9]+)?$/.test(text)) {
    throw new Error(`Invalid decimal: ${text}`);
  }
  const [whole, fraction = ''] = text.split('.');
  return { units: BigInt(whole + fraction), scale: fraction.length };
}

function rescale(value: ExactDecimal, scale: number): bigint {
  return value.scale <= scale
    ? value.units * 10n ** BigInt(scale - value.scale)
    : value.units / 10n ** BigInt(value.scale - scale);
}

function formatScaledDecimal(scaled: bigint, decimals: number): string {
  const asText = scaled.toString().padStart(decimals + 1, '0');
  return decimals === 0
    ? asText
    : `${asText.slice(0, -decimals)}.${asText.slice(-decimals)}`;
}

/** Normalize a persisted numeric string to a canonical decimal string. */

export function formatVocabDecimal(value: string | number): string {
  const text = typeof value === 'number' ? String(value) : value;
  const [whole, fraction = ''] = text.split('.');
  const trimmedFraction = fraction.replace(/0+$/, '');
  return trimmedFraction.length > 0 ? `${whole}.${trimmedFraction}` : whole;
}

/** Half-up rounding at an explicit number of decimals using integer math. */

export function roundDecimalHalfUp(
  value: string | number,
  decimals: number,
): string {
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 6) {
    throw new Error('Unsupported rounding decimals');
  }
  const exact = parseExactDecimal(value);
  const factor = 10n ** BigInt(decimals);
  const scaled = exact.units * factor;
  const divisor = 10n ** BigInt(exact.scale);
  const quotient = scaled / divisor;
  const remainder = scaled % divisor;
  const rounded = remainder * 2n >= divisor ? quotient + 1n : quotient;
  return formatScaledDecimal(rounded, decimals);
}

/**
 * Deterministic item-score aggregation for a configured synthetic fixture.
 * All item scores are exact decimals; `average` uses integer half-up division
 * rather than binary floating point. Unscored items never become zero.
 */

export function aggregateVocabScores(
  scores: ReadonlyArray<string | number>,
  policy: Pick<VocabAssessmentPolicy, 'aggregation' | 'roundingDecimals'>,
): string | null {
  if (scores.length === 0) return null;
  const exact = scores.map(parseExactDecimal);
  let chosen: ExactDecimal;
  switch (policy.aggregation) {
    case 'best':
      chosen = exact.reduce((a, b) =>
        rescale(a, Math.max(a.scale, b.scale)) >=
        rescale(b, Math.max(a.scale, b.scale))
          ? a
          : b,
      );
      break;
    case 'first':
      chosen = exact[0];
      break;
    case 'latest':
      chosen = exact[exact.length - 1];
      break;
    case 'average': {
      const scale = Math.max(
        ...exact.map((s) => s.scale),
        policy.roundingDecimals,
      );
      const total = exact.reduce((acc, s) => acc + rescale(s, scale), 0n);
      const divisor =
        BigInt(exact.length) * 10n ** BigInt(scale - policy.roundingDecimals);
      const quotient = total / divisor;
      const remainder = total % divisor;
      const rounded = remainder * 2n >= divisor ? quotient + 1n : quotient;
      return formatScaledDecimal(rounded, policy.roundingDecimals);
    }
  }
  return roundExactDecimal(chosen, policy.roundingDecimals);
}
function roundExactDecimal(value: ExactDecimal, decimals: number): string {
  if (value.scale <= decimals) {
    return formatScaledDecimal(
      value.units * 10n ** BigInt(decimals - value.scale),
      decimals,
    );
  }
  const divisor = 10n ** BigInt(value.scale - decimals);
  const quotient = value.units / divisor;
  const remainder = value.units % divisor;
  return formatScaledDecimal(
    remainder * 2n >= divisor ? quotient + 1n : quotient,
    decimals,
  );
}

/**
 * Versioned, synthetic-only policy object accepted from persisted
 * `vocab_configurations` policy columns. Nothing here approves an academic
 * formula for real participants; `approvalState` remains `synthetic_fixture`.
 */

export const vocabAssessmentPolicySchema = z
  .strictObject({
    version: z.literal(VOCAB_POLICY_VERSION),
    approvalState: z.literal('synthetic_fixture'),
    scope: z.literal('synthetic_only'),
    itemCount: z.number().int().positive(),
    maxAcademicAttempts: z.number().int().positive(),
    minimumScore: decimalStringSchema,
    retryThreshold: decimalStringSchema,
    aggregation: z.enum(VOCAB_AGGREGATION_MODES),
    roundingDecimals: z.number().int().min(0).max(6),
    textKinds: z.array(z.enum(['word', 'phrase', 'sentence'])).min(1),
  })
  .superRefine((policy, ctx) => {
    if (new Set(policy.textKinds).size !== policy.textKinds.length) {
      ctx.addIssue({
        code: 'custom',
        path: ['textKinds'],
        message: 'textKinds must not contain duplicates',
      });
    }
  });

export type VocabAssessmentPolicy = z.infer<typeof vocabAssessmentPolicySchema>;

export type VocabPolicyValidationResult =
  | { ok: true; policy: VocabAssessmentPolicy | null }
  | {
      ok: false;
      failure: DomainFailure;
    };

export interface VocabConfigPolicySource {
  itemCount: number | null;
  minimumScore: string | null;
  maxAcademicAttempts: number | null;
  selectionPolicy: unknown;
  progressionPolicy: unknown;
}

function policyFailure(message: string): DomainFailure {
  return {
    status: 409,
    code: 'ACADEMIC_POLICY_REQUIRED',
    detail: `Invalid Language Boost assessment policy: ${message}`,
  };
}

/**
 * Reads the versioned synthetic-only policy from `selectionPolicy` when
 * present, validates `progressionPolicy` shape, and refuses conflicts with
 * the sealed configuration columns. Absent policies stay unresolved
 * (`ok: true, policy: null`) and fail closed through existing config gates.
 */

export function validateVocabAssessmentPolicy(
  input: VocabConfigPolicySource,
): VocabPolicyValidationResult {
  const progression =
    input.progressionPolicy === null || input.progressionPolicy === undefined
      ? null
      : z
          .strictObject({ policyKey: z.string().min(1) })
          .safeParse(input.progressionPolicy);
  if (progression && !progression.success) {
    return { ok: false, failure: policyFailure('malformed progressionPolicy') };
  }
  if (input.selectionPolicy === null || input.selectionPolicy === undefined) {
    return { ok: true, policy: null };
  }

  const selectionParsed = z
    .strictObject({
      policyKey: z.string().min(1),
      assessmentPolicy: z.unknown().optional(),
    })
    .safeParse(input.selectionPolicy);

  if (!selectionParsed.success) {
    return { ok: false, failure: policyFailure('malformed selectionPolicy') };
  }

  const raw = selectionParsed.data.assessmentPolicy;
  if (raw === undefined) {
    return { ok: true, policy: null };
  }

  const parsed = vocabAssessmentPolicySchema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      failure: policyFailure(
        parsed.error.issues.map((i) => i.message).join('; '),
      ),
    };
  }
  const policy = parsed.data;
  if (input.minimumScore === null) {
    return {
      ok: false,
      failure: policyFailure(
        'configured minimumScore is required for an explicit policy',
      ),
    };
  }
  if (Number(policy.minimumScore) !== Number(input.minimumScore)) {
    return {
      ok: false,
      failure: policyFailure('minimumScore conflicts with configuration'),
    };
  }
  if (Number(policy.retryThreshold) > Number(policy.minimumScore)) {
    return {
      ok: false,
      failure: policyFailure('retryThreshold must be <= minimumScore'),
    };
  }
  if (
    policy.maxAcademicAttempts !== input.maxAcademicAttempts ||
    policy.itemCount !== input.itemCount
  ) {
    return {
      ok: false,
      failure: policyFailure(
        'policy conflicts with configured itemCount or maxAcademicAttempts',
      ),
    };
  }
  return { ok: true, policy };
}

export type VocabItemOutcome = 'passed' | 'exhausted' | 'in_progress';
/**
 * Pure retry/pass/exhaust decision for one assessed item. Pass at or above
 * `minimumScore`; exhaust below `retryThreshold` or at the attempt cap; retry
 * in between. The policy validator guarantees `retryThreshold <= minimumScore`.
 */
export function classifyVocabItemOutcome(input: {
  score: number;
  minimumScore: number;
  retryThreshold: number;
  nextAcademicNo: number;
  maxAcademicAttempts: number;
}): VocabItemOutcome {
  if (input.score >= input.minimumScore) return 'passed';
  if (
    input.score < input.retryThreshold ||
    input.nextAcademicNo >= input.maxAcademicAttempts
  ) {
    return 'exhausted';
  }
  return 'in_progress';
}
export type VocabScoringPolicyGate =
  | {
      ok: true;
      provisional: true;
      policyId: typeof PROVISIONAL_VOCAB_SCORING_POLICY.id;
    }
  | { ok: false; failure: DomainFailure };

/**
 * Runtime policy gate rechecked at session creation, attempt submission and
 * worker boundaries. Privacy/rubric approval and configured thresholds are not
 * substitutes for the missing A09 scoring-policy approval.
 */

export function assertVocabScoringAllowed(input: {
  synthetic: boolean;
}): VocabScoringPolicyGate {
  if (input.synthetic) {
    return {
      ok: true,
      provisional: true,
      policyId: PROVISIONAL_VOCAB_SCORING_POLICY.id,
    };
  }
  return {
    ok: false,
    failure: {
      status: 409,
      code: 'ACADEMIC_POLICY_REQUIRED',
      detail:
        'Real-participant Language Boost assessment requires an approved A09 scoring policy and real speech provider integration',
    },
  };
}

export type VocabAssessmentDecision =
  | {
      kind: 'technical_failed';
      failureCode: string;
      academicAttemptNo: null;
      score: null;
    }
  | {
      kind: 'insufficient';
      failureCode: string;
      academicAttemptNo: null;
      score: null;
    }
  | {
      kind: 'assessed';
      failureCode: null;
      score: number;
    };

/**
 * Minimal B05 speech-to-item boundary. This is deliberately not the final A09
 * scoring formula: it only normalizes raw provider evidence, preserves technical
 * and insufficient responses as non-academic outcomes, and requires the
 * pronunciation metric instead of silently substituting an arbitrary metric.
 * Threshold comparison and translation to item progression remain in the
 * lifecycle until A09 approves the final formula.
 */

export function decideVocabAssessment(
  evidence: NormalizedSpeechEvidence,
): VocabAssessmentDecision {
  if (evidence.status === 'technical_failed') {
    return {
      kind: 'technical_failed',
      failureCode: evidence.failureCode ?? 'SPEECH_PROVIDER_ERROR',
      academicAttemptNo: null,
      score: null,
    };
  }
  if (evidence.status === 'insufficient') {
    return {
      kind: 'insufficient',
      failureCode: evidence.failureCode ?? 'INSUFFICIENT_SPEECH',
      academicAttemptNo: null,
      score: null,
    };
  }
  const raw = evidence.metrics?.pronunciationScore ?? null;
  if (raw === null) {
    return {
      kind: 'insufficient',
      failureCode: 'PRONUNCIATION_METRIC_UNAVAILABLE',
      academicAttemptNo: null,
      score: null,
    };
  }
  const score = Number(raw);
  if (!Number.isFinite(score) || score < 0 || score > 100) {
    return {
      kind: 'insufficient',
      failureCode: 'PRONUNCIATION_METRIC_UNAVAILABLE',
      academicAttemptNo: null,
      score: null,
    };
  }
  return { kind: 'assessed', failureCode: null, score };
}
