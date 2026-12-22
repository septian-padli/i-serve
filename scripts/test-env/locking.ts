import { randomBytes } from 'node:crypto';
import {
  chmodSync,
  linkSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { withFileLock } from './flock';
import { TEST_ENV_SCHEMA_VERSION, TEST_ENV_SLOTS, TestEnvError } from './types';
import type {
  LeaseHandle,
  LeaseRecord,
  LeaseState,
  LifecycleLockHandle,
  ProcessIdentity,
  SlotId,
  TestEnvConfig,
} from './types';
import {
  ensureStateRoot,
  leaseGuardPath,
  leasePath,
  lifecycleLockGuardPath,
  lifecycleLockPath,
} from './metadata';

const PRIVATE_DIR_MODE = 0o700;
const PRIVATE_FILE_MODE = 0o600;
const DEFAULT_LOCK_TIMEOUT_MS = 10_000;
const DEFAULT_POLL_MS = 100;
const DEFAULT_LEASE_PURPOSE = 'test-environment';

interface LockOwner extends ProcessIdentity {
  token: string;
  acquiredAt: string;
}

type LifecycleClaim =
  { status: 'acquired' } | { status: 'busy'; owner: LockOwner | null };

function errorCode(error: unknown): string | undefined {
  if (typeof error !== 'object' || error === null || !('code' in error)) {
    return undefined;
  }
  return String(error.code);
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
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

/**
 * Writes `content` as a complete private file using a same-directory temp
 * file plus `linkSync`, which atomically fails with EEXIST instead of
 * replacing an existing file. Readers only ever observe absent or complete
 * content. Live canonical locks/leases are never renamed or overwritten.
 */
function writePrivateFileAtomic(
  path: string,
  content: string,
  label: string,
): void {
  const directory = dirname(path);
  mkdirSync(directory, { recursive: true, mode: PRIVATE_DIR_MODE });
  chmodSync(directory, PRIVATE_DIR_MODE);
  const tempPath = join(
    directory,
    `.${basename(path)}.tmp-${process.pid}-${randomBytes(6).toString('hex')}`,
  );
  try {
    writeFileSync(tempPath, content, {
      flag: 'wx',
      mode: PRIVATE_FILE_MODE,
    });
    chmodSync(tempPath, PRIVATE_FILE_MODE);
    linkSync(tempPath, path);
    try {
      unlinkSync(tempPath);
    } catch {
      // Canonical file is complete; temp cleanup is best-effort.
    }
  } catch (error) {
    try {
      unlinkSync(tempPath);
    } catch {
      // Temp file may not exist if write itself failed.
    }
    if (errorCode(error) === 'EEXIST') {
      throw new TestEnvError(
        `Cannot create ${label} ${path}: path already exists. Wait for the current owner or inspect it before retrying.`,
      );
    }
    throw new TestEnvError(
      `Cannot create ${label} ${path}: ${messageOf(error)}`,
    );
  }
}

function parseLockOwner(text: string, path: string): LockOwner {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new TestEnvError(
      `Invalid lifecycle lock file ${path}: malformed JSON. Verify no process owns it, then remove ${path} manually and retry.`,
    );
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new TestEnvError(
      `Invalid lifecycle lock file ${path}: expected an owner object. Verify no process owns it, then remove ${path} manually and retry.`,
    );
  }
  const record = value as Record<string, unknown>;
  const valid =
    typeof record.token === 'string' &&
    record.token !== '' &&
    typeof record.pid === 'number' &&
    Number.isInteger(record.pid) &&
    record.pid > 0 &&
    typeof record.startTime === 'string' &&
    typeof record.acquiredAt === 'string' &&
    record.acquiredAt !== '';
  if (!valid) {
    throw new TestEnvError(
      `Invalid lifecycle lock file ${path}: expected { token, pid, startTime, acquiredAt }. Verify no process owns it, then remove ${path} manually and retry.`,
    );
  }
  return {
    token: record.token as string,
    pid: record.pid as number,
    startTime: record.startTime as string,
    acquiredAt: record.acquiredAt as string,
  };
}

function readLifecycleOwner(path: string): LockOwner | null {
  let stat;
  try {
    stat = lstatSync(path);
  } catch (error) {
    if (errorCode(error) === 'ENOENT') return null;
    throw new TestEnvError(
      `Cannot inspect lifecycle lock ${path}: ${messageOf(error)}`,
    );
  }
  if (stat.isDirectory()) {
    throw new TestEnvError(
      `Legacy lifecycle lock directory found at ${path}. Verify no process owns it, remove that directory manually, and retry.`,
    );
  }
  if (!stat.isFile()) {
    throw new TestEnvError(
      `Lifecycle lock ${path} must be a regular JSON file. Verify what owns it before removing it.`,
    );
  }
  let text: string;
  try {
    text = readFileSync(path, 'utf8');
  } catch (error) {
    throw new TestEnvError(
      `Cannot read lifecycle lock ${path}: ${messageOf(error)}`,
    );
  }
  return parseLockOwner(text, path);
}

/** Token-verified unlink; caller holds the lifecycle guard. */
function unlinkLifecycleIfToken(path: string, expectedToken: string): boolean {
  const current = readLifecycleOwner(path);
  if (current === null || current.token !== expectedToken) return false;
  if (isProcessAlive(current)) return false;
  try {
    unlinkSync(path);
    return true;
  } catch (error) {
    if (errorCode(error) === 'ENOENT') return false;
    throw new TestEnvError(
      `Cannot remove lifecycle lock ${path}: ${messageOf(error)}`,
    );
  }
}

export async function acquireLifecycleLock(
  config: TestEnvConfig,
  options: { timeoutMs?: number; pollMs?: number } = {},
): Promise<LifecycleLockHandle> {
  ensureStateRoot(config);
  const lockPath = lifecycleLockPath(config);
  mkdirSync(dirname(lockPath), { recursive: true, mode: PRIVATE_DIR_MODE });
  const guardPath = lifecycleLockGuardPath(config);
  const timeoutMs = options.timeoutMs ?? DEFAULT_LOCK_TIMEOUT_MS;
  const pollMs = options.pollMs ?? DEFAULT_POLL_MS;
  const deadline = Date.now() + timeoutMs;
  const owner = currentProcessIdentity();
  const token = randomBytes(16).toString('hex');
  const recordText = `${JSON.stringify(
    {
      token,
      pid: owner.pid,
      startTime: owner.startTime,
      acquiredAt: new Date().toISOString(),
    },
    null,
    2,
  )}\n`;

  for (;;) {
    const remaining = Math.max(1, deadline - Date.now());
    const outcome = withFileLock(
      guardPath,
      (): LifecycleClaim => {
        const existing = readLifecycleOwner(lockPath);
        if (existing === null) {
          writePrivateFileAtomic(lockPath, recordText, 'lifecycle lock');
          return { status: 'acquired' };
        }
        if (isProcessAlive(existing)) {
          return { status: 'busy', owner: existing };
        }
        // Stale owner: token/identity-verified unlink under the guard, then
        // create our complete file before releasing the guard.
        if (!unlinkLifecycleIfToken(lockPath, existing.token)) {
          const fresh = readLifecycleOwner(lockPath);
          if (fresh === null) {
            writePrivateFileAtomic(lockPath, recordText, 'lifecycle lock');
            return { status: 'acquired' };
          }
          return { status: 'busy', owner: fresh };
        }
        writePrivateFileAtomic(lockPath, recordText, 'lifecycle lock');
        return { status: 'acquired' };
      },
      { timeoutMs: remaining, pollMs },
    );

    if (outcome.status === 'acquired') {
      const handle: LifecycleLockHandle = {
        slot: config.slot,
        token,
        lockPath,
        owner,
        release: () => releaseLifecycleLock(handle),
      };
      return handle;
    }

    if (Date.now() >= deadline) {
      const existing = outcome.owner;
      const ownerText =
        existing === null
          ? 'unknown owner (missing or unreadable owner record)'
          : `pid ${existing.pid} since ${existing.acquiredAt}`;
      throw new TestEnvError(
        `Test environment lifecycle lock is busy: ${ownerText}. Wait for the other operation to finish, or remove ${lockPath} only after proving that process is gone.`,
      );
    }
    await sleep(pollMs);
  }
}

export function releaseLifecycleLock(handle: LifecycleLockHandle): void {
  if (!(TEST_ENV_SLOTS as readonly string[]).includes(handle.slot)) return;
  if (basename(handle.lockPath) !== `${handle.slot}.lock`) return;
  const guardPath = join(dirname(handle.lockPath), `${handle.slot}.guard`);
  withFileLock(guardPath, () => {
    let current: LockOwner | null;
    try {
      current = readLifecycleOwner(handle.lockPath);
    } catch {
      // Malformed/legacy lock cannot be proven ours: fail closed, never touch it.
      return;
    }
    if (current === null || current.token !== handle.token) return;
    try {
      unlinkSync(handle.lockPath);
    } catch (error) {
      if (errorCode(error) === 'ENOENT') return;
      throw new TestEnvError(
        `Cannot release lifecycle lock ${handle.lockPath}: ${messageOf(error)}`,
      );
    }
  });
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

function readLeaseFile(path: string, expectedSlot: SlotId): LeaseRecord | null {
  let stat;
  try {
    stat = lstatSync(path);
  } catch (error) {
    if (errorCode(error) === 'ENOENT') return null;
    throw new TestEnvError(
      `Cannot inspect lease file ${path}: ${messageOf(error)}`,
    );
  }
  if (!stat.isFile()) {
    throw new TestEnvError(
      `Invalid lease file ${path}: expected a regular JSON file, not a directory, symlink, or special file`,
    );
  }
  let text: string;
  try {
    text = readFileSync(path, 'utf8');
  } catch (error) {
    throw new TestEnvError(
      `Cannot read lease file ${path}: ${messageOf(error)}`,
    );
  }
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new TestEnvError(`Malformed JSON in lease file ${path}`);
  }
  const record = validateLease(value, path);
  if (record.slot !== expectedSlot) {
    throw new TestEnvError(
      `Invalid lease file ${path}: slot ${record.slot} does not match selected slot ${expectedSlot}`,
    );
  }
  return record;
}

/**
 * Token-verified unlink for an existing lease record; caller holds the lease
 * guard. Reads fail closed (returns false) on malformed/foreign content so an
 * unknown record is never deleted. Re-checks the predicate right before
 * unlink so a newer lease can never be cleared by an old token.
 */
function unlinkLeaseIf(
  path: string,
  expectedSlot: SlotId,
  predicate: (record: LeaseRecord) => boolean,
): boolean {
  let current: LeaseRecord | null;
  try {
    current = readLeaseFile(path, expectedSlot);
  } catch {
    return false;
  }
  if (current === null || !predicate(current)) return false;
  try {
    unlinkSync(path);
    return true;
  } catch (error) {
    if (errorCode(error) === 'ENOENT') return false;
    throw new TestEnvError(
      `Cannot remove lease file ${path}: ${messageOf(error)}`,
    );
  }
}

export function readLease(config: TestEnvConfig): LeaseRecord | null {
  return readLeaseFile(leasePath(config), config.slot);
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
  ensureStateRoot(config);
  const path = leasePath(config);
  return withFileLock(leaseGuardPath(config), () => {
    // Read and liveness-check once under the guard so the unlink cannot race
    // a newer lease and holds the guard for at most one bounded `ps` probe.
    const record = readLeaseFile(path, config.slot);
    if (record === null || isProcessAlive(record)) return false;
    return unlinkLeaseIf(
      path,
      config.slot,
      (current) =>
        current.slot === config.slot && current.token === record.token,
    );
  });
}

export function clearStaleLeaseIfToken(
  config: TestEnvConfig,
  expectedToken: string,
): boolean {
  if (expectedToken === '') return false;
  ensureStateRoot(config);
  const path = leasePath(config);
  return withFileLock(leaseGuardPath(config), () =>
    unlinkLeaseIf(
      path,
      config.slot,
      (record) =>
        record.slot === config.slot &&
        record.token === expectedToken &&
        !isProcessAlive(record),
    ),
  );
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

  return withFileLock(leaseGuardPath(config), () => {
    const existing = readLeaseFile(path, config.slot);
    if (existing !== null) {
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
      throw new TestEnvError(
        `Test environment ${config.slot} has a stale lease from pid ${existing.pid} ("${existing.purpose}", acquired ${existing.acquiredAt}). Clear it explicitly with clearStaleLease while holding the lifecycle lock before acquiring a new lease.`,
      );
    }

    writePrivateFileAtomic(
      path,
      `${JSON.stringify(record, null, 2)}\n`,
      'lease file',
    );
    const handle: LeaseHandle = {
      slot: config.slot,
      token,
      path,
      owner,
      release: () => releaseLease(handle),
    };
    return handle;
  });
}

export function releaseLease(handle: LeaseHandle): boolean {
  if (!(TEST_ENV_SLOTS as readonly string[]).includes(handle.slot))
    return false;
  if (basename(handle.path) !== `${handle.slot}.json`) return false;
  const guardPath = join(dirname(handle.path), `${handle.slot}.guard`);
  return withFileLock(guardPath, () =>
    unlinkLeaseIf(
      handle.path,
      handle.slot,
      (record) => record.slot === handle.slot && record.token === handle.token,
    ),
  );
}
