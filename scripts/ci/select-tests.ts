import { appendFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

export const DEFAULT_E2E_SHARD_COUNT = 4;

export const ALL_UNIT_SUITES = [
  'database',
  'banners',
  'contracts',
  'auth',
  'integration',
  'src',
  'conversation',
  'infrastructure',
  'realtime',
  'storage',
  'activity',
  'learning-content',
  'results',
  'vocab-focus',
  'worker',
  'health',
  'garage',
  'verification',
] as const;

export type UnitSuiteKey = (typeof ALL_UNIT_SUITES)[number];
export type SelectionMode = 'rule-based' | 'full';

export interface SelectionResult {
  mode: SelectionMode;
  reason: string;
  changedFiles: string[];
  runUnitDb: boolean;
  unitSuites: UnitSuiteKey[];
  runBuild: boolean;
  runE2e: boolean;
  /** Empty means run the entire E2E suite; non-empty restricts Playwright to these spec files. */
  e2eSpecs: string[];
  e2eShardTotal: number;
  e2eShards: number[];
}

const CORE_ESCALATION_PREFIXES = [
  'drizzle/',
  'src/infrastructure/database/',
  'src/components/ui/',
  'src/components/layout/',
  'src/components/patterns/',
  'src/app/layout.tsx',
  'src/app/globals.css',
  'src/lib/',
  'scripts/database/',
  'scripts/test/',
  'scripts/ci/',
  'e2e/global-setup.ts',
] as const;

const CORE_ESCALATION_EXACT = new Set([
  'package.json',
  'bun.lock',
  'next.config.ts',
  'tsconfig.json',
  'playwright.config.ts',
  'eslint.config.mjs',
  'postcss.config.mjs',
]);

interface DomainRule {
  prefixes: readonly string[];
  suites: readonly UnitSuiteKey[];
  e2eSpecs?: readonly string[];
  triggersBuild?: boolean;
}

const DOMAIN_RULES: readonly DomainRule[] = [
  {
    prefixes: [
      'src/features/conversation/',
      'src/realtime/',
      'src/infrastructure/ai/live/',
      'src/infrastructure/ai/evaluator/',
      'src/app/api/v1/sessions/',
      'tests/conversation/',
      'tests/realtime/',
    ],
    suites: ['conversation', 'realtime', 'infrastructure'],
    e2eSpecs: [
      'e2e/run-4-1-browser-acceptance.spec.ts',
      'e2e/run-4-1-contextual-browser.spec.ts',
      'e2e/run-7-1-browser-lifecycle.spec.ts',
    ],
    triggersBuild: true,
  },
  {
    prefixes: ['src/features/activity/', 'tests/activity/'],
    suites: ['activity', 'infrastructure'],
    e2eSpecs: ['e2e/catch-the-point.spec.ts', 'e2e/audio-player.spec.ts'],
    triggersBuild: true,
  },
  {
    prefixes: [
      'src/features/vocab-focus/',
      'src/infrastructure/ai/speech/',
      'tests/vocab-focus/',
    ],
    suites: ['vocab-focus', 'infrastructure'],
    e2eSpecs: ['e2e/vocab-focus-b05.spec.ts'],
    triggersBuild: true,
  },
  {
    prefixes: [
      'src/features/learning-content/',
      'src/features/lecturer/',
      'src/infrastructure/ai/tts/',
      'tests/learning-content/',
    ],
    suites: ['learning-content', 'infrastructure'],
    e2eSpecs: [
      'e2e/lecturer.spec.ts',
      'e2e/lecturer-journeys.spec.ts',
      'e2e/lecturer-publish-notices.spec.ts',
      'e2e/lecturer-table-editing.spec.ts',
      'e2e/r02-catalog.spec.ts',
    ],
    triggersBuild: true,
  },
  {
    prefixes: [
      'src/features/results/',
      'src/features/statistics/',
      'tests/results/',
    ],
    suites: ['results', 'integration'],
    e2eSpecs: [
      'e2e/aa-dashboard-results.spec.ts',
      'e2e/zz-run-2-1-worker-result.spec.ts',
    ],
    triggersBuild: true,
  },
  {
    prefixes: ['src/worker/', 'tests/worker/'],
    suites: ['worker', 'infrastructure'],
    e2eSpecs: ['e2e/zz-run-2-1-worker-result.spec.ts'],
    triggersBuild: true,
  },
  {
    prefixes: [
      'src/infrastructure/auth/',
      'src/features/application/',
      'src/app/api/auth/',
      'tests/auth/',
    ],
    suites: ['auth', 'integration'],
    e2eSpecs: [
      'e2e/student-auth.spec.ts',
      'e2e/auth-guards.spec.ts',
      'e2e/sign-in-methods.spec.ts',
      'e2e/email-verification.spec.ts',
      'e2e/password-recovery.spec.ts',
      'e2e/invitations.spec.ts',
      'e2e/invitations-onboarding.spec.ts',
    ],
    triggersBuild: true,
  },
  {
    prefixes: ['src/features/banners/', 'tests/banners/'],
    suites: ['banners'],
    e2eSpecs: ['e2e/banners.spec.ts', 'e2e/fh13-banner-refresh.spec.ts'],
    triggersBuild: true,
  },
  {
    prefixes: ['src/features/student/', 'src/app/(student)/'],
    suites: ['src', 'activity', 'conversation', 'vocab-focus', 'results'],
    e2eSpecs: [
      'e2e/student-journeys.spec.ts',
      'e2e/catch-the-point.spec.ts',
      'e2e/vocab-focus-b05.spec.ts',
      'e2e/navigation-locale.spec.ts',
    ],
    triggersBuild: true,
  },
  {
    prefixes: [
      'src/infrastructure/storage/',
      'src/infrastructure/evidence/',
      'tests/storage/',
      'tests/garage/',
    ],
    suites: ['storage', 'garage', 'infrastructure'],
    triggersBuild: true,
  },
  {
    prefixes: [
      'src/contracts/',
      'docs/contracts/',
      'docs/api-spec.yaml',
      'tests/contracts/',
    ],
    suites: ['contracts'],
    triggersBuild: false,
  },
  {
    prefixes: ['src/app/api/health/', 'tests/health/'],
    suites: ['health'],
    triggersBuild: false,
  },
  {
    prefixes: [
      'deploy/',
      'Dockerfile',
      '.github/workflows/',
      'tests/verification/',
      'tests/test-env/',
    ],
    suites: ['verification'],
    triggersBuild: false,
  },
];

export const ALL_MAPPED_E2E_SPECS: readonly string[] = Array.from(
  new Set(DOMAIN_RULES.flatMap((rule) => rule.e2eSpecs ?? [])),
).sort();

const KNOWN_SUITE_SET = new Set<string>(ALL_UNIT_SUITES);

function normalizePath(raw: string): string {
  return raw.trim().replaceAll('\\', '/').replace(/^\.\//, '');
}

function isMarkdownOnlyDoc(path: string): boolean {
  return path.endsWith('.md') && !path.startsWith('docs/contracts/');
}

function isCoreEscalation(path: string): boolean {
  if (CORE_ESCALATION_EXACT.has(path)) return true;
  return CORE_ESCALATION_PREFIXES.some((prefix) => path.startsWith(prefix));
}

function makeFullResult(
  reason: string,
  changedFiles: string[],
  shardCount: number,
): SelectionResult {
  const safeShards = Math.max(1, shardCount);
  return {
    mode: 'full',
    reason,
    changedFiles,
    runUnitDb: true,
    unitSuites: [...ALL_UNIT_SUITES],
    runBuild: true,
    runE2e: true,
    e2eSpecs: [],
    e2eShardTotal: safeShards,
    e2eShards: Array.from({ length: safeShards }, (_, i) => i + 1),
  };
}

export function selectTestsForChanges(options: {
  mode: SelectionMode;
  forceFull?: boolean;
  changedFiles: readonly string[];
  shardCount?: number;
}): SelectionResult {
  const shardCount = options.shardCount ?? DEFAULT_E2E_SHARD_COUNT;
  const normalizedFiles = Array.from(
    new Set(options.changedFiles.map(normalizePath).filter(Boolean)),
  ).sort();

  if (options.forceFull) {
    return makeFullResult(
      'force_full flag enabled',
      normalizedFiles,
      shardCount,
    );
  }
  if (options.mode === 'full') {
    return makeFullResult('full mode requested', normalizedFiles, shardCount);
  }
  if (normalizedFiles.length === 0) {
    return makeFullResult(
      'no changed files resolved; escalating safely to full suite',
      normalizedFiles,
      shardCount,
    );
  }

  const relevantFiles = normalizedFiles.filter(
    (file) => !isMarkdownOnlyDoc(file),
  );
  if (relevantFiles.length === 0) {
    return {
      mode: 'rule-based',
      reason: 'markdown-only changes',
      changedFiles: normalizedFiles,
      runUnitDb: false,
      unitSuites: [],
      runBuild: false,
      runE2e: false,
      e2eSpecs: [],
      e2eShardTotal: 0,
      e2eShards: [],
    };
  }

  for (const file of relevantFiles) {
    if (isCoreEscalation(file)) {
      return makeFullResult(
        `core/shared file changed: ${file}`,
        normalizedFiles,
        shardCount,
      );
    }
  }

  const selectedSuites = new Set<UnitSuiteKey>();
  const selectedE2eSpecs = new Set<string>();
  let runBuild = false;
  let runE2e = false;

  for (const file of relevantFiles) {
    let matched = false;

    if (file.startsWith('e2e/') && file.endsWith('.spec.ts')) {
      selectedE2eSpecs.add(file);
      runE2e = true;
      runBuild = true;
      matched = true;
    }

    if (file.startsWith('tests/')) {
      const suiteDir = file.split('/')[1];
      if (suiteDir && KNOWN_SUITE_SET.has(suiteDir)) {
        selectedSuites.add(suiteDir as UnitSuiteKey);
        matched = true;
      }
    }

    for (const rule of DOMAIN_RULES) {
      if (rule.prefixes.some((prefix) => file.startsWith(prefix))) {
        matched = true;
        for (const suite of rule.suites) selectedSuites.add(suite);
        for (const spec of rule.e2eSpecs ?? []) {
          selectedE2eSpecs.add(spec);
          runE2e = true;
        }
        if (rule.triggersBuild) runBuild = true;
      }
    }

    if (file.startsWith('src/')) {
      selectedSuites.add('src');
      runBuild = true;
      if (!matched) {
        return makeFullResult(
          `unmapped src file changed: ${file}`,
          normalizedFiles,
          shardCount,
        );
      }
    }
  }

  const orderedSuites = ALL_UNIT_SUITES.filter((suite) =>
    selectedSuites.has(suite),
  );
  const orderedSpecs = Array.from(selectedE2eSpecs).sort();

  const e2eShardTotal = !runE2e
    ? 0
    : orderedSpecs.length >= 8
      ? Math.max(1, shardCount)
      : 1;
  const e2eShards = Array.from({ length: e2eShardTotal }, (_, i) => i + 1);

  return {
    mode: 'rule-based',
    reason: `matched ${relevantFiles.length} changed file(s)`,
    changedFiles: normalizedFiles,
    runUnitDb: orderedSuites.length > 0,
    unitSuites: orderedSuites,
    runBuild,
    runE2e,
    e2eSpecs: orderedSpecs,
    e2eShardTotal,
    e2eShards,
  };
}

function readChangedFilesFromGit(baseRef: string | null): string[] | null {
  const zeroSha = /^0+$/;
  if (baseRef && zeroSha.test(baseRef)) return null;

  const targetBase = baseRef ?? 'HEAD~1';
  try {
    const out = execFileSync(
      'git',
      ['diff', '--name-only', `${targetBase}...HEAD`],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
    );
    return out
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
  } catch {
    return null;
  }
}

function parseCliArgs(argv: string[]) {
  let mode: SelectionMode = 'rule-based';
  let forceFull = false;
  let baseRef: string | null = null;
  let filesArg: string | null = null;
  let githubOutputPath: string | null = null;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--mode' && argv[i + 1]) {
      const value = argv[++i];
      mode = value === 'full' ? 'full' : 'rule-based';
    } else if (arg === '--force-full') {
      forceFull = true;
    } else if (arg === '--base' && argv[i + 1]) {
      baseRef = argv[++i] ?? null;
    } else if (arg === '--files' && argv[i + 1]) {
      filesArg = argv[++i] ?? null;
    } else if (arg === '--github-output' && argv[i + 1]) {
      githubOutputPath = argv[++i] ?? null;
    }
  }

  return { mode, forceFull, baseRef, filesArg, githubOutputPath };
}

function writeGithubOutputs(path: string, result: SelectionResult): void {
  const lines = [
    `mode=${result.mode}`,
    `reason=${result.reason.replaceAll('\n', ' ')}`,
    `run_unit_db=${result.runUnitDb}`,
    `unit_suites=${JSON.stringify(result.unitSuites)}`,
    `run_build=${result.runBuild}`,
    `run_e2e=${result.runE2e}`,
    `e2e_specs=${result.e2eSpecs.join(' ')}`,
    `e2e_shard_total=${result.e2eShardTotal}`,
    `e2e_shards=${JSON.stringify(result.e2eShards)}`,
  ];
  appendFileSync(path, `${lines.join('\n')}\n`, 'utf8');
}

if (import.meta.main) {
  const args = parseCliArgs(process.argv.slice(2));
  let changedFiles: string[];
  if (args.filesArg !== null) {
    changedFiles = args.filesArg
      .split(/[\r\n,]+/)
      .map((s) => s.trim())
      .filter(Boolean);
  } else if (args.mode === 'full' || args.forceFull) {
    changedFiles = [];
  } else {
    changedFiles = readChangedFilesFromGit(args.baseRef) ?? [];
  }

  const result = selectTestsForChanges({
    mode: args.mode,
    forceFull: args.forceFull,
    changedFiles,
  });

  if (args.githubOutputPath) {
    writeGithubOutputs(args.githubOutputPath, result);
  }

  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
}
