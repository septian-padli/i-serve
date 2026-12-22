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
import { isTcpPortOpen, probeManagedPorts } from './ports';
import { withFileLock } from './flock';
import {
  clearStaleLeaseIfToken,
  getLeaseState,
  isProcessAlive,
} from './locking';
import { ensureStateRoot, tryReadMetadata } from './metadata';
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
  'managedPorts',
  'environmentGeneration',
  'createdAt',
  'updatedAt',
] as const;
const CHILD_KEYS = ['pid', 'startTime'] as const;
const MANAGED_PORT_KEYS = ['app', 'realtime'] as const;

export const RUN_DATABASE_NAME_PATTERN =
  /^iserve_(?:qa_(?:unit|integration)|e2e)_[a-z0-9]+_test$/;

export type RunMode = (typeof RUN_MODES)[number];
export type RunPhase = (typeof RUN_PHASES)[number];

export interface RunChild {
  pid: number;
  startTime: string;
}

export interface RunManagedPorts {
  app: number;
  realtime: number;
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
  /**
   * Managed E2E application and realtime ports persisted before Playwright is
   * spawned. Playwright-owned descendants cannot be known before launch, so
   * these ports only block unsafe cleanup when still open; they never identify
   * or authorize killing a process. Equal values are invalid, and absent
   * optional fields are omitted from validated records for compatibility.
   */
  managedPorts?: RunManagedPorts | null;
  /** Environment generation that owned the run when it was created. */
  environmentGeneration?: string;
  createdAt: string;
  updatedAt: string;
}

export interface RunRecoveryInput {
  record: RunRecord | null;
  lease: LeaseRecord | null;
  stale: boolean;
  childAlive: boolean;
  /** Managed ports observed accepting connections; only blocks E2E cleanup. */
  managedPortsOpen?: readonly number[];
  /** Current environment generation used to detect cross-generation state. */
  environmentGeneration?: string;
}

export interface RunRecoveryDecision {
  action: 'none' | 'recover' | 'refuse';
  reason: string;
  databaseName?: string;
  childPid?: number;
  managedPorts?: RunManagedPorts;
  openManagedPorts?: number[];
  recordedEnvironmentGeneration?: string;
  currentEnvironmentGeneration?: string;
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
  let managedPorts: RunManagedPorts | null | undefined;
  if (Object.prototype.hasOwnProperty.call(record, 'managedPorts')) {
    const rawManagedPorts = record.managedPorts;
    if (rawManagedPorts === null) {
      managedPorts = null;
    } else if (
      typeof rawManagedPorts !== 'object' ||
      rawManagedPorts === null ||
      Array.isArray(rawManagedPorts)
    ) {
      fail('managedPorts must be an object with app and realtime or null');
    } else {
      const managedRecord = rawManagedPorts as Record<string, unknown>;
      rejectUnknownKeys(managedRecord, MANAGED_PORT_KEYS, fail);
      const rawApp = managedRecord.app;
      const rawRealtime = managedRecord.realtime;
      for (const [key, value] of [
        ['app', rawApp],
        ['realtime', rawRealtime],
      ] as const) {
        if (
          typeof value !== 'number' ||
          !Number.isInteger(value) ||
          value < 1 ||
          value > 65_535
        ) {
          fail(`managedPorts.${key} must be an integer TCP port (1-65535)`);
        }
      }
      if (rawApp === rawRealtime) {
        fail('managedPorts.app and managedPorts.realtime must be distinct');
      }
      managedPorts = {
        app: rawApp as number,
        realtime: rawRealtime as number,
      };
    }
  }
  let environmentGeneration: string | undefined;
  if (Object.prototype.hasOwnProperty.call(record, 'environmentGeneration')) {
    environmentGeneration = requireNonEmptyString(
      record,
      'environmentGeneration',
      fail,
    );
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
  const validated: RunRecord = {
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
  if (managedPorts !== undefined) validated.managedPorts = managedPorts;
  if (environmentGeneration !== undefined) {
    validated.environmentGeneration = environmentGeneration;
  }
  return validated;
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

interface RecoveryDiagnostics {
  managedPorts?: RunManagedPorts;
  openManagedPorts?: readonly number[];
  recordedEnvironmentGeneration?: string;
  currentEnvironmentGeneration?: string;
}

function decisionFor(
  action: RunRecoveryDecision['action'],
  reason: string,
  record: RunRecord | null,
  childPid?: number,
  diagnostics?: RecoveryDiagnostics,
): RunRecoveryDecision {
  const decision: RunRecoveryDecision = { action, reason };
  if (record?.databaseName) decision.databaseName = record.databaseName;
  if (childPid !== undefined) decision.childPid = childPid;
  if (diagnostics?.managedPorts !== undefined) {
    decision.managedPorts = diagnostics.managedPorts;
  }
  if (
    diagnostics?.openManagedPorts !== undefined &&
    diagnostics.openManagedPorts.length > 0
  ) {
    decision.openManagedPorts = [...diagnostics.openManagedPorts];
  }
  if (diagnostics?.recordedEnvironmentGeneration !== undefined) {
    decision.recordedEnvironmentGeneration =
      diagnostics.recordedEnvironmentGeneration;
  }
  if (diagnostics?.currentEnvironmentGeneration !== undefined) {
    decision.currentEnvironmentGeneration =
      diagnostics.currentEnvironmentGeneration;
  }
  return decision;
}

function refuse(
  reason: string,
  record: RunRecord | null,
  childPid?: number,
  diagnostics?: RecoveryDiagnostics,
): RunRecoveryDecision {
  return decisionFor('refuse', reason, record, childPid, diagnostics);
}

/**
 * An open managed port is ownership-ambiguous: Playwright descendants are
 * created after spawn, so the port could belong to a surviving descendant or a
 * foreign listener. It only blocks cleanup; it is never used to kill a process.
 * Process identity (pid + startTime) covers only the direct child.
 */
function openManagedPortsFor(
  ports: RunManagedPorts,
  reportedOpen: readonly number[] | undefined,
): number[] {
  if (reportedOpen === undefined || reportedOpen.length === 0) return [];
  const openSet = new Set(reportedOpen);
  const open: number[] = [];
  if (openSet.has(ports.app)) open.push(ports.app);
  if (openSet.has(ports.realtime)) open.push(ports.realtime);
  return open;
}

function formatManagedPortsOpen(
  ports: RunManagedPorts,
  open: readonly number[],
): string {
  return open
    .map((port) =>
      port === ports.app ? `${port} (app)` : `${port} (realtime)`,
    )
    .join(', ');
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

  if (record.mode === 'e2e') {
    const recordedGeneration = record.environmentGeneration;
    if (recordedGeneration === undefined || recordedGeneration.trim() === '') {
      return refuse(
        'e2e run record is missing environment generation ownership metadata; refusing cleanup without generation proof',
        record,
        undefined,
        {
          managedPorts: record.managedPorts ?? undefined,
          recordedEnvironmentGeneration: recordedGeneration,
          currentEnvironmentGeneration: input.environmentGeneration,
        },
      );
    }
    if (
      input.environmentGeneration === undefined ||
      input.environmentGeneration.trim() === ''
    ) {
      return refuse(
        'current environment generation is unavailable; cannot verify E2E run ownership before cleanup',
        record,
        undefined,
        {
          managedPorts: record.managedPorts ?? undefined,
          recordedEnvironmentGeneration: recordedGeneration,
        },
      );
    }
    if (input.environmentGeneration !== recordedGeneration) {
      return refuse(
        `environment generation mismatch: run record generation "${recordedGeneration}" does not match current generation "${input.environmentGeneration}"`,
        record,
        undefined,
        {
          managedPorts: record.managedPorts ?? undefined,
          recordedEnvironmentGeneration: recordedGeneration,
          currentEnvironmentGeneration: input.environmentGeneration,
        },
      );
    }
    if (record.phase !== 'setup' && !record.managedPorts) {
      return refuse(
        `e2e run record in ${record.phase} phase is missing managed port ownership metadata; process ownership is ambiguous`,
        record,
        undefined,
        {
          recordedEnvironmentGeneration: recordedGeneration,
          currentEnvironmentGeneration: input.environmentGeneration,
        },
      );
    }
    if (record.managedPorts) {
      const openPorts = openManagedPortsFor(
        record.managedPorts,
        input.managedPortsOpen,
      );
      if (openPorts.length > 0) {
        const databaseText = record.databaseName
          ? `database "${record.databaseName}"`
          : 'the database';
        return refuse(
          `managed e2e port(s) ${formatManagedPortsOpen(record.managedPorts, openPorts)} are open; a surviving managed descendant or foreign listener may still use ${databaseText}; refusing to authorize cleanup`,
          record,
          undefined,
          {
            managedPorts: record.managedPorts,
            openManagedPorts: openPorts,
            recordedEnvironmentGeneration: recordedGeneration,
            currentEnvironmentGeneration: input.environmentGeneration,
          },
        );
      }
    }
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
  diagnostics?: RecoveryDiagnostics,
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
  const extraInstructions: string[] = [];
  if (
    diagnostics?.openManagedPorts !== undefined &&
    diagnostics.openManagedPorts.length > 0
  ) {
    const managedPorts = diagnostics.managedPorts ?? record?.managedPorts;
    details.push(
      managedPorts
        ? `open managed E2E port(s): ${formatManagedPortsOpen(managedPorts, diagnostics.openManagedPorts)}`
        : `open managed E2E port(s): ${diagnostics.openManagedPorts.join(', ')}`,
    );
    extraInstructions.push(
      'Open managed E2E ports are ownership-ambiguous: verify whether each listener is an owned Playwright descendant or a foreign listener, and never blindly kill a foreign process.',
    );
  }
  const recordedGeneration =
    diagnostics?.recordedEnvironmentGeneration ?? record?.environmentGeneration;
  const currentGeneration = diagnostics?.currentEnvironmentGeneration;
  if (
    recordedGeneration !== undefined &&
    currentGeneration !== undefined &&
    recordedGeneration !== currentGeneration
  ) {
    details.push(
      `environment generation mismatch: recorded "${recordedGeneration}", current "${currentGeneration}"`,
    );
    extraInstructions.push(
      'The recorded generation differs from the current environment generation: verify no process from the recorded generation is alive before clearing this state.',
    );
  }
  return new TestEnvError(
    `Refusing to recover stale test runner state for slot ${config.slot}: ${reason}. Owner identity: pid ${pid ?? 'unknown'}, start time ${startTime || 'unknown'}${details.length > 0 ? ` (${details.join('; ')})` : ''}. Run record: ${path}. Files were left unchanged.${extraInstructions.length > 0 ? ` ${extraInstructions.join(' ')}` : ''} Verify the recorded process identity, stop the verified process if it is still alive, or wait for it to exit; clear the stale lease and run record explicitly only after proving the process is gone.`,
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

export interface RecoverStaleRunnerRunOptions {
  isAlive?: (identity: ProcessIdentity) => boolean;
  isPortOpen?: (port: number) => boolean | Promise<boolean>;
  environmentGeneration?: string;
  portQuietMs?: number;
}
const DEFAULT_MANAGED_PORT_QUIET_MS = 125;
function delay(ms: number): Promise<void> {
  const { promise, resolve } = Promise.withResolvers<void>();
  setTimeout(resolve, ms);
  return promise;
}
async function probeRecordedManagedPorts(
  record: RunRecord | null,
  isPortOpen: (port: number) => boolean | Promise<boolean>,
  quietMs: number,
): Promise<number[]> {
  if (record === null || record.mode !== 'e2e' || !record.managedPorts) {
    return [];
  }
  const ports = [record.managedPorts.app, record.managedPorts.realtime];
  const first = await probeManagedPorts(ports, isPortOpen);
  if (first.length > 0 || quietMs <= 0) return first;
  // Require a short quiet confirmation before treating closed ports as proof
  // that no managed descendant remains; a booting/restarting descendant could
  // briefly not be listening. Non-listening descendants remain a documented
  // residual limitation.
  await delay(quietMs);
  return probeManagedPorts(ports, isPortOpen);
}

export async function recoverStaleRunnerRun(
  config: TestEnvConfig,
  templateUrl: string,
  options: RecoverStaleRunnerRunOptions = {},
): Promise<RunRecoveryDecision> {
  const isAlive = options.isAlive ?? isProcessAlive;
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
  let environmentGeneration = options.environmentGeneration;
  if (environmentGeneration === undefined && record?.mode === 'e2e') {
    const current = tryReadMetadata(config);
    if (current.metadata) {
      environmentGeneration = current.metadata.generation;
    } else {
      throw recoveryRefusalError(
        config,
        state,
        record,
        current.error
          ? `current environment metadata is unreadable (${current.error}); cannot verify E2E run ownership before cleanup`
          : 'current environment metadata is missing; cannot verify E2E run ownership before cleanup',
      );
    }
  } else if (environmentGeneration === undefined) {
    environmentGeneration = tryReadMetadata(config).metadata?.generation;
  }
  const lease = state.status === 'stale' ? state.lease : null;
  const stale = state.status === 'stale';
  let decision = evaluateRunRecovery({
    record,
    lease,
    stale,
    childAlive,
    environmentGeneration,
  });
  if (decision.action === 'none') return decision;
  if (decision.action === 'refuse') {
    throw recoveryRefusalError(config, state, record, decision.reason, {
      managedPorts: decision.managedPorts,
      openManagedPorts: decision.openManagedPorts,
      recordedEnvironmentGeneration: decision.recordedEnvironmentGeneration,
      currentEnvironmentGeneration: decision.currentEnvironmentGeneration,
    });
  }
  if (record !== null && record.mode === 'e2e' && record.managedPorts) {
    // Only E2E records with persisted managed ports probe TCP listeners, and
    // only after earlier identity/metadata checks allowed recovery. Open ports
    // fail closed before any database drop, record clear or lease clear.
    let managedPortsOpen: number[];
    try {
      managedPortsOpen = await probeRecordedManagedPorts(
        record,
        options.isPortOpen ?? isTcpPortOpen,
        options.portQuietMs ?? DEFAULT_MANAGED_PORT_QUIET_MS,
      );
    } catch (error) {
      throw recoveryRefusalError(
        config,
        state,
        record,
        `cannot probe managed E2E port(s) ${record.managedPorts.app}/${record.managedPorts.realtime} (${errorMessage(error)}); unable to prove no managed descendant is listening`,
      );
    }
    decision = evaluateRunRecovery({
      record,
      lease,
      stale,
      childAlive,
      managedPortsOpen,
      environmentGeneration,
    });
    if (decision.action === 'none') return decision;
    if (decision.action === 'refuse') {
      throw recoveryRefusalError(config, state, record, decision.reason, {
        managedPorts: decision.managedPorts,
        openManagedPorts: decision.openManagedPorts,
        recordedEnvironmentGeneration: decision.recordedEnvironmentGeneration,
        currentEnvironmentGeneration: decision.currentEnvironmentGeneration,
      });
    }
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
    if (record.mode === 'e2e') {
      if (
        record.environmentGeneration === undefined ||
        record.environmentGeneration.trim() === ''
      ) {
        issues.push(
          `e2e run record at ${path} is missing environment generation ownership metadata; recovery will refuse until it is repaired or explicitly cleared after verifying no recorded process is alive`,
        );
      }
      if (record.phase !== 'setup' && !record.managedPorts) {
        issues.push(
          `e2e run record at ${path} (phase ${record.phase}) is missing managed port ownership metadata; recovery will refuse as ambiguous`,
        );
      }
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
