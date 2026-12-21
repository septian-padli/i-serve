import { afterEach, describe, expect, test } from 'bun:test';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import {
  PreflightError,
  SMTP_PRELOAD_ENTRY,
  checkPreflightFiles,
  resolvePreflightRoot,
  runPreflight,
} from '../../scripts/test/preflight';

interface SnapshotOptions {
  bunfig?: string | null;
  preload?: boolean;
}

const tempRoots: string[] = [];

function createSnapshot(options: SnapshotOptions = {}): string {
  const root = mkdtempSync(join(tmpdir(), 'iserve-preflight-'));
  tempRoots.push(root);
  if (options.preload !== false) {
    mkdirSync(join(root, 'tests/setup'), { recursive: true });
    writeFileSync(join(root, 'tests/setup/test-smtp.ts'), '// test preload\n');
  }
  if (options.bunfig !== null) {
    writeFileSync(
      join(root, 'bunfig.toml'),
      options.bunfig ?? `[test]\npreload = ["${SMTP_PRELOAD_ENTRY}"]\n`,
    );
  }
  return root;
}

function cleanupTempRoots(): void {
  for (const root of tempRoots.splice(0)) {
    rmSync(root, { recursive: true, force: true });
  }
}

function safeEnv(): Record<string, string> {
  return {
    DATABASE_URL: 'postgresql://user:pass@localhost:5432/iserve_dev',
    TEST_DATABASE_URL: 'postgresql://user:pass@localhost:5432/iserve_test',
    BETTER_AUTH_SECRET: 'test-secret',
    BETTER_AUTH_URL: 'http://localhost:3000',
  };
}

async function preflightError(
  root: string,
  env: Record<string, string | undefined> = safeEnv(),
): Promise<PreflightError> {
  try {
    await runPreflight('unit', env, { probeDatabase: false, root });
  } catch (error) {
    if (error instanceof PreflightError) return error;
    throw error;
  }
  throw new Error('expected runPreflight to fail');
}

afterEach(cleanupTempRoots);

describe('preflight root resolution', () => {
  test('defaults to the repository root and validates its files', () => {
    const repoRoot = resolve(import.meta.dir, '../..');
    expect(resolvePreflightRoot()).toBe(repoRoot);
    expect(resolvePreflightRoot('snapshot')).toBe(
      resolve(process.cwd(), 'snapshot'),
    );
    expect(checkPreflightFiles()).toEqual([]);
  });

  test('accepts an explicit snapshot root without probing the database', async () => {
    const root = createSnapshot();
    try {
      expect(checkPreflightFiles(root)).toEqual([]);
      const result = await runPreflight('unit', safeEnv(), {
        probeDatabase: false,
        root,
      });
      expect(result).toEqual({
        mode: 'unit',
        targets: [{ host: 'loopback', port: '5432', database: 'iserve_test' }],
      });
    } finally {
      cleanupTempRoots();
    }
  });

  test('reports a missing snapshot bunfig.toml', async () => {
    const root = createSnapshot({ bunfig: null });
    try {
      const issue = 'bunfig.toml is missing; test SMTP preload is not wired';
      expect(checkPreflightFiles(root)).toEqual([issue]);
      const error = await preflightError(root);
      expect(error.issues).toContain(issue);
    } finally {
      cleanupTempRoots();
    }
  });

  test('reports a missing snapshot SMTP preload', async () => {
    const root = createSnapshot({ preload: false });
    try {
      const issue = `test SMTP preload is missing: ${join(root, 'tests/setup/test-smtp.ts')}`;
      expect(checkPreflightFiles(root)).toEqual([issue]);
      const error = await preflightError(root);
      expect(error.issues).toContain(issue);
    } finally {
      cleanupTempRoots();
    }
  });

  test('reports bunfig.toml without the SMTP preload entry', async () => {
    const root = createSnapshot({
      bunfig: '[test]\npreload = ["./tests/setup/offline-ai.ts"]\n',
    });
    try {
      const issue = `bunfig.toml must list ${SMTP_PRELOAD_ENTRY} in [test].preload`;
      expect(checkPreflightFiles(root)).toEqual([issue]);
      const error = await preflightError(root);
      expect(error.issues).toContain(issue);
    } finally {
      cleanupTempRoots();
    }
  });

  test('never falls back to the main repository for an invalid snapshot', async () => {
    const repoRoot = resolve(import.meta.dir, '../..');
    const root = createSnapshot({ bunfig: null });
    try {
      expect(checkPreflightFiles(repoRoot)).toEqual([]);
      expect(checkPreflightFiles(root)).not.toEqual([]);
      const error = await preflightError(root);
      expect(error.issues).toContain(
        'bunfig.toml is missing; test SMTP preload is not wired',
      );
    } finally {
      cleanupTempRoots();
    }
  });

  test('validates snapshot roots independently in sequence', async () => {
    const valid = createSnapshot();
    const invalid = createSnapshot({ bunfig: null });
    try {
      expect(checkPreflightFiles(valid)).toEqual([]);
      expect(checkPreflightFiles(invalid)).not.toEqual([]);
      expect(checkPreflightFiles(valid)).toEqual([]);

      await runPreflight('unit', safeEnv(), {
        probeDatabase: false,
        root: valid,
      });
      await preflightError(invalid);
      await runPreflight('unit', safeEnv(), {
        probeDatabase: false,
        root: valid,
      });

      expect(resolvePreflightRoot(valid)).toBe(valid);
      expect(resolvePreflightRoot(invalid)).toBe(invalid);
    } finally {
      cleanupTempRoots();
    }
  });

  test('preserves PreflightError aggregation for invalid configuration', async () => {
    const root = createSnapshot({ bunfig: null });
    try {
      const error = await preflightError(root, {});
      expect(error).toBeInstanceOf(PreflightError);
      expect(error.name).toBe('PreflightError');
      expect(error.issues).toContain(
        'bunfig.toml is missing; test SMTP preload is not wired',
      );
      expect(error.issues).toContain('DATABASE_URL is required');
      expect(error.message).toContain('- DATABASE_URL is required');
    } finally {
      cleanupTempRoots();
    }
  });

  test('fails closed when the explicit root does not exist', async () => {
    const root = mkdtempSync(join(tmpdir(), 'iserve-preflight-missing-'));
    rmSync(root, { recursive: true, force: true });
    const issue = `preflight root is missing: ${root}`;
    expect(checkPreflightFiles(root)).toEqual([issue]);
    const error = await preflightError(root);
    expect(error.issues).toContain(issue);
  });
});
