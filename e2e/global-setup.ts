import { SQL } from 'bun';
import { randomBytes } from 'node:crypto';
import http from 'node:http';
import https from 'node:https';
import { startTestSmtpServer } from '../tests/setup/test-smtp-server';
import { runMigrations } from '../scripts/database/migrate';
import { parseDatabaseTarget } from '../scripts/database/guard';
import { e2eDatabaseUrl } from '../tests/integration/helpers';
import { seedE2eLearningFixtures } from './support/seed-learning';
import {
  ensureFixtureStudent,
  seedBrowserFixtures,
} from './support/browser-fixtures';
import { assertRunCookiePrefix } from './support/fixture-auth';
import { seedDashboardResultsFixtures } from './support/seed-dashboard-results';
import {
  LECTURER_EMAIL,
  LECTURER_NAME,
  LECTURER_PASSWORD,
  setProfileStatus,
} from './support/accounts';
import {
  E2E_FIXTURE_PROFILE_ENV,
  executeFixturePreparation,
  parseFixtureProfile,
  planFixturePreparation,
} from '../scripts/test/e2e-fixtures';

function bootstrapLecturer(databaseUrl: string): void {
  if (!process.env.BETTER_AUTH_SECRET) {
    throw new Error('BETTER_AUTH_SECRET is required for the browser suite');
  }
  if (!LECTURER_EMAIL || !LECTURER_PASSWORD) {
    throw new Error(
      'BOOTSTRAP_LECTURER_EMAIL and BOOTSTRAP_LECTURER_PASSWORD are required to provision the synthetic Lecturer',
    );
  }

  const script =
    process.env.E2E_BOOTSTRAP_SCRIPT ?? 'scripts/auth/bootstrap-lecturer.ts';
  const result = Bun.spawnSync({
    cmd: ['bun', script],
    env: {
      ...process.env,
      DATABASE_URL: databaseUrl,
      BOOTSTRAP_LECTURER_EMAIL: LECTURER_EMAIL,
      BOOTSTRAP_LECTURER_PASSWORD: LECTURER_PASSWORD,
      BOOTSTRAP_LECTURER_NAME: LECTURER_NAME,
    },
    stdout: 'pipe',
    stderr: 'pipe',
  });

  if (result.exitCode === 0) {
    return;
  }

  const output = `${result.stdout.toString()}\n${result.stderr.toString()}`;
  if (output.includes('LECTURER_EXISTS')) {
    return;
  }
  throw new Error(
    `First-Lecturer bootstrap failed with exit ${result.exitCode}: ${output.slice(0, 500)}`,
  );
}

function readCookieHeader(response: Response): string {
  const cookies =
    typeof response.headers.getSetCookie === 'function'
      ? response.headers.getSetCookie()
      : [];
  const raw = cookies.length
    ? cookies
    : [response.headers.get('set-cookie') ?? ''].filter(Boolean);
  return raw
    .map((cookie) => cookie.split(';')[0]?.trim() ?? '')
    .filter(Boolean)
    .join('; ');
}

async function signInEmail(
  baseUrl: string,
  email: string,
  password: string,
  label: string,
): Promise<string> {
  const response = await fetch(`${baseUrl}/api/auth/sign-in/email`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: baseUrl },
    body: JSON.stringify({ email, password }),
    redirect: 'manual',
  });
  if (!response.ok) {
    throw new Error(
      `${label} identity sign-in failed with status ${response.status}`,
    );
  }
  const cookie = readCookieHeader(response);
  if (!cookie) {
    throw new Error(`${label} identity sign-in returned no session cookie`);
  }
  assertRunCookiePrefix(cookie, label);
  return cookie;
}

async function verifyApplicationDatabaseIdentity(
  databaseUrl: string,
  baseUrl: string,
): Promise<void> {
  const target = parseDatabaseTarget(databaseUrl, 'E2E_DATABASE_URL');
  const sql = new SQL(databaseUrl, { max: 1 });
  try {
    const rows = (await sql`
      SELECT current_database() AS database
    `) as { database: string }[];
    if (rows[0]?.database !== target.database) {
      throw new Error(
        `application database identity mismatch: expected ${target.database}, connected to ${rows[0]?.database ?? 'unknown'}`,
      );
    }
    const users = (await sql`
      SELECT id
        FROM app.users
       WHERE email = ${LECTURER_EMAIL}
       LIMIT 1
    `) as { id: string }[];
    if (users.length !== 1) {
      throw new Error(
        'application database identity mismatch: run Lecturer is absent from the disposable database',
      );
    }
    await signInEmail(
      baseUrl,
      LECTURER_EMAIL,
      LECTURER_PASSWORD,
      'Run Lecturer',
    );
  } finally {
    await sql.close({ timeout: 1 });
  }
}

async function verifyRealtimeDatabaseIdentity(
  baseUrl: string,
  cookie: string,
): Promise<void> {
  const realtimeUrl = process.env.REALTIME_PUBLIC_URL;
  if (!realtimeUrl) {
    throw new Error(
      'REALTIME_PUBLIC_URL is required for realtime identity probing',
    );
  }
  const sessionResponse = await fetch(`${baseUrl}/api/v1/sessions`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      origin: baseUrl,
      cookie,
      'idempotency-key': `e2e-realtime-identity-${randomBytes(4).toString('hex')}`,
    },
    body: JSON.stringify({
      unitSlug: 'telephone-courtesy',
      scenarioSlug: 'reservation-call',
      activityType: 'conversation',
    }),
  });
  const sessionBody = (await sessionResponse.json()) as {
    summary?: { status?: { sessionSlug?: string } };
  };
  const sessionSlug = sessionBody.summary?.status?.sessionSlug;
  if (!sessionResponse.ok || !sessionSlug) {
    throw new Error(
      `realtime identity probe could not create an application session (status ${sessionResponse.status})`,
    );
  }
  const parsed = new URL(realtimeUrl);
  const secure = parsed.protocol === 'wss:';
  const options = {
    hostname: parsed.hostname,
    port: parsed.port,
    path: `/ws/v1/conversation/${sessionSlug}`,
    method: 'GET',
    headers: {
      Connection: 'Upgrade',
      Upgrade: 'websocket',
      'Sec-WebSocket-Version': '13',
      'Sec-WebSocket-Key': randomBytes(16).toString('base64'),
      'Sec-WebSocket-Protocol': 'iserve.conversation.v1',
      Origin: baseUrl,
      Cookie: cookie,
    },
  };
  await new Promise<void>((resolve, reject) => {
    const request = (secure ? https : http).request(options);
    const timer = setTimeout(() => {
      request.destroy();
      reject(new Error('realtime identity upgrade handshake timed out'));
    }, 5_000);
    request.once('upgrade', (_response, socket) => {
      clearTimeout(timer);
      socket.destroy();
      resolve();
    });
    request.once('response', (response) => {
      clearTimeout(timer);
      if (response.statusCode === 101) {
        response.destroy();
        resolve();
        return;
      }
      response.resume();
      reject(
        new Error(
          `realtime identity upgrade was rejected with status ${response.statusCode}`,
        ),
      );
    });
    request.once('error', (error) => {
      clearTimeout(timer);
      reject(new Error(`realtime identity upgrade failed: ${error.message}`));
    });
    request.end();
  });
}

/**
 * Prepares the browser suite's own isolated database. Managed t1 runs prepare
 * migrations and direct seeds before Playwright spawns servers; direct runs
 * retain the original self-contained setup path.
 */
export default async function globalSetup(): Promise<void> {
  const globalStarted = Date.now();
  // In-process fixture auth and Lecturer bootstrap call signUpEmail, which
  // schedules a verification mail; keep that setup-phase delivery on loopback.
  const smtp = await startTestSmtpServer();
  const smtpEnv = {
    SMTP_HOST: smtp.host,
    SMTP_PORT: String(smtp.port),
    SMTP_SECURE: 'false',
    SMTP_USER: 'e2e',
    SMTP_PASSWORD: 'e2e',
    EMAIL_FROM_NAME: 'i-serve e2e',
    EMAIL_FROM_ADDRESS: 'noreply@example.test',
  };
  const previousSmtpEnv = new Map<string, string | undefined>();
  for (const key of Object.keys(smtpEnv)) {
    previousSmtpEnv.set(key, process.env[key]);
    process.env[key] = smtpEnv[key as keyof typeof smtpEnv];
  }
  try {
    const runStartedAt = Number(process.env.ISE_E2E_RUN_STARTED_AT ?? '0');
    const databaseUrl = e2eDatabaseUrl();
    const runnerPrepared = process.env.ISE_E2E_RUNNER_PREPARED === '1';
    const parsedProfile =
      process.env.ISE_E2E_MANAGED === '1'
        ? parseFixtureProfile(process.env[E2E_FIXTURE_PROFILE_ENV])
        : 'full';
    const plan = planFixturePreparation(parsedProfile);
    const fixtureProfile =
      parsedProfile === 'full'
        ? 'full'
        : parsedProfile.length === 0
          ? 'base'
          : parsedProfile.join(',');
    if (!runnerPrepared) {
      await runMigrations(databaseUrl);
      // Content seeding needs the bootstrap Lecturer profile for reviewed audio.
      bootstrapLecturer(databaseUrl);
      await seedE2eLearningFixtures(databaseUrl);
    }
    const reset = await setProfileStatus(LECTURER_EMAIL, 'active');
    if (reset !== 1) {
      throw new Error(
        'Synthetic Lecturer profile was not found after bootstrap',
      );
    }
    const baseUrl =
      process.env.E2E_BASE_URL ??
      `http://127.0.0.1:${process.env.E2E_PORT ?? 3100}`;
    let identityMs = 0;
    let studentAuthMs = 0;
    let realtimeProbeMs = 0;
    let browserFixturesMs = 0;
    let dashboardFixturesMs = 0;
    if (runnerPrepared) {
      await executeFixturePreparation(plan, {
        async verifyApplicationIdentity() {
          const started = Date.now();
          await verifyApplicationDatabaseIdentity(databaseUrl, baseUrl);
          identityMs = Date.now() - started;
        },
        async ensureStudentAuth() {
          const started = Date.now();
          const cookie = await ensureFixtureStudent(baseUrl);
          assertRunCookiePrefix(cookie, 'Fixture Student');
          studentAuthMs = Date.now() - started;
          return cookie;
        },
        async verifyRealtimeIdentity(cookie) {
          const started = Date.now();
          await verifyRealtimeDatabaseIdentity(baseUrl, cookie);
          realtimeProbeMs = Date.now() - started;
        },
        async seedBrowserFixtures(cookie) {
          const started = Date.now();
          await seedBrowserFixtures(baseUrl, cookie);
          browserFixturesMs = Date.now() - started;
        },
        async seedDashboardFixtures() {
          const started = Date.now();
          await seedDashboardResultsFixtures(databaseUrl, baseUrl);
          dashboardFixturesMs = Date.now() - started;
        },
      });
    } else {
      if (plan.browserFixtures) {
        const started = Date.now();
        await seedBrowserFixtures(baseUrl);
        browserFixturesMs = Date.now() - started;
      }
      if (plan.dashboardFixtures) {
        const started = Date.now();
        await seedDashboardResultsFixtures(databaseUrl, baseUrl);
        dashboardFixturesMs = Date.now() - started;
      }
    }
    if (runnerPrepared) {
      const startupToSetupStartMs =
        runStartedAt > 0 ? globalStarted - runStartedAt : -1;
      console.log(
        `managed e2e global setup: startup-to-setup-start=${startupToSetupStartMs}ms identity=${identityMs}ms http-fixtures=${browserFixturesMs + dashboardFixturesMs}ms realtime-probe=${realtimeProbeMs}ms total=${Date.now() - globalStarted}ms`,
      );
      console.log(
        `managed e2e fixtures: profile=${fixtureProfile} browser-fixtures=${browserFixturesMs}ms dashboard-fixtures=${dashboardFixturesMs}ms student-auth=${studentAuthMs}ms`,
      );
    }
  } finally {
    for (const [key, value] of previousSmtpEnv) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    await smtp.close().catch(() => {});
  }
}
