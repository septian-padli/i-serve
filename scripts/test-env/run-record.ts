import { randomBytes } from 'node:crypto';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { SQL } from 'bun';
import { redactSecrets } from './config';
import { withFileLock } from './flock';
import {
  clearStaleLeaseIfToken,
  getLeaseState,
  isProcessAlive,
} from './locking';
import { ensureStateRoot } from './metadata';
import {
  TEST_ENV_SCHEMA_VERSION,
  TEST_ENV_SLOTS,
  TestEnvError,
  type LeaseRecord,
  type LeaseState,
  type ProcessIdentity,
  type SlotId,
  type TestEnvConfig,
} from './types';

const PRIVATE_DIR_MODE = 0o700;
const PRIVATE_FILE_MODE = 0o600;
const RUN_MODES = ['unit', 'integration', 'e2e'] as const;
const RUN_PHASES = ['setup', 'spawning', 'child', 'cleanup'] as const;
const RUN_RECORD_KEYS = [
  'schemaVersion',
  'slot',
  'leaseToken',
  'runToken',
  'mode',
  'phase',
  'databaseName',
  'child',
  'createdAt',
  'updatedAt',
] as const;
const CHILD_KEYS = ['pid', 'startTime'] as const;

export const RUN_DATABASE_NAME_PATTERN =
  /^iserve_(?:qa_(?:unit|integration)|e2e)_[a-z0-9]+_test$/;

export type RunMode = (typeof RUN_MODES)[number];
export type RunPhase = (typeof RUN_PHASES)[number];

export interface RunChild {
  pid: number;
  startTime: string;
}

export interface RunRecord {
  schemaVersion: typeof TEST_ENV_SCHEMA_VERSION;
  slot: SlotId;
  leaseToken: string;
  runToken: string;
  mode: RunMode;
  phase: RunPhase;
  databaseName: string | null;
  child: RunChild | null;
  createdAt: string;
  updatedAt: string;
}

export interface RunRecoveryInput {
  record: RunRecord | null;
  lease: LeaseRecord | null;
  stale: boolean;
  childAlive: boolean;
}

export interface RunRecoveryDecision {
  action: 'none' | 'recover' | 'refuse';
  reason: string;
  databaseName?: string;
  childPid?: number;
}

export interface RunRecordInspection {
  record: RunRecord | null;
  malformed: boolean;
  error?: string;
  childAlive: boolean;
  issues: string[];
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function rejectUnknownKeys(
  record: Record<string, unknown>,
  allowed: readonly string[],
  fail: (message: string) => never,
): void {
  const unknown = Object.keys(record).filter((key) => !allowed.includes(key));
  if (unknown.length > 0) fail(`unexpected keys: ${unknown.join(', ')}`);
}

function requireNonEmptyString(
  record: Record<string, unknown>,
  key: string,
  fail: (message: string) => never,
): string {
  const value = record[key];
  if (typeof value !== 'string' || value.trim() === '') {
    fail(`${key} must be a non-empty string`);
  }
  return value as string;
}

function requireTimestamp(
  record: Record<string, unknown>,
  key: string,
  fail: (message: string) => never,
): string {
  const value = requireNonEmptyString(record, key, fail);
  if (Number.isNaN(Date.parse(value))) {
    fail(`${key} must be an ISO timestamp`);
  }
  return value;
}

export function isValidRunDatabaseName(value: string): boolean {
  return RUN_DATABASE_NAME_PATTERN.test(value);
}

export function validateRunRecord(
  value: unknown,
  source = 'run record',
): RunRecord {
  const label = source.startsWith('run record')
    ? source
    : `run record ${source}`;
  const fail = (message: string): never => {
    throw new TestEnvError(`Invalid ${label}: ${message}`);
  };
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    fail('expected an object');
  }
  const record = value as Record<string, unknown>;
  rejectUnknownKeys(record, RUN_RECORD_KEYS, fail);
  if (record.schemaVersion !== TEST_ENV_SCHEMA_VERSION) {
    fail(`schemaVersion must be ${TEST_ENV_SCHEMA_VERSION}`);
  }
  const slot = TEST_ENV_SLOTS.find((candidate) => candidate === record.slot);
  if (!slot) {
    fail(`slot must be one of: ${TEST_ENV_SLOTS.join(', ')}`);
  }
  const leaseToken = requireNonEmptyString(record, 'leaseToken', fail);
  const runToken = requireNonEmptyString(record, 'runToken', fail);
  if (!RUN_MODES.includes(record.mode as RunMode)) {
    fail(`mode must be one of: ${RUN_MODES.join(', ')}`);
  }
  if (!RUN_PHASES.includes(record.phase as RunPhase)) {
    fail(`phase must be one of: ${RUN_PHASES.join(', ')}`);
  }
  let databaseName: string | null = null;
  const rawDatabaseName = record.databaseName;
  if (rawDatabaseName !== null) {
    if (typeof rawDatabaseName === 'string') {
      if (!isValidRunDatabaseName(rawDatabaseName)) {
        fail(
          'databaseName must be an isolated test database name (iserve_qa_<unit|integration>_<id>_test or iserve_e2e_<id>_test) or null',
        );
      }
      databaseName = rawDatabaseName;
    } else {
      fail('databaseName must be a string or null');
    }
  }
  let child: RunChild | null = null;
  const rawChild = record.child;
  if (rawChild !== null) {
    if (
      typeof rawChild !== 'object' ||
      rawChild === null ||
      Array.isArray(rawChild)
    ) {
      fail('child must be an object or null');
    }
    const childRecord = rawChild as Record<string, unknown>;
    rejectUnknownKeys(childRecord, CHILD_KEYS, fail);
    const rawPid = childRecord.pid;
    if (
      typeof rawPid !== 'number' ||
      !Number.isInteger(rawPid) ||
      rawPid <= 0
    ) {
      fail('child.pid must be a positive integer');
    }
    const rawStartTime = childRecord.startTime;
    if (typeof rawStartTime !== 'string') {
      fail('child.startTime must be a string');
    }
    child = { pid: rawPid as number, startTime: rawStartTime as string };
  }
  if (record.phase === 'child' && child === null) {
    fail('phase "child" requires a recorded child identity');
  }
  const createdAt = requireTimestamp(record, 'createdAt', fail);
  const updatedAt = requireTimestamp(record, 'updatedAt', fail);
  return {
    schemaVersion: TEST_ENV_SCHEMA_VERSION,
    slot: slot as SlotId,
    leaseToken,
    runToken,
    mode: record.mode as RunMode,
    phase: record.phase as RunPhase,
    databaseName,
    child,
    createdAt,
    updatedAt,
  };
}

export function runRecordPath(config: TestEnvConfig): string {
  return join(config.stateRoot, 'runs', `${config.slot}.json`);
}

export function runRecordGuardPath(config: TestEnvConfig): string {
  return join(config.stateRoot, 'runs', `${config.slot}.guard`);
}

export function readRunRecord(config: TestEnvConfig): RunRecord | null {
  const path = runRecordPath(config);
  if (!existsSync(path)) return null;
  let text: string;
  try {
    text = readFileSync(path, 'utf8');
  } catch (error) {
    throw new TestEnvError(
      `Cannot read run record ${path}: ${errorMessage(error)}`,
    );
  }
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new TestEnvError(`Malformed JSON in run record ${path}`);
  }
  const record = validateRunRecord(value, path);
  if (record.slot !== config.slot) {
    throw new TestEnvError(
      `Invalid run record ${path}: slot ${record.slot} does not match configured slot ${config.slot}`,
    );
  }
  return record;
}

export function writeRunRecord(config: TestEnvConfig, record: RunRecord): void {
  const path = runRecordPath(config);
  const validated = validateRunRecord(record, path);
  if (validated.slot !== config.slot) {
    throw new TestEnvError(
      `Invalid run record ${path}: slot ${validated.slot} does not match configured slot ${config.slot}`,
    );
  }
  ensureStateRoot(config);
  const directory = join(config.stateRoot, 'runs');
  try {
    mkdirSync(directory, { recursive: true, mode: PRIVATE_DIR_MODE });
    chmodSync(directory, PRIVATE_DIR_MODE);
  } catch (error) {
    throw new TestEnvError(
      `Cannot prepare run record directory ${directory}: ${errorMessage(error)}`,
    );
  }
  withFileLock(runRecordGuardPath(config), () => {
    const temporary = `${path}.tmp-${process.pid}-${randomBytes(6).toString('hex')}`;
    try {
      writeFileSync(temporary, `${JSON.stringify(validated, null, 2)}\n`, {
        flag: 'wx',
        mode: PRIVATE_FILE_MODE,
      });
      chmodSync(temporary, PRIVATE_FILE_MODE);
      renameSync(temporary, path);
    } catch (error) {
      try {
        rmSync(temporary, { force: true });
      } catch {
        // Preserve the write failure.
      }
      throw new TestEnvError(
        `Cannot write run record ${path}: ${errorMessage(error)}`,
      );
    }
  });
}

export function clearRunRecord(
  config: TestEnvConfig,
  expectedLeaseToken?: string,
): boolean {
  ensureStateRoot(config);
  return withFileLock(runRecordGuardPath(config), () => {
    const path = runRecordPath(config);
    if (!existsSync(path)) return false;
    const record = readRunRecord(config);
    if (record === null) return false;
    if (
      expectedLeaseToken !== undefined &&
      record.leaseToken !== expectedLeaseToken
    ) {
      return false;
    }
    try {
      unlinkSync(path);
      return true;
    } catch (error) {
      if (
        typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        String(error.code) === 'ENOENT'
      ) {
        return false;
      }
      throw new TestEnvError(
        `Cannot clear run record ${path}: ${errorMessage(error)}`,
      );
    }
  });
}

function decisionFor(
  action: RunRecoveryDecision['action'],
  reason: string,
  record: RunRecord | null,
  childPid?: number,
): RunRecoveryDecision {
  const decision: RunRecoveryDecision = { action, reason };
  if (record?.databaseName) decision.databaseName = record.databaseName;
  if (childPid !== undefined) decision.childPid = childPid;
  return decision;
}

function refuse(
  reason: string,
  record: RunRecord | null,
  childPid?: number,
): RunRecoveryDecision {
  return decisionFor('refuse', reason, record, childPid);
}

export function evaluateRunRecovery(
  input: RunRecoveryInput,
): RunRecoveryDecision {
  const { lease, stale, childAlive } = input;

  if (lease !== null && !stale) {
    return decisionFor(
      'none',
      `lease owner pid ${lease.pid} is still alive`,
      input.record,
    );
  }
  const record = input.record === null ? null : validateRunRecord(input.record);

  if (record !== null && lease !== null) {
    if (record.slot !== lease.slot) {
      return refuse(
        `run record slot ${record.slot} does not match lease slot ${lease.slot}`,
        record,
      );
    }
    if (record.leaseToken !== lease.token) {
      return refuse(
        'run record lease token does not match the stale lease token',
        record,
      );
    }
  }

  if (record === null) {
    if (lease === null) {
      return decisionFor('none', 'no lease or run record exists', null);
    }
    return decisionFor(
      'recover',
      `stale lease owner pid ${lease.pid} has no run record; only the lease needs clearing`,
      null,
    );
  }

  if (childAlive) {
    const childPid = record.child?.pid;
    return refuse(
      childPid === undefined
        ? 'a child process is reported alive for the run record'
        : `recorded child process pid ${childPid} is still alive`,
      record,
      childPid,
    );
  }

  if (record.child === null && record.phase !== 'setup') {
    return refuse(
      `run record is in ${record.phase} phase without a recorded child identity; process ownership is ambiguous`,
      record,
    );
  }

  const leaseText =
    lease === null
      ? 'with no lease'
      : `with stale lease owner pid ${lease.pid}`;
  return decisionFor(
    'recover',
    `recorded ${record.phase} run ${leaseText} has no live child`,
    record,
  );
}

function redactMessage(message: string, templateUrl: string): string {
  const values: Record<string, string | undefined> = {};
  try {
    const url = new URL(templateUrl);
    if (url.username !== '') {
      values.username = url.username;
      try {
        const decoded = decodeURIComponent(url.username);
        if (decoded !== url.username) values.decodedUsername = decoded;
      } catch {
        // Keep the encoded value only.
      }
    }
    if (url.password !== '') {
      values.password = url.password;
      try {
        const decoded = decodeURIComponent(url.password);
        if (decoded !== url.password) values.decodedPassword = decoded;
      } catch {
        // Keep the encoded value only.
      }
    }
  } catch {
    // The URL itself will be rejected elsewhere without being echoed.
  }
  const redacted = redactSecrets(message, values);
  return redacted.replace(/(postgres(?:ql)?:\/\/)[^@\s]*@/gi, '$1***:***@');
}

function recoveryRefusalError(
  config: TestEnvConfig,
  state: LeaseState,
  record: RunRecord | null,
  reason: string,
): TestEnvError {
  const lease = state.status === 'stale' ? state.lease : null;
  const path = runRecordPath(config);
  const pid = lease?.pid ?? record?.child?.pid;
  const startTime = lease?.startTime ?? record?.child?.startTime;
  const details: string[] = [];
  if (lease !== null) {
    details.push(
      `stale lease from pid ${lease.pid} (start time ${lease.startTime || 'unknown'}, purpose "${lease.purpose}", acquired ${lease.acquiredAt})`,
    );
  } else {
    details.push('no stale lease was present');
  }
  if (record?.child) {
    details.push(
      `recorded child pid ${record.child.pid} (start time ${record.child.startTime || 'unknown'})`,
    );
  }
  if (record !== null) {
    details.push(
      `run record phase ${record.phase}${record.databaseName ? `, database "${record.databaseName}"` : ''}`,
    );
  }
  return new TestEnvError(
    `Refusing to recover stale test runner state for slot ${config.slot}: ${reason}. Owner identity: pid ${pid ?? 'unknown'}, start time ${startTime || 'unknown'}${details.length > 0 ? ` (${details.join('; ')})` : ''}. Run record: ${path}. Files were left unchanged. Verify the recorded process identity, stop the verified process if it is still alive, or wait for it to exit; clear the stale lease and run record explicitly only after proving the process is gone.`,
  );
}

function databaseUrlForMaintenance(templateUrl: string): string {
  let url: URL;
  try {
    url = new URL(templateUrl);
  } catch {
    throw new Error('template database URL is not a valid URL');
  }
  if (url.protocol !== 'postgres:' && url.protocol !== 'postgresql:') {
    throw new Error('template database URL must use postgres or postgresql');
  }
  url.pathname = '/postgres';
  return url.toString();
}

async function dropRecordedRunDatabase(
  templateUrl: string,
  databaseName: string,
): Promise<void> {
  if (!isValidRunDatabaseName(databaseName)) {
    throw new Error(
      `refusing to drop unsafe recorded database identifier "${databaseName}"`,
    );
  }
  const maintenanceUrl = databaseUrlForMaintenance(templateUrl);
  let admin: SQL | null = null;
  try {
    admin = new SQL(maintenanceUrl, { max: 1 });
    const rows = await admin`SELECT current_database() AS database`;
    const current = (rows[0] as { database?: unknown } | undefined)?.database;
    if (current !== 'postgres') {
      throw new Error(
        `maintenance connection is database ${JSON.stringify(current)}, expected "postgres"`,
      );
    }
    try {
      await admin.unsafe(
        `DROP DATABASE IF EXISTS "${databaseName}" WITH (FORCE)`,
      );
    } catch (forceError) {
      try {
        await admin.unsafe(`DROP DATABASE IF EXISTS "${databaseName}"`);
      } catch (fallbackError) {
        throw new Error(
          `DROP DATABASE "${databaseName}" failed with FORCE (${errorMessage(forceError)}) and without FORCE (${errorMessage(fallbackError)})`,
        );
      }
    }
  } finally {
    if (admin !== null) await admin.close().catch(() => {});
  }
}

export async function recoverStaleRunnerRun(
  config: TestEnvConfig,
  templateUrl: string,
  isAlive: (identity: ProcessIdentity) => boolean = isProcessAlive,
): Promise<RunRecoveryDecision> {
  let state: LeaseState;
  try {
    state = getLeaseState(config);
  } catch (error) {
    throw new TestEnvError(
      `Cannot recover test runner state for slot ${config.slot}: lease state is unreadable (${redactMessage(errorMessage(error), templateUrl)}). Run record ${runRecordPath(config)} was not examined or changed.`,
    );
  }
  if (state.status === 'active') {
    return {
      action: 'none',
      reason: `lease owner pid ${state.lease.pid} is still alive`,
    };
  }

  let record: RunRecord | null;
  try {
    record = readRunRecord(config);
  } catch (error) {
    throw recoveryRefusalError(
      config,
      state,
      null,
      `run record is malformed or unreadable (${errorMessage(error)})`,
    );
  }

  const childAlive =
    record === null || record.child === null
      ? false
      : isAlive({
          pid: record.child.pid,
          startTime: record.child.startTime,
        });
  const decision = evaluateRunRecovery({
    record,
    lease: state.status === 'stale' ? state.lease : null,
    stale: state.status === 'stale',
    childAlive,
  });
  if (decision.action === 'none') return decision;
  if (decision.action === 'refuse') {
    throw recoveryRefusalError(config, state, record, decision.reason);
  }

  const path = runRecordPath(config);
  const staleLease = state.status === 'stale' ? state.lease : null;
  const ownerPid = staleLease?.pid ?? record?.child?.pid;
  const ownerStart = staleLease?.startTime ?? record?.child?.startTime;
  if (decision.databaseName !== undefined) {
    try {
      await dropRecordedRunDatabase(templateUrl, decision.databaseName);
    } catch (error) {
      throw new TestEnvError(
        `Cannot recover stale test runner state for slot ${config.slot}: failed to drop recorded database "${decision.databaseName}": ${redactMessage(errorMessage(error), templateUrl)}. Owner identity: pid ${ownerPid ?? 'unknown'}, start time ${ownerStart || 'unknown'}. Run record ${path} and stale lease were left intact; resolve the database failure and rerun recovery, or clear them explicitly only after verifying the recorded process is gone.`,
      );
    }
  }

  if (record !== null) {
    let cleared = false;
    try {
      cleared = clearRunRecord(config, record.leaseToken);
    } catch (error) {
      throw new TestEnvError(
        `Recovered recorded database state for slot ${config.slot}, but failed to clear run record ${path}: ${redactMessage(errorMessage(error), templateUrl)}. Owner identity: pid ${ownerPid ?? 'unknown'}, start time ${ownerStart || 'unknown'}. Stale lease was left intact; inspect and retry recovery.`,
      );
    }
    if (!cleared) {
      let current: RunRecord | null = null;
      let currentError: unknown;
      try {
        current = readRunRecord(config);
      } catch (error) {
        currentError = error;
      }
      if (currentError === undefined && current !== null) {
        throw new TestEnvError(
          `Recovered recorded database state for slot ${config.slot}, but run record ${path} changed while recovering. Current record and stale lease were left intact; verify no newer runner owns the slot before retrying.`,
        );
      }
      if (currentError !== undefined) {
        throw new TestEnvError(
          `Recovered recorded database state for slot ${config.slot}, but run record ${path} became unreadable while clearing (${redactMessage(errorMessage(currentError), templateUrl)}). Stale lease was left intact; inspect and retry recovery.`,
        );
      }
    }
  }

  if (staleLease !== null) {
    let cleared = false;
    try {
      cleared = clearStaleLeaseIfToken(config, staleLease.token);
    } catch (error) {
      throw new TestEnvError(
        `Recovered test runner state for slot ${config.slot}, but failed to clear stale lease for pid ${staleLease.pid} (start time ${staleLease.startTime || 'unknown'}): ${redactMessage(errorMessage(error), templateUrl)}. Retry recovery or clear the stale lease explicitly only after verifying that process is gone.`,
      );
    }
    if (!cleared) {
      let current: LeaseState | null = null;
      try {
        current = getLeaseState(config);
      } catch {
        current = null;
      }
      if (
        current?.status === 'stale' &&
        current.lease.token === staleLease.token
      ) {
        throw new TestEnvError(
          `Recovered test runner state for slot ${config.slot}, but failed to clear stale lease for pid ${staleLease.pid} (start time ${staleLease.startTime || 'unknown'}). Retry recovery or clear the stale lease explicitly only after verifying that process is gone.`,
        );
      }
    }
  }

  return decision;
}

export function inspectRunRecord(
  config: TestEnvConfig,
  leaseStatus: 'none' | 'active' | 'stale',
  isAlive: (identity: ProcessIdentity) => boolean = isProcessAlive,
): RunRecordInspection {
  const path = runRecordPath(config);
  let record: RunRecord | null;
  try {
    record = readRunRecord(config);
  } catch (error) {
    const message = errorMessage(error);
    return {
      record: null,
      malformed: true,
      error: message,
      childAlive: false,
      issues: [
        `run record at ${path} is malformed (${message}); recovery is blocked until it is repaired or explicitly cleared after verifying no recorded process is alive`,
      ],
    };
  }
  if (record === null) {
    return { record: null, malformed: false, childAlive: false, issues: [] };
  }
  const childAlive =
    record.child !== null &&
    isAlive({ pid: record.child.pid, startTime: record.child.startTime });
  const issues: string[] = [];
  if (leaseStatus !== 'active') {
    if (childAlive && record.child !== null) {
      issues.push(
        `stale run record has a live orphan child pid ${record.child.pid} (start time ${record.child.startTime || 'unknown'}, phase ${record.phase}, database ${record.databaseName ?? 'none'}); stop that verified process or wait before recovery (record ${path})`,
      );
    }
    if (leaseStatus === 'stale') {
      issues.push(
        `stale run record at ${path} (phase ${record.phase}, database ${record.databaseName ?? 'none'}) accompanies a stale lease; mutating commands refuse until runner recovery or verified explicit cleanup`,
      );
    } else {
      issues.push(
        `orphan run record at ${path} (phase ${record.phase}, database ${record.databaseName ?? 'none'}) has no lease; runner recovery is required`,
      );
    }
  }
  return {
    record,
    malformed: false,
    childAlive,
    issues,
  };
}
