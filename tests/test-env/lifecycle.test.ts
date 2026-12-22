import { afterEach, describe, expect, test } from 'bun:test';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { resolveConfig } from '../../scripts/test-env/config';
import {
  doctorEnvironment,
  downEnvironment,
  resetEnvironment,
  statusEnvironment,
  upEnvironment,
} from '../../scripts/test-env/lifecycle';
import {
  acquireLease,
  currentProcessIdentity,
  readLease,
  releaseLease,
} from '../../scripts/test-env/locking';
import {
  createMetadata,
  generateSecrets,
  leasePath,
  metadataPath,
  readMetadata,
  writeMetadata,
} from '../../scripts/test-env/metadata';
import {
  readRunRecord,
  runRecordPath,
  writeRunRecord,
  type RunRecord,
} from '../../scripts/test-env/run-record';
import {
  TEST_ENV_SCHEMA_VERSION,
  TestEnvError,
  type LeaseRecord,
  type TestEnvConfig,
} from '../../scripts/test-env/types';

const roots: string[] = [];

function tempConfig(): TestEnvConfig {
  const stateRoot = mkdtempSync(join(tmpdir(), 'iserve-testenv-lifecycle-'));
  const worktree = mkdtempSync(join(tmpdir(), 'iserve-testenv-worktree-'));
  roots.push(stateRoot, worktree);
  return resolveConfig(worktree, { ISE_TEST_ENV_STATE_ROOT: stateRoot });
}

function writeFixture(config: TestEnvConfig): void {
  const metadata = createMetadata(config, 'generation-1', {
    postgres: 5601,
    garageS3: 5602,
    garageAdmin: 5603,
  });
  const secrets = generateSecrets(config, 'generation-1');
  metadata.garageBucket = secrets.garageBucket;
  writeMetadata(config, metadata);
}

function writeStaleLease(
  config: TestEnvConfig,
  token = 'stale-token',
): LeaseRecord {
  const path = leasePath(config);
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  const record: LeaseRecord = {
    schemaVersion: TEST_ENV_SCHEMA_VERSION,
    slot: config.slot,
    token,
    purpose: 'crashed-test-runner',
    acquiredAt: '2026-12-22T00:00:00.000Z',
    pid: process.pid,
    startTime: 'definitely-not-the-current-process-start-time',
  };
  writeFileSync(path, `${JSON.stringify(record, null, 2)}\n`);
  return record;
}

function writeRunFixture(
  config: TestEnvConfig,
  leaseToken: string,
  child: RunRecord['child'],
  overrides: Partial<RunRecord> = {},
): RunRecord {
  const now = '2026-12-22T00:00:00.000Z';
  const record: RunRecord = {
    schemaVersion: TEST_ENV_SCHEMA_VERSION,
    slot: config.slot,
    leaseToken,
    runToken: 'run-token',
    mode: 'integration',
    phase: child === null ? 'setup' : 'child',
    databaseName: 'iserve_qa_integration_abc123_test',
    child,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
  writeRunRecord(config, record);
  return record;
}

afterEach(() => {
  while (roots.length > 0) {
    rmSync(roots.pop() as string, { recursive: true, force: true });
  }
});

describe('malformed environment state', () => {
  test('up refuses malformed metadata before any compose work', async () => {
    const config = tempConfig();
    mkdirSync(config.stateRoot, { recursive: true, mode: 0o700 });
    writeFileSync(metadataPath(config), '{ malformed registry');

    await expect(upEnvironment(config)).rejects.toThrow(/malformed/);
  });
});

describe('reset confirmation', () => {
  test('rejects reset without confirmation before any mutation', async () => {
    const config = tempConfig();
    writeFixture(config);
    const before = readMetadata(config);

    try {
      await resetEnvironment(config, { confirm: false });
      throw new Error('expected resetEnvironment to throw');
    } catch (error) {
      expect(error).toBeInstanceOf(TestEnvError);
      expect((error as TestEnvError).exitCode).toBe(2);
      expect((error as TestEnvError).message).toContain('--confirm');
    }

    expect(readMetadata(config)).toEqual(before);
    expect(existsSync(join(config.stateRoot, 'locks'))).toBe(false);
  });
});

describe('active lease blocks lifecycle mutations', () => {
  test('down and reset refuse to run while a lease is active', async () => {
    const config = tempConfig();
    writeFixture(config);
    const lease = acquireLease(config, 'blocking-operation');

    try {
      await expect(downEnvironment(config)).rejects.toThrow(/leased/);
      await expect(resetEnvironment(config, { confirm: true })).rejects.toThrow(
        /leased/,
      );
      expect(readMetadata(config)?.generation).toBe('generation-1');
    } finally {
      releaseLease(lease);
    }
  });
});

describe('stale lease with a runner run record', () => {
  for (const label of ['live', 'dead'] as const) {
    test(`down refuses to auto-clear a stale lease with a ${label} recorded child`, async () => {
      const config = tempConfig();
      writeFixture(config);
      const lease = writeStaleLease(config);
      const child: RunRecord['child'] =
        label === 'live'
          ? currentProcessIdentity()
          : { pid: 999999, startTime: 'dead-child-start-time' };
      const record = writeRunFixture(config, lease.token, child);

      await expect(downEnvironment(config)).rejects.toThrow(
        /Refusing to auto-clear while runner state exists/,
      );

      expect(readLease(config)).toEqual(lease);
      expect(readRunRecord(config)).toEqual(record);
      expect(readMetadata(config)?.generation).toBe('generation-1');
    });
  }

  test('down refuses a stale lease with a malformed run record', async () => {
    const config = tempConfig();
    writeFixture(config);
    const lease = writeStaleLease(config);
    const path = runRecordPath(config);
    mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
    writeFileSync(path, '{ malformed run record');

    await expect(downEnvironment(config)).rejects.toThrow(/malformed/);

    expect(readLease(config)).toEqual(lease);
    expect(existsSync(path)).toBe(true);
    expect(readMetadata(config)?.generation).toBe('generation-1');
  });

  test('down preserves stale lease auto-clear when no run record exists', async () => {
    const config = tempConfig();
    writeStaleLease(config);

    await expect(downEnvironment(config)).resolves.toEqual({ changed: false });
    expect(readLease(config)).toBeNull();
  });

  test('status and doctor surface a stale record live orphan child', async () => {
    const config = tempConfig();
    const lease = writeStaleLease(config);
    const child = currentProcessIdentity();
    writeRunFixture(config, lease.token, child);

    const status = await statusEnvironment(config);
    expect(status.ownershipIssues.join('\n')).toMatch(
      new RegExp(`live orphan child pid ${child.pid}`),
    );

    const doctor = await doctorEnvironment(config);
    expect(doctor.issues.join('\n')).toMatch(
      new RegExp(`live orphan child pid ${child.pid}`),
    );
  });
});
