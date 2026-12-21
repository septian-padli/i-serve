import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { resolveConfig } from '../../scripts/test-env/config';
import {
  acquireLifecycleLock,
  releaseLifecycleLock,
} from '../../scripts/test-env/locking';
import { lifecycleLockPath } from '../../scripts/test-env/metadata';
import { TestEnvError, type TestEnvConfig } from '../../scripts/test-env/types';

const roots: string[] = [];
let config: TestEnvConfig;

beforeEach(() => {
  const stateRoot = mkdtempSync(join(tmpdir(), 'iserve-testenv-lock-'));
  const worktree = mkdtempSync(join(tmpdir(), 'iserve-testenv-worktree-'));
  roots.push(stateRoot, worktree);
  config = resolveConfig(worktree, { ISE_TEST_ENV_STATE_ROOT: stateRoot });
});

afterEach(() => {
  while (roots.length > 0) {
    rmSync(roots.pop() as string, { recursive: true, force: true });
  }
});

function lockToken(): string {
  return JSON.parse(
    readFileSync(join(lifecycleLockPath(config), 'owner.json'), 'utf8'),
  ).token;
}

describe('test-env lifecycle lock', () => {
  it('rejects mutual exclusion and releases only its own lock', async () => {
    const first = await acquireLifecycleLock(config);

    await expect(
      acquireLifecycleLock(config, { timeoutMs: 50, pollMs: 10 }),
    ).rejects.toThrow(TestEnvError);
    expect(existsSync(lifecycleLockPath(config))).toBe(true);

    releaseLifecycleLock(first);
    expect(existsSync(lifecycleLockPath(config))).toBe(false);

    const second = await acquireLifecycleLock(config);
    releaseLifecycleLock(second);
  });

  it('an old handle cannot release a newer lock', async () => {
    const first = await acquireLifecycleLock(config);
    releaseLifecycleLock(first);
    const second = await acquireLifecycleLock(config);

    releaseLifecycleLock(first);

    expect(existsSync(lifecycleLockPath(config))).toBe(true);
    expect(lockToken()).toBe(second.token);

    releaseLifecycleLock(second);
    expect(existsSync(lifecycleLockPath(config))).toBe(false);
  });

  it('malformed lock state fails closed', async () => {
    mkdirSync(lifecycleLockPath(config), { recursive: true, mode: 0o700 });
    writeFileSync(
      join(lifecycleLockPath(config), 'owner.json'),
      '{ not valid json',
    );

    await expect(
      acquireLifecycleLock(config, { timeoutMs: 50, pollMs: 10 }),
    ).rejects.toThrow(TestEnvError);
    expect(existsSync(lifecycleLockPath(config))).toBe(true);
  });
});
