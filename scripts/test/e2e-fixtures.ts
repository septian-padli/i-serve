import { existsSync, statSync } from 'node:fs';
import path from 'node:path';

export type E2eFixtureCapability = 'browser' | 'dashboard' | 'realtime';
export const E2E_FIXTURE_PROFILE_ENV = 'ISE_E2E_FIXTURE_PROFILE';
/**
 * Opt-in test-run switch for the Lecturer XLSX QA export browser mode.
 * The managed E2E harness resolves the bootstrapped Lecturer profile UUID from
 * the ephemeral database and only then enables the server-side QA flags.
 */
export const E2E_XLSX_QA_EXPORT_OPT_IN_ENV = 'ISE_E2E_LECTURER_XLSX_QA_EXPORT';
export const E2E_XLSX_QA_EXPORT_PROFILE_ID_ENV =
  'ISE_E2E_LECTURER_XLSX_QA_EXPORT_PROFILE_ID';
export const E2E_SPEC_FIXTURE_REQUIREMENTS: Record<
  string,
  readonly E2eFixtureCapability[]
> = {
  'e2e/banners.spec.ts': [],
  'e2e/fh13-banner-refresh.spec.ts': [],
  'e2e/fh14-session-isolation.spec.ts': ['dashboard'],
  'e2e/route-matrix.spec.ts': ['browser'],
  'e2e/remediation.spec.ts': ['browser', 'dashboard'],
  'e2e/lecturer-journeys.spec.ts': ['browser'],
  'e2e/lecturer-publish-notices.spec.ts': [],
  'e2e/lecturer-table-editing.spec.ts': [],
  'e2e/lecturer-xlsx-export.spec.ts': ['dashboard'],
  'e2e/aa-dashboard-results.spec.ts': ['browser', 'dashboard'],
  'e2e/b10-b11-finalization.spec.ts': ['dashboard'],
  'e2e/r01-access-api.spec.ts': ['dashboard'],
  'e2e/r01-caching.spec.ts': ['dashboard'],
  'e2e/r02-catalog.spec.ts': ['dashboard'],
  'e2e/navigation-locale.spec.ts': ['realtime'],
  'e2e/student-journeys.spec.ts': ['realtime'],
  'e2e/run-3-1-browser.spec.ts': ['browser', 'dashboard'],
  'e2e/run-4-1-browser-acceptance.spec.ts': ['browser', 'realtime'],
  'e2e/run-4-1-contextual-browser.spec.ts': ['browser'],
  'e2e/run-4-1-lecturer-monitoring.spec.ts': ['browser'],
  'e2e/run-7-1-browser-lifecycle.spec.ts': ['realtime'],
  'e2e/zz-run-2-1-worker-result.spec.ts': ['realtime'],
};

export interface E2eFixtureSelection {
  mode: 'full' | 'selected';
  capabilities: E2eFixtureCapability[];
  files: string[];
  reason: string;
}

const ALL_CAPABILITIES: readonly E2eFixtureCapability[] = [
  'browser',
  'dashboard',
  'realtime',
];

const VALUE_FLAGS: Record<string, true> = {
  '-g': true,
  '--grep': true,
  '--grep-invert': true,
  '--project': true,
  '--shard': true,
  '--workers': true,
  '-j': true,
  '--reporter': true,
  '--output': true,
  '--timeout': true,
  '--retries': true,
  '--repeat-each': true,
  '--max-failures': true,
  '--trace': true,
};

const BOOLEAN_FLAGS: Record<string, true> = {
  '--forbid-only': true,
  '--pass-with-no-tests': true,
};

const PATH_METACHARACTERS = /[*?[\]{}()|^$+\\]/;
const FILE_LINE_SUFFIX = /:\d+(?::\d+)?$/;

interface ResolveE2eFixtureSelectionOptions {
  cwd?: string;
  exists?: (path: string) => boolean;
  isDirectory?: (path: string) => boolean;
  e2eRoot?: string;
}

function canonicalCapabilities(
  capabilities: Iterable<E2eFixtureCapability>,
): E2eFixtureCapability[] {
  const selected = new Set(capabilities);
  return ALL_CAPABILITIES.filter((capability) => selected.has(capability));
}

function fullSelection(reason: string): E2eFixtureSelection {
  return {
    mode: 'full',
    capabilities: [...ALL_CAPABILITIES],
    files: [],
    reason,
  };
}

function isValidShard(value: string): boolean {
  const match = /^(\d+)\/(\d+)$/.exec(value);
  if (!match) return false;
  const current = Number(match[1]);
  const total = Number(match[2]);
  return (
    Number.isInteger(current) &&
    Number.isInteger(total) &&
    current >= 1 &&
    total >= 1 &&
    current <= total
  );
}

function isExactSpecPath(value: string): boolean {
  if (!value || value !== value.trim()) return false;
  if (FILE_LINE_SUFFIX.test(value)) return false;
  if (PATH_METACHARACTERS.test(value)) return false;
  return value.endsWith('.spec.ts') || value.endsWith('.test.ts');
}

export function resolveE2eFixtureSelection(
  args: readonly string[],
  options: ResolveE2eFixtureSelectionOptions = {},
): E2eFixtureSelection {
  if (args.length === 0) {
    return fullSelection('no arguments supplied');
  }

  const cwd = path.resolve(options.cwd ?? process.cwd());
  const e2eRoot = path.resolve(cwd, options.e2eRoot ?? 'e2e');
  const repoRoot = path.dirname(e2eRoot);
  const exists = options.exists ?? existsSync;
  const isDirectory =
    options.isDirectory ??
    ((candidate: string): boolean => {
      try {
        return statSync(candidate).isDirectory();
      } catch {
        return false;
      }
    });

  const positional: string[] = [];
  let flagsEnded = false;

  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index] ?? '';
    if (!flagsEnded && arg === '--') {
      flagsEnded = true;
      continue;
    }
    if (flagsEnded || !arg.startsWith('-') || arg === '-') {
      positional.push(arg);
      continue;
    }

    const equalsIndex = arg.indexOf('=');
    const name = equalsIndex === -1 ? arg : arg.slice(0, equalsIndex);
    const inlineValue =
      equalsIndex === -1 ? undefined : arg.slice(equalsIndex + 1);

    if (BOOLEAN_FLAGS[name] === true) {
      if (inlineValue !== undefined) {
        return fullSelection(`boolean flag does not take a value: ${name}`);
      }
      continue;
    }

    if (VALUE_FLAGS[name] !== true) {
      return fullSelection(`unsupported flag: ${arg}`);
    }

    let value: string;
    if (inlineValue !== undefined) {
      if (inlineValue === '') {
        return fullSelection(`missing value for ${name}`);
      }
      value = inlineValue;
    } else {
      const next = args[index + 1];
      if (next === undefined || next === '' || next.startsWith('-')) {
        return fullSelection(`missing value for ${name}`);
      }
      value = next;
      index += 1;
    }

    if (name === '--project' && value !== 'chromium') {
      return fullSelection(`unsupported project: ${value}`);
    }
    if (name === '--shard' && !isValidShard(value)) {
      return fullSelection(`invalid shard: ${value}`);
    }
  }

  if (positional.length === 0) {
    return fullSelection('no positional spec file arguments');
  }

  const files: string[] = [];
  const capabilities = new Set<E2eFixtureCapability>();

  for (const raw of positional) {
    if (!isExactSpecPath(raw)) {
      return fullSelection(`not an exact spec file path: ${raw}`);
    }
    const resolved = path.resolve(cwd, raw);
    const relativeToRoot = path.relative(e2eRoot, resolved);
    if (
      relativeToRoot === '' ||
      relativeToRoot.startsWith('..') ||
      path.isAbsolute(relativeToRoot)
    ) {
      return fullSelection(`spec file is outside e2e root: ${raw}`);
    }
    if (!exists(resolved)) {
      return fullSelection(`spec file does not exist: ${raw}`);
    }
    if (isDirectory(resolved)) {
      return fullSelection(`spec path is a directory: ${raw}`);
    }
    const key = path.relative(repoRoot, resolved).split(path.sep).join('/');
    const requirements = E2E_SPEC_FIXTURE_REQUIREMENTS[key];
    if (!requirements) {
      return fullSelection(
        `spec file is not verified for selective fixtures: ${key}`,
      );
    }
    for (const capability of requirements) {
      capabilities.add(capability);
    }
    if (!files.includes(key)) files.push(key);
  }

  return {
    mode: 'selected',
    capabilities: canonicalCapabilities(capabilities),
    files,
    reason: 'explicit verified spec files',
  };
}

export function parseFixtureProfile(
  value: string | undefined,
): readonly E2eFixtureCapability[] | 'full' {
  if (value === undefined) return 'full';
  const trimmed = value.trim();
  if (trimmed === '' || trimmed === 'full') return 'full';

  const capabilities = new Set<E2eFixtureCapability>();
  for (const token of trimmed.split(',')) {
    const normalized = token.trim();
    if (normalized === '' || normalized === 'full') return 'full';
    if (normalized === 'base') continue;
    if (
      normalized === 'browser' ||
      normalized === 'dashboard' ||
      normalized === 'realtime'
    ) {
      capabilities.add(normalized);
      continue;
    }
    return 'full';
  }
  return canonicalCapabilities(capabilities);
}

export function fixtureProfileFromSelection(
  selection: E2eFixtureSelection,
): string {
  if (selection.mode === 'full') return 'full';
  const capabilities = canonicalCapabilities(selection.capabilities);
  return capabilities.length === 0 ? 'base' : capabilities.join(',');
}

/**
 * Managed E2E serves one application server, one realtime process and one
 * mutable database, so Playwright may not fan out across workers. Fails closed
 * on any explicit worker count other than 1.
 */
export function assertManagedE2eWorkerArguments(args: readonly string[]): void {
  let flagsEnded = false;
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index] ?? '';
    if (!flagsEnded && arg === '--') {
      flagsEnded = true;
      continue;
    }
    if (flagsEnded || !arg.startsWith('-') || arg === '-') continue;
    const equalsIndex = arg.indexOf('=');
    const name = equalsIndex === -1 ? arg : arg.slice(0, equalsIndex);
    const inlineValue =
      equalsIndex === -1 ? undefined : arg.slice(equalsIndex + 1);
    let value: string | undefined;
    if (name === '--workers' || name === '-j') {
      value = inlineValue;
      if (value === undefined) {
        const next = args[index + 1];
        if (next !== undefined && next !== '' && !next.startsWith('-')) {
          value = next;
          index += 1;
        }
      }
    } else if (/^-j\d+$/.test(arg)) {
      value = arg.slice(2);
    } else {
      continue;
    }
    if (value === undefined) {
      throw new Error(
        'Managed E2E requires --workers=1 when a worker flag is provided',
      );
    }
    if (!/^\d+$/.test(value) || Number(value) !== 1) {
      throw new Error(
        `Managed E2E refuses Playwright worker count "${value}"; runs require --workers=1 (single server and database lane)`,
      );
    }
  }
}

export function resolveManagedFixtureProfile(
  args: readonly string[],
  env: Record<string, string | undefined>,
  cwd?: string,
): { profile: string; selection: E2eFixtureSelection } {
  const override = env[E2E_FIXTURE_PROFILE_ENV]?.trim();
  if (override === 'full') {
    const selection = fullSelection('explicit fixture profile override');
    return { profile: 'full', selection };
  }

  const selection = resolveE2eFixtureSelection(args, { cwd });
  return { profile: fixtureProfileFromSelection(selection), selection };
}

export interface FixturePreparationPlan {
  applicationIdentity: boolean;
  studentAuth: boolean;
  realtimeProbe: boolean;
  browserFixtures: boolean;
  dashboardFixtures: boolean;
}

export function planFixturePreparation(
  capabilities: readonly E2eFixtureCapability[] | 'full',
): FixturePreparationPlan {
  const selected =
    capabilities === 'full'
      ? new Set<E2eFixtureCapability>(ALL_CAPABILITIES)
      : new Set(capabilities);
  const browser = selected.has('browser');
  const realtime = selected.has('realtime');
  return {
    applicationIdentity: true,
    studentAuth: browser || realtime,
    realtimeProbe: realtime,
    browserFixtures: browser,
    dashboardFixtures: selected.has('dashboard'),
  };
}

export interface FixturePreparationAdapters {
  verifyApplicationIdentity(): Promise<void>;
  ensureStudentAuth(): Promise<string>;
  verifyRealtimeIdentity(cookie: string): Promise<void>;
  seedBrowserFixtures(cookie: string): Promise<void>;
  seedDashboardFixtures(): Promise<void>;
}

export async function executeFixturePreparation(
  plan: FixturePreparationPlan,
  adapters: FixturePreparationAdapters,
): Promise<void> {
  if (plan.applicationIdentity) {
    await adapters.verifyApplicationIdentity();
  }
  let cookie = '';
  if (plan.studentAuth) {
    cookie = await adapters.ensureStudentAuth();
  }
  if (plan.realtimeProbe) {
    await adapters.verifyRealtimeIdentity(cookie);
  }
  if (plan.browserFixtures) {
    await adapters.seedBrowserFixtures(cookie);
  }
  if (plan.dashboardFixtures) {
    await adapters.seedDashboardFixtures();
  }
}
