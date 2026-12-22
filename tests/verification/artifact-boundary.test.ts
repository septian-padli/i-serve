import { describe, expect, test } from 'bun:test';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  assertChunksExclude,
  chunksContaining,
  clientChunkNamesFromManifest,
  cssNamesFromManifest,
  manifestSource,
  readChunkSource,
} from '../../scripts/test/verify-artifacts';

describe('artifact boundary verifier helpers', () => {
  test('collects only browser chunks from a client-reference manifest', () => {
    const source =
      'const p0 = "/_next/static/chunks/", p1 = "server/chunks/ssr/", p2 = "static/chunks/";\n' +
      'const s = [p0+"client-a.js",p1+"server-only.js",p2+"client-b.js",p0+"client-a.js"];';
    expect(clientChunkNamesFromManifest(source)).toEqual([
      'client-a.js',
      'client-b.js',
    ]);
  });

  test('extracts CSS names referenced by a manifest', () => {
    const source = 'const files = ["0mkf9mp4epwpx.css","other.css","0mkf9mp4epwpx.css"];';
    expect(cssNamesFromManifest(source)).toEqual([
      '0mkf9mp4epwpx.css',
      'other.css',
    ]);
  });

  test('reports forbidden markers and fails the guard', () => {
    const chunks = [
      { name: 'a.js', source: 'const x = "LEAK";' },
      { name: 'b.js', source: 'export {};' },
      { name: 'c.js', source: 'LEAK' },
    ];
    expect(chunksContaining(chunks, 'LEAK')).toEqual(['a.js', 'c.js']);
    expect(() => assertChunksExclude(chunks, 'LEAK', 'Probe')).toThrow(
      'Probe chunks must not expose "LEAK", found in: a.js, c.js',
    );
    expect(() => assertChunksExclude(chunks, 'SAFE', 'Probe')).not.toThrow();
  });
});
describe('artifact boundary verifier fails closed', () => {
  test('rejects empty and malformed client-reference manifests', () => {
    const directory = mkdtempSync(join(tmpdir(), 'artifact-manifest-'));
    try {
      const empty = join(directory, 'empty.js');
      writeFileSync(empty, '');
      expect(() => manifestSource(empty)).toThrow(
        'malformed client-reference manifest (empty)',
      );
      const malformed = join(directory, 'malformed.js');
      writeFileSync(malformed, 'self.__next_f.push([]);');
      expect(() => manifestSource(malformed)).toThrow(
        'malformed client-reference manifest (missing __RSC_MANIFEST)',
      );
      const valid = join(directory, 'valid.js');
      writeFileSync(valid, 'self.__RSC_MANIFEST = {};');
      expect(manifestSource(valid)).toContain('__RSC_MANIFEST');
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });
  test('rejects missing and empty chunks', () => {
    const directory = mkdtempSync(join(tmpdir(), 'artifact-chunks-'));
    try {
      expect(() => readChunkSource('missing.js', 'Probe', directory)).toThrow(
        'Probe manifest references a missing chunk',
      );
      writeFileSync(join(directory, 'empty.js'), '');
      expect(() => readChunkSource('empty.js', 'Probe', directory)).toThrow(
        'Probe references an empty chunk',
      );
      writeFileSync(join(directory, 'ok.js'), 'export {};');
      expect(readChunkSource('ok.js', 'Probe', directory)).toBe('export {};');
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });
});
