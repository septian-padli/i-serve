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
  acquireLease,
  assertNoActiveLease,
  clearStaleLease,
  currentProcessIdentity,
  getLeaseState,
  readLease,
} from '../../scripts/test-env/locking';
import { leasePath } from '../../scripts/test-env/metadata';
import { evaluateOwnership } from '../../scripts/test-env/ownership';
import {
  assertPortsUsable,
  findAvailablePorts,
} from '../../scripts/test-env/ports';
import { prepareRunnerIntegration } from '../../scripts/test/test-env-runner';
import {
  TEST_ENV_SCHEMA_VERSION,
  TestEnvError,
  type LeaseRecord,
  type TestEnvConfig,
} from '../../scripts/test-env/types';

const roots: string[] = [];

function tempConfig(): TestEnvConfig {
  const stateRoot = mkdtempSync(join(tmpdir(), 'iserve-testenv-negative-'));
  const worktree = mkdtempSync(join(tmpdir(), 'iserve-testenv-worktree-'));
  roots.push(stateRoot, worktree);
  return resolveConfig(worktree, { ISE_TEST_ENV_STATE_ROOT: stateRoot });
}

function writeLease(
  config: TestEnvConfig,
  overrides: Partial<LeaseRecord> = {},
): string {
  const path = leasePath(config);
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  const owner = currentProcessIdentity();
  const record: LeaseRecord = {
    schemaVersion: TEST_ENV_SCHEMA_VERSION,
    slot: config.slot,
    token: 'manual-token',
    purpose: 'manual-test',
    acquiredAt: new Date().toISOString(),
    pid: owner.pid,
    startTime: owner.startTime,
    ...overrides,
  };
  writeFileSync(path, `${JSON.stringify(record, null, 2)}\n`);
  return path;
}

afterEach(() => {
  while (roots.length > 0) {
    rmSync(roots.pop() as string, { recursive: true, force: true });
  }
});

describe('test-env negative regressions', () => {
  test('malformed lease records fail closed without deleting the file', () => {
    const config = tempConfig();
    const path = writeLease(config, { token: '' });

    expect(() => readLease(config)).toThrow(/token must not be empty/);
    expect(() => clearStaleLease(config)).toThrow(TestEnvError);
    expect(existsSync(path)).toBe(true);

    writeLease(config, { pid: 0 });
    expect(() => getLeaseState(config)).toThrow(
      /pid must be a positive integer/,
    );
    expect(existsSync(path)).toBe(true);
  });

  test('a stale lease blocks operations until it is cleared explicitly', () => {
    const config = tempConfig();
    writeLease(config, {
      pid: process.pid,
      startTime: 'definitely-not-the-current-process-start-time',
      token: 'stale-token',
      purpose: 'crashed-runner',
    });

    expect(getLeaseState(config).status).toBe('stale');
    expect(() => assertNoActiveLease(config, 'stop')).toThrow(/stale lease/);
    expect(readLease(config)?.token).toBe('stale-token');

    expect(clearStaleLease(config)).toBe(true);
    expect(readLease(config)).toBeNull();
    expect(() => assertNoActiveLease(config, 'stop')).not.toThrow();
  });

  test('releasing a lease twice reports the second attempt as a no-op', () => {
    const config = tempConfig();
    const lease = acquireLease(config, 'owner');

    expect(lease.release()).toBe(true);
    expect(lease.release()).toBe(false);
    expect(readLease(config)).toBeNull();
  });

  test('ownership evaluation reports unsafe compose projects instead of throwing', () => {
    const config = { ...tempConfig(), composeProject: 'default' };
    const report = evaluateOwnership(
      config,
      {
        schemaVersion: TEST_ENV_SCHEMA_VERSION,
        slot: config.slot,
        environmentId: 'default-regression',
        generation: 'regression',
        worktreePath: config.rootDir,
        worktreeHash: config.worktreeHash,
        composeProject: config.composeProject,
        composeFile: 'compose.test-env.yaml',
        status: 'starting',
        ports: { postgres: 5600, garageS3: 5601, garageAdmin: 5602 },
        volumes: { postgres: 'p', garageMeta: 'gm', garageData: 'gd' },
        network: 'n',
        garageEnabled: false,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
      { containers: [], volumes: [], networks: [] },
    );

    expect(report.ok).toBe(false);
    expect(report.issues.join('\n')).toMatch(
      /shared or development environment/,
    );
  });

  test('port selection exhausts development-only ranges and treats probe failures as occupied', async () => {
    const config = tempConfig();
    const developmentOnly: TestEnvConfig = {
      ...config,
      portRange: { start: 5600, end: 5602 },
      developmentPorts: [5600, 5601, 5602],
    };

    await expect(
      findAvailablePorts(developmentOnly, { isAvailable: () => true }),
    ).rejects.toThrow(/No 3 free test environment ports/);
    await expect(
      assertPortsUsable(
        config,
        { postgres: 5600, garageS3: 5601, garageAdmin: 5602 },
        {
          isAvailable: () => {
            throw new Error('probe failed');
          },
        },
      ),
    ).rejects.toThrow(/Port 5600 is already in use/);
  });

  test('unknown runner slots fail closed before touching state', async () => {
    const root = mkdtempSync(join(tmpdir(), 'iserve-testenv-runner-negative-'));
    roots.push(root);
    const stateRoot = join(root, 'state');

    try {
      await prepareRunnerIntegration(
        { ISE_TEST_ENV: 'T1', ISE_TEST_ENV_STATE_ROOT: stateRoot },
        'integration',
      );
      throw new Error('expected prepareRunnerIntegration to throw');
    } catch (error) {
      expect(error).toBeInstanceOf(TestEnvError);
      expect((error as TestEnvError).exitCode).toBe(2);
      expect((error as Error).message).toMatch(
        /not a supported test environment/,
      );
    }

    expect(existsSync(stateRoot)).toBe(false);
  });
});
