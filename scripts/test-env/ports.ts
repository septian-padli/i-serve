import { randomBytes } from 'node:crypto';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import net from 'node:net';
import { join } from 'node:path';
import { acquireFileLock, withFileLock, type FileLockHandle } from './flock';
import { TEST_ENV_SCHEMA_VERSION, TEST_ENV_SLOTS, TestEnvError } from './types';
import type { SlotId, TestEnvConfig, TestEnvPorts } from './types';

type AvailabilityProbe = (port: number) => boolean | Promise<boolean>;

const REQUIRED_PORTS = 3;
const LOOPBACK = '127.0.0.1';
const PRIVATE_DIR_MODE = 0o700;
const PRIVATE_FILE_MODE = 0o600;
const PORT_ALLOCATION_LOCK_TIMEOUT_MS = 15_000;
const PORT_LOCK_POLL_MS = 10;
const MAX_EPHEMERAL_PORTS = 16;
const RESERVATION_ID = /^[a-f0-9]{16}$/;
const RESERVATION_KEYS = [
  'schemaVersion',
  'slot',
  'kind',
  'id',
  'ports',
  'updatedAt',
] as const;

interface PortReservationRecord {
  slot: SlotId;
  kind: 'persistent' | 'ephemeral';
  id: string;
  ports: number[];
  path: string;
}

export interface PortReservationHandle {
  id: string;
  path: string;
  ports: number[];
  release(): boolean;
}

export function isDevelopmentPort(
  config: TestEnvConfig,
  port: number,
): boolean {
  return config.developmentPorts.includes(port);
}

export function portReservationPath(config: TestEnvConfig): string {
  return join(config.stateRoot, 'ports', `${config.slot}.json`);
}

export function portReservationGuardPath(config: TestEnvConfig): string {
  return join(config.stateRoot, 'locks', 'ports.guard');
}

export function isPortAvailable(port: number): Promise<boolean> {
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    return Promise.resolve(false);
  }
  const { promise, resolve: resolveAvailable } =
    Promise.withResolvers<boolean>();
  const server = net.createServer();
  server.unref();
  server.once('error', () => resolveAvailable(false));
  server.listen({ port, host: LOOPBACK, exclusive: true }, () => {
    server.close(() => resolveAvailable(true));
  });
  return promise;
}

async function available(
  probe: AvailabilityProbe,
  port: number,
): Promise<boolean> {
  try {
    return await probe(port);
  } catch {
    return false;
  }
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function randomReservationId(): string {
  return randomBytes(8).toString('hex');
}

function parseReservationFileName(name: string): {
  slot: SlotId;
  kind: 'persistent' | 'ephemeral';
  id?: string;
} {
  if (!name.endsWith('.json')) {
    throw new TestEnvError(
      `Invalid port reservation file name "${name}": expected a .json file`,
    );
  }
  const stem = name.slice(0, -'.json'.length);
  const parts = stem.split('.');
  const fileSlot = parts[0];
  const slot = TEST_ENV_SLOTS.find((candidate) => candidate === fileSlot);
  if (!slot) {
    throw new TestEnvError(
      `Invalid port reservation file "${name}": unsupported slot "${fileSlot ?? ''}"`,
    );
  }
  if (parts.length === 1) return { slot, kind: 'persistent' };
  const token = parts[1] ?? '';
  if (parts.length !== 2 || !RESERVATION_ID.test(token)) {
    throw new TestEnvError(
      `Invalid port reservation file "${name}": malformed reservation identifier`,
    );
  }
  return { slot, kind: 'ephemeral', id: token };
}

function readReservationFile(
  path: string,
  name: string,
): PortReservationRecord | null {
  const filename = parseReservationFileName(name);
  let text: string;
  try {
    text = readFileSync(path, 'utf8');
  } catch (error) {
    if (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      String(error.code) === 'ENOENT'
    ) {
      return null;
    }
    throw new TestEnvError(
      `Cannot read port reservation ${path}: ${errorMessage(error)}`,
    );
  }
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new TestEnvError(`Malformed port reservation ${path}: invalid JSON`);
  }
  if (!isPlainObject(value)) {
    throw new TestEnvError(
      `Malformed port reservation ${path}: expected an object`,
    );
  }
  const unknownKeys = Object.keys(value).filter(
    (key) => !(RESERVATION_KEYS as readonly string[]).includes(key),
  );
  if (unknownKeys.length > 0) {
    throw new TestEnvError(
      `Malformed port reservation ${path}: unexpected keys ${unknownKeys.join(', ')}`,
    );
  }
  if (value.schemaVersion !== TEST_ENV_SCHEMA_VERSION) {
    throw new TestEnvError(
      `Malformed port reservation ${path}: schemaVersion must be ${TEST_ENV_SCHEMA_VERSION}`,
    );
  }
  const slot = TEST_ENV_SLOTS.find((candidate) => candidate === value.slot);
  if (!slot || slot !== filename.slot) {
    throw new TestEnvError(
      `Malformed port reservation ${path}: slot does not match file name`,
    );
  }
  if (value.kind !== filename.kind) {
    throw new TestEnvError(
      `Malformed port reservation ${path}: kind does not match file name`,
    );
  }
  const id = value.id;
  if (typeof id !== 'string' || !RESERVATION_ID.test(id)) {
    throw new TestEnvError(
      `Malformed port reservation ${path}: invalid reservation id`,
    );
  }
  if (filename.kind === 'ephemeral' && filename.id !== id) {
    throw new TestEnvError(
      `Malformed port reservation ${path}: id does not match file name`,
    );
  }
  if (
    typeof value.updatedAt !== 'string' ||
    Number.isNaN(Date.parse(value.updatedAt))
  ) {
    throw new TestEnvError(
      `Malformed port reservation ${path}: updatedAt must be an ISO timestamp`,
    );
  }
  const rawPorts = value.ports;
  if (!Array.isArray(rawPorts) || rawPorts.length === 0) {
    throw new TestEnvError(
      `Malformed port reservation ${path}: ports must be a non-empty array`,
    );
  }
  if (filename.kind === 'persistent' && rawPorts.length !== REQUIRED_PORTS) {
    throw new TestEnvError(
      `Malformed port reservation ${path}: persistent reservation must contain ${REQUIRED_PORTS} ports`,
    );
  }
  if (filename.kind === 'ephemeral' && rawPorts.length > MAX_EPHEMERAL_PORTS) {
    throw new TestEnvError(
      `Malformed port reservation ${path}: ephemeral reservation contains too many ports`,
    );
  }
  const ports: number[] = [];
  for (const rawPort of rawPorts) {
    if (
      typeof rawPort !== 'number' ||
      !Number.isInteger(rawPort) ||
      rawPort < 1 ||
      rawPort > 65535
    ) {
      throw new TestEnvError(
        `Malformed port reservation ${path}: ports must be integers between 1 and 65535`,
      );
    }
    ports.push(rawPort);
  }
  if (new Set(ports).size !== ports.length) {
    throw new TestEnvError(
      `Malformed port reservation ${path}: ports must be distinct`,
    );
  }
  return {
    slot,
    kind: filename.kind,
    id,
    ports,
    path,
  };
}

function readReservationsLocked(
  config: TestEnvConfig,
): PortReservationRecord[] {
  const directory = join(config.stateRoot, 'ports');
  if (!existsSync(directory)) return [];
  let names: string[];
  try {
    names = readdirSync(directory).sort();
  } catch (error) {
    throw new TestEnvError(
      `Cannot list port reservations in ${directory}: ${errorMessage(error)}`,
    );
  }
  const reservations: PortReservationRecord[] = [];
  const owners = new Map<number, string>();
  for (const name of names) {
    if (!name.endsWith('.json')) continue;
    const path = join(directory, name);
    const record = readReservationFile(path, name);
    if (!record) continue;
    for (const port of record.ports) {
      const existing = owners.get(port);
      if (existing !== undefined) {
        throw new TestEnvError(
          `Conflicting test environment port ${port} in reservations ${existing} and ${path}`,
        );
      }
      owners.set(port, path);
    }
    reservations.push(record);
  }
  return reservations;
}

function writeReservationFile(
  config: TestEnvConfig,
  path: string,
  name: string,
  kind: 'persistent' | 'ephemeral',
  id: string,
  ports: number[],
): void {
  const directory = join(config.stateRoot, 'ports');
  try {
    mkdirSync(directory, { recursive: true, mode: PRIVATE_DIR_MODE });
    chmodSync(directory, PRIVATE_DIR_MODE);
  } catch (error) {
    throw new TestEnvError(
      `Cannot prepare port reservation directory ${directory}: ${errorMessage(error)}`,
    );
  }
  const record = {
    schemaVersion: TEST_ENV_SCHEMA_VERSION,
    slot: config.slot,
    kind,
    id,
    ports,
    updatedAt: new Date().toISOString(),
  };
  const temp = `${path}.${randomBytes(6).toString('hex')}.tmp`;
  try {
    writeFileSync(temp, `${JSON.stringify(record, null, 2)}\n`, {
      mode: PRIVATE_FILE_MODE,
    });
    chmodSync(temp, PRIVATE_FILE_MODE);
    renameSync(temp, path);
  } catch (error) {
    rmSync(temp, { force: true });
    throw new TestEnvError(
      `Cannot write port reservation ${path} (${name}): ${errorMessage(error)}`,
    );
  }
}

async function withPortAllocationLock<T>(
  config: TestEnvConfig,
  fn: () => Promise<T> | T,
): Promise<T> {
  const guardPath = portReservationGuardPath(config);
  const deadline = Date.now() + PORT_ALLOCATION_LOCK_TIMEOUT_MS;
  let handle: FileLockHandle | undefined;
  while (handle === undefined) {
    try {
      // Short bounded attempts let async probes yield instead of blocking the
      // event loop while another process holds the host-global port lock.
      handle = acquireFileLock(guardPath, { timeoutMs: 1, pollMs: 1 });
    } catch (error) {
      const message = errorMessage(error);
      const timedOut =
        error instanceof TestEnvError &&
        message.includes('waiting for file lock');
      if (!timedOut) throw error;
      if (Date.now() >= deadline) {
        throw new TestEnvError(
          `Timed out after ${PORT_ALLOCATION_LOCK_TIMEOUT_MS}ms waiting for the host-global port allocation lock for slot ${config.slot}. Guard: ${guardPath}`,
        );
      }
      const pause = Promise.withResolvers<void>();
      setTimeout(pause.resolve, PORT_LOCK_POLL_MS);
      await pause.promise;
    }
  }
  try {
    return await fn();
  } finally {
    handle.release();
  }
}

async function choosePortsLocked(
  config: TestEnvConfig,
  count: number,
  probe: AvailabilityProbe,
  options: {
    excluded?: readonly number[];
    replaceOwnPersistent?: boolean;
  } = {},
): Promise<number[]> {
  const reservations = readReservationsLocked(config);
  const blocked = new Set<number>(options.excluded ?? []);
  for (const reservation of reservations) {
    if (
      options.replaceOwnPersistent &&
      reservation.kind === 'persistent' &&
      reservation.slot === config.slot
    ) {
      continue;
    }
    for (const port of reservation.ports) blocked.add(port);
  }
  const found: number[] = [];
  for (
    let port = config.portRange.start;
    port <= config.portRange.end;
    port += 1
  ) {
    if (isDevelopmentPort(config, port)) continue;
    if (blocked.has(port)) continue;
    if (!(await available(probe, port))) continue;
    found.push(port);
    if (found.length === count) return found;
  }
  throw new TestEnvError(
    `No ${count} free test environment ports in range ${config.portRange.start}-${config.portRange.end}. Free ports in that range or widen the range. Development ports are never used.`,
  );
}

export async function findAvailablePorts(
  config: TestEnvConfig,
  options: { isAvailable?: AvailabilityProbe } = {},
): Promise<TestEnvPorts> {
  const probe = options.isAvailable ?? isPortAvailable;
  return withPortAllocationLock(config, async () => {
    const found = await choosePortsLocked(config, REQUIRED_PORTS, probe, {
      replaceOwnPersistent: true,
    });
    const path = portReservationPath(config);
    writeReservationFile(
      config,
      path,
      `${config.slot}.json`,
      'persistent',
      randomReservationId(),
      found,
    );
    return {
      postgres: found[0] as number,
      garageS3: found[1] as number,
      garageAdmin: found[2] as number,
    };
  });
}

export async function reserveAvailablePorts(
  config: TestEnvConfig,
  count: number,
  options: {
    isAvailable?: AvailabilityProbe;
    excluded?: readonly number[];
    id?: string;
  } = {},
): Promise<PortReservationHandle> {
  if (!Number.isInteger(count) || count < 1 || count > MAX_EPHEMERAL_PORTS) {
    throw new TestEnvError(
      `Port reservation count must be an integer between 1 and ${MAX_EPHEMERAL_PORTS}, got ${String(count)}`,
    );
  }
  if (
    options.id !== undefined &&
    (typeof options.id !== 'string' || !RESERVATION_ID.test(options.id))
  ) {
    throw new TestEnvError(
      `Invalid ephemeral port reservation id "${String(options.id)}"`,
    );
  }
  const probe = options.isAvailable ?? isPortAvailable;
  const id = options.id ?? randomReservationId();
  const reservationName = `${config.slot}.${id}.json`;
  const reservationPath = join(config.stateRoot, 'ports', reservationName);
  const ports = await withPortAllocationLock(config, async () => {
    if (existsSync(reservationPath)) {
      throw new TestEnvError(
        `Port reservation ${reservationPath} already exists; refusing to overwrite it`,
      );
    }
    const found = await choosePortsLocked(config, count, probe, {
      excluded: options.excluded,
    });
    if (existsSync(reservationPath)) {
      throw new TestEnvError(
        `Port reservation ${reservationPath} already exists; refusing to overwrite it`,
      );
    }
    writeReservationFile(
      config,
      reservationPath,
      reservationName,
      'ephemeral',
      id,
      found,
    );
    return found;
  });
  let released = false;
  return {
    id,
    path: reservationPath,
    ports,
    release: () => {
      if (released) return true;
      let record: PortReservationRecord | null;
      try {
        record = readReservationFile(reservationPath, reservationName);
      } catch {
        // A tampered or foreign reservation must never be removed.
        return false;
      }
      if (record === null) {
        released = true;
        return true;
      }
      if (
        record.kind !== 'ephemeral' ||
        record.slot !== config.slot ||
        record.id !== id
      ) {
        return false;
      }
      rmSync(reservationPath, { force: true });
      released = true;
      return true;
    },
  };
}

export function releaseEphemeralPortReservation(
  config: TestEnvConfig,
  id: string,
): boolean {
  if (typeof id !== 'string' || !RESERVATION_ID.test(id)) {
    throw new TestEnvError(
      `Invalid ephemeral port reservation id "${String(id)}"`,
    );
  }
  const name = `${config.slot}.${id}.json`;
  const path = join(config.stateRoot, 'ports', name);
  return withFileLock(portReservationGuardPath(config), () => {
    if (!existsSync(path)) return false;
    const record = readReservationFile(path, name);
    if (record === null) return false;
    if (
      record.kind !== 'ephemeral' ||
      record.slot !== config.slot ||
      record.id !== id
    ) {
      throw new TestEnvError(
        `Refusing to remove foreign or malformed port reservation ${path}`,
      );
    }
    rmSync(path, { force: true });
    return true;
  });
}

export function releasePortReservation(config: TestEnvConfig): boolean {
  const path = portReservationPath(config);
  if (!existsSync(path)) return false;
  return withFileLock(portReservationGuardPath(config), () => {
    if (!existsSync(path)) return false;
    const record = readReservationFile(path, `${config.slot}.json`);
    if (record === null) return false;
    if (record.kind !== 'persistent' || record.slot !== config.slot) {
      throw new TestEnvError(
        `Refusing to remove foreign port reservation ${path}`,
      );
    }
    rmSync(path, { force: true });
    return true;
  });
}

function assertPortShape(ports: TestEnvPorts): number[] {
  const values = [ports.postgres, ports.garageS3, ports.garageAdmin];
  for (const [index, port] of values.entries()) {
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      throw new TestEnvError(
        `Test environment port at index ${index} must be an integer between 1 and 65535, got ${String(port)}`,
      );
    }
  }
  return values;
}

export async function assertPortsUsable(
  config: TestEnvConfig,
  ports: TestEnvPorts,
  options: { isAvailable?: AvailabilityProbe } = {},
): Promise<void> {
  const values = assertPortShape(ports);
  if (new Set(values).size !== values.length) {
    throw new TestEnvError(
      `Test environment ports must be distinct, got postgres=${ports.postgres}, garageS3=${ports.garageS3}, garageAdmin=${ports.garageAdmin}`,
    );
  }
  const { start, end } = config.portRange;
  for (const port of values) {
    if (port < start || port > end) {
      throw new TestEnvError(
        `Port ${port} is outside the test environment range ${start}-${end}`,
      );
    }
    if (isDevelopmentPort(config, port)) {
      throw new TestEnvError(
        `Port ${port} belongs to a development service and cannot be used by the test environment`,
      );
    }
  }
  const probe = options.isAvailable ?? isPortAvailable;
  for (const port of values) {
    if (!(await available(probe, port))) {
      throw new TestEnvError(
        `Port ${port} is already in use. Stop the process using it or let the test environment pick another port.`,
      );
    }
  }
}

/**
 * Probes whether a loopback TCP port accepts connections. Only a refused
 * connection proves the port is closed; timeouts and other probe errors reject
 * so callers fail closed instead of treating an unknown state as closed.
 */
export function isTcpPortOpen(port: number, timeoutMs = 300): Promise<boolean> {
  return new Promise((resolveOpen, reject) => {
    const socket = net.connect({ host: LOOPBACK, port });
    let settled = false;
    const finish = (settle: () => void): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      socket.destroy();
      settle();
    };
    const timer = setTimeout(() => {
      finish(() =>
        reject(
          new Error(`port probe for ${port} timed out after ${timeoutMs}ms`),
        ),
      );
    }, timeoutMs);
    socket.once('connect', () => {
      finish(() => resolveOpen(true));
    });
    socket.once('error', (error: NodeJS.ErrnoException) => {
      if (error.code === 'ECONNREFUSED') {
        finish(() => resolveOpen(false));
        return;
      }
      finish(() =>
        reject(
          new Error(
            `port probe for ${port} failed: ${error.code ?? error.message}`,
          ),
        ),
      );
    });
  });
}

/**
 * Returns the subset of `ports` that accept loopback connections. An open
 * managed port is ownership-ambiguous: it may be a surviving descendant or a
 * foreign listener, so cleanup must fail closed.
 */
export async function probeManagedPorts(
  ports: readonly number[],
  probe: (port: number) => boolean | Promise<boolean> = isTcpPortOpen,
): Promise<number[]> {
  const open: number[] = [];
  for (const port of ports) {
    if (await probe(port)) open.push(port);
  }
  return open;
}
