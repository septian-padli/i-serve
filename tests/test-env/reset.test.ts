import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { resolveConfig } from '../../scripts/test-env/config';
import { resetEnvironment } from '../../scripts/test-env/lifecycle';
import { readMetadata } from '../../scripts/test-env/metadata';
import { TestEnvError, type TestEnvConfig } from '../../scripts/test-env/types';

const roots: string[] = [];
let config: TestEnvConfig;

beforeEach(() => {
  const stateRoot = mkdtempSync(join(tmpdir(), 'iserve-testenv-reset-'));
  const worktree = mkdtempSync(join(tmpdir(), 'iserve-testenv-worktree-'));
  roots.push(stateRoot, worktree);
  config = resolveConfig(worktree, { ISE_TEST_ENV_STATE_ROOT: stateRoot });
});

afterEach(() => {
  while (roots.length > 0) {
    rmSync(roots.pop() as string, { recursive: true, force: true });
  }
});

describe('reset confirmation', () => {
  it('rejects without confirmation before reading or creating state', async () => {
    let caught: unknown = undefined;
    try {
      await resetEnvironment(config, { confirm: false });
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(TestEnvError);
    expect((caught as TestEnvError).exitCode).toBe(2);
    expect((caught as TestEnvError).message).toContain('--confirm');
    expect(readMetadata(config)).toBeNull();
    expect(existsSync(join(config.stateRoot, 'locks'))).toBe(false);
    expect(existsSync(join(config.stateRoot, 'leases'))).toBe(false);
  });
});
