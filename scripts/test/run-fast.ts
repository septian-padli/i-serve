import { resolve } from 'node:path';
import { clearFastTestEnvironment } from './fast-env';
import {
  FAST_TEST_FILES,
  FastSelectionError,
  KNOWN_EXCLUDED_TEST_FILES,
  REPO_ROOT,
  assertManifestValid,
  discoverTestFiles,
  findUnclassifiedTestFiles,
  selectFastFiles,
} from './fast-suite';

const FAST_CONFIG = resolve(REPO_ROOT, 'bunfig.fast.toml');

export function fastTestCommand(
  executable: string,
  configPath: string,
  files: readonly string[],
): string[] {
  return [
    executable,
    `--config=${configPath}`,
    '--no-env-file',
    'test',
    '--parallel=1',
    '--no-orphans',
    ...files,
  ];
}

function childEnvironment(): Record<string, string> {
  const env: Record<string, string | undefined> = { ...process.env };
  clearFastTestEnvironment(env);
  const next: Record<string, string> = {};
  for (const [key, value] of Object.entries(env)) {
    if (value !== undefined) next[key] = value;
  }
  return next;
}

async function main(): Promise<number> {
  let selected: string[];
  try {
    assertManifestValid(FAST_TEST_FILES, KNOWN_EXCLUDED_TEST_FILES);
    selected = selectFastFiles(process.argv.slice(2));
  } catch (error) {
    const prefix =
      error instanceof FastSelectionError ? 'Usage error' : 'FAILED';
    const message = error instanceof Error ? error.message : String(error);
    console.error(`test:fast: ${prefix}\n- ${message}`);
    return error instanceof FastSelectionError ? 2 : 1;
  }

  const unclassified = findUnclassifiedTestFiles(discoverTestFiles(REPO_ROOT));
  if (unclassified.length > 0) {
    console.error(
      [
        'test:fast: warning: unclassified test file(s) excluded from fast suite:',
        ...unclassified.map((file) => `- ${file}`),
        'Classify each file in scripts/test/fast-suite.ts (FAST_TEST_FILES or KNOWN_EXCLUDED_TEST_FILES). Full coverage remains available via test:unit.',
      ].join('\n'),
    );
  }

  console.log(`test:fast: ${selected.length} file(s)`);
  let child: Bun.Subprocess | null = null;
  let interrupted: 'SIGINT' | 'SIGTERM' | null = null;
  const stop = (signal: 'SIGINT' | 'SIGTERM') => {
    if (interrupted !== null) return;
    interrupted = signal;
    if (child !== null && child.exitCode === null) {
      try {
        child.kill(signal);
      } catch {
        // The test process may have exited between the signal and kill call.
      }
    }
  };
  const onSigint = () => stop('SIGINT');
  const onSigterm = () => stop('SIGTERM');
  process.on('SIGINT', onSigint);
  process.on('SIGTERM', onSigterm);

  try {
    child = Bun.spawn({
      cmd: fastTestCommand(process.execPath, FAST_CONFIG, selected),
      cwd: REPO_ROOT,
      env: childEnvironment(),
      stdin: 'inherit',
      stdout: 'inherit',
      stderr: 'inherit',
    });
    if (interrupted !== null) {
      try {
        child.kill(interrupted);
      } catch {
        // The test process already exited.
      }
    }
    const code = await child.exited;
    if (interrupted === 'SIGINT') return 130;
    if (interrupted === 'SIGTERM') return 143;
    return code;
  } finally {
    process.off('SIGINT', onSigint);
    process.off('SIGTERM', onSigterm);
  }
}

if (import.meta.main) {
  process.exit(await main());
}
