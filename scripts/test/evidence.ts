import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  closeSync,
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import { runSuite } from './run-suite';

const REPO_ROOT = resolve(import.meta.dir, '../..');
const SOURCE_PATHS = [
  'src',
  'tests',
  'e2e',
  'scripts',
  'package.json',
  'bun.lock',
  'package-lock.json',
  'pnpm-lock.yaml',
  'bunfig.toml',
  'playwright.config.ts',
  'tsconfig.json',
  'next.config.ts',
];

type FlagValue = string | boolean;

interface ParsedCli {
  command: string;
  flags: Record<string, FlagValue>;
  positional: string[];
}

interface CommitInfo {
  ref: string;
  sha: string;
  treeSha: string;
}

interface UnitFailure {
  file: string;
  name: string;
  raw: string;
}

interface UnitSummary {
  pass: number;
  skip: number;
  fail: number;
  ran: number;
  files: number;
  duration: string | null;
  failures: UnitFailure[];
  valid: boolean;
  parseIssues: string[];
}

interface UnitRun extends UnitSummary {
  log: string;
  logSha256: string;
  exitCode: number;
}

interface FailureParity {
  baselineCount: number;
  candidateCount: number;
  identicalMultiset: boolean;
  newFailureIds: string[];
  removedFailureIds: string[];
}

interface ChangedFile {
  path: string;
  baselineSha256: string | null;
  candidateSha256: string | null;
}

interface SourceIntegrity {
  pathspecs: string[];
  baselineTreeSha: string;
  candidateTreeSha: string;
  changedFiles: ChangedFile[];
}

interface BenchmarkArtifact {
  path: string;
  sha256: string;
}

interface BenchmarkResult {
  command: string;
  exitCode: number;
  log: string;
  logSha256: string;
  artifacts: BenchmarkArtifact[] | null;
}

interface Verdict {
  ok: boolean;
  newFailureCount: number;
  benchmarkOk: boolean | null;
  reasons: string[];
}
interface Comparison {
  schemaVersion: 1;
  baseline: CommitInfo;
  candidate: CommitInfo;
  unit: {
    baseline: UnitRun;
    candidate: UnitRun;
    parity: FailureParity;
  };
  sourceIntegrity: SourceIntegrity;
  benchmark: BenchmarkResult | null;
  verdict: Verdict;
}
interface Manifest {
  schemaVersion: 1;
  generatedAt: string;
  baseline: CommitInfo;
  candidate: CommitInfo;
  sourceIntegrity: SourceIntegrity;
  verdict: Verdict;
  artifacts: BenchmarkArtifact[];
}

const VALUE_FLAGS: Record<string, true> = {
  '--baseline': true,
  '--candidate': true,
  '--out': true,
  '--benchmark': true,
  '--benchmark-artifacts': true,
  '--dir': true,
  '--baseline-log': true,
  '--candidate-log': true,
};
const BOOLEAN_FLAGS: Record<string, true> = {
  '--keep-snapshots': true,
  '--head': true,
};

function parseCli(argv: string[]): ParsedCli {
  const [command = '', ...rest] = argv;
  const flags: Record<string, FlagValue> = {};
  const positional: string[] = [];
  for (let index = 0; index < rest.length; index += 1) {
    const token = rest[index];
    if (!token.startsWith('--')) {
      positional.push(token);
      continue;
    }
    const [name, inline] = token.split('=', 2);
    if (BOOLEAN_FLAGS[name]) {
      flags[name] = true;
      continue;
    }
    if (!VALUE_FLAGS[name]) {
      throw new Error(`unknown flag: ${name}`);
    }
    const value = inline ?? rest[index + 1];
    if (
      value === undefined ||
      (inline === undefined && value.startsWith('--'))
    ) {
      throw new Error(`missing value for ${name}`);
    }
    if (inline === undefined) index += 1;
    flags[name] = value;
  }
  return { command, flags, positional };
}

function stringFlag(parsed: ParsedCli, name: string): string | undefined {
  const value = parsed.flags[name];
  if (value === undefined) return undefined;
  if (typeof value !== 'string') throw new Error(`${name} requires a value`);
  return value;
}

function boolFlag(parsed: ParsedCli, name: string): boolean {
  return parsed.flags[name] === true;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function requiredFlag(parsed: ParsedCli, name: string): string {
  const value = stringFlag(parsed, name);
  if (!value) throw new Error(`${name} is required`);
  return value;
}

function runGit(args: string[], input?: Buffer | string): Buffer {
  const result = spawnSync('git', args, {
    cwd: REPO_ROOT,
    input,
    maxBuffer: 256 * 1024 * 1024,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    const stderr = result.stderr?.toString('utf8').trim() ?? '';
    throw new Error(`git ${args.join(' ')} failed: ${stderr}`);
  }
  return result.stdout;
}

function resolveCommit(ref: string): CommitInfo {
  const sha = runGit(['rev-parse', '--verify', `${ref}^{commit}`])
    .toString('utf8')
    .trim();
  const treeSha = runGit(['rev-parse', `${sha}^{tree}`])
    .toString('utf8')
    .trim();
  return { ref, sha, treeSha };
}

function resolveExistingCommit(sha: string): CommitInfo {
  const resolved = resolveCommit(sha);
  return { ref: sha, sha: resolved.sha, treeSha: resolved.treeSha };
}

function sha256Buffer(value: Buffer | string): string {
  return createHash('sha256').update(value).digest('hex');
}

function sha256File(path: string): string {
  return sha256Buffer(readFileSync(path));
}

function gitBlobSha256(sha: string, path: string): string | null {
  const result = spawnSync('git', ['show', `${sha}:${path}`], {
    cwd: REPO_ROOT,
    maxBuffer: 256 * 1024 * 1024,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) return null;
  return sha256Buffer(result.stdout);
}

function normalizeTestPath(value: string): string {
  const match = value.match(
    /(?:^|\/)((?:tests|src|e2e)\/[^():]+\.(?:test|spec)\.[cm]?[jt]sx?)/,
  );
  return match ? match[1] : value;
}

const ANSI_PATTERN = /\u001b\[[0-9;]*m/g;
const TEST_FILE_HEADER = /^(\S+\.(?:test|spec)\.[cm]?[jt]sx?):\s*$/;
const STACK_TEST_FILE =
  /(?:^|[\\/])((?:tests|src|e2e)\/[^\s():]+\.(?:test|spec)\.[cm]?[jt]sx?):\d+:\d+/;
const FAIL_LINE = /^\s*\(fail\)\s+(.*?)(?:\s+\[\d+(?:\.\d+)?m?s\])?\s*$/;

function previousFailFile(lines: string[], failIndex: number): string | null {
  const floor = Math.max(0, failIndex - 40);
  for (let index = failIndex - 1; index >= floor; index -= 1) {
    const line = lines[index];
    if (line.startsWith('(fail)')) break;
    const match = line.match(STACK_TEST_FILE);
    if (match) return normalizeTestPath(match[1]);
  }
  return null;
}

function lastCount(text: string, label: string): number {
  const pattern = new RegExp(`^\\s*(\\d+)\\s+${label}\\s*$`, 'gm');
  let value = 0;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(text)) !== null) {
    value = Number(match[1]);
  }
  return value;
}

export function parseUnitLog(rawText: string): UnitSummary {
  const text = rawText.replace(ANSI_PATTERN, '');
  const lines = text.split(/\r?\n/);
  const failures: UnitFailure[] = [];
  let currentHeader = 'unknown';
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    const headerMatch = line.match(TEST_FILE_HEADER);
    if (headerMatch) {
      currentHeader = normalizeTestPath(headerMatch[1]);
      continue;
    }
    const failMatch = line.match(FAIL_LINE);
    if (!failMatch) continue;
    const file = previousFailFile(lines, index) ?? currentHeader;
    failures.push({
      file,
      name: failMatch[1].trim(),
      raw: line.trim(),
    });
  }
  const pass = lastCount(text, 'pass');
  const skip = lastCount(text, 'skip');
  const fail = lastCount(text, 'fail');
  const summaryMatches = [
    ...text.matchAll(
      /^\s*Ran (\d+) tests across (\d+) files\. \[([^\]]+)\]\s*$/gm,
    ),
  ];
  const summary = summaryMatches.at(-1);
  const ran = summary ? Number(summary[1]) : 0;
  const files = summary ? Number(summary[2]) : 0;
  const duration = summary ? summary[3] : null;
  const parseIssues: string[] = [];
  if (!summary) parseIssues.push('missing Bun test summary footer');
  if (failures.length !== fail) {
    parseIssues.push(
      `parsed ${failures.length} failure lines but summary reports ${fail} fail`,
    );
  }
  if (summary && pass + skip + fail !== ran) {
    parseIssues.push(
      `counts pass(${pass}) + skip(${skip}) + fail(${fail}) != ran(${ran})`,
    );
  }
  return {
    pass,
    skip,
    fail,
    ran,
    files,
    duration,
    failures,
    valid: parseIssues.length === 0,
    parseIssues,
  };
}

function failureId(failure: UnitFailure): string {
  return `${failure.file}::${failure.name}`;
}

function countIds(failures: UnitFailure[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const failure of failures) {
    const id = failureId(failure);
    counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  return counts;
}

export function compareFailureSets(
  baseline: UnitFailure[],
  candidate: UnitFailure[],
): FailureParity {
  const baselineCounts = countIds(baseline);
  const candidateCounts = countIds(candidate);
  const newFailureIds: string[] = [];
  const removedFailureIds: string[] = [];
  for (const [id, count] of candidateCounts) {
    const delta = count - (baselineCounts.get(id) ?? 0);
    for (let index = 0; index < delta; index += 1) newFailureIds.push(id);
  }
  for (const [id, count] of baselineCounts) {
    const delta = count - (candidateCounts.get(id) ?? 0);
    for (let index = 0; index < delta; index += 1) removedFailureIds.push(id);
  }
  newFailureIds.sort();
  removedFailureIds.sort();
  return {
    baselineCount: baseline.length,
    candidateCount: candidate.length,
    identicalMultiset:
      newFailureIds.length === 0 && removedFailureIds.length === 0,
    newFailureIds,
    removedFailureIds,
  };
}

function buildSourceIntegrity(
  baselineSha: string,
  candidateSha: string,
  baselineTreeSha: string,
  candidateTreeSha: string,
): SourceIntegrity {
  const rawPaths = runGit([
    'diff',
    '--name-only',
    '-z',
    baselineSha,
    candidateSha,
    '--',
    ...SOURCE_PATHS,
  ]);
  const changedPaths = rawPaths
    .toString('utf8')
    .split('\0')
    .filter((path) => path.length > 0)
    .sort();
  return {
    pathspecs: SOURCE_PATHS,
    baselineTreeSha,
    candidateTreeSha,
    changedFiles: changedPaths.map((path) => ({
      path,
      baselineSha256: gitBlobSha256(baselineSha, path),
      candidateSha256: gitBlobSha256(candidateSha, path),
    })),
  };
}

function archiveSnapshot(sha: string, destination: string): void {
  mkdirSync(destination, { recursive: true });
  const archived = spawnSync(
    'sh',
    [
      '-c',
      'set -o pipefail; git archive "$1" | tar -xf - -C "$2"',
      'sh',
      sha,
      destination,
    ],
    { cwd: REPO_ROOT },
  );
  if (archived.error) throw archived.error;
  if (archived.status !== 0) {
    throw new Error(
      `failed to archive ${sha}: ${archived.stderr?.toString('utf8').trim() ?? 'unknown error'}`,
    );
  }
  const nodeModules = join(REPO_ROOT, 'node_modules');
  if (existsSync(nodeModules)) {
    symlinkSync(nodeModules, join(destination, 'node_modules'));
  }
}

function listFiles(root: string): string[] {
  const files: string[] = [];
  const walk = (directory: string): void => {
    for (const entry of readdirSync(directory).sort()) {
      const fullPath = join(directory, entry);
      const stats = lstatSync(fullPath);
      if (stats.isDirectory()) {
        walk(fullPath);
      } else if (stats.isFile()) {
        files.push(fullPath);
      }
    }
  };
  if (!existsSync(root)) return files;
  walk(root);
  return files;
}

function relativePath(root: string, path: string): string {
  return relative(root, path).split(sep).join('/');
}

function artifactList(root: string): BenchmarkArtifact[] {
  return listFiles(root)
    .map((path) => ({
      path: relativePath(root, path),
      sha256: sha256File(path),
    }))
    .sort((left, right) => left.path.localeCompare(right.path));
}

async function runUnitSnapshot(
  sha: string,
  snapshotDir: string,
  logPath: string,
): Promise<{ summary: UnitSummary; exitCode: number }> {
  archiveSnapshot(sha, snapshotDir);
  const fd = openSync(logPath, 'w');
  let exitCode = 1;
  try {
    exitCode = await runSuite({
      mode: 'unit',
      cwd: snapshotDir,
      env: process.env,
      stdout: fd,
      stderr: fd,
      stdin: 'ignore',
    });
  } finally {
    closeSync(fd);
  }
  const raw = readFileSync(logPath, 'utf8');
  return { summary: parseUnitLog(raw), exitCode };
}

function unitRunFromSummary(
  summary: UnitSummary,
  log: string,
  logPath: string,
  exitCode: number,
): UnitRun {
  return {
    ...summary,
    log,
    logSha256: sha256File(logPath),
    exitCode,
  };
}

function buildVerdict(
  baselineUnit: UnitSummary,
  candidateUnit: UnitSummary,
  parity: FailureParity,
  benchmark: BenchmarkResult | null,
): Verdict {
  const reasons: string[] = [];
  if (!baselineUnit.valid) {
    reasons.push(
      `baseline unit log invalid: ${baselineUnit.parseIssues.join('; ')}`,
    );
  }
  if (!candidateUnit.valid) {
    reasons.push(
      `candidate unit log invalid: ${candidateUnit.parseIssues.join('; ')}`,
    );
  }
  if (!parity.identicalMultiset) {
    reasons.push(
      `unit failure sets differ: ${parity.newFailureIds.length} new, ${parity.removedFailureIds.length} removed`,
    );
  }
  if (benchmark && benchmark.exitCode !== 0) {
    reasons.push(`benchmark command exited with ${benchmark.exitCode}`);
  }
  return {
    ok: reasons.length === 0,
    newFailureCount: parity.newFailureIds.length,
    benchmarkOk: benchmark ? benchmark.exitCode === 0 : null,
    reasons,
  };
}

function evidenceArtifactPath(
  dir: string,
  relativeArtifactPath: string,
): string {
  const fullPath = resolve(dir, relativeArtifactPath);
  if (fullPath === dir || !nestedPath(dir, fullPath)) {
    throw new Error(
      `artifact path escapes evidence directory: ${relativeArtifactPath}`,
    );
  }
  return fullPath;
}

function nestedPath(parent: string, child: string): boolean {
  const rel = relative(parent, child);
  return rel === '' || (!rel.startsWith('..') && !rel.startsWith(sep));
}

export async function runBenchmarkCommand(
  command: string,
  outDir: string,
  baseline: CommitInfo,
  candidate: CommitInfo,
  artifactsSource: string | undefined,
): Promise<BenchmarkResult> {
  const logPath = join(outDir, 'benchmark.log');
  const env: Record<string, string | undefined> = {
    ...process.env,
    EVIDENCE_BASELINE_REF: baseline.sha,
    EVIDENCE_BASELINE_SHA: baseline.sha,
    EVIDENCE_CANDIDATE_REF: candidate.sha,
    EVIDENCE_CANDIDATE_SHA: candidate.sha,
    EVIDENCE_DIR: outDir,
    R08_BASELINE_REF: baseline.sha,
    R08_CANDIDATE_REF: candidate.sha,
    R04_CANDIDATE_REF: candidate.sha,
  };
  const fd = openSync(logPath, 'w');
  let exitCode = 1;
  try {
    const child = Bun.spawn({
      cmd: ['sh', '-c', command],
      cwd: REPO_ROOT,
      env,
      stdout: fd,
      stderr: fd,
      stdin: 'ignore',
    });
    exitCode = await child.exited;
  } finally {
    closeSync(fd);
  }
  let artifacts: BenchmarkArtifact[] | null = null;
  if (artifactsSource) {
    const source = resolve(REPO_ROOT, artifactsSource);
    if (!existsSync(source) || !statSync(source).isDirectory()) {
      throw new Error(
        `--benchmark-artifacts is not a directory: ${artifactsSource}`,
      );
    }
    const destination = join(outDir, 'benchmark-artifacts');
    if (nestedPath(source, destination)) {
      throw new Error(
        '--benchmark-artifacts directory must not contain the evidence output directory',
      );
    }
    cpSync(source, destination, { recursive: true });
    artifacts = artifactList(destination).map((artifact) => ({
      path: `benchmark-artifacts/${artifact.path}`,
      sha256: artifact.sha256,
    }));
  }
  return {
    command,
    exitCode,
    log: 'benchmark.log',
    logSha256: sha256File(logPath),
    artifacts,
  };
}

function cleanSnapshotRoot(path: string): void {
  rmSync(path, { recursive: true, force: true });
}

async function runEvidence(parsed: ParsedCli): Promise<number> {
  const baselineRef = requiredFlag(parsed, '--baseline');
  const candidateRef = requiredFlag(parsed, '--candidate');
  const baseline = resolveCommit(baselineRef);
  const candidate = resolveCommit(candidateRef);
  const benchmarkCommand = stringFlag(parsed, '--benchmark');
  const benchmarkArtifacts = stringFlag(parsed, '--benchmark-artifacts');
  if (benchmarkArtifacts && !benchmarkCommand) {
    throw new Error('--benchmark-artifacts requires --benchmark');
  }
  const outDir = resolve(
    REPO_ROOT,
    stringFlag(parsed, '--out') ??
      join(
        '.tmp',
        'evidence-gate',
        `${candidate.sha.slice(0, 7)}-${Date.now().toString(36)}`,
      ),
  );
  if (existsSync(outDir) && readdirSync(outDir).length > 0) {
    throw new Error(`evidence output directory is not empty: ${outDir}`);
  }
  mkdirSync(outDir, { recursive: true });
  const snapshotRoot = join(
    REPO_ROOT,
    '.tmp',
    'evidence-gate',
    `snapshots-${Date.now().toString(36)}-${process.pid}`,
  );
  mkdirSync(snapshotRoot, { recursive: true });
  const keepSnapshots = boolFlag(parsed, '--keep-snapshots');
  try {
    console.log(
      `evidence: running baseline unit ${baseline.sha.slice(0, 12)} (${baselineRef})`,
    );
    const baselineSnapshot = join(snapshotRoot, 'baseline');
    const baselineLogPath = join(outDir, 'baseline.log');
    const baselineResult = await runUnitSnapshot(
      baseline.sha,
      baselineSnapshot,
      baselineLogPath,
    );
    console.log(
      `evidence: running candidate unit ${candidate.sha.slice(0, 12)} (${candidateRef})`,
    );
    const candidateSnapshot = join(snapshotRoot, 'candidate');
    const candidateLogPath = join(outDir, 'candidate.log');
    const candidateResult = await runUnitSnapshot(
      candidate.sha,
      candidateSnapshot,
      candidateLogPath,
    );
    const baselineUnit = unitRunFromSummary(
      baselineResult.summary,
      'baseline.log',
      baselineLogPath,
      baselineResult.exitCode,
    );
    const candidateUnit = unitRunFromSummary(
      candidateResult.summary,
      'candidate.log',
      candidateLogPath,
      candidateResult.exitCode,
    );
    const parity = compareFailureSets(
      baselineUnit.failures,
      candidateUnit.failures,
    );
    let benchmark: BenchmarkResult | null = null;
    if (benchmarkCommand) {
      console.log('evidence: running benchmark command');
      benchmark = await runBenchmarkCommand(
        benchmarkCommand,
        outDir,
        baseline,
        candidate,
        benchmarkArtifacts,
      );
    }
    const sourceIntegrity = buildSourceIntegrity(
      baseline.sha,
      candidate.sha,
      baseline.treeSha,
      candidate.treeSha,
    );
    const verdict = buildVerdict(
      baselineUnit,
      candidateUnit,
      parity,
      benchmark,
    );
    const comparison: Comparison = {
      schemaVersion: 1,
      baseline,
      candidate,
      unit: {
        baseline: baselineUnit,
        candidate: candidateUnit,
        parity,
      },
      sourceIntegrity,
      benchmark,
      verdict,
    };
    writeFileSync(
      join(outDir, 'comparison.json'),
      `${JSON.stringify(comparison, null, 2)}\n`,
    );
    const artifacts = listFiles(outDir)
      .map((path) => ({
        path: relativePath(outDir, path),
        sha256: sha256File(path),
      }))
      .filter((artifact) => artifact.path !== 'manifest.json')
      .sort((left, right) => left.path.localeCompare(right.path));
    const manifest: Manifest = {
      schemaVersion: 1,
      generatedAt: new Date().toISOString(),
      baseline,
      candidate,
      sourceIntegrity,
      verdict,
      artifacts,
    };
    writeFileSync(
      join(outDir, 'manifest.json'),
      `${JSON.stringify(manifest, null, 2)}\n`,
    );
    console.log(
      `evidence: baseline ${baselineUnit.pass}/${baselineUnit.fail}/${baselineUnit.skip}, candidate ${candidateUnit.pass}/${candidateUnit.fail}/${candidateUnit.skip}, new failures ${parity.newFailureIds.length}, verdict ${verdict.ok ? 'PASS' : 'FAIL'}`,
    );
    for (const reason of verdict.reasons) console.error(`evidence: ${reason}`);
    console.log(`evidence: manifest ${join(outDir, 'manifest.json')}`);
    return verdict.ok ? 0 : 1;
  } finally {
    if (keepSnapshots) {
      console.log(`evidence: kept snapshots at ${snapshotRoot}`);
    } else {
      cleanSnapshotRoot(snapshotRoot);
    }
  }
}

function readJson<T>(path: string): T {
  return JSON.parse(readFileSync(path, 'utf8')) as T;
}

function verifySummaryMatches(
  label: string,
  stored: UnitRun,
  parsed: UnitSummary,
  logPath: string,
  expectedLogSha256: string,
): string[] {
  const errors: string[] = [];
  if (!parsed.valid) {
    errors.push(
      `${label} log no longer parses cleanly: ${parsed.parseIssues.join('; ')}`,
    );
  }
  if (sha256File(logPath) !== expectedLogSha256) {
    errors.push(`${label} log sha256 differs from manifest`);
  }
  const comparableStored = {
    pass: stored.pass,
    skip: stored.skip,
    fail: stored.fail,
    ran: stored.ran,
    files: stored.files,
    duration: stored.duration,
    failures: stored.failures,
    valid: stored.valid,
    parseIssues: stored.parseIssues,
  };
  if (JSON.stringify(comparableStored) !== JSON.stringify(parsed)) {
    errors.push(`${label} log summary does not match comparison.json`);
  }
  return errors;
}

function checkEvidence(parsed: ParsedCli): number {
  const dir = resolve(
    REPO_ROOT,
    stringFlag(parsed, '--dir') ?? parsed.positional[0] ?? '',
  );
  if (!stringFlag(parsed, '--dir') && !parsed.positional[0]) {
    throw new Error('--dir is required');
  }
  const manifestPath = join(dir, 'manifest.json');
  const comparisonPath = join(dir, 'comparison.json');
  if (!existsSync(manifestPath))
    throw new Error(`manifest not found: ${manifestPath}`);
  if (!existsSync(comparisonPath)) {
    throw new Error(`comparison not found: ${comparisonPath}`);
  }
  const manifest = readJson<Manifest>(manifestPath);
  const comparison = readJson<Comparison>(comparisonPath);
  const errors: string[] = [];
  if (manifest.schemaVersion !== 1 || comparison.schemaVersion !== 1) {
    errors.push('unsupported evidence schema version');
  }
  const candidateFlag = requiredFlag(parsed, '--candidate');
  const baselineFlag = stringFlag(parsed, '--baseline');
  const candidateArg = resolveCommit(candidateFlag);
  if (candidateArg.sha !== manifest.candidate.sha) {
    errors.push(
      `candidate mismatch: requested ${candidateArg.sha}, evidence bound to ${manifest.candidate.sha}`,
    );
  }
  if (baselineFlag) {
    const baselineArg = resolveCommit(baselineFlag);
    if (baselineArg.sha !== manifest.baseline.sha) {
      errors.push(
        `baseline mismatch: requested ${baselineArg.sha}, evidence bound to ${manifest.baseline.sha}`,
      );
    }
  }
  if (boolFlag(parsed, '--head')) {
    const head = runGit(['rev-parse', 'HEAD']).toString('utf8').trim();
    if (head !== manifest.candidate.sha) {
      errors.push(
        `candidate is not HEAD: HEAD ${head}, evidence candidate ${manifest.candidate.sha}`,
      );
    }
  }
  if (
    JSON.stringify(manifest.baseline) !== JSON.stringify(comparison.baseline)
  ) {
    errors.push('manifest baseline does not match comparison baseline');
  }
  if (
    JSON.stringify(manifest.candidate) !== JSON.stringify(comparison.candidate)
  ) {
    errors.push('manifest candidate does not match comparison candidate');
  }
  for (const commit of [manifest.baseline, manifest.candidate]) {
    const resolved = resolveExistingCommit(commit.sha);
    if (resolved.treeSha !== commit.treeSha) {
      errors.push(
        `tree mismatch for ${commit.sha}: manifest ${commit.treeSha}, git ${resolved.treeSha}`,
      );
    }
  }
  const listed = new Map(
    manifest.artifacts.map((artifact) => [artifact.path, artifact.sha256]),
  );
  if (!listed.has('comparison.json')) {
    errors.push('manifest is missing comparison.json artifact');
  }
  if (!manifest.sourceIntegrity) {
    errors.push('manifest is missing source integrity');
  } else if (
    JSON.stringify(manifest.sourceIntegrity) !==
    JSON.stringify(comparison.sourceIntegrity)
  ) {
    errors.push('manifest source integrity does not match comparison.json');
  }
  if (!manifest.verdict) {
    errors.push('manifest is missing verdict');
  } else if (
    JSON.stringify(manifest.verdict) !== JSON.stringify(comparison.verdict)
  ) {
    errors.push('manifest verdict does not match comparison.json');
  }
  const actualFiles = listFiles(dir)
    .map((path) => relativePath(dir, path))
    .filter((path) => path !== 'manifest.json')
    .sort();
  const listedPaths = [...listed.keys()].sort();
  if (JSON.stringify(actualFiles) !== JSON.stringify(listedPaths)) {
    errors.push('evidence directory files do not match manifest artifact list');
  }
  for (const artifact of manifest.artifacts) {
    let artifactPath: string;
    try {
      artifactPath = evidenceArtifactPath(dir, artifact.path);
    } catch (error) {
      errors.push(errorMessage(error));
      continue;
    }
    if (!existsSync(artifactPath)) {
      errors.push(`missing artifact: ${artifact.path}`);
    } else if (sha256File(artifactPath) !== artifact.sha256) {
      errors.push(`checksum mismatch: ${artifact.path}`);
    }
  }
  if (comparison.unit.baseline.log !== 'baseline.log') {
    errors.push('baseline log path must be baseline.log');
  }
  if (comparison.unit.candidate.log !== 'candidate.log') {
    errors.push('candidate log path must be candidate.log');
  }
  const baselineLogPath = join(dir, comparison.unit.baseline.log);
  const candidateLogPath = join(dir, comparison.unit.candidate.log);
  if (existsSync(baselineLogPath)) {
    errors.push(
      ...verifySummaryMatches(
        'baseline',
        comparison.unit.baseline,
        parseUnitLog(readFileSync(baselineLogPath, 'utf8')),
        baselineLogPath,
        comparison.unit.baseline.logSha256,
      ),
    );
  } else {
    errors.push('missing baseline unit log');
  }
  if (existsSync(candidateLogPath)) {
    errors.push(
      ...verifySummaryMatches(
        'candidate',
        comparison.unit.candidate,
        parseUnitLog(readFileSync(candidateLogPath, 'utf8')),
        candidateLogPath,
        comparison.unit.candidate.logSha256,
      ),
    );
  } else {
    errors.push('missing candidate unit log');
  }
  const parsedBaseline = existsSync(baselineLogPath)
    ? parseUnitLog(readFileSync(baselineLogPath, 'utf8'))
    : null;
  const parsedCandidate = existsSync(candidateLogPath)
    ? parseUnitLog(readFileSync(candidateLogPath, 'utf8'))
    : null;
  if (parsedBaseline && parsedCandidate) {
    const parity = compareFailureSets(
      parsedBaseline.failures,
      parsedCandidate.failures,
    );
    if (JSON.stringify(parity) !== JSON.stringify(comparison.unit.parity)) {
      errors.push('recomputed failure parity does not match comparison.json');
    }
    if (!parity.identicalMultiset) {
      errors.push('evidence contains new or removed unit failures');
    }
    const recomputedVerdict = buildVerdict(
      parsedBaseline,
      parsedCandidate,
      parity,
      comparison.benchmark,
    );
    if (
      JSON.stringify(recomputedVerdict) !== JSON.stringify(comparison.verdict)
    ) {
      errors.push('recomputed verdict does not match comparison.json');
    }
    if (
      manifest.verdict &&
      JSON.stringify(recomputedVerdict) !== JSON.stringify(manifest.verdict)
    ) {
      errors.push('recomputed verdict does not match manifest');
    }
  }
  const recomputedSource = buildSourceIntegrity(
    manifest.baseline.sha,
    manifest.candidate.sha,
    manifest.baseline.treeSha,
    manifest.candidate.treeSha,
  );
  if (
    JSON.stringify(recomputedSource) !==
    JSON.stringify(comparison.sourceIntegrity)
  ) {
    errors.push('source integrity manifest does not match git objects');
  }
  if (comparison.benchmark) {
    if (comparison.benchmark.log !== 'benchmark.log') {
      errors.push('benchmark log path must be benchmark.log');
    }
    let benchmarkLogPath: string;
    try {
      benchmarkLogPath = evidenceArtifactPath(dir, comparison.benchmark.log);
    } catch (error) {
      errors.push(errorMessage(error));
      benchmarkLogPath = '';
    }
    if (benchmarkLogPath && !existsSync(benchmarkLogPath)) {
      errors.push('missing benchmark log');
    } else if (
      benchmarkLogPath &&
      sha256File(benchmarkLogPath) !== comparison.benchmark.logSha256
    ) {
      errors.push('benchmark log sha256 mismatch');
    }
    if (comparison.benchmark.exitCode !== 0) {
      errors.push(
        `benchmark command failed with exit code ${comparison.benchmark.exitCode}`,
      );
    }
    for (const artifact of comparison.benchmark.artifacts ?? []) {
      let artifactPath: string;
      try {
        artifactPath = evidenceArtifactPath(dir, artifact.path);
      } catch (error) {
        errors.push(errorMessage(error));
        continue;
      }
      if (!existsSync(artifactPath)) {
        errors.push(`missing benchmark artifact: ${artifact.path}`);
      } else if (sha256File(artifactPath) !== artifact.sha256) {
        errors.push(`benchmark artifact checksum mismatch: ${artifact.path}`);
      }
    }
  }
  if (!comparison.verdict.ok) {
    errors.push(
      `recorded verdict is FAIL: ${comparison.verdict.reasons.join('; ')}`,
    );
  }
  if (comparison.verdict.reasons.length > 0) {
    errors.push('recorded verdict has non-empty failure reasons');
  }
  if (comparison.verdict.newFailureCount !== 0) {
    errors.push(
      `recorded new failure count is ${comparison.verdict.newFailureCount}`,
    );
  }
  if (errors.length > 0) {
    for (const error of errors) console.error(`evidence check: FAIL: ${error}`);
    return 1;
  }
  console.log(
    `evidence check: PASS candidate=${manifest.candidate.sha} baseline=${manifest.baseline.sha} newFailures=0`,
  );
  return 0;
}

function compareLogs(parsed: ParsedCli): number {
  const baselineLog = requiredFlag(parsed, '--baseline-log');
  const candidateLog = requiredFlag(parsed, '--candidate-log');
  const baseline = parseUnitLog(readFileSync(resolve(baselineLog), 'utf8'));
  const candidate = parseUnitLog(readFileSync(resolve(candidateLog), 'utf8'));
  const result = {
    baseline,
    candidate,
    parity: compareFailureSets(baseline.failures, candidate.failures),
  };
  const json = `${JSON.stringify(result, null, 2)}\n`;
  const out = stringFlag(parsed, '--out');
  if (out) {
    writeFileSync(resolve(out), json);
  } else {
    process.stdout.write(json);
  }
  return baseline.valid && candidate.valid ? 0 : 1;
}

function usage(): string {
  return [
    'Usage:',
    '  bun scripts/test/evidence.ts run --baseline <ref> --candidate <ref> [--out <dir>] [--benchmark <cmd>] [--benchmark-artifacts <dir>] [--keep-snapshots]',
    '  bun scripts/test/evidence.ts check --dir <dir> --candidate <ref> [--baseline <ref>] [--head]',
    '  bun scripts/test/evidence.ts compare --baseline-log <file> --candidate-log <file> [--out <file>]',
  ].join('\n');
}

async function main(): Promise<number> {
  const parsed = parseCli(process.argv.slice(2));
  switch (parsed.command) {
    case 'run':
      return runEvidence(parsed);
    case 'check':
      return checkEvidence(parsed);
    case 'compare':
      return compareLogs(parsed);
    case 'help':
    case '--help':
    case '-h':
      console.log(usage());
      return 0;
    default:
      throw new Error(`unknown command: ${parsed.command || '(missing)'}`);
  }
}

if (import.meta.main) {
  try {
    const code = await main();
    process.exit(code);
  } catch (error) {
    console.error(`evidence: FAILED\n- ${errorMessage(error)}`);
    process.exit(1);
  }
}
