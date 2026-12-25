import { existsSync, readFileSync, statSync } from 'node:fs';
import net from 'node:net';
import { resolve } from 'node:path';
import { SQL } from 'bun';
import { chromium } from '@playwright/test';
import {
  assertIsolatedTestDatabase,
  parseDatabaseTarget,
  type DatabaseTarget,
} from '../database/guard';
import { assertFreshBuild } from './build-freshness';

export type SuiteMode = 'unit' | 'integration' | 'e2e';

export interface PreflightResult {
  mode: SuiteMode;
  targets: DatabaseTarget[];
}

export class PreflightError extends Error {
  constructor(readonly issues: string[]) {
    super(issues.map((issue) => `- ${issue}`).join('\n'));
    this.name = 'PreflightError';
  }
}

const DEFAULT_ROOT = resolve(import.meta.dir, '../..');
export const SMTP_PRELOAD_ENTRY = './tests/setup/test-smtp.ts';

type Env = Record<string, string | undefined>;

function valueOf(env: Env, key: string): string | undefined {
  const value = env[key];
  return value === undefined || value.trim() === '' ? undefined : value.trim();
}

function requireValue(
  env: Env,
  key: string,
  issues: string[],
): string | undefined {
  const value = valueOf(env, key);
  if (!value) issues.push(`${key} is required`);
  return value;
}

function requireHttpUrl(env: Env, key: string, issues: string[]): void {
  const value = valueOf(env, key);
  if (!value) return;
  try {
    const url = new URL(value);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      issues.push(`${key} must use http or https`);
    }
  } catch {
    issues.push(`${key} must be a valid URL`);
  }
}

function requireOwner(
  target: DatabaseTarget,
  owner: 'qa' | 'e2e',
  envName: string,
  issues: string[],
): void {
  const segments = target.database.toLowerCase().split(/[_-]/);
  if (!segments.includes(owner)) {
    issues.push(
      `${envName} must be ${owner}-owned (for example iserve_${owner}_..._test), got "${target.database}"`,
    );
  }
}

/**
 * Resolves the root preflight validates. The default is this repository;
 * an explicit root is resolved against the process cwd so a snapshot tree can
 * be validated without changing global process state.
 */
export function resolvePreflightRoot(root?: string): string {
  return root === undefined ? DEFAULT_ROOT : resolve(process.cwd(), root);
}

/**
 * File-based preflight checks for a repository root: the test SMTP preload
 * must exist and bunfig.toml must wire it into [test].preload. Returns issues
 * instead of throwing so callers can aggregate them.
 */
export function checkPreflightFiles(root?: string): string[] {
  const effectiveRoot = resolvePreflightRoot(root);
  const issues: string[] = [];
  if (!existsSync(effectiveRoot)) {
    issues.push(`preflight root is missing: ${effectiveRoot}`);
    return issues;
  }
  if (!statSync(effectiveRoot).isDirectory()) {
    issues.push(`preflight root is not a directory: ${effectiveRoot}`);
    return issues;
  }
  const bunfigPath = resolve(effectiveRoot, 'bunfig.toml');
  const smtpPreloadPath = resolve(effectiveRoot, 'tests/setup/test-smtp.ts');
  if (!existsSync(smtpPreloadPath)) {
    issues.push(`test SMTP preload is missing: ${smtpPreloadPath}`);
    return issues;
  }
  if (!existsSync(bunfigPath)) {
    issues.push('bunfig.toml is missing; test SMTP preload is not wired');
    return issues;
  }
  const bunfig = readFileSync(bunfigPath, 'utf8');
  if (!bunfig.includes(SMTP_PRELOAD_ENTRY)) {
    issues.push(
      `bunfig.toml must list ${SMTP_PRELOAD_ENTRY} in [test].preload`,
    );
  }
  return issues;
}

async function withTimeout<T>(work: Promise<T>, timeoutMs: number): Promise<T> {
  const { promise, resolve: done, reject } = Promise.withResolvers<T>();
  const timer = setTimeout(() => {
    reject(new Error(`timed out after ${timeoutMs}ms`));
  }, timeoutMs);
  work.then(
    (value) => {
      clearTimeout(timer);
      done(value);
    },
    (error: unknown) => {
      clearTimeout(timer);
      reject(error);
    },
  );
  return promise;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export async function probeDatabase(
  url: string,
  label: string,
): Promise<DatabaseTarget> {
  const target = parseDatabaseTarget(url, label);
  const sql = new SQL(url, { max: 1 });
  try {
    await withTimeout(sql`SELECT 1`, 5_000);
    const rows = await withTimeout(
      sql`
        SELECT
          has_database_privilege(current_user, current_database(), 'CONNECT') AS can_connect,
          has_database_privilege(current_user, current_database(), 'CREATE') AS can_create
      `,
      5_000,
    );
    const row = rows[0] as
      { can_connect?: boolean; can_create?: boolean } | undefined;
    if (!row?.can_connect) {
      throw new Error('current role cannot connect to the database');
    }
    if (!row.can_create) {
      throw new Error('current role lacks CREATE privilege on the database');
    }
    return target;
  } catch (error) {
    throw new Error(
      `${label} (${target.host}:${target.port}/${target.database}) is not usable: ${errorMessage(error)}`,
    );
  } finally {
    await sql.close().catch(() => {});
  }
}

function portOpen(port: number): Promise<boolean> {
  return new Promise((resolvePort) => {
    const socket = net.connect({ host: '127.0.0.1', port });
    const timer = setTimeout(() => {
      socket.destroy();
      resolvePort(false);
    }, 300);
    socket.once('connect', () => {
      clearTimeout(timer);
      socket.destroy();
      resolvePort(true);
    });
    socket.once('error', () => {
      clearTimeout(timer);
      socket.destroy();
      resolvePort(false);
    });
  });
}

async function checkE2eRuntime(
  env: Env,
  issues: string[],
  root: string,
): Promise<void> {
  const managed = valueOf(env, 'ISE_E2E_MANAGED') === '1';
  const baseUrl = valueOf(env, 'E2E_BASE_URL');
  if (managed && baseUrl) {
    issues.push('managed E2E refuses E2E_BASE_URL server reuse');
    return;
  }
  if (baseUrl) {
    requireHttpUrl(env, 'E2E_BASE_URL', issues);
    return;
  }
  if (managed && valueOf(env, 'E2E_WEB_SERVER_COMMAND')) {
    issues.push(
      'E2E_WEB_SERVER_COMMAND overrides are not allowed for managed E2E',
    );
  }
  const buildId = resolve(root, '.next/BUILD_ID');
  if (!existsSync(buildId)) {
    issues.push(
      'production build is missing (.next/BUILD_ID); run `bun run build` before E2E',
    );
  } else {
    try {
      assertFreshBuild(root, env);
    } catch (error) {
      issues.push(errorMessage(error));
    }
  }

  const mainPort = Number(valueOf(env, 'E2E_PORT') ?? '3100');
  const realtimePort = Number(valueOf(env, 'E2E_REALTIME_PORT') ?? '3101');
  if (!Number.isInteger(mainPort) || mainPort < 1 || mainPort > 65_535) {
    issues.push('E2E_PORT must be a valid TCP port');
  } else if (await portOpen(mainPort)) {
    issues.push(
      `port ${mainPort} is already in use; stop the leftover server or set E2E_BASE_URL`,
    );
  }
  if (
    !Number.isInteger(realtimePort) ||
    realtimePort < 1 ||
    realtimePort > 65_535
  ) {
    issues.push('E2E_REALTIME_PORT must be a valid TCP port');
  } else if (await portOpen(realtimePort)) {
    issues.push(
      `port ${realtimePort} is already in use; stop the leftover server or set E2E_BASE_URL`,
    );
  }
}

function checkPlaywrightBrowser(issues: string[]): void {
  try {
    const executable = chromium.executablePath();
    if (!existsSync(executable)) {
      issues.push(
        'Playwright Chromium is not installed; run `bunx playwright install chromium`',
      );
    }
  } catch (error) {
    issues.push(
      `Playwright Chromium is unavailable: ${errorMessage(error)}; run \`bunx playwright install chromium\``,
    );
  }
}

export interface PreflightOptions {
  probeDatabase?: boolean;
  /** Repository or snapshot root; defaults to this repository. */
  root?: string;
}

/**
 * Fail fast when the test environment cannot run the requested suite. Probes
 * only the isolated database and cheap local runtime facts; no test runs here.
 */
export async function runPreflight(
  mode: SuiteMode,
  env: Env = process.env,
  options: PreflightOptions = {},
): Promise<PreflightResult> {
  const issues: string[] = [];
  const shouldProbe = options.probeDatabase ?? true;
  const root = resolvePreflightRoot(options.root);

  issues.push(...checkPreflightFiles(root));
  requireValue(env, 'DATABASE_URL', issues);
  requireValue(env, 'BETTER_AUTH_SECRET', issues);
  requireValue(env, 'BETTER_AUTH_URL', issues);
  requireHttpUrl(env, 'BETTER_AUTH_URL', issues);

  const devUrl = valueOf(env, 'DATABASE_URL');
  if (devUrl) {
    try {
      parseDatabaseTarget(devUrl, 'DATABASE_URL');
    } catch (error) {
      issues.push(errorMessage(error));
    }
  }

  const testEnvKey = mode === 'e2e' ? 'E2E_DATABASE_URL' : 'TEST_DATABASE_URL';
  const testUrl = requireValue(env, testEnvKey, issues);
  const targets: DatabaseTarget[] = [];

  if (testUrl) {
    try {
      const target = assertIsolatedTestDatabase(testUrl, devUrl);
      if (mode === 'integration') {
        requireOwner(target, 'qa', testEnvKey, issues);
      } else if (mode === 'e2e') {
        requireOwner(target, 'e2e', testEnvKey, issues);
      }
      targets.push(target);
    } catch (error) {
      issues.push(errorMessage(error));
    }
  }

  if (mode === 'e2e') {
    requireValue(env, 'BOOTSTRAP_LECTURER_EMAIL', issues);
    requireValue(env, 'BOOTSTRAP_LECTURER_PASSWORD', issues);
    checkPlaywrightBrowser(issues);
    await checkE2eRuntime(env, issues, root);
  }

  if (issues.length === 0 && testUrl && shouldProbe) {
    try {
      const probed = await probeDatabase(testUrl, testEnvKey);
      targets[0] = probed;
    } catch (error) {
      issues.push(errorMessage(error));
    }
  }

  if (issues.length > 0) {
    throw new PreflightError(issues);
  }

  return { mode, targets };
}

function formatTargets(targets: DatabaseTarget[]): string {
  return targets
    .map((target) => `${target.host}:${target.port}/${target.database}`)
    .join(', ');
}

if (import.meta.main) {
  const rawMode = process.argv[2] ?? 'unit';
  if (rawMode !== 'unit' && rawMode !== 'integration' && rawMode !== 'e2e') {
    console.error(
      `Usage: bun scripts/test/preflight.ts <unit|integration|e2e>`,
    );
    process.exit(2);
  }
  try {
    const result = await runPreflight(rawMode);
    console.log(
      `preflight ${result.mode}: OK (${formatTargets(result.targets)})`,
    );
  } catch (error) {
    if (error instanceof PreflightError) {
      console.error(`preflight ${rawMode}: FAILED`);
      console.error(error.message);
    } else {
      console.error(`preflight ${rawMode}: FAILED (${errorMessage(error)})`);
    }
    process.exit(1);
  }
}
