import { afterEach, describe, expect, test } from 'bun:test';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { resolveConfig } from '../../scripts/test-env/config';
import {
  acquireLease,
  getLeaseState,
  readLease,
  releaseLease,
} from '../../scripts/test-env/locking';
import {
  createMetadata,
  generateGeneration,
  leasePath,
  metadataPath,
  writeMetadata,
} from '../../scripts/test-env/metadata';
import {
  clearRunRecord,
  evaluateRunRecovery,
  readRunRecord,
  recoverStaleRunnerRun,
  runRecordPath,
  validateRunRecord,
  writeRunRecord,
  type RunManagedPorts,
  type RunRecord,
} from '../../scripts/test-env/run-record';
import {
  TEST_ENV_SCHEMA_VERSION,
  TestEnvError,
  type LeaseRecord,
  type TestEnvConfig,
} from '../../scripts/test-env/types';

const roots: string[] = [];
const TEMPLATE_URL =
  'postgresql://test-user:super-secret-password@127.0.0.1:1/iserve_template_test';
const NOW = '2026-12-22T00:00:00.000Z';
const DEAD_PID = 999999;
const CHILD = { pid: 4242, startTime: 'child-start' };
const MANAGED_PORTS: RunManagedPorts = { app: 5610, realtime: 5611 };
const GENERATION = 'generation-a';

function tempConfig(): TestEnvConfig {
  const stateRoot = mkdtempSync(join(tmpdir(), 'iserve-testenv-descendant-'));
  const worktree = mkdtempSync(join(tmpdir(), 'iserve-testenv-descendant-wt-'));
  roots.push(stateRoot, worktree);
  return resolveConfig(worktree, { ISE_TEST_ENV_STATE_ROOT: stateRoot });
}

function makeLease(
  config: TestEnvConfig,
  overrides: Partial<LeaseRecord> = {},
): LeaseRecord {
  return {
    schemaVersion: TEST_ENV_SCHEMA_VERSION,
    slot: config.slot,
    token: 'lease-token',
    purpose: 'test-runner',
    acquiredAt: NOW,
    pid: DEAD_PID,
    startTime: 'dead-process-start',
    ...overrides,
  };
}

function makeRecord(
  config: TestEnvConfig,
  overrides: Partial<RunRecord> = {},
): RunRecord {
  return {
    schemaVersion: TEST_ENV_SCHEMA_VERSION,
    slot: config.slot,
    leaseToken: 'lease-token',
    runToken: 'run-token',
    mode: 'integration',
    phase: 'setup',
    databaseName: null,
    child: null,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

function makeE2eRecord(
  config: TestEnvConfig,
  overrides: Partial<RunRecord> = {},
): RunRecord {
  return makeRecord(config, {
    mode: 'e2e',
    managedPorts: MANAGED_PORTS,
    environmentGeneration: GENERATION,
    ...overrides,
  });
}

function writeStaleLease(
  config: TestEnvConfig,
  overrides: Partial<LeaseRecord> = {},
): LeaseRecord {
  const path = leasePath(config);
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  const lease = makeLease(config, overrides);
  writeFileSync(path, `${JSON.stringify(lease, null, 2)}\n`);
  return lease;
}

function staleE2eState(
  config: TestEnvConfig,
  recordOverrides: Partial<RunRecord> = {},
): { lease: LeaseRecord; record: RunRecord } {
  const lease = writeStaleLease(config);
  const record = makeE2eRecord(config, {
    leaseToken: lease.token,
    ...recordOverrides,
  });
  writeRunRecord(config, record);
  return { lease, record };
}

function captureError(error: unknown): Error {
  expect(error).toBeInstanceOf(TestEnvError);
  return error as Error;
}

afterEach(() => {
  while (roots.length > 0) {
    rmSync(roots.pop() as string, { recursive: true, force: true });
  }
});

describe('run record managed recovery metadata validation', () => {
  test('accepts managed ports and environment generation', () => {
    const config = tempConfig();
    const record = makeE2eRecord(config, { phase: 'setup' });
    expect(validateRunRecord(record)).toEqual(record);
    expect(() =>
      validateRunRecord({ ...record, managedPorts: null }),
    ).not.toThrow();
  });

  test('omits absent optional keys from the validated record', () => {
    const config = tempConfig();
    const validated = validateRunRecord(makeRecord(config));
    expect('managedPorts' in validated).toBe(false);
    expect('environmentGeneration' in validated).toBe(false);
  });

  test('rejects invalid managed port shapes, ranges and duplicates', () => {
    const config = tempConfig();
    const record = makeE2eRecord(config);
    const invalid: unknown[] = [
      { app: 0, realtime: 5611 },
      { app: 5610, realtime: 65536 },
      { app: 5610.5, realtime: 5611 },
      { app: '5610', realtime: 5611 },
      { app: 5610, realtime: 5610 },
      { app: 5610, realtime: 5611, extra: 1 },
      { app: 5610 },
      [],
    ];
    for (const managedPorts of invalid) {
      expect(() =>
        validateRunRecord({ ...record, managedPorts } as unknown),
      ).toThrow(/managedPorts|realtime|unexpected keys/);
    }
  });

  test('rejects empty environment generation and unknown record keys', () => {
    const config = tempConfig();
    const record = makeE2eRecord(config);
    for (const environmentGeneration of ['', '   ', 42]) {
      expect(() =>
        validateRunRecord({ ...record, environmentGeneration } as unknown),
      ).toThrow(/environmentGeneration/);
    }
    expect(() =>
      validateRunRecord({ ...record, unexpected: true } as unknown),
    ).toThrow(/unexpected keys/);
  });

  test('evaluate rejects a malformed record', () => {
    const config = tempConfig();
    const lease = makeLease(config);
    expect(() =>
      evaluateRunRecovery({
        record: {
          ...makeE2eRecord(config),
          managedPorts: { app: 0, realtime: 5611 },
        } as unknown as RunRecord,
        lease,
        stale: true,
        childAlive: false,
      }),
    ).toThrow(TestEnvError);
  });
});

describe('E2E run recovery decisions', () => {
  test('requires an environment generation for E2E records', () => {
    const config = tempConfig();
    const record = makeRecord(config, {
      mode: 'e2e',
      managedPorts: MANAGED_PORTS,
    });
    const decision = evaluateRunRecovery({
      record,
      lease: makeLease(config),
      stale: true,
      childAlive: false,
    });
    expect(decision.action).toBe('refuse');
    expect(decision.reason).toMatch(/environmentGeneration|generation/);
  });

  test('refuses when the configured environment generation differs', () => {
    const config = tempConfig();
    const decision = evaluateRunRecovery({
      record: makeE2eRecord(config),
      lease: makeLease(config),
      stale: true,
      childAlive: false,
      environmentGeneration: 'generation-b',
    });
    expect(decision.action).toBe('refuse');
    expect(decision.reason).toMatch(/generation/);
  });

  test('requires managed ports for spawning, child and cleanup phases', () => {
    const config = tempConfig();
    const lease = makeLease(config);
    for (const phase of ['spawning', 'child', 'cleanup'] as const) {
      const decision = evaluateRunRecovery({
        record: makeRecord(config, {
          mode: 'e2e',
          phase,
          child: CHILD,
          environmentGeneration: GENERATION,
        }),
        lease,
        stale: true,
        childAlive: false,
        environmentGeneration: GENERATION,
      });
      expect(decision.action).toBe('refuse');
      expect(decision.reason).toMatch(/managed port/);
    }
  });

  test('refuses when a managed application or realtime port is open', () => {
    const config = tempConfig();
    const lease = makeLease(config);
    for (const port of [MANAGED_PORTS.app, MANAGED_PORTS.realtime]) {
      const decision = evaluateRunRecovery({
        record: makeE2eRecord(config, { phase: 'child', child: CHILD }),
        lease,
        stale: true,
        childAlive: false,
        managedPortsOpen: [port],
        environmentGeneration: GENERATION,
      });
      expect(decision.action).toBe('refuse');
      expect(decision.reason).toContain(String(port));
      expect(decision.reason).toMatch(/surviving|foreign/i);
    }
  });

  test('keeps non-E2E decisions unchanged when no managed ports are open', () => {
    const config = tempConfig();
    const decision = evaluateRunRecovery({
      record: makeRecord(config, { phase: 'child', child: CHILD }),
      lease: makeLease(config),
      stale: true,
      childAlive: false,
      managedPortsOpen: [],
    });
    expect(decision.action).toBe('recover');
  });
});

describe('recoverStaleRunnerRun managed descendants and ports', () => {
  test('refuses an E2E record whose direct child is still alive', async () => {
    const config = tempConfig();
    const { lease, record } = staleE2eState(config, {
      phase: 'child',
      child: CHILD,
    });

    let thrown: unknown;
    try {
      await recoverStaleRunnerRun(config, TEMPLATE_URL, {
        isAlive: () => true,
        isPortOpen: () => false,
        environmentGeneration: GENERATION,
      });
    } catch (error) {
      thrown = error;
    }
    const error = captureError(thrown);
    expect(error.message).toMatch(/still alive|live child/);
    expect(error.message).toContain(`pid ${CHILD.pid}`);
    expect(readLease(config)).toEqual(lease);
    expect(readRunRecord(config)).toEqual(record);
  });

  test('refuses an open managed application port without dropping or clearing', async () => {
    const config = tempConfig();
    const { lease, record } = staleE2eState(config, {
      phase: 'child',
      child: CHILD,
      databaseName: 'iserve_e2e_abc123_test',
    });

    let thrown: unknown;
    try {
      await recoverStaleRunnerRun(config, 'not-a-postgres-url', {
        isAlive: () => false,
        isPortOpen: (port) => port === MANAGED_PORTS.app,
        environmentGeneration: GENERATION,
      });
    } catch (error) {
      thrown = error;
    }
    const error = captureError(thrown);
    expect(error.message).toContain(String(MANAGED_PORTS.app));
    expect(error.message).toMatch(/surviving|foreign/i);
    expect(error.message).toContain(runRecordPath(config));
    expect(error.message).not.toContain('super-secret-password');
    expect(error.message).not.toMatch(/failed to drop/);
    expect(readLease(config)).toEqual(lease);
    expect(readRunRecord(config)).toEqual(record);
  });

  test('refuses an open managed realtime port', async () => {
    const config = tempConfig();
    const { lease, record } = staleE2eState(config, {
      phase: 'cleanup',
      child: CHILD,
    });

    await expect(
      recoverStaleRunnerRun(config, TEMPLATE_URL, {
        isAlive: () => false,
        isPortOpen: (port) => port === MANAGED_PORTS.realtime,
        environmentGeneration: GENERATION,
      }),
    ).rejects.toThrow(new RegExp(String(MANAGED_PORTS.realtime)));
    expect(readLease(config)).toEqual(lease);
    expect(readRunRecord(config)).toEqual(record);
  });

  test('refuses a foreign process on a previous port and changes nothing', async () => {
    const config = tempConfig();
    const { lease, record } = staleE2eState(config, {
      phase: 'setup',
      databaseName: 'iserve_e2e_abc123_test',
    });

    let thrown: unknown;
    try {
      await recoverStaleRunnerRun(config, TEMPLATE_URL, {
        isPortOpen: (port) => port === MANAGED_PORTS.app,
        environmentGeneration: GENERATION,
      });
    } catch (error) {
      thrown = error;
    }
    const error = captureError(thrown);
    expect(error.message).toContain(String(MANAGED_PORTS.app));
    expect(error.message).toMatch(/surviving|foreign/i);
    expect(readLease(config)).toEqual(lease);
    expect(readRunRecord(config)).toEqual(record);
  });

  test('recovers when both managed ports are closed and the child is dead', async () => {
    const config = tempConfig();
    staleE2eState(config, {
      phase: 'child',
      child: CHILD,
    });
    const probed: number[] = [];

    const decision = await recoverStaleRunnerRun(config, TEMPLATE_URL, {
      isAlive: () => false,
      environmentGeneration: GENERATION,
      portQuietMs: 0,
      isPortOpen: (port) => {
        probed.push(port);
        return false;
      },
    });

    expect(decision.action).toBe('recover');
    expect(probed.sort((a, b) => a - b)).toEqual([
      MANAGED_PORTS.app,
      MANAGED_PORTS.realtime,
    ]);
    expect(readRunRecord(config)).toBeNull();
    expect(readLease(config)).toBeNull();

    const acquired = acquireLease(config, 'new-runner');
    try {
      expect(getLeaseState(config).status).toBe('active');
      expect(readLease(config)?.token).toBe(acquired.token);
    } finally {
      releaseLease(acquired);
    }
  });

  test('recovers a reused PID when the identity check reports it dead', async () => {
    const config = tempConfig();
    staleE2eState(config, {
      phase: 'child',
      child: { pid: 4242, startTime: 'old' },
    });
    const checked: Array<{ pid: number; startTime: string }> = [];

    const decision = await recoverStaleRunnerRun(config, TEMPLATE_URL, {
      isAlive: (identity) => {
        checked.push(identity);
        return false;
      },
      isPortOpen: () => false,
      environmentGeneration: GENERATION,
    });

    expect(decision.action).toBe('recover');
    expect(checked).toEqual([{ pid: 4242, startTime: 'old' }]);
    expect(readRunRecord(config)).toBeNull();
    expect(readLease(config)).toBeNull();
  });

  test('refuses a changed environment generation and keeps files', async () => {
    const config = tempConfig();
    const { lease, record } = staleE2eState(config);

    await expect(
      recoverStaleRunnerRun(config, TEMPLATE_URL, {
        isAlive: () => false,
        isPortOpen: () => false,
        environmentGeneration: 'generation-b',
      }),
    ).rejects.toThrow(/generation/);
    expect(readLease(config)).toEqual(lease);
    expect(readRunRecord(config)).toEqual(record);
  });

  test('refuses a lease token mismatch and keeps files without leaking secrets', async () => {
    const config = tempConfig();
    const lease = writeStaleLease(config);
    const record = makeRecord(config, {
      leaseToken: 'different-token',
      phase: 'cleanup',
      child: CHILD,
    });
    writeRunRecord(config, record);

    let thrown: unknown;
    try {
      await recoverStaleRunnerRun(config, TEMPLATE_URL);
    } catch (error) {
      thrown = error;
    }
    const error = captureError(thrown);
    expect(error.message).toMatch(/lease token/);
    expect(error.message).toContain(runRecordPath(config));
    expect(error.message).not.toContain('super-secret-password');
    expect(clearRunRecord(config, lease.token)).toBe(false);
    expect(readLease(config)).toEqual(lease);
    expect(readRunRecord(config)).toEqual(record);
  });

  test('refuses when managed port probing fails or times out', async () => {
    const config = tempConfig();
    const { lease, record } = staleE2eState(config, {
      phase: 'child',
      child: CHILD,
      databaseName: 'iserve_e2e_abc123_test',
    });

    let thrown: unknown;
    try {
      await recoverStaleRunnerRun(config, TEMPLATE_URL, {
        isAlive: () => false,
        environmentGeneration: GENERATION,
        isPortOpen: () => {
          throw new Error('port probe timed out');
        },
      });
    } catch (error) {
      thrown = error;
    }
    const error = captureError(thrown);
    expect(error.message).toMatch(/cannot probe managed E2E port/);
    expect(error.message).toContain(`pid ${DEAD_PID}`);
    expect(error.message).toContain(runRecordPath(config));
    expect(readLease(config)).toEqual(lease);
    expect(readRunRecord(config)).toEqual(record);
  });

  test('refuses when current environment metadata is missing for an E2E record', async () => {
    const config = tempConfig();
    const { lease, record } = staleE2eState(config, {
      phase: 'child',
      child: CHILD,
    });

    await expect(
      recoverStaleRunnerRun(config, TEMPLATE_URL, {
        isAlive: () => false,
        isPortOpen: () => false,
      }),
    ).rejects.toThrow(/environment metadata is missing/);
    expect(readLease(config)).toEqual(lease);
    expect(readRunRecord(config)).toEqual(record);
  });

  test('refuses when current environment metadata is malformed for an E2E record', async () => {
    const config = tempConfig();
    const { lease, record } = staleE2eState(config, {
      phase: 'child',
      child: CHILD,
    });
    const path = metadataPath(config);
    mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
    writeFileSync(path, '{ broken');

    await expect(
      recoverStaleRunnerRun(config, TEMPLATE_URL, {
        isAlive: () => false,
        isPortOpen: () => false,
      }),
    ).rejects.toThrow(/environment metadata is unreadable/);
    expect(readLease(config)).toEqual(lease);
    expect(readRunRecord(config)).toEqual(record);
  });

  test('requires a quiet confirmation before accepting closed ports', async () => {
    const config = tempConfig();
    staleE2eState(config, {
      phase: 'child',
      child: CHILD,
      databaseName: 'iserve_e2e_abc123_test',
    });
    let calls = 0;

    await expect(
      recoverStaleRunnerRun(config, TEMPLATE_URL, {
        isAlive: () => false,
        environmentGeneration: GENERATION,
        portQuietMs: 5,
        isPortOpen: (port) => {
          calls += 1;
          return calls > 2 && port === MANAGED_PORTS.app;
        },
      }),
    ).rejects.toThrow(new RegExp(String(MANAGED_PORTS.app)));
  });

  test('uses verified current metadata generation when no option is supplied', async () => {
    const config = tempConfig();
    const generation = generateGeneration();
    const metadata = createMetadata(config, generation, {
      postgres: 5601,
      garageS3: 5602,
      garageAdmin: 5603,
    });
    writeMetadata(config, metadata);
    const lease = writeStaleLease(config);
    const record = makeE2eRecord(config, {
      leaseToken: lease.token,
      phase: 'setup',
      databaseName: null,
      child: null,
      environmentGeneration: generation,
    });
    writeRunRecord(config, record);

    const decision = await recoverStaleRunnerRun(config, TEMPLATE_URL, {
      isAlive: () => false,
      isPortOpen: () => false,
      portQuietMs: 0,
    });
    expect(decision.action).toBe('recover');
    expect(readLease(config)).toBeNull();
    expect(readRunRecord(config)).toBeNull();
  });

  test('non-E2E records keep the old recovery behavior without port probes', async () => {
    const config = tempConfig();
    const lease = writeStaleLease(config);
    const record = makeRecord(config, {
      leaseToken: lease.token,
      phase: 'setup',
      child: null,
    });
    writeRunRecord(config, record);

    const decision = await recoverStaleRunnerRun(config, TEMPLATE_URL, {
      isAlive: () => false,
      isPortOpen: () => {
        throw new Error('port probe must not run for non-E2E records');
      },
    });

    expect(decision.action).toBe('recover');
    expect(readRunRecord(config)).toBeNull();
    expect(readLease(config)).toBeNull();
  });
});
