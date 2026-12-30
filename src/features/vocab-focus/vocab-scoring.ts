import { z } from 'zod';
import type {
  NormalizedSpeechEvidence,
  SpeechMetrics,
} from '../../contracts/dto';
import type { DomainFailure } from '../conversation/policy-gate';

export const VOCAB_POLICY_VERSION = 1 as const;
export const DEFAULT_VOCAB_MIN_PASSING_SCORE = 75;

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

export interface VocabPronunciationDiagnostics {
  wordCount: number;
  baseScore: number;
  finalScore: number;
  mispronouncedWords: string[];
  omittedWords: string[];
  lexicalMismatch: boolean;
  lexicalSimilarity: number | null;
  recognizedText: string | null;
  weakPhonemeRatio: number | null;
}

export type VocabAssessmentDecision =
  | {
      kind: 'technical_failed';
      failureCode: string;
      academicAttemptNo: null;
      score: null;
      diagnostics?: undefined;
    }
  | {
      kind: 'insufficient';
      failureCode: string;
      academicAttemptNo: null;
      score: null;
      diagnostics?: undefined;
    }
  | {
      kind: 'assessed';
      failureCode: null;
      score: number;
      diagnostics?: VocabPronunciationDiagnostics;
    };

function normalizeLexicalText(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s']/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function levenshteinDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  let curr = new Array<number>(b.length + 1);
  for (let i = 1; i <= a.length; i += 1) {
    curr[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    [prev, curr] = [curr, prev];
  }
  return prev[b.length];
}

export function computeLexicalSimilarity(a: string, b: string): number {
  const normA = normalizeLexicalText(a);
  const normB = normalizeLexicalText(b);
  if (normA.length === 0 && normB.length === 0) return 1;
  const maxLen = Math.max(normA.length, normB.length);
  if (maxLen === 0) return 1;
  return Number(
    Math.max(0, 1 - levenshteinDistance(normA, normB) / maxLen).toFixed(4),
  );
}

function parseMetricNumber(raw: string | null | undefined): number | null {
  if (raw === null || raw === undefined) return null;
  const value = Number(raw);
  return Number.isFinite(value) && value >= 0 && value <= 100 ? value : null;
}

function computeWeightedBaseScore(
  terms: Array<{ value: number | null; weight: number }>,
): number | null {
  let weightedSum = 0;
  let availableWeight = 0;
  for (const term of terms) {
    if (term.value === null) continue;
    weightedSum += term.value * term.weight;
    availableWeight += term.weight;
  }
  if (availableWeight <= 0) return null;
  return weightedSum / availableWeight;
}

/**
 * Provisional length-adaptive Language Boost pronunciation scoring (aligned
 * with AI_EVALUATION.md / ADR-043; official researcher calibration remains
 * open under O-06).
 *
 * - 1 word: 0.90 * accuracy + 0.10 * completeness (clamped <= accuracy when completeness > accuracy)
 * - 2 words: 0.75 * accuracy + 0.25 * completeness (clamped <= accuracy + 3 when completeness > accuracy)
 * - >= 3 words: 0.55 * accuracy + 0.20 * completeness + 0.15 * fluency + 0.10 * prosody
 *
 * Hard guards prevent clearly mispronounced or lexically mismatched words
 * (e.g. "Disfashion" for "Dissatisfaction") from passing on an inflated raw
 * Azure PronScore or trivial completeness=100.
 */
export function computeVocabItemScore(input: {
  referenceText: string;
  metrics: SpeechMetrics;
}): { score: number; diagnostics: VocabPronunciationDiagnostics } | null {
  const normalizedRef = normalizeLexicalText(input.referenceText);
  const wordCount = Math.max(
    1,
    normalizedRef.length > 0 ? normalizedRef.split(' ').length : 1,
  );

  const accuracy = parseMetricNumber(input.metrics.accuracyScore);
  const completeness = parseMetricNumber(input.metrics.completenessScore);
  const fluency = parseMetricNumber(input.metrics.fluencyScore);
  const prosody = parseMetricNumber(input.metrics.prosodyScore);
  const fallbackPron = parseMetricNumber(input.metrics.pronunciationScore);

  let baseScore: number | null;
  if (wordCount === 1) {
    baseScore = computeWeightedBaseScore([
      { value: accuracy, weight: 0.9 },
      { value: completeness, weight: 0.1 },
    ]);
    if (
      baseScore !== null &&
      accuracy !== null &&
      completeness !== null &&
      completeness > accuracy
    ) {
      baseScore = Math.min(baseScore, accuracy);
    }
  } else if (wordCount === 2) {
    baseScore = computeWeightedBaseScore([
      { value: accuracy, weight: 0.75 },
      { value: completeness, weight: 0.25 },
    ]);
    if (
      baseScore !== null &&
      accuracy !== null &&
      completeness !== null &&
      completeness > accuracy
    ) {
      baseScore = Math.min(baseScore, accuracy + 3);
    }
  } else {
    baseScore = computeWeightedBaseScore([
      { value: accuracy, weight: 0.55 },
      { value: completeness, weight: 0.2 },
      { value: fluency, weight: 0.15 },
      { value: prosody, weight: 0.1 },
    ]);
  }

  if (baseScore === null) {
    baseScore = fallbackPron;
  }
  if (baseScore === null) {
    return null;
  }

  const mispronouncedWords: string[] = [];
  const omittedWords: string[] = [];
  let totalPhonemes = 0;
  let weakPhonemes = 0;
  let minPhonemeScore: number | null = null;

  for (const word of input.metrics.words ?? []) {
    const errorType = word.errorType?.trim().toLowerCase() ?? '';
    if (errorType === 'mispronunciation') {
      mispronouncedWords.push(word.word);
    } else if (errorType === 'omission') {
      omittedWords.push(word.word);
    }
    for (const phoneme of word.phonemes ?? []) {
      const pScore = parseMetricNumber(phoneme.accuracyScore);
      if (pScore === null) continue;
      totalPhonemes += 1;
      if (pScore < 60) weakPhonemes += 1;
      if (minPhonemeScore === null || pScore < minPhonemeScore) {
        minPhonemeScore = pScore;
      }
    }
  }

  const recognizedText = input.metrics.recognizedText?.trim() || null;
  const lexicalSimilarity =
    recognizedText !== null
      ? computeLexicalSimilarity(recognizedText, input.referenceText)
      : null;
  const lexicalMismatch =
    lexicalSimilarity !== null &&
    (wordCount === 1 ? lexicalSimilarity < 0.85 : lexicalSimilarity < 0.75);
  const weakPhonemeRatio =
    totalPhonemes > 0
      ? Number((weakPhonemes / totalPhonemes).toFixed(4))
      : null;

  let finalScore = baseScore;
  const errorCount = mispronouncedWords.length + omittedWords.length;

  if (lexicalMismatch && lexicalSimilarity !== null) {
    finalScore = Math.min(
      finalScore * lexicalSimilarity,
      wordCount === 1 ? 50 : 60,
    );
  }

  if (errorCount > 0) {
    if (wordCount === 1) {
      finalScore = Math.min(finalScore, 55);
    } else {
      const affectedRatio = Math.min(1, errorCount / wordCount);
      finalScore = finalScore * (1 - 0.5 * affectedRatio);
      if (omittedWords.length > 0 && affectedRatio >= 0.5) {
        finalScore = Math.min(finalScore, 55);
      }
    }
  }

  if (wordCount === 1 && minPhonemeScore !== null && minPhonemeScore < 35) {
    finalScore = Math.min(finalScore, 65);
  }

  if (weakPhonemeRatio !== null && weakPhonemeRatio >= 0.2) {
    finalScore = Math.min(finalScore, wordCount === 1 ? 65 : 70);
  }

  const clampedBase = Number(Math.max(0, Math.min(100, baseScore)).toFixed(2));
  const clampedFinal = Number(
    Math.max(0, Math.min(100, finalScore)).toFixed(2),
  );

  return {
    score: clampedFinal,
    diagnostics: {
      wordCount,
      baseScore: clampedBase,
      finalScore: clampedFinal,
      mispronouncedWords,
      omittedWords,
      lexicalMismatch,
      lexicalSimilarity,
      recognizedText,
      weakPhonemeRatio,
    },
  };
}

/**
 * Minimal B05 speech-to-item boundary. It normalizes raw provider evidence,
 * preserves technical and insufficient responses as non-academic outcomes,
 * and applies length-adaptive scoring plus mispronunciation guards when a
 * reference text is supplied.
 */

export function decideVocabAssessment(
  evidence: NormalizedSpeechEvidence,
  options?: { referenceText?: string },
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

  if (options?.referenceText && evidence.metrics) {
    const computed = computeVocabItemScore({
      referenceText: options.referenceText,
      metrics: evidence.metrics,
    });
    if (!computed) {
      return {
        kind: 'insufficient',
        failureCode: 'PRONUNCIATION_METRIC_UNAVAILABLE',
        academicAttemptNo: null,
        score: null,
      };
    }
    return {
      kind: 'assessed',
      failureCode: null,
      score: computed.score,
      diagnostics: computed.diagnostics,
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
