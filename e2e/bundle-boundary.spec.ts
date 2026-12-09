import { expect, test } from '@playwright/test';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';

const NEXT_DIR = resolve(process.cwd(), '.next');
const STATIC_CHUNKS = join(NEXT_DIR, 'static', 'chunks');

const LECTURER_ONLY_TOKENS = [
  'createInitialLecturerScenarioConfigs',
  'createEmptyLecturerScenarioConfig',
  'lecturerScenarioConfigs',
  'referenceDialogues',
  'simulationFacts',
  'questionDetails',
  'Virtual Guest (synthetic)',
  'Restaurant / Hotel Staff',
  'referenceAnswer',
  'expectedPoints',
];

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

function studentClientReferenceManifests(): string[] {
  const appDir = join(NEXT_DIR, 'server', 'app');
  return collectFiles(appDir).filter(
    (file) =>
      file.endsWith('page_client-reference-manifest.js') &&
      file.includes(`${join('app', '(student)')}`),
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

test('Student production client manifests exclude Lecturer-only configuration and answers', () => {
  const manifests = studentClientReferenceManifests();
  expect(manifests.length, 'Student route client-reference manifests').toBe(9);

  const chunkNames = new Set<string>();
  for (const manifest of manifests) {
    for (const name of clientChunkNamesFromManifest(
      readFileSync(manifest, 'utf8'),
    )) {
      chunkNames.add(name);
    }
  }
  expect(chunkNames.size).toBeGreaterThan(0);

  const loadedChunks: string[] = [];
  for (const name of chunkNames) {
    const path = join(STATIC_CHUNKS, name);
    let source: string;
    try {
      source = readFileSync(path, 'utf8');
    } catch {
      throw new Error(`Student manifest references a missing chunk: ${path}`);
    }
    loadedChunks.push(path);
    for (const token of LECTURER_ONLY_TOKENS) {
      expect(
        source.includes(token),
        `${name} exposes Lecturer-only token "${token}" to Student clients`,
      ).toBe(false);
    }
  }
  expect(loadedChunks.length).toBe(chunkNames.size);
});
