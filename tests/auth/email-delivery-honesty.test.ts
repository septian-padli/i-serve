import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  test,
} from 'bun:test';
import { SQL } from 'bun';
import { eq } from 'drizzle-orm';
import { problemSchema } from '../../src/contracts/dto';
import { assertIsolatedTestDatabase } from '../../scripts/database/guard';
import { runMigrations } from '../../scripts/database/migrate';
import {
  resetMailerForTests,
  setMailer,
  type EmailMessage,
  type Mailer,
} from '../../src/infrastructure/email';
import { resetAuthCooldowns } from '../../src/infrastructure/auth/cooldown';

const BASE_URL = 'http://localhost:3000';
const password = 'Correct-Horse-Battery-9';
const originalDevUrl = process.env.DATABASE_URL;
const testUrl = process.env.TEST_DATABASE_URL;
if (!testUrl) throw new Error('TEST_DATABASE_URL is required');
if (!originalDevUrl) throw new Error('DATABASE_URL is required');
assertIsolatedTestDatabase(testUrl, originalDevUrl);
process.env.DATABASE_URL = testUrl;

const SMTP_KEYS = [
  'SMTP_HOST',
  'SMTP_PORT',
  'SMTP_SECURE',
  'SMTP_USER',
  'SMTP_PASSWORD',
  'EMAIL_FROM_NAME',
  'EMAIL_FROM_ADDRESS',
] as const;

const savedSmtp = new Map<string, string | undefined>();
for (const key of SMTP_KEYS) savedSmtp.set(key, process.env[key]);

type AuthModule = typeof import('../../src/infrastructure/auth');
type SchemaModule = typeof import('../../src/infrastructure/database/schema');
type AuthRoute = typeof import('../../src/app/api/auth/[...all]/route');

let setupSql: SQL;
let auth: AuthModule;
let schema: SchemaModule;
let authRoute: AuthRoute;

const sentMessages: EmailMessage[] = [];
const workingMailer: Mailer = {
  async send(message) {
    sentMessages.push(message);
  },
};
const rejectingMailer: Mailer = {
  async send() {
    throw new Error('smtp transport rejected the recipient');
  },
};

function cookieHeader(response: Response): string {
  return response.headers
    .getSetCookie()
    .map((value) => value.split(';', 1)[0])
    .filter(Boolean)
    .join('; ');
}

async function callAuth(
  path: string,
  method: 'GET' | 'POST',
  init: { body?: unknown; cookie?: string } = {},
): Promise<Response> {
  const request = new Request(`${BASE_URL}/api/auth${path}`, {
    method,
    headers: {
      origin: BASE_URL,
      ...(init.cookie ? { cookie: init.cookie } : {}),
      ...(init.body ? { 'content-type': 'application/json' } : {}),
    },
    ...(init.body ? { body: JSON.stringify(init.body) } : {}),
  });
  return method === 'GET' ? authRoute.GET(request) : authRoute.POST(request);
}

function signUp(email: string, name = 'Email Honesty Student') {
  return callAuth('/sign-up/email', 'POST', {
    body: { email, password, name },
  });
}

function resend(email: string) {
  return callAuth('/send-verification-email', 'POST', { body: { email } });
}

function disableSmtp(): void {
  for (const key of SMTP_KEYS) delete process.env[key];
}

function restoreSmtp(): void {
  for (const key of SMTP_KEYS) {
    const value = savedSmtp.get(key);
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
}

async function userRows(email: string) {
  return auth
    .getAuthDb()
    .select({ id: schema.users.id })
    .from(schema.users)
    .where(eq(schema.users.email, email));
}

async function expectGenericUnavailable(response: Response): Promise<void> {
  expect(response.status).toBe(503);
  expect(response.headers.get('content-type')).toContain(
    'application/problem+json',
  );
  const problem = problemSchema.parse(await response.json());
  expect(problem.code).toBe('TECHNICAL_FAILURE');
  expect(problem.status).toBe(503);
  expect(problem.detail).toBe('Email delivery is temporarily unavailable.');
}

beforeAll(async () => {
  auth = await import('../../src/infrastructure/auth');
  await auth.closeAuth();
  setupSql = new SQL(testUrl, { max: 2 });
  await setupSql`DROP SCHEMA IF EXISTS app CASCADE`;
  await setupSql`DROP SCHEMA IF EXISTS drizzle CASCADE`;
  await setupSql`DROP SCHEMA IF EXISTS pgboss CASCADE`;
  await runMigrations(testUrl);
  schema = await import('../../src/infrastructure/database/schema');
  authRoute = await import('../../src/app/api/auth/[...all]/route');
  setMailer(workingMailer);
});

afterEach(() => {
  resetMailerForTests();
  setMailer(workingMailer);
  restoreSmtp();
  resetAuthCooldowns();
});

afterAll(async () => {
  try {
    resetMailerForTests();
    await auth.closeAuth();
  } finally {
    try {
      await setupSql.close();
    } finally {
      restoreSmtp();
      process.env.DATABASE_URL = originalDevUrl;
    }
  }
});

describe('verification email honesty', () => {
  test('sign-up answers a generic 503 for a new address when SMTP is absent', async () => {
    disableSmtp();
    resetMailerForTests();
    const email = `honesty.new.${Date.now()}@example.test`;

    const response = await signUp(email);

    await expectGenericUnavailable(response);
    expect(await userRows(email)).toHaveLength(0);
  });

  test('sign-up answers the same 503 for an existing address', async () => {
    const email = `honesty.existing.${Date.now()}@example.test`;
    disableSmtp();
    resetMailerForTests();
    setMailer(workingMailer);
    const created = await signUp(email);
    expect(created.status).toBe(200);

    disableSmtp();
    resetMailerForTests();
    const response = await signUp(email, 'Someone Else');

    await expectGenericUnavailable(response);
  });

  test('resend answers 503 instead of a false success when SMTP is absent', async () => {
    disableSmtp();
    resetMailerForTests();
    const email = `honesty.resend.${Date.now()}@example.test`;

    await expectGenericUnavailable(await resend(email));
  });

  test('the 503 path consumes no cooldown for the address', async () => {
    disableSmtp();
    resetMailerForTests();
    resetAuthCooldowns();
    const email = `honesty.cooldown.${Date.now()}@example.test`;

    // The first anonymous request reaches the capability gate; the record is
    // armed before it, so a suppressed retry keeps the existing generic 200.
    await expectGenericUnavailable(await resend(email));
    const suppressed = await resend(email);
    expect(suppressed.status).toBe(200);
    expect(await suppressed.json()).toEqual({ status: true });
  });

  test('partial SMTP configuration answers 503 for both routes', async () => {
    disableSmtp();
    resetMailerForTests();
    process.env.SMTP_HOST = 'smtp.example.test';
    const email = `honesty.partial.${Date.now()}@example.test`;

    await expectGenericUnavailable(await signUp(email));
    await expectGenericUnavailable(await resend(email));
  });

  test('a rejecting transport surfaces on resend and never leaks its error', async () => {
    restoreSmtp();
    resetMailerForTests();
    setMailer(rejectingMailer);
    const email = `honesty.rejected.${Date.now()}@example.test`;

    // Sign-up commits the user and Better Auth swallows the post-commit send
    // failure, so the account stays created and unverified (resend can retry).
    const signUpResponse = await signUp(email);
    expect(signUpResponse.status).toBe(200);
    const [user] = await userRows(email);
    expect(user).toBeDefined();

    resetAuthCooldowns();
    const resendResponse = await resend(email);
    const raw = await resendResponse.text();
    expect(resendResponse.status).toBe(503);
    const problem = problemSchema.parse(JSON.parse(raw));
    expect(problem.code).toBe('TECHNICAL_FAILURE');
    expect(raw).not.toContain('smtp transport rejected');
  });

  test('keeps the working happy paths and blocks the unverified account', async () => {
    restoreSmtp();
    setMailer(workingMailer);
    sentMessages.length = 0;
    resetAuthCooldowns();
    const email = `honesty.working.${Date.now()}@example.test`;

    const created = await signUp(email);
    expect(created.status).toBe(200);
    expect(await userRows(email)).toHaveLength(1);

    const resent = await resend(email);
    expect(resent.status).toBe(200);
    expect(await resent.json()).toEqual({ status: true });
    expect(sentMessages.length).toBeGreaterThan(0);

    // With email verification required, Better Auth answers a duplicate sign-up
    // with a synthetic 200 (anti-enumeration) and creates no second row.
    const duplicate = await signUp(email);
    expect(duplicate.status).toBe(200);
    expect(duplicate.headers.getSetCookie()).toHaveLength(0);
    expect(await userRows(email)).toHaveLength(1);

    const signIn = await callAuth('/sign-in/email', 'POST', {
      body: { email, password },
    });
    expect(signIn.status).toBe(403);
    const body = (await signIn.json()) as { message?: string };
    expect(body.message).toBe('Email not verified');
    expect(cookieHeader(signIn)).toBe('');
  });
});
