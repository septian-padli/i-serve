import { describe, expect, test } from 'bun:test';
import {
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { clearFastTestEnvironment } from '../../scripts/test/fast-env';
import { fastTestCommand } from '../../scripts/test/run-fast';
import {
  FAST_TEST_FILES,
  FastSelectionError,
  KNOWN_EXCLUDED_TEST_FILES,
  assertManifestValid,
  discoverTestFiles,
  findUnclassifiedTestFiles,
  selectFastFiles,
} from '../../scripts/test/fast-suite';

describe('fast test environment', () => {
  test('strips ambient service credentials while pinning safe test modes', () => {
    const env: Record<string, string> = {
      DATABASE_URL: 'postgresql://secret',
      TEST_DATABASE_URL: 'postgresql://secret-test',
      SMTP_PASSWORD: 'secret',
      S3_SECRET_ACCESS_KEY: 'secret',
      GOOGLE_CLIENT_SECRET: 'secret',
      HEALTH_INTERNAL_TOKEN: 'secret',
      PGPASSWORD: 'secret',
      AWS_SECRET_ACCESS_KEY: 'secret',
      REDIS_URL: 'redis://secret',
      NODE_OPTIONS: '--require ./hook.js',
      BUN_OPTIONS: '--smol',
      SAFE_KEY: 'keep',
    };
    clearFastTestEnvironment(env);
    expect(env).toEqual({
      SAFE_KEY: 'keep',
      NODE_ENV: 'test',
      ASSET_STORAGE_DRIVER: 'mock',
    });
  });
});

describe('fast test selection', () => {
  test('current manifest entries are unique and disjoint', () => {
    expect(() =>
      assertManifestValid(FAST_TEST_FILES, KNOWN_EXCLUDED_TEST_FILES),
    ).not.toThrow();
  });

  test('builds a shell-free Bun command with the fast config and limits', () => {
    expect(
      fastTestCommand('/bin/bun', '/repo/bunfig.fast.toml', [
        'tests/a.test.ts',
        'tests/b.test.ts',
      ]),
    ).toEqual([
      '/bin/bun',
      '--config=/repo/bunfig.fast.toml',
      '--no-env-file',
      'test',
      '--parallel=1',
      '--no-orphans',
      'tests/a.test.ts',
      'tests/b.test.ts',
    ]);
  });

  test('selects explicit eligible files and ignores the package separator', () => {
    const root = mkdtempSync(join(tmpdir(), 'iserve-fast-select-'));
    try {
      mkdirSync(join(root, 'tests'), { recursive: true });
      writeFileSync(join(root, 'tests', 'a.test.ts'), '');
      writeFileSync(join(root, 'tests', 'b.test.ts'), '');
      const fastFiles = ['tests/a.test.ts', 'tests/b.test.ts'];
      expect(
        selectFastFiles(['--', 'tests/a.test.ts', 'tests/b.test.ts'], {
          root,
          fastFiles,
        }),
      ).toEqual(['tests/a.test.ts', 'tests/b.test.ts']);
      expect(selectFastFiles(['tests/a.test.ts'], { root, fastFiles })).toEqual(
        ['tests/a.test.ts'],
      );
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  test('rejects Invalid selections before any test process starts', () => {
    const root = mkdtempSync(join(tmpdir(), 'iserve-fast-reject-'));
    try {
      mkdirSync(join(root, 'tests'), { recursive: true });
      writeFileSync(join(root, 'tests', 'a.test.ts'), '');
      writeFileSync(join(root, 'tests', 'c.test.ts'), '');
      symlinkSync(
        join(root, 'tests', 'c.test.ts'),
        join(root, 'tests', 'link.test.ts'),
      );
      const fastFiles = ['tests/a.test.ts'];
      const selects =
        (args: string[], files = fastFiles) =>
        () =>
          selectFastFiles(args, { root, fastFiles: files });

      expect(selects([], [])).toThrow(/allowlist is empty/);
      expect(selects(['tests/missing.test.ts'])).toThrow(/does not exist/);
      expect(selects(['tests'])).toThrow(/not a test file/);
      expect(selects(['../outside.test.ts'])).toThrow(/escapes repository/);
      expect(selects([join(root, 'tests/a.test.ts')])).toThrow(/repo-relative/);
      expect(selects(['tests/c.test.ts'])).toThrow(
        /not eligible for test:fast/,
      );
      expect(selects(['--parallel=2'])).toThrow(FastSelectionError);
      expect(selects(['tests/link.test.ts'], ['tests/link.test.ts'])).toThrow(
        /symlinks are not accepted/,
      );
      expect(selects([], ['tests/link.test.ts'])).toThrow(
        /invalid fast suite allowlist/,
      );
      const outside = mkdtempSync(join(tmpdir(), 'iserve-fast-outside-'));
      try {
        writeFileSync(join(outside, 'outside.test.ts'), '');
        symlinkSync(
          join(outside, 'outside.test.ts'),
          join(root, 'tests', 'escape.test.ts'),
        );
        expect(() =>
          selectFastFiles(['tests/escape.test.ts'], {
            root,
            fastFiles: ['tests/escape.test.ts'],
          }),
        ).toThrow(/resolves outside repository boundary/);
      } finally {
        rmSync(outside, { recursive: true, force: true });
      }
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  test('discovers tests and reports only unclassified files', () => {
    const root = mkdtempSync(join(tmpdir(), 'iserve-fast-discover-'));
    try {
      mkdirSync(join(root, 'tests', 'nested'), { recursive: true });
      mkdirSync(join(root, 'src', 'features'), { recursive: true });
      writeFileSync(join(root, 'tests', 'a.test.ts'), '');
      writeFileSync(join(root, 'tests', 'nested', 'b.spec.ts'), '');
      writeFileSync(join(root, 'src', 'features', 'new.test.tsx'), '');
      writeFileSync(join(root, 'tests', 'notes.md'), '');
      const discovered = discoverTestFiles(root);
      expect(discovered).toEqual([
        'src/features/new.test.tsx',
        'tests/a.test.ts',
        'tests/nested/b.spec.ts',
      ]);
      expect(
        findUnclassifiedTestFiles(
          discovered,
          ['tests/a.test.ts', 'tests/nested/b.spec.ts'],
          ['tests/known-excluded.test.ts'],
        ),
      ).toEqual(['src/features/new.test.tsx']);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
