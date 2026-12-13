import { afterAll, beforeAll, describe, expect, spyOn, test } from 'bun:test';
import { SQL } from 'bun';
import { eq } from 'drizzle-orm';
import { SignJWT } from 'jose';
import { assertIsolatedTestDatabase } from '../../scripts/database/guard';
import { runMigrations } from '../../scripts/database/migrate';
import {
  setMailer,
  type EmailMessage,
  type Mailer,
} from '../../src/infrastructure/email';
import { resetAuthCooldowns } from '../../src/infrastructure/auth/cooldown';
import { problemSchema } from '../../src/contracts/dto';
import { getLogger } from '../../src/infrastructure/observability/logger';

const BASE_URL = 'http://localhost:3000';
const password = 'Correct-Horse-Battery-9';
const originalDevUrl = process.env.DATABASE_URL;
const testUrl = process.env.TEST_DATABASE_URL;
if (!testUrl) throw new Error('TEST_DATABASE_URL is required');
if (!originalDevUrl) throw new Error('DATABASE_URL is required');
const authSecret = process.env.BETTER_AUTH_SECRET;
if (!authSecret) throw new Error('BETTER_AUTH_SECRET is required');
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

async function signUp(email: string, name = 'Verification Flow Student') {
  const response = await callAuth('/sign-up/email', 'POST', {
    body: { email, password, name },
  });
  const body = (await response.json()) as {
    token: null;
    user: { id: string; email: string; emailVerified: boolean };
  };
  return { response, body };
}

function lastMessageFor(email: string): EmailMessage {
  const messages = sentMessages.filter((message) => message.to === email);
  expect(messages).toHaveLength(1);
  return messages[0]!;
}

function verificationUrl(message: EmailMessage): URL {
  const match = /https?:\/\/[^\s"'<>]*\/verify-email\?[^\s"'<>]+/.exec(
    message.text,
  );
  if (!match) throw new Error('Verification mail has no confirmation URL');
  return new URL(match[0]);
}

function verificationToken(message: EmailMessage): string {
  const token = verificationUrl(message).searchParams.get('token');
  if (!token) throw new Error('Verification URL has no token');
  return token;
}

async function verify(token: string, callbackURL = '/login') {
  return callAuth(
    `/verify-email?token=${encodeURIComponent(token)}&callbackURL=${encodeURIComponent(callbackURL)}`,
    'GET',
  );
}

function redirectTarget(response: Response): URL {
  const location = response.headers.get('location');
  if (!location) throw new Error('Verification response has no location');
  return new URL(location, BASE_URL);
}

async function userByEmail(email: string) {
  const [user] = await auth
    .getAuthDb()
    .select()
    .from(schema.users)
    .where(eq(schema.users.email, email))
    .limit(1);
  if (!user) throw new Error(`No auth user for ${email}`);
  return user;
}

async function profileByEmail(email: string) {
  const user = await userByEmail(email);
  const [profile] = await auth
    .getAuthDb()
    .select()
    .from(schema.userProfiles)
    .where(eq(schema.userProfiles.authUserId, user.id))
    .limit(1);
  if (!profile) throw new Error(`No profile for ${email}`);
  return profile;
}

async function signIn(email: string, candidate = password) {
  const response = await callAuth('/sign-in/email', 'POST', {
    body: { email, password: candidate },
  });
  return response;
}

function mintToken(payload: { email: string; userId: string }, exp: number) {
  return new SignJWT(payload)
    .setProtectedHeader({ alg: 'HS256' })
    .setExpirationTime(exp)
    .sign(new TextEncoder().encode(authSecret));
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

describe('student registration', () => {
  test('creates an unverified account, sends one confirmation mail, and issues no session', async () => {
    sentMessages.length = 0;
    const email = `flow.signup.${Date.now()}@example.test`;
    const { response, body } = await signUp(email);

    expect(response.status).toBe(200);
    expect(response.headers.getSetCookie()).toHaveLength(0);
    expect(body.token).toBeNull();
    expect(body.user.email).toBe(email);
    expect(body.user.emailVerified).toBe(false);

    const user = await userByEmail(email);
    expect(user.emailVerified).toBe(false);
    const profile = await profileByEmail(email);
    expect(profile.role).toBe('student');
    expect(profile.status).toBe('active');
    const [account] = await auth
      .getAuthDb()
      .select()
      .from(schema.accounts)
      .where(eq(schema.accounts.userId, user.id))
      .limit(1);
    expect(account?.providerId).toBe('credential');

    const message = lastMessageFor(email);
    const url = verificationUrl(message);
    expect(url.origin).toBe(BASE_URL);
    expect(url.pathname).toBe('/verify-email');
    expect(url.pathname).not.toContain('/api/auth');
    const locale = url.searchParams.get('locale');
    expect(locale === 'en' || locale === 'id').toBe(true);
    expect(verificationToken(message).length).toBeGreaterThan(0);
    expect(message.html ?? '').not.toContain('/api/auth/verify-email');
  });
});

describe('verification tokens', () => {
  test('marks the account verified, keeps no session, and unblocks sign-in', async () => {
    sentMessages.length = 0;
    const email = `flow.valid.${Date.now()}@example.test`;
    await signUp(email);
    const blocked = await signIn(email);
    expect(blocked.status).toBe(403);
    expect(await blocked.json()).toMatchObject({
      message: 'Email not verified',
    });
    const token = verificationToken(lastMessageFor(email));

    const verified = await verify(token);
    expect(verified.status).toBe(302);
    expect(redirectTarget(verified).pathname).toBe('/login');
    expect(redirectTarget(verified).searchParams.get('error')).toBeNull();
    expect(verified.headers.getSetCookie()).toHaveLength(0);

    const user = await userByEmail(email);
    expect(user.emailVerified).toBe(true);

    const signedIn = await signIn(email);
    expect(signedIn.status).toBe(200);
    expect(cookieHeader(signedIn)).not.toBe('');
  });

  test('rejects a garbage token without changing state', async () => {
    sentMessages.length = 0;
    const email = `flow.garbage.${Date.now()}@example.test`;
    await signUp(email);

    const verified = await verify('not-a-verification-token');
    expect(verified.status).toBe(302);
    const target = redirectTarget(verified);
    expect(target.pathname).toBe('/login');
    expect(target.searchParams.get('error')).toBe('INVALID_TOKEN');
    expect(verified.headers.getSetCookie()).toHaveLength(0);
    expect((await userByEmail(email)).emailVerified).toBe(false);
  });

  test('rejects an expired token without changing state', async () => {
    sentMessages.length = 0;
    const email = `flow.expired.${Date.now()}@example.test`;
    await signUp(email);
    const user = await userByEmail(email);
    const token = await mintToken(
      { email: user.email, userId: user.id },
      Math.floor(Date.now() / 1000) - 60,
    );

    const verified = await verify(token);
    expect(verified.status).toBe(302);
    const target = redirectTarget(verified);
    expect(target.searchParams.get('error')).toBe('TOKEN_EXPIRED');
    expect((await userByEmail(email)).emailVerified).toBe(false);
  });

  test('rejects a token for an unknown account', async () => {
    const token = await mintToken(
      {
        email: `flow.missing.${Date.now()}@example.test`,
        userId: `auth_${crypto.randomUUID()}`,
      },
      Math.floor(Date.now() / 1000) + 300,
    );

    const verified = await verify(token);
    expect(verified.status).toBe(302);
    const target = redirectTarget(verified);
    expect(target.searchParams.get('error')).toBe('USER_NOT_FOUND');
  });

  test('replays an already-verified token idempotently', async () => {
    sentMessages.length = 0;
    const email = `flow.replay.${Date.now()}@example.test`;
    await signUp(email);
    const token = verificationToken(lastMessageFor(email));

    const first = await verify(token);
    expect(first.status).toBe(302);
    expect(first.headers.getSetCookie()).toHaveLength(0);
    expect((await userByEmail(email)).emailVerified).toBe(true);

    const replay = await verify(token);
    expect(replay.status).toBe(302);
    const replayTarget = redirectTarget(replay);
    expect(replayTarget.pathname).toBe('/login');
    expect(replayTarget.searchParams.get('error')).toBeNull();
    expect(replay.headers.getSetCookie()).toHaveLength(0);
    expect((await userByEmail(email)).emailVerified).toBe(true);
  });
});

describe('delivery failure', () => {
  test('keeps registration generic and never logs the token', async () => {
    const email = `flow.smtp.${Date.now()}@example.test`;
    let attempted: EmailMessage | undefined;
    setMailer({
      async send(message) {
        attempted = message;
        throw new Error('synthetic SMTP failure');
      },
    });
    const warnSpy = spyOn(getLogger(), 'warn');
    try {
      const { response, body } = await signUp(email);
      expect(response.status).toBe(200);
      expect(response.headers.getSetCookie()).toHaveLength(0);
      expect(body.token).toBeNull();
      expect(body.user.email).toBe(email);
      expect(body.user.emailVerified).toBe(false);

      const profile = await profileByEmail(email);
      expect(profile.role).toBe('student');

      if (!attempted) throw new Error('Sign-up never attempted delivery');
      const token = verificationToken(attempted);

      resetAuthCooldowns();
      const resend = await callAuth('/send-verification-email', 'POST', {
        body: { email },
      });
      expect(resend.status).toBe(503);
      const problem = problemSchema.parse(await resend.json());
      expect(problem.code).toBe('TECHNICAL_FAILURE');
      expect(problem.status).toBe(503);

      const logs = warnSpy.mock.calls
        .map((call) => JSON.stringify(call))
        .join('\n');
      expect(logs).not.toContain(token);
      expect(logs).not.toContain(encodeURIComponent(token));
      expect((await userByEmail(email)).emailVerified).toBe(false);
    } finally {
      warnSpy.mockRestore();
      setMailer(fakeMailer);
    }
  });
});
