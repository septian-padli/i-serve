import { SQL } from 'bun';
import '../../tests/setup/offline-ai';
import { startTestSmtpServer } from '../../tests/setup/test-smtp-server';
import {
  SMTP_OWNERSHIP_ENV_KEY,
  createSmtpOwnershipMarker,
} from '../../tests/setup/test-smtp-ownership';
import {
  assertIsolatedTestDatabase,
  parseDatabaseTarget,
} from '../database/guard';
import { TestEnvError } from '../test-env/types';
import { runPreflight, type SuiteMode } from './preflight';
import {
  prepareRunnerIntegration,
  runnerPlaceholderDatabaseUrl,
  scrubAmbientServiceEnvironment,
  selectedTestEnv,
  type RunnerIntegration,
} from './test-env-runner';

type Env = Record<string, string | undefined>;

function valueOf(env: Env, key: string): string | undefined {
  const value = env[key];
  return value === undefined || value.trim() === '' ? undefined : value.trim();
}

function replaceDatabase(url: string, database: string): string {
  const parsed = new URL(url);
  parsed.pathname = `/${database}`;
  return parsed.toString();
}

function createDatabaseName(mode: SuiteMode): string {
  const stamp = `${Date.now().toString(36)}${Math.random()
    .toString(36)
    .slice(2, 6)}`;
  return mode === 'e2e'
    ? `iserve_e2e_${stamp}_test`
    : `iserve_qa_${mode}_${stamp}_test`;
}

function commandFor(mode: SuiteMode, args: string[]): string[] {
  if (mode === 'e2e') {
    return ['bun', '--bun', 'playwright', 'test', ...args];
  }
  const hasParallel = args.some((arg) => arg.startsWith('--parallel'));
  return hasParallel
    ? ['bun', 'test', ...args]
    : ['bun', 'test', '--parallel=1', ...args];
}

function childEnvironment(
  env: Env,
  mode: SuiteMode,
  url: string,
  smtp?: { host: string; port: number },
): Record<string, string> {
  const next: Record<string, string> = {};
  for (const [key, value] of Object.entries(env)) {
    if (value !== undefined) next[key] = value;
  }
  delete next[SMTP_OWNERSHIP_ENV_KEY];
  next[mode === 'e2e' ? 'E2E_DATABASE_URL' : 'TEST_DATABASE_URL'] = url;
  if (mode !== 'e2e') {
    // Unit and integration route tests build Requests against localhost:3000;
    // Better Auth only trusts BETTER_AUTH_URL, so pin it for these suites.
    next.BETTER_AUTH_URL = 'http://localhost:3000';
    // Local .env files may point the realtime URL at the dev port. Route tests
    // assert the request-derived URL; E2E supplies its own realtime URL.
    delete next.REALTIME_PUBLIC_URL;
    // Local .env.local sets a deployment cookie prefix; route tests expect the
    // documented default prefix when cookies are asserted directly.
    delete next.BETTER_AUTH_COOKIE_PREFIX;
    if (smtp) {
      next[SMTP_OWNERSHIP_ENV_KEY] = createSmtpOwnershipMarker({
        host: smtp.host,
        port: smtp.port,
        ownerPid: process.pid,
      });
      next.SMTP_HOST = smtp.host;
      next.SMTP_PORT = String(smtp.port);
      next.SMTP_SECURE = 'false';
      next.SMTP_USER = 'test';
      next.SMTP_PASSWORD = 'test';
      next.EMAIL_FROM_NAME = 'i-serve test';
      next.EMAIL_FROM_ADDRESS = 'noreply@example.test';
    }
  }
  return next;
}

/**
 * Child environment for opt-in mode: ambient DB, storage, SMTP and AI provider
 * configuration is removed, mock storage/AI is pinned, and the placeholder dev
 * URL is the only DATABASE_URL visible. `childEnvironment` then adds the
 * ephemeral test URL, auth URL and SMTP ownership marker.
 */
function childIntegrationEnvironment(env: Env): Record<string, string> {
  const next = scrubAmbientServiceEnvironment(env);
  next.DATABASE_URL = runnerPlaceholderDatabaseUrl();
  delete next.E2E_DATABASE_URL;
  return next;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Releases the dedicated-environment lease once. A failed release is cleanup
 * failure: it is reported and turns a successful run into a failed one.
 */
async function releaseRunnerLease(
  integration: RunnerIntegration | null,
  mode: SuiteMode,
  exitCode: number,
): Promise<number> {
  if (!integration) return exitCode;
  try {
    const released = await integration.context.release();
    if (released === false) {
      throw new Error('lease was not held or could not be released');
    }
    return exitCode;
  } catch (error) {
    console.error(
      `run-suite ${mode}: failed to release test environment lease: ${errorMessage(error)}`,
    );
    return exitCode === 0 ? 1 : exitCode;
  }
}

export interface RunSuiteOptions {
  mode: SuiteMode;
  args?: string[];
  cwd?: string;
  env?: Env;
  stdout?: 'inherit' | number;
  stderr?: 'inherit' | number;
  stdin?: 'inherit' | 'ignore';
}
/**
 * Runs one test suite against an ephemeral isolated database and returns the
 * child exit code. Reused by the evidence gate to test archived snapshots.
 */
export async function runSuite(options: RunSuiteOptions): Promise<number> {
  const { mode } = options;
  const envSource = options.env ?? process.env;
  // Opt-in dedicated environment: acquire the lease before any database
  // contact. Without ISE_TEST_ENV this stays null and the standalone path is
  // byte-for-byte unchanged.
  const selection = selectedTestEnv(envSource);
  let integration: RunnerIntegration | null = null;
  if (selection !== undefined) {
    try {
      integration = await prepareRunnerIntegration(envSource, mode);
    } catch (error) {
      console.error(`run-suite ${mode}: FAILED\n- ${errorMessage(error)}`);
      return error instanceof TestEnvError ? error.exitCode : 1;
    }
    if (!integration) {
      console.error(
        `run-suite ${mode}: FAILED\n- ISE_TEST_ENV=${selection} could not be resolved`,
      );
      return 1;
    }
  }
  const testArgs =
    options.args && options.args.length > 0
      ? options.args
      : mode === 'unit'
        ? ['tests', 'src']
        : mode === 'integration'
          ? ['tests/integration']
          : [];
  const templateKey = mode === 'e2e' ? 'E2E_DATABASE_URL' : 'TEST_DATABASE_URL';
  const templateUrl = integration
    ? integration.context.templateUrl
    : (valueOf(envSource, templateKey) ??
      (mode === 'e2e' ? valueOf(envSource, 'TEST_DATABASE_URL') : undefined));
  // In opt-in mode the development URL is a loopback placeholder: the ambient
  // DATABASE_URL must never be used for comparison or connection.
  const devUrl = integration
    ? runnerPlaceholderDatabaseUrl()
    : valueOf(envSource, 'DATABASE_URL');
  if (!templateUrl) {
    console.error(
      `run-suite ${mode}: FAILED\n- ${templateKey} (or TEST_DATABASE_URL for e2e) is required`,
    );
    return releaseRunnerLease(integration, mode, 1);
  }
  if (!devUrl) {
    console.error('run-suite: FAILED\n- DATABASE_URL is required');
    return releaseRunnerLease(integration, mode, 1);
  }
  try {
    assertIsolatedTestDatabase(templateUrl, devUrl);
  } catch (error) {
    console.error(`run-suite ${mode}: FAILED\n- ${errorMessage(error)}`);
    return releaseRunnerLease(integration, mode, 1);
  }

  let maintenanceUrl: string;
  try {
    maintenanceUrl = replaceDatabase(templateUrl, 'postgres');
  } catch (error) {
    console.error(`run-suite ${mode}: FAILED\n- ${errorMessage(error)}`);
    return releaseRunnerLease(integration, mode, 1);
  }
  const databaseName = createDatabaseName(mode);
  let admin: SQL;
  try {
    admin = new SQL(maintenanceUrl, { max: 1 });
  } catch (error) {
    console.error(`run-suite ${mode}: FAILED\n- ${errorMessage(error)}`);
    return releaseRunnerLease(integration, mode, 1);
  }
  let created = false;
  let exitCode = 1;
  let child: ReturnType<typeof Bun.spawn> | null = null;
  let smtp: Awaited<ReturnType<typeof startTestSmtpServer>> | undefined;
  let interrupted = false;

  const onSignal = (signal: 'SIGINT' | 'SIGTERM') => {
    interrupted = true;
    if (child) child.kill(signal);
  };
  const onSigint = () => onSignal('SIGINT');
  const onSigterm = () => onSignal('SIGTERM');
  process.on('SIGINT', onSigint);
  process.on('SIGTERM', onSigterm);

  try {
    let role: { rolcreatedb?: boolean; rolsuper?: boolean } | undefined;
    try {
      const rows = await admin`
        SELECT rolcreatedb, rolsuper
        FROM pg_roles
        WHERE rolname = current_user
      `;
      role = rows[0] as
        { rolcreatedb?: boolean; rolsuper?: boolean } | undefined;
    } catch (error) {
      throw new Error(
        `cannot connect to maintenance database "${parseDatabaseTarget(maintenanceUrl, 'maintenance URL').database}": ${errorMessage(error)}`,
      );
    }
    if (!role?.rolcreatedb && !role?.rolsuper) {
      throw new Error(
        'test database role needs CREATEDB (or superuser) to create ephemeral run databases',
      );
    }
    if (interrupted) throw new Error('interrupted during test setup');

    await admin.unsafe(`CREATE DATABASE "${databaseName}"`);
    created = true;
    const ephemeralUrl = replaceDatabase(templateUrl, databaseName);
    smtp = mode === 'e2e' ? undefined : await startTestSmtpServer();
    const env = childEnvironment(
      integration ? childIntegrationEnvironment(envSource) : envSource,
      mode,
      ephemeralUrl,
      smtp ? { host: smtp.host, port: smtp.port } : undefined,
    );
    const preflight = await runPreflight(mode, env, { root: options.cwd });
    console.log(`preflight ${preflight.mode}: OK (ephemeral ${databaseName})`);
    if (interrupted) throw new Error('interrupted during test setup');

    child = Bun.spawn({
      cmd: commandFor(mode, testArgs),
      cwd: options.cwd,
      env,
      stdout: options.stdout ?? 'inherit',
      stderr: options.stderr ?? 'inherit',
      stdin: options.stdin ?? 'inherit',
    });
    const code = await child.exited;
    exitCode = interrupted ? 130 : code;
  } catch (error) {
    if (!interrupted) {
      console.error(`run-suite ${mode}: FAILED`);
      console.error(errorMessage(error));
    }
    exitCode = interrupted ? 130 : 1;
  } finally {
    if (created) {
      try {
        await admin.unsafe(
          `DROP DATABASE IF EXISTS "${databaseName}" WITH (FORCE)`,
        );
      } catch (error) {
        try {
          await admin.unsafe(`DROP DATABASE IF EXISTS "${databaseName}"`);
        } catch {
          console.error(
            `run-suite ${mode}: failed to drop ephemeral database ${databaseName}: ${errorMessage(error)}`,
          );
          if (exitCode === 0) exitCode = 1;
        }
      }
    }
    await admin.close().catch(() => {});
    if (smtp) await smtp.close().catch(() => {});
    process.off('SIGINT', onSigint);
    process.off('SIGTERM', onSigterm);
    exitCode = await releaseRunnerLease(integration, mode, exitCode);
  }
  return exitCode;
}

async function main(): Promise<number> {
  const mode = process.argv[2];
  if (mode !== 'unit' && mode !== 'integration' && mode !== 'e2e') {
    console.error(
      'Usage: bun scripts/test/run-suite.ts <unit|integration|e2e> [test args...]',
    );
    return 2;
  }
  const rawArgs = process.argv.slice(3);
  const separator = rawArgs.indexOf('--');
  const requestedArgs = separator >= 0 ? rawArgs.slice(separator + 1) : rawArgs;
  return runSuite({ mode, args: requestedArgs });
}

if (import.meta.main) {
  const code = await main();
  process.exit(code);
}
