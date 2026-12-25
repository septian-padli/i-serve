import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { SQL } from 'bun';
import { eq } from 'drizzle-orm';
import { assertIsolatedTestDatabase } from '../../scripts/database/guard';
import { runMigrations } from '../../scripts/database/migrate';
import {
  setMailer,
  type EmailMessage,
  type Mailer,
} from '../../src/infrastructure/email';
import { resetAuthCooldowns } from '../../src/infrastructure/auth/cooldown';
import { markFixtureAccountVerified } from './support/verified-accounts';

const BASE_URL = 'http://localhost:3000';
const password = 'Correct-Horse-Battery-9';
const originalDevUrl = process.env.DATABASE_URL;
const testUrl = process.env.TEST_DATABASE_URL;
if (!testUrl) throw new Error('TEST_DATABASE_URL is required');
if (!originalDevUrl) throw new Error('DATABASE_URL is required');
assertIsolatedTestDatabase(testUrl, originalDevUrl);
process.env.DATABASE_URL = testUrl;

type AuthModule = typeof import('../../src/infrastructure/auth');
type SchemaModule = typeof import('../../src/infrastructure/database/schema');
type AuthRoute = typeof import('../../src/app/api/auth/[...all]/route');

let setupSql: SQL;
let auth: AuthModule;
let schema: SchemaModule;
let authRoute: AuthRoute;

const sentMessages: EmailMessage[] = [];
const fakeMailer: Mailer = {
  async send(message) {
    sentMessages.push(message);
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

async function signUp(email: string, name = 'Verification Resend Student') {
  const response = await callAuth('/sign-up/email', 'POST', {
    body: { email, password, name },
  });
  expect(response.status).toBe(200);
  expect(response.headers.getSetCookie()).toHaveLength(0);
  return response;
}

async function signIn(email: string) {
  const response = await callAuth('/sign-in/email', 'POST', {
    body: { email, password },
  });
  expect(response.status).toBe(200);
  return cookieHeader(response);
}

async function resend(email: string, cookie = '') {
  return callAuth('/send-verification-email', 'POST', {
    body: { email },
    ...(cookie ? { cookie } : {}),
  });
}

function messagesFor(email: string): EmailMessage[] {
  return sentMessages.filter((message) => message.to === email);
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
  setMailer(fakeMailer);
});

afterAll(async () => {
  try {
    setMailer(null);
    await auth.closeAuth();
  } finally {
    try {
      await setupSql.close();
    } finally {
      process.env.DATABASE_URL = originalDevUrl;
    }
  }
});

describe('send-verification-email', () => {
  test('sends one confirmation mail for an unverified account', async () => {
    sentMessages.length = 0;
    resetAuthCooldowns();
    const email = `resend.unverified.${Date.now()}@example.test`;
    await signUp(email);
    sentMessages.length = 0;

    const response = await resend(email);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: true });
    const messages = messagesFor(email);
    expect(messages).toHaveLength(1);
    expect(messages[0]!.text).toContain('/verify-email?');
    expect(messages[0]!.text).toContain('token=');
  });

  test('answers 200 generically for an unknown address without sending mail', async () => {
    sentMessages.length = 0;
    resetAuthCooldowns();
    const email = `resend.unknown.${Date.now()}@example.test`;

    const response = await resend(email);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: true });
    expect(messagesFor(email)).toHaveLength(0);
  });

  test('answers 200 generically for an already-verified address without sending mail', async () => {
    sentMessages.length = 0;
    resetAuthCooldowns();
    const email = `resend.verified.${Date.now()}@example.test`;
    await signUp(email);
    await markFixtureAccountVerified(auth.getAuthDb(), email);
    sentMessages.length = 0;

    const response = await resend(email);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: true });
    expect(messagesFor(email)).toHaveLength(0);
  });

  test('rejects a signed-in verified account without sending another mail', async () => {
    sentMessages.length = 0;
    resetAuthCooldowns();
    const email = `resend.signedin.${Date.now()}@example.test`;
    await signUp(email);
    await markFixtureAccountVerified(auth.getAuthDb(), email);
    const cookie = await signIn(email);
    sentMessages.length = 0;

    const response = await resend(email, cookie);
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({
      message: 'Email is already verified',
    });
    expect(messagesFor(email)).toHaveLength(0);

    const prefix = process.env.BETTER_AUTH_COOKIE_PREFIX ?? 'better-auth';
    const foreignCookie = cookie.replace(
      `${prefix}.session_token=`,
      'other-worktree.session_token=',
    );
    const foreignResponse = await resend(email, foreignCookie);
    expect(foreignResponse.status).toBe(200);
    expect(await foreignResponse.json()).toEqual({ status: true });
    expect(messagesFor(email)).toHaveLength(0);
  });

  test('sends a resend for a signed-in account that became unverified', async () => {
    sentMessages.length = 0;
    resetAuthCooldowns();
    const email = `resend.session-unverified.${Date.now()}@example.test`;
    await signUp(email);
    await markFixtureAccountVerified(auth.getAuthDb(), email);
    const cookie = await signIn(email);
    await auth
      .getAuthDb()
      .update(schema.users)
      .set({ emailVerified: false, updatedAt: new Date() })
      .where(eq(schema.users.email, email));
    sentMessages.length = 0;

    const response = await resend(email, cookie);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: true });
    expect(messagesFor(email)).toHaveLength(1);
  });

  test('suppresses a second resend for the same normalized address inside 60s', async () => {
    sentMessages.length = 0;
    resetAuthCooldowns();
    const email = `resend.suppress.${Date.now()}@example.test`;
    await signUp(email);
    sentMessages.length = 0;

    const first = await resend(email);
    expect(first.status).toBe(200);
    expect(await first.json()).toEqual({ status: true });
    expect(messagesFor(email)).toHaveLength(1);

    const normalized = `  ${email.toUpperCase()} `;
    const second = await resend(normalized);
    expect(second.status).toBe(200);
    expect(await second.json()).toEqual({ status: true });
    expect(messagesFor(email)).toHaveLength(1);
  });
});
