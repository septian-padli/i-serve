import { describe, expect, test } from 'bun:test';
import { readFileSync, writeFileSync } from 'node:fs';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  goldenDatasetSchema,
  observedDatasetSchema,
  type GoldenDataset,
  type ObservedCase,
  type ObservedDataset,
  type ScoreOutcome,
} from '../../src/features/calibration/fixture-schema';
import {
  buildCalibrationReport,
  resolveTolerance,
  type ToleranceConfig,
  type ToleranceStatus,
} from '../../src/features/calibration/compare';
import {
  createHumanRatingTemplate,
  humanRatingTemplateSchema,
  validateHumanRatingTemplate,
  type HumanRatingRow,
} from '../../src/features/calibration/human-template';
import { parseCliArgs, runCli } from '../../scripts/calibration/run';

const GOLDEN_PATH = 'tests/calibration/fixtures/golden-dataset.json';
const GOLDEN: GoldenDataset = goldenDatasetSchema.parse(
  JSON.parse(readFileSync(GOLDEN_PATH, 'utf8')) as unknown,
);
const GOLDEN_BY_REF = new Map(GOLDEN.cases.map((item) => [item.caseRef, item]));

function observedCase(caseRef: string, observed?: ScoreOutcome): ObservedCase {
  const golden = GOLDEN_BY_REF.get(caseRef);
  if (!golden) throw new Error(`Unknown golden case ${caseRef}`);
  return {
    caseRef,
    rubricVersion: golden.rubricVersion,
    activity: golden.activity,
    ratings: golden.ratings,
    observed: observed ?? golden.expected,
  };
}

function observedDataset(
  cases: readonly ObservedCase[],
  datasetKind: 'synthetic-observed' | 'human-labeled' = 'synthetic-observed',
  datasetId = 'synthetic-observed-v1',
): ObservedDataset {
  return observedDatasetSchema.parse({
    formatVersion: '1.0.0',
    rubricVersion: GOLDEN.rubricVersion,
    datasetKind,
    datasetId,
    cases,
  });
}

const GOLDEN_OUTCOME = GOLDEN_BY_REF.get('SYN-GOLDEN-EXAMPLE')!.expected;
const HIGHER_OUTCOME: ScoreOutcome = {
  status: 'completed',
  finalScore: '65',
  weightedMean: '3.9',
  band: 'B2',
  exactRational: {
    finalScore: { num: '65', den: '1' },
    weightedMean: { num: '39', den: '10' },
  },
};
const BAND_SHIFT_OUTCOME: ScoreOutcome = {
  status: 'completed',
  finalScore: '75',
  weightedMean: '4.5',
  band: 'C1',
  exactRational: {
    finalScore: { num: '75', den: '1' },
    weightedMean: { num: '9', den: '2' },
  },
};

describe('P06-A11..A15 comparison, differences, discrepancies, metrics, tolerances', () => {
  test('unconfigured tolerance reports NOT_ASSESSED; incomplete or invalid tolerance never passes', () => {
    const unconfigured = resolveTolerance();
    expect(unconfigured.status).toBe('UNCONFIGURED');
    expect(resolveTolerance({ maxFinalScoreDelta: 1 }).status).toBe(
      'UNCONFIGURED',
    );
    expect(() =>
      resolveTolerance({ maxFinalScoreDelta: -1, maxWeightedMeanDelta: 0.1 }),
    ).toThrow();
    expect(() =>
      resolveTolerance({
        maxFinalScoreDelta: Number.NaN,
        maxWeightedMeanDelta: 0.1,
      }),
    ).toThrow();
    const report = buildCalibrationReport({
      goldenDataset: GOLDEN,
      observedDataset: observedDataset([
        observedCase('SYN-GOLDEN-EXAMPLE', HIGHER_OUTCOME),
      ]),
    });
    expect(report.toleranceStatus.status).toBe('UNCONFIGURED');
    expect(report.totals.tolerancePass).toBe(0);
    expect(report.totals.toleranceFail).toBe(0);
    expect(report.totals.toleranceNotAssessed).toBe(1);
    expect(report.caseComparisons[0].toleranceVerdict).toBe('NOT_ASSESSED');
    expect(report.caseComparisons[0].toleranceReasons[0]).toContain(
      'no default tolerance',
    );
    expect(report.academicValidationClaim).toBe('NONE_SYNTHETIC_ONLY');
    expect(report.syntheticOnly).toBe(true);
  });

  test('configured tolerance distinguishes PASS from FAIL', () => {
    const tolerance: ToleranceConfig = {
      maxFinalScoreDelta: 5,
      maxWeightedMeanDelta: 0.3,
    };
    const pass = buildCalibrationReport({
      goldenDataset: GOLDEN,
      observedDataset: observedDataset([
        observedCase('SYN-GOLDEN-EXAMPLE', HIGHER_OUTCOME),
      ]),
      tolerance,
    });
    expect(
      (
        resolveTolerance(tolerance) as Extract<
          ToleranceStatus,
          { status: 'CONFIGURED' }
        >
      ).status,
    ).toBe('CONFIGURED');
    expect(pass.totals.tolerancePass).toBe(1);
    expect(pass.totals.toleranceFail).toBe(0);
    expect(pass.caseComparisons[0].finalScoreDelta).toBe('4.166666666667');
    expect(pass.caseComparisons[0].weightedMeanDelta).toBe('0.25');

    const fail = buildCalibrationReport({
      goldenDataset: GOLDEN,
      observedDataset: observedDataset([
        observedCase('SYN-GOLDEN-EXAMPLE', BAND_SHIFT_OUTCOME),
      ]),
      tolerance,
    });
    expect(fail.totals.toleranceFail).toBe(1);
    expect(fail.caseComparisons[0].toleranceVerdict).toBe('FAIL');
  });

  test('per-dimension differences and aggregate error reporting', () => {
    const report = buildCalibrationReport({
      goldenDataset: GOLDEN,
      observedDataset: observedDataset([
        {
          ...observedCase('SYN-GOLDEN-EXAMPLE', GOLDEN_OUTCOME),
          ratings: {
            ...GOLDEN_BY_REF.get('SYN-GOLDEN-EXAMPLE')!.ratings,
            fluency: 4,
            pronunciation: 'NE',
          },
        },
      ]),
    });
    const comparison = report.caseComparisons[0];
    expect(comparison.dimensionDifferences).toHaveLength(6);
    const fluency = comparison.dimensionDifferences.find(
      (d) => d.dimension === 'fluency',
    )!;
    expect(fluency.ratingMismatch).toBe(true);
    expect(fluency.expectedRating).toBe(3);
    expect(fluency.observedRating).toBe(4);
    expect(fluency.expectedWeightedPoints).toBe('10');
    expect(fluency.observedWeightedPoints).toBe('13.333333333333');
    expect(fluency.deltaWeightedPoints).toBe('3.333333333333');
    const pronunciation = comparison.dimensionDifferences.find(
      (d) => d.dimension === 'pronunciation',
    )!;
    expect(pronunciation.ratingMismatch).toBe(true);
    expect(pronunciation.deltaWeightedPoints).toBeNull();
  });

  test('band disagreement and classification discrepancy reporting', () => {
    const report = buildCalibrationReport({
      goldenDataset: GOLDEN,
      observedDataset: observedDataset([
        observedCase('SYN-B2-AT', BAND_SHIFT_OUTCOME),
        observedCase('SYN-NE-PRON', GOLDEN_OUTCOME),
      ]),
    });
    expect(report.totals.bandDisagreements).toBe(2);
    expect(report.totals.classificationDiscrepancies).toBe(2);
    const bandCase = report.caseComparisons.find(
      (c) => c.caseRef === 'SYN-B2-AT',
    )!;
    expect(bandCase.bandDisagreement).toBe(true);
    expect(bandCase.bandDiscrepancy).toEqual({
      expected: 'B2',
      observed: 'C1',
    });
    expect(bandCase.classificationDiscrepancy).toBe(
      'band: expected B2, observed C1',
    );
    const statusCase = report.caseComparisons.find(
      (c) => c.caseRef === 'SYN-NE-PRON',
    )!;
    expect(statusCase.classificationDiscrepancy).toBe(
      'status: expected withheld, observed completed',
    );
  });

  test('descriptive metrics only when mathematically applicable', () => {
    const undefinedMetrics = buildCalibrationReport({
      goldenDataset: GOLDEN,
      observedDataset: observedDataset([observedCase('SYN-NE-PRON')]),
    });
    expect(undefinedMetrics.descriptiveMetrics.mathematicallyApplicable).toBe(
      false,
    );
    expect(undefinedMetrics.descriptiveMetrics.reason).toContain('undefined');

    const withheld = {
      status: 'withheld',
      finalScore: null,
      weightedMean: null,
      band: null,
      exactRational: null,
    } as const;
    const defined = buildCalibrationReport({
      goldenDataset: GOLDEN,
      observedDataset: observedDataset([
        observedCase('SYN-GOLDEN-EXAMPLE', GOLDEN_OUTCOME),
        observedCase('SYN-MIN', HIGHER_OUTCOME),
        observedCase('SYN-MAX', withheld),
      ]),
    });
    expect(defined.descriptiveMetrics.mathematicallyApplicable).toBe(true);
    expect(defined.descriptiveMetrics.completedCaseCount).toBe(2);
    expect(defined.descriptiveMetrics.maeFinalScore).toBe('24.166667');
    expect(defined.descriptiveMetrics.biasFinalScore).toBe('24.166667');
    expect(defined.descriptiveMetrics.maeWeightedMean).toBe('1.45');
    expect(defined.descriptiveMetrics.agreementRate).toBe('0.5');
    expect(defined.descriptiveMetrics.bandAgreementCount).toBe(1);
  });

  test('rubric version mismatch, unknown case ref and duplicate cases fail closed', () => {
    expect(() =>
      buildCalibrationReport({
        goldenDataset: GOLDEN,
        observedDataset: observedDatasetSchema.parse({
          formatVersion: '1.0.0',
          rubricVersion: GOLDEN.rubricVersion,
          datasetKind: 'synthetic-observed',
          datasetId: 'unknown-ref',
          cases: [
            {
              caseRef: 'SYN-DOES-NOT-EXIST',
              rubricVersion: GOLDEN.rubricVersion,
              activity: 'conversation',
              ratings: GOLDEN.cases[0].ratings,
              observed: GOLDEN_OUTCOME,
            },
          ],
        }),
      }),
    ).toThrow('no matching golden case');
    const badVersion: ObservedDataset = {
      ...observedDataset([observedCase('SYN-GOLDEN-EXAMPLE')]),
      rubricVersion: 'iserve-cefr-speaking-9.9' as 'iserve-cefr-speaking-1.0',
    };
    expect(() =>
      buildCalibrationReport({
        goldenDataset: GOLDEN,
        observedDataset: badVersion,
      }),
    ).toThrow();
  });
});

describe('P06-A16..A20 human template, validation, CLI determinism and claims', () => {
  const completeRow = (caseRef: string): HumanRatingRow => ({
    caseRef,
    rubricVersion: 'iserve-cefr-speaking-1.0',
    activity: 'conversation',
    evaluatorReference: 'EVAL-01',
    evidenceAvailability: 'available',
    pronunciationAudioAvailable: true,
    ratings: {
      coherence: 4,
      fluency: 3,
      pronunciation: 4,
      grammar: 3,
      vocabulary: 4,
      interaction: 4,
    },
    adjudication: {
      status: 'not_started',
      note: '',
      resolvedByReference: null,
    },
  });

  test('anonymized template has required fields and rejects duplicates, incomplete labels and identity data', () => {
    const template = createHumanRatingTemplate(['ANON-001', 'ANON-002']);
    expect(template.privacyNotice).toContain('Anonymized case references only');
    expect(humanRatingTemplateSchema.safeParse(template).success).toBe(true);
    const blank = validateHumanRatingTemplate(template);
    expect(blank.ok).toBe(false);
    expect(blank.incompleteRows).toEqual(['ANON-001', 'ANON-002']);

    const completed = humanRatingTemplateSchema.parse({
      ...template,
      rows: [completeRow('ANON-001'), completeRow('ANON-002')],
    });
    expect(validateHumanRatingTemplate(completed)).toEqual({
      ok: true,
      issues: [],
      rowCount: 2,
      labeledRowCount: 2,
      incompleteRows: [],
    });

    const duplicate = {
      ...template,
      rows: [completeRow('ANON-001'), completeRow('ANON-001')],
    };
    expect(humanRatingTemplateSchema.safeParse(duplicate).success).toBe(false);
    const withheldPending = humanRatingTemplateSchema.parse({
      ...template,
      rows: [
        {
          ...completeRow('ANON-001'),
          adjudication: {
            status: 'pending',
            note: '',
            resolvedByReference: null,
          },
        },
      ],
    });
    expect(validateHumanRatingTemplate(withheldPending).ok).toBe(false);
    const noAudio = {
      ...template,
      rows: [
        { ...completeRow('ANON-001'), pronunciationAudioAvailable: false },
      ],
    };
    expect(humanRatingTemplateSchema.safeParse(noAudio).success).toBe(false);
    const identity = JSON.stringify({
      ...template,
      rows: [{ ...completeRow('ANON-001'), studentName: 'Jane Doe' }],
    });
    expect(
      humanRatingTemplateSchema.safeParse(JSON.parse(identity)).success,
    ).toBe(false);
  });

  test('CLI is deterministic, exits non-zero on validation failures, and generates template', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'p06-cli-'));
    try {
      const out1 = join(dir, 'report1.json');
      const out2 = join(dir, 'report2.json');
      const first = await runCli(['--format', 'json', '--out', out1]);
      const second = await runCli(['--format', 'json', '--out', out2]);
      expect(first.exitCode).toBe(0);
      expect(second.exitCode).toBe(0);
      expect(readFileSync(out1, 'utf8')).toBe(readFileSync(out2, 'utf8'));

      const badGolden = join(dir, 'bad.json');
      writeFileSync(
        badGolden,
        JSON.stringify({ ...GOLDEN, rubricVersion: 'unsupported' }),
        'utf8',
      );
      const invalid = await runCli(['--golden', badGolden]);
      expect(invalid.exitCode).toBe(1);
      expect(invalid.stdout).toBe('');
      expect(invalid.errors.length).toBeGreaterThan(0);

      const templatePath = join(dir, 'template.json');
      const created = await runCli([
        '--template-out',
        templatePath,
        '--template-refs',
        'ANON-01,ANON-02',
      ]);
      expect(created.exitCode).toBe(0);
      const template = humanRatingTemplateSchema.parse(
        JSON.parse(readFileSync(templatePath, 'utf8')) as unknown,
      );
      expect(template.rows.map((row) => row.caseRef)).toEqual([
        'ANON-01',
        'ANON-02',
      ]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test('CLI options parse and report never claims academic validation or real-provider accuracy', () => {
    expect(parseCliArgs([]).golden).toBe(GOLDEN_PATH);
    expect(
      parseCliArgs(['--tolerance-score', '1', '--tolerance-mean', '0.1']),
    ).toMatchObject({
      toleranceScore: 1,
      toleranceMean: 0.1,
    });
    const report = buildCalibrationReport({ goldenDataset: GOLDEN });
    expect(report.academicValidationClaim).toBe('NONE_SYNTHETIC_ONLY');
    expect(report.syntheticOnly).toBe(true);
    expect(report.reportKind).toBe('synthetic-golden-regression');
  });
});
