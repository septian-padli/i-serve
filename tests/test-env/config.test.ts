import { afterEach, describe, expect, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  TEST_ENV_RUNNER_ENV,
  TEST_ENV_STATE_ROOT_ENV,
  expectedLabels,
  parseSlot,
  redactSecrets,
  resolveConfig,
} from '../../scripts/test-env/config';
import { TEST_ENV_LABELS, TestEnvError } from '../../scripts/test-env/types';

const roots: string[] = [];

function tempRoot(): string {
  const dir = mkdtempSync(join(tmpdir(), 'iserve-testenv-config-'));
  roots.push(dir);
  return dir;
}

afterEach(() => {
  while (roots.length > 0) {
    rmSync(roots.pop() as string, { recursive: true, force: true });
  }
});

describe('test-env config', () => {
  test('resolves the t1 identity from environment overrides', () => {
    const stateRoot = tempRoot();
    const config = resolveConfig(undefined, {
      [TEST_ENV_RUNNER_ENV]: 't1',
      [TEST_ENV_STATE_ROOT_ENV]: stateRoot,
    });

    expect(config.slot).toBe('t1');
    expect(config.worktreeHash).toMatch(/^[0-9a-f]{12}$/);
    expect(config.composeProject).toBe(
      `iserve-testenv-t1-${config.worktreeHash.slice(0, 8)}`,
    );
    expect(config.composeFile.endsWith('compose.test-env.yaml')).toBe(true);
    expect(config.stateRoot).toBe(stateRoot);
    expect(config.portRange).toEqual({ start: 5600, end: 5799 });

    for (const port of [3000, 3900, 5432]) {
      expect(config.developmentPorts).toContain(port);
    }
    expect(
      config.developmentPorts.some(
        (port) =>
          port >= config.portRange.start && port <= config.portRange.end,
      ),
    ).toBe(false);
  });

  test('defaults to t1 and the host-global state root', () => {
    const config = resolveConfig(undefined, {});

    expect(config.slot).toBe('t1');
    expect(config.stateRoot).toBe(
      join(homedir(), '.local', 'state', 'i-serve-test-env'),
    );
  });

  test('different worktrees get different compose projects', () => {
    const first = resolveConfig(tempRoot(), {});
    const second = resolveConfig(tempRoot(), {});

    expect(first.worktreeHash).not.toBe(second.worktreeHash);
    expect(first.composeProject).not.toBe(second.composeProject);
  });

  test('rejects unsupported slots', () => {
    expect(() => parseSlot('t2')).toThrow(TestEnvError);
    expect(() => parseSlot('')).toThrow(TestEnvError);
    expect(() =>
      resolveConfig(undefined, { [TEST_ENV_RUNNER_ENV]: 'dev' }),
    ).toThrow(TestEnvError);
  });

  test('builds ownership labels from config and metadata identity', () => {
    const config = resolveConfig(undefined, {});
    const labels = expectedLabels(config, {
      generation: 'gen-1',
      environmentId: 'env-1',
    });

    expect(labels).toEqual({
      [TEST_ENV_LABELS.owner]: '1',
      [TEST_ENV_LABELS.slot]: 't1',
      [TEST_ENV_LABELS.worktree]: config.worktreeHash,
      [TEST_ENV_LABELS.generation]: 'gen-1',
      [TEST_ENV_LABELS.environment]: 'env-1',
    });
  });

  test('redacts every provided secret value and ignores empty ones', () => {
    const text =
      'postgres://user:long-secret-value@host/db token=short-secret empty=';
    const redacted = redactSecrets(text, {
      password: 'long-secret-value',
      token: 'short-secret',
      empty: '',
      missing: undefined,
    });

    expect(redacted).not.toContain('long-secret-value');
    expect(redacted).not.toContain('short-secret');
    expect(redacted).toContain('***');
    expect(redacted).toContain('empty=');
  });
});
