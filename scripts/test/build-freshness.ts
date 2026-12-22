import { createHash } from 'node:crypto';
import { loadEnvConfig, updateInitialEnv } from '@next/env';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { TestEnvError } from '../test-env/types';

export const FINGERPRINT_VERSION = 'r07.2a-v1';
export const BUILD_MANIFEST_FILE = 'iserve-build-manifest.json';
const STATE_ENV_KEY = 'ISE_TEST_ENV_STATE_ROOT';
const TEST_FILE_PATTERN = /\.(?:test|spec)\.[cm]?[jt]sx?$/;
const ROOT_INPUT_FILES = [
  'package.json',
  'bun.lock',
  'tsconfig.json',
  'next-env.d.ts',
] as const;
const ROOT_INPUT_PREFIXES = ['next.config.', 'postcss.config.'] as const;
const EXTRA_ROOT_INPUTS = [
  'middleware.ts',
  'middleware.tsx',
  'proxy.ts',
  'proxy.tsx',
  'instrumentation.ts',
  'instrumentation.tsx',
] as const;
const ARTIFACT_TREE_ROOTS = ['.next/static', '.next/server'] as const;
const ARTIFACT_FILES = [
  'BUILD_ID',
  'build-manifest.json',
  'routes-manifest.json',
  'app-path-routes-manifest.json',
  'prerender-manifest.json',
  'required-server-files.json',
] as const;
const MANIFEST_KEYS = [
  'schemaVersion',
  'fingerprintVersion',
  'buildKey',
  'runtimeAssetsHash',
  'sourceFileCount',
  'publicFileCount',
  'buildId',
  'builtAt',
  'root',
  'distDir',
  'toolchain',
  'artifacts',
  'artifactTree',
] as const;

export interface ToolchainIdentity {
  bun: string;
  next: string;
  platform: string;
  arch: string;
}

export interface ArtifactHash {
  path: string;
  size: number;
  sha256: string;
}

export interface BuildFingerprint {
  fingerprintVersion: string;
  buildKey: string;
  runtimeAssetsHash: string;
  sourceFileCount: number;
  publicFileCount: number;
  toolchain: ToolchainIdentity;
}

export interface ArtifactTree {
  roots: string[];
  fileCount: number;
  sha256: string;
}

export interface BuildManifest extends BuildFingerprint {
  schemaVersion: 1;
  buildId: string;
  builtAt: string;
  root: string;
  distDir: '.next';
  artifacts: ArtifactHash[];
  artifactTree: ArtifactTree;
}

export type FreshnessInspection =
  | { ok: true; manifest: BuildManifest; current: BuildFingerprint }
  | { ok: false; reason: string; current: BuildFingerprint };

function sha256(data: string | Uint8Array): string {
  return createHash('sha256').update(data).digest('hex');
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function buildStateRoot(
  env: Record<string, string | undefined> = process.env,
): string {
  const configured = env[STATE_ENV_KEY]?.trim();
  return configured
    ? resolve(configured)
    : join(homedir(), '.local', 'state', 'i-serve-test-env');
}

export function artifactGuardPath(
  root: string,
  stateRoot = buildStateRoot(),
): string {
  const key = sha256(resolve(root)).slice(0, 12);
  return join(stateRoot, 'build-artifacts', `${key}.guard`);
}

export function manifestPath(root: string): string {
  return join(resolve(root), '.next', BUILD_MANIFEST_FILE);
}

function walkFiles(
  root: string,
  relRoot: string,
  options: { includeTests: boolean },
): string[] {
  const start = join(root, relRoot);
  if (!existsSync(start)) return [];
  const files: string[] = [];
  const visit = (directory: string): void => {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const absolute = join(directory, entry.name);
      if (entry.isDirectory()) {
        if (!options.includeTests && entry.name === '__tests__') continue;
        visit(absolute);
        continue;
      }
      if (!entry.isFile() && !entry.isSymbolicLink()) continue;
      const rel = relative(root, absolute).split(sep).join('/');
      if (!options.includeTests && TEST_FILE_PATTERN.test(rel)) continue;
      files.push(rel);
    }
  };
  visit(start);
  return files;
}

function fileEntry(root: string, relativePath: string): string {
  const absolute = join(root, ...relativePath.split('/'));
  const stats = statSync(absolute);
  const mode = stats.mode & 0o111 ? 'x' : '-';
  return `${relativePath}\u0000${stats.size}\u0000${mode}\u0000${sha256(readFileSync(absolute))}`;
}

function toolchainIdentity(root: string): ToolchainIdentity {
  let nextVersion = 'missing';
  const nextPackage = join(root, 'node_modules', 'next', 'package.json');
  if (existsSync(nextPackage)) {
    try {
      const parsed = JSON.parse(readFileSync(nextPackage, 'utf8')) as {
        version?: unknown;
      };
      if (typeof parsed.version === 'string' && parsed.version.length > 0) {
        nextVersion = parsed.version;
      }
    } catch {
      nextVersion = 'unreadable';
    }
  }
  return {
    bun: Bun.version,
    next: nextVersion,
    platform: process.platform,
    arch: process.arch,
  };
}

function applyEnvironment(target: Record<string, string | undefined>): void {
  for (const key of Object.keys(process.env)) {
    if (target[key] === undefined) delete process.env[key];
  }
  for (const [key, value] of Object.entries(target)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
}

let loaderInitialized = false;
let trackedInitialEnvironment: Record<string, string | undefined> = {
  ...process.env,
};

function replaceInitialEnvironment(
  target: Record<string, string | undefined>,
): void {
  const patch: Record<string, string | undefined> = {};
  for (const key of Object.keys(trackedInitialEnvironment)) {
    if (target[key] === undefined) patch[key] = undefined;
  }
  for (const [key, value] of Object.entries(target)) {
    if (value !== undefined && trackedInitialEnvironment[key] !== value) {
      patch[key] = value;
    }
  }
  updateInitialEnv(patch);
  trackedInitialEnvironment = { ...target };
}

function loadEffectiveEnvironment(
  root: string,
  env: Record<string, string | undefined>,
): Record<string, string | undefined> {
  const savedProcess = { ...process.env };
  const previousTracked = { ...trackedInitialEnvironment };
  const loaderEnv = { ...env, NODE_ENV: 'production' };
  try {
    applyEnvironment(loaderEnv);
    if (loaderInitialized) replaceInitialEnvironment(loaderEnv);
    const loaded = loadEnvConfig(root, false, undefined, true);
    if (!loaderInitialized) {
      loaderInitialized = true;
      trackedInitialEnvironment = { ...loaderEnv };
    }
    return { ...loaded.combinedEnv };
  } finally {
    applyEnvironment(savedProcess);
    if (loaderInitialized) replaceInitialEnvironment(previousTracked);
  }
}

function isBuildEnvironmentKey(key: string): boolean {
  return (
    key.startsWith('NEXT_PUBLIC_') ||
    key === 'NEXT_TELEMETRY_DISABLED' ||
    key === 'NEXT_PRIVATE_BUILD_WORKER'
  );
}

function publicEnvironmentEntries(
  root: string,
  env: Record<string, string | undefined>,
): string[] {
  const effective = loadEffectiveEnvironment(root, env);
  for (const [key, value] of Object.entries(env)) {
    if (!isBuildEnvironmentKey(key)) continue;
    if (value === undefined) delete effective[key];
    else effective[key] = value;
  }
  const entries: Array<[string, string]> = [];
  for (const [key, value] of Object.entries(effective)) {
    if (value === undefined) continue;
    if (isBuildEnvironmentKey(key)) {
      entries.push([key, value]);
    }
  }
  return entries
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([key, value]) => `${key}=${sha256(value)}`);
}

export function computeBuildFingerprint(
  rootDir = process.cwd(),
  env: Record<string, string | undefined> = process.env,
): BuildFingerprint {
  const root = resolve(rootDir);
  const sourceFiles = new Set<string>();
  for (const name of ROOT_INPUT_FILES) {
    if (existsSync(join(root, name))) sourceFiles.add(name);
  }
  for (const name of EXTRA_ROOT_INPUTS) {
    if (existsSync(join(root, name))) sourceFiles.add(name);
  }
  for (const entry of readdirSync(root)) {
    if (ROOT_INPUT_PREFIXES.some((prefix) => entry.startsWith(prefix))) {
      if (statSync(join(root, entry)).isFile()) sourceFiles.add(entry);
    }
  }
  for (const rel of walkFiles(root, 'src', { includeTests: false })) {
    sourceFiles.add(rel);
  }
  const sourceEntries = [...sourceFiles]
    .sort()
    .map((path) => fileEntry(root, path));
  const publicEntries = walkFiles(root, 'public', { includeTests: true })
    .sort()
    .map((path) => fileEntry(root, path));
  const envEntries = publicEnvironmentEntries(root, env);
  const toolchain = toolchainIdentity(root);
  const buildDigest = sha256(
    JSON.stringify({
      fingerprintVersion: FINGERPRINT_VERSION,
      toolchain,
      sourceEntries,
      envEntries,
    }),
  );
  return {
    fingerprintVersion: FINGERPRINT_VERSION,
    buildKey: buildDigest,
    runtimeAssetsHash: sha256(JSON.stringify(publicEntries)),
    sourceFileCount: sourceFiles.size,
    publicFileCount: publicEntries.length,
    toolchain,
  };
}

function artifactHashes(root: string): ArtifactHash[] {
  const nextDir = join(root, '.next');
  const artifacts: ArtifactHash[] = [];
  for (const name of ARTIFACT_FILES) {
    const absolute = join(nextDir, name);
    if (!existsSync(absolute)) continue;
    const stats = statSync(absolute);
    if (!stats.isFile()) continue;
    artifacts.push({
      path: `.next/${name}`,
      size: stats.size,
      sha256: sha256(readFileSync(absolute)),
    });
  }
  return artifacts;
}

function hashArtifactTree(root: string): ArtifactTree {
  const files: string[] = [];
  for (const prefix of ARTIFACT_TREE_ROOTS) {
    const absolute = join(root, ...prefix.split('/'));
    if (!existsSync(absolute) || !statSync(absolute).isDirectory()) {
      throw new TestEnvError(
        `Cannot hash build artifact tree: ${prefix} is missing`,
      );
    }
    files.push(...walkFiles(root, prefix, { includeTests: true }));
  }
  files.sort();
  return {
    roots: [...ARTIFACT_TREE_ROOTS],
    fileCount: files.length,
    sha256: sha256(JSON.stringify(files.map((path) => fileEntry(root, path)))),
  };
}

export function createBuildManifest(
  rootDir: string,
  fingerprint: BuildFingerprint,
): BuildManifest {
  const root = resolve(rootDir);
  const buildIdPath = join(root, '.next', 'BUILD_ID');
  const buildId = existsSync(buildIdPath)
    ? readFileSync(buildIdPath, 'utf8').trim()
    : '';
  if (buildId.length === 0) {
    throw new TestEnvError(
      'Cannot publish build manifest: .next/BUILD_ID is missing or empty',
    );
  }
  const artifacts = artifactHashes(root);
  for (const required of [
    '.next/BUILD_ID',
    '.next/build-manifest.json',
    '.next/routes-manifest.json',
  ]) {
    if (!artifacts.some((artifact) => artifact.path === required)) {
      throw new TestEnvError(
        `Cannot publish build manifest: required artifact ${required} is missing`,
      );
    }
  }
  return {
    schemaVersion: 1,
    ...fingerprint,
    buildId,
    builtAt: new Date().toISOString(),
    root,
    distDir: '.next',
    artifacts,
    artifactTree: hashArtifactTree(root),
  };
}

function validateManifest(value: unknown): BuildManifest {
  if (!isRecord(value)) {
    throw new TestEnvError('Invalid build manifest: expected an object');
  }
  const unknown = Object.keys(value).filter(
    (key) => !(MANIFEST_KEYS as readonly string[]).includes(key),
  );
  if (unknown.length > 0) {
    throw new TestEnvError(
      `Invalid build manifest: unexpected keys: ${unknown.join(', ')}`,
    );
  }
  if (value.schemaVersion !== 1) {
    throw new TestEnvError('Invalid build manifest: schemaVersion must be 1');
  }
  for (const key of [
    'fingerprintVersion',
    'buildKey',
    'runtimeAssetsHash',
    'buildId',
    'builtAt',
    'root',
  ] as const) {
    if (typeof value[key] !== 'string' || value[key].trim() === '') {
      throw new TestEnvError(
        `Invalid build manifest: ${key} must be a non-empty string`,
      );
    }
  }
  if (value.distDir !== '.next') {
    throw new TestEnvError('Invalid build manifest: distDir must be .next');
  }
  if (
    typeof value.sourceFileCount !== 'number' ||
    !Number.isInteger(value.sourceFileCount) ||
    value.sourceFileCount < 0 ||
    typeof value.publicFileCount !== 'number' ||
    !Number.isInteger(value.publicFileCount) ||
    value.publicFileCount < 0
  ) {
    throw new TestEnvError(
      'Invalid build manifest: file counts must be non-negative integers',
    );
  }
  if (!isRecord(value.toolchain)) {
    throw new TestEnvError(
      'Invalid build manifest: toolchain must be an object',
    );
  }
  for (const key of ['bun', 'next', 'platform', 'arch'] as const) {
    if (
      typeof value.toolchain[key] !== 'string' ||
      value.toolchain[key].trim() === ''
    ) {
      throw new TestEnvError(
        `Invalid build manifest: toolchain.${key} must be a non-empty string`,
      );
    }
  }
  if (!isRecord(value.artifactTree)) {
    throw new TestEnvError(
      'Invalid build manifest: artifactTree must be an object',
    );
  }
  const tree = value.artifactTree;
  if (
    !Array.isArray(tree.roots) ||
    tree.roots.length === 0 ||
    tree.roots.some((root) => typeof root !== 'string' || root.trim() === '') ||
    typeof tree.fileCount !== 'number' ||
    !Number.isInteger(tree.fileCount) ||
    tree.fileCount < 0 ||
    typeof tree.sha256 !== 'string' ||
    !/^[a-f0-9]{64}$/.test(tree.sha256)
  ) {
    throw new TestEnvError(
      'Invalid build manifest: malformed artifactTree entry',
    );
  }
  if (!Array.isArray(value.artifacts) || value.artifacts.length === 0) {
    throw new TestEnvError(
      'Invalid build manifest: artifacts must be a non-empty array',
    );
  }
  for (const artifact of value.artifacts) {
    if (!isRecord(artifact)) {
      throw new TestEnvError(
        'Invalid build manifest: artifact entry must be an object',
      );
    }
    if (
      typeof artifact.path !== 'string' ||
      !artifact.path.startsWith('.next/') ||
      typeof artifact.size !== 'number' ||
      !Number.isInteger(artifact.size) ||
      artifact.size < 0 ||
      typeof artifact.sha256 !== 'string' ||
      !/^[a-f0-9]{64}$/.test(artifact.sha256)
    ) {
      throw new TestEnvError(
        'Invalid build manifest: malformed artifact entry',
      );
    }
  }
  return value as unknown as BuildManifest;
}

export function readBuildManifest(rootDir = process.cwd()): BuildManifest {
  const path = manifestPath(rootDir);
  if (!existsSync(path)) {
    throw new TestEnvError(
      `Verified build manifest is missing at ${path}; run \`bun run build\``,
    );
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(readFileSync(path, 'utf8'));
  } catch (error) {
    throw new TestEnvError(
      `Invalid build manifest at ${path}: ${errorMessage(error)}`,
    );
  }
  return validateManifest(parsed);
}

export function writeBuildManifest(
  rootDir: string,
  manifest: BuildManifest,
): void {
  const validated = validateManifest(manifest);
  const target = manifestPath(rootDir);
  mkdirSync(dirname(target), { recursive: true });
  const temporary = `${target}.${process.pid}.${Date.now()}.tmp`;
  try {
    writeFileSync(temporary, `${JSON.stringify(validated, null, 2)}\n`, {
      mode: 0o600,
    });
    chmodSync(temporary, 0o600);
    renameSync(temporary, target);
  } catch (error) {
    try {
      rmSync(temporary, { force: true });
    } catch {
      // Best-effort cleanup of the unpublished manifest.
    }
    throw new TestEnvError(
      `Cannot publish build manifest at ${target}: ${errorMessage(error)}`,
    );
  }
}

export function removeBuildManifest(rootDir = process.cwd()): void {
  rmSync(manifestPath(rootDir), { force: true });
}

export function verifyManifestArtifacts(
  rootDir: string,
  manifest: BuildManifest,
): void {
  const root = resolve(rootDir);
  const buildIdPath = join(root, '.next', 'BUILD_ID');
  if (!existsSync(buildIdPath)) {
    throw new TestEnvError(
      'Production build artifact is missing .next/BUILD_ID',
    );
  }
  const actualBuildId = readFileSync(buildIdPath, 'utf8').trim();
  if (actualBuildId !== manifest.buildId) {
    throw new TestEnvError(
      `Production build identity mismatch: manifest BUILD_ID ${manifest.buildId} does not match .next/BUILD_ID ${actualBuildId}`,
    );
  }
  for (const artifact of manifest.artifacts) {
    const absolute = join(root, ...artifact.path.split('/'));
    if (!existsSync(absolute)) {
      throw new TestEnvError(
        `Production build artifact is missing ${artifact.path}; rebuild with \`bun run build\``,
      );
    }
    const stats = statSync(absolute);
    if (!stats.isFile() || stats.size !== artifact.size) {
      throw new TestEnvError(
        `Production build artifact ${artifact.path} was modified after publication; rebuild with \`bun run build\``,
      );
    }
    const digest = sha256(readFileSync(absolute));
    if (digest !== artifact.sha256) {
      throw new TestEnvError(
        `Production build artifact ${artifact.path} failed integrity verification; rebuild with \`bun run build\``,
      );
    }
  }
  const currentTree = hashArtifactTree(root);
  if (
    currentTree.fileCount !== manifest.artifactTree.fileCount ||
    currentTree.sha256 !== manifest.artifactTree.sha256 ||
    JSON.stringify(currentTree.roots) !==
      JSON.stringify(manifest.artifactTree.roots)
  ) {
    throw new TestEnvError(
      'Production build static/server artifact inventory changed or is incomplete after publication; rebuild with `bun run build`',
    );
  }
}

export function assertBuildInputsStable(
  before: BuildFingerprint,
  after: BuildFingerprint,
): void {
  if (before.buildKey !== after.buildKey) {
    throw new TestEnvError(
      `Build inputs changed during production build (before ${before.buildKey.slice(0, 12)}, after ${after.buildKey.slice(0, 12)}); refusing to publish a stale manifest`,
    );
  }
}

export function inspectBuildFreshness(
  rootDir = process.cwd(),
  env: Record<string, string | undefined> = process.env,
): FreshnessInspection {
  const root = resolve(rootDir);
  const current = computeBuildFingerprint(root, env);
  let manifest: BuildManifest;
  try {
    manifest = readBuildManifest(root);
  } catch (error) {
    return { ok: false, reason: errorMessage(error), current };
  }
  if (manifest.fingerprintVersion !== FINGERPRINT_VERSION) {
    return {
      ok: false,
      reason: `build manifest fingerprint version ${manifest.fingerprintVersion} does not match ${FINGERPRINT_VERSION}`,
      current,
    };
  }
  if (resolve(manifest.root) !== root) {
    return {
      ok: false,
      reason: `build manifest was produced for a different worktree root; rebuild in ${root}`,
      current,
    };
  }
  if (manifest.buildKey !== current.buildKey) {
    return {
      ok: false,
      reason:
        'build inputs changed since the production build was published; rebuild with `bun run build`',
      current,
    };
  }
  try {
    verifyManifestArtifacts(root, manifest);
  } catch (error) {
    return { ok: false, reason: errorMessage(error), current };
  }
  return { ok: true, manifest, current };
}

export function assertFreshBuild(
  rootDir = process.cwd(),
  env: Record<string, string | undefined> = process.env,
): BuildManifest {
  const inspection = inspectBuildFreshness(rootDir, env);
  if (!inspection.ok) {
    throw new TestEnvError(
      `Build freshness check failed: ${inspection.reason}. Expected build key ${inspection.current.buildKey.slice(0, 12)}.`,
    );
  }
  return inspection.manifest;
}
