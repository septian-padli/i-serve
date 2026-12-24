import { spawn, type Subprocess } from 'bun';
import { existsSync, mkdirSync, openSync } from 'node:fs';
import path from 'node:path';
import {
  baseUrlFor,
  R05_BASE_PORT,
  R05_TEMP_ROOT,
  serverEnvironment,
  worktreeFor,
  type R05Label,
  r05DatabaseUrl,
} from './lib';

export interface RunningServer {
  process: Subprocess;
  baseUrl: string;
  port: number;
  pid: number;
  buildId: string;
  logPath: string;
}

async function waitForHealth(
  baseUrl: string,
  timeoutMs = 60_000,
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  let lastError = '';
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`${baseUrl}/api/health`, {
        signal: AbortSignal.timeout(2000),
      });
      if (response.ok) return;
      lastError = `status ${response.status}`;
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error);
    }
    await Bun.sleep(250);
  }
  throw new Error(`Server at ${baseUrl} did not become healthy: ${lastError}`);
}

export async function startProductionServer(
  label: R05Label,
  port = R05_BASE_PORT,
  databaseName?: string,
): Promise<RunningServer> {
  const worktree = worktreeFor(label);
  const nextBin = path.join(worktree, 'node_modules', '.bin', 'next');
  if (!existsSync(nextBin)) {
    throw new Error(
      `Missing next binary in ${worktree}; run bun install first`,
    );
  }
  const buildIdPath = path.join(worktree, '.next', 'BUILD_ID');
  if (!existsSync(buildIdPath)) {
    throw new Error(
      `Missing production build in ${worktree}; run bun run build first`,
    );
  }
  const buildId = (await Bun.file(buildIdPath).text()).trim();
  const logDir = path.join(R05_TEMP_ROOT, label);
  mkdirSync(logDir, { recursive: true });
  const logPath = path.join(logDir, `server-${port}.log`);
  const logFd = openSync(logPath, 'a');
  const baseUrl = baseUrlFor(port);
  const env = serverEnvironment(
    label,
    baseUrl,
    databaseName ? r05DatabaseUrl(databaseName) : undefined,
  );
  mkdirSync(env.TEMPORARY_EVIDENCE_DIR, { recursive: true });
  const child = spawn(
    [
      'bun',
      '--bun',
      nextBin,
      'start',
      '--port',
      String(port),
      '--hostname',
      '127.0.0.1',
    ],
    {
      cwd: worktree,
      env,
      stdout: logFd,
      stderr: logFd,
      stdin: 'ignore',
    },
  );
  try {
    await waitForHealth(baseUrl);
  } catch (error) {
    child.kill('SIGTERM');
    throw error;
  }
  return {
    process: child,
    baseUrl,
    port,
    pid: child.pid,
    buildId,
    logPath,
  };
}

export async function stopServer(server: RunningServer | null): Promise<void> {
  if (!server) return;
  if (server.process.exitCode === null) {
    server.process.kill('SIGTERM');
    const deadline = Date.now() + 10_000;
    while (server.process.exitCode === null && Date.now() < deadline) {
      await Bun.sleep(100);
    }
    if (server.process.exitCode === null) {
      server.process.kill('SIGKILL');
      await server.process.exited;
    }
  }
}
