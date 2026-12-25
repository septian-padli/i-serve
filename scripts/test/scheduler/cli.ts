import type { Slot } from './types';
import {
  DEFAULT_MAX_WORKERS,
  MAX_MAX_WORKERS,
  MIN_MAX_WORKERS,
  PlanError,
  formatPlanOutput,
  planDetailed,
} from './plan';
import { SelectionError } from './inventory';
import { runJobs } from './orchestrate';

export const DEFAULT_WAIT_TIMEOUT = 120_000;
export const MAX_WAIT_TIMEOUT = 3_600_000;

export class CliUsageError extends Error {
  readonly exitCode = 2;
  constructor(message: string) {
    super(message);
    this.name = 'CliUsageError';
  }
}

export interface CliOptions {
  help: boolean;
  plan: boolean;
  autoStart: boolean;
  maxWorkers: number;
  waitTimeout: number;
  slot?: Slot;
  paths: string[];
}

export interface CliIo {
  stdout: (text: string) => void;
  stderr: (text: string) => void;
}

export const USAGE = `Usage: bun run test:auto -- [flags] <test path...>

Plan and run selected test files through the existing runners under the
host-global scheduler admission limits. Set ISE_TEST_ENV=t1 or t2 to pin a slot.

Flags:
  --plan                  print the deterministic plan without leases or spawns
  --auto-start            allow bounded PostgreSQL startup for slot-backed work
  --max-workers <n>       integer 1..24 (default ${DEFAULT_MAX_WORKERS})
  --wait-timeout <ms>     admission wait deadline 1..${MAX_WAIT_TIMEOUT} (default ${DEFAULT_WAIT_TIMEOUT})
  --help, -h              show this help

Paths are repository-relative (or absolute inside the repository). Directories
under tests/, src/ or e2e/ expand recursively. Unsupported selectors such as
--changed, --grep, globs, parent traversal and line suffixes are refused.

Slot override: set ISE_TEST_ENV=t1 or ISE_TEST_ENV=t2 to restrict slot-bearing
work to that explicit ready slot. One mutable invocation per slot is enforced
by admission.`;

function parsePositiveInt(
  flag: string,
  raw: string,
  min: number,
  max: number,
): number {
  if (!/^\d+$/.test(raw)) {
    throw new CliUsageError(`${flag} must be an integer; got "${raw}"`);
  }
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value < min || value > max) {
    throw new CliUsageError(`${flag} must be in ${min}..${max}; got "${raw}"`);
  }
  return value;
}

function parseSlotEnv(
  env: Record<string, string | undefined>,
): Slot | undefined {
  const raw = env.ISE_TEST_ENV?.trim();
  if (!raw) return undefined;
  if (raw === 't1' || raw === 't2') return raw;
  throw new CliUsageError(`ISE_TEST_ENV must be t1 or t2; got "${raw}"`);
}

export function parseCliArgs(
  argv: readonly string[],
  env: Record<string, string | undefined> = process.env,
): CliOptions {
  let help = false;
  let plan = false;
  let autoStart = false;
  let maxWorkers = DEFAULT_MAX_WORKERS;
  let waitTimeout = DEFAULT_WAIT_TIMEOUT;
  const paths: string[] = [];
  let flagsEnded = false;
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index] ?? '';
    if (!flagsEnded && arg === '--') {
      flagsEnded = true;
      continue;
    }
    if (flagsEnded || !arg.startsWith('-') || arg === '-') {
      paths.push(arg);
      continue;
    }
    if (arg === '--help' || arg === '-h') {
      help = true;
      continue;
    }
    if (arg === '--plan') {
      plan = true;
      continue;
    }
    if (arg === '--auto-start') {
      autoStart = true;
      continue;
    }
    if (arg === '--max-workers' || arg.startsWith('--max-workers=')) {
      const inline = arg.startsWith('--max-workers=')
        ? arg.slice('--max-workers='.length)
        : undefined;
      let value = inline;
      if (value === undefined) {
        index += 1;
        value = argv[index];
      }
      if (value === undefined || value === '') {
        throw new CliUsageError('--max-workers requires a value');
      }
      maxWorkers = parsePositiveInt(
        '--max-workers',
        value,
        MIN_MAX_WORKERS,
        MAX_MAX_WORKERS,
      );
      continue;
    }
    if (arg === '--wait-timeout' || arg.startsWith('--wait-timeout=')) {
      const inline = arg.startsWith('--wait-timeout=')
        ? arg.slice('--wait-timeout='.length)
        : undefined;
      let value = inline;
      if (value === undefined) {
        index += 1;
        value = argv[index];
      }
      if (value === undefined || value === '') {
        throw new CliUsageError('--wait-timeout requires a value');
      }
      waitTimeout = parsePositiveInt(
        '--wait-timeout',
        value,
        1,
        MAX_WAIT_TIMEOUT,
      );
      continue;
    }
    if (arg === '--changed' || arg.startsWith('--changed=')) {
      throw new CliUsageError(
        '--changed is unsupported; provide explicit test paths',
      );
    }
    throw new CliUsageError(`unsupported flag: ${arg}`);
  }
  if (!help && paths.length === 0) {
    throw new CliUsageError('no test paths were provided');
  }
  const slot = help ? undefined : parseSlotEnv(env);
  return { help, plan, autoStart, maxWorkers, waitTimeout, slot, paths };
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export async function main(
  argv: readonly string[] = process.argv.slice(2),
  env: Record<string, string | undefined> = process.env,
  io: CliIo = {
    stdout: (text) => console.log(text),
    stderr: (text) => console.error(text),
  },
): Promise<number> {
  try {
    const options = parseCliArgs(argv, env);
    if (options.help) {
      io.stdout(USAGE);
      return 0;
    }
    const details = planDetailed(options.paths, {
      maxWorkers: options.maxWorkers,
    });
    if (options.plan) {
      io.stdout(formatPlanOutput(details));
      return 0;
    }
    for (const item of details.excluded) {
      io.stderr(
        `test:auto: excluded ${item.file}: ${item.reason}. Run separately in isolated QA: ${item.safeCommand}`,
      );
    }
    const code = await runJobs(details.jobs, {
      autoStart: options.autoStart,
      maxWorkers: options.maxWorkers,
      waitTimeout: options.waitTimeout,
      ...(options.slot === undefined ? {} : { slot: options.slot }),
    });
    return Number.isInteger(code) ? code : 1;
  } catch (error) {
    if (
      error instanceof CliUsageError ||
      error instanceof SelectionError ||
      error instanceof PlanError
    ) {
      io.stderr(`test:auto: Usage error\n- ${error.message}`);
      return 2;
    }
    io.stderr(`test:auto: FAILED\n- ${errorMessage(error)}`);
    return 1;
  }
}
