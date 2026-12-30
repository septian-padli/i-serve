import { describe, expect, test } from 'bun:test';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import {
  ALL_MAPPED_E2E_SPECS,
  ALL_UNIT_SUITES,
  DEFAULT_E2E_SHARD_COUNT,
  selectTestsForChanges,
} from '../../scripts/ci/select-tests';

const REPO_ROOT = resolve(import.meta.dir, '../..');

describe('selectTestsForChanges', () => {
  test('every mapped E2E spec exists on disk', () => {
    for (const spec of ALL_MAPPED_E2E_SPECS) {
      expect(existsSync(join(REPO_ROOT, spec))).toBe(true);
    }
  });

  test('full mode and forceFull always select all suites and 4 E2E shards', () => {
    const full = selectTestsForChanges({
      mode: 'full',
      changedFiles: ['src/features/banners/banner-service.ts'],
    });
    expect(full.mode).toBe('full');
    expect(full.unitSuites).toEqual([...ALL_UNIT_SUITES]);
    expect(full.runUnitDb).toBe(true);
    expect(full.runBuild).toBe(true);
    expect(full.runE2e).toBe(true);
    expect(full.e2eSpecs).toEqual([]);
    expect(full.e2eShardTotal).toBe(DEFAULT_E2E_SHARD_COUNT);
    expect(full.e2eShards).toEqual([1, 2, 3, 4]);

    const forced = selectTestsForChanges({
      mode: 'rule-based',
      forceFull: true,
      changedFiles: ['README.md'],
    });
    expect(forced.mode).toBe('full');
    expect(forced.e2eShardTotal).toBe(DEFAULT_E2E_SHARD_COUNT);
  });

  test('markdown-only changes skip unit/DB, build, and E2E', () => {
    const result = selectTestsForChanges({
      mode: 'rule-based',
      changedFiles: ['docs/AI_ARCHITECTURE.md', 'README.md'],
    });
    expect(result.mode).toBe('rule-based');
    expect(result.runUnitDb).toBe(false);
    expect(result.unitSuites).toEqual([]);
    expect(result.runBuild).toBe(false);
    expect(result.runE2e).toBe(false);
    expect(result.e2eShards).toEqual([]);
  });

  test('core/shared changes escalate safely to full suite', () => {
    for (const file of [
      'drizzle/0023_new_migration.sql',
      'package.json',
      'src/components/ui/button.tsx',
      'src/infrastructure/database/client.ts',
    ]) {
      const result = selectTestsForChanges({
        mode: 'rule-based',
        changedFiles: [file],
      });
      expect(result.mode).toBe('full');
      expect(result.reason).toContain(file);
    }
  });

  test('single-domain changes select targeted suites and 1 E2E shard', () => {
    const vocab = selectTestsForChanges({
      mode: 'rule-based',
      changedFiles: ['src/features/vocab-focus/vocab-scoring.ts'],
    });
    expect(vocab.mode).toBe('rule-based');
    expect(vocab.unitSuites).toEqual(['src', 'infrastructure', 'vocab-focus']);
    expect(vocab.runBuild).toBe(true);
    expect(vocab.runE2e).toBe(true);
    expect(vocab.e2eSpecs).toEqual(['e2e/vocab-focus-b05.spec.ts']);
    expect(vocab.e2eShardTotal).toBe(1);
    expect(vocab.e2eShards).toEqual([1]);

    const conv = selectTestsForChanges({
      mode: 'rule-based',
      changedFiles: ['src/features/conversation/prompt-assembler.ts'],
    });
    expect(conv.unitSuites).toEqual([
      'src',
      'conversation',
      'infrastructure',
      'realtime',
    ]);
    expect(conv.e2eSpecs).toEqual([
      'e2e/run-4-1-browser-acceptance.spec.ts',
      'e2e/run-4-1-contextual-browser.spec.ts',
      'e2e/run-7-1-browser-lifecycle.spec.ts',
    ]);
    expect(conv.e2eShardTotal).toBe(1);
  });

  test('infra-only changes run verification suite without build or E2E', () => {
    const result = selectTestsForChanges({
      mode: 'rule-based',
      changedFiles: ['deploy/staging/compose.yaml'],
    });
    expect(result.mode).toBe('rule-based');
    expect(result.unitSuites).toEqual(['verification']);
    expect(result.runUnitDb).toBe(true);
    expect(result.runBuild).toBe(false);
    expect(result.runE2e).toBe(false);
    expect(result.e2eShards).toEqual([]);
  });

  test('direct E2E spec edit selects only that spec with 1 shard', () => {
    const result = selectTestsForChanges({
      mode: 'rule-based',
      changedFiles: ['e2e/catch-the-point.spec.ts'],
    });
    expect(result.mode).toBe('rule-based');
    expect(result.runUnitDb).toBe(false);
    expect(result.runBuild).toBe(true);
    expect(result.runE2e).toBe(true);
    expect(result.e2eSpecs).toEqual(['e2e/catch-the-point.spec.ts']);
    expect(result.e2eShardTotal).toBe(1);
  });

  test('unmapped src file escalates safely to full suite', () => {
    const result = selectTestsForChanges({
      mode: 'rule-based',
      changedFiles: ['src/some-new-module/foo.ts'],
    });
    expect(result.mode).toBe('full');
    expect(result.reason).toContain('unmapped src file');
  });

  test('empty changedFiles escalates safely to full suite', () => {
    const result = selectTestsForChanges({
      mode: 'rule-based',
      changedFiles: [],
    });
    expect(result.mode).toBe('full');
  });
});
