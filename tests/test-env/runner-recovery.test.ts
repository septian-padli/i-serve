import { afterEach, describe, expect, test } from 'bun:test';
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
  acquireLease,
  currentProcessIdentity,
  getLeaseState,
  readLease,
  releaseLease,
} from '../../scripts/test-env/locking';
import { leasePath } from '../../scripts/test-env/metadata';
import {
  clearRunRecord,
  evaluateRunRecovery,
  inspectRunRecord,
  isValidRunDatabaseName,
  readRunRecord,
  recoverStaleRunnerRun,
  runRecordPath,
  validateRunRecord,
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
const TEMPLATE_URL =
  'postgresql://test-user:super-secret-password@127.0.0.1:1/iserve_template_test';
const NOW = '2026-12-22T00:00:00.000Z';
const DATABASE_NAME = 'iserve_qa_integration_abc123_test';
const GENERATION = 'generation-a';
const MARKER = 'iserve-runner:t1:lease-token:run-token';

function tempConfig(): TestEnvConfig {
  const stateRoot = mkdtempSync(join(tmpdir(), 'iserve-testenv-recovery-'));
  const worktree = mkdtempSync(join(tmpdir(), 'iserve-testenv-recovery-wt-'));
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
    pid: 999999,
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
    databaseName: DATABASE_NAME,
    child: null,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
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

afterEach(() => {
  while (roots.length > 0) {
    rmSync(roots.pop() as string, { recursive: true, force: true });
  }
});

describe('run record persistence', () => {
  test('round-trips a private record atomically with strict schema', () => {
    const config = tempConfig();
    const record = makeRecord(config, {
      phase: 'child',
      child: { pid: 4242, startTime: 'child-start' },
    });

    writeRunRecord(config, record);

    expect(readRunRecord(config)).toEqual(record);
    expect(statSync(join(config.stateRoot, 'runs')).mode & 0o777).toBe(0o700);
    expect(statSync(runRecordPath(config)).mode & 0o777).toBe(0o600);
    expect(
      JSON.parse(readFileSync(runRecordPath(config), 'utf8')).schemaVersion,
    ).toBe(TEST_ENV_SCHEMA_VERSION);

    const updated = makeRecord(config, {
      phase: 'cleanup',
      updatedAt: '2026-12-22T00:00:05.000Z',
    });
    writeRunRecord(config, updated);
    expect(readRunRecord(config)).toEqual(updated);
  });

  test('rejects unknown keys, unsafe database names and invalid children', () => {
    const config = tempConfig();
    const record = makeRecord(config);

    expect(() =>
      validateRunRecord({ ...record, extra: true }, 'fixture'),
    ).toThrow(/unexpected keys/);
    expect(() =>
      validateRunRecord({ ...record, databaseName: 'postgres' }, 'fixture'),
    ).toThrow(/databaseName/);
    expect(() =>
      validateRunRecord(
        { ...record, child: { pid: 0, startTime: 'x' } },
        'fixture',
      ),
    ).toThrow(/child.pid/);
    expect(() =>
      validateRunRecord(
        { ...record, child: { pid: 42, startTime: 'x', extra: true } },
        'fixture',
      ),
    ).toThrow(/unexpected keys/);
    expect(() =>
      validateRunRecord({ ...record, phase: 'starting' }, 'fixture'),
    ).toThrow(/phase/);
    expect(() =>
      validateRunRecord({ ...record, updatedAt: 'not-a-timestamp' }, 'fixture'),
    ).toThrow(/updatedAt/);
  });

  test('accepts only isolated disposable database names for each suite mode', () => {
    for (const name of [
      'iserve_qa_unit_abc123_test',
      'iserve_qa_integration_abc123_test',
      'iserve_e2e_abc123_test',
    ]) {
      expect(isValidRunDatabaseName(name)).toBe(true);
    }
    for (const name of [
      'postgres',
      'iserve_qa_e2e_abc123_test',
      'iserve_e2e_abc123',
      'iserve_qa_unit_abc123',
      'iserve_qa_unit_ABC123_test',
      'iserve_qa_unit_abc123_test_extra',
    ]) {
      expect(isValidRunDatabaseName(name)).toBe(false);
    }
  });

  test('malformed files fail closed and clear leaves them in place', () => {
    const config = tempConfig();
    const path = runRecordPath(config);
    mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
    writeFileSync(path, '{ malformed');

    expect(() => readRunRecord(config)).toThrow(TestEnvError);
    expect(() => clearRunRecord(config)).toThrow(TestEnvError);
    expect(existsSync(path)).toBe(true);

    writeFileSync(
      path,
      `${JSON.stringify({ ...makeRecord(config), unexpected: 1 })}\n`,
    );
    expect(() => readRunRecord(config)).toThrow(/unexpected keys/);
    expect(() => clearRunRecord(config, 'lease-token')).toThrow(
      /unexpected keys/,
    );
    expect(existsSync(path)).toBe(true);
  });

  test('clear only removes a record matching the expected lease token', () => {
    const config = tempConfig();
    const record = makeRecord(config);
    writeRunRecord(config, record);

    expect(clearRunRecord(config, 'different-token')).toBe(false);
    expect(readRunRecord(config)).toEqual(record);
    expect(clearRunRecord(config, record.leaseToken)).toBe(true);
    expect(readRunRecord(config)).toBeNull();
    expect(clearRunRecord(config, record.leaseToken)).toBe(false);
  });

  test('refuses to write, inspect or clear another slot record', () => {
    const t1 = tempConfig();
    const t2 = resolveConfig(t1.rootDir, {
      ISE_TEST_ENV: 't2',
      ISE_TEST_ENV_STATE_ROOT: t1.stateRoot,
    });
    const record = makeRecord(t1);
    writeRunRecord(t1, record);

    expect(() => writeRunRecord(t2, record)).toThrow(
      /does not match configured slot t2/,
    );

    const path = runRecordPath(t2);
    mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
    writeFileSync(path, `${JSON.stringify(record, null, 2)}\n`);

    const inspection = inspectRunRecord(t2, 'stale', () => false);
    expect(inspection.malformed).toBe(true);
    expect(inspection.issues.join('\n')).toMatch(
      /malformed.*does not match configured slot t2/,
    );
    expect(() => clearRunRecord(t2, record.leaseToken)).toThrow(
      /does not match configured slot t2/,
    );
    expect(() => readRunRecord(t2)).toThrow(
      /does not match configured slot t2/,
    );
    expect(readRunRecord(t1)).toEqual(record);
  });

  test('inspects ambiguous child and E2E ownership metadata as blocked', () => {
    const config = tempConfig();
    const record = makeRecord(config, {
      mode: 'e2e',
      phase: 'child',
      child: { pid: 4242, startTime: '   ' },
      databaseName: 'iserve_e2e_abc123_test',
    });
    writeRunRecord(config, record);

    const inspection = inspectRunRecord(config, 'stale', () => false);
    expect(inspection.malformed).toBe(false);
    expect(inspection.childAlive).toBe(false);
    const issues = inspection.issues.join('\n');
    expect(issues).toMatch(/without a start-time identity/);
    expect(issues).toMatch(/missing environment generation ownership metadata/);
    expect(issues).toMatch(/missing managed port ownership metadata/);
    expect(issues).toMatch(/missing invocation marker ownership metadata/);
    expect(issues).toMatch(/stale lease/);
  });
});

describe('run recovery decisions', () => {
  test('no lease and no record is a no-op', () => {
    expect(
      evaluateRunRecovery({
        record: null,
        lease: null,
        stale: false,
        childAlive: false,
      }),
    ).toMatchObject({ action: 'none' });
  });

  test('an active lease is left alone even with a live child', () => {
    const config = tempConfig();
    const lease = makeLease(config, {
      pid: process.pid,
      startTime: 'live',
    });
    const record = makeRecord(config, {
      phase: 'child',
      child: { pid: process.pid, startTime: 'live' },
    });

    const decision = evaluateRunRecovery({
      record,
      lease,
      stale: false,
      childAlive: true,
    });
    expect(decision.action).toBe('none');
  });

  test('a stale lease without a record only needs lease clearing', () => {
    const config = tempConfig();
    const decision = evaluateRunRecovery({
      record: null,
      lease: makeLease(config),
      stale: true,
      childAlive: false,
    });
    expect(decision.action).toBe('recover');
    expect(decision.databaseName).toBeUndefined();
  });

  test('a stale matching record with a live child refuses', () => {
    const config = tempConfig();
    const decision = evaluateRunRecovery({
      record: makeRecord(config, {
        phase: 'child',
        child: { pid: 4242, startTime: 'child-start' },
      }),
      lease: makeLease(config),
      stale: true,
      childAlive: true,
    });
    expect(decision.action).toBe('refuse');
    expect(decision.childPid).toBe(4242);
    expect(decision.databaseName).toBe(DATABASE_NAME);
    expect(decision.reason).toMatch(/still alive/);
  });

  test('a stale matching spawning record without child identity refuses', () => {
    const config = tempConfig();
    const decision = evaluateRunRecovery({
      record: makeRecord(config, { phase: 'spawning', child: null }),
      lease: makeLease(config),
      stale: true,
      childAlive: false,
    });
    expect(decision.action).toBe('refuse');
    expect(decision.reason).toMatch(/spawning/);
    expect(decision.reason).toMatch(/ambiguous/);
  });

  test('only a setup-phase record without a child is unambiguous', () => {
    const config = tempConfig();
    const lease = makeLease(config);
    const setup = evaluateRunRecovery({
      record: makeRecord(config, {
        phase: 'setup',
        child: null,
        environmentGeneration: GENERATION,
      }),
      lease,
      stale: true,
      childAlive: false,
      environmentGeneration: GENERATION,
    });
    expect(setup.action).toBe('recover');
    expect(setup.databaseName).toBe(DATABASE_NAME);

    for (const phase of ['spawning', 'cleanup'] as const) {
      const decision = evaluateRunRecovery({
        record: makeRecord(config, { phase, child: null }),
        lease,
        stale: true,
        childAlive: false,
      });
      expect(decision.action).toBe('refuse');
      expect(decision.reason).toMatch(/ambiguous/);
    }

    expect(() =>
      evaluateRunRecovery({
        record: makeRecord(config, { phase: 'child', child: null }),
        lease,
        stale: true,
        childAlive: false,
      }),
    ).toThrow(/phase "child" requires a recorded child identity/);

    for (const phase of ['child', 'cleanup'] as const) {
      const deadChild = evaluateRunRecovery({
        record: makeRecord(config, {
          phase,
          child: { pid: 4242, startTime: 'child-start' },
          environmentGeneration: GENERATION,
          invocationMarker: MARKER,
        }),
        lease,
        stale: true,
        childAlive: false,
        environmentGeneration: GENERATION,
      });
      expect(deadChild.action).toBe('recover');
      expect(deadChild.databaseName).toBe(DATABASE_NAME);
    }
  });

  test('requires matching generation for setup records with a databaseName', () => {
    const config = tempConfig();
    const lease = makeLease(config);
    const missing = evaluateRunRecovery({
      record: makeRecord(config, {
        phase: 'setup',
        child: null,
        databaseName: DATABASE_NAME,
      }),
      lease,
      stale: true,
      childAlive: false,
      environmentGeneration: GENERATION,
    });
    expect(missing.action).toBe('refuse');
    expect(missing.reason).toMatch(/environment generation/);

    const mismatched = evaluateRunRecovery({
      record: makeRecord(config, {
        phase: 'setup',
        child: null,
        databaseName: DATABASE_NAME,
        environmentGeneration: GENERATION,
      }),
      lease,
      stale: true,
      childAlive: false,
      environmentGeneration: 'generation-b',
    });
    expect(mismatched.action).toBe('refuse');
    expect(mismatched.reason).toMatch(/generation mismatch/);

    const matched = evaluateRunRecovery({
      record: makeRecord(config, {
        phase: 'setup',
        child: null,
        databaseName: DATABASE_NAME,
        environmentGeneration: GENERATION,
      }),
      lease,
      stale: true,
      childAlive: false,
      environmentGeneration: GENERATION,
    });
    expect(matched.action).toBe('recover');

    const noDatabase = evaluateRunRecovery({
      record: makeRecord(config, {
        phase: 'setup',
        child: null,
        databaseName: null,
      }),
      lease,
      stale: true,
      childAlive: false,
    });
    expect(noDatabase.action).toBe('recover');
  });

  test('requires generation and invocation marker for non-setup records of every mode', () => {
    const config = tempConfig();
    const lease = makeLease(config);
    const base = {
      phase: 'child' as const,
      child: { pid: 4242, startTime: 'child-start' },
    };
    const missingGeneration = evaluateRunRecovery({
      record: makeRecord(config, { ...base, invocationMarker: MARKER }),
      lease,
      stale: true,
      childAlive: false,
      environmentGeneration: GENERATION,
    });
    expect(missingGeneration.action).toBe('refuse');
    expect(missingGeneration.reason).toMatch(/environment generation/);

    const missingMarker = evaluateRunRecovery({
      record: makeRecord(config, {
        ...base,
        environmentGeneration: GENERATION,
      }),
      lease,
      stale: true,
      childAlive: false,
      environmentGeneration: GENERATION,
    });
    expect(missingMarker.action).toBe('refuse');
    expect(missingMarker.reason).toMatch(/invocation marker/);

    const mismatched = evaluateRunRecovery({
      record: makeRecord(config, {
        ...base,
        environmentGeneration: GENERATION,
        invocationMarker: MARKER,
      }),
      lease,
      stale: true,
      childAlive: false,
      environmentGeneration: 'generation-b',
    });
    expect(mismatched.action).toBe('refuse');
    expect(mismatched.reason).toMatch(/generation mismatch/);

    const unavailable = evaluateRunRecovery({
      record: makeRecord(config, {
        ...base,
        environmentGeneration: GENERATION,
        invocationMarker: MARKER,
      }),
      lease,
      stale: true,
      childAlive: false,
      environmentGenerationError: 'current environment metadata is missing',
    });
    expect(unavailable.action).toBe('refuse');
    expect(unavailable.reason).toMatch(/environment metadata is missing/);
  });

  test('a stale lease with a mismatched record token refuses', () => {
    const config = tempConfig();
    const decision = evaluateRunRecovery({
      record: makeRecord(config, { leaseToken: 'other-token' }),
      lease: makeLease(config),
      stale: true,
      childAlive: false,
    });
    expect(decision.action).toBe('refuse');
    expect(decision.reason).toMatch(/lease token/);
  });

  test('an orphan record without a lease recovers only when no child lives', () => {
    const config = tempConfig();
    const record = makeRecord(config, {
      phase: 'setup',
      databaseName: null,
    });
    expect(
      evaluateRunRecovery({
        record,
        lease: null,
        stale: false,
        childAlive: false,
      }),
    ).toMatchObject({ action: 'recover' });

    const live = evaluateRunRecovery({
      record: makeRecord(config, {
        phase: 'child',
        child: { pid: 4242, startTime: 'child-start' },
      }),
      lease: null,
      stale: false,
      childAlive: true,
    });
    expect(live.action).toBe('refuse');
    expect(live.childPid).toBe(4242);
  });

  test('a spawning record with a recorded dead child is recoverable', () => {
    const config = tempConfig();
    const decision = evaluateRunRecovery({
      record: makeRecord(config, {
        phase: 'spawning',
        child: { pid: 4242, startTime: 'child-start' },
        environmentGeneration: GENERATION,
        invocationMarker: MARKER,
      }),
      lease: makeLease(config),
      stale: true,
      childAlive: false,
      environmentGeneration: GENERATION,
    });
    expect(decision.action).toBe('recover');
  });

  test('a malformed record passed to the decision helper throws', () => {
    const config = tempConfig();
    expect(() =>
      evaluateRunRecovery({
        record: { ...makeRecord(config), extra: true } as unknown as RunRecord,
        lease: makeLease(config),
        stale: true,
        childAlive: false,
      }),
    ).toThrow(TestEnvError);
  });
});

describe('recoverStaleRunnerRun', () => {
  test('returns none for an active lease and leaves files untouched', async () => {
    const config = tempConfig();
    const lease = acquireLease(config, 'test-runner');
    const record = makeRecord(config, { leaseToken: lease.token });
    writeRunRecord(config, record);

    try {
      const decision = await recoverStaleRunnerRun(config, TEMPLATE_URL);
      expect(decision.action).toBe('none');
      expect(readLease(config)?.token).toBe(lease.token);
      expect(readRunRecord(config)).toEqual(record);
    } finally {
      releaseLease(lease);
    }
  });

  test('refuses a live recorded child with actionable identity and keeps files', async () => {
    const config = tempConfig();
    const lease = writeStaleLease(config);
    const owner = currentProcessIdentity();
    const record = makeRecord(config, {
      leaseToken: lease.token,
      phase: 'child',
      child: { pid: owner.pid, startTime: owner.startTime },
    });
    writeRunRecord(config, record);

    let thrown: unknown;
    try {
      await recoverStaleRunnerRun(config, TEMPLATE_URL);
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toBeInstanceOf(TestEnvError);
    const message = (thrown as Error).message;
    expect(message).toMatch(/live child|still alive/);
    expect(message).toContain(`pid ${owner.pid}`);
    expect(message).toContain('start time');
    expect(message).toContain(runRecordPath(config));
    expect(message).toMatch(/stop the verified process|wait for it to exit/);
    expect(message).not.toContain('super-secret-password');
    expect(readLease(config)).toEqual(lease);
    expect(readRunRecord(config)).toEqual(record);
  });

  test('refuses a spawning record without child identity and keeps files', async () => {
    const config = tempConfig();
    const lease = writeStaleLease(config);
    const record = makeRecord(config, {
      leaseToken: lease.token,
      phase: 'spawning',
      child: null,
    });
    writeRunRecord(config, record);

    await expect(recoverStaleRunnerRun(config, TEMPLATE_URL)).rejects.toThrow(
      /ambiguous/,
    );
    expect(readLease(config)).toEqual(lease);
    expect(readRunRecord(config)).toEqual(record);
  });

  test('refuses a record token mismatch and keeps files', async () => {
    const config = tempConfig();
    const lease = writeStaleLease(config);
    const record = makeRecord(config, {
      leaseToken: 'different-token',
      phase: 'cleanup',
    });
    writeRunRecord(config, record);

    let thrown: unknown;
    try {
      await recoverStaleRunnerRun(config, TEMPLATE_URL);
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toBeInstanceOf(TestEnvError);
    const message = (thrown as Error).message;
    expect(message).toMatch(/lease token/);
    expect(message).toContain(runRecordPath(config));
    expect(message).toMatch(/Files were left unchanged/);
    expect(message).not.toContain('super-secret-password');
    expect(readLease(config)).toEqual(lease);
    expect(readRunRecord(config)).toEqual(record);
  });

  test('refuses malformed record files with identity and keeps files', async () => {
    const config = tempConfig();
    const lease = writeStaleLease(config);
    const path = runRecordPath(config);
    mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
    writeFileSync(path, '{ broken');

    let thrown: unknown;
    try {
      await recoverStaleRunnerRun(config, TEMPLATE_URL);
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toBeInstanceOf(TestEnvError);
    const message = (thrown as Error).message;
    expect(message).toMatch(/malformed/);
    expect(message).toContain(`pid ${lease.pid}`);
    expect(message).toContain('start time');
    expect(message).toContain(path);
    expect(message).not.toContain('super-secret-password');
    expect(readLease(config)).toEqual(lease);
    expect(readFileSync(path, 'utf8')).toBe('{ broken');
  });

  test('a drop failure leaves the stale lease and run record intact', async () => {
    const config = tempConfig();
    const lease = writeStaleLease(config);
    const record = makeRecord(config, {
      leaseToken: lease.token,
      phase: 'setup',
      environmentGeneration: GENERATION,
    });
    writeRunRecord(config, record);

    await expect(
      recoverStaleRunnerRun(config, 'not-a-postgres-url', {
        environmentGeneration: GENERATION,
      }),
    ).rejects.toThrow(/failed to drop recorded database/);

    expect(readLease(config)).toEqual(lease);
    expect(readRunRecord(config)).toEqual(record);
  });

  test('recovers a stale record with no database without touching SQL', async () => {
    const config = tempConfig();
    const lease = writeStaleLease(config);
    const record = makeRecord(config, {
      leaseToken: lease.token,
      phase: 'setup',
      databaseName: null,
    });
    writeRunRecord(config, record);

    const decision = await recoverStaleRunnerRun(config, TEMPLATE_URL);
    expect(decision.action).toBe('recover');
    expect(readRunRecord(config)).toBeNull();
    expect(readLease(config)).toBeNull();
  });

  test('clears a stale lease that has no run record', async () => {
    const config = tempConfig();
    writeStaleLease(config);

    const decision = await recoverStaleRunnerRun(config, TEMPLATE_URL);
    expect(decision.action).toBe('recover');
    expect(readLease(config)).toBeNull();
    expect(readRunRecord(config)).toBeNull();
  });

  test('clears an orphan run record that has no lease and no database', async () => {
    const config = tempConfig();
    const record = makeRecord(config, {
      phase: 'setup',
      databaseName: null,
    });
    writeRunRecord(config, record);

    const decision = await recoverStaleRunnerRun(config, TEMPLATE_URL);
    expect(decision.action).toBe('recover');
    expect(readRunRecord(config)).toBeNull();
    expect(readLease(config)).toBeNull();
  });

  test('refuses an orphan record with a live recorded child and keeps files', async () => {
    const config = tempConfig();
    const record = makeRecord(config, {
      phase: 'child',
      child: { pid: 4242, startTime: 'child-start' },
      databaseName: DATABASE_NAME,
      environmentGeneration: GENERATION,
      invocationMarker: MARKER,
    });
    writeRunRecord(config, record);

    await expect(
      recoverStaleRunnerRun(config, 'not-a-postgres-url', {
        isAlive: () => true,
        environmentGeneration: GENERATION,
        findInvocationProcesses: () => [],
      }),
    ).rejects.toThrow(/still alive|live child/);

    expect(readRunRecord(config)).toEqual(record);
    expect(readLease(config)).toBeNull();
  });

  test('refuses an orphan record with a surviving owned descendant', async () => {
    const config = tempConfig();
    const record = makeRecord(config, {
      phase: 'child',
      child: { pid: 4242, startTime: 'child-start' },
      databaseName: DATABASE_NAME,
      environmentGeneration: GENERATION,
      invocationMarker: MARKER,
    });
    writeRunRecord(config, record);

    let thrown: unknown;
    try {
      await recoverStaleRunnerRun(config, 'not-a-postgres-url', {
        isAlive: () => false,
        environmentGeneration: GENERATION,
        findInvocationProcesses: () => [8123, 8123],
      });
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toBeInstanceOf(TestEnvError);
    const message = (thrown as Error).message;
    expect(message).toMatch(/descendant/i);
    expect(message).toContain('8123');
    expect(message).not.toMatch(/failed to drop/);
    expect(readRunRecord(config)).toEqual(record);
    expect(readLease(config)).toBeNull();
  });

  test('refuses an orphan record whose generation differs from current state', async () => {
    const config = tempConfig();
    const record = makeRecord(config, {
      phase: 'child',
      child: { pid: 4242, startTime: 'child-start' },
      databaseName: DATABASE_NAME,
      environmentGeneration: GENERATION,
      invocationMarker: MARKER,
    });
    writeRunRecord(config, record);

    await expect(
      recoverStaleRunnerRun(config, 'not-a-postgres-url', {
        isAlive: () => false,
        environmentGeneration: 'generation-b',
        findInvocationProcesses: () => [],
      }),
    ).rejects.toThrow(/generation mismatch/);

    expect(readRunRecord(config)).toEqual(record);
    expect(readLease(config)).toBeNull();
  });

  test('refuses non-E2E non-setup records missing generation or marker without dropping', async () => {
    const config = tempConfig();
    const lease = writeStaleLease(config);
    const missingGeneration = makeRecord(config, {
      leaseToken: lease.token,
      phase: 'child',
      child: { pid: 4242, startTime: 'child-start' },
      invocationMarker: MARKER,
    });
    writeRunRecord(config, missingGeneration);

    await expect(
      recoverStaleRunnerRun(config, 'not-a-postgres-url', {
        isAlive: () => false,
        environmentGeneration: GENERATION,
      }),
    ).rejects.toThrow(/environment generation/);
    expect(readLease(config)).toEqual(lease);
    expect(readRunRecord(config)).toEqual(missingGeneration);

    const missingMarker = makeRecord(config, {
      leaseToken: lease.token,
      phase: 'child',
      child: { pid: 4242, startTime: 'child-start' },
      environmentGeneration: GENERATION,
    });
    writeRunRecord(config, missingMarker);

    await expect(
      recoverStaleRunnerRun(config, 'not-a-postgres-url', {
        isAlive: () => false,
        environmentGeneration: GENERATION,
      }),
    ).rejects.toThrow(/invocation marker/);
    expect(readLease(config)).toEqual(lease);
    expect(readRunRecord(config)).toEqual(missingMarker);
  });

  test('a stale lease blocks a new lease acquisition until recovery clears it', async () => {
    const config = tempConfig();
    writeStaleLease(config, { token: 'stale-block-token' });

    expect(getLeaseState(config).status).toBe('stale');
    expect(() => acquireLease(config, 'new-runner')).toThrow(TestEnvError);
    expect(readLease(config)?.token).toBe('stale-block-token');

    await recoverStaleRunnerRun(config, TEMPLATE_URL);
    const acquired = acquireLease(config, 'new-runner');
    try {
      expect(readLease(config)?.token).toBe(acquired.token);
    } finally {
      releaseLease(acquired);
    }
  });
});
