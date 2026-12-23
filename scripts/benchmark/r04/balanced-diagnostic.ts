import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { R04_MAIN_ROOT, type R04Label } from './lib';
import { parseRepetitionCount } from './config';

/**
 * Diagnostic-only counterbalanced runner for R04 journeys.
 *
 * It reuses the prepared production snapshots and seeded databases from the
 * R04 harness and alternates short measurement blocks (ABBA / BAAB) so a
 * fixed baseline-then-candidate order does not dominate an investigation.
 * It does not replace or modify the frozen acceptance protocol, evaluator,
 * aggregate, thresholds or evidence; its output must never be passed to the
 * production acceptance evaluator as a complete R04 campaign.
 */

export function balancedBlockPlan(rounds: number): R04Label[] {
  if (!Number.isSafeInteger(rounds) || rounds < 1 || rounds > 8) {
    throw new Error('rounds must be an integer between 1 and 8');
  }
  const plan: R04Label[] = [];
  for (let round = 1; round <= rounds; round += 1) {
    plan.push(
      ...(round % 2 === 1
        ? (['before', 'after', 'after', 'before'] as const)
        : (['after', 'before', 'before', 'after'] as const)),
    );
  }
  return plan;
}

interface DiagnosticArgs {
  readonly out: string;
  readonly journey: string;
  readonly reps: number;
  readonly rounds: number;
}

function parseArgs(argv: string[]): DiagnosticArgs {
  let out = '';
  let journey = 'student_catalog_flow';
  let reps = 10;
  let rounds = 2;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const next = argv[i + 1];
    if (arg === '--out' && next) {
      out = next;
      i += 1;
    } else if (arg === '--journey' && next) {
      journey = next;
      i += 1;
    } else if (arg === '--reps' && next) {
      reps = parseRepetitionCount('--reps', next);
      i += 1;
    } else if (arg === '--rounds' && next) {
      rounds = Number(next);
      i += 1;
    } else {
      throw new Error(`Unknown or incomplete argument: ${String(arg)}`);
    }
  }
  if (!out) {
    throw new Error(
      'Usage: balanced-diagnostic.ts --out <new-private-dir> [--journey <id>] [--reps 10] [--rounds 2]',
    );
  }
  if (!/^[A-Za-z0-9._-]+$/.test(journey)) {
    throw new Error(`Invalid journey id: ${journey}`);
  }
  return { out: path.resolve(out), journey, reps, rounds };
}

interface BlockRecord {
  readonly index: number;
  readonly round: number;
  readonly position: number;
  readonly label: R04Label;
  readonly outDir: string;
  readonly startedAt: string;
  readonly finishedAt: string;
  readonly exitCode: number;
}

function run(argv: string[]): number {
  const args = parseArgs(argv);
  if (existsSync(args.out) && readdirSync(args.out).length > 0) {
    throw new Error(
      `Diagnostic output directory must be new or empty: ${args.out}`,
    );
  }
  mkdirSync(args.out, { recursive: true });
  const plan = balancedBlockPlan(args.rounds);
  const manifestPath = path.join(args.out, 'balanced-diagnostic-manifest.json');
  const manifest: {
    readonly kind: 'r04-balanced-diagnostic-v1';
    readonly diagnosticOnly: true;
    readonly journey: string;
    readonly repsPerBlock: number;
    readonly rounds: number;
    readonly baselineRef: string;
    readonly candidateRef: string;
    readonly plan: readonly R04Label[];
    readonly blocks: BlockRecord[];
    status: 'running' | 'complete' | 'failed';
    finishedAt: string | null;
  } = {
    kind: 'r04-balanced-diagnostic-v1',
    diagnosticOnly: true,
    journey: args.journey,
    repsPerBlock: args.reps,
    rounds: args.rounds,
    baselineRef:
      process.env.R08_BASELINE_REF ??
      'bb7e2dfb25b02f5c36bab3b7a589f350fd605182a1c42e0f6c40fa7e7009c59f',
    candidateRef:
      process.env.R08_CANDIDATE_REF ??
      'cae39adfc1a6eca7d9244408184b78059edeea11c63f231e922db66bc68cc39d',
    plan,
    blocks: [],
    status: 'running',
    finishedAt: null,
  };

  const persist = (): void => {
    writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
  };
  persist();

  let failed = false;
  for (let index = 0; index < plan.length; index += 1) {
    const label = plan[index]!;
    const round = Math.floor(index / 4) + 1;
    const position = (index % 4) + 1;
    const outDir = path.join(
      args.out,
      `round${round}-block${position}-${label}`,
    );
    mkdirSync(outDir, { recursive: true });
    const startedAt = new Date().toISOString();
    console.log(
      `[balanced-diagnostic] block ${index + 1}/${plan.length} round ${round} position ${position} ${label}`,
    );
    const env: NodeJS.ProcessEnv = {
      ...process.env,
      R08_EVIDENCE_DIR: args.out,
      R04_ONLY_JOURNEY: args.journey,
      R04_REPS: String(args.reps),
      R04_TARGETED_REPS: '1',
    };
    delete env.R04_ONLY_RECONNECT;
    delete env.R04_ONLY_TARGETED;
    const result = spawnSync(
      'bun',
      [
        'scripts/benchmark/r04/run-snapshot.ts',
        label,
        '--mode',
        'measure',
        '--out',
        outDir,
      ],
      {
        cwd: R04_MAIN_ROOT,
        env,
        stdio: 'inherit',
      },
    );
    const exitCode = result.status ?? 1;
    const finishedAt = new Date().toISOString();
    manifest.blocks.push({
      index: index + 1,
      round,
      position,
      label,
      outDir,
      startedAt,
      finishedAt,
      exitCode,
    });
    persist();
    if (exitCode !== 0) {
      failed = true;
      console.error(
        `[balanced-diagnostic] block ${index + 1} failed with exit ${exitCode}`,
      );
      break;
    }
  }
  manifest.status = failed ? 'failed' : 'complete';
  manifest.finishedAt = new Date().toISOString();
  persist();
  return failed ? 1 : 0;
}

if (import.meta.main) {
  process.exit(run(process.argv.slice(2)));
}
