import {
  existsSync,
  readFileSync,
  readdirSync,
  realpathSync,
  statSync,
} from 'node:fs';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';
import { FAST_TEST_FILES } from '../fast-suite';
import {
  MANIFEST,
  type ManifestEntry,
  type ManifestIssue,
  detectMarkers,
  isSpecialQa,
  markerContradictions,
  specialQaCommand,
  validateManifest,
} from '../auto-suite';

export const REPO_ROOT = resolve(import.meta.dir, '../../..');

const SELECTABLE_NON_E2E_PATTERN =
  /^(?:tests|src)\/.+\.(?:test|spec)\.[cm]?[jt]sx?$/;
const SELECTABLE_E2E_PATTERN = /^e2e\/.+\.spec\.ts$/;
const IGNORED_SEGMENTS = new Set([
  '.git',
  '.next',
  'node_modules',
  'test-results',
  '.tmp',
]);
const SELECTOR_METACHARACTERS = /[*?[\]{}()|^$+\\]/;
const LINE_SUFFIX_PATTERN = /:\d+(?::\d+)?$/;

export type SelectionErrorCode =
  | 'invalid-input'
  | 'invalid-root'
  | 'invalid-path'
  | 'outside-root'
  | 'unsupported-selector'
  | 'not-test-file'
  | 'no-tests'
  | 'unknown-classification'
  | 'special-qa'
  | 'invalid-manifest';

export class SelectionError extends Error {
  readonly exitCode = 2;
  constructor(
    readonly code: SelectionErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'SelectionError';
  }
}

export interface ExcludedSelection {
  file: string;
  reason: string;
  safeCommand: string;
  explicit: boolean;
}

export interface SelectionResult {
  inputs: string[];
  files: string[];
  excluded: ExcludedSelection[];
}

export interface NormalizeOptions {
  root?: string;
  manifest?: readonly ManifestEntry[];
  fastFiles?: readonly string[];
}

export interface ManifestReconciliation {
  discovered: string[];
  unknown: string[];
  stale: string[];
  duplicateFiles: string[];
  manifestIssues: ManifestIssue[];
  markerIssues: ManifestIssue[];
  specialQaFiles: string[];
}

function isSelectablePath(path: string): boolean {
  if (path.startsWith('e2e/')) return SELECTABLE_E2E_PATTERN.test(path);
  return SELECTABLE_NON_E2E_PATTERN.test(path);
}

function toPosix(path: string): string {
  return path.split(sep).join('/');
}

function hasIgnoredSegment(path: string): boolean {
  return path.split('/').some((segment) => IGNORED_SEGMENTS.has(segment));
}

function isTestRoot(rel: string): boolean {
  return (
    rel === 'tests' ||
    rel === 'src' ||
    rel === 'e2e' ||
    rel.startsWith('tests/') ||
    rel.startsWith('src/') ||
    rel.startsWith('e2e/')
  );
}

function canonicalRoot(root: string): string {
  try {
    const resolved = resolve(root);
    const real = realpathSync(resolved);
    if (!statSync(real).isDirectory()) {
      throw new SelectionError(
        'invalid-root',
        `root is not a directory: ${root}`,
      );
    }
    return real;
  } catch (error) {
    if (error instanceof SelectionError) throw error;
    throw new SelectionError(
      'invalid-root',
      `cannot resolve repository root ${root}: ${
        error instanceof Error ? error.message : String(error)
      }`,
    );
  }
}

function collectTestFiles(
  directory: string,
  rootReal: string,
  files: string[],
): void {
  let entries;
  try {
    entries = readdirSync(directory, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    if (IGNORED_SEGMENTS.has(entry.name)) continue;
    const full = join(directory, entry.name);
    if (entry.isDirectory()) {
      collectTestFiles(full, rootReal, files);
      continue;
    }
    if (!entry.isFile()) continue;
    const rel = toPosix(relative(rootReal, full));
    if (isSelectablePath(rel)) files.push(rel);
  }
}

/** Discover selectable test/spec files under tests/, src/ and e2e/. */
export function discoverTestFiles(root: string = REPO_ROOT): string[] {
  if (!existsSync(root)) return [];
  const rootReal = canonicalRoot(root);
  const files: string[] = [];
  for (const top of ['tests', 'src', 'e2e']) {
    const directory = join(rootReal, top);
    if (existsSync(directory) && statSync(directory).isDirectory()) {
      collectTestFiles(directory, rootReal, files);
    }
  }
  return [...new Set(files)].sort();
}

interface ResolvedInput {
  abs: string;
  rel: string;
  directory: boolean;
}

function resolveInput(raw: string, rootReal: string): ResolvedInput {
  if (raw.trim() === '') {
    throw new SelectionError('invalid-input', 'empty selection path');
  }
  if (raw !== raw.trim()) {
    throw new SelectionError(
      'invalid-input',
      `selection path has leading/trailing whitespace: "${raw}"`,
    );
  }
  if (raw.startsWith('-')) {
    throw new SelectionError(
      'unsupported-selector',
      `unsupported selector or flag: ${raw}`,
    );
  }
  if (LINE_SUFFIX_PATTERN.test(raw)) {
    throw new SelectionError(
      'unsupported-selector',
      `line/column selectors are not supported: ${raw}`,
    );
  }
  if (SELECTOR_METACHARACTERS.test(raw)) {
    throw new SelectionError(
      'unsupported-selector',
      `glob/grep selector syntax is not supported: ${raw}`,
    );
  }
  const candidate = isAbsolute(raw) ? resolve(raw) : resolve(rootReal, raw);
  const relCandidate = toPosix(relative(rootReal, candidate));
  if (
    relCandidate === '..' ||
    relCandidate.startsWith('../') ||
    isAbsolute(relCandidate)
  ) {
    throw new SelectionError(
      'outside-root',
      `selection path escapes the repository root: ${raw}`,
    );
  }
  if (raw.split('/').includes('..')) {
    throw new SelectionError(
      'invalid-path',
      `path traversal segments are not supported: ${raw}`,
    );
  }
  let real: string;
  try {
    real = realpathSync(candidate);
  } catch {
    throw new SelectionError(
      'invalid-path',
      `selection path does not exist: ${raw}`,
    );
  }
  const rel = toPosix(relative(rootReal, real));
  if (rel === '..' || rel.startsWith('../') || isAbsolute(rel)) {
    throw new SelectionError(
      'outside-root',
      `selection resolves outside the repository root (symlink escape): ${raw}`,
    );
  }
  if (rel === '') {
    throw new SelectionError(
      'invalid-path',
      `repository root cannot be selected; pass explicit test paths or a tests/, src/ or e2e/ directory: ${raw}`,
    );
  }
  if (hasIgnoredSegment(rel)) {
    throw new SelectionError(
      'invalid-path',
      `selection is under an ignored/generated directory: ${raw}`,
    );
  }
  let directory: boolean;
  try {
    const stat = statSync(real);
    directory = stat.isDirectory();
    if (!directory && !stat.isFile()) {
      throw new SelectionError(
        'invalid-path',
        `selection is not a regular file: ${raw}`,
      );
    }
    if (directory && !isTestRoot(rel)) {
      throw new SelectionError(
        'invalid-path',
        `directory selection must be under tests/, src/ or e2e/: ${raw}`,
      );
    }
  } catch (error) {
    if (error instanceof SelectionError) throw error;
    throw new SelectionError(
      'invalid-path',
      `cannot stat selection path: ${raw}`,
    );
  }
  return { abs: real, rel, directory };
}

export function normalizeSelection(
  inputs: readonly string[],
  options: NormalizeOptions = {},
): SelectionResult {
  if (inputs.length === 0) {
    throw new SelectionError('no-tests', 'no test paths were selected');
  }
  const rootReal = canonicalRoot(options.root ?? REPO_ROOT);
  const manifest = options.manifest ?? MANIFEST;
  if (options.manifest !== undefined) {
    const fastFiles =
      options.fastFiles ??
      manifest
        .filter((entry) => entry.backend === 'fast')
        .map((entry) => entry.file);
    const manifestIssues = validateManifest(manifest, fastFiles);
    if (manifestIssues.length > 0) {
      throw new SelectionError(
        'invalid-manifest',
        `manifest is invalid:\n${manifestIssues
          .map((issue) => `- ${issue.file}: ${issue.message}`)
          .join('\n')}`,
      );
    }
  }
  const entries = new Map(manifest.map((entry) => [entry.file, entry]));
  const selected = new Map<string, boolean>();
  for (const raw of inputs) {
    const resolved = resolveInput(raw, rootReal);
    if (resolved.directory) {
      const files: string[] = [];
      collectTestFiles(resolved.abs, rootReal, files);
      if (files.length === 0) {
        throw new SelectionError(
          'no-tests',
          `directory contains no selectable test files: ${raw}`,
        );
      }
      for (const file of files) {
        selected.set(file, selected.get(file) ?? false);
      }
      continue;
    }
    if (!isSelectablePath(resolved.rel)) {
      throw new SelectionError(
        'not-test-file',
        `explicit path is not a selectable test/spec file: ${raw}`,
      );
    }
    selected.set(resolved.rel, true);
  }

  const unknown: string[] = [];
  const excluded: ExcludedSelection[] = [];
  const files: string[] = [];
  for (const [file, explicit] of selected) {
    const entry = entries.get(file);
    if (!entry) {
      unknown.push(file);
      continue;
    }
    if (isSpecialQa(entry)) {
      const reason =
        entry.unresolvedReason === ''
          ? 'special QA test is excluded from test:auto'
          : entry.unresolvedReason;
      const excludedItem: ExcludedSelection = {
        file,
        reason,
        safeCommand: specialQaCommand(entry),
        explicit,
      };
      if (explicit) {
        throw new SelectionError(
          'special-qa',
          `test:auto refuses special QA test ${file}: ${reason}. Run explicitly: ${excludedItem.safeCommand}`,
        );
      }
      excluded.push(excludedItem);
      continue;
    }
    files.push(file);
  }
  if (unknown.length > 0) {
    const sorted = [...new Set(unknown)].sort();
    throw new SelectionError(
      'unknown-classification',
      [
        'unclassified test file(s) fail closed; no silent omission:',
        ...sorted.map((file) => `- ${file}`),
        'Classify each file in scripts/test/auto-suite.ts or use the existing test:unit/test:integration/test:e2e commands.',
      ].join('\n'),
    );
  }
  if (files.length === 0) {
    const excludedDetail =
      excluded.length === 0
        ? ''
        : `\n${excluded
            .map(
              (item) =>
                `- excluded ${item.file}: ${item.reason} (run: ${item.safeCommand})`,
            )
            .join('\n')}`;
    throw new SelectionError(
      'no-tests',
      `selection contains no schedulable test files${excludedDetail}`,
    );
  }
  return {
    inputs: [...inputs],
    files: files.sort(),
    excluded: excluded.sort((a, b) => a.file.localeCompare(b.file)),
  };
}

export function reconcileManifest(
  root: string = REPO_ROOT,
  entries: readonly ManifestEntry[] = MANIFEST,
  options: { scanMarkers?: boolean; fastFiles?: readonly string[] } = {},
): ManifestReconciliation {
  const manifestIssues = validateManifest(
    entries,
    options.fastFiles ?? (entries === MANIFEST ? FAST_TEST_FILES : []),
  );
  const counts = new Map<string, number>();
  for (const entry of entries) {
    counts.set(entry.file, (counts.get(entry.file) ?? 0) + 1);
  }
  const duplicateFiles = [...counts.entries()]
    .filter(([, count]) => count > 1)
    .map(([file]) => file)
    .sort();
  const map = new Map(entries.map((entry) => [entry.file, entry]));
  const discovered = discoverTestFiles(root);
  const discoveredSet = new Set(discovered);
  const unknown = discovered.filter((file) => !map.has(file)).sort();
  const stale = [...map.keys()]
    .filter((file) => !discoveredSet.has(file))
    .sort();
  const specialQaFiles = entries
    .filter(isSpecialQa)
    .map((entry) => entry.file)
    .sort();
  const markerIssues: ManifestIssue[] = [];
  if (options.scanMarkers !== false) {
    const rootReal = existsSync(root) ? canonicalRoot(root) : root;
    for (const file of discovered) {
      const entry = map.get(file);
      if (!entry) continue;
      let source: string;
      try {
        source = readFileSync(join(rootReal, file), 'utf8');
      } catch (error) {
        markerIssues.push({
          file,
          message: `could not scan markers: ${
            error instanceof Error ? error.message : String(error)
          }`,
        });
        continue;
      }
      for (const message of markerContradictions(
        entry,
        detectMarkers(source),
      )) {
        markerIssues.push({ file, message });
      }
    }
  }
  return {
    discovered,
    unknown,
    stale,
    duplicateFiles,
    manifestIssues,
    markerIssues,
    specialQaFiles,
  };
}
