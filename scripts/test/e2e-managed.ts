import { randomBytes } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import {
  isDevelopmentPort,
  isPortAvailable,
  isTcpPortOpen,
  probeManagedPorts,
} from '../test-env/ports';
import { TestEnvError, type TestEnvConfig } from '../test-env/types';

export { isTcpPortOpen, probeManagedPorts };

export function assertManagedPlaywrightEnvironment(
  env: Record<string, string | undefined>,
  port: number,
  realtimePort: number,
): void {
  if (env.ISE_E2E_MANAGED !== '1') return;
  if (env.E2E_BASE_URL) {
    throw new Error(
      'Managed E2E refuses E2E_BASE_URL; it must own and verify the application server',
    );
  }
  if (env.E2E_WEB_SERVER_COMMAND || env.E2E_REALTIME_COMMAND) {
    throw new Error(
      'Managed E2E refuses web/realtime command overrides; it must own its processes',
    );
  }
  if (env.E2E_REUSE_EXISTING_SERVER) {
    throw new Error(
      'Managed E2E refuses E2E_REUSE_EXISTING_SERVER; server reuse is disabled',
    );
  }
  if (env.E2E_REALTIME_PUBLIC_URL) {
    throw new Error(
      'Managed E2E refuses E2E_REALTIME_PUBLIC_URL; the managed loopback port is authoritative',
    );
  }
  if (!env.E2E_DATABASE_URL) {
    throw new Error('Managed E2E requires an isolated E2E_DATABASE_URL');
  }
  for (const [label, value] of [
    ['E2E_PORT', port],
    ['E2E_REALTIME_PORT', realtimePort],
  ] as const) {
    if (!Number.isInteger(value) || value < 1 || value > 65_535) {
      throw new Error(`Managed E2E ${label} must be a valid TCP port`);
    }
  }
  if (port === realtimePort) {
    throw new Error('Managed E2E application and realtime ports must differ');
  }
}

export interface ManagedE2ePorts {
  app: number;
  realtime: number;
}

export interface ManagedE2eCredentials {
  email: string;
  password: string;
}

function sleep(ms: number): Promise<void> {
  const { promise, resolve: resolveDelay } = Promise.withResolvers<void>();
  setTimeout(resolveDelay, ms);
  return promise;
}

export async function findManagedE2ePorts(
  config: TestEnvConfig,
  excluded: readonly number[],
  options: {
    isAvailable?: (port: number) => boolean | Promise<boolean>;
  } = {},
): Promise<ManagedE2ePorts> {
  const probe = options.isAvailable ?? isPortAvailable;
  const reserved = new Set(excluded);
  const found: number[] = [];
  for (
    let port = config.portRange.start;
    port <= config.portRange.end;
    port += 1
  ) {
    if (isDevelopmentPort(config, port) || reserved.has(port)) continue;
    if (!(await probe(port))) continue;
    found.push(port);
    reserved.add(port);
    if (found.length === 2) {
      return { app: found[0]!, realtime: found[1]! };
    }
  }
  throw new TestEnvError(
    `No two free managed E2E application ports in range ${config.portRange.start}-${config.portRange.end}`,
  );
}

export function createManagedE2eCredentials(
  runToken: string,
): ManagedE2eCredentials {
  const suffix = randomBytes(12).toString('hex');
  return {
    email: `e2e-lecturer-${runToken.slice(0, 12)}-${suffix}@example.test`,
    password: `E2e!${runToken.slice(0, 8)}!${suffix}`,
  };
}

export function managedE2eOutputDir(root: string, runToken: string): string {
  const directory = resolve(root, '.tmp', 'e2e-runs', runToken);
  mkdirSync(directory, { recursive: true });
  return directory;
}

const MANAGED_PORT_QUIET_MS = 50;
export async function waitForManagedPortsClosed(
  ports: readonly number[],
  timeoutMs = 5_000,
): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  let closedSince: number | null = null;
  for (;;) {
    let anyOpen = false;
    let probeFailed = false;
    for (const port of ports) {
      try {
        if (await isTcpPortOpen(port)) {
          anyOpen = true;
          break;
        }
      } catch {
        // Probe errors are not proof that a port is closed: retry until the
        // deadline and report failure to confirm closure.
        probeFailed = true;
        break;
      }
    }
    if (!anyOpen && !probeFailed) {
      // Require a short quiet window across two scans so a descendant that is
      // just starting to listen is not mistaken for an exited lifecycle.
      closedSince ??= Date.now();
      if (Date.now() - closedSince >= MANAGED_PORT_QUIET_MS) return true;
    } else {
      closedSince = null;
    }
    if (Date.now() >= deadline) return false;
    await sleep(100);
  }
}

export function managedE2ePaths(root: string) {
  return {
    root: resolve(root),
    outputDir: (runToken: string) => managedE2eOutputDir(root, runToken),
    outputPath: (runToken: string, file: string) =>
      join(managedE2eOutputDir(root, runToken), file),
  };
}
