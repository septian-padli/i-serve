import { dlopen, FFIType, toBuffer } from 'bun:ffi';
import {
  chmodSync,
  closeSync,
  constants as fsConstants,
  fchmodSync,
  fstatSync,
  lstatSync,
  mkdirSync,
  openSync,
} from 'node:fs';
import { dirname } from 'node:path';
import { TestEnvError } from './types';

const PRIVATE_DIR_MODE = 0o700;
const PRIVATE_FILE_MODE = 0o600;
// Stale-owner checks call `ps` under the guard; 15s covers bounded probes
// without turning a busy guard into a spurious release failure.
const DEFAULT_TIMEOUT_MS = 15_000;
const DEFAULT_POLL_MS = 10;
const LOCK_EX = 2;
const LOCK_NB = 4;
const EINTR = 4;
const EWOULDBLOCK_DARWIN = 35;
const EWOULDBLOCK_LINUX = 11;

interface NativeLock {
  flock(fd: number, operation: number): number;
  readErrno(): number;
}

let nativeLock: NativeLock | null = null;

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function errorCode(error: unknown): string | undefined {
  if (typeof error !== 'object' || error === null || !('code' in error)) {
    return undefined;
  }
  return String(error.code);
}

function loadNativeLock(): NativeLock {
  if (nativeLock !== null) return nativeLock;
  if (process.platform === 'darwin') {
    try {
      const library = dlopen('libSystem.B.dylib', {
        flock: { args: [FFIType.i32, FFIType.i32], returns: FFIType.i32 },
        __error: { args: [], returns: FFIType.ptr },
      });
      nativeLock = {
        flock: (fd: number, operation: number) =>
          library.symbols.flock(fd, operation),
        readErrno: () => {
          const pointer = library.symbols.__error();
          return pointer === null ? 0 : toBuffer(pointer, 0, 4).readInt32LE(0);
        },
      };
      return nativeLock;
    } catch (error) {
      throw new TestEnvError(
        `Cannot load flock from libSystem.B.dylib: ${errorMessage(error)}`,
      );
    }
  }
  if (process.platform === 'linux') {
    try {
      const library = dlopen('libc.so.6', {
        flock: { args: [FFIType.i32, FFIType.i32], returns: FFIType.i32 },
        __errno_location: { args: [], returns: FFIType.ptr },
      });
      nativeLock = {
        flock: (fd: number, operation: number) =>
          library.symbols.flock(fd, operation),
        readErrno: () => {
          const pointer = library.symbols.__errno_location();
          return pointer === null ? 0 : toBuffer(pointer, 0, 4).readInt32LE(0);
        },
      };
      return nativeLock;
    } catch (error) {
      throw new TestEnvError(
        `Cannot load flock from libc.so.6: ${errorMessage(error)}`,
      );
    }
  }
  throw new TestEnvError(
    `Test-env file locking is unsupported on platform "${process.platform}". Supported platforms: darwin, linux.`,
  );
}

function sleepSync(ms: number): void {
  if (ms <= 0) return;
  const buffer = new Int32Array(new SharedArrayBuffer(4));
  Atomics.wait(buffer, 0, 0, ms);
}

/**
 * Runs `fn` while holding an exclusive OS advisory lock (`flock`) on
 * `guardPath`. Independent file descriptors conflict even inside one process,
 * so this serializes lock/lease critical sections across processes.
 *
 * Fails closed with TestEnvError when the platform is unsupported, the guard
 * cannot be opened, flock fails, or the bounded wait elapses. The descriptor
 * is always closed in a finally block, releasing the advisory lock.
 */
export interface FileLockHandle {
  readonly guardPath: string;
  release(): void;
}
/**
 * Acquires an exclusive advisory lock and keeps it held until `release()`.
 * Callers must release in a finally block. Closing the descriptor releases the
 * kernel lock; process exit also releases it.
 */
export function acquireFileLock(
  guardPath: string,
  options: { timeoutMs?: number; pollMs?: number } = {},
): FileLockHandle {
  return openFileLock(guardPath, options);
}
function openFileLock(
  guardPath: string,
  options: { timeoutMs?: number; pollMs?: number } = {},
): FileLockHandle {
  const timeoutMs = Math.max(0, options.timeoutMs ?? DEFAULT_TIMEOUT_MS);
  const pollMs = Math.max(1, options.pollMs ?? DEFAULT_POLL_MS);
  const native = loadNativeLock();
  const directory = dirname(guardPath);
  try {
    mkdirSync(directory, { recursive: true, mode: PRIVATE_DIR_MODE });
    chmodSync(directory, PRIVATE_DIR_MODE);
    try {
      const existing = lstatSync(guardPath);
      if (!existing.isFile()) {
        throw new TestEnvError(
          `File lock guard ${guardPath} must be a regular file, not a directory, symlink, or special file.`,
        );
      }
    } catch (error) {
      if (error instanceof TestEnvError) throw error;
      if (errorCode(error) !== 'ENOENT') {
        throw new TestEnvError(
          `Cannot inspect file lock guard ${guardPath}: ${errorMessage(error)}`,
        );
      }
    }
  } catch (error) {
    if (error instanceof TestEnvError) throw error;
    throw new TestEnvError(
      `Cannot prepare file lock guard ${guardPath}: ${errorMessage(error)}`,
    );
  }
  let fd: number;
  try {
    fd = openSync(
      guardPath,
      fsConstants.O_RDWR | fsConstants.O_CREAT,
      PRIVATE_FILE_MODE,
    );
  } catch (error) {
    throw new TestEnvError(
      `Cannot open file lock guard ${guardPath}: ${errorMessage(error)}`,
    );
  }
  try {
    const stats = fstatSync(fd);
    if (!stats.isFile()) {
      throw new TestEnvError(
        `File lock guard ${guardPath} is not a regular file.`,
      );
    }
    fchmodSync(fd, PRIVATE_FILE_MODE);
  } catch (error) {
    try {
      closeSync(fd);
    } catch {
      // Best-effort close after stat/permission failure.
    }
    if (error instanceof TestEnvError) throw error;
    throw new TestEnvError(
      `Cannot initialize file lock guard ${guardPath}: ${errorMessage(error)}`,
    );
  }
  const deadline = Date.now() + timeoutMs;
  const busyErrno =
    process.platform === 'darwin' ? EWOULDBLOCK_DARWIN : EWOULDBLOCK_LINUX;
  try {
    for (;;) {
      const result = native.flock(fd, LOCK_EX | LOCK_NB);
      if (result === 0) break;
      const errno = native.readErrno();
      if (errno === EINTR) continue;
      if (errno !== busyErrno) {
        throw new TestEnvError(
          `Cannot acquire file lock ${guardPath}: flock failed with errno ${errno}.`,
        );
      }
      const remaining = deadline - Date.now();
      if (remaining <= 0) {
        throw new TestEnvError(
          `Timed out after ${timeoutMs}ms waiting for file lock ${guardPath}. Inspect the holder before removing anything.`,
        );
      }
      sleepSync(Math.min(pollMs, remaining));
    }
  } catch (error) {
    closeSync(fd);
    throw error;
  }
  let released = false;
  return {
    guardPath,
    release: () => {
      if (released) return;
      released = true;
      closeSync(fd);
    },
  };
}
export function withFileLock<T>(
  guardPath: string,
  fn: () => T,
  options: { timeoutMs?: number; pollMs?: number } = {},
): T {
  const lock = openFileLock(guardPath, options);
  try {
    return fn();
  } finally {
    lock.release();
  }
}
