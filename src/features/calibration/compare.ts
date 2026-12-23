import {
  CEFR_DIMENSION_KEYS,
  RUBRIC_WEIGHTS,
  type CefrDimensionKey,
  type GoldenDataset,
  type ObservedDataset,
  type RatingValue,
  type ScoreOutcome,
} from './fixture-schema';
import {
  CalibrationInputError,
  assertSupportedRubricVersion,
  oracleCompute,
  rationalToDecimal,
  type ExactRational,
} from './oracle';

export interface ToleranceConfig {
  readonly maxFinalScoreDelta?: number;
  readonly maxWeightedMeanDelta?: number;
}

export type ToleranceStatus =
  | { status: 'UNCONFIGURED'; reason: string }
  | { status: 'CONFIGURED'; config: Required<ToleranceConfig> };

export type ToleranceVerdict = 'NOT_ASSESSED' | 'PASS' | 'FAIL';

export interface DimensionDifference {
  dimension: CefrDimensionKey;
  weight: string;
  expectedRating: RatingValue | null;
  observedRating: RatingValue | null;
  expectedWeightedPoints: string | null;
  observedWeightedPoints: string | null;
  deltaWeightedPoints: string | null;
  ratingMismatch: boolean;
}

export interface CaseComparison {
  caseRef: string;
  rubricVersion: string;
  outcomeMatch: boolean;
  expected: ScoreOutcome;
  observed: ScoreOutcome;
  finalScoreDelta: string | null;
  weightedMeanDelta: string | null;
  bandDisagreement: boolean;
  bandDiscrepancy: { expected: string; observed: string } | null;
  classificationDiscrepancy: string | null;
  dimensionDifferences: DimensionDifference[];
  toleranceVerdict: ToleranceVerdict;
  toleranceReasons: string[];
}

export interface DescriptiveMetrics {
  mathematicallyApplicable: boolean;
  reason?: string;
  completedCaseCount?: number;
  maeFinalScore?: string;
  biasFinalScore?: string;
  maeWeightedMean?: string;
  biasWeightedMean?: string;
  agreementRate?: string;
  bandAgreementCount?: number;
}

export interface CalibrationReport {
  reportKind:
    | 'synthetic-golden-regression'
    | 'synthetic-observed-comparison'
    | 'human-labeled-comparison';
  syntheticOnly: boolean;
  academicValidationClaim: 'NONE_SYNTHETIC_ONLY';
  formatVersion: string;
  rubricVersion: string;
  goldenDatasetId: string;
  observedDatasetId: string | null;
  toleranceStatus: ToleranceStatus;
  totals: {
    cases: number;
    outcomeMatches: number;
    outcomeMismatches: number;
    bandDisagreements: number;
    classificationDiscrepancies: number;
    tolerancePass: number;
    toleranceFail: number;
    toleranceNotAssessed: number;
  };
  caseComparisons: CaseComparison[];
  descriptiveMetrics: DescriptiveMetrics;
  goldenVerification: {
    casesChecked: number;
    passed: number;
    failed: number;
    failures: { caseRef: string; differences: string[] }[];
  } | null;
}

export const ZERO: ExactRational = { num: 0n, den: 1n };
export const SIX: ExactRational = { num: 6n, den: 1n };

export function rat(num: bigint, den: bigint): ExactRational {
  if (den === 0n)
    throw new CalibrationInputError('INVALID_RATIONAL', 'Zero denominator');
  if (num === 0n) return ZERO;
  const sign = den < 0n ? -1n : 1n;
  const n = sign * num;
  const d = den < 0n ? -den : den;
  let x = n < 0n ? -n : n;
  let y = d;
  while (y !== 0n) {
    const next = x % y;
    x = y;
    y = next;
  }
  return { num: n / x, den: d / x };
}

export function fromDecimal(raw: string): ExactRational {
  const match = /^(-)?(\d+)(?:\.(\d+))?$/.exec(raw);
  if (!match)
    throw new CalibrationInputError(
      'INVALID_DECIMAL',
      `Invalid decimal: ${raw}`,
    );
  const frac = match[3] ?? '';
  const digits = BigInt((match[2] ?? '0') + frac);
  return rat((match[1] ? -1n : 1n) * digits, 10n ** BigInt(frac.length));
}

export function sub(a: ExactRational, b: ExactRational): ExactRational {
  return rat(a.num * b.den - b.num * a.den, a.den * b.den);
}

export function abs(a: ExactRational): ExactRational {
  return { num: a.num < 0n ? -a.num : a.num, den: a.den };
}

export function compare(a: ExactRational, b: ExactRational): -1 | 0 | 1 {
  const left = a.num * b.den;
  const right = b.num * a.den;
  return left < right ? -1 : left > right ? 1 : 0;
}

export function resolveTolerance(
  config: ToleranceConfig = {},
): ToleranceStatus {
  const hasScore = config.maxFinalScoreDelta !== undefined;
  const hasMean = config.maxWeightedMeanDelta !== undefined;
  if (!hasScore && !hasMean) {
    return {
      status: 'UNCONFIGURED',
      reason:
        'No tolerance configured. Pass/fail tolerance is NOT_ASSESSED; no default tolerance is invented.',
    };
  }
  if (!hasScore || !hasMean) {
    const missing = !hasScore ? 'maxFinalScoreDelta' : 'maxWeightedMeanDelta';
    return {
      status: 'UNCONFIGURED',
      reason: `Incomplete tolerance configuration: missing ${missing}. Pass/fail tolerance is NOT_ASSESSED.`,
    };
  }
  if (
    !Number.isFinite(config.maxFinalScoreDelta) ||
    config.maxFinalScoreDelta! < 0 ||
    !Number.isFinite(config.maxWeightedMeanDelta) ||
    config.maxWeightedMeanDelta! < 0
  ) {
    throw new CalibrationInputError(
      'INVALID_TOLERANCE',
      'Tolerances must be finite non-negative numbers',
    );
  }
  return {
    status: 'CONFIGURED',
    config: {
      maxFinalScoreDelta: config.maxFinalScoreDelta!,
      maxWeightedMeanDelta: config.maxWeightedMeanDelta!,
    },
  };
}
function weightedPoints(rating: RatingValue, weight: string): string | null {
  if (rating === 'NE') return null;
  const r = fromDecimal(String(rating));
  const w = fromDecimal(weight);
  return rationalToDecimal(rat(r.num * w.num, r.den * w.den * SIX.num));
}

function assessTolerance(
  finalScoreDelta: string | null,
  weightedMeanDelta: string | null,
  toleranceStatus: ToleranceStatus,
): ToleranceVerdict {
  if (toleranceStatus.status !== 'CONFIGURED') return 'NOT_ASSESSED';
  const { maxFinalScoreDelta, maxWeightedMeanDelta } = toleranceStatus.config;
  const scoreDelta =
    finalScoreDelta === null ? ZERO : abs(fromDecimal(finalScoreDelta));
  const meanDelta =
    weightedMeanDelta === null ? ZERO : abs(fromDecimal(weightedMeanDelta));
  const limitScore = fromDecimal(String(maxFinalScoreDelta));
  const limitMean = fromDecimal(String(maxWeightedMeanDelta));
  const scoreOk =
    compare(scoreDelta, limitScore) <= 0 ||
    (finalScoreDelta === null && weightedMeanDelta !== null);
  const meanOk =
    compare(meanDelta, limitMean) <= 0 ||
    (weightedMeanDelta === null && finalScoreDelta !== null);
  if (finalScoreDelta === null && weightedMeanDelta === null) return 'FAIL';
  return scoreOk && meanOk ? 'PASS' : 'FAIL';
}

function compareOutcomes(
  caseRef: string,
  rubricVersion: string,
  expected: ScoreOutcome,
  observed: ScoreOutcome,
  toleranceStatus: ToleranceStatus,
  expectedRatingsByCase: ReadonlyMap<string, Record<string, RatingValue>>,
  observedRatingsByCase: ReadonlyMap<string, Record<string, RatingValue>>,
): CaseComparison {
  const outcomeMatch = JSON.stringify(expected) === JSON.stringify(observed);
  const finalScoreDelta =
    expected.finalScore !== null && observed.finalScore !== null
      ? rationalToDecimal(
          sub(
            fromDecimal(observed.finalScore),
            fromDecimal(expected.finalScore),
          ),
        )
      : null;
  const weightedMeanDelta =
    expected.weightedMean !== null && observed.weightedMean !== null
      ? rationalToDecimal(
          sub(
            fromDecimal(observed.weightedMean),
            fromDecimal(expected.weightedMean),
          ),
        )
      : null;

  const bandDisagreement = expected.band !== observed.band;
  const bandDiscrepancy = bandDisagreement
    ? { expected: String(expected.band), observed: String(observed.band) }
    : null;
  let classificationDiscrepancy: string | null = null;
  if (expected.status !== observed.status) {
    classificationDiscrepancy = `status: expected ${expected.status}, observed ${observed.status}`;
  } else if (bandDisagreement) {
    classificationDiscrepancy = `band: expected ${expected.band}, observed ${observed.band}`;
  }

  const expectedRated =
    expected.exactRational !== null
      ? expectedRatingsByCase.get(caseRef)
      : undefined;
  const observedRated =
    observed.exactRational !== null
      ? observedRatingsByCase.get(caseRef)
      : undefined;
  const dimensionDifferences: DimensionDifference[] = [];
  for (const key of CEFR_DIMENSION_KEYS) {
    const weight = RUBRIC_WEIGHTS[key];
    const expectedRating = expectedRated?.[key] ?? null;
    const observedRating = observedRated?.[key] ?? null;
    const expectedWeightedPoints =
      expectedRating !== null ? weightedPoints(expectedRating, weight) : null;
    const observedWeightedPoints =
      observedRating !== null ? weightedPoints(observedRating, weight) : null;
    const deltaWeightedPoints =
      expectedWeightedPoints !== null && observedWeightedPoints !== null
        ? rationalToDecimal(
            sub(
              fromDecimal(observedWeightedPoints),
              fromDecimal(expectedWeightedPoints),
            ),
          )
        : null;
    dimensionDifferences.push({
      dimension: key,
      weight,
      expectedRating,
      observedRating,
      expectedWeightedPoints,
      observedWeightedPoints,
      deltaWeightedPoints,
      ratingMismatch: expectedRating !== observedRating,
    });
  }

  const toleranceVerdict: ToleranceVerdict =
    toleranceStatus.status === 'UNCONFIGURED' || outcomeMatch
      ? 'NOT_ASSESSED'
      : assessTolerance(finalScoreDelta, weightedMeanDelta, toleranceStatus);
  const toleranceReasons: string[] =
    toleranceStatus.status === 'UNCONFIGURED'
      ? [toleranceStatus.reason]
      : outcomeMatch
        ? ['Exact outcome match; tolerance comparison not needed.']
        : toleranceVerdict === 'PASS'
          ? ['Differences within explicitly configured tolerances.']
          : ['Differences exceed explicitly configured tolerances.'];

  return {
    caseRef,
    rubricVersion,
    outcomeMatch,
    expected,
    observed,
    finalScoreDelta,
    weightedMeanDelta,
    bandDisagreement,
    bandDiscrepancy,
    classificationDiscrepancy,
    dimensionDifferences,
    toleranceVerdict,
    toleranceReasons,
  };
}

function computeDescriptiveMetrics(
  comparisons: readonly CaseComparison[],
): DescriptiveMetrics {
  const comparable = comparisons.filter(
    (item) => item.finalScoreDelta !== null && item.weightedMeanDelta !== null,
  );
  if (comparable.length === 0) {
    return {
      mathematicallyApplicable: false,
      reason:
        'No case pair has both expected and observed numeric scores; MAE, bias and agreement rate are undefined.',
    };
  }
  let absScoreSum: ExactRational = ZERO;
  let signedScoreSum: ExactRational = ZERO;
  let absMeanSum: ExactRational = ZERO;
  let signedMeanSum: ExactRational = ZERO;
  let exactOutcomeCount = 0;
  let bandAgreementCount = 0;
  for (const item of comparable) {
    const scoreDelta = fromDecimal(item.finalScoreDelta!);
    const meanDelta = fromDecimal(item.weightedMeanDelta!);
    absScoreSum = rat(
      absScoreSum.num * abs(scoreDelta).den +
        abs(scoreDelta).num * absScoreSum.den,
      absScoreSum.den * abs(scoreDelta).den,
    );
    signedScoreSum = rat(
      signedScoreSum.num * scoreDelta.den + scoreDelta.num * signedScoreSum.den,
      signedScoreSum.den * scoreDelta.den,
    );
    absMeanSum = rat(
      absMeanSum.num * abs(meanDelta).den + abs(meanDelta).num * absMeanSum.den,
      absMeanSum.den * abs(meanDelta).den,
    );
    signedMeanSum = rat(
      signedMeanSum.num * meanDelta.den + meanDelta.num * signedMeanSum.den,
      signedMeanSum.den * meanDelta.den,
    );
    if (item.outcomeMatch) exactOutcomeCount += 1;
    if (!item.bandDisagreement) bandAgreementCount += 1;
  }
  const n = BigInt(comparable.length);
  const divByInt = (r: ExactRational, d: bigint): ExactRational =>
    rat(r.num, r.den * d);
  return {
    mathematicallyApplicable: true,
    completedCaseCount: comparable.length,
    maeFinalScore: rationalToDecimal(divByInt(absScoreSum, n), 6),
    biasFinalScore: rationalToDecimal(divByInt(signedScoreSum, n), 6),
    maeWeightedMean: rationalToDecimal(divByInt(absMeanSum, n), 6),
    biasWeightedMean: rationalToDecimal(divByInt(signedMeanSum, n), 6),
    agreementRate: rationalToDecimal(rat(BigInt(exactOutcomeCount), n), 6),
    bandAgreementCount,
  };
}

export interface BuildReportInput {
  goldenDataset: GoldenDataset;
  observedDataset?: ObservedDataset;
  tolerance?: ToleranceConfig;
}

export function buildCalibrationReport(
  input: BuildReportInput,
): CalibrationReport {
  assertSupportedRubricVersion(input.goldenDataset.rubricVersion);
  const toleranceStatus = resolveTolerance(input.tolerance);
  const observedDataset = input.observedDataset;
  if (observedDataset) {
    assertSupportedRubricVersion(observedDataset.rubricVersion);
    if (observedDataset.rubricVersion !== input.goldenDataset.rubricVersion) {
      throw new CalibrationInputError(
        'RUBRIC_VERSION_MISMATCH',
        'Golden and observed datasets must share a rubric version',
      );
    }
  }

  const expectedRatingsByCase = new Map<string, Record<string, RatingValue>>();
  const observedRatingsByCase = new Map<string, Record<string, RatingValue>>();
  const failures: { caseRef: string; differences: string[] }[] = [];
  let goldenPassed = 0;
  let goldenFailed = 0;
  for (const item of input.goldenDataset.cases) {
    const oracle = oracleCompute(item.ratings, {
      rubricVersion: item.rubricVersion,
    });
    const expectedOutcome: ScoreOutcome =
      oracle.status === 'withheld'
        ? {
            status: 'withheld',
            finalScore: null,
            weightedMean: null,
            band: null,
            exactRational: null,
          }
        : {
            status: 'completed',
            finalScore: oracle.finalScore,
            weightedMean: oracle.weightedMean,
            band: oracle.band,
            exactRational: oracle.exactRational,
          };
    const differences: string[] = [];
    if (JSON.stringify(expectedOutcome) !== JSON.stringify(item.expected)) {
      differences.push(
        `expected outcome disagrees with independent oracle: ${JSON.stringify(item.expected)} vs ${JSON.stringify(expectedOutcome)}`,
      );
    }
    if (differences.length === 0) goldenPassed += 1;
    else {
      goldenFailed += 1;
      failures.push({ caseRef: item.caseRef, differences });
    }
    expectedRatingsByCase.set(item.caseRef, item.ratings);
  }

  const caseComparisons: CaseComparison[] = [];
  if (observedDataset) {
    const goldenByRef = new Map(
      input.goldenDataset.cases.map((item) => [item.caseRef, item]),
    );
    for (const item of observedDataset.cases) {
      const golden = goldenByRef.get(item.caseRef);
      if (!golden) {
        throw new CalibrationInputError(
          'UNKNOWN_CASE_REF',
          `Observed case ${item.caseRef} has no matching golden case`,
        );
      }
      if (golden.rubricVersion !== item.rubricVersion) {
        throw new CalibrationInputError(
          'RUBRIC_VERSION_MISMATCH',
          `Case ${item.caseRef} rubric version mismatch`,
        );
      }
      observedRatingsByCase.set(item.caseRef, item.ratings);
      caseComparisons.push(
        compareOutcomes(
          item.caseRef,
          item.rubricVersion,
          golden.expected,
          item.observed,
          toleranceStatus,
          expectedRatingsByCase,
          observedRatingsByCase,
        ),
      );
    }
  }

  const totals = {
    cases: input.goldenDataset.cases.length,
    outcomeMatches: caseComparisons.filter((c) => c.outcomeMatch).length,
    outcomeMismatches: caseComparisons.filter((c) => !c.outcomeMatch).length,
    bandDisagreements: caseComparisons.filter((c) => c.bandDisagreement).length,
    classificationDiscrepancies: caseComparisons.filter(
      (c) => c.classificationDiscrepancy !== null,
    ).length,
    tolerancePass: caseComparisons.filter((c) => c.toleranceVerdict === 'PASS')
      .length,
    toleranceFail: caseComparisons.filter((c) => c.toleranceVerdict === 'FAIL')
      .length,
    toleranceNotAssessed: caseComparisons.filter(
      (c) => c.toleranceVerdict === 'NOT_ASSESSED',
    ).length,
  };

  const descriptiveMetrics = observedDataset
    ? computeDescriptiveMetrics(caseComparisons)
    : {
        mathematicallyApplicable: false,
        reason:
          'No observed dataset supplied; descriptive comparison metrics are undefined.',
      };

  return {
    reportKind:
      observedDataset === undefined
        ? 'synthetic-golden-regression'
        : observedDataset.datasetKind === 'human-labeled'
          ? 'human-labeled-comparison'
          : 'synthetic-observed-comparison',
    syntheticOnly:
      observedDataset === undefined ||
      observedDataset.datasetKind === 'synthetic-observed',
    academicValidationClaim: 'NONE_SYNTHETIC_ONLY',
    formatVersion: input.goldenDataset.formatVersion,
    rubricVersion: input.goldenDataset.rubricVersion,
    goldenDatasetId: input.goldenDataset.datasetId,
    observedDatasetId: observedDataset?.datasetId ?? null,
    toleranceStatus,
    totals,
    caseComparisons,
    descriptiveMetrics,
    goldenVerification: {
      casesChecked: input.goldenDataset.cases.length,
      passed: goldenPassed,
      failed: goldenFailed,
      failures,
    },
  };
}
