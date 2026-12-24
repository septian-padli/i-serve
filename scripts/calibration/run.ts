import { readFileSync, writeFileSync } from 'node:fs';
import {
  goldenDatasetSchema,
  observedDatasetSchema,
  type GoldenDataset,
  type ObservedDataset,
} from '../../src/features/calibration/fixture-schema';
import {
  buildCalibrationReport,
  type CalibrationReport,
} from '../../src/features/calibration/compare';
import {
  createHumanRatingTemplate,
  humanRatingTemplateSchema,
  type HumanRatingTemplate,
} from '../../src/features/calibration/human-template';

export interface CliOptions {
  golden: string;
  observed?: string;
  toleranceScore?: number;
  toleranceMean?: number;
  format: 'json' | 'markdown';
  out?: string;
  templateOut?: string;
  templateRefs?: string;
}

export interface CliResult {
  exitCode: number;
  stdout: string;
  errors: string[];
  report?: CalibrationReport;
}

export function parseCliArgs(argv: readonly string[]): CliOptions {
  let golden = 'tests/calibration/fixtures/golden-dataset.json';
  let observed: string | undefined;
  let toleranceScore: number | undefined;
  let toleranceMean: number | undefined;
  let format: 'json' | 'markdown' = 'json';
  let out: string | undefined;
  let templateOut: string | undefined;
  let templateRefs: string | undefined;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const next = (): string => {
      const value = argv[i + 1];
      if (value === undefined) throw new Error(`Missing value for ${arg}`);
      i += 1;
      return value;
    };
    if (arg === '--golden') golden = next();
    else if (arg === '--observed') observed = next();
    else if (arg === '--tolerance-score') toleranceScore = Number(next());
    else if (arg === '--tolerance-mean') toleranceMean = Number(next());
    else if (arg === '--format') {
      const value = next();
      if (value !== 'json' && value !== 'markdown') {
        throw new Error(`Unsupported format: ${value}`);
      }
      format = value;
    } else if (arg === '--out') out = next();
    else if (arg === '--template-out') templateOut = next();
    else if (arg === '--template-refs') templateRefs = next();
    else throw new Error(`Unknown argument: ${arg}`);
  }
  return {
    golden,
    observed,
    toleranceScore,
    toleranceMean,
    format,
    out,
    templateOut,
    templateRefs,
  };
}

function readJson(path: string): unknown {
  return JSON.parse(readFileSync(path, 'utf8')) as unknown;
}

export function renderMarkdown(report: CalibrationReport): string {
  const lines: string[] = [
    `# Calibration Report (${report.reportKind})`,
    '',
    `- Format version: ${report.formatVersion}`,
    `- Rubric version: ${report.rubricVersion}`,
    `- Golden dataset: ${report.goldenDatasetId}`,
    `- Observed dataset: ${report.observedDatasetId ?? 'none'}`,
    `- Synthetic only: ${report.syntheticOnly}`,
    `- Academic validation claim: ${report.academicValidationClaim}`,
    `- Tolerance status: ${report.toleranceStatus.status}`,
    `  ${report.toleranceStatus.status === 'UNCONFIGURED' ? report.toleranceStatus.reason : JSON.stringify(report.toleranceStatus.config)}`,
    '',
    '## Totals',
    '',
    '| Metric | Value |',
    '| --- | ---: |',
    `| Golden cases | ${report.totals.cases} |`,
    `| Golden verification passed | ${report.goldenVerification?.passed ?? 0} |`,
    `| Golden verification failed | ${report.goldenVerification?.failed ?? 0} |`,
    `| Outcome matches | ${report.totals.outcomeMatches} |`,
    `| Outcome mismatches | ${report.totals.outcomeMismatches} |`,
    `| Band disagreements | ${report.totals.bandDisagreements} |`,
    `| Classification discrepancies | ${report.totals.classificationDiscrepancies} |`,
    `| Tolerance PASS | ${report.totals.tolerancePass} |`,
    `| Tolerance FAIL | ${report.totals.toleranceFail} |`,
    `| Tolerance NOT_ASSESSED | ${report.totals.toleranceNotAssessed} |`,
    '',
    '## Descriptive metrics',
    '',
    report.descriptiveMetrics.mathematicallyApplicable
      ? JSON.stringify(report.descriptiveMetrics, null, 2)
      : (report.descriptiveMetrics.reason ?? ''),
    '',
  ];
  if (
    report.goldenVerification &&
    report.goldenVerification.failures.length > 0
  ) {
    lines.push('## Golden verification failures', '');
    for (const failure of report.goldenVerification.failures) {
      lines.push(`- ${failure.caseRef}: ${failure.differences.join('; ')}`);
    }
    lines.push('');
  }
  if (report.caseComparisons.length > 0) {
    lines.push('## Case comparisons', '');
    lines.push(
      '| Case | Match | Expected S | Observed S | ΔS | Expected band | Observed band | Tolerance |',
    );
    lines.push('| --- | --- | --- | --- | --- | --- | --- | --- |');
    for (const item of report.caseComparisons) {
      lines.push(
        `| ${item.caseRef} | ${item.outcomeMatch} | ${item.expected.finalScore ?? 'withheld'} | ${item.observed.finalScore ?? 'withheld'} | ${item.finalScoreDelta ?? '-'} | ${item.expected.band ?? 'withheld'} | ${item.observed.band ?? 'withheld'} | ${item.toleranceVerdict} |`,
      );
    }
    lines.push('');
  }
  return lines.join('\n');
}

export function runCli(argv: readonly string[]): CliResult {
  try {
    const options = parseCliArgs(argv);
    const goldenParsed = goldenDatasetSchema.safeParse(
      readJson(options.golden),
    );
    if (!goldenParsed.success) {
      return {
        exitCode: 1,
        stdout: '',
        errors: goldenParsed.error.issues.map(
          (issue) => `${issue.path.join('.')}: ${issue.message}`,
        ),
      };
    }
    const golden: GoldenDataset = goldenParsed.data;
    let observed: ObservedDataset | undefined;
    if (options.observed) {
      const observedParsed = observedDatasetSchema.safeParse(
        readJson(options.observed),
      );
      if (!observedParsed.success) {
        return {
          exitCode: 1,
          stdout: '',
          errors: observedParsed.error.issues.map(
            (issue) => `${issue.path.join('.')}: ${issue.message}`,
          ),
        };
      }
      observed = observedParsed.data;
    }
    const errors: string[] = [];
    if (options.templateOut) {
      const refs = options.templateRefs
        ? options.templateRefs.split(',').map((ref) => ref.trim())
        : golden.cases.map((item) => item.caseRef.replace(/^SYN-/, 'ANON-'));
      const template: HumanRatingTemplate = createHumanRatingTemplate(refs);
      const validated = humanRatingTemplateSchema.safeParse(template);
      if (!validated.success) {
        return {
          exitCode: 1,
          stdout: '',
          errors: validated.error.issues.map(
            (issue) => `${issue.path.join('.')}: ${issue.message}`,
          ),
        };
      }
      writeFileSync(
        options.templateOut,
        `${JSON.stringify(validated.data, null, 2)}\n`,
        'utf8',
      );
    }
    const tolerance: {
      maxFinalScoreDelta?: number;
      maxWeightedMeanDelta?: number;
    } = {};
    if (options.toleranceScore !== undefined)
      tolerance.maxFinalScoreDelta = options.toleranceScore;
    if (options.toleranceMean !== undefined)
      tolerance.maxWeightedMeanDelta = options.toleranceMean;
    const report = buildCalibrationReport({
      goldenDataset: golden,
      observedDataset: observed,
      tolerance,
    });
    const output =
      options.format === 'markdown'
        ? renderMarkdown(report)
        : `${JSON.stringify(report, null, 2)}\n`;
    if (options.out) {
      writeFileSync(options.out, output, 'utf8');
    }
    const failedGolden = (report.goldenVerification?.failed ?? 0) > 0;
    return {
      exitCode: failedGolden || errors.length > 0 ? 1 : 0,
      stdout: options.out ? '' : output,
      errors,
      report,
    };
  } catch (error) {
    return {
      exitCode: 1,
      stdout: '',
      errors: [error instanceof Error ? error.message : String(error)],
    };
  }
}

if (import.meta.main) {
  const result = await runCli(Bun.argv.slice(2));
  if (result.stdout) process.stdout.write(result.stdout);
  for (const error of result.errors) process.stderr.write(`${error}\n`);
  process.exit(result.exitCode);
}
