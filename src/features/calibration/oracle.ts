import {
  CEFR_DIMENSION_KEYS,
  RUBRIC_BANDS,
  RUBRIC_WEIGHTS,
  SUPPORTED_RUBRIC_VERSION,
  type CefrBand,
  type CefrDimensionKey,
  type RatingValue,
  type ScoreOutcome,
} from './fixture-schema';

/**
 * Independent exact-rational oracle for the iSERVE 6-dimension speaking rubric.
 * Deliberately does NOT import src/features/conversation/scoring.ts or any other
 * production scoring module; all arithmetic is reimplemented here from
 * docs/academic/cefr-speaking-rubric.md §2–3 and docs/AI_ARCHITECTURE.md §6.1.
 */

export interface ExactRational {
  num: bigint;
  den: bigint;
}

export interface SerializedExactRational {
  num: string;
  den: string;
}

export class CalibrationInputError extends Error {
  constructor(
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'CalibrationInputError';
  }
}

const DECIMAL_RE = /^(-)?(\d+)(?:\.(\d+))?$/;

function gcd(a: bigint, b: bigint): bigint {
  let x = a < 0n ? -a : a;
  let y = b < 0n ? -b : b;
  while (y !== 0n) {
    const next = x % y;
    x = y;
    y = next;
  }
  return x === 0n ? 1n : x;
}

function rat(num: bigint, den: bigint): ExactRational {
  if (den === 0n) {
    throw new CalibrationInputError('INVALID_RATIONAL', 'Zero denominator');
  }
  if (num === 0n) return { num: 0n, den: 1n };
  const sign = den < 0n ? -1n : 1n;
  const n = sign * num;
  const d = den < 0n ? -den : den;
  const g = gcd(n < 0n ? -n : n, d);
  return { num: n / g, den: d / g };
}

function parseDecimal(raw: string, label: string): ExactRational {
  const match = DECIMAL_RE.exec(raw.trim());
  if (!match) {
    throw new CalibrationInputError(
      'INVALID_DECIMAL',
      `Invalid ${label}: "${raw}"`,
    );
  }
  const sign = match[1] ? -1n : 1n;
  const frac = match[3] ?? '';
  const digits = BigInt((match[2] ?? '0') + frac);
  return rat(sign * digits, 10n ** BigInt(frac.length));
}

export function rationalToDecimal(
  r: ExactRational,
  maxFractionDigits = 12,
): string {
  const negative = r.num < 0n;
  const absNum = negative ? -r.num : r.num;
  const scale = 10n ** BigInt(maxFractionDigits);
  const scaled = absNum * scale;
  let rounded = scaled / r.den;
  if ((scaled % r.den) * 2n >= r.den) rounded += 1n;
  const whole = rounded / scale;
  const frac = rounded % scale;
  const prefix = negative && rounded !== 0n ? '-' : '';
  if (frac === 0n) return `${prefix}${whole}`;
  return `${prefix}${whole}.${frac.toString().padStart(maxFractionDigits, '0').replace(/0+$/, '')}`;
}

/** Half-up rounding to a fixed number of decimal places (display only). */
export function roundDecimalHalfUp(r: ExactRational, places: number): string {
  const scale = 10n ** BigInt(places);
  const negative = r.num < 0n;
  const absNum = negative ? -r.num : r.num;
  const scaled = absNum * scale;
  let rounded = scaled / r.den;
  if ((scaled % r.den) * 2n >= r.den) rounded += 1n;
  const whole = rounded / scale;
  const frac = (rounded % scale).toString().padStart(places, '0');
  const prefix = negative && rounded !== 0n ? '-' : '';
  return places === 0 ? `${prefix}${whole}` : `${prefix}${whole}.${frac}`;
}

function compare(a: ExactRational, b: ExactRational): -1 | 0 | 1 {
  const left = a.num * b.den;
  const right = b.num * a.den;
  return left < right ? -1 : left > right ? 1 : 0;
}

function serialize(r: ExactRational): SerializedExactRational {
  return { num: r.num.toString(), den: r.den.toString() };
}

export function assertSupportedRubricVersion(version: string): void {
  if (version !== SUPPORTED_RUBRIC_VERSION) {
    throw new CalibrationInputError(
      'UNSUPPORTED_RUBRIC_VERSION',
      `Unsupported rubric version: "${version}". Supported: ${SUPPORTED_RUBRIC_VERSION}`,
    );
  }
}

/** Validates the six proposed dimension weights as exact non-negative decimals totaling 100. */
export function assertValidWeights(
  weights: Readonly<Partial<Record<CefrDimensionKey, string>>> = RUBRIC_WEIGHTS,
): void {
  let total = rat(0n, 1n);
  for (const key of CEFR_DIMENSION_KEYS) {
    const raw = weights[key];
    if (raw === undefined) {
      throw new CalibrationInputError(
        'INVALID_WEIGHT',
        `Missing weight for ${key}`,
      );
    }
    const value = parseDecimal(raw, `weight for ${key}`);
    if (value.num <= 0n || compare(value, rat(100n, 1n)) > 0) {
      throw new CalibrationInputError(
        'INVALID_WEIGHT',
        `Weight out of range for ${key}: ${raw}`,
      );
    }
    total = rat(
      total.num * value.den + value.num * total.den,
      total.den * value.den,
    );
  }
  if (compare(total, rat(100n, 1n)) !== 0) {
    throw new CalibrationInputError(
      'INVALID_WEIGHT',
      `Weights must total 100, got ${rationalToDecimal(total)}`,
    );
  }
}

/** Classifies an unrounded weighted mean against the six reference bands. */
export function oracleClassifyBand(weightedMean: ExactRational): CefrBand {
  if (
    compare(weightedMean, rat(1n, 1n)) < 0 ||
    compare(weightedMean, rat(6n, 1n)) > 0
  ) {
    throw new CalibrationInputError(
      'OUT_OF_RANGE_MEAN',
      `Weighted mean out of [1, 6]: ${rationalToDecimal(weightedMean)}`,
    );
  }
  for (const entry of RUBRIC_BANDS) {
    const min = parseDecimal(entry.minInclusive, 'band minimum');
    const max = parseDecimal(entry.maxExclusiveOrInclusive, 'band maximum');
    const atLeastMin = compare(weightedMean, min) >= 0;
    const belowMax = entry.maxInclusive
      ? compare(weightedMean, max) <= 0
      : compare(weightedMean, max) < 0;
    if (atLeastMin && belowMax) return entry.band;
  }
  throw new CalibrationInputError(
    'UNCLASSIFIABLE_MEAN',
    'No band matched weighted mean',
  );
}

export interface OracleResult {
  status: 'completed' | 'withheld';
  finalScore: string | null;
  weightedMean: string | null;
  band: CefrBand | null;
  exactRational: {
    finalScore: SerializedExactRational;
    weightedMean: SerializedExactRational;
  } | null;
  displayScore: string | null;
}

/**
 * Computes the rubric outcome from six dimension ratings.
 * S = sum((rating / 6) * weight), M = S * 6 / 100.
 * Any NE withholds S, M and band without imputation.
 */
export function oracleCompute(
  ratings: Readonly<Partial<Record<CefrDimensionKey, RatingValue>>>,
  options: {
    rubricVersion?: string;
    weights?: Partial<Record<CefrDimensionKey, string>>;
  } = {},
): OracleResult {
  assertSupportedRubricVersion(
    options.rubricVersion ?? SUPPORTED_RUBRIC_VERSION,
  );
  const weights = options.weights ?? RUBRIC_WEIGHTS;
  assertValidWeights(weights);

  for (const key of CEFR_DIMENSION_KEYS) {
    if (!(key in ratings) || ratings[key] === undefined) {
      throw new CalibrationInputError(
        'MISSING_DIMENSION',
        `Missing rating for ${key}`,
      );
    }
    const value = ratings[key];
    if (
      value !== 'NE' &&
      (typeof value !== 'number' ||
        !Number.isInteger(value) ||
        value < 1 ||
        value > 6)
    ) {
      throw new CalibrationInputError(
        'INVALID_RATING',
        `Rating for ${key} must be integer 1..6 or NE, got ${String(value)}`,
      );
    }
  }

  if (CEFR_DIMENSION_KEYS.some((key) => ratings[key] === 'NE')) {
    return {
      status: 'withheld',
      finalScore: null,
      weightedMean: null,
      band: null,
      exactRational: null,
      displayScore: null,
    };
  }

  const six = rat(6n, 1n);
  const hundred = rat(100n, 1n);
  let total = rat(0n, 1n);
  for (const key of CEFR_DIMENSION_KEYS) {
    const rating = ratings[key] as number;
    const weight = parseDecimal(weights[key] ?? '', `weight for ${key}`);
    const weighted = rat(
      BigInt(rating) * weight.num * six.den,
      six.num * weight.den,
    );
    total = rat(
      total.num * weighted.den + weighted.num * total.den,
      total.den * weighted.den,
    );
  }
  const mean = rat(
    total.num * six.num * hundred.den,
    total.den * six.den * hundred.num,
  );
  const band = oracleClassifyBand(mean);

  return {
    status: 'completed',
    finalScore: rationalToDecimal(total),
    weightedMean: rationalToDecimal(mean),
    band,
    exactRational: {
      finalScore: serialize(total),
      weightedMean: serialize(mean),
    },
    displayScore: roundDecimalHalfUp(total, 2),
  };
}

export function oracleResultToOutcome(result: OracleResult): ScoreOutcome {
  if (result.status === 'withheld') {
    return {
      status: 'withheld',
      finalScore: null,
      weightedMean: null,
      band: null,
      exactRational: null,
    };
  }
  return {
    status: 'completed',
    finalScore: result.finalScore,
    weightedMean: result.weightedMean,
    band: result.band,
    exactRational: result.exactRational,
  };
}

/** Verifies a golden case's expected outcome against the independent oracle. */
export function verifyGoldenOutcome(
  ratings: Readonly<Partial<Record<CefrDimensionKey, RatingValue>>>,
  expected: ScoreOutcome,
  rubricVersion = SUPPORTED_RUBRIC_VERSION,
): { pass: boolean; differences: string[]; oracle: OracleResult } {
  const oracle = oracleCompute(ratings, { rubricVersion });
  const actual = oracleResultToOutcome(oracle);
  const differences: string[] = [];
  if (actual.status !== expected.status) {
    differences.push(
      `status: expected ${expected.status}, oracle ${actual.status}`,
    );
  }
  if (actual.finalScore !== expected.finalScore) {
    differences.push(
      `finalScore: expected ${expected.finalScore}, oracle ${actual.finalScore}`,
    );
  }
  if (actual.weightedMean !== expected.weightedMean) {
    differences.push(
      `weightedMean: expected ${expected.weightedMean}, oracle ${actual.weightedMean}`,
    );
  }
  if (actual.band !== expected.band) {
    differences.push(`band: expected ${expected.band}, oracle ${actual.band}`);
  }
  if (
    JSON.stringify(actual.exactRational) !==
    JSON.stringify(expected.exactRational)
  ) {
    differences.push(
      `exactRational: expected ${JSON.stringify(expected.exactRational)}, oracle ${JSON.stringify(actual.exactRational)}`,
    );
  }
  return { pass: differences.length === 0, differences, oracle };
}
