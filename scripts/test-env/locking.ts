import { randomBytes } from 'node:crypto';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import { TEST_ENV_SCHEMA_VERSION, TEST_ENV_SLOTS, TestEnvError } from './types';
import type {
  LeaseHandle,
  LeaseRecord,
  LeaseState,
  LifecycleLockHandle,
  ProcessIdentity,
  TestEnvConfig,
} from './types';
import { ensureStateRoot, leasePath, lifecycleLockPath } from './metadata';

const PRIVATE_DIR_MODE = 0o700;
const PRIVATE_FILE_MODE = 0o600;
const DEFAULT_LOCK_TIMEOUT_MS = 10_000;
const DEFAULT_POLL_MS = 100;
const DEFAULT_LEASE_PURPOSE = 'test-environment';

interface LockOwner extends ProcessIdentity {
  token: string;
  acquiredAt: string;
}

function errorCode(error: unknown): string | undefined {
  if (typeof error !== 'object' || error === null || !('code' in error)) {
    return undefined;
  }
  return String(error.code);
}

function sleep(ms: number): Promise<void> {
  const { promise, resolve } = Promise.withResolvers<void>();
  setTimeout(resolve, ms);
  return promise;
}

export function getProcessStartTime(pid: number): string | null {
  if (!Number.isInteger(pid) || pid <= 0) return null;
  const result = Bun.spawnSync(['ps', '-o', 'lstart=', '-p', String(pid)], {
    stdout: 'pipe',
    stderr: 'pipe',
    timeout: 5_000,
    killSignal: 'SIGKILL',
  });
  if (result.exitCode !== 0) return null;
  const text = result.stdout.toString().trim();
  return text === '' ? null : text;
}

export function currentProcessIdentity(): ProcessIdentity {
  return {
    pid: process.pid,
    startTime: getProcessStartTime(process.pid) ?? '',
  };
}

export function isProcessAlive(identity: ProcessIdentity): boolean {
  if (!Number.isInteger(identity.pid) || identity.pid <= 0) return false;
  try {
    process.kill(identity.pid, 0);
  } catch (error) {
    const code = errorCode(error);
    if (code === 'ESRCH') return false;
    if (code !== 'EPERM') return true;
  }
  if (identity.startTime === '') return true;
  const current = getProcessStartTime(identity.pid);
  if (current === null) return true;
  return current === identity.startTime;
}

function readLockOwner(lockPath: string): LockOwner | null {
  const ownerPath = join(lockPath, 'owner.json');
  if (!existsSync(ownerPath)) return null;
  try {
    const value = JSON.parse(readFileSync(ownerPath, 'utf8')) as unknown;
    if (typeof value !== 'object' || value === null) return null;
    const record = value as Record<string, unknown>;
    if (
      typeof record.token !== 'string' ||
      typeof record.pid !== 'number' ||
      !Number.isInteger(record.pid) ||
      typeof record.startTime !== 'string' ||
      typeof record.acquiredAt !== 'string'
    ) {
      return null;
    }
    return {
      token: record.token,
      pid: record.pid,
      startTime: record.startTime,
      acquiredAt: record.acquiredAt,
    };
  } catch {
    return null;
  }
}

function reclaimStaleLock(lockPath: string, expectedToken: string): boolean {
  const stalePath = `${lockPath}.stale-${randomBytes(6).toString('hex')}`;
  try {
    renameSync(lockPath, stalePath);
  } catch {
    return false;
  }
  const staleOwner = readLockOwner(stalePath);
  if (staleOwner?.token !== expectedToken) {
    if (!existsSync(lockPath)) {
      try {
        renameSync(stalePath, lockPath);
      } catch {
        // A newer owner appeared; leave its lock alone.
      }
    }
    return false;
  }
  rmSync(stalePath, { recursive: true, force: true });
  return true;
}

export async function acquireLifecycleLock(
  config: TestEnvConfig,
  options: { timeoutMs?: number; pollMs?: number } = {},
): Promise<LifecycleLockHandle> {
  ensureStateRoot(config);
  const lockPath = lifecycleLockPath(config);
  mkdirSync(dirname(lockPath), { recursive: true, mode: PRIVATE_DIR_MODE });
  const timeoutMs = options.timeoutMs ?? DEFAULT_LOCK_TIMEOUT_MS;
  const pollMs = options.pollMs ?? DEFAULT_POLL_MS;
  const deadline = Date.now() + timeoutMs;
  const owner = currentProcessIdentity();
  const token = randomBytes(16).toString('hex');

  for (;;) {
    let created = false;
    try {
      mkdirSync(lockPath, { mode: PRIVATE_DIR_MODE });
      created = true;
    } catch (error) {
      if (errorCode(error) !== 'EEXIST') {
        throw new TestEnvError(
          `Cannot create lifecycle lock ${lockPath}: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
    }
    if (created) {
      try {
        const ownerPath = join(lockPath, 'owner.json');
        writeFileSync(
          ownerPath,
          `${JSON.stringify({ token, pid: owner.pid, startTime: owner.startTime, acquiredAt: new Date().toISOString() }, null, 2)}\n`,
          { mode: PRIVATE_FILE_MODE },
        );
        chmodSync(ownerPath, PRIVATE_FILE_MODE);
      } catch (error) {
        rmSync(lockPath, { recursive: true, force: true });
        throw new TestEnvError(
          `Cannot initialize lifecycle lock ${lockPath}: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
      const handle: LifecycleLockHandle = {
        slot: config.slot,
        token,
        lockPath,
        owner,
        release: () => releaseLifecycleLock(handle),
      };
      return handle;
    }

    const existing = readLockOwner(lockPath);
    if (existing !== null && !isProcessAlive(existing)) {
      if (reclaimStaleLock(lockPath, existing.token)) continue;
    }
    if (Date.now() >= deadline) {
      const ownerText =
        existing === null
          ? 'unknown owner (missing or unreadable owner.json)'
          : `pid ${existing.pid} since ${existing.acquiredAt}`;
      throw new TestEnvError(
        `Test environment lifecycle lock is busy: ${ownerText}. Wait for the other operation to finish, or remove ${lockPath} only after proving that process is gone.`,
      );
    }
    await sleep(pollMs);
  }
}

export function releaseLifecycleLock(handle: LifecycleLockHandle): void {
  const releasedPath = `${handle.lockPath}.release-${handle.token}`;
  try {
    renameSync(handle.lockPath, releasedPath);
  } catch {
    return;
  }
  const owner = readLockOwner(releasedPath);
  if (owner?.token !== handle.token) {
    if (!existsSync(handle.lockPath)) {
      try {
        renameSync(releasedPath, handle.lockPath);
      } catch {
        // A newer owner appeared; never delete its lock.
      }
    }
    return;
  }
  rmSync(releasedPath, { recursive: true, force: true });
}

const LEASE_KEYS = [
  'schemaVersion',
  'slot',
  'token',
  'purpose',
  'acquiredAt',
  'pid',
  'startTime',
] as const;

function validateLease(value: unknown, path: string): LeaseRecord {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new TestEnvError(`Invalid lease file ${path}: expected an object`);
  }
  const record = value as Record<string, unknown>;
  const fail = (message: string): never => {
    throw new TestEnvError(`Invalid lease file ${path}: ${message}`);
  };
  const unknownKeys = Object.keys(record).filter(
    (key) => !LEASE_KEYS.includes(key as (typeof LEASE_KEYS)[number]),
  );
  if (unknownKeys.length > 0)
    fail(`unexpected keys: ${unknownKeys.join(', ')}`);
  if (record.schemaVersion !== TEST_ENV_SCHEMA_VERSION) {
    fail(`schemaVersion must be ${TEST_ENV_SCHEMA_VERSION}`);
  }
  const slot = TEST_ENV_SLOTS.find((candidate) => candidate === record.slot);
  if (!slot) {
    throw new TestEnvError(
      `Invalid lease file ${path}: slot must be one of: ${TEST_ENV_SLOTS.join(', ')}`,
    );
  }
  for (const key of ['token', 'purpose', 'startTime'] as const) {
    if (typeof record[key] !== 'string') fail(`${key} must be a string`);
  }
  if (typeof record.token !== 'string' || record.token === '') {
    fail('token must not be empty');
  }
  if (typeof record.purpose !== 'string' || record.purpose === '') {
    fail('purpose must not be empty');
  }
  if (
    typeof record.pid !== 'number' ||
    !Number.isInteger(record.pid) ||
    record.pid <= 0
  ) {
    fail('pid must be a positive integer');
  }
  if (
    typeof record.acquiredAt !== 'string' ||
    Number.isNaN(Date.parse(record.acquiredAt))
  ) {
    fail('acquiredAt must be an ISO timestamp');
  }
  return {
    schemaVersion: TEST_ENV_SCHEMA_VERSION,
    slot,
    token: record.token as string,
    purpose: record.purpose as string,
    acquiredAt: record.acquiredAt as string,
    pid: record.pid as number,
    startTime: record.startTime as string,
  };
}

function readLeaseFile(path: string): LeaseRecord | null {
  if (!existsSync(path)) return null;
  let text: string;
  try {
    text = readFileSync(path, 'utf8');
  } catch (error) {
    throw new TestEnvError(
      `Cannot read lease file ${path}: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new TestEnvError(`Malformed JSON in lease file ${path}`);
  }
  return validateLease(value, path);
}

export function readLease(config: TestEnvConfig): LeaseRecord | null {
  return readLeaseFile(leasePath(config));
}

export function getLeaseState(config: TestEnvConfig): LeaseState {
  const lease = readLease(config);
  if (lease === null) return { status: 'none' };
  return isProcessAlive(lease)
    ? { status: 'active', lease }
    : { status: 'stale', lease };
}

export function assertNoActiveLease(
  config: TestEnvConfig,
  operation: string,
): void {
  const state = getLeaseState(config);
  if (state.status === 'none') return;
  const { lease } = state;
  if (state.status === 'active') {
    throw new TestEnvError(
      `Cannot ${operation}: test environment ${config.slot} is leased by pid ${lease.pid} for "${lease.purpose}" since ${lease.acquiredAt}. Stop that operation first.`,
    );
  }
  throw new TestEnvError(
    `Cannot ${operation}: test environment ${config.slot} has a stale lease from pid ${lease.pid} ("${lease.purpose}", acquired ${lease.acquiredAt}). Clear it with clearStaleLease while holding the lifecycle lock.`,
  );
}

export function clearStaleLease(config: TestEnvConfig): boolean {
  const state = getLeaseState(config);
  if (state.status !== 'stale') return false;
  const path = leasePath(config);
  const clearedPath = `${path}.stale-${randomBytes(6).toString('hex')}`;
  try {
    renameSync(path, clearedPath);
  } catch {
    return false;
  }
  let current: LeaseRecord | null;
  try {
    current = readLeaseFile(clearedPath);
  } catch {
    current = null;
  }
  if (current?.token !== state.lease.token) {
    if (!existsSync(path)) {
      try {
        renameSync(clearedPath, path);
      } catch {
        // A newer owner appeared; never delete its lease.
      }
    }
    return false;
  }
  rmSync(clearedPath, { force: true });
  return true;
}

export function acquireLease(
  config: TestEnvConfig,
  purpose: string = DEFAULT_LEASE_PURPOSE,
): LeaseHandle {
  if (purpose.trim() === '') {
    throw new TestEnvError('Lease purpose must not be empty');
  }
  ensureStateRoot(config);
  const path = leasePath(config);
  mkdirSync(dirname(path), { recursive: true, mode: PRIVATE_DIR_MODE });
  const owner = currentProcessIdentity();
  const token = randomBytes(16).toString('hex');
  const record: LeaseRecord = {
    schemaVersion: TEST_ENV_SCHEMA_VERSION,
    slot: config.slot,
    token,
    purpose,
    acquiredAt: new Date().toISOString(),
    pid: owner.pid,
    startTime: owner.startTime,
  };

  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      writeFileSync(path, `${JSON.stringify(record, null, 2)}\n`, {
        flag: 'wx',
        mode: PRIVATE_FILE_MODE,
      });
      chmodSync(path, PRIVATE_FILE_MODE);
      const handle: LeaseHandle = {
        slot: config.slot,
        token,
        path,
        owner,
        release: () => releaseLease(handle),
      };
      return handle;
    } catch (error) {
      if (errorCode(error) !== 'EEXIST') {
        throw new TestEnvError(
          `Cannot create lease ${path}: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
    }

    const existing = readLease(config);
    if (existing === null) continue;
    if (existing.pid === process.pid) {
      throw new TestEnvError(
        `Test environment ${config.slot} is already leased by this process (pid ${existing.pid}, "${existing.purpose}"). Release that lease first.`,
      );
    }
    if (isProcessAlive(existing)) {
      throw new TestEnvError(
        `Test environment ${config.slot} is already leased by pid ${existing.pid} for "${existing.purpose}" since ${existing.acquiredAt}.`,
      );
    }

    const stalePath = `${path}.stale-${token}`;
    try {
      renameSync(path, stalePath);
    } catch {
      continue;
    }
    let staleToken: string | undefined;
    try {
      const parsed: unknown = JSON.parse(readFileSync(stalePath, 'utf8'));
      if (typeof parsed === 'object' && parsed !== null && 'token' in parsed) {
        staleToken =
          typeof parsed.token === 'string' ? parsed.token : undefined;
      }
    } catch {
      staleToken = undefined;
    }
    if (staleToken !== existing.token) {
      if (!existsSync(path)) {
        try {
          renameSync(stalePath, path);
        } catch {
          // A newer owner appeared; leave its lease alone.
        }
      }
      continue;
    }
    rmSync(stalePath, { force: true });
  }

  throw new TestEnvError(
    `Could not acquire test environment lease ${path}; another process keeps winning the race. Retry after it finishes.`,
  );
}

export function releaseLease(handle: LeaseHandle): boolean {
  const releasedPath = `${handle.path}.release-${handle.token}-${randomBytes(4).toString('hex')}`;
  try {
    renameSync(handle.path, releasedPath);
  } catch {
    return false;
  }
  let current: LeaseRecord | null;
  try {
    current = readLeaseFile(releasedPath);
  } catch {
    current = null;
  }
  if (current?.token !== handle.token) {
    if (!existsSync(handle.path)) {
      try {
        renameSync(releasedPath, handle.path);
      } catch {
        // A newer owner appeared; never delete its lease.
      }
    }
    return false;
  }
  rmSync(releasedPath, { force: true });
  return true;
}
