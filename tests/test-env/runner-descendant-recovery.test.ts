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
  findInvocationProcesses,
  inspectRunRecord,
  readRunRecord,
  recoverStaleRunnerRun,
  runRecordPath,
  runnerInvocationMarker,
  validateRunRecord,
  waitForInvocationDescendantsGone,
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
const PORT_RESERVATION_ID = 'a'.repeat(16);
const NO_DESCENDANTS = () => [] as number[];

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
  const leaseToken = overrides.leaseToken ?? 'lease-token';
  const runToken = overrides.runToken ?? 'run-token';
  return makeRecord(config, {
    mode: 'e2e',
    managedPorts: MANAGED_PORTS,
    portReservationId: PORT_RESERVATION_ID,
    environmentGeneration: GENERATION,
    invocationMarker: runnerInvocationMarker({
      slot: config.slot,
      leaseToken,
      runToken,
    }),
    ...overrides,
  });
}
function withoutProperty<K extends keyof RunRecord>(
  record: RunRecord,
  key: K,
): RunRecord {
  const copy: RunRecord = { ...record };
  delete copy[key];
  return copy;
}
function withoutInvocationMarker(record: RunRecord): RunRecord {
  const copy: RunRecord = { ...record };
  delete copy.invocationMarker;
  return copy;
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
    expect('portReservationId' in validated).toBe(false);
    expect('environmentGeneration' in validated).toBe(false);
    expect('invocationMarker' in validated).toBe(false);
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

  test('recovers non-E2E records with ownership metadata and no managed ports', () => {
    const config = tempConfig();
    const decision = evaluateRunRecovery({
      record: makeRecord(config, {
        phase: 'child',
        child: CHILD,
        environmentGeneration: GENERATION,
        invocationMarker: runnerInvocationMarker({
          slot: config.slot,
          leaseToken: 'lease-token',
          runToken: 'run-token',
        }),
      }),
      lease: makeLease(config),
      stale: true,
      childAlive: false,
      managedPortsOpen: [],
      environmentGeneration: GENERATION,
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
        findInvocationProcesses: NO_DESCENDANTS,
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
        findInvocationProcesses: NO_DESCENDANTS,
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
        findInvocationProcesses: NO_DESCENDANTS,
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
        findInvocationProcesses: NO_DESCENDANTS,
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

    const descendantsProbed: string[] = [];
    const decision = await recoverStaleRunnerRun(config, TEMPLATE_URL, {
      isAlive: () => false,
      environmentGeneration: GENERATION,
      portQuietMs: 0,
      findInvocationProcesses: (marker) => {
        descendantsProbed.push(marker);
        return [];
      },
      isPortOpen: (port) => {
        probed.push(port);
        return false;
      },
    });

    expect(decision.action).toBe('recover');
    expect(descendantsProbed).toEqual([
      runnerInvocationMarker({
        slot: config.slot,
        leaseToken: 'lease-token',
        runToken: 'run-token',
      }),
    ]);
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
      findInvocationProcesses: NO_DESCENDANTS,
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
        findInvocationProcesses: NO_DESCENDANTS,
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
        findInvocationProcesses: NO_DESCENDANTS,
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
        findInvocationProcesses: NO_DESCENDANTS,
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
        findInvocationProcesses: NO_DESCENDANTS,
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
        findInvocationProcesses: NO_DESCENDANTS,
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
      findInvocationProcesses: NO_DESCENDANTS,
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

describe('invocation marker ownership and cross-slot safety', () => {
  test('builds and validates a persistent invocation marker', () => {
    const config = tempConfig();
    expect(
      runnerInvocationMarker({
        slot: config.slot,
        leaseToken: 'lease-a',
        runToken: 'run-b',
      }),
    ).toBe('iserve-runner:t1:lease-a:run-b');
    expect(() =>
      runnerInvocationMarker({
        slot: config.slot,
        leaseToken: '',
        runToken: 'run-b',
      }),
    ).toThrow(/invocation marker/);
    for (const marker of ['', '   ', 'has space', 'tab\tmarker']) {
      expect(() => findInvocationProcesses(marker)).toThrow(
        /invocation marker/,
      );
    }
    const record = makeE2eRecord(config);
    expect(validateRunRecord(record).invocationMarker).toBe(
      record.invocationMarker,
    );
    for (const marker of ['', '   ', 42, null]) {
      expect(() =>
        validateRunRecord({
          ...makeE2eRecord(config),
          invocationMarker: marker,
        } as unknown),
      ).toThrow(/invocationMarker/);
    }
  });

  test('validates t2 slot records independently', () => {
    const stateRoot = mkdtempSync(join(tmpdir(), 'iserve-descendant-t2-'));
    const worktree = mkdtempSync(join(tmpdir(), 'iserve-descendant-t2-wt-'));
    roots.push(stateRoot, worktree);
    const t2 = resolveConfig(worktree, {
      ISE_TEST_ENV: 't2',
      ISE_TEST_ENV_STATE_ROOT: stateRoot,
    });
    const record = makeE2eRecord(t2);
    expect(record.slot).toBe('t2');
    expect(validateRunRecord(record)).toEqual(record);
  });

  test('refuses a surviving owned descendant for a non-E2E record', async () => {
    const config = tempConfig();
    const lease = writeStaleLease(config);
    const record = makeRecord(config, {
      leaseToken: lease.token,
      phase: 'child',
      child: CHILD,
      databaseName: 'iserve_qa_integration_abc123_test',
      environmentGeneration: GENERATION,
      invocationMarker: runnerInvocationMarker({
        slot: config.slot,
        leaseToken: lease.token,
        runToken: 'run-token',
      }),
    });
    writeRunRecord(config, record);

    let portProbed = false;
    let thrown: unknown;
    try {
      await recoverStaleRunnerRun(config, 'not-a-postgres-url', {
        isAlive: () => false,
        environmentGeneration: GENERATION,
        isPortOpen: () => {
          portProbed = true;
          return false;
        },
        findInvocationProcesses: () => [333],
      });
    } catch (error) {
      thrown = error;
    }
    const error = captureError(thrown);
    expect(error.message).toMatch(/descendant/i);
    expect(error.message).toContain('333');
    expect(portProbed).toBe(false);
    expect(readLease(config)).toEqual(lease);
    expect(readRunRecord(config)).toEqual(record);
  });

  test('refuses closed ports when an owned descendant is still alive', () => {
    const config = tempConfig();
    const decision = evaluateRunRecovery({
      record: makeE2eRecord(config, { phase: 'child', child: CHILD }),
      lease: makeLease(config),
      stale: true,
      childAlive: false,
      managedPortsOpen: [],
      ownedDescendants: [888, 777, 777],
      environmentGeneration: GENERATION,
    });
    expect(decision.action).toBe('refuse');
    expect(decision.reason).toMatch(/descendant/i);
    expect(decision.reason).toMatch(/still alive/);
    expect(decision.ownedDescendants).toEqual([777, 888]);
  });

  test('requires invocation marker metadata for active E2E phases', () => {
    const config = tempConfig();
    const decision = evaluateRunRecovery({
      record: withoutInvocationMarker(
        makeE2eRecord(config, { phase: 'child', child: CHILD }),
      ),
      lease: makeLease(config),
      stale: true,
      childAlive: false,
      environmentGeneration: GENERATION,
    });
    expect(decision.action).toBe('refuse');
    expect(decision.reason).toMatch(/invocation marker/);
    expect(decision.reason).toMatch(/ambiguous/);
  });

  test('refuses ambiguous child process identity without a start time', () => {
    const config = tempConfig();
    const decision = evaluateRunRecovery({
      record: makeE2eRecord(config, {
        phase: 'child',
        child: { pid: 4242, startTime: '   ' },
      }),
      lease: makeLease(config),
      stale: true,
      childAlive: false,
      environmentGeneration: GENERATION,
    });
    expect(decision.action).toBe('refuse');
    expect(decision.reason).toMatch(/start-time|ambiguous/);
  });

  test('refuses to drop the database while an owned descendant survives with closed ports', async () => {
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
        isPortOpen: () => false,
        portQuietMs: 0,
        environmentGeneration: GENERATION,
        findInvocationProcesses: () => [8123, 8123],
      });
    } catch (error) {
      thrown = error;
    }
    const error = captureError(thrown);
    expect(error.message).toMatch(/descendant/i);
    expect(error.message).toContain('8123');
    expect(error.message).toMatch(/never kill|Never kill/);
    expect(error.message).not.toMatch(/failed to drop/);
    expect(error.message).not.toContain('super-secret-password');
    expect(readLease(config)).toEqual(lease);
    expect(readRunRecord(config)).toEqual(record);
  });

  test('fails closed when descendant ownership probing errors', async () => {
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
        isPortOpen: () => false,
        portQuietMs: 0,
        environmentGeneration: GENERATION,
        findInvocationProcesses: () => {
          throw new Error('process table unavailable');
        },
      });
    } catch (error) {
      thrown = error;
    }
    const error = captureError(thrown);
    expect(error.message).toMatch(/cannot verify descendant process ownership/);
    expect(error.message).toContain('process table unavailable');
    expect(error.message).not.toMatch(/failed to drop/);
    expect(readLease(config)).toEqual(lease);
    expect(readRunRecord(config)).toEqual(record);
  });

  test('refuses a non-setup E2E record missing its invocation marker', async () => {
    const config = tempConfig();
    const { lease, record } = staleE2eState(config, {
      phase: 'child',
      child: CHILD,
      databaseName: 'iserve_e2e_abc123_test',
    });
    const withoutMarker = withoutInvocationMarker(record);
    writeRunRecord(config, withoutMarker);

    await expect(
      recoverStaleRunnerRun(config, 'not-a-postgres-url', {
        isAlive: () => false,
        isPortOpen: () => false,
        portQuietMs: 0,
        environmentGeneration: GENERATION,
        findInvocationProcesses: NO_DESCENDANTS,
      }),
    ).rejects.toThrow(/invocation marker/);
    expect(readLease(config)).toEqual(lease);
    expect(readRunRecord(config)).toEqual(withoutMarker);
  });

  test('refuses to recover or touch state for a foreign slot record', async () => {
    const stateRoot = mkdtempSync(join(tmpdir(), 'iserve-descendant-cross-'));
    const worktree = mkdtempSync(join(tmpdir(), 'iserve-descendant-cross-wt-'));
    roots.push(stateRoot, worktree);
    const t1 = resolveConfig(worktree, {
      ISE_TEST_ENV: 't1',
      ISE_TEST_ENV_STATE_ROOT: stateRoot,
    });
    const t2 = resolveConfig(worktree, {
      ISE_TEST_ENV: 't2',
      ISE_TEST_ENV_STATE_ROOT: stateRoot,
    });
    const t1Lease = writeStaleLease(t1);
    const t1Record = makeE2eRecord(t1, {
      leaseToken: t1Lease.token,
      phase: 'child',
      child: CHILD,
      databaseName: 'iserve_e2e_abc123_test',
    });
    writeRunRecord(t1, t1Record);
    mkdirSync(dirname(runRecordPath(t2)), { recursive: true, mode: 0o700 });
    writeFileSync(runRecordPath(t2), `${JSON.stringify(t1Record, null, 2)}\n`);

    await expect(
      recoverStaleRunnerRun(t2, 'not-a-postgres-url', {
        isAlive: () => false,
        isPortOpen: () => false,
        portQuietMs: 0,
        environmentGeneration: GENERATION,
        findInvocationProcesses: NO_DESCENDANTS,
      }),
    ).rejects.toThrow(/does not match configured slot t2/);

    expect(readLease(t1)).toEqual(t1Lease);
    expect(readRunRecord(t1)).toEqual(t1Record);
    expect(readLease(t2)).toBeNull();
  });

  test('refuses a lease/record slot mismatch decision', () => {
    const stateRoot = mkdtempSync(
      join(tmpdir(), 'iserve-descendant-mismatch-'),
    );
    const worktree = mkdtempSync(
      join(tmpdir(), 'iserve-descendant-mismatch-wt-'),
    );
    roots.push(stateRoot, worktree);
    const t1 = resolveConfig(worktree, {
      ISE_TEST_ENV: 't1',
      ISE_TEST_ENV_STATE_ROOT: stateRoot,
    });
    const t2 = resolveConfig(worktree, {
      ISE_TEST_ENV: 't2',
      ISE_TEST_ENV_STATE_ROOT: stateRoot,
    });
    const decision = evaluateRunRecovery({
      record: makeE2eRecord(t1),
      lease: makeLease(t2, { slot: 't2' }),
      stale: true,
      childAlive: false,
      environmentGeneration: GENERATION,
    });
    expect(decision.action).toBe('refuse');
    expect(decision.reason).toMatch(/slot t1 does not match lease slot t2/);
  });

  test('waits for owned descendants to exit and fails closed otherwise', async () => {
    let calls = 0;
    const resolved = await waitForInvocationDescendantsGone('marker-a', {
      timeoutMs: 100,
      intervalMs: 1,
      probe: () => {
        calls += 1;
        return calls < 3 ? [555] : [];
      },
    });
    expect(resolved).toEqual({ gone: true, pids: [] });
    expect(calls).toBe(3);

    const timedOut = await waitForInvocationDescendantsGone('marker-a', {
      timeoutMs: 0,
      intervalMs: 1,
      probe: () => [555],
    });
    expect(timedOut).toEqual({ gone: false, pids: [555] });

    const failed = await waitForInvocationDescendantsGone('marker-a', {
      timeoutMs: 100,
      intervalMs: 1,
      probe: () => {
        throw new Error('ps failed');
      },
    });
    expect(failed.gone).toBe(false);
    expect(failed.error).toMatch(/ps failed/);
  });

  test('normalizes descendant probe results before a bounded wait', async () => {
    const result = await waitForInvocationDescendantsGone('marker-a', {
      timeoutMs: 0,
      intervalMs: 1,
      probe: () => [900, 3, 900, 0, -1, 2.5, Number.NaN],
    });
    expect(result).toEqual({ gone: false, pids: [3, 900] });
  });

  test('requires a port reservation id whenever managed ports are recorded', async () => {
    const config = tempConfig();
    const lease = writeStaleLease(config);
    const legacy = withoutProperty(
      makeE2eRecord(config, {
        leaseToken: lease.token,
        phase: 'child',
        child: CHILD,
        databaseName: 'iserve_e2e_abc123_test',
      }),
      'portReservationId',
    );
    writeRunRecord(config, legacy);

    await expect(
      recoverStaleRunnerRun(config, 'not-a-postgres-url', {
        isAlive: () => false,
        isPortOpen: () => false,
        portQuietMs: 0,
        environmentGeneration: GENERATION,
        findInvocationProcesses: NO_DESCENDANTS,
      }),
    ).rejects.toThrow(/port reservation id/);
    expect(readLease(config)).toEqual(lease);
    expect(readRunRecord(config)).toEqual(legacy);

    const inspection = inspectRunRecord(config, 'stale', () => false);
    expect(inspection.issues.join('\n')).toMatch(/port reservation id/);

    const setupWithoutPorts = withoutProperty(
      makeE2eRecord(config, {
        phase: 'setup',
        child: null,
        managedPorts: null,
      }),
      'portReservationId',
    );
    const decision = evaluateRunRecovery({
      record: setupWithoutPorts,
      lease: makeLease(config, { token: lease.token }),
      stale: true,
      childAlive: false,
      environmentGeneration: GENERATION,
    });
    expect(decision.action).toBe('recover');
  });

  test('validates optional port reservation ids and rejects unsafe values', () => {
    const config = tempConfig();
    const id = 'a'.repeat(16);
    const record = makeE2eRecord(config, { portReservationId: id });
    expect(validateRunRecord(record).portReservationId).toBe(id);
    for (const invalid of [
      '',
      '   ',
      'abc',
      'A'.repeat(16),
      '../foreign',
      42,
      null,
    ]) {
      expect(() =>
        validateRunRecord({
          ...makeE2eRecord(config),
          portReservationId: invalid,
        } as unknown),
      ).toThrow(/portReservationId/);
    }
  });

  test('releases the exact recorded reservation before clearing record and lease', async () => {
    const config = tempConfig();
    const id = 'b'.repeat(16);
    const { record } = staleE2eState(config, {
      phase: 'child',
      child: CHILD,
      databaseName: null,
      portReservationId: id,
    });
    const released: Array<{
      slot: string;
      id: string;
      recordPresent: boolean;
      leasePresent: boolean;
    }> = [];
    const decision = await recoverStaleRunnerRun(config, TEMPLATE_URL, {
      isAlive: () => false,
      isPortOpen: () => false,
      portQuietMs: 0,
      environmentGeneration: GENERATION,
      findInvocationProcesses: NO_DESCENDANTS,
      releasePortReservation: (cfg, reservationId) => {
        released.push({
          slot: cfg.slot,
          id: reservationId,
          recordPresent: readRunRecord(cfg) !== null,
          leasePresent: readLease(cfg) !== null,
        });
        return true;
      },
    });
    expect(decision.action).toBe('recover');
    expect(record.portReservationId).toBe(id);
    expect(released).toEqual([
      {
        slot: config.slot,
        id,
        recordPresent: true,
        leasePresent: true,
      },
    ]);
    expect(readRunRecord(config)).toBeNull();
    expect(readLease(config)).toBeNull();
  });

  test('treats a missing reservation file as already released', async () => {
    const config = tempConfig();
    const id = 'c'.repeat(16);
    staleE2eState(config, {
      phase: 'child',
      child: CHILD,
      databaseName: null,
      portReservationId: id,
    });
    const decision = await recoverStaleRunnerRun(config, TEMPLATE_URL, {
      isAlive: () => false,
      isPortOpen: () => false,
      portQuietMs: 0,
      environmentGeneration: GENERATION,
      findInvocationProcesses: NO_DESCENDANTS,
      releasePortReservation: () => false,
    });
    expect(decision.action).toBe('recover');
    expect(readRunRecord(config)).toBeNull();
    expect(readLease(config)).toBeNull();
  });

  test('fails closed and keeps state when the recorded reservation is foreign or malformed', async () => {
    const config = tempConfig();
    const id = 'd'.repeat(16);
    const { lease, record } = staleE2eState(config, {
      phase: 'child',
      child: CHILD,
      databaseName: 'iserve_e2e_abc123_test',
      portReservationId: id,
    });
    const reservationPath = join(
      config.stateRoot,
      'ports',
      `${config.slot}.${id}.json`,
    );
    mkdirSync(dirname(reservationPath), { recursive: true, mode: 0o700 });
    writeFileSync(reservationPath, '{"foreign":true}\n');

    await expect(
      recoverStaleRunnerRun(config, 'not-a-postgres-url', {
        isAlive: () => false,
        isPortOpen: () => false,
        portQuietMs: 0,
        environmentGeneration: GENERATION,
        findInvocationProcesses: NO_DESCENDANTS,
        releasePortReservation: () => false,
      }),
    ).rejects.toThrow(/failed to release ephemeral port reservation/);
    expect(readLease(config)).toEqual(lease);
    expect(readRunRecord(config)).toEqual(record);
  });

  test('fails closed when reservation release throws without dropping state', async () => {
    const config = tempConfig();
    const id = 'e'.repeat(16);
    const { lease, record } = staleE2eState(config, {
      phase: 'child',
      child: CHILD,
      databaseName: 'iserve_e2e_abc123_test',
      portReservationId: id,
    });

    let thrown: unknown;
    try {
      await recoverStaleRunnerRun(config, 'not-a-postgres-url', {
        isAlive: () => false,
        isPortOpen: () => false,
        portQuietMs: 0,
        environmentGeneration: GENERATION,
        findInvocationProcesses: NO_DESCENDANTS,
        releasePortReservation: () => {
          throw new Error('Refusing to remove foreign port reservation');
        },
      });
    } catch (error) {
      thrown = error;
    }
    const error = captureError(thrown);
    expect(error.message).toMatch(
      /failed to release ephemeral port reservation/,
    );
    expect(error.message).toMatch(/foreign port reservation/);
    expect(error.message).not.toMatch(/failed to drop/);
    expect(readLease(config)).toEqual(lease);
    expect(readRunRecord(config)).toEqual(record);
  });
});
