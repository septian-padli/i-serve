import { buildValidationReport, renderMarkdown } from './checks';
import type { SpeechValidationReport } from './report';

export interface CliResult {
  exitCode: number;
  stdout: string;
  errors: string[];
  report: SpeechValidationReport;
}

export async function runCli(argv: readonly string[] = []): Promise<CliResult> {
  const errors: string[] = [];
  let format: 'json' | 'markdown' = 'markdown';
  for (let i = 0; i < argv.length; i += 1) {
    if (
      argv[i] === '--format' &&
      (argv[i + 1] === 'json' || argv[i + 1] === 'markdown')
    ) {
      format = argv[i + 1] as 'json' | 'markdown';
      i += 1;
    } else {
      errors.push(`Unknown argument: ${argv[i]}`);
    }
  }
  const report = await buildValidationReport();
  if (errors.length > 0) {
    return { exitCode: 2, stdout: errors.join('\n'), errors, report };
  }
  const stdout =
    format === 'json'
      ? JSON.stringify(report, null, 2)
      : renderMarkdown(report);
  return { exitCode: 0, stdout, errors, report };
}

if (import.meta.main) {
  const result = await runCli(process.argv.slice(2));
  process.stdout.write(`${result.stdout}\n`);
  process.exit(result.exitCode);
}
