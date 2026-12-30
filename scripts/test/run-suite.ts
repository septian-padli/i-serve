import { randomBytes } from 'node:crypto';
import { join } from 'node:path';
import { SQL } from 'bun';
import '../../tests/setup/offline-ai';
import {
  startTestSmtpServer,
  type TestSmtpServer,
} from '../../tests/setup/test-smtp-server';
import {
  SMTP_OWNERSHIP_ENV_KEY,
  createSmtpOwnershipMarker,
} from '../../tests/setup/test-smtp-ownership';
import {
  assertIsolatedTestDatabase,
  parseDatabaseTarget,
} from '../database/guard';
import { runMigrations } from '../database/migrate';
import { seedE2eLearningFixtures } from '../../e2e/support/seed-learning';
import { getProcessStartTime } from '../test-env/locking';
import {
  RUNNER_INVOCATION_MARKER_ENV,
  clearRunRecord,
  runRecordPath,
  runnerInvocationMarker,
  waitForInvocationDescendantsGone,
  writeRunRecord,
  type RunRecord,
} from '../test-env/run-record';
import { acquireFileLock, type FileLockHandle } from '../test-env/flock';
import { TEST_ENV_SCHEMA_VERSION, TestEnvError } from '../test-env/types';
import { artifactGuardPath, assertFreshBuild } from './build-freshness';
import {
  E2E_FIXTURE_PROFILE_ENV,
  E2E_XLSX_QA_EXPORT_OPT_IN_ENV,
  E2E_XLSX_QA_EXPORT_PROFILE_ID_ENV,
  assertManagedE2eWorkerArguments,
  resolveManagedFixtureProfile,
} from './e2e-fixtures';
import {
  createManagedE2eCredentials,
  managedE2eOutputDir,
  managedE2eReservationId,
  reserveManagedE2ePorts,
  waitForManagedPortsClosed,
  type ManagedE2ePortReservation,
} from './e2e-managed';
import { runPreflight, type SuiteMode } from './preflight';
import { runCleanupSequence } from './runner-cleanup';
import {
  cleanupFailureExitCode,
  createRunnerShutdownController,
  RUNNER_SHUTDOWN_GRACE_MS,
  signalExitCode,
  type RunnerInterruptSignal,
} from './runner-shutdown';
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

interface ManagedDatabaseTimings {
  migrationsMs: number;
  bootstrapMs: number;
  seedMs: number;
  totalMs: number;
  lecturerProfileId: string;
}

async function prepareManagedE2eDatabase(
  env: Record<string, string>,
  databaseUrl: string,
  credentials: { email: string; password: string },
): Promise<ManagedDatabaseTimings> {
  const started = Date.now();
  await runMigrations(databaseUrl);
  const migrationsMs = Date.now() - started;
  const bootstrapStarted = Date.now();
  const result = Bun.spawnSync({
    cmd: ['bun', 'scripts/auth/bootstrap-lecturer.ts'],
    env: {
      ...env,
      DATABASE_URL: databaseUrl,
      BOOTSTRAP_LECTURER_EMAIL: credentials.email,
      BOOTSTRAP_LECTURER_PASSWORD: credentials.password,
      BOOTSTRAP_LECTURER_NAME: 'E2E Run Lecturer',
    },
    stdout: 'pipe',
    stderr: 'pipe',
  });
  if (result.exitCode !== 0) {
    const output = `${result.stdout.toString()}\n${result.stderr.toString()}`;
    if (!output.includes('LECTURER_EXISTS')) {
      throw new Error(
        `managed E2E Lecturer bootstrap failed with exit ${result.exitCode}: ${output.slice(0, 500)}`,
      );
    }
  }
  const bootstrapMs = Date.now() - bootstrapStarted;
  const seedStarted = Date.now();
  await seedE2eLearningFixtures(databaseUrl);
  const sql = new SQL(databaseUrl, { max: 1 });
  try {
    const rows = await sql`
      UPDATE app.user_profiles AS profile
         SET status = 'active'
        FROM app.users AS auth_user
       WHERE auth_user.id = profile.auth_user_id
         AND auth_user.email = ${credentials.email}
      RETURNING profile.id
    `;
    if (rows.length !== 1) {
      throw new Error(
        'managed E2E Lecturer profile was not found after bootstrap',
      );
    }
    return {
      migrationsMs,
      bootstrapMs,
      seedMs: Date.now() - seedStarted,
      totalMs: Date.now() - started,
      lecturerProfileId: String(rows[0]!.id),
    };
  } finally {
    await sql.close({ timeout: 1 });
  }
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

const RUNNER_DESCENDANT_CLEANUP_TIMEOUT_MS = 5_000;

export interface RunSuiteOptions {
  mode: SuiteMode;
  args?: string[];
  cwd?: string;
  env?: Env;
  stdout?: 'inherit' | number;
  stderr?: 'inherit' | number;
  stdin?: 'inherit' | 'ignore';
  /** Test seam; defaults to the real opt-in runner integration resolver. */
  prepareIntegration?: typeof prepareRunnerIntegration;
}

export { cleanupFailureExitCode, RUNNER_SHUTDOWN_GRACE_MS, signalExitCode };
export type { RunnerInterruptSignal };

interface IntegratedSuiteInput {
  mode: SuiteMode;
  options: RunSuiteOptions;
  integration: RunnerIntegration;
  admin: SQL;
  maintenanceUrl: string;
  databaseName: string;
  envSource: Env;
  testArgs: string[];
  templateUrl: string;
}

/**
 * Opt-in runner orchestration. The persisted run record is written before the
 * ephemeral database exists and cleared after the child exit and database drop,
 * before the lease is released. A failed drop, unverified child exit, record
 * clear or lease release keeps the lease and record for next-run recovery.
 */
async function runIntegratedSuite(
  input: IntegratedSuiteInput,
): Promise<number> {
  const {
    mode,
    options,
    integration,
    admin,
    maintenanceUrl,
    databaseName,
    envSource,
    testArgs,
    templateUrl,
  } = input;
  const config = integration.config;
  const leaseToken = integration.context.leaseToken;
  const runToken = randomBytes(16).toString('hex');
  const invocationMarker = runnerInvocationMarker({
    slot: config.slot,
    leaseToken,
    runToken,
  });
  const portReservationId =
    mode === 'e2e' ? managedE2eReservationId(runToken) : undefined;
  const createdAt = new Date().toISOString();
  const fixtureProfile =
    mode === 'e2e'
      ? resolveManagedFixtureProfile(
          testArgs,
          envSource,
          options.cwd ?? process.cwd(),
        )
      : null;
  let runRecord: RunRecord = {
    schemaVersion: TEST_ENV_SCHEMA_VERSION,
    slot: config.slot,
    leaseToken,
    runToken,
    invocationMarker,
    mode,
    phase: 'setup',
    databaseName,
    child: null,
    environmentGeneration: integration.context.generation,
    ...(mode === 'e2e' ? { managedPorts: null, portReservationId } : {}),
    createdAt,
    updatedAt: createdAt,
  };
  let recordWritten = false;
  const persistRecord = (
    patch: Partial<
      Pick<
        RunRecord,
        | 'phase'
        | 'child'
        | 'databaseName'
        | 'managedPorts'
        | 'portReservationId'
      >
    >,
  ): void => {
    runRecord = {
      ...runRecord,
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    writeRunRecord(config, runRecord);
  };

  let created = false;
  let smtp: TestSmtpServer | undefined;
  let child: Bun.Subprocess | null = null;
  const childShutdown = createRunnerShutdownController();
  let cleanupStarted = false;
  let cleanupFailed = false;
  let artifactLock: FileLockHandle | null = null;
  let managedPorts: { app: number; realtime: number } | null = null;
  let managedPortReservation: ManagedE2ePortReservation | null = null;

  const onSigint = (): void => childShutdown.signal('SIGINT');
  const onSigterm = (): void => childShutdown.signal('SIGTERM');
  process.on('SIGINT', onSigint);
  process.on('SIGTERM', onSigterm);

  const cleanup = async (): Promise<void> => {
    if (cleanupStarted) return;
    cleanupStarted = true;
    let childGone = true;

    if (recordWritten && runRecord.child !== null) {
      try {
        persistRecord({ phase: 'cleanup' });
      } catch (error) {
        cleanupFailed = true;
        console.error(
          `run-suite ${mode}: failed to record cleanup phase in ${runRecordPath(config)}: ${errorMessage(error)}`,
        );
      }
    }

    // The direct child must be confirmed gone before the database or lease is
    // touched; otherwise retain both for stale-run recovery.
    const activeChild = child;
    if (activeChild !== null) {
      try {
        const status = await childShutdown.ensureExited();
        if (!status.exited || status.rejected) {
          childGone = false;
          cleanupFailed = true;
          console.error(
            `run-suite ${mode}: test child pid ${activeChild.pid} exit was not verified; keeping lease and run record ${runRecordPath(config)}`,
          );
        }
      } catch (error) {
        childGone = false;
        cleanupFailed = true;
        console.error(
          `run-suite ${mode}: failed to terminate test child pid ${activeChild.pid}: ${errorMessage(error)}; keeping lease and run record ${runRecordPath(config)}`,
        );
      }
    }

    if (childGone && activeChild !== null) {
      // Closed listener ports are not proof that descendants exited. Verify
      // process ownership through the invocation marker before any database
      // drop, record clear or lease release.
      const descendants = await waitForInvocationDescendantsGone(
        invocationMarker,
        { timeoutMs: RUNNER_DESCENDANT_CLEANUP_TIMEOUT_MS },
      );
      if (!descendants.gone) {
        childGone = false;
        cleanupFailed = true;
        const detail = descendants.error
          ? `could not probe owned descendant processes (${descendants.error})`
          : `owned descendant process(es) ${descendants.pids.join(', ')} are still alive`;
        console.error(
          `run-suite ${mode}: ${detail} after the test child exited; keeping lease and run record ${runRecordPath(config)}`,
        );
      }
    }
    if (mode === 'e2e' && managedPorts !== null && childGone) {
      const closed = await waitForManagedPortsClosed([
        managedPorts.app,
        managedPorts.realtime,
      ]);
      if (!closed) {
        childGone = false;
        cleanupFailed = true;
        console.error(
          `run-suite ${mode}: managed E2E ports ${managedPorts.app}/${managedPorts.realtime} are still listening after the test child exited; keeping lease and run record ${runRecordPath(config)}`,
        );
      }
    }
    const smtpServer = smtp;
    const outcome = await runCleanupSequence({
      label: `run-suite ${mode}`,
      runRecordPath: runRecordPath(config),
      childGone,
      databaseCreated: created,
      databaseName,
      recordWritten,
      dropDatabase: async () => {
        try {
          await admin.unsafe(
            `DROP DATABASE IF EXISTS "${databaseName}" WITH (FORCE)`,
          );
        } catch (forceError) {
          try {
            await admin.unsafe(`DROP DATABASE IF EXISTS "${databaseName}"`);
          } catch (fallbackError) {
            throw new Error(
              `WITH (FORCE) failed: ${errorMessage(forceError)}; without FORCE: ${errorMessage(fallbackError)}`,
            );
          }
        }
      },
      closeSmtp: smtpServer ? () => smtpServer.close() : undefined,
      closeAdmin: () => admin.close(),
      releasePortReservation:
        managedPortReservation !== null
          ? () => {
              const reservation = managedPortReservation;
              if (reservation === null) return true;
              const released = reservation.release();
              if (!released) return false;
              managedPortReservation = null;
              return true;
            }
          : undefined,
      clearRunRecord: () => clearRunRecord(config, leaseToken),
      releaseLease: async () => {
        const released = await integration.context.release();
        return released !== false;
      },
      report: (message) => console.error(message),
    });
    if (outcome.cleanupFailed) cleanupFailed = true;
  };

  let exitCode = 1;
  try {
    if (mode === 'e2e') {
      assertManagedE2eWorkerArguments(testArgs);
    }
    writeRunRecord(config, runRecord);
    recordWritten = true;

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
    if (mode === 'e2e') {
      artifactLock = acquireFileLock(
        artifactGuardPath(options.cwd ?? process.cwd()),
      );
      assertFreshBuild(options.cwd ?? process.cwd(), envSource);
    }
    if (childShutdown.interruptedSignal !== null) {
      throw new Error('interrupted during test setup');
    }

    const databaseStarted = Date.now();
    await admin.unsafe(`CREATE DATABASE "${databaseName}"`);
    const databaseMs = Date.now() - databaseStarted;
    created = true;
    if (childShutdown.interruptedSignal !== null) {
      throw new Error('interrupted during test setup');
    }

    const ephemeralUrl = replaceDatabase(templateUrl, databaseName);
    if (mode !== 'e2e') {
      smtp = await startTestSmtpServer();
      if (childShutdown.interruptedSignal !== null) {
        throw new Error('interrupted during test setup');
      }
    }
    const env = childEnvironment(
      childIntegrationEnvironment(envSource),
      mode,
      ephemeralUrl,
      smtp ? { host: smtp.host, port: smtp.port } : undefined,
    );
    let managedCredentials: { email: string; password: string } | null = null;
    if (mode === 'e2e') {
      if (portReservationId === undefined) {
        throw new Error('managed E2E port reservation id is unavailable');
      }
      const root = options.cwd ?? process.cwd();
      const databasePort = Number(
        parseDatabaseTarget(templateUrl, 'E2E template URL').port,
      );
      managedPortReservation = await reserveManagedE2ePorts(
        config,
        [databasePort],
        { id: portReservationId },
      );
      managedPorts = managedPortReservation.ports;
      if (recordWritten) {
        persistRecord({
          managedPorts,
          portReservationId: managedPortReservation.id,
        });
      }
      managedCredentials = createManagedE2eCredentials(runRecord.runToken);
      const outputDir = managedE2eOutputDir(root, runRecord.runToken);
      Object.assign(env, {
        ISE_E2E_MANAGED: '1',
        ISE_E2E_RUNNER_PREPARED: '1',
        ISE_ARTIFACT_GUARD_HELD: '1',
        [E2E_FIXTURE_PROFILE_ENV]: fixtureProfile?.profile ?? 'full',
        E2E_PORT: String(managedPorts.app),
        E2E_REALTIME_PORT: String(managedPorts.realtime),
        BETTER_AUTH_URL: `http://127.0.0.1:${managedPorts.app}`,
        REALTIME_PUBLIC_URL: `ws://127.0.0.1:${managedPorts.realtime}`,
        E2E_OUTPUT_DIR: outputDir,
        TEMPORARY_EVIDENCE_DIR: join(outputDir, 'evidence'),
        PLAYWRIGHT_SCREENSHOT_DIR: join(outputDir, 'screenshots'),
        BETTER_AUTH_COOKIE_PREFIX: `iserve-e2e-${runRecord.runToken.slice(0, 8)}`,
        E2E_LECTURER_EMAIL: managedCredentials.email,
        E2E_LECTURER_PASSWORD: managedCredentials.password,
        BOOTSTRAP_LECTURER_EMAIL: managedCredentials.email,
        BOOTSTRAP_LECTURER_PASSWORD: managedCredentials.password,
        BOOTSTRAP_LECTURER_NAME: 'E2E Run Lecturer',
      });
      delete env.E2E_BASE_URL;
      delete env.E2E_WEB_SERVER_COMMAND;
      delete env.E2E_REALTIME_COMMAND;
      delete env.E2E_REUSE_EXISTING_SERVER;
      delete env.E2E_REALTIME_PUBLIC_URL;
      delete env.ENABLE_QUEUE_DISPATCH;
    }
    const preflightStarted = Date.now();
    const preflight = await runPreflight(mode, env, { root: options.cwd });
    const preflightMs = Date.now() - preflightStarted;
    console.log(`preflight ${preflight.mode}: OK (ephemeral ${databaseName})`);
    let databaseTimings: ManagedDatabaseTimings | null = null;
    if (mode === 'e2e' && managedCredentials !== null) {
      databaseTimings = await prepareManagedE2eDatabase(
        env,
        ephemeralUrl,
        managedCredentials,
      );
      // Only the managed E2E harness may enable the QA XLSX policy, and only
      // for the bootstrapped Lecturer profile resolved from this run's DB.
      delete env.ENABLE_LECTURER_XLSX_QA_EXPORT;
      delete env.LECTURER_XLSX_QA_EXPORT_PROFILE_IDS;
      delete env[E2E_XLSX_QA_EXPORT_PROFILE_ID_ENV];
      const optIn = env[E2E_XLSX_QA_EXPORT_OPT_IN_ENV];
      if (optIn !== undefined && optIn !== '1') {
        throw new Error(
          `${E2E_XLSX_QA_EXPORT_OPT_IN_ENV} must be "1" when set`,
        );
      }
      if (optIn === '1') {
        env[E2E_XLSX_QA_EXPORT_PROFILE_ID_ENV] =
          databaseTimings.lecturerProfileId;
      }
    }
    if (mode === 'e2e') {
      console.log(
        `managed e2e setup: create-db=${databaseMs}ms preflight=${preflightMs}ms prepare-db=${databaseTimings?.totalMs ?? 0}ms (migrate=${databaseTimings?.migrationsMs ?? 0}ms bootstrap=${databaseTimings?.bootstrapMs ?? 0}ms seed=${databaseTimings?.seedMs ?? 0}ms) fixtures=${fixtureProfile?.profile ?? 'full'} selection=${fixtureProfile?.selection.reason ?? 'unknown'}`,
      );
    }
    if (childShutdown.interruptedSignal !== null) {
      throw new Error('interrupted during test setup');
    }

    persistRecord({
      phase: 'spawning',
      child: null,
      ...(mode === 'e2e' && managedPorts !== null
        ? {
            managedPorts,
            ...(managedPortReservation !== null
              ? { portReservationId: managedPortReservation.id }
              : {}),
          }
        : {}),
    });
    if (childShutdown.interruptedSignal !== null) {
      throw new Error('interrupted during test setup');
    }
    if (mode === 'e2e') {
      env.ISE_E2E_RUN_STARTED_AT = String(Date.now());
    }
    env[RUNNER_INVOCATION_MARKER_ENV] = invocationMarker;
    const spawnedAt = Date.now();
    const spawned = Bun.spawn({
      cmd: commandFor(mode, testArgs),
      cwd: options.cwd,
      env,
      stdout: options.stdout ?? 'inherit',
      stderr: options.stderr ?? 'inherit',
      stdin: options.stdin ?? 'inherit',
    });
    child = spawned;
    childShutdown.attach(spawned);
    const startTime = getProcessStartTime(spawned.pid);
    if (startTime !== null && startTime.trim() !== '') {
      persistRecord({
        phase: 'child',
        child: { pid: spawned.pid, startTime },
      });
    } else {
      // Do not persist an unverifiable child identity. Recovery refuses an
      // ambiguous spawning record, while normal cleanup still verifies the
      // attached child handle and invocation marker before dropping state.
      console.error(
        `run-suite ${mode}: could not record start-time identity for test child pid ${spawned.pid}; keeping spawning phase until exit`,
      );
    }
    if (childShutdown.interruptedSignal !== null) {
      childShutdown.signal(childShutdown.interruptedSignal);
    }

    const code = await spawned.exited;
    if (mode === 'e2e') {
      console.log(`managed e2e child wall: ${Date.now() - spawnedAt}ms`);
    }
    const signal = childShutdown.interruptedSignal;
    exitCode = signal !== null ? signalExitCode(signal) : code;
  } catch (error) {
    const signal = childShutdown.interruptedSignal;
    if (signal === null) {
      console.error(`run-suite ${mode}: FAILED`);
      console.error(errorMessage(error));
      exitCode = 1;
    } else {
      exitCode = signalExitCode(signal);
    }
  } finally {
    try {
      await cleanup();
    } catch (error) {
      cleanupFailed = true;
      console.error(
        `run-suite ${mode}: unexpected cleanup failure: ${errorMessage(error)}`,
      );
    } finally {
      process.off('SIGINT', onSigint);
      process.off('SIGTERM', onSigterm);
      artifactLock?.release();
      artifactLock = null;
      if (managedPortReservation !== null) {
        console.error(
          `run-suite ${mode}: retained managed E2E port reservation ${managedPortReservation.path} (id ${managedPortReservation.id}) with lease and run record ${runRecordPath(config)} for recovery`,
        );
      }
    }
    const signal = childShutdown.interruptedSignal;
    if (signal !== null) {
      exitCode = signalExitCode(signal);
    }
    exitCode = cleanupFailureExitCode(exitCode, cleanupFailed);
  }
  return exitCode;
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
      integration = await (
        options.prepareIntegration ?? prepareRunnerIntegration
      )(envSource, mode, options.cwd);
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
  if (integration) {
    return runIntegratedSuite({
      mode,
      options,
      integration,
      admin,
      maintenanceUrl,
      databaseName,
      envSource,
      testArgs,
      templateUrl,
    });
  }
  let created = false;
  let exitCode = 1;
  let child: Bun.Subprocess | null = null;
  let smtp: TestSmtpServer | undefined;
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
