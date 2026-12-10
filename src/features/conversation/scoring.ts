import type { CriterionJudgment } from '../../contracts/dto';

export type CefrLevel = 'A1' | 'A2' | 'B1' | 'B2' | 'C1' | 'C2';

export interface Rational {
  num: bigint;
  den: bigint;
}

export interface SerializedRational {
  num: string;
  den: string;
}

export interface RubricCriterionSpec {
  id: string;
  criterionKey: string;
  required: boolean;
  ratingMin: string;
  ratingMax: string;
  ratingStep: string;
  weight: string;
}

export interface ComputedDimensionScore {
  criterionId: string;
  criterionKey: string;
  evidenceStatus: CriterionJudgment['evidenceStatus'];
  rating: string | null;
  weightedScore: string | null;
  feedback: string | null;
  supportingReferences: string[];
}

export type ConversationScoreOutcome =
  | {
      status: 'completed';
      finalScore: string;
      weightedMean: string;
      cefrLevel: CefrLevel;
      exactRational: {
        finalScore: SerializedRational;
        weightedMean: SerializedRational;
      };
      dimensionScores: ComputedDimensionScore[];
    }
  | {
      status: 'withheld';
      finalScore: null;
      weightedMean: null;
      cefrLevel: null;
      exactRational: null;
      dimensionScores: ComputedDimensionScore[];
    };

const DECIMAL_RE = /^(-)?(\d+)(?:\.(\d+))?$/;

function gcd(a: bigint, b: bigint): bigint {
  let x = a < 0n ? -a : a;
  let y = b < 0n ? -b : b;
  while (y !== 0n) {
    const t = x % y;
    x = y;
    y = t;
  }
  return x === 0n ? 1n : x;
}

export function normalizeRational(num: bigint, den: bigint): Rational {
  if (den === 0n) {
    throw new Error('Division by zero in rational arithmetic');
  }
  if (num === 0n) {
    return { num: 0n, den: 1n };
  }
  const signedNum = den < 0n ? -num : num;
  const positiveDen = den < 0n ? -den : den;
  const factor = gcd(signedNum, positiveDen);
  return {
    num: signedNum / factor,
    den: positiveDen / factor,
  };
}

export function parseDecimalToRational(raw: string): Rational {
  const trimmed = raw.trim();
  const match = DECIMAL_RE.exec(trimmed);
  if (!match) {
    throw new Error(`Invalid decimal literal: "${raw}"`);
  }
  const sign = match[1] ? -1n : 1n;
  const intPart = match[2] ?? '0';
  const fracPart = match[3] ?? '';
  const scale = 10n ** BigInt(fracPart.length);
  const digits = BigInt(intPart + fracPart);
  return normalizeRational(sign * digits, scale);
}

export function addRationals(a: Rational, b: Rational): Rational {
  return normalizeRational(a.num * b.den + b.num * a.den, a.den * b.den);
}

export function subRationals(a: Rational, b: Rational): Rational {
  return normalizeRational(a.num * b.den - b.num * a.den, a.den * b.den);
}

export function mulRationals(a: Rational, b: Rational): Rational {
  return normalizeRational(a.num * b.num, a.den * b.den);
}

export function divRationals(a: Rational, b: Rational): Rational {
  if (b.num === 0n) {
    throw new Error('Division by zero in rational arithmetic');
  }
  return normalizeRational(a.num * b.den, a.den * b.num);
}

export function compareRationals(a: Rational, b: Rational): -1 | 0 | 1 {
  const left = a.num * b.den;
  const right = b.num * a.den;
  if (left < right) return -1;
  if (left > right) return 1;
  return 0;
}

export function isIntegerRational(r: Rational): boolean {
  return r.den === 1n;
}

/**
 * Formats an exact rational to a finite decimal string (rounding half-up at
 * `maxFractionDigits` only when needed) and strips trailing fractional zeros
 * so PostgreSQL `numeric` values store without artificial precision noise.
 */
export function formatRationalDecimal(
  r: Rational,
  maxFractionDigits = 12,
): string {
  const negative = r.num < 0n;
  const absNum = negative ? -r.num : r.num;
  const scale = 10n ** BigInt(maxFractionDigits);
  const scaled = absNum * scale;
  let roundedScaled = scaled / r.den;
  const remainder = scaled % r.den;
  if (remainder * 2n >= r.den) {
    roundedScaled += 1n;
  }

  const whole = roundedScaled / scale;
  const frac = roundedScaled % scale;
  const prefix = negative && roundedScaled !== 0n ? '-' : '';

  if (frac === 0n) {
    return `${prefix}${whole.toString()}`;
  }

  const fracPadded = frac.toString().padStart(maxFractionDigits, '0');
  const fracTrimmed = fracPadded.replace(/0+$/, '');
  return `${prefix}${whole.toString()}.${fracTrimmed}`;
}

const BAND_ONE = { num: 1n, den: 1n };
const BAND_ONE_HALF = { num: 3n, den: 2n };
const BAND_TWO_HALF = { num: 5n, den: 2n };
const BAND_THREE_HALF = { num: 7n, den: 2n };
const BAND_FOUR_HALF = { num: 9n, den: 2n };
const BAND_FIVE_HALF = { num: 11n, den: 2n };
const BAND_SIX = { num: 6n, den: 1n };
const SIX = { num: 6n, den: 1n };
const HUNDRED = { num: 100n, den: 1n };

/**
 * Classifies unrounded rational weighted mean `M` against the reference bands
 * in `docs/AI_ARCHITECTURE.md` §6.1:
 * A1 [1, 1.5), A2 [1.5, 2.5), B1 [2.5, 3.5), B2 [3.5, 4.5), C1 [4.5, 5.5), C2 [5.5, 6].
 */
export function classifyCefrLevel(weightedMean: Rational): CefrLevel {
  if (
    compareRationals(weightedMean, BAND_ONE) < 0 ||
    compareRationals(weightedMean, BAND_SIX) > 0
  ) {
    throw new Error(
      `Weighted mean ${weightedMean.num}/${weightedMean.den} out of [1, 6] CEFR range`,
    );
  }
  if (compareRationals(weightedMean, BAND_ONE_HALF) < 0) return 'A1';
  if (compareRationals(weightedMean, BAND_TWO_HALF) < 0) return 'A2';
  if (compareRationals(weightedMean, BAND_THREE_HALF) < 0) return 'B1';
  if (compareRationals(weightedMean, BAND_FOUR_HALF) < 0) return 'B2';
  if (compareRationals(weightedMean, BAND_FIVE_HALF) < 0) return 'C1';
  return 'C2';
}

/**
 * Deterministic backend CEFR scoring (`docs/AI_ARCHITECTURE.md` §6.1).
 * Withholds aggregate score and CEFR estimate if any required dimension is NE.
 */
export function computeConversationScore(
  criteria: readonly RubricCriterionSpec[],
  judgments: readonly CriterionJudgment[],
): ConversationScoreOutcome {
  const byKey = new Map(judgments.map((j) => [j.criterionKey, j]));

  let hasRequiredNe = false;
  let totalScoreRational: Rational = { num: 0n, den: 1n };
  let ratedWeightSum: Rational = { num: 0n, den: 1n };
  const dimensionScores: ComputedDimensionScore[] = [];

  for (const criterion of criteria) {
    const judgment = byKey.get(criterion.criterionKey);
    if (!judgment) {
      throw new Error(
        `Missing judgment for criterion ${criterion.criterionKey}`,
      );
    }

    if (judgment.evidenceStatus !== 'rated') {
      if (criterion.required && judgment.evidenceStatus === 'ne') {
        hasRequiredNe = true;
      }
      dimensionScores.push({
        criterionId: criterion.id,
        criterionKey: criterion.criterionKey,
        evidenceStatus: judgment.evidenceStatus,
        rating: null,
        weightedScore: null,
        feedback: judgment.feedback,
        supportingReferences: judgment.supportingReferences,
      });
      continue;
    }

    if (judgment.rating === null) {
      throw new Error(
        `Rated criterion ${criterion.criterionKey} has null rating`,
      );
    }

    const ratingR = parseDecimalToRational(judgment.rating);
    const weightR = parseDecimalToRational(criterion.weight);
    const weightedR = mulRationals(divRationals(ratingR, SIX), weightR);

    totalScoreRational = addRationals(totalScoreRational, weightedR);
    ratedWeightSum = addRationals(ratedWeightSum, weightR);

    dimensionScores.push({
      criterionId: criterion.id,
      criterionKey: criterion.criterionKey,
      evidenceStatus: 'rated',
      rating: formatRationalDecimal(ratingR, 6),
      weightedScore: formatRationalDecimal(weightedR, 12),
      feedback: judgment.feedback,
      supportingReferences: judgment.supportingReferences,
    });
  }

  if (hasRequiredNe) {
    return {
      status: 'withheld',
      finalScore: null,
      weightedMean: null,
      cefrLevel: null,
      exactRational: null,
      dimensionScores,
    };
  }

  if (compareRationals(ratedWeightSum, HUNDRED) !== 0) {
    throw new Error(
      `Rated rubric weights must total 100 (got ${ratedWeightSum.num}/${ratedWeightSum.den})`,
    );
  }

  const weightedMeanRational = divRationals(
    mulRationals(totalScoreRational, SIX),
    HUNDRED,
  );
  const cefrLevel = classifyCefrLevel(weightedMeanRational);

  return {
    status: 'completed',
    finalScore: formatRationalDecimal(totalScoreRational, 12),
    weightedMean: formatRationalDecimal(weightedMeanRational, 12),
    cefrLevel,
    exactRational: {
      finalScore: {
        num: totalScoreRational.num.toString(),
        den: totalScoreRational.den.toString(),
      },
      weightedMean: {
        num: weightedMeanRational.num.toString(),
        den: weightedMeanRational.den.toString(),
      },
    },
    dimensionScores,
  };
}
