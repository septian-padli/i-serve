import { afterEach, describe, expect, test } from 'bun:test';
import {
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
  acquireLease,
  assertNoActiveLease,
  clearStaleLease,
  clearStaleLeaseIfToken,
  currentProcessIdentity,
  getLeaseState,
  readLease,
  releaseLease,
} from '../../scripts/test-env/locking';
import { leasePath } from '../../scripts/test-env/metadata';
import {
  TEST_ENV_SCHEMA_VERSION,
  TestEnvError,
  type LeaseRecord,
  type SlotId,
  type TestEnvConfig,
} from '../../scripts/test-env/types';

const roots: string[] = [];

interface TempPair {
  stateRoot: string;
  worktree: string;
  t1: TestEnvConfig;
  t2: TestEnvConfig;
}

function tempPair(): TempPair {
  const stateRoot = mkdtempSync(join(tmpdir(), 'iserve-testenv-lease-'));
  const worktree = mkdtempSync(join(tmpdir(), 'iserve-testenv-worktree-'));
  roots.push(stateRoot, worktree);
  const configFor = (slot: SlotId) =>
    resolveConfig(worktree, {
      ISE_TEST_ENV: slot,
      ISE_TEST_ENV_STATE_ROOT: stateRoot,
    });
  return {
    stateRoot,
    worktree,
    t1: configFor('t1'),
    t2: configFor('t2'),
  };
}

function tempConfig(slot: SlotId = 't1'): TestEnvConfig {
  const pair = tempPair();
  return slot === 't1' ? pair.t1 : pair.t2;
}

function writeLease(
  config: TestEnvConfig,
  overrides: Partial<LeaseRecord> = {},
): void {
  const path = leasePath(config);
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  const owner = currentProcessIdentity();
  writeFileSync(
    path,
    `${JSON.stringify({
      schemaVersion: TEST_ENV_SCHEMA_VERSION,
      slot: config.slot,
      token: 'manual-token',
      purpose: 'manual-test',
      acquiredAt: new Date().toISOString(),
      pid: owner.pid,
      startTime: owner.startTime,
      ...overrides,
    })}\n`,
  );
}

afterEach(() => {
  while (roots.length > 0) {
    rmSync(roots.pop() as string, { recursive: true, force: true });
  }
});

describe('test-env lease', () => {
  test('rejects a simultaneous acquisition in the same process', () => {
    const config = tempConfig();
    const first = acquireLease(config, 'suite');

    expect(() => acquireLease(config, 'second')).toThrow(TestEnvError);
    expect(releaseLease(first)).toBe(true);
    expect(releaseLease(first)).toBe(false);
    expect(first.release()).toBe(false);
    expect(readLease(config)).toBeNull();
  });

  test('allows independent t1 and t2 leases at the same time', () => {
    const { stateRoot, t1, t2 } = tempPair();
    const first = acquireLease(t1, 'suite-t1');

    expect(() => assertNoActiveLease(t2, 'down')).not.toThrow();
    const second = acquireLease(t2, 'suite-t2');

    expect(first.slot).toBe('t1');
    expect(second.slot).toBe('t2');
    expect(first.path).toBe(join(stateRoot, 'leases', 't1.json'));
    expect(second.path).toBe(join(stateRoot, 'leases', 't2.json'));
    expect(readLease(t1)?.token).toBe(first.token);
    expect(readLease(t2)?.token).toBe(second.token);
    expect(() => assertNoActiveLease(t1, 'down')).toThrow(/leased/);
    expect(() => assertNoActiveLease(t2, 'down')).toThrow(/leased/);
    expect(() => acquireLease(t1, 'contend')).toThrow(/already leased/);
    expect(() => acquireLease(t2, 'contend')).toThrow(/already leased/);

    expect(releaseLease(second)).toBe(true);
    expect(readLease(t2)).toBeNull();
    expect(readLease(t1)?.token).toBe(first.token);
    expect(releaseLease(first)).toBe(true);
    expect(readLease(t1)).toBeNull();
  });

  test('refuses cross-slot release and foreign slot lease files', () => {
    const { t1, t2 } = tempPair();
    const first = acquireLease(t1, 'suite-t1');
    const second = acquireLease(t2, 'suite-t2');

    expect(releaseLease({ ...first, path: leasePath(t2) })).toBe(false);
    expect(releaseLease({ ...first, slot: 't2', path: leasePath(t2) })).toBe(
      false,
    );
    expect(releaseLease({ ...first, slot: 't3' as never })).toBe(false);
    expect(readLease(t1)?.token).toBe(first.token);
    expect(readLease(t2)?.token).toBe(second.token);

    writeLease(t1, {
      slot: 't2',
      token: first.token,
      pid: 999999,
      startTime: 'definitely-not-a-live-start-time',
    });
    expect(() => readLease(t1)).toThrow(/does not match selected slot/);
    expect(() => getLeaseState(t1)).toThrow(/does not match selected slot/);
    expect(releaseLease(first)).toBe(false);
    const foreign = JSON.parse(
      readFileSync(leasePath(t1), 'utf8'),
    ) as LeaseRecord;
    expect(foreign.slot).toBe('t2');

    expect(releaseLease(second)).toBe(true);
    expect(readLease(t2)).toBeNull();
  });

  test('isolates stale lease state and recovery per slot', () => {
    const { t1, t2 } = tempPair();
    writeLease(t1, {
      pid: 999999,
      startTime: 'definitely-not-a-live-start-time',
      token: 'stale-t1',
      purpose: 'dead',
    });

    expect(getLeaseState(t1).status).toBe('stale');
    expect(getLeaseState(t2).status).toBe('none');
    const live = acquireLease(t2, 'live-t2');
    expect(getLeaseState(t2).status).toBe('active');
    expect(clearStaleLease(t2)).toBe(false);
    expect(readLease(t2)?.token).toBe(live.token);

    expect(clearStaleLease(t1)).toBe(true);
    expect(readLease(t1)).toBeNull();
    expect(readLease(t2)?.token).toBe(live.token);
    expect(releaseLease(live)).toBe(true);
  });

  test('stale clearing in one slot never touches the other slot', () => {
    const { t1, t2 } = tempPair();
    const live = acquireLease(t2, 'live-t2');
    const stale = {
      pid: 999999,
      startTime: 'definitely-not-a-live-start-time',
      token: live.token,
    };
    writeLease(t1, { ...stale, purpose: 'stale-t1' });

    expect(clearStaleLeaseIfToken(t1, live.token)).toBe(true);
    expect(readLease(t1)).toBeNull();
    expect(readLease(t2)?.token).toBe(live.token);
    expect(getLeaseState(t2).status).toBe('active');

    writeLease(t1, {
      ...stale,
      token: 'another-stale',
      purpose: 'stale-t1',
    });
    expect(clearStaleLease(t1)).toBe(true);
    expect(readLease(t2)?.token).toBe(live.token);
    expect(releaseLease(live)).toBe(true);
  });

  test('rejects an invalid slot in a lease file', () => {
    const config = tempConfig();
    writeLease(config, { slot: 't3' as never, token: 'bad-slot' });

    expect(() => readLease(config)).toThrow(/slot must be one of/);
    expect(() => getLeaseState(config)).toThrow(/slot must be one of/);
    expect(() => acquireLease(config, 'suite')).toThrow(/slot must be one of/);
    expect(() => clearStaleLease(config)).toThrow(/slot must be one of/);
    expect(clearStaleLeaseIfToken(config, 'bad-slot')).toBe(false);
  });

  test('stale lease blocks acquire until explicit stale recovery', () => {
    const config = tempConfig();
    writeLease(config, {
      pid: 999999,
      startTime: 'definitely-not-a-live-start-time',
      token: 'dead-token',
      purpose: 'dead',
    });

    expect(() => acquireLease(config, 'suite')).toThrow(
      /stale lease.*clearStaleLease/,
    );
    expect(readLease(config)?.token).toBe('dead-token');

    expect(clearStaleLeaseIfToken(config, 'wrong-token')).toBe(false);
    expect(readLease(config)?.token).toBe('dead-token');
    expect(clearStaleLeaseIfToken(config, 'dead-token')).toBe(true);
    expect(readLease(config)).toBeNull();

    const lease = acquireLease(config, 'suite');
    expect(lease.token).not.toBe('dead-token');
    expect(releaseLease(lease)).toBe(true);
  });

  test('clearStaleLeaseIfToken never clears an active lease', () => {
    const config = tempConfig();
    const lease = acquireLease(config, 'active');

    expect(clearStaleLeaseIfToken(config, lease.token)).toBe(false);
    expect(clearStaleLease(config)).toBe(false);
    expect(readLease(config)?.token).toBe(lease.token);
    expect(releaseLease(lease)).toBe(true);
  });

  test('a lease blocks assertNoActiveLease until released', () => {
    const config = tempConfig();
    const lease = acquireLease(config, 'down-test');

    expect(() => assertNoActiveLease(config, 'down')).toThrow(/leased/);
    expect(() => assertNoActiveLease(config, 'reset')).toThrow(/leased/);

    releaseLease(lease);
    expect(() => assertNoActiveLease(config, 'down')).not.toThrow();
  });

  test('an old handle cannot release a newer lease', () => {
    const config = tempConfig();
    const old = acquireLease(config, 'old');
    writeLease(config, { token: 'newer-token', purpose: 'newer' });

    expect(old.release()).toBe(false);
    expect(readLease(config)?.token).toBe('newer-token');
  });

  test('detects a stale lease from a dead pid and clears only stale leases', () => {
    const config = tempConfig();
    expect(clearStaleLease(config)).toBe(false);

    const active = acquireLease(config, 'active');
    expect(getLeaseState(config).status).toBe('active');
    expect(clearStaleLease(config)).toBe(false);
    expect(readLease(config)?.token).toBe(active.token);

    writeLease(config, { pid: 999999, startTime: '', token: 'dead-pid' });
    expect(getLeaseState(config).status).toBe('stale');
    expect(clearStaleLease(config)).toBe(true);
    expect(readLease(config)).toBeNull();
    expect(clearStaleLease(config)).toBe(false);
  });

  test('detects a start-time mismatch as stale', () => {
    const config = tempConfig();
    writeLease(config, {
      pid: process.pid,
      startTime: 'definitely-not-the-real-start-time',
      token: 'wrong-start',
    });

    expect(getLeaseState(config).status).toBe('stale');
    expect(clearStaleLease(config)).toBe(true);
  });

  test('malformed lease files fail safely', () => {
    const config = tempConfig();
    const path = leasePath(config);
    mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
    writeFileSync(path, '{ not valid json');

    expect(() => readLease(config)).toThrow(TestEnvError);
    expect(() => getLeaseState(config)).toThrow(TestEnvError);
    expect(() => clearStaleLease(config)).toThrow(TestEnvError);
    expect(() => acquireLease(config, 'suite')).toThrow(TestEnvError);
    expect(clearStaleLeaseIfToken(config, 'manual-token')).toBe(false);
    expect(
      releaseLease({
        slot: config.slot,
        token: 'manual-token',
        path,
        owner: currentProcessIdentity(),
        release: () => false,
      }),
    ).toBe(false);
    expect(readFileSync(path, 'utf8')).toBe('{ not valid json');
  });

  test('writes a private lease file', () => {
    const config = tempConfig();
    const lease = acquireLease(config, 'permissions');

    expect(statSync(config.stateRoot).mode & 0o777).toBe(0o700);
    expect(statSync(lease.path).mode & 0o777).toBe(0o600);
    expect(JSON.parse(readFileSync(lease.path, 'utf8')).token).toBe(
      lease.token,
    );
    expect(join(config.stateRoot, 'leases')).toBe(dirname(lease.path));
  });

  test('rejects an empty lease purpose', () => {
    const config = tempConfig();
    expect(() => acquireLease(config, '   ')).toThrow(TestEnvError);
  });
});
