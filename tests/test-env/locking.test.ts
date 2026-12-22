import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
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
  return JSON.parse(readFileSync(lifecycleLockPath(config), 'utf8')).token;
}

function staleLockRecord(): string {
  return `${JSON.stringify({
    token: 'stale-token',
    pid: 999999,
    startTime: 'definitely-not-a-live-start-time',
    acquiredAt: new Date().toISOString(),
  })}\n`;
}

describe('test-env lifecycle lock', () => {
  it('rejects mutual exclusion and releases only its own lock', async () => {
    const first = await acquireLifecycleLock(config);

    await expect(
      acquireLifecycleLock(config, { timeoutMs: 50, pollMs: 10 }),
    ).rejects.toThrow(TestEnvError);
    const path = lifecycleLockPath(config);
    expect(existsSync(path)).toBe(true);
    expect(statSync(path).isFile()).toBe(true);
    expect(statSync(path).mode & 0o777).toBe(0o600);
    expect(lockToken()).toBe(first.token);

    releaseLifecycleLock(first);
    expect(existsSync(path)).toBe(false);
    releaseLifecycleLock(first);
    expect(existsSync(path)).toBe(false);

    const second = await acquireLifecycleLock(config);
    releaseLifecycleLock(second);
    expect(existsSync(path)).toBe(false);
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

  it('reclaims a stale regular lock file and records a new token', async () => {
    const path = lifecycleLockPath(config);
    mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
    writeFileSync(path, staleLockRecord());

    const handle = await acquireLifecycleLock(config);

    expect(handle.token).not.toBe('stale-token');
    expect(lockToken()).toBe(handle.token);
    releaseLifecycleLock(handle);
    expect(existsSync(path)).toBe(false);
  });

  it('malformed lock file fails closed without being modified', async () => {
    const path = lifecycleLockPath(config);
    mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
    writeFileSync(path, '{ not valid json');

    await expect(
      acquireLifecycleLock(config, { timeoutMs: 50, pollMs: 10 }),
    ).rejects.toThrow(TestEnvError);
    expect(readFileSync(path, 'utf8')).toBe('{ not valid json');
  });

  it('lock file with missing owner fields fails closed', async () => {
    const path = lifecycleLockPath(config);
    mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
    writeFileSync(path, JSON.stringify({ pid: process.pid }));

    await expect(
      acquireLifecycleLock(config, { timeoutMs: 50, pollMs: 10 }),
    ).rejects.toThrow(TestEnvError);
    expect(existsSync(path)).toBe(true);
  });

  it('legacy lock directory fails closed with an actionable error', async () => {
    const path = lifecycleLockPath(config);
    mkdirSync(path, { recursive: true, mode: 0o700 });
    writeFileSync(join(path, 'owner.json'), staleLockRecord());

    await expect(
      acquireLifecycleLock(config, { timeoutMs: 50, pollMs: 10 }),
    ).rejects.toThrow(/Legacy lifecycle lock directory/);
    expect(statSync(path).isDirectory()).toBe(true);
  });
});
