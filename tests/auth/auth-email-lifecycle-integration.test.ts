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

/**
 * Cross-feature checks for the two email lifecycles.
 *
 * Password recovery and email verification are separate concerns: recovery may
 * rotate a credential for an unverified address, but it never proves ownership,
 * and verification restores access without touching the credential, the role or
 * an inactive account's status.
 */

const BASE_URL = 'http://localhost:3000';
const INITIAL_PASSWORD = 'Lifecycle-Initial-2026';
const RECOVERED_PASSWORD = 'Lifecycle-Recovered-2026';
const originalDevUrl = process.env.DATABASE_URL;
const testUrl = process.env.TEST_DATABASE_URL;
if (!testUrl) throw new Error('TEST_DATABASE_URL is required');
if (!originalDevUrl) throw new Error('DATABASE_URL is required');
assertIsolatedTestDatabase(testUrl, originalDevUrl);
process.env.DATABASE_URL = testUrl;

type AuthModule = typeof import('../../src/infrastructure/auth');
type SchemaModule = typeof import('../../src/infrastructure/database/schema');
type AuthRoute = typeof import('../../src/app/api/auth/[...all]/route');
type MeRoute = typeof import('../../src/app/api/v1/me/route');

let setupSql: SQL;
let auth: AuthModule;
let schema: SchemaModule;
let authRoute: AuthRoute;
let meRoute: MeRoute;

const sent: EmailMessage[] = [];
let counter = 0;
const fakeMailer: Mailer = {
  async send(message) {
    sent.push(message);
  },
};

function uniqueEmail(label: string): string {
  counter += 1;
  return `${label}.${Date.now().toString(36)}.${counter}@example.test`;
}

async function signUp(
  email: string,
): Promise<{ userId: string; response: Response }> {
  const response = await auth.getAuth().api.signUpEmail({
    body: { name: 'Lifecycle Student', email, password: INITIAL_PASSWORD },
    asResponse: true,
  });
  expect(response.status).toBe(200);
  const body = (await response.json()) as { user: { id: string } };
  return { userId: body.user.id, response };
}

function messageFor(email: string, subjectPart: string): EmailMessage {
  const match = [...sent]
    .reverse()
    .find(
      (message) =>
        message.to === email && message.subject.includes(subjectPart),
    );
  if (!match) throw new Error(`Missing ${subjectPart} message for ${email}`);
  return match;
}

/**
 * Recovery mail is dispatched off the response path, so poll briefly before
 * asserting. Verification mail during sign-up is awaited and needs no wait.
 */
async function waitForMessage(
  email: string,
  subjectPart: string,
  timeoutMs = 1_500,
): Promise<EmailMessage> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    try {
      return messageFor(email, subjectPart);
    } catch (error) {
      if (Date.now() >= deadline) throw error;
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
  }
}

function tokenFromMessage(message: EmailMessage, pathname: string): string {
  const match = message.text.match(/https?:\/\/[^\s"'<>]+/);
  if (!match) throw new Error('Email link missing from the plain-text body');
  const url = new URL(match[0]);
  expect(url.pathname).toBe(pathname);
  const token = url.searchParams.get('token');
  if (!token) throw new Error('Email link carries no token');
  return token;
}

async function requestReset(email: string): Promise<Response> {
  return authRoute.POST(
    new Request(`${BASE_URL}/api/auth/request-password-reset`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: BASE_URL,
      },
      body: JSON.stringify({ email }),
    }),
  );
}

async function resetTokenFor(userId: string): Promise<string> {
  const rows = await auth
    .getAuthDb()
    .select()
    .from(schema.verifications)
    .where(eq(schema.verifications.value, userId));
  const row = rows.find((entry) =>
    entry.identifier.startsWith('reset-password:'),
  );
  if (!row) throw new Error('Reset verification row not found');
  return row.identifier.slice('reset-password:'.length);
}

async function submitReset(
  token: string,
  newPassword: string,
): Promise<Response> {
  return authRoute.POST(
    new Request(`${BASE_URL}/api/auth/reset-password`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: BASE_URL,
      },
      body: JSON.stringify({ token, newPassword }),
    }),
  );
}

async function verifyEmail(token: string): Promise<Response> {
  return authRoute.GET(
    new Request(
      `${BASE_URL}/api/auth/verify-email?token=${encodeURIComponent(token)}&callbackURL=${encodeURIComponent('/login')}`,
    ),
  );
}

async function signInStatus(email: string, password: string): Promise<number> {
  const response = await auth.getAuth().api.signInEmail({
    body: { email, password },
    asResponse: true,
  });
  return response.status;
}

async function credentialHash(userId: string): Promise<string | null> {
  const [account] = await auth
    .getAuthDb()
    .select()
    .from(schema.accounts)
    .where(eq(schema.accounts.userId, userId))
    .limit(1);
  return account?.password ?? null;
}

async function userRow(email: string) {
  const [row] = await auth
    .getAuthDb()
    .select()
    .from(schema.users)
    .where(eq(schema.users.email, email))
    .limit(1);
  if (!row) throw new Error(`User not found: ${email}`);
  return row;
}

async function profileRow(userId: string) {
  const [row] = await auth
    .getAuthDb()
    .select()
    .from(schema.userProfiles)
    .where(eq(schema.userProfiles.authUserId, userId))
    .limit(1);
  if (!row) throw new Error(`Profile not found for ${userId}`);
  return row;
}

beforeAll(async () => {
  process.env.DATABASE_URL = testUrl;
  setupSql = new SQL(testUrl, { max: 2 });
  await setupSql`DROP SCHEMA IF EXISTS app CASCADE`;
  await setupSql`DROP SCHEMA IF EXISTS drizzle CASCADE`;
  await setupSql`DROP SCHEMA IF EXISTS pgboss CASCADE`;
  await runMigrations(testUrl);
  auth = await import('../../src/infrastructure/auth');
  schema = await import('../../src/infrastructure/database/schema');
  authRoute = await import('../../src/app/api/auth/[...all]/route');
  meRoute = await import('../../src/app/api/v1/me/route');
  setMailer(fakeMailer);
});

afterAll(async () => {
  setMailer(null);
  await auth.closeAuth();
  await setupSql.close({ timeout: 1 });
  process.env.DATABASE_URL = originalDevUrl;
});

describe('recovery and verification boundaries', () => {
  test('recovery rotates the credential but never verifies or grants sign-in', async () => {
    sent.length = 0;
    resetAuthCooldowns();
    const email = uniqueEmail('lifecycle-unverified');
    const { userId } = await signUp(email);
    expect((await userRow(email)).emailVerified).toBe(false);

    const request = await requestReset(email);
    expect(request.status).toBe(200);
    const resetMail = await waitForMessage(
      email,
      'Reset your i-serve password',
    );
    expect(resetMail.text).not.toContain(INITIAL_PASSWORD);

    const token = await resetTokenFor(userId);
    const reset = await submitReset(token, RECOVERED_PASSWORD);
    expect(reset.status).toBe(200);

    // The credential changed, ownership is still unproven, and sign-in stays
    // gated by the verification policy: the old secret fails credentials, the
    // new secret fails verification.
    expect(await signInStatus(email, INITIAL_PASSWORD)).toBe(401);
    expect(await signInStatus(email, RECOVERED_PASSWORD)).toBe(403);
    expect((await userRow(email)).emailVerified).toBe(false);
  });

  test('verification after recovery restores sign-in with the recovered password', async () => {
    sent.length = 0;
    resetAuthCooldowns();
    const email = uniqueEmail('lifecycle-recovered');
    const { userId } = await signUp(email);

    const verificationToken = tokenFromMessage(
      messageFor(email, 'Verify your i-serve email'),
      '/verify-email',
    );

    await requestReset(email);
    const resetToken = await resetTokenFor(userId);
    expect((await submitReset(resetToken, RECOVERED_PASSWORD)).status).toBe(
      200,
    );

    const verified = await verifyEmail(verificationToken);
    expect([200, 302]).toContain(verified.status);
    expect((await userRow(email)).emailVerified).toBe(true);

    expect(await signInStatus(email, RECOVERED_PASSWORD)).toBe(200);
    expect(await signInStatus(email, INITIAL_PASSWORD)).toBe(401);
  });

  test('verification does not rewrite the credential, the role or an inactive profile', async () => {
    sent.length = 0;
    const email = uniqueEmail('lifecycle-disabled');
    const { userId } = await signUp(email);
    const verificationToken = tokenFromMessage(
      messageFor(email, 'Verify your i-serve email'),
      '/verify-email',
    );
    const hashBefore = await credentialHash(userId);
    expect(hashBefore).not.toBeNull();

    await auth
      .getAuthDb()
      .update(schema.userProfiles)
      .set({ status: 'inactive' })
      .where(eq(schema.userProfiles.authUserId, userId));

    const verified = await verifyEmail(verificationToken);
    expect([200, 302]).toContain(verified.status);

    expect(await credentialHash(userId)).toBe(hashBefore);
    expect((await userRow(email)).emailVerified).toBe(true);
    const profile = await profileRow(userId);
    expect(profile.role).toBe('student');
    expect(profile.status).toBe('inactive');

    // Sign-in itself still succeeds, but every authorized boundary denies the
    // inactive account: verification never reactivates it.
    const session = await auth.getAuth().api.signInEmail({
      body: { email, password: INITIAL_PASSWORD },
      asResponse: true,
    });
    expect(session.status).toBe(200);
    const me = await meRoute.GET(
      new Request(`${BASE_URL}/api/v1/me`, {
        headers: { cookie: session.headers.getSetCookie().join('; ') },
      }),
    );
    expect(me.status).toBe(403);
    const problem = (await me.json()) as { code: string };
    expect(problem.code).toBe('ACCOUNT_INACTIVE');
  });
});
