import { randomBytes } from 'node:crypto';
import {
  chmodSync,
  closeSync,
  existsSync,
  fsyncSync,
  lstatSync,
  mkdirSync,
  openSync,
  readFileSync,
  readdirSync,
  realpathSync,
  renameSync,
  unlinkSync,
  watch,
  writeFileSync,
  type FSWatcher,
  type Stats,
} from 'node:fs';
import { userInfo } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { resolveConfig } from '../../test-env/config';
import {
  acquireFileLock,
  withFileLock,
  type FileLockHandle,
} from '../../test-env/flock';
import {
  currentProcessIdentity as platformCurrentProcessIdentity,
  getLeaseState,
  getProcessStartTime as platformGetProcessStartTime,
  isProcessAlive as platformIsProcessAlive,
} from '../../test-env/locking';
import { readRunRecord } from '../../test-env/run-record';
import type { ProcessIdentity } from '../../test-env/types';
import type { Job, Options, Slot } from './types';
import { sampleHostPressure, type HostPressure } from './pressure';
export const SCHEDULER_SCHEMA_VERSION = 1 as const;
export const SCHEDULER_MAX_WORKERS = 24;
export const SCHEDULER_MAX_WEIGHT = 24;
/**
 * Provisional admission tuning:
 * - normal target is two workers;
 * - explicit `maxWorkers` 4+ on a healthy host lifts the ceiling to four;
 * - measured pressure or an unavailable probe drops admission to one worker;
 * - ten weight units fit one realtime E2E job (weight 10) alone.
 */
export const SCHEDULER_NORMAL_MAX_WORKERS = 2;
export const SCHEDULER_ADAPTIVE_MAX_WORKERS = 4;
export const SCHEDULER_PRESSURE_MAX_WORKERS = 1;
export const SCHEDULER_OPERATIVE_MAX_WORKERS = SCHEDULER_NORMAL_MAX_WORKERS;
export const SCHEDULER_OPERATIVE_MAX_WEIGHT = 10;
export const SCHEDULER_MARKER_ENV = 'ISE_TEST_SCHEDULER_RESERVATION';
export const SCHEDULER_MAX_WAIT_TIMEOUT_MS = 3_600_000;

const ADMISSION_ROOT_SEGMENTS = [
  '.local',
  'state',
  'i-serve-test-env',
  'scheduler',
  'v1',
] as const;
const PRIVATE_DIR_MODE = 0o700;
const PRIVATE_FILE_MODE = 0o600;
const ADMISSION_LOCK_TIMEOUT_MS = 15_000;
const LOCK_POLL_MS = 10;
const FAIRNESS_AGE_MS = 5_000;
const WAKE_FALLBACK_MS = 250;
const JOB_BACKENDS = ['fast', 'unit', 'integration', 'e2e'] as const;
const RESERVATION_KEYS = [
  'schemaVersion',
  'token',
  'marker',
  'owner',
  'state',
  'child',
  'jobId',
  'files',
  'backend',
  'weight',
  'workers',
  'scopes',
  'slot',
  'createdAt',
  'updatedAt',
] as const;
const QUEUE_KEYS = ['schemaVersion', 'nextSeq', 'entries'] as const;
const QUEUE_ENTRY_KEYS = [
  'token',
  'owner',
  'requester',
  'seq',
  'enqueuedAt',
  'expiresAt',
  'maxWorkers',
  'requestedSlot',
  'candidateSlots',
  'job',
] as const;
const JOB_KEYS = [
  'id',
  'files',
  'backend',
  'weight',
  'workers',
  'scopes',
  'needsSlot',
  'garage',
  'realtime',
] as const;
const PROCESS_IDENTITY_KEYS = ['pid', 'startTime'] as const;

export interface Grant {
  token: string;
  slot?: Slot;
  running(pid: number): Promise<void>;
  release(): Promise<void>;
}

export type RunnerActivity = 'active' | 'inactive' | 'unavailable';

export interface AdmissionHooks {
  /** Internal test seam only; production ignores env/CLI root overrides. */
  root?: string;
  env?: Record<string, string | undefined>;
  now?: () => number;
  sleep?: (ms: number, signal: AbortSignal) => Promise<void>;
  getProcessStartTime?: (pid: number) => string | null;
  isProcessAlive?: (identity: ProcessIdentity) => boolean;
  currentProcessIdentity?: () => ProcessIdentity;
  scanMarker?: (marker: string) => readonly number[];
  runnerActive?: (slot: Slot) => RunnerActivity;
  isFenceHeld?: (fencePath: string) => boolean;
  samplePressure?: () => HostPressure;
}

interface ReservationRecord {
  schemaVersion: typeof SCHEDULER_SCHEMA_VERSION;
  token: string;
  marker: string;
  owner: ProcessIdentity;
  state: 'spawning' | 'running';
  child: ProcessIdentity | null;
  jobId: string;
  files: string[];
  backend: Job['backend'];
  weight: number;
  workers: number;
  scopes: string[];
  slot: Slot | null;
  createdAt: string;
  updatedAt: string;
}

interface QueueEntry {
  token: string;
  owner: ProcessIdentity;
  requester: string;
  seq: number;
  enqueuedAt: number;
  expiresAt: number;
  maxWorkers: number;
  requestedSlot: Slot | null;
  candidateSlots: Slot[];
  job: Job;
}

interface QueueState {
  schemaVersion: typeof SCHEDULER_SCHEMA_VERSION;
  nextSeq: number;
  entries: QueueEntry[];
}

interface Occupancy {
  count: number;
  workers: number;
  weight: number;
  scopes: Map<string, ReservationRecord>;
  lifecycleHolder: ReservationRecord | null;
}

interface RequestDescriptor {
  job: Job;
  requiresSlot: boolean;
  candidateSlots: Slot[];
  requestedSlot: Slot | null;
  maxWorkers: number;
}

interface Evaluation {
  grantable: boolean;
  slot: Slot | null;
  scopes: string[];
  reason: string;
  capacityBlocked: boolean;
}

interface Seam {
  root: string;
  env: Record<string, string | undefined>;
  now: () => number;
  sleep: (ms: number, signal: AbortSignal) => Promise<void>;
  getProcessStartTime: (pid: number) => string | null;
  isProcessAlive: (identity: ProcessIdentity) => boolean;
  currentProcessIdentity: () => ProcessIdentity;
  scanMarker: (marker: string) => readonly number[];
  runnerActive: (slot: Slot) => RunnerActivity;
  isFenceHeld: (fencePath: string) => boolean;
  samplePressure: () => HostPressure;
}

let testHooks: AdmissionHooks | null = null;

/** Internal deterministic test seam. Production entry points never call this. */
export function setAdmissionHooksForTests(next: AdmissionHooks | null): void {
  testHooks = next;
}

/**
 * Fixed host-global admission root derived from the OS account home. It must
 * not read HOME, ISE_TEST_ENV_STATE_ROOT or any env/CLI override.
 */
function canonicalHomeDirectory(): string {
  const canonicalHome = resolve(userInfo().homedir);
  try {
    return realpathSync(canonicalHome);
  } catch {
    // The home may not exist in unusual sandboxes; keep the resolved path.
    return canonicalHome;
  }
}

export function fixedAdmissionRoot(): string {
  return join(canonicalHomeDirectory(), ...ADMISSION_ROOT_SEGMENTS);
}

/** Effective admission root, including the internal test seam override. */
export function resolveAdmissionRoot(): string {
  if (testHooks?.root !== undefined) return resolve(testHooks.root);
  return fixedAdmissionRoot();
}

function abortError(): Error {
  const error = new Error('Scheduler admission aborted');
  error.name = 'AbortError';
  return error;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function isSlot(value: unknown): value is Slot {
  return value === 't1' || value === 't2';
}

function asRecord(
  value: unknown,
  source: string,
  label: string,
): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    fail(source, label);
  }
  return value as Record<string, unknown>;
}

function fail(source: string, message: string): never {
  throw new Error(`Invalid ${source}: ${message}`);
}

function requireString(
  record: Record<string, unknown>,
  key: string,
  source: string,
  allowEmpty = false,
): string {
  const value = record[key];
  if (typeof value !== 'string') fail(source, `${key} must be a string`);
  if (!allowEmpty && value.trim() === '') {
    fail(source, `${key} must be a non-empty string`);
  }
  return value;
}

function requireTimestamp(
  record: Record<string, unknown>,
  key: string,
  source: string,
): string {
  const value = requireString(record, key, source);
  if (Number.isNaN(Date.parse(value))) {
    fail(source, `${key} must be an ISO timestamp`);
  }
  return value;
}

function requireInteger(
  record: Record<string, unknown>,
  key: string,
  source: string,
  min: number,
  max: number,
): number {
  const value = record[key];
  if (
    typeof value !== 'number' ||
    !Number.isInteger(value) ||
    value < min ||
    value > max
  ) {
    fail(source, `${key} must be an integer between ${min} and ${max}`);
  }
  return value;
}

function rejectUnknownKeys(
  record: Record<string, unknown>,
  allowed: readonly string[],
  source: string,
): void {
  const unknown = Object.keys(record).filter((key) => !allowed.includes(key));
  if (unknown.length > 0) {
    fail(source, `unexpected keys: ${unknown.join(', ')}`);
  }
}

function requireScopeList(
  record: Record<string, unknown>,
  key: string,
  source: string,
): string[] {
  const value = record[key];
  if (!Array.isArray(value)) fail(source, `${key} must be an array`);
  const scopes: string[] = [];
  for (const item of value) {
    if (typeof item !== 'string' || item.trim() === '') {
      fail(source, `${key} entries must be non-empty strings`);
    }
    scopes.push(item);
  }
  return scopes;
}

function requireStringList(
  record: Record<string, unknown>,
  key: string,
  source: string,
): string[] {
  const value = record[key];
  if (!Array.isArray(value)) fail(source, `${key} must be an array`);
  const items: string[] = [];
  for (const item of value) {
    if (typeof item !== 'string') {
      fail(source, `${key} entries must be strings`);
    }
    items.push(item);
  }
  return items;
}

function validateProcessIdentity(
  value: unknown,
  source: string,
  label: string,
  allowEmptyStart = false,
): ProcessIdentity {
  const object = asRecord(value, source, `${label} must be an object`);
  rejectUnknownKeys(object, PROCESS_IDENTITY_KEYS, source);
  const pid = requireInteger(object, 'pid', source, 1, Number.MAX_SAFE_INTEGER);
  const startTime = requireString(object, 'startTime', source, allowEmptyStart);
  return { pid, startTime };
}

function validateJobValue(value: unknown, source: string): Job {
  const object = asRecord(value, source, 'job must be an object');
  rejectUnknownKeys(object, JOB_KEYS, source);
  const id = requireString(object, 'id', source);
  const files = requireStringList(object, 'files', source);
  const backend = requireString(object, 'backend', source);
  if (!JOB_BACKENDS.includes(backend as Job['backend'])) {
    fail(source, `backend must be one of ${JOB_BACKENDS.join(', ')}`);
  }
  const weight = requireInteger(
    object,
    'weight',
    source,
    1,
    SCHEDULER_MAX_WEIGHT,
  );
  const workers = requireInteger(
    object,
    'workers',
    source,
    1,
    SCHEDULER_MAX_WORKERS,
  );
  const scopes = requireScopeList(object, 'scopes', source);
  for (const flag of ['needsSlot', 'garage', 'realtime'] as const) {
    if (typeof object[flag] !== 'boolean') {
      fail(source, `${flag} must be a boolean`);
    }
  }
  return {
    id,
    files,
    backend: backend as Job['backend'],
    weight,
    workers,
    scopes,
    needsSlot: object.needsSlot as boolean,
    garage: object.garage as boolean,
    realtime: object.realtime as boolean,
  };
}

function validateJob(job: Job): void {
  const value = asRecord(job, 'scheduler job', 'expected an object');
  rejectUnknownKeys(value, JOB_KEYS, 'scheduler job');
  requireString(value, 'id', 'scheduler job');
  requireStringList(value, 'files', 'scheduler job');
  const backend = requireString(value, 'backend', 'scheduler job');
  if (!JOB_BACKENDS.includes(backend as Job['backend'])) {
    fail('scheduler job', `backend must be one of ${JOB_BACKENDS.join(', ')}`);
  }
  requireInteger(value, 'weight', 'scheduler job', 1, SCHEDULER_MAX_WEIGHT);
  requireInteger(value, 'workers', 'scheduler job', 1, SCHEDULER_MAX_WORKERS);
  const scopes = requireScopeList(value, 'scopes', 'scheduler job');
  for (const scope of scopes) {
    if (/\s/.test(scope)) {
      fail('scheduler job', `scope "${scope}" must not contain whitespace`);
    }
  }
  for (const flag of ['needsSlot', 'garage', 'realtime'] as const) {
    if (typeof value[flag] !== 'boolean') {
      fail('scheduler job', `${flag} must be a boolean`);
    }
  }
  if (job.backend === 'fast' && job.needsSlot) {
    fail('scheduler job', 'fast jobs must not require a slot');
  }
}

function validateOptions(options: Options): void {
  const value = asRecord(options, 'scheduler options', 'expected an object');
  const unknown = Object.keys(value).filter(
    (key) => !['maxWorkers', 'waitTimeout', 'slot', 'autoStart'].includes(key),
  );
  if (unknown.length > 0) {
    fail('scheduler options', `unexpected keys: ${unknown.join(', ')}`);
  }
  requireInteger(
    value,
    'maxWorkers',
    'scheduler options',
    1,
    SCHEDULER_MAX_WORKERS,
  );
  requireInteger(
    value,
    'waitTimeout',
    'scheduler options',
    1,
    SCHEDULER_MAX_WAIT_TIMEOUT_MS,
  );
  if (options.slot !== undefined && !isSlot(options.slot)) {
    fail('scheduler options', 'slot must be "t1" or "t2"');
  }
  if (
    options.autoStart !== undefined &&
    typeof options.autoStart !== 'boolean'
  ) {
    fail('scheduler options', 'autoStart must be a boolean');
  }
}

function normalizeSlots(slots: readonly Slot[]): Slot[] {
  if (!Array.isArray(slots)) fail('scheduler slots', 'expected an array');
  const unique = new Set<Slot>();
  for (const slot of slots) {
    if (!isSlot(slot))
      fail('scheduler slots', `unsupported slot "${String(slot)}"`);
    unique.add(slot);
  }
  return [...unique].sort();
}

function validateReservationValue(
  value: unknown,
  source: string,
): ReservationRecord {
  const object = asRecord(value, source, 'expected a reservation object');
  rejectUnknownKeys(object, RESERVATION_KEYS, source);
  if (object.schemaVersion !== SCHEDULER_SCHEMA_VERSION) {
    fail(source, `schemaVersion must be ${SCHEDULER_SCHEMA_VERSION}`);
  }
  const token = requireString(object, 'token', source);
  if (/\s/.test(token)) fail(source, 'token must not contain whitespace');
  const marker = requireString(object, 'marker', source);
  if (/\s/.test(marker)) fail(source, 'marker must not contain whitespace');
  if (marker !== token) fail(source, 'marker must exactly match token');
  const owner = validateProcessIdentity(object.owner, source, 'owner', true);
  const state = requireString(object, 'state', source);
  if (state !== 'spawning' && state !== 'running') {
    fail(source, 'state must be "spawning" or "running"');
  }
  let child: ProcessIdentity | null = null;
  if (object.child !== null) {
    child = validateProcessIdentity(object.child, source, 'child');
  }
  if (state === 'running' && child === null) {
    fail(source, 'running reservation must record child identity');
  }
  if (state === 'spawning' && child !== null) {
    fail(source, 'spawning reservation must not record child identity');
  }
  const jobId = requireString(object, 'jobId', source);
  const files = requireStringList(object, 'files', source);
  const backend = requireString(object, 'backend', source);
  if (!JOB_BACKENDS.includes(backend as Job['backend'])) {
    fail(source, `backend must be one of ${JOB_BACKENDS.join(', ')}`);
  }
  const weight = requireInteger(
    object,
    'weight',
    source,
    1,
    SCHEDULER_MAX_WEIGHT,
  );
  const workers = requireInteger(
    object,
    'workers',
    source,
    1,
    SCHEDULER_MAX_WORKERS,
  );
  const scopes = requireScopeList(object, 'scopes', source);
  let slot: Slot | null = null;
  if (object.slot !== null) {
    if (!isSlot(object.slot)) fail(source, 'slot must be "t1", "t2", or null');
    slot = object.slot;
    if (!scopes.includes(`slot:${slot}`)) {
      fail(source, `slot ${slot} must be represented in scopes`);
    }
  }
  for (const scope of scopes) {
    if (!scope.startsWith('slot:')) continue;
    if (slot === null || scope !== `slot:${slot}`) {
      fail(
        source,
        `slot scope "${scope}" requires matching slot "${slot ?? 'null'}"`,
      );
    }
  }
  const createdAt = requireTimestamp(object, 'createdAt', source);
  const updatedAt = requireTimestamp(object, 'updatedAt', source);
  return {
    schemaVersion: SCHEDULER_SCHEMA_VERSION,
    token,
    marker,
    owner,
    state,
    child,
    jobId,
    files,
    backend: backend as Job['backend'],
    weight,
    workers,
    scopes,
    slot,
    createdAt,
    updatedAt,
  };
}

function validateQueueEntry(value: unknown, source: string): QueueEntry {
  const object = asRecord(value, source, 'expected a queue entry object');
  rejectUnknownKeys(object, QUEUE_ENTRY_KEYS, source);
  const token = requireString(object, 'token', source);
  if (/\s/.test(token)) fail(source, 'token must not contain whitespace');
  const owner = validateProcessIdentity(object.owner, source, 'owner', true);
  const requester = requireString(object, 'requester', source);
  const seq = requireInteger(object, 'seq', source, 1, Number.MAX_SAFE_INTEGER);
  const enqueuedAt = object.enqueuedAt;
  const expiresAt = object.expiresAt;
  if (typeof enqueuedAt !== 'number' || !Number.isFinite(enqueuedAt)) {
    fail(source, 'enqueuedAt must be a finite number');
  }
  if (typeof expiresAt !== 'number' || !Number.isFinite(expiresAt)) {
    fail(source, 'expiresAt must be a finite number');
  }
  if (expiresAt < enqueuedAt) {
    fail(source, 'expiresAt must not precede enqueuedAt');
  }
  const maxWorkers = requireInteger(
    object,
    'maxWorkers',
    source,
    1,
    SCHEDULER_MAX_WORKERS,
  );
  let requestedSlot: Slot | null = null;
  if (object.requestedSlot !== null) {
    if (!isSlot(object.requestedSlot)) {
      fail(source, 'requestedSlot must be "t1", "t2", or null');
    }
    requestedSlot = object.requestedSlot;
  }
  if (!Array.isArray(object.candidateSlots)) {
    fail(source, 'candidateSlots must be an array');
  }
  const candidateSlots: Slot[] = [];
  for (const slot of object.candidateSlots) {
    if (!isSlot(slot)) fail(source, 'candidateSlots entries must be t1 or t2');
    candidateSlots.push(slot);
  }
  const job = validateJobValue(object.job, `${source} job`);
  return {
    token,
    owner,
    requester,
    seq,
    enqueuedAt,
    expiresAt,
    maxWorkers,
    requestedSlot,
    candidateSlots,
    job,
  };
}

function validateQueueValue(value: unknown, source: string): QueueState {
  const object = asRecord(value, source, 'expected a queue object');
  rejectUnknownKeys(object, QUEUE_KEYS, source);
  if (object.schemaVersion !== SCHEDULER_SCHEMA_VERSION) {
    fail(source, `schemaVersion must be ${SCHEDULER_SCHEMA_VERSION}`);
  }
  const nextSeq = requireInteger(
    object,
    'nextSeq',
    source,
    1,
    Number.MAX_SAFE_INTEGER,
  );
  if (!Array.isArray(object.entries)) fail(source, 'entries must be an array');
  const entries: QueueEntry[] = [];
  const tokens = new Set<string>();
  for (const raw of object.entries) {
    const entry = validateQueueEntry(raw, source);
    if (tokens.has(entry.token)) {
      fail(source, `duplicate queue token ${entry.token}`);
    }
    tokens.add(entry.token);
    entries.push(entry);
  }
  return { schemaVersion: SCHEDULER_SCHEMA_VERSION, nextSeq, entries };
}

function currentUserId(): number | null {
  if (typeof process.geteuid === 'function') return process.geteuid();
  if (typeof process.getuid === 'function') return process.getuid();
  return null;
}

function assertCurrentUserOwnership(stat: Stats, path: string): void {
  const uid = currentUserId();
  if (uid !== null && stat.uid !== uid) {
    throw new Error(
      `Scheduler admission path ${path} is owned by uid ${stat.uid}, not the current user (${uid})`,
    );
  }
}

function ensureOwnedDirectory(path: string, shared = false): void {
  let stat: Stats | null = null;
  try {
    stat = lstatSync(path);
  } catch (error) {
    if (!(
      error instanceof Error &&
      'code' in error &&
      error.code === 'ENOENT'
    )) {
      throw error;
    }
  }
  if (stat === null) {
    mkdirSync(path, { recursive: true, mode: PRIVATE_DIR_MODE });
    stat = lstatSync(path);
  }
  if (stat.isSymbolicLink() || !stat.isDirectory()) {
    throw new Error(
      `Scheduler admission directory ${path} must be a regular directory`,
    );
  }
  assertCurrentUserOwnership(stat, path);
  if (shared && (stat.mode & 0o022) !== 0) {
    throw new Error(`Unsafe writable scheduler ancestor: ${path}`);
  }
  if (!shared && (stat.mode & 0o777) !== PRIVATE_DIR_MODE) {
    chmodSync(path, PRIVATE_DIR_MODE);
  }
}

function ensureRoot(root: string): void {
  if (resolve(root) === fixedAdmissionRoot()) {
    let cursor = canonicalHomeDirectory();
    for (const segment of ADMISSION_ROOT_SEGMENTS) {
      cursor = join(cursor, segment);
      ensureOwnedDirectory(cursor, cursor !== root);
    }
  }
  ensureOwnedDirectory(root);
  ensureOwnedDirectory(join(root, 'leases'));
  ensureOwnedDirectory(join(root, 'events'));
}

export function schedulerRunsDirectory(): string {
  const root = resolveAdmissionRoot();
  ensureRoot(root);
  const runs = join(root, 'runs');
  ensureOwnedDirectory(runs);
  return runs;
}

function writeJsonAtomic(path: string, value: unknown): void {
  const directory = dirname(path);
  const tempPath = join(
    directory,
    `.${basename(path)}.tmp-${process.pid}-${randomBytes(6).toString('hex')}`,
  );
  const data = `${JSON.stringify(value, null, 2)}\n`;
  const fd = openSync(tempPath, 'wx', PRIVATE_FILE_MODE);
  try {
    writeFileSync(fd, data);
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
  try {
    chmodSync(tempPath, PRIVATE_FILE_MODE);
    renameSync(tempPath, path);
  } catch (error) {
    try {
      unlinkSync(tempPath);
    } catch {
      // Temp cleanup is best effort; the original failure matters.
    }
    throw error;
  }
  try {
    const directoryFd = openSync(directory, 'r');
    try {
      fsyncSync(directoryFd);
    } finally {
      closeSync(directoryFd);
    }
  } catch {
    // Directory fsync is unsupported on some filesystems; the rename is done.
  }
}

function reservationPath(root: string, token: string): string {
  return join(root, 'leases', `${token}.json`);
}

function fencePath(root: string, token: string): string {
  return join(root, 'leases', `${token}.fence`);
}

function queuePath(root: string): string {
  return join(root, 'queue.json');
}

function readJsonFile(path: string, source: string): unknown {
  const stat = lstatSync(path);
  if (stat.isSymbolicLink() || !stat.isFile()) {
    throw new Error(`Invalid ${source}: ${path} must be a regular file`);
  }
  assertCurrentUserOwnership(stat, path);
  let text: string;
  try {
    text = readFileSync(path, 'utf8');
  } catch (error) {
    throw new Error(`Cannot read ${source} ${path}: ${errorMessage(error)}`);
  }
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new Error(`Malformed JSON in ${source} ${path}`);
  }
}

function readReservationFile(root: string, token: string): ReservationRecord {
  const path = reservationPath(root, token);
  if (!existsSync(path)) {
    throw new Error(`Scheduler reservation ${token} does not exist at ${path}`);
  }
  const record = validateReservationValue(
    readJsonFile(path, 'scheduler reservation'),
    `scheduler reservation ${path}`,
  );
  if (record.token !== token) {
    throw new Error(
      `Invalid scheduler reservation ${path}: token does not match filename`,
    );
  }
  return record;
}

function writeReservation(root: string, record: ReservationRecord): void {
  writeJsonAtomic(reservationPath(root, record.token), record);
}

function listReservations(root: string): ReservationRecord[] {
  const leasesDir = join(root, 'leases');
  if (!existsSync(leasesDir)) return [];
  const names = readdirSync(leasesDir).sort();
  const records: ReservationRecord[] = [];
  for (const name of names) {
    if (name.startsWith('.')) continue;
    if (!name.endsWith('.json')) continue;
    const path = join(leasesDir, name);
    const record = validateReservationValue(
      readJsonFile(path, 'scheduler reservation'),
      `scheduler reservation ${path}`,
    );
    if (name !== `${record.token}.json`) {
      throw new Error(
        `Invalid scheduler reservation ${path}: filename does not match token`,
      );
    }
    records.push(record);
  }
  return records;
}

function readQueue(root: string): { existed: boolean; state: QueueState } {
  const path = queuePath(root);
  if (!existsSync(path)) {
    return {
      existed: false,
      state: {
        schemaVersion: SCHEDULER_SCHEMA_VERSION,
        nextSeq: 1,
        entries: [],
      },
    };
  }
  const state = validateQueueValue(
    readJsonFile(path, 'scheduler queue'),
    `scheduler queue ${path}`,
  );
  return { existed: true, state };
}

function writeQueue(root: string, state: QueueState): void {
  writeJsonAtomic(queuePath(root), state);
}

function withAdmissionLock<T>(
  root: string,
  fn: () => T,
  timeoutMs = ADMISSION_LOCK_TIMEOUT_MS,
): T {
  ensureRoot(root);
  return withFileLock(join(root, 'admission.lock'), fn, {
    timeoutMs: Math.max(0, Math.min(timeoutMs, ADMISSION_LOCK_TIMEOUT_MS)),
    pollMs: LOCK_POLL_MS,
  });
}

function productionFenceHeld(path: string): boolean {
  try {
    const handle = acquireFileLock(path, { timeoutMs: 0, pollMs: 1 });
    handle.release();
    return false;
  } catch (error) {
    if (
      error instanceof Error &&
      error.message.startsWith('Timed out after 0ms waiting for file lock')
    ) {
      return true;
    }
    throw error;
  }
}

function platformRunnerActive(slot: Slot): RunnerActivity {
  try {
    const config = resolveConfig(undefined, {
      ...process.env,
      ISE_TEST_ENV: slot,
    });
    if (getLeaseState(config).status !== 'none') return 'active';
    if (readRunRecord(config) !== null) return 'active';
    return 'inactive';
  } catch {
    return 'unavailable';
  }
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Parses `ps eww` output for processes carrying the scheduler reservation
 * marker. `ISE_RUNNER_INVOCATION_MARKER` is deliberately never accepted as
 * scheduler proof.
 */
export function parseSchedulerMarkerProcesses(
  output: string,
  marker: string,
): number[] {
  if (marker.trim() === '' || /\s/.test(marker)) {
    throw new Error('scheduler marker must be non-empty without whitespace');
  }
  const pattern = new RegExp(
    `(?:^|\\s)${SCHEDULER_MARKER_ENV}=(["']?)${escapeRegExp(marker)}\\1(?=\\s|$)`,
  );
  const pids = new Set<number>();
  for (const line of output.split('\n')) {
    const match = /^\s*(\d+)\s+(.*)$/.exec(line);
    if (!match) continue;
    if (!pattern.test(match[2] as string)) continue;
    const pid = Number(match[1]);
    if (Number.isInteger(pid) && pid > 0) pids.add(pid);
  }
  return [...pids].sort((a, b) => a - b);
}

/** Read-only, marker-parameterized scheduler process scanner. */
export function scanSchedulerMarkerProcesses(marker: string): number[] {
  if (marker.trim() === '' || /\s/.test(marker)) {
    throw new Error('scheduler marker must be non-empty without whitespace');
  }
  const result = Bun.spawnSync({
    cmd: ['ps', 'eww', '-ax'],
    stdout: 'pipe',
    stderr: 'pipe',
    timeout: 5_000,
  });
  if (result.exitCode !== 0) {
    const detail = result.stderr.toString().trim();
    throw new Error(
      `process scan failed with exit ${result.exitCode}${
        detail ? `: ${detail.slice(0, 200)}` : ''
      }`,
    );
  }
  return parseSchedulerMarkerProcesses(result.stdout.toString(), marker);
}

function normalizeMarkerPids(pids: readonly number[]): number[] {
  if (!Array.isArray(pids)) {
    throw new Error('marker scan returned a malformed pid list');
  }
  const unique = new Set<number>();
  for (const pid of pids) {
    if (!Number.isInteger(pid) || pid <= 0) {
      throw new Error('marker scan returned an invalid pid');
    }
    unique.add(pid);
  }
  return [...unique].sort((a, b) => a - b);
}

function waitForWake(
  root: string,
  ms: number,
  signal: AbortSignal,
): Promise<void> {
  if (signal.aborted) return Promise.reject(abortError());
  if (ms <= 0) return Promise.resolve();
  const { promise, resolve, reject } = Promise.withResolvers<void>();
  let settled = false;
  let watcher: FSWatcher | null = null;
  const finish = (error?: Error): void => {
    if (settled) return;
    settled = true;
    clearTimeout(timer);
    watcher?.close();
    signal.removeEventListener('abort', onAbort);
    if (error !== undefined) reject(error);
    else resolve();
  };
  const onAbort = (): void => finish(abortError());
  signal.addEventListener('abort', onAbort, { once: true });
  // Safety recheck so a missed filesystem event cannot consume the deadline.
  const timer = setTimeout(() => finish(), Math.min(ms, WAKE_FALLBACK_MS));
  try {
    const eventsDir = join(root, 'events');
    ensureOwnedDirectory(eventsDir);
    watcher = watch(eventsDir, () => finish());
    watcher.on('error', () => {
      // Fallback timer still rechecks state before the deadline.
    });
  } catch {
    // Fallback timer still rechecks state before the deadline.
  }
  return promise;
}

function notifyWaiters(root: string): void {
  try {
    const eventsDir = join(root, 'events');
    ensureOwnedDirectory(eventsDir);
    writeFileSync(join(eventsDir, 'wake'), `${Date.now()}\n`, {
      mode: PRIVATE_FILE_MODE,
    });
  } catch {
    // Waiters always recheck before their deadline; notification is best effort.
  }
}

function resolveSeam(): Seam {
  const hooks = testHooks ?? {};
  const root =
    hooks.root !== undefined ? resolve(hooks.root) : fixedAdmissionRoot();
  return {
    root,
    env: hooks.env ?? process.env,
    now: hooks.now ?? (() => Date.now()),
    sleep: hooks.sleep ?? ((ms, signal) => waitForWake(root, ms, signal)),
    getProcessStartTime:
      hooks.getProcessStartTime ?? platformGetProcessStartTime,
    isProcessAlive: hooks.isProcessAlive ?? platformIsProcessAlive,
    currentProcessIdentity:
      hooks.currentProcessIdentity ?? platformCurrentProcessIdentity,
    scanMarker: hooks.scanMarker ?? scanSchedulerMarkerProcesses,
    runnerActive: hooks.runnerActive ?? platformRunnerActive,
    isFenceHeld: hooks.isFenceHeld ?? productionFenceHeld,
    samplePressure: hooks.samplePressure ?? sampleHostPressure,
  };
}

function sameIdentity(a: ProcessIdentity, b: ProcessIdentity): boolean {
  return a.pid === b.pid && a.startTime === b.startTime;
}

function buildOccupancy(records: readonly ReservationRecord[]): Occupancy {
  let workers = 0;
  let weight = 0;
  const scopes = new Map<string, ReservationRecord>();
  let lifecycleHolder: ReservationRecord | null = null;
  for (const record of records) {
    workers += record.workers;
    weight += record.weight;
    for (const scope of record.scopes) {
      if (!scopes.has(scope)) scopes.set(scope, record);
    }
    if (record.scopes.includes('host:lifecycle')) lifecycleHolder = record;
  }
  return {
    count: records.length,
    workers,
    weight,
    scopes,
    lifecycleHolder,
  };
}

function baseScopesFor(job: Job): string[] {
  const scopes = new Set<string>(job.scopes);
  if (job.backend === 'e2e' || job.realtime) scopes.add('lane:e2e');
  if (job.garage) scopes.add('host:docker');
  return [...scopes].sort();
}

function jobRequiresSlot(job: Job): boolean {
  return job.backend !== 'fast';
}

function safeRunnerActivity(slot: Slot, seam: Seam): RunnerActivity {
  try {
    return seam.runnerActive(slot);
  } catch {
    return 'unavailable';
  }
}

function effectiveWorkerCap(
  maxWorkers: number,
  pressure: HostPressure,
): number {
  const requested = Math.min(maxWorkers, SCHEDULER_MAX_WORKERS);
  if (pressure.level !== 'healthy') {
    return Math.min(requested, SCHEDULER_PRESSURE_MAX_WORKERS);
  }
  const ceiling =
    maxWorkers >= SCHEDULER_ADAPTIVE_MAX_WORKERS
      ? SCHEDULER_ADAPTIVE_MAX_WORKERS
      : SCHEDULER_NORMAL_MAX_WORKERS;
  return Math.min(requested, ceiling);
}

function pressureNote(pressure: HostPressure): string {
  return pressure.level === 'healthy'
    ? ''
    : ` (host ${pressure.level}: ${pressure.reason})`;
}

/** Pressure probes run outside the admission lock and fall back fail-safe. */
function samplePressure(seam: Seam): HostPressure {
  try {
    const sample = seam.samplePressure();
    if (
      sample.level !== 'healthy' &&
      sample.level !== 'pressured' &&
      sample.level !== 'unknown'
    ) {
      return { level: 'unknown', reason: 'invalid host pressure sample' };
    }
    return sample;
  } catch (error) {
    return {
      level: 'unknown',
      reason: `host pressure sample failed: ${errorMessage(error)}`,
    };
  }
}

function evaluateRequest(
  descriptor: RequestDescriptor,
  occupancy: Occupancy,
  seam: Seam,
  pressure: HostPressure,
): Evaluation {
  const workerCap = effectiveWorkerCap(descriptor.maxWorkers, pressure);
  const weightCap = Math.min(
    SCHEDULER_OPERATIVE_MAX_WEIGHT,
    SCHEDULER_MAX_WEIGHT,
  );
  const { job } = descriptor;
  if (job.workers > workerCap) {
    return {
      grantable: false,
      slot: null,
      scopes: [],
      reason: `job requires ${job.workers} workers but effective cap is ${workerCap}${pressureNote(pressure)}`,
      capacityBlocked: false,
    };
  }
  if (job.weight > weightCap) {
    return {
      grantable: false,
      slot: null,
      scopes: [],
      reason: `job requires weight ${job.weight} but effective weight cap is ${weightCap}${pressureNote(pressure)}`,
      capacityBlocked: false,
    };
  }
  const baseScopes = baseScopesFor(job);
  const wantsLifecycle = baseScopes.includes('host:lifecycle');
  if (wantsLifecycle && occupancy.count > 0) {
    return {
      grantable: false,
      slot: null,
      scopes: [],
      reason: 'host lifecycle is exclusive and another worker is active',
      capacityBlocked: false,
    };
  }
  if (!wantsLifecycle && occupancy.lifecycleHolder !== null) {
    return {
      grantable: false,
      slot: null,
      scopes: [],
      reason: `host lifecycle is held by reservation ${occupancy.lifecycleHolder.token}`,
      capacityBlocked: false,
    };
  }
  const slotsToTry: Array<Slot | null> = descriptor.requiresSlot
    ? descriptor.candidateSlots.filter(
        (slot) =>
          descriptor.requestedSlot === null ||
          slot === descriptor.requestedSlot,
      )
    : [null];
  let capacityBlocked = false;
  let firstReason = '';
  for (const slot of slotsToTry) {
    const scopes = [...baseScopes];
    if (slot !== null) scopes.push(`slot:${slot}`);
    const uniqueScopes = [...new Set(scopes)].sort();
    let conflict: string | null = null;
    for (const scope of uniqueScopes) {
      const holder = occupancy.scopes.get(scope);
      if (holder !== undefined) {
        conflict = `scope ${scope} is held by reservation ${holder.token}`;
        break;
      }
    }
    if (conflict !== null) {
      if (firstReason === '') firstReason = conflict;
      continue;
    }
    if (slot !== null) {
      const activity = safeRunnerActivity(slot, seam);
      if (activity !== 'inactive') {
        if (firstReason === '') {
          firstReason = `slot ${slot} runner ownership is ${activity}`;
        }
        continue;
      }
    }
    const nextWorkers = occupancy.workers + job.workers;
    const nextWeight = occupancy.weight + job.weight;
    if (nextWorkers > workerCap || nextWeight > weightCap) {
      capacityBlocked = true;
      if (firstReason === '') {
        firstReason = `capacity would be ${nextWorkers}/${workerCap} workers and ${nextWeight}/${weightCap} weight${pressureNote(pressure)}`;
      }
      continue;
    }
    return {
      grantable: true,
      slot,
      scopes: uniqueScopes,
      reason: '',
      capacityBlocked: false,
    };
  }
  return {
    grantable: false,
    slot: null,
    scopes: [],
    reason:
      firstReason ||
      (descriptor.requiresSlot
        ? 'no ready test environment slot available'
        : 'resources unavailable'),
    capacityBlocked,
  };
}

function descriptorFromEntry(entry: QueueEntry): RequestDescriptor {
  return {
    job: entry.job,
    requiresSlot: jobRequiresSlot(entry.job),
    candidateSlots: entry.candidateSlots,
    requestedSlot: entry.requestedSlot,
    maxWorkers: entry.maxWorkers,
  };
}

function fairOrder(entries: readonly QueueEntry[]): QueueEntry[] {
  const groups = new Map<string, QueueEntry[]>();
  for (const entry of [...entries].sort((a, b) => a.seq - b.seq)) {
    const group = groups.get(entry.requester);
    if (group === undefined) groups.set(entry.requester, [entry]);
    else group.push(entry);
  }
  const orderedGroups = [...groups.values()].sort(
    (a, b) => (a[0]?.seq ?? 0) - (b[0]?.seq ?? 0),
  );
  const result: QueueEntry[] = [];
  let index = 0;
  for (;;) {
    let added = false;
    for (const group of orderedGroups) {
      const item = group[index];
      if (item !== undefined) {
        result.push(item);
        added = true;
      }
    }
    if (!added) break;
    index += 1;
  }
  return result;
}

type MarkerProbe = readonly number[] | null;

function probeCandidateMarkers(seam: Seam): Map<string, MarkerProbe> {
  const probes = new Map<string, MarkerProbe>();
  let records: ReservationRecord[];
  try {
    records = listReservations(seam.root);
  } catch {
    // Malformed state still fails closed under the admission lock.
    return probes;
  }
  for (const record of records) {
    try {
      if (seam.isProcessAlive(record.owner)) continue;
      if (record.child !== null && seam.isProcessAlive(record.child)) continue;
    } catch {
      continue;
    }
    try {
      probes.set(
        record.token,
        normalizeMarkerPids(seam.scanMarker(record.marker)),
      );
    } catch {
      probes.set(record.token, null);
    }
  }
  return probes;
}

function recoverReservations(
  seam: Seam,
  markerProbes: ReadonlyMap<string, MarkerProbe>,
): ReservationRecord[] {
  const live: ReservationRecord[] = [];
  for (const record of listReservations(seam.root)) {
    let fenceHeld = false;
    try {
      fenceHeld = seam.isFenceHeld(fencePath(seam.root, record.token));
    } catch {
      // Unreadable fence state fails closed: retain the reservation.
      live.push(record);
      continue;
    }
    let ownerAlive = true;
    try {
      ownerAlive = seam.isProcessAlive(record.owner);
    } catch {
      live.push(record);
      continue;
    }
    if (fenceHeld || ownerAlive) {
      live.push(record);
      continue;
    }
    if (record.child !== null) {
      let childAlive = true;
      try {
        childAlive = seam.isProcessAlive(record.child);
      } catch {
        live.push(record);
        continue;
      }
      if (childAlive) {
        live.push(record);
        continue;
      }
    }
    const markerProbe = markerProbes.get(record.token);
    if (markerProbe === undefined || markerProbe === null) {
      // No proof the unknown child is gone: retain and keep counting it.
      live.push(record);
      continue;
    }
    if (markerProbe.length > 0) {
      live.push(record);
      continue;
    }
    if (record.slot !== null) {
      const activity = safeRunnerActivity(record.slot, seam);
      if (activity !== 'inactive') {
        live.push(record);
        continue;
      }
    }
    // Proof is complete: reclaim the dead reservation exactly once.
    try {
      unlinkSync(reservationPath(seam.root, record.token));
    } catch (error) {
      if (!(
        error instanceof Error &&
        'code' in error &&
        error.code === 'ENOENT'
      )) {
        throw error;
      }
    }
    try {
      unlinkSync(fencePath(seam.root, record.token));
    } catch (error) {
      if (!(
        error instanceof Error &&
        'code' in error &&
        error.code === 'ENOENT'
      )) {
        throw error;
      }
    }
  }
  return live;
}

function reapQueue(
  state: QueueState,
  seam: Seam,
): { changed: boolean; state: QueueState } {
  const now = seam.now();
  const entries: QueueEntry[] = [];
  for (const entry of state.entries) {
    let ownerAlive = true;
    try {
      ownerAlive = seam.isProcessAlive(entry.owner);
    } catch {
      entries.push(entry);
      continue;
    }
    if (!ownerAlive || now >= entry.expiresAt) continue;
    entries.push(entry);
  }
  return {
    changed: entries.length !== state.entries.length,
    state: {
      schemaVersion: SCHEDULER_SCHEMA_VERSION,
      nextSeq: state.nextSeq,
      entries,
    },
  };
}

interface AcquireAttemptInput {
  token: string;
  owner: ProcessIdentity;
  descriptor: RequestDescriptor;
  enqueuedAt: number;
  expiresAt: number;
}

type AcquireAttemptResult =
  | { kind: 'granted'; record: ReservationRecord; fence: FileLockHandle }
  | { kind: 'waiting'; reason: string };

function attemptAcquire(
  seam: Seam,
  input: AcquireAttemptInput,
  pressure: HostPressure,
  markerProbes: ReadonlyMap<string, MarkerProbe>,
): AcquireAttemptResult {
  const live = recoverReservations(seam, markerProbes);
  const occupancy = buildOccupancy(live);
  const loaded = readQueue(seam.root);
  const reaped = reapQueue(loaded.state, seam);
  let entries = reaped.state.entries;
  let nextSeq = reaped.state.nextSeq;
  const queueDirty = reaped.changed;
  if (seam.now() >= input.expiresAt) {
    if (queueDirty) {
      writeQueue(seam.root, {
        schemaVersion: SCHEDULER_SCHEMA_VERSION,
        nextSeq,
        entries,
      });
    }
    return { kind: 'waiting', reason: 'admission deadline elapsed' };
  }

  const persistedSelf = entries.some((entry) => entry.token === input.token);
  if (!persistedSelf) {
    const selfEntry: QueueEntry = {
      token: input.token,
      owner: input.owner,
      requester: `${input.owner.pid}:${input.owner.startTime}`,
      seq: nextSeq,
      enqueuedAt: input.enqueuedAt,
      expiresAt: input.expiresAt,
      maxWorkers: input.descriptor.maxWorkers,
      requestedSlot: input.descriptor.requestedSlot,
      candidateSlots: input.descriptor.requiresSlot
        ? [...input.descriptor.candidateSlots]
        : [],
      job: input.descriptor.job,
    };
    nextSeq += 1;
    entries = [...entries, selfEntry];
  }
  const ordered = fairOrder(entries);
  const selfIndex = ordered.findIndex((entry) => entry.token === input.token);
  const selfEntry = ordered[selfIndex];
  if (selfEntry === undefined) {
    throw new Error(`Scheduler queue lost waiter ${input.token}`);
  }
  const now = seam.now();
  let yieldReason: string | null = null;
  for (let index = 0; index < selfIndex; index += 1) {
    const earlier = ordered[index];
    if (earlier === undefined) continue;
    const earlierEval = evaluateRequest(
      descriptorFromEntry(earlier),
      occupancy,
      seam,
      pressure,
    );
    if (earlierEval.grantable) {
      yieldReason = `waiting for earlier request ${earlier.token}`;
      break;
    }
    if (
      now - earlier.enqueuedAt >= FAIRNESS_AGE_MS &&
      earlierEval.capacityBlocked
    ) {
      yieldReason = `reserving capacity for older request ${earlier.token}`;
      break;
    }
  }
  const selfEval = evaluateRequest(input.descriptor, occupancy, seam, pressure);
  if (yieldReason === null && selfEval.grantable) {
    const finalEntries = entries.filter((entry) => entry.token !== input.token);
    const needQueueWrite =
      queueDirty ||
      persistedSelf ||
      finalEntries.length !== loaded.state.entries.length;
    if (needQueueWrite) {
      writeQueue(seam.root, {
        schemaVersion: SCHEDULER_SCHEMA_VERSION,
        nextSeq,
        entries: finalEntries,
      });
    }
    const fence = acquireFileLock(fencePath(seam.root, input.token), {
      timeoutMs: Math.max(0, Math.min(5_000, input.expiresAt - seam.now())),
      pollMs: LOCK_POLL_MS,
    });
    if (seam.now() >= input.expiresAt) {
      fence.release();
      return { kind: 'waiting', reason: 'admission deadline elapsed' };
    }
    try {
      const timestamp = new Date(seam.now()).toISOString();
      const record: ReservationRecord = {
        schemaVersion: SCHEDULER_SCHEMA_VERSION,
        token: input.token,
        marker: input.token,
        owner: input.owner,
        state: 'spawning',
        child: null,
        jobId: input.descriptor.job.id,
        files: [...input.descriptor.job.files],
        backend: input.descriptor.job.backend,
        weight: input.descriptor.job.weight,
        workers: input.descriptor.job.workers,
        scopes: [...selfEval.scopes],
        slot: selfEval.slot,
        createdAt: timestamp,
        updatedAt: timestamp,
      };
      writeReservation(seam.root, record);
      return { kind: 'granted', record, fence };
    } catch (error) {
      fence.release();
      throw error;
    }
  }
  writeQueue(seam.root, {
    schemaVersion: SCHEDULER_SCHEMA_VERSION,
    nextSeq,
    entries,
  });
  return {
    kind: 'waiting',
    reason: yieldReason ?? selfEval.reason,
  };
}

function removeQueuedEntry(
  root: string,
  token: string,
  timeoutMs = ADMISSION_LOCK_TIMEOUT_MS,
): void {
  withAdmissionLock(
    root,
    () => {
      const loaded = readQueue(root);
      if (!loaded.existed) return;
      const entries = loaded.state.entries.filter(
        (entry) => entry.token !== token,
      );
      if (entries.length !== loaded.state.entries.length) {
        writeQueue(root, {
          schemaVersion: SCHEDULER_SCHEMA_VERSION,
          nextSeq: loaded.state.nextSeq,
          entries,
        });
      }
    },
    timeoutMs,
  );
}

function makeGrant(
  seam: Seam,
  record: ReservationRecord,
  fence: FileLockHandle,
): Grant {
  const token = record.token;
  const owner = record.owner;
  let released = false;

  const grant: Grant = {
    token,
    ...(record.slot !== null ? { slot: record.slot } : {}),
    async running(pid: number): Promise<void> {
      if (!Number.isInteger(pid) || pid <= 0) {
        throw new Error('Scheduler child pid must be a positive integer');
      }
      if (released) {
        throw new Error(`Scheduler reservation ${token} was already released`);
      }
      withAdmissionLock(seam.root, () => {
        const current = readReservationFile(seam.root, token);
        if (!sameIdentity(current.owner, owner)) {
          throw new Error(
            `Scheduler reservation ${token} owner identity does not match`,
          );
        }
        if (current.state === 'running') {
          if (current.child !== null && current.child.pid === pid) return;
          throw new Error(
            `Scheduler reservation ${token} already records another child`,
          );
        }
        const startTime = seam.getProcessStartTime(pid);
        if (startTime === null || startTime.trim() === '') {
          // Keep spawning state fail-closed: recovery relies on marker proof.
          return;
        }
        const updated: ReservationRecord = {
          ...current,
          state: 'running',
          child: { pid, startTime },
          updatedAt: new Date(seam.now()).toISOString(),
        };
        writeReservation(seam.root, updated);
      });
    },
    async release(): Promise<void> {
      if (released) return;
      // Run the expensive process scan before taking the admission lock.
      let markerProbe: MarkerProbe = null;
      let scanFailure: string | null = null;
      try {
        markerProbe = normalizeMarkerPids(seam.scanMarker(token));
      } catch (error) {
        scanFailure = errorMessage(error);
      }
      let didRelease = false;
      withAdmissionLock(seam.root, () => {
        const current = readReservationFile(seam.root, token);
        if (current.token !== token || current.marker !== token) {
          throw new Error(
            `Scheduler reservation ${token} is not an exact-token match; refusing release`,
          );
        }
        if (!sameIdentity(current.owner, owner)) {
          throw new Error(
            `Scheduler reservation ${token} owner identity does not match`,
          );
        }
        const survivors: string[] = [];
        if (current.child !== null) {
          let childAlive = true;
          try {
            childAlive = seam.isProcessAlive(current.child);
          } catch {
            throw new Error(
              `Cannot verify child liveness for reservation ${token}; retaining reservation`,
            );
          }
          if (childAlive) {
            survivors.push(`child pid ${current.child.pid} is alive`);
          }
        }
        if (scanFailure !== null) {
          throw new Error(
            `Cannot verify scheduler marker ${current.marker} is gone (${scanFailure}); retaining reservation ${token}`,
          );
        }
        const markerPids = markerProbe ?? [];
        if (markerPids.length > 0) {
          survivors.push(
            `marker process(es) ${markerPids.join(', ')} still alive`,
          );
        }
        if (current.slot !== null) {
          const activity = safeRunnerActivity(current.slot, seam);
          if (activity !== 'inactive') {
            survivors.push(
              `slot ${current.slot} runner ownership is ${activity}`,
            );
          }
        }
        if (survivors.length > 0) {
          throw new Error(
            `Refusing to release scheduler reservation ${token} while survivors remain: ${survivors.join('; ')}`,
          );
        }
        unlinkSync(reservationPath(seam.root, token));
        fence.release();
        released = true;
        unlinkSync(fencePath(seam.root, token));
        didRelease = true;
      });
      if (didRelease) notifyWaiters(seam.root);
    },
  };
  return grant;
}

/**
 * Acquires an all-or-none host-global admission reservation. The returned
 * reservation is durable with state `spawning` and a unique marker before the
 * caller may spawn its worker. `running(pid)` records the child identity as
 * `running`; `release()` refuses while any child, marker process or runner
 * ownership survives.
 */
export async function acquire(
  job: Job,
  slots: Slot[],
  options: Options,
  signal: AbortSignal,
): Promise<Grant> {
  const seam = resolveSeam();
  validateJob(job);
  validateOptions(options);
  if (!(signal instanceof AbortSignal)) {
    throw new Error('Scheduler acquire requires an AbortSignal');
  }
  const markerInEnv = seam.env[SCHEDULER_MARKER_ENV];
  if (markerInEnv !== undefined && markerInEnv.trim() !== '') {
    throw new Error(
      `Nested test:auto scheduler invocation refused: ${SCHEDULER_MARKER_ENV} is already set`,
    );
  }
  if (signal.aborted) throw abortError();

  const normalizedSlots = normalizeSlots(slots);
  const requiresSlot = jobRequiresSlot(job);
  let candidateSlots: Slot[] = [];
  let requestedSlot: Slot | null = null;
  if (requiresSlot) {
    if (options.slot !== undefined) {
      if (!normalizedSlots.includes(options.slot)) {
        throw new Error(
          `Requested test environment slot ${options.slot} is not ready; without an explicit ready slot the job is blocked`,
        );
      }
      requestedSlot = options.slot;
      candidateSlots = [options.slot];
    } else {
      candidateSlots = normalizedSlots;
    }
    if (candidateSlots.length === 0) {
      throw new Error(
        'No ready test environment slot is available for this job; start t1/t2 explicitly with existing commands and retry',
      );
    }
  } else if (options.slot !== undefined) {
    // Fast work never consumes a slot; explicit slot is ignored only for fast.
    candidateSlots = [];
  }

  let pressure = samplePressure(seam);
  const workerCap = effectiveWorkerCap(options.maxWorkers, pressure);
  const weightCap = Math.min(
    SCHEDULER_OPERATIVE_MAX_WEIGHT,
    SCHEDULER_MAX_WEIGHT,
  );
  if (job.workers > workerCap) {
    throw new Error(
      `Scheduler job ${job.id} requires ${job.workers} workers but the effective cap is ${workerCap}${pressureNote(pressure)}`,
    );
  }
  if (job.weight > weightCap) {
    throw new Error(
      `Scheduler job ${job.id} requires weight ${job.weight} but the effective weight cap is ${weightCap}`,
    );
  }

  const owner = seam.currentProcessIdentity();
  if (
    !Number.isInteger(owner.pid) ||
    owner.pid <= 0 ||
    typeof owner.startTime !== 'string'
  ) {
    throw new Error('Scheduler owner identity is invalid');
  }
  const token = randomBytes(16).toString('hex');
  const startedAt = seam.now();
  const deadline = startedAt + options.waitTimeout;
  const descriptor: RequestDescriptor = {
    job,
    requiresSlot,
    candidateSlots,
    requestedSlot,
    maxWorkers: options.maxWorkers,
  };
  const attemptInput: AcquireAttemptInput = {
    token,
    owner,
    descriptor,
    enqueuedAt: startedAt,
    expiresAt: deadline,
  };
  let lastReason = 'resources unavailable';
  const busyError = (): Error =>
    new Error(
      `Scheduler busy: job ${job.id} was not started after ${options.waitTimeout}ms waiting (${lastReason})`,
    );

  try {
    for (;;) {
      if (signal.aborted) throw abortError();
      if (seam.now() >= deadline) throw busyError();
      const markerProbes = probeCandidateMarkers(seam);
      const outcome = withAdmissionLock(
        seam.root,
        () => attemptAcquire(seam, attemptInput, pressure, markerProbes),
        Math.max(0, deadline - seam.now()),
      );
      if (outcome.kind === 'granted') {
        notifyWaiters(seam.root);
        return makeGrant(seam, outcome.record, outcome.fence);
      }
      lastReason = outcome.reason;
      if (signal.aborted) throw abortError();
      const now = seam.now();
      if (now >= deadline) throw busyError();
      await seam.sleep(deadline - now, signal);
      pressure = samplePressure(seam);
    }
  } catch (error) {
    const normalized =
      error instanceof Error && error.message.startsWith('Timed out after')
        ? busyError()
        : error;
    try {
      removeQueuedEntry(seam.root, token, Math.max(0, deadline - seam.now()));
    } catch {
      // Queue entries also expire; preserve the primary admission error.
    }
    throw normalized;
  }
}
