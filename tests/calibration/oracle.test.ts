import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import {
  goldenDatasetSchema,
  observedDatasetSchema,
  type GoldenDataset,
} from '../../src/features/calibration/fixture-schema';
import {
  CalibrationInputError,
  assertSupportedRubricVersion,
  assertValidWeights,
  oracleClassifyBand,
  oracleCompute,
  oracleResultToOutcome,
  rationalToDecimal,
  roundDecimalHalfUp,
  verifyGoldenOutcome,
} from '../../src/features/calibration/oracle';
import {
  computeConversationScore,
  parseDecimalToRational,
  type RubricCriterionSpec,
} from '../../src/features/conversation/scoring';
import { enforceSpeechPronunciationPolicy } from '../../src/features/conversation/judgment-validator';

const GOLDEN_PATH = 'tests/calibration/fixtures/golden-dataset.json';
const DATASET: GoldenDataset = goldenDatasetSchema.parse(
  JSON.parse(readFileSync(GOLDEN_PATH, 'utf8')) as unknown,
);
const CASE = (ref: string) => {
  const found = DATASET.cases.find((item) => item.caseRef === ref);
  if (!found) throw new Error(`Missing fixture case ${ref}`);
  return found;
};

const CRITERIA: RubricCriterionSpec[] = [
  {
    id: 'c1',
    criterionKey: 'coherence',
    required: true,
    ratingMin: '1',
    ratingMax: '6',
    ratingStep: '1',
    weight: '15',
  },
  {
    id: 'c2',
    criterionKey: 'fluency',
    required: true,
    ratingMin: '1',
    ratingMax: '6',
    ratingStep: '1',
    weight: '20',
  },
  {
    id: 'c3',
    criterionKey: 'pronunciation',
    required: true,
    ratingMin: '1',
    ratingMax: '6',
    ratingStep: '1',
    weight: '15',
  },
  {
    id: 'c4',
    criterionKey: 'grammar',
    required: true,
    ratingMin: '1',
    ratingMax: '6',
    ratingStep: '1',
    weight: '15',
  },
  {
    id: 'c5',
    criterionKey: 'vocabulary',
    required: true,
    ratingMin: '1',
    ratingMax: '6',
    ratingStep: '1',
    weight: '15',
  },
  {
    id: 'c6',
    criterionKey: 'interaction',
    required: true,
    ratingMin: '1',
    ratingMax: '6',
    ratingStep: '1',
    weight: '20',
  },
];

describe('P06-A01..A06 fixture format, golden example, scale and boundaries', () => {
  test('synthetic golden dataset is versioned, separated from human data and unique', () => {
    expect(DATASET.formatVersion).toBe('1.0.0');
    expect(DATASET.rubricVersion).toBe('iserve-cefr-speaking-1.0');
    expect(DATASET.datasetKind).toBe('synthetic-golden');
    expect(new Set(DATASET.cases.map((c) => c.caseRef)).size).toBe(
      DATASET.cases.length,
    );
    expect(DATASET.cases.every((c) => c.caseRef.startsWith('SYN-'))).toBe(true);
    expect(
      DATASET.cases.every((c) => c.rubricVersion === DATASET.rubricVersion),
    ).toBe(true);
  });

  test('every golden case expected outcome matches the independent oracle', () => {
    for (const item of DATASET.cases) {
      const verification = verifyGoldenOutcome(
        item.ratings,
        item.expected,
        item.rubricVersion,
      );
      expect({
        caseRef: item.caseRef,
        differences: verification.differences,
      }).toEqual({
        caseRef: item.caseRef,
        differences: [],
      });
    }
  });

  test('worked example [4,3,4,3,4,4] gives 365/6, M=3.65, displayed 60.83, B2', () => {
    const item = CASE('SYN-GOLDEN-EXAMPLE');
    const result = oracleCompute(item.ratings);
    expect(result.status).toBe('completed');
    expect(result.finalScore).toBe('60.833333333333');
    expect(result.displayScore).toBe('60.83');
    expect(result.weightedMean).toBe('3.65');
    expect(result.band).toBe('B2');
    expect(result.exactRational).toEqual({
      finalScore: { num: '365', den: '6' },
      weightedMean: { num: '73', den: '20' },
    });
  });

  test('minimum is 100/6 (16.67 displayed), not zero; maximum is 100', () => {
    const min = oracleCompute(CASE('SYN-MIN').ratings);
    expect(min.finalScore).toBe('16.666666666667');
    expect(min.displayScore).toBe('16.67');
    expect(min.weightedMean).toBe('1');
    expect(min.band).toBe('A1');
    const max = oracleCompute(CASE('SYN-MAX').ratings);
    expect(max.finalScore).toBe('100');
    expect(max.weightedMean).toBe('6');
    expect(max.band).toBe('C2');
  });

  test('all six band boundaries: below, exactly at, above', () => {
    expect(CASE('SYN-A1-BELOW').expected.band).toBe('A1');
    expect(CASE('SYN-A2-AT').expected.band).toBe('A2');
    expect(CASE('SYN-A2-BELOW').expected.band).toBe('A2');
    expect(CASE('SYN-B1-AT').expected.band).toBe('B1');
    expect(CASE('SYN-B1-BELOW').expected.band).toBe('B1');
    expect(CASE('SYN-B2-AT').expected.band).toBe('B2');
    expect(CASE('SYN-B2-BELOW').expected.band).toBe('B2');
    expect(CASE('SYN-C1-AT').expected.band).toBe('C1');
    expect(CASE('SYN-C1-BELOW').expected.band).toBe('C1');
    expect(CASE('SYN-C2-AT').expected.band).toBe('C2');
    expect(CASE('SYN-C2-BELOW').expected.band).toBe('C1');

    const rationalBand = (value: string) =>
      oracleClassifyBand(parseDecimalToRational(value));
    expect(rationalBand('1')).toBe('A1');
    expect(rationalBand('1.499999999999')).toBe('A1');
    expect(rationalBand('1.5')).toBe('A2');
    expect(rationalBand('2.5')).toBe('B1');
    expect(rationalBand('3.5')).toBe('B2');
    expect(rationalBand('4.5')).toBe('C1');
    expect(rationalBand('5.5')).toBe('C2');
    expect(rationalBand('6')).toBe('C2');
    expect(() => rationalBand('0.999999999999')).toThrow(CalibrationInputError);
    expect(() => rationalBand('6.000000000001')).toThrow(CalibrationInputError);
  });

  test('oracle matches the production scorer on golden, boundary, NE and precision cases', () => {
    for (const item of DATASET.cases) {
      const judgments = CRITERIA.map((criterion) => {
        const rating =
          item.ratings[criterion.criterionKey as keyof typeof item.ratings];
        return {
          criterionKey: criterion.criterionKey,
          evidenceStatus: (rating === 'NE' ? 'ne' : 'rated') as 'ne' | 'rated',
          rating: rating === 'NE' ? null : String(rating),
          feedback: null,
          supportingReferences: [],
        };
      });
      const production = computeConversationScore(CRITERIA, judgments);
      const oracleOutcome = oracleResultToOutcome(oracleCompute(item.ratings));
      expect({
        caseRef: item.caseRef,
        status: production.status,
        finalScore: production.finalScore,
        weightedMean: production.weightedMean,
        band: production.cefrLevel,
        exactRational: production.exactRational,
      }).toEqual({ caseRef: item.caseRef, ...oracleOutcome });
    }
  });
});

describe('P06-A07..A10 rounding, NE, audio, invalid input and rubric version', () => {
  test('rounding and float regression: display half-up, classification uses exact rationals', () => {
    expect(
      rationalToDecimal(parseDecimalToRational('60.833333333333333333')),
    ).toBe('60.833333333333');
    expect(
      roundDecimalHalfUp(parseDecimalToRational('60.833333333333333333'), 2),
    ).toBe('60.83');
    expect(
      roundDecimalHalfUp(parseDecimalToRational('16.666666666666666667'), 2),
    ).toBe('16.67');
    expect(roundDecimalHalfUp(parseDecimalToRational('3.5'), 0)).toBe('4');
    expect(oracleCompute(CASE('SYN-PRECISION-3').ratings).band).toBe('C1');
  });

  test('NE and withheld behavior does not impute or carry partial score', () => {
    for (const ref of [
      'SYN-NE-PRON',
      'SYN-NE-FLUENCY',
      'SYN-NE-ALL',
      'SYN-AUDIO-MISSING',
    ]) {
      const result = oracleCompute(CASE(ref).ratings);
      expect({ ref, result }).toEqual({
        ref,
        result: {
          status: 'withheld',
          finalScore: null,
          weightedMean: null,
          band: null,
          exactRational: null,
          displayScore: null,
        },
      });
    }
  });

  test('pronunciation missing audio requirements enforced by oracle and production policy', () => {
    const audioMissing = CASE('SYN-AUDIO-MISSING');
    expect(audioMissing.ratings.pronunciation).toBe('NE');
    expect(oracleCompute(audioMissing.ratings).status).toBe('withheld');
    const produced = enforceSpeechPronunciationPolicy(
      {
        sessionId: '0195b6f0-7c1a-7000-8000-000000000001',
        rubricVersionId: '0195b6f0-7c1a-7000-8000-000000000002',
        aiConfigurationVersionId: '0195b6f0-7c1a-7000-8000-000000000003',
        judgments: CRITERIA.map((criterion) => ({
          criterionKey: criterion.criterionKey,
          evidenceStatus: 'rated' as const,
          rating: '4',
          feedback: null,
          supportingReferences: ['turn:1'],
        })),
        feedback: 'Synthetic',
      },
      CRITERIA,
      [],
    );
    expect(
      produced.judgments.find((j) => j.criterionKey === 'pronunciation')
        ?.evidenceStatus,
    ).toBe('ne');
  });

  test('invalid ratings, weights, missing dimensions, malformed input and unknown rubric version rejected', () => {
    const valid = CASE('SYN-GOLDEN-EXAMPLE').ratings;
    expect(() =>
      oracleCompute({ ...valid, fluency: 0 } as Parameters<
        typeof oracleCompute
      >[0]),
    ).toThrow(CalibrationInputError);
    expect(() =>
      oracleCompute({ ...valid, fluency: 7 } as Parameters<
        typeof oracleCompute
      >[0]),
    ).toThrow(CalibrationInputError);
    expect(() =>
      oracleCompute({ ...valid, fluency: 3.5 } as Parameters<
        typeof oracleCompute
      >[0]),
    ).toThrow(CalibrationInputError);
    expect(() =>
      oracleCompute({ ...valid, grammar: undefined } as Parameters<
        typeof oracleCompute
      >[0]),
    ).toThrow(CalibrationInputError);
    expect(() =>
      assertSupportedRubricVersion('iserve-cefr-speaking-9.9'),
    ).toThrow(CalibrationInputError);
    expect(() =>
      assertValidWeights({
        coherence: '15',
        fluency: '20',
        pronunciation: '15',
        grammar: '15',
        vocabulary: '15',
        interaction: '10',
      }),
    ).toThrow(CalibrationInputError);
    expect(() =>
      assertValidWeights({
        coherence: '-15',
        fluency: '20',
        pronunciation: '15',
        grammar: '15',
        vocabulary: '15',
        interaction: '80',
      }),
    ).toThrow(CalibrationInputError);
    expect(() => assertValidWeights({ coherence: 'abc' })).toThrow(
      CalibrationInputError,
    );
    expect(() =>
      oracleCompute({ ...valid, fluency: '4' } as unknown as Parameters<
        typeof oracleCompute
      >[0]),
    ).toThrow(CalibrationInputError);
    expect(
      goldenDatasetSchema.safeParse({ formatVersion: '0.0.1' }).success,
    ).toBe(false);
    expect(
      goldenDatasetSchema.safeParse({
        ...DATASET,
        cases: [DATASET.cases[0], DATASET.cases[0]],
      }).success,
    ).toBe(false);
    expect(
      observedDatasetSchema.safeParse({
        formatVersion: '1.0.0',
        rubricVersion: 'iserve-cefr-speaking-1.0',
        datasetKind: 'synthetic-observed',
        datasetId: 'dup',
        cases: [
          {
            caseRef: 'SYN-1',
            rubricVersion: 'iserve-cefr-speaking-1.0',
            activity: 'conversation',
            ratings: valid,
            observed: CASE('SYN-GOLDEN-EXAMPLE').expected,
          },
          {
            caseRef: 'SYN-1',
            rubricVersion: 'iserve-cefr-speaking-1.0',
            activity: 'conversation',
            ratings: valid,
            observed: CASE('SYN-GOLDEN-EXAMPLE').expected,
          },
        ],
      }).success,
    ).toBe(false);
  });
});
