import { afterEach, describe, expect, test } from 'bun:test';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { parseArgs } from '../../scripts/test-env/cli';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { resolveConfig } from '../../scripts/test-env/config';
import {
  acquireRunnerContext,
  doctorEnvironment,
  downEnvironment,
  resetEnvironment,
  statusEnvironment,
  upEnvironment,
  type LifecycleDependencies,
} from '../../scripts/test-env/lifecycle';
import {
  acquireLease,
  currentProcessIdentity,
  readLease,
  releaseLease,
} from '../../scripts/test-env/locking';
import {
  createMetadata,
  credentialsPath,
  generateSecrets,
  leasePath,
  lifecycleLockPath,
  metadataPath,
  readMetadata,
  readSecrets,
  writeMetadata,
  writeSecrets,
} from '../../scripts/test-env/metadata';
import {
  readRunRecord,
  recoverStaleRunnerRun,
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

function tempConfig(slot: 't1' | 't2' = 't1'): TestEnvConfig {
  const stateRoot = mkdtempSync(join(tmpdir(), 'iserve-testenv-lifecycle-'));
  const worktree = mkdtempSync(join(tmpdir(), 'iserve-testenv-worktree-'));
  roots.push(stateRoot, worktree);
  return resolveConfig(worktree, {
    ISE_TEST_ENV: slot,
    ISE_TEST_ENV_STATE_ROOT: stateRoot,
  });
}

function tempSlotConfigs(): { t1: TestEnvConfig; t2: TestEnvConfig } {
  const stateRoot = mkdtempSync(join(tmpdir(), 'iserve-testenv-lifecycle-'));
  const worktree = mkdtempSync(join(tmpdir(), 'iserve-testenv-worktree-'));
  roots.push(stateRoot, worktree);
  const env = {
    ISE_TEST_ENV_STATE_ROOT: stateRoot,
    ISE_TEST_ENV: 't1',
  };
  return {
    t1: resolveConfig(worktree, env),
    t2: resolveConfig(worktree, { ...env, ISE_TEST_ENV: 't2' }),
  };
}

function fixturePorts(config: TestEnvConfig) {
  return config.slot === 't1'
    ? { postgres: 5601, garageS3: 5602, garageAdmin: 5603 }
    : { postgres: 5701, garageS3: 5702, garageAdmin: 5703 };
}

function writeFixture(config: TestEnvConfig): void {
  const metadata = createMetadata(config, 'generation-1', fixturePorts(config));
  const secrets = generateSecrets(config, 'generation-1');
  metadata.status = 'ready';
  metadata.garageBucket = secrets.garageBucket;
  writeMetadata(config, metadata);
  writeSecrets(config, secrets);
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

describe('slot isolation', () => {
  test('t1 and t2 keep separate metadata and secrets in the same state root', () => {
    const { t1, t2 } = tempSlotConfigs();
    writeFixture(t1);
    writeFixture(t2);
    expect(metadataPath(t1)).not.toBe(metadataPath(t2));
    expect(credentialsPath(t1)).not.toBe(credentialsPath(t2));
    expect(readMetadata(t1)?.slot).toBe('t1');
    expect(readMetadata(t2)?.slot).toBe('t2');
    expect(readSecrets(t1)?.slot).toBe('t1');
    expect(readSecrets(t2)?.slot).toBe('t2');
  });

  test('down and reset on t2 leave t1 state untouched when t2 is absent', async () => {
    const { t1, t2 } = tempSlotConfigs();
    writeFixture(t1);
    const t1Metadata = readMetadata(t1);
    const t1Secrets = readSecrets(t1);

    await expect(downEnvironment(t2)).resolves.toEqual({ changed: false });
    await expect(resetEnvironment(t2, { confirm: true })).resolves.toEqual({
      changed: false,
    });

    expect(readMetadata(t1)).toEqual(t1Metadata);
    expect(readSecrets(t1)).toEqual(t1Secrets);
    expect(existsSync(metadataPath(t1))).toBe(true);
    expect(existsSync(credentialsPath(t1))).toBe(true);
  });

  test('down and reset refuse foreign slot metadata before touching Docker', async () => {
    const { t1, t2 } = tempSlotConfigs();
    writeFixture(t1);
    mkdirSync(dirname(metadataPath(t2)), { recursive: true, mode: 0o700 });
    mkdirSync(dirname(credentialsPath(t2)), { recursive: true, mode: 0o700 });
    writeFileSync(metadataPath(t2), readFileSync(metadataPath(t1)));
    writeFileSync(credentialsPath(t2), readFileSync(credentialsPath(t1)));

    await expect(downEnvironment(t2)).rejects.toThrow(
      /another worktree or slot|does not match selected slot/,
    );
    await expect(resetEnvironment(t2, { confirm: true })).rejects.toThrow(
      /another worktree or slot|does not match selected slot/,
    );
    expect(readMetadata(t1)?.slot).toBe('t1');
    const copied: unknown = JSON.parse(readFileSync(metadataPath(t2), 'utf8'));
    const copiedSlot =
      typeof copied === 'object' && copied !== null && 'slot' in copied
        ? copied.slot
        : undefined;
    expect(copiedSlot).toBe('t1');
  });

  test('reset refuses t2 metadata with a t1 compose project', async () => {
    const { t1, t2 } = tempSlotConfigs();
    const t1Project = t1.composeProject;
    const metadata = createMetadata(t2, 'generation-2', fixturePorts(t2));
    metadata.composeProject = t1Project;
    writeMetadata(t2, metadata);
    writeSecrets(t2, generateSecrets(t2, metadata.generation));

    await expect(resetEnvironment(t2, { confirm: true })).rejects.toThrow(
      /composeProject|another worktree or slot/,
    );
    expect(readMetadata(t2)?.composeProject).toBe(t1Project);
  });

  test('reset refuses mismatched secrets generation before Docker', async () => {
    const t2 = tempConfig('t2');
    writeFixture(t2);
    const secrets = readSecrets(t2);
    if (!secrets) throw new Error('expected secrets fixture');
    writeSecrets(t2, { ...secrets, generation: 'ffffffff' });

    await expect(resetEnvironment(t2, { confirm: true })).rejects.toThrow(
      /Refusing to reset: secrets generation does not match metadata/,
    );
    expect(readMetadata(t2)?.slot).toBe('t2');
  });

  test('doctor reports the absent slot name for t2', async () => {
    const t2 = tempConfig('t2');
    const doctor = await doctorEnvironment(t2);
    expect(doctor.slot).toBe('t2');
    expect(doctor.classification).toBe('absent');
    expect(doctor.issues.join('\n')).toMatch(/test:env:up t2/);
    expect(doctor.issues.join('\n')).not.toMatch(/up t1/);
  });

  test('CLI enables Garage only for up --garage', () => {
    expect(parseArgs(['up', 't1']).garage).toBe(false);
    expect(parseArgs(['up', 't1', '--garage']).garage).toBe(true);
    for (const argv of [
      ['status', 't1', '--garage'],
      ['down', 't2', '--garage'],
      ['reset', 't1', '--garage', '--confirm'],
    ]) {
      expect(() => parseArgs(argv)).toThrow(/unknown argument: --garage/);
    }
  });

  test('CLI accepts t1 and t2 and reports both slot choices when missing', () => {
    expect(parseArgs(['status', 't1']).slot).toBe('t1');
    expect(parseArgs(['up', 't2', '--garage'])).toEqual({
      command: 'up',
      slot: 't2',
      garage: true,
      confirm: false,
    });
    try {
      parseArgs(['status']);
      throw new Error('expected parseArgs to throw');
    } catch (error) {
      expect(error).toBeInstanceOf(TestEnvError);
      expect((error as TestEnvError).exitCode).toBe(2);
      expect((error as TestEnvError).message).toContain('t1|t2');
    }
    try {
      parseArgs(['status', 't3']);
      throw new Error('expected parseArgs to reject unknown slot');
    } catch (error) {
      expect(error).toBeInstanceOf(TestEnvError);
      expect((error as TestEnvError).exitCode).toBe(2);
      expect((error as TestEnvError).message).toMatch(/Unsupported.*t3/);
    }
  });
});

describe('injected doctor, status and runner checks', () => {
  function healthyDeps(overrides: LifecycleDependencies = {}) {
    const bindingsCalls: string[] = [];
    const defaults: Required<LifecycleDependencies> = {
      dockerAvailable: () => true,
      verifyOwnership: () => ({
        ok: true,
        issues: [],
        containers: [],
        volumes: [],
        networks: [],
      }),
      getServiceStatus: async (
        _config: TestEnvConfig,
        _metadata: unknown,
        service: string,
      ) => ({
        state: 'running',
        health: 'healthy',
        containerName: `iserve-${service}-1`,
      }),
      verifyPublishedBindings: (
        _config: TestEnvConfig,
        _metadata: unknown,
        service: string,
      ) => {
        bindingsCalls.push(service);
        return { ok: true, issues: [] };
      },
      verifyPostgresReady: async () => ({ systemId: 'sys-1' }),
      verifyGarageReady: async () => undefined,
      assertGarageIdentity: () => undefined,
      isPortAvailable: async () => true,
      recoverStaleRunnerRun: async () => ({
        action: 'none',
        reason: 'test recovery',
      }),
    };
    const deps: Required<LifecycleDependencies> = {
      dockerAvailable: overrides.dockerAvailable ?? defaults.dockerAvailable,
      verifyOwnership: overrides.verifyOwnership ?? defaults.verifyOwnership,
      getServiceStatus: overrides.getServiceStatus ?? defaults.getServiceStatus,
      verifyPublishedBindings:
        overrides.verifyPublishedBindings ?? defaults.verifyPublishedBindings,
      verifyPostgresReady:
        overrides.verifyPostgresReady ?? defaults.verifyPostgresReady,
      verifyGarageReady:
        overrides.verifyGarageReady ?? defaults.verifyGarageReady,
      assertGarageIdentity:
        overrides.assertGarageIdentity ?? defaults.assertGarageIdentity,
      isPortAvailable: overrides.isPortAvailable ?? defaults.isPortAvailable,
      recoverStaleRunnerRun:
        overrides.recoverStaleRunnerRun ?? defaults.recoverStaleRunnerRun,
    };
    return { deps, bindingsCalls };
  }

  test('doctor reports unsafe metadata ports and skips every network probe', async () => {
    const config = tempConfig('t1');
    writeFixture(config);
    const metadata = readMetadata(config);
    if (!metadata) throw new Error('expected metadata fixture');
    writeMetadata(config, {
      ...metadata,
      ports: { ...metadata.ports, postgres: 5700 },
    });
    let networkCalls = 0;
    const deps = {
      dockerAvailable: () => {
        networkCalls += 1;
        return true;
      },
      verifyOwnership: () => {
        networkCalls += 1;
        throw new Error('ownership should not be called');
      },
      getServiceStatus: async () => {
        networkCalls += 1;
        throw new Error('service status should not be called');
      },
      verifyPublishedBindings: () => {
        networkCalls += 1;
        throw new Error('bindings should not be called');
      },
      verifyPostgresReady: async () => {
        networkCalls += 1;
        throw new Error('postgres should not be probed');
      },
      verifyGarageReady: async () => {
        networkCalls += 1;
        throw new Error('garage should not be probed');
      },
      assertGarageIdentity: () => {
        networkCalls += 1;
      },
      isPortAvailable: async () => {
        networkCalls += 1;
        return true;
      },
    };
    const report = await doctorEnvironment(config, deps);
    expect(report.ok).toBe(false);
    expect(report.issues.join('\n')).toMatch(
      /outside slot t1|outside 5600-5699/,
    );
    expect(networkCalls).toBe(0);
  });

  test('doctor and status verify bindings for a running Garage while metadata disables it', async () => {
    const config = tempConfig('t1');
    writeFixture(config);
    const metadata = readMetadata(config);
    if (!metadata) throw new Error('expected metadata fixture');
    expect(metadata.garageEnabled).toBe(false);
    const { deps, bindingsCalls } = healthyDeps({
      verifyPublishedBindings: (
        _config: TestEnvConfig,
        _metadata: unknown,
        service: string,
      ) => {
        bindingsCalls.push(service);
        return service === 'garage'
          ? {
              ok: false,
              issues: ['garage container: label slot is "t2", expected "t1"'],
            }
          : { ok: true, issues: [] };
      },
    });

    const doctor = await doctorEnvironment(config, deps);
    expect(doctor.ok).toBe(false);
    expect(doctor.issues.join('\n')).toMatch(/garage container: label slot/);
    expect(bindingsCalls).toEqual(['postgres', 'garage']);

    bindingsCalls.length = 0;
    const status = await statusEnvironment(config, deps);
    expect(status.ownershipIssues.join('\n')).toMatch(
      /garage container: label slot/,
    );
    expect(status.classification).toBe('partial');
    expect(status.services.garage).toBe('running/healthy');
    expect(bindingsCalls).toEqual(['postgres', 'garage']);
  });

  test('runner recovery and lease acquisition hold the per-slot lifecycle lock', async () => {
    const config = tempConfig('t1');
    writeFixture(config);
    let lockDuringVerify = false;
    let lockDuringRecovery = false;
    const deps = healthyDeps({
      verifyPostgresReady: async () => {
        lockDuringVerify = existsSync(lifecycleLockPath(config));
        return { systemId: 'sys-1' };
      },
      recoverStaleRunnerRun: async () => {
        lockDuringRecovery = existsSync(lifecycleLockPath(config));
        return { action: 'none', reason: 'test recovery' };
      },
    }).deps;
    const context = await acquireRunnerContext(config, deps);
    try {
      expect(lockDuringVerify).toBe(true);
      expect(lockDuringRecovery).toBe(true);
      expect(existsSync(lifecycleLockPath(config))).toBe(false);
      expect(readLease(config)?.purpose).toBe('test-runner');
      expect(context.templateUrl).toContain('127.0.0.1:5601');
      expect(context.leaseToken ?? '').toBe(readLease(config)?.token ?? '');
    } finally {
      expect(context.release()).toBe(true);
    }
    expect(readLease(config)).toBeNull();
    expect(existsSync(lifecycleLockPath(config))).toBe(false);
  });

  test('runner context revalidates metadata after recovery and releases all state on mismatch', async () => {
    const config = tempConfig('t1');
    writeFixture(config);
    const deps = healthyDeps({
      recoverStaleRunnerRun: async () => {
        const current = readMetadata(config);
        if (!current) throw new Error('expected metadata');
        writeMetadata(config, { ...current, generation: 'ffffffff' });
        return { action: 'none', reason: 'test recovery' };
      },
    }).deps;
    await expect(acquireRunnerContext(config, deps)).rejects.toThrow(
      /changed while acquiring the runner lease/,
    );
    expect(readLease(config)).toBeNull();
    expect(existsSync(lifecycleLockPath(config))).toBe(false);
  });
});

describe('malformed environment state', () => {
  test('up refuses malformed metadata before any compose work', async () => {
    const config = tempConfig();
    mkdirSync(config.stateRoot, { recursive: true, mode: 0o700 });
    writeFileSync(metadataPath(config), '{ malformed registry');

    await expect(upEnvironment(config)).rejects.toThrow(/malformed/);
  });

  test('status and doctor classify malformed metadata without Docker', async () => {
    const config = tempConfig();
    mkdirSync(config.stateRoot, { recursive: true, mode: 0o700 });
    writeFileSync(metadataPath(config), '{ malformed registry');

    const status = await statusEnvironment(config);
    expect(status.classification).toBe('malformed');
    expect(status.slot).toBe('t1');
    expect(status.message).toMatch(/malformed/i);

    const doctor = await doctorEnvironment(config);
    expect(doctor.classification).toBe('malformed');
    expect(doctor.ok).toBe(false);
    expect(doctor.issues.join('\n')).toMatch(/metadata is malformed/);
  });
});

describe('guarded teardown refusals', () => {
  test('down and reset refuse missing secrets without touching metadata', async () => {
    const config = tempConfig();
    writeFixture(config);
    const before = readMetadata(config);
    rmSync(credentialsPath(config));

    await expect(downEnvironment(config)).rejects.toThrow(
      /Refusing to stop: secrets are missing/,
    );
    await expect(resetEnvironment(config, { confirm: true })).rejects.toThrow(
      /Refusing to reset: secrets are missing/,
    );
    expect(readMetadata(config)).toEqual(before);
  });

  test('down and reset refuse foreign slot state before Docker', async () => {
    const { t1, t2 } = tempSlotConfigs();
    writeFixture(t1);
    mkdirSync(dirname(metadataPath(t2)), { recursive: true, mode: 0o700 });
    mkdirSync(dirname(credentialsPath(t2)), { recursive: true, mode: 0o700 });
    writeFileSync(metadataPath(t2), readFileSync(metadataPath(t1)));
    writeFileSync(credentialsPath(t2), readFileSync(credentialsPath(t1)));

    await expect(downEnvironment(t2)).rejects.toThrow(
      /another worktree or slot|does not match selected slot/,
    );
    await expect(resetEnvironment(t2, { confirm: true })).rejects.toThrow(
      /another worktree or slot|does not match selected slot/,
    );
    expect(readMetadata(t1)?.slot).toBe('t1');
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

describe('orphan run record without a lease', () => {
  test('up, down and reset refuse and leave every file intact', async () => {
    const config = tempConfig();
    writeFixture(config);
    const record = writeRunFixture(config, 'orphan-lease-token', null, {
      phase: 'setup',
      databaseName: 'iserve_qa_integration_abc123_test',
    });
    const metadataBefore = readMetadata(config);
    const secretsBefore = readSecrets(config);

    await expect(upEnvironment(config)).rejects.toThrow(
      /no lease.*orphan run record/i,
    );
    await expect(downEnvironment(config)).rejects.toThrow(
      /no lease.*orphan run record/i,
    );
    await expect(resetEnvironment(config, { confirm: true })).rejects.toThrow(
      /no lease.*orphan run record/i,
    );

    expect(readLease(config)).toBeNull();
    expect(readRunRecord(config)).toEqual(record);
    expect(readMetadata(config)).toEqual(metadataBefore);
    expect(readSecrets(config)).toEqual(secretsBefore);
    expect(existsSync(lifecycleLockPath(config))).toBe(false);
  });

  test('live orphan child fails closed while status and doctor stay read-only', async () => {
    const config = tempConfig();
    writeFixture(config);
    const child = currentProcessIdentity();
    const record = writeRunFixture(config, 'orphan-lease-token', child, {
      phase: 'child',
      environmentGeneration: 'generation-1',
      invocationMarker: `iserve-runner:${config.slot}:orphan-lease-token:run-token`,
    });
    const metadataBefore = readMetadata(config);

    await expect(downEnvironment(config)).rejects.toThrow(
      new RegExp(`orphan run record.*pid ${child.pid}.*alive`, 'is'),
    );

    const status = await statusEnvironment(config, {
      dockerAvailable: () => false,
    });
    expect(status.classification).toBe('partial');
    expect(status.ownershipIssues.join('\n')).toMatch(
      new RegExp(`orphan run record.*phase child.*no lease`, 's'),
    );
    expect(status.ownershipIssues.join('\n')).toMatch(
      new RegExp(`live orphan child pid ${child.pid}`),
    );

    const doctor = await doctorEnvironment(config, {
      dockerAvailable: () => false,
    });
    expect(doctor.ok).toBe(false);
    expect(doctor.issues.join('\n')).toMatch(
      /orphan run record.*no lease|no lease.*orphan run record/is,
    );
    expect(doctor.issues.join('\n')).toMatch(
      new RegExp(`live orphan child pid ${child.pid}`),
    );

    expect(readRunRecord(config)).toEqual(record);
    expect(readMetadata(config)).toEqual(metadataBefore);
    expect(readLease(config)).toBeNull();
  });

  test('malformed and foreign-slot records fail closed without modification', async () => {
    const config = tempConfig();
    writeFixture(config);
    const path = runRecordPath(config);
    mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
    writeFileSync(path, '{ broken orphan record');
    const metadataBefore = readMetadata(config);

    await expect(upEnvironment(config)).rejects.toThrow(
      /run record.*malformed|malformed.*run record/i,
    );
    await expect(downEnvironment(config)).rejects.toThrow(/malformed/i);
    await expect(resetEnvironment(config, { confirm: true })).rejects.toThrow(
      /malformed/i,
    );

    expect(readFileSync(path, 'utf8')).toBe('{ broken orphan record');
    expect(readMetadata(config)).toEqual(metadataBefore);
    expect(readLease(config)).toBeNull();

    const status = await statusEnvironment(config, {
      dockerAvailable: () => false,
    });
    expect(status.ownershipIssues.join('\n')).toMatch(/malformed/);
    const doctor = await doctorEnvironment(config, {
      dockerAvailable: () => false,
    });
    expect(doctor.issues.join('\n')).toMatch(/malformed/);

    expect(readFileSync(path, 'utf8')).toBe('{ broken orphan record');
    expect(readMetadata(config)).toEqual(metadataBefore);
    expect(readLease(config)).toBeNull();
    expect(existsSync(lifecycleLockPath(config))).toBe(false);
  });

  test('generation mismatch detail is reported and still refuses mutation', async () => {
    const config = tempConfig();
    writeFixture(config);
    const record = writeRunFixture(config, 'orphan-lease-token', null, {
      phase: 'setup',
      databaseName: 'iserve_qa_integration_abc123_test',
      environmentGeneration: 'generation-other',
    });

    await expect(downEnvironment(config)).rejects.toThrow(
      /current environment generation "generation-1" differs from the recorded generation/,
    );
    expect(readRunRecord(config)).toEqual(record);
    expect(readLease(config)).toBeNull();
  });

  test('verified recovery of an orphan setup record still clears only that state', async () => {
    const config = tempConfig();
    writeRunFixture(config, 'orphan-lease-token', null, {
      phase: 'setup',
      databaseName: null,
    });
    const path = runRecordPath(config);

    const decision = await recoverStaleRunnerRun(config, 'not-a-postgres-url');
    expect(decision.action).toBe('recover');
    expect(readRunRecord(config)).toBeNull();
    expect(readLease(config)).toBeNull();
    expect(existsSync(path)).toBe(false);

    await expect(downEnvironment(config)).resolves.toEqual({ changed: false });
  });

  test('foreign-slot record at the selected slot path cannot drive another slot', async () => {
    const { t1, t2 } = tempSlotConfigs();
    writeFixture(t1);
    const t1Record = writeRunFixture(t1, 'orphan-lease-token', null, {
      phase: 'setup',
      databaseName: null,
    });
    const t1Metadata = readMetadata(t1);
    const path = runRecordPath(t2);
    mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
    writeFileSync(path, `${JSON.stringify(t1Record, null, 2)}\n`);

    await expect(upEnvironment(t2)).rejects.toThrow(
      /does not match configured slot t2|malformed/i,
    );
    await expect(downEnvironment(t2)).rejects.toThrow(
      /does not match configured slot t2|malformed/i,
    );
    await expect(resetEnvironment(t2, { confirm: true })).rejects.toThrow(
      /does not match configured slot t2|malformed/i,
    );

    expect(readRunRecord(t1)).toEqual(t1Record);
    expect(readMetadata(t1)).toEqual(t1Metadata);
    expect(readLease(t1)).toBeNull();
    expect(existsSync(path)).toBe(true);
  });

  test('t1 orphan and active state do not block independent t2 operations', async () => {
    const { t1, t2 } = tempSlotConfigs();
    writeFixture(t1);
    const orphan = writeRunFixture(t1, 'orphan-lease-token', null, {
      phase: 'setup',
      databaseName: null,
    });
    const t1Metadata = readMetadata(t1);

    await expect(downEnvironment(t2)).resolves.toEqual({ changed: false });
    await expect(resetEnvironment(t2, { confirm: true })).resolves.toEqual({
      changed: false,
    });
    expect(readRunRecord(t1)).toEqual(orphan);
    expect(readMetadata(t1)).toEqual(t1Metadata);

    rmSync(runRecordPath(t1));
    const lease = acquireLease(t1, 'active-t1-runner');
    try {
      const activeRecord = writeRunFixture(
        t1,
        lease.token,
        currentProcessIdentity(),
        {
          phase: 'child',
          environmentGeneration: 'generation-1',
          invocationMarker: `iserve-runner:${t1.slot}:${lease.token}:run-token`,
        },
      );
      await expect(downEnvironment(t2)).resolves.toEqual({ changed: false });
      await expect(resetEnvironment(t2, { confirm: true })).resolves.toEqual({
        changed: false,
      });
      expect(readLease(t1)?.token).toBe(lease.token);
      expect(readRunRecord(t1)).toEqual(activeRecord);
    } finally {
      releaseLease(lease);
    }
  });
});
