import { expect, test } from '@playwright/test';
import {
  readFileSync,
  readdirSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { join, resolve, sep } from 'node:path';

const NEXT_DIR = resolve(process.cwd(), '.next');
const STATIC_CHUNKS = join(NEXT_DIR, 'static', 'chunks');
const APP_DIR = join(NEXT_DIR, 'server', 'app');
const SOURCE_APP_DIR = resolve(process.cwd(), 'src', 'app');

const LECTURER_ONLY_TOKENS = [
  'createInitialLecturerScenarioConfigs',
  'createEmptyLecturerScenarioConfig',
  'lecturerScenarioConfigs',
  'referenceDialogues',
  'simulationFacts',
  'questionDetails',
  'Alex Morgan',
  'Restaurant / Hotel Staff',
  'referenceAnswer',
  'expectedPoints',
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

interface ChunkSource {
  readonly name: string;
  readonly source: string;
}

function collectFiles(directory: string): string[] {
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

/** Expected page count from the route tree, not a hard-coded number. */
function sourcePageCount(segment: '(student)' | '(lecturer)'): number {
  return collectFiles(join(SOURCE_APP_DIR, segment)).filter((file) =>
    file.endsWith(`${sep}page.tsx`),
  ).length;
}

function clientReferenceManifests(
  segment: '(student)' | '(lecturer)',
): string[] {
  return collectFiles(APP_DIR).filter(
    (file) =>
      file.endsWith('page_client-reference-manifest.js') &&
      file.includes(join('app', segment)),
  );
}

function clientChunkNamesFromManifest(source: string): string[] {
  const names = new Set<string>();
  const pattern = /p[02]\+"([^"]+\.js)"/g;
  let match = pattern.exec(source);
  while (match !== null) {
    names.add(match[1] ?? '');
    match = pattern.exec(source);
  }
  return [...names].filter((name) => name.length > 0);
}

function cssNamesFromManifest(source: string): string[] {
  const names = new Set<string>();
  const pattern = /"([^"]+\.css)"/g;
  let match = pattern.exec(source);
  while (match !== null) {
    names.add(match[1] ?? '');
    match = pattern.exec(source);
  }
  return [...names].filter((name) => name.length > 0);
}

function cssNamesFor(manifests: string[]): Set<string> {
  const names = new Set<string>();
  for (const manifest of manifests) {
    for (const name of cssNamesFromManifest(readFileSync(manifest, 'utf8'))) {
      names.add(name);
    }
  }
  return names;
}

function chunkNamesFor(manifests: string[]): Set<string> {
  const names = new Set<string>();
  for (const manifest of manifests) {
    for (const name of clientChunkNamesFromManifest(
      readFileSync(manifest, 'utf8'),
    )) {
      names.add(name);
    }
  }
  return names;
}

function readChunkSources(
  names: Iterable<string>,
  scope: string,
): ChunkSource[] {
  const chunks: ChunkSource[] = [];
  for (const name of names) {
    const path = join(STATIC_CHUNKS, name);
    try {
      chunks.push({ name, source: readFileSync(path, 'utf8') });
    } catch {
      throw new Error(`${scope} manifest references a missing chunk: ${path}`);
    }
  }
  return chunks;
}

function chunksContaining(chunks: ChunkSource[], token: string): string[] {
  return chunks
    .filter((chunk) => chunk.source.includes(token))
    .map((chunk) => chunk.name);
}

function assertChunksExclude(
  chunks: ChunkSource[],
  token: string,
  scope: string,
): void {
  expect(
    chunksContaining(chunks, token),
    `${scope} chunks must not expose "${token}"`,
  ).toEqual([]);
}

function isEditorManifest(manifest: string): boolean {
  return EDITOR_MANIFEST_SUFFIXES.some((suffix) => manifest.endsWith(suffix));
}

function isConversationLiveManifest(manifest: string): boolean {
  return manifest.endsWith(CONVERSATION_LIVE_MANIFEST_SUFFIX);
}

test('Student production client manifests exclude Lecturer-only configuration and answers', () => {
  const manifests = clientReferenceManifests('(student)');
  expect(manifests.length, 'Student route client-reference manifests').toBe(
    sourcePageCount('(student)'),
  );

  const chunks = readChunkSources(chunkNamesFor(manifests), 'Student');
  expect(chunks.length).toBeGreaterThan(0);

  for (const token of LECTURER_ONLY_TOKENS) {
    assertChunksExclude(chunks, token, 'Student');
  }
  assertChunksExclude(chunks, 'ScrollTrigger', 'Student');

  // Official ElevenLabs UI <Orb /> uses Three.js ShaderMaterial exclusively on
  // the dynamic /conversation/live route; all other Student routes must stay free of it.
  const nonLiveManifests = manifests.filter(
    (manifest) => !isConversationLiveManifest(manifest),
  );
  const nonLiveChunks = readChunkSources(
    chunkNamesFor(nonLiveManifests),
    'Non-live Student',
  );
  assertChunksExclude(nonLiveChunks, 'ShaderMaterial', 'Non-live Student');

  assertChunksExclude(chunks, EDITOR_MARKER, 'Student');
  assertChunksExclude(chunks, LECTURER_SHELL_MARKER, 'Student');
  expect(
    chunksContaining(chunks, STUDENT_SHELL_MARKER).length,
    'Student chunks should carry the Student shell marker so the cross-role check is meaningful',
  ).toBeGreaterThan(0);
});

test('Lecturer production client manifests keep Student shell and editor code out of non-editor routes', () => {
  const manifests = clientReferenceManifests('(lecturer)');
  expect(manifests.length, 'Lecturer route client-reference manifests').toBe(
    sourcePageCount('(lecturer)'),
  );

  const lecturerChunks = readChunkSources(chunkNamesFor(manifests), 'Lecturer');
  expect(lecturerChunks.length).toBeGreaterThan(0);
  assertChunksExclude(lecturerChunks, STUDENT_SHELL_MARKER, 'Lecturer');
  for (const token of LANDING_MOTION_MARKERS) {
    assertChunksExclude(lecturerChunks, token, 'Lecturer');
  }
  expect(
    chunksContaining(lecturerChunks, LECTURER_SHELL_MARKER).length,
    'Lecturer chunks should carry the Lecturer shell marker so the cross-role check is meaningful',
  ).toBeGreaterThan(0);

  const editorChunkNames = new Set<string>();
  const nonEditorChunkNames = new Set<string>();
  for (const manifest of manifests) {
    const target = isEditorManifest(manifest)
      ? editorChunkNames
      : nonEditorChunkNames;
    for (const name of clientChunkNamesFromManifest(
      readFileSync(manifest, 'utf8'),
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
  expect(
    chunksContaining(editorChunks, EDITOR_MARKER).length,
    'Editor routes should carry the editor marker so the separation check is meaningful',
  ).toBeGreaterThan(0);
});

test('Bundle guard catches a deliberately injected cross-role marker', () => {
  const probeName = '__r07-marker-probe.js';
  const probePath = join(STATIC_CHUNKS, probeName);
  writeFileSync(
    probePath,
    `const marker = ${JSON.stringify(LECTURER_SHELL_MARKER)};`,
  );
  try {
    const probeChunks = readChunkSources([probeName], 'Probe');
    expect(() =>
      assertChunksExclude(probeChunks, LECTURER_SHELL_MARKER, 'Probe'),
    ).toThrow();
  } finally {
    try {
      unlinkSync(probePath);
    } catch {
      // The probe file may already be gone; nothing else to clean up.
    }
  }
});

test('Shared display font is declared once and never ships shader code to app routes', () => {
  const authManifest = collectFiles(APP_DIR).find((file) =>
    file.endsWith(
      join('(public)', 'login', 'page_client-reference-manifest.js'),
    ),
  );
  expect(authManifest, 'login client-reference manifest').toBeTruthy();

  const authCss = [...cssNamesFor([authManifest as string])].map((name) => ({
    name,
    source: readFileSync(join(STATIC_CHUNKS, name), 'utf8'),
  }));
  expect(authCss.length, 'auth CSS chunks').toBeGreaterThan(0);
  // One authoritative foundation declares the shared display face. An app
  // route must reference it and must not define a second, scoped family.
  const authCssSource = authCss.map((chunk) => chunk.source).join('\n');
  expect(
    authCssSource.match(/font-family:\s*['"]?Fraunces['"]?/g)?.length,
    'auth CSS references the shared Fraunces face once per style',
  ).toBe(2);
  expect(authCssSource, 'no landing-scoped font family alias').not.toContain(
    'Fraunces Landing',
  );

  // Positive control: the landing route consumes the same shared declaration.
  const landingManifest = collectFiles(APP_DIR).find((file) =>
    file.endsWith(
      join('app', '(landing)', 'page_client-reference-manifest.js'),
    ),
  );
  expect(landingManifest, 'landing client-reference manifest').toBeTruthy();
  const landingCss = [...cssNamesFor([landingManifest as string])].map((name) =>
    readFileSync(join(STATIC_CHUNKS, name), 'utf8'),
  );
  expect(landingCss.length).toBeGreaterThan(0);
  expect(
    landingCss.some((source) =>
      /font-family:\s*['"]?Fraunces['"]?/.test(source),
    ),
    'landing CSS should consume the shared display font',
  ).toBe(true);

  // Authentication JS chunks must also stay free of landing motion/shader code.
  const authChunks = readChunkSources(
    chunkNamesFor([authManifest as string]),
    'Auth',
  );
  for (const token of LANDING_MOTION_MARKERS) {
    assertChunksExclude(authChunks, token, 'Auth');
  }
});
