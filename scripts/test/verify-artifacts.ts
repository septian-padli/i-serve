/**
 * Verifies the production client bundle boundaries in an existing `.next`
 * build. It replaces the browserless checks that used to live in
 * `e2e/bundle-boundary.spec.ts`, without booting Playwright, a server, a
 * database or global setup.
 *
 * Usage: bun run build && bun run test:artifacts
 *
 * Read-only: it never builds and never writes into `.next`, so it is safe to
 * run in CI right after the production build step.
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';

const ROOT = resolve(process.cwd());
const NEXT_DIR = join(ROOT, '.next');
const BUILD_ID_FILE = join(NEXT_DIR, 'BUILD_ID');
const STATIC_CHUNKS = join(NEXT_DIR, 'static', 'chunks');
const APP_DIR = join(NEXT_DIR, 'server', 'app');
const SOURCE_APP_DIR = join(ROOT, 'src', 'app');

// Inputs whose changes invalidate the checked artifacts. `public/` is omitted:
// it cannot change the client-reference manifests or the chunks they list.
const BUILD_INPUT_FILES = ['package.json', 'bun.lock', 'tsconfig.json'].map(
  (name) => join(ROOT, name),
);
const BUILD_INPUT_PREFIXES = ['next.config', 'postcss.config'];
const BUILD_INPUT_DIRECTORIES = [join(ROOT, 'src')];
// Local env files can change the build output, so include the ones that exist.
// Ambient environment variables (and dotenv-style files such as .env.development)
// are NOT tracked: a build made with different shell env can still look fresh.
const BUILD_INPUT_ENV_FILES = [
  '.env',
  '.env.local',
  '.env.production',
  '.env.production.local',
].map((name) => join(ROOT, name));
const TEST_FILE_PATTERN = /\.(?:test|spec)\.[^/]+$/;
// Metadata that Next writes when a production build completes. All of them
// must exist; the newest timestamp is the provenance baseline for staleness.
const BUILD_COMPLETION_FILES = [
  BUILD_ID_FILE,
  join(NEXT_DIR, 'build-manifest.json'),
  join(NEXT_DIR, 'routes-manifest.json'),
];

// Shared DTO schema field names (referenceDialogues, simulationFacts,
// referenceAnswer, expectedPoints) legitimately appear in Student validation
// chunks, so the boundary check uses Lecturer-only implementation identifiers,
// fixture content and Lecturer-only UI copy instead.
const LECTURER_ANSWER_MARKER = 'Reference answer (Lecturer only, optional)';
const LECTURER_ONLY_TOKENS = [
  'createInitialLecturerScenarioConfigs',
  'createEmptyLecturerScenarioConfig',
  'lecturerScenarioConfigs',
  'questionDetails',
  'Alex Morgan',
  'Restaurant / Hotel Staff',
  LECTURER_ANSWER_MARKER,
  'Expected answer points (one per line)',
];

const EDITOR_MARKER = 'prosemirror-view';
const LANDING_MOTION_MARKERS = ['ScrollTrigger', 'ShaderMaterial'];
const CONVERSATION_LIVE_MANIFEST_SUFFIX = join(
  'app',
  'learning',
  '[unitSlug]',
  '[scenarioSlug]',
  'conversation',
  'live',
  'page_client-reference-manifest.js',
);
const LECTURER_SHELL_MARKER = 'w-[4.5rem]';
// `max-w-36 truncate` appears in both shells, so the Student header class string
// is the marker that can actually prove StudentShell is absent from Lecturer chunks.
const STUDENT_SHELL_MARKER =
  'mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-8';

/** Routes that mount the rich-text editor; `prosemirror-view` is valid there. */
const EDITOR_MANIFEST_SUFFIXES = [
  join('admin', 'learning', 'create', 'page_client-reference-manifest.js'),
  join('admin', 'learning', '[unitSlug]', 'page_client-reference-manifest.js'),
  join(
    'admin',
    'learning',
    '[unitSlug]',
    'scenarios',
    '[scenarioSlug]',
    'page_client-reference-manifest.js',
  ),
];

export interface ChunkSource {
  readonly name: string;
  readonly source: string;
}

export function assertCondition(
  condition: unknown,
  message: string,
): asserts condition {
  if (!condition) throw new Error(message);
}

export function collectFiles(directory: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(directory)) {
    const path = join(directory, entry);
    if (statSync(path).isDirectory()) {
      files.push(...collectFiles(path));
    } else {
      files.push(path);
    }
  }
  return files;
}

/**
 * Client-reference manifests Next must emit for every page in a route group.
 * Deriving them from the source tree makes a missing, half-written or stale
 * build fail instead of silently checking fewer routes.
 */
export function expectedManifestPaths(
  segment: '(student)' | '(lecturer)',
): string[] {
  return collectFiles(join(SOURCE_APP_DIR, segment))
    .filter((file) => file.endsWith(`${sep}page.tsx`))
    .map((file) =>
      join(
        APP_DIR,
        relative(SOURCE_APP_DIR, file).split(sep).slice(0, -1).join(sep),
        'page_client-reference-manifest.js',
      ),
    )
    .sort();
}

export function clientChunkNamesFromManifest(source: string): string[] {
  const names = new Set<string>();
  const pattern = /p[02]\+"([^"]+\.js)"/g;
  let match = pattern.exec(source);
  while (match !== null) {
    names.add(match[1] ?? '');
    match = pattern.exec(source);
  }
  return [...names].filter((name) => name.length > 0);
}

export function cssNamesFromManifest(source: string): string[] {
  const names = new Set<string>();
  const pattern = /"([^"]+\.css)"/g;
  let match = pattern.exec(source);
  while (match !== null) {
    names.add(match[1] ?? '');
    match = pattern.exec(source);
  }
  return [...names].filter((name) => name.length > 0);
}

const chunkSources = new Map<string, string>();
export function readChunkSource(
  name: string,
  scope: string,
  chunksDirectory: string = STATIC_CHUNKS,
): string {
  const path = join(chunksDirectory, name);
  const cached = chunkSources.get(path);
  if (cached !== undefined) return cached;
  let source: string;
  try {
    source = readFileSync(path, 'utf8');
  } catch {
    throw new Error(`${scope} manifest references a missing chunk: ${path}`);
  }
  assertCondition(
    source.length > 0,
    `${scope} references an empty chunk: ${path}`,
  );
  chunkSources.set(path, source);
  return source;
}
export function manifestSource(path: string): string {
  const source = readFileSync(path, 'utf8');
  assertCondition(
    source.length > 0,
    `malformed client-reference manifest (empty): ${path}`,
  );
  assertCondition(
    source.includes('__RSC_MANIFEST'),
    `malformed client-reference manifest (missing __RSC_MANIFEST): ${path}`,
  );
  return source;
}

export function readChunkSources(
  names: Iterable<string>,
  scope: string,
): ChunkSource[] {
  return [...names].map((name) => ({
    name,
    source: readChunkSource(name, scope),
  }));
}

export function chunksContaining(
  chunks: readonly ChunkSource[],
  token: string,
): string[] {
  return chunks
    .filter((chunk) => chunk.source.includes(token))
    .map((chunk) => chunk.name);
}

export function assertChunksExclude(
  chunks: readonly ChunkSource[],
  token: string,
  scope: string,
): void {
  const offenders = chunksContaining(chunks, token);
  assertCondition(
    offenders.length === 0,
    `${scope} chunks must not expose "${token}", found in: ${offenders.join(', ')}`,
  );
}

function assertArtifactPrerequisites(): void {
  assertCondition(
    existsSync(NEXT_DIR),
    'missing .next directory. Run `bun run build` before this command.',
  );
  for (const path of BUILD_COMPLETION_FILES) {
    assertCondition(
      existsSync(path),
      `incomplete build: ${relative(ROOT, path)} is missing. Run \`bun run build\`.`,
    );
  }
  const buildId = readFileSync(BUILD_ID_FILE, 'utf8').trim();
  assertCondition(
    buildId.length > 0,
    'incomplete build: .next/BUILD_ID is empty. Run `bun run build`.',
  );
  for (const directory of [STATIC_CHUNKS, APP_DIR, SOURCE_APP_DIR]) {
    assertCondition(
      existsSync(directory) && statSync(directory).isDirectory(),
      `missing required directory: ${directory}`,
    );
  }
}

function newestBuildCompletionTime(): number {
  return Math.max(
    ...BUILD_COMPLETION_FILES.map((path) => statSync(path).mtimeMs),
  );
}
function buildInputFiles(): string[] {
  const files = [
    ...BUILD_INPUT_FILES,
    ...BUILD_INPUT_ENV_FILES.filter(existsSync),
  ];
  for (const directory of BUILD_INPUT_DIRECTORIES) {
    if (existsSync(directory)) {
      files.push(
        ...collectFiles(directory).filter(
          (path) => !TEST_FILE_PATTERN.test(path),
        ),
      );
    }
  }
  for (const entry of readdirSync(ROOT)) {
    if (BUILD_INPUT_PREFIXES.some((prefix) => entry.startsWith(prefix))) {
      files.push(join(ROOT, entry));
    }
  }
  return files;
}

/**
 * Provenance without a cache: every source or build-config input must be older
 * than the newest build-completion marker. A newer input proves the artifacts
 * cannot be trusted, even when their shape still looks complete.
 */
function assertBuildIsFresh(): void {
  const baseline = newestBuildCompletionTime();
  const newer = buildInputFiles()
    .map((path) => ({ path, mtime: statSync(path).mtimeMs }))
    .filter((entry) => entry.mtime > baseline)
    .sort((left, right) => right.mtime - left.mtime);
  assertCondition(
    newer.length === 0,
    [
      'stale build: these inputs are newer than the production artifacts.',
      ...newer.slice(0, 10).map((entry) => `- ${relative(ROOT, entry.path)}`),
      newer.length > 10 ? `- ... and ${newer.length - 10} more` : '',
      'Run `bun run build` again before verifying artifacts.',
    ]
      .filter((line) => line.length > 0)
      .join('\n'),
  );
}

function clientReferenceManifests(
  segment: '(student)' | '(lecturer)',
): string[] {
  return collectFiles(APP_DIR)
    .filter(
      (file) =>
        file.endsWith('page_client-reference-manifest.js') &&
        file.includes(join('app', segment)),
    )
    .sort();
}

function cssNamesFor(manifests: readonly string[]): Set<string> {
  const names = new Set<string>();
  for (const manifest of manifests) {
    for (const name of cssNamesFromManifest(manifestSource(manifest))) {
      names.add(name);
    }
  }
  return names;
}

function chunkNamesFor(manifests: readonly string[]): Set<string> {
  const names = new Set<string>();
  for (const manifest of manifests) {
    for (const name of clientChunkNamesFromManifest(manifestSource(manifest))) {
      names.add(name);
    }
  }
  return names;
}

function isEditorManifest(manifest: string): boolean {
  return EDITOR_MANIFEST_SUFFIXES.some((suffix) => manifest.endsWith(suffix));
}

function isConversationLiveManifest(manifest: string): boolean {
  return manifest.endsWith(CONVERSATION_LIVE_MANIFEST_SUFFIX);
}

interface Check {
  readonly name: string;
  readonly run: () => void;
}

const checks: Check[] = [];

checks.push({
  name: 'student-manifests-complete',
  run: () => {
    const expected = expectedManifestPaths('(student)');
    const actual = clientReferenceManifests('(student)');
    assertCondition(
      expected.length > 0,
      'no Student pages found under src/app/(student)',
    );
    assertCondition(
      actual.join('\n') === expected.join('\n'),
      [
        'Student client-reference manifests do not match the route tree.',
        `missing: ${expected.filter((path) => !actual.includes(path)).join(', ') || 'none'}`,
        `unexpected: ${actual.filter((path) => !expected.includes(path)).join(', ') || 'none'}`,
      ].join('\n'),
    );
  },
});

checks.push({
  name: 'student-client-boundary',
  run: () => {
    const manifests = clientReferenceManifests('(student)');
    const chunks = readChunkSources(chunkNamesFor(manifests), 'Student');
    assertCondition(
      chunks.length > 0,
      'Student manifests list no client chunks',
    );

    for (const token of LECTURER_ONLY_TOKENS) {
      assertChunksExclude(chunks, token, 'Student');
    }
    assertChunksExclude(chunks, 'ScrollTrigger', 'Student');
    assertChunksExclude(chunks, EDITOR_MARKER, 'Student');
    assertChunksExclude(chunks, LECTURER_SHELL_MARKER, 'Student');

    assertCondition(
      chunksContaining(chunks, STUDENT_SHELL_MARKER).length > 0,
      'Student chunks should carry the Student shell marker so the cross-role check is meaningful',
    );
  },
});

checks.push({
  name: 'student-non-live-shader-boundary',
  run: () => {
    // Official ElevenLabs UI <Orb /> uses Three.js ShaderMaterial exclusively on
    // the dynamic /conversation/live route; all other Student routes must stay free of it.
    const nonLiveManifests = clientReferenceManifests('(student)').filter(
      (manifest) => !isConversationLiveManifest(manifest),
    );
    assertCondition(
      nonLiveManifests.length > 0,
      'no non-live Student client-reference manifests found',
    );
    const nonLiveChunks = readChunkSources(
      chunkNamesFor(nonLiveManifests),
      'Non-live Student',
    );
    assertChunksExclude(nonLiveChunks, 'ShaderMaterial', 'Non-live Student');
  },
});

checks.push({
  name: 'lecturer-manifests-complete',
  run: () => {
    const expected = expectedManifestPaths('(lecturer)');
    const actual = clientReferenceManifests('(lecturer)');
    assertCondition(
      expected.length > 0,
      'no Lecturer pages found under src/app/(lecturer)',
    );
    assertCondition(
      actual.join('\n') === expected.join('\n'),
      [
        'Lecturer client-reference manifests do not match the route tree.',
        `missing: ${expected.filter((path) => !actual.includes(path)).join(', ') || 'none'}`,
        `unexpected: ${actual.filter((path) => !expected.includes(path)).join(', ') || 'none'}`,
      ].join('\n'),
    );
  },
});

checks.push({
  name: 'lecturer-client-boundary',
  run: () => {
    const lecturerChunks = readChunkSources(
      chunkNamesFor(clientReferenceManifests('(lecturer)')),
      'Lecturer',
    );
    assertCondition(
      lecturerChunks.length > 0,
      'Lecturer manifests list no client chunks',
    );
    assertChunksExclude(lecturerChunks, STUDENT_SHELL_MARKER, 'Lecturer');
    for (const token of LANDING_MOTION_MARKERS) {
      assertChunksExclude(lecturerChunks, token, 'Lecturer');
    }
    assertCondition(
      chunksContaining(lecturerChunks, LECTURER_ANSWER_MARKER).length > 0,
      'Lecturer chunks should carry the Lecturer-only answer UI marker so the Student boundary check is meaningful',
    );
    assertCondition(
      chunksContaining(lecturerChunks, LECTURER_SHELL_MARKER).length > 0,
      'Lecturer chunks should carry the Lecturer shell marker so the cross-role check is meaningful',
    );
  },
});

checks.push({
  name: 'lecturer-editor-separation',
  run: () => {
    const editorChunkNames = new Set<string>();
    const nonEditorChunkNames = new Set<string>();
    const manifests = clientReferenceManifests('(lecturer)');
    for (const manifest of manifests) {
      const target = isEditorManifest(manifest)
        ? editorChunkNames
        : nonEditorChunkNames;
      for (const name of clientChunkNamesFromManifest(
        manifestSource(manifest),
      )) {
        target.add(name);
      }
    }

    const nonEditorChunks = readChunkSources(
      nonEditorChunkNames,
      'Non-editor Lecturer',
    );
    const editorChunks = readChunkSources(editorChunkNames, 'Editor Lecturer');
    assertChunksExclude(nonEditorChunks, EDITOR_MARKER, 'Non-editor Lecturer');
    assertCondition(
      chunksContaining(editorChunks, EDITOR_MARKER).length > 0,
      'Editor routes should carry the editor marker so the separation check is meaningful',
    );
  },
});

checks.push({
  name: 'injected-cross-role-marker-detected',
  run: () => {
    // In-memory probe: proves the guard fails on a leaked marker without
    // writing into the shared .next artifacts.
    const probe: ChunkSource[] = [
      {
        name: '__r07-marker-probe.js',
        source: `const marker = ${JSON.stringify(LECTURER_SHELL_MARKER)};`,
      },
    ];
    let detected = false;
    try {
      assertChunksExclude(probe, LECTURER_SHELL_MARKER, 'Probe');
    } catch {
      detected = true;
    }
    assertCondition(detected, 'bundle guard did not detect an injected marker');
    assertChunksExclude(
      [{ name: 'clean-probe.js', source: 'export {};' }],
      LECTURER_SHELL_MARKER,
      'Probe',
    );
  },
});

checks.push({
  name: 'shared-font-and-auth-motion-boundary',
  run: () => {
    const authManifest = collectFiles(APP_DIR).find((file) =>
      file.endsWith(
        join('(public)', 'login', 'page_client-reference-manifest.js'),
      ),
    );
    assertCondition(
      authManifest !== undefined,
      'login client-reference manifest',
    );

    const authCss = [...cssNamesFor([authManifest])].map((name) => ({
      name,
      source: readFileSync(join(STATIC_CHUNKS, name), 'utf8'),
    }));
    assertCondition(authCss.length > 0, 'auth CSS chunks');
    // One authoritative foundation declares the shared display face. An app
    // route must reference it and must not define a second, scoped family.
    const authCssSource = authCss.map((chunk) => chunk.source).join('\n');
    assertCondition(
      authCssSource.match(/font-family:\s*['"]?Fraunces['"]?/g)?.length === 2,
      'auth CSS references the shared Fraunces face once per style',
    );
    assertCondition(
      !authCssSource.includes('Fraunces Landing'),
      'no landing-scoped font family alias',
    );

    // Positive control: the landing route consumes the same shared declaration.
    const landingManifest = collectFiles(APP_DIR).find((file) =>
      file.endsWith(
        join('app', '(landing)', 'page_client-reference-manifest.js'),
      ),
    );
    assertCondition(
      landingManifest !== undefined,
      'landing client-reference manifest',
    );
    const landingCss = [...cssNamesFor([landingManifest])].map((name) =>
      readFileSync(join(STATIC_CHUNKS, name), 'utf8'),
    );
    assertCondition(landingCss.length > 0, 'landing CSS chunks');
    assertCondition(
      landingCss.some((source) =>
        /font-family:\s*['"]?Fraunces['"]?/.test(source),
      ),
      'landing CSS should consume the shared display font',
    );

    // Authentication JS chunks must also stay free of landing motion/shader code.
    const authChunks = readChunkSources(chunkNamesFor([authManifest]), 'Auth');
    for (const token of LANDING_MOTION_MARKERS) {
      assertChunksExclude(authChunks, token, 'Auth');
    }
  },
});

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function runChecks(): number {
  try {
    assertArtifactPrerequisites();
    assertBuildIsFresh();
  } catch (error) {
    console.error(`FAIL artifact-prerequisites\n${errorMessage(error)}`);
    return 1;
  }

  const executed = new Set<string>();
  const failures: string[] = [];
  for (const check of checks) {
    executed.add(check.name);
    try {
      check.run();
      console.log(`PASS ${check.name}`);
    } catch (error) {
      const message = `${check.name}: ${errorMessage(error)}`;
      failures.push(message);
      console.error(`FAIL ${message}`);
    }
  }

  if (checks.length === 0) {
    failures.push('no artifact checks are registered');
  }
  if (executed.size !== checks.length) {
    failures.push(
      `only ${executed.size}/${checks.length} required checks executed`,
    );
  }

  if (failures.length > 0) {
    console.error(`\ntest:artifacts: ${failures.length} failure(s)`);
    return 1;
  }
  console.log(`\ntest:artifacts: ${executed.size} check(s) passed`);
  return 0;
}

if (import.meta.main) {
  process.exitCode = runChecks();
}
