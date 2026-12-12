import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  test,
} from 'bun:test';
import { SQL } from 'bun';
import { eq } from 'drizzle-orm';
import { assertIsolatedTestDatabase } from '../../scripts/database/guard';
import { runMigrations } from '../../scripts/database/migrate';

const BASE_URL = 'http://localhost:3000';
const originalDevUrl = process.env.DATABASE_URL;
const testUrl = process.env.TEST_DATABASE_URL;
if (!testUrl) throw new Error('TEST_DATABASE_URL is required');
if (!originalDevUrl) throw new Error('DATABASE_URL is required');
// A sibling test file may already point DATABASE_URL at the isolated test
// database; validate against the development URL only when it is distinct.
assertIsolatedTestDatabase(
  testUrl,
  originalDevUrl === testUrl ? undefined : originalDevUrl,
);

type AuthModule = typeof import('../../src/infrastructure/auth');
type SchemaModule = typeof import('../../src/infrastructure/database/schema');
type EmailModule = typeof import('../../src/infrastructure/email');
type CooldownModule = typeof import('../../src/infrastructure/auth/cooldown');
type AuthRoute = typeof import('../../src/app/api/auth/[...all]/route');

let setupSql: SQL;
let auth: AuthModule;
let schema: SchemaModule;
let email: EmailModule;
let cooldown: CooldownModule;
let authRoute: AuthRoute;

interface CapturedEmail {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

const sent: CapturedEmail[] = [];
let counter = 0;
const initialPassword = 'Initial-Horse-Battery-9';
const nextPassword = 'Updated-Horse-Battery-9';
const genericBody = {
  status: true,
  message:
    'If this email exists in our system, check your email for the reset link',
};

let mailerFailure: Error | null = null;

function uniqueEmail(label: string): string {
  counter += 1;
  return `${label}.${Date.now().toString(36)}.${counter}@example.test`;
}

function postAuth(path: string, body: unknown): Promise<Response> {
  return authRoute.POST(
    new Request(`${BASE_URL}/api/auth${path}`, {
      method: 'POST',
      headers: {
        origin: BASE_URL,
        'content-type': 'application/json',
      },
      body: JSON.stringify(body),
    }),
  );
}

function requestReset(
  email: string,
  extra: Record<string, unknown> = {},
): Promise<Response> {
  return postAuth('/request-password-reset', { email, ...extra });
}

function submitReset(token: string, newPassword: string): Promise<Response> {
  return postAuth('/reset-password', { token, newPassword });
}

async function createUser(
  role: 'student' | 'lecturer' = 'student',
): Promise<{ id: string; email: string; password: string }> {
  const email = uniqueEmail(`pwrec-${role}`);
  const response = await auth.getAuth().api.signUpEmail({
    body: { name: `Recovery ${role}`, email, password: initialPassword },
    asResponse: true,
  });
  expect(response.status).toBe(200);
  const body = (await response.json()) as { user: { id: string } };
  const userId = body.user.id;
  // The advertised verification policy requires a verified email before
  // sign-in. Recovery fixtures represent established accounts, so mark the
  // address verified instead of going through the verification mailbox.
  await auth
    .getAuthDb()
    .update(schema.users)
    .set({ emailVerified: true })
    .where(eq(schema.users.id, userId));

  if (role === 'lecturer') {
    await auth
      .getAuthDb()
      .update(schema.userProfiles)
      .set({ role: 'lecturer' })
      .where(eq(schema.userProfiles.authUserId, userId));
  }

  return { id: userId, email, password: initialPassword };
}

async function waitForMailCount(
  expected: number,
  timeoutMs = 3_000,
): Promise<number> {
  const deadline = Date.now() + timeoutMs;
  while (sent.length < expected && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  return sent.length;
}

async function profileFor(userId: string) {
  const [profile] = await auth
    .getAuthDb()
    .select()
    .from(schema.userProfiles)
    .where(eq(schema.userProfiles.authUserId, userId))
    .limit(1);
  return profile;
}

async function resetRowFor(userId: string) {
  const rows = await auth
    .getAuthDb()
    .select()
    .from(schema.verifications)
    .where(eq(schema.verifications.value, userId));
  const row = rows.find((entry) =>
    entry.identifier.startsWith('reset-password:'),
  );
  if (!row) throw new Error('Reset verification row not found');
  return {
    row,
    token: row.identifier.slice('reset-password:'.length),
  };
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

async function sessionCount(userId: string): Promise<number> {
  const rows = await auth
    .getAuthDb()
    .select({ id: schema.authSessions.id })
    .from(schema.authSessions)
    .where(eq(schema.authSessions.userId, userId));
  return rows.length;
}

async function signInStatus(email: string, password: string): Promise<number> {
  const response = await auth.getAuth().api.signInEmail({
    body: { email, password },
    asResponse: true,
  });
  return response.status;
}

function linkFromMessage(message: CapturedEmail): URL {
  const match = message.text.match(/https?:\/\/[^\s"'<>]+/);
  if (!match) throw new Error('Reset link missing from plain-text body');
  return new URL(match[0]);
}

beforeAll(async () => {
  process.env.DATABASE_URL = testUrl;
  setupSql = new SQL(testUrl, { max: 2 });
  await setupSql`DROP SCHEMA IF EXISTS app CASCADE`;
  await setupSql`DROP SCHEMA IF EXISTS drizzle CASCADE`;
  await setupSql`DROP SCHEMA IF EXISTS pgboss CASCADE`;
  await runMigrations(testUrl);
  await runMigrations(testUrl);

  auth = await import('../../src/infrastructure/auth');
  schema = await import('../../src/infrastructure/database/schema');
  email = await import('../../src/infrastructure/email');
  cooldown = await import('../../src/infrastructure/auth/cooldown');
  authRoute = await import('../../src/app/api/auth/[...all]/route');
});

beforeEach(() => {
  sent.length = 0;
  mailerFailure = null;
  cooldown.resetAuthCooldowns();
  email.setMailer({
    async send(message) {
      if (mailerFailure) throw mailerFailure;
      if (!message.subject.includes('Reset your i-serve password')) return;
      sent.push(message);
    },
  });
});

afterAll(async () => {
  email.setMailer(null);
  await auth.closeAuth();
  await setupSql.close({ timeout: 1 });
  process.env.DATABASE_URL = originalDevUrl;
});

describe('password recovery request', () => {
  test('Student and Lecturer receive one bilingual mail and a generic response', async () => {
    for (const role of ['student', 'lecturer'] as const) {
      sent.length = 0;
      cooldown.resetAuthCooldowns();
      const user = await createUser(role);

      const response = await requestReset(user.email);
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual(genericBody);
      expect(await waitForMailCount(1)).toBe(1);

      const message = sent[0];
      expect(message.to).toBe(user.email);
      expect(message.subject).toBe(
        'Reset your i-serve password / Atur ulang kata sandi i-serve',
      );

      const { token } = await resetRowFor(user.id);
      const link = linkFromMessage(message);
      expect(link.origin).toBe('http://localhost:3000');
      expect(link.pathname).toBe('/reset-password');
      expect(link.searchParams.get('token') ?? '').toBe(token);
      expect(['en', 'id']).toContain(link.searchParams.get('locale') ?? '');
    }
  });

  test('unknown email returns the identical response and sends nothing', async () => {
    sent.length = 0;
    const response = await requestReset(uniqueEmail('pwrec-unknown'));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(genericBody);
    await waitForMailCount(1, 150);
    expect(sent).toHaveLength(0);
  });

  test('inactive account gets the generic response and stays inactive after reset', async () => {
    const user = await createUser();
    const db = auth.getAuthDb();
    await db
      .update(schema.userProfiles)
      .set({ status: 'inactive' })
      .where(eq(schema.userProfiles.authUserId, user.id));

    const request = await requestReset(user.email);
    expect(request.status).toBe(200);
    expect(await request.json()).toEqual(genericBody);
    expect(await waitForMailCount(1)).toBe(1);
    expect((await profileFor(user.id))?.status).toBe('inactive');

    const { token } = await resetRowFor(user.id);
    const reset = await submitReset(token, nextPassword);
    expect(reset.status).toBe(200);

    const profile = await profileFor(user.id);
    expect(profile?.status).toBe('inactive');
    expect(profile?.role).toBe('student');
    expect(await signInStatus(user.email, nextPassword)).toBe(200);
  });

  test('a same-address retry inside the cooldown sends only one mail', async () => {
    const user = await createUser();
    const first = await requestReset(user.email);
    const second = await requestReset(user.email.toUpperCase());

    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(await second.json()).toEqual(genericBody);
    expect(await waitForMailCount(1)).toBe(1);
    await waitForMailCount(2, 150);
    expect(sent).toHaveLength(1);

    const rows = await auth
      .getAuthDb()
      .select({ id: schema.verifications.id })
      .from(schema.verifications)
      .where(eq(schema.verifications.value, user.id));
    expect(rows).toHaveLength(1);
  });

  test('uses only the same-origin app link and ignores redirectTo', async () => {
    const user = await createUser();
    const response = await requestReset(user.email, {
      redirectTo: `${BASE_URL}/login?next=https://evil.example/steal`,
    });
    expect(response.status).toBe(200);
    expect(await waitForMailCount(1)).toBe(1);

    const link = linkFromMessage(sent[0]);
    expect(link.origin).toBe('http://localhost:3000');
    expect(link.searchParams.get('redirectTo')).toBeNull();
    expect(sent[0].text).not.toContain('evil.example');
    expect(sent[0].html ?? '').not.toContain('evil.example');
  });

  test('delivery failure keeps the generic response and the token usable', async () => {
    const user = await createUser();
    mailerFailure = new Error('relay refused');

    const response = await requestReset(user.email);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(genericBody);

    const { token } = await resetRowFor(user.id);
    // The delivery attempt fails asynchronously; no mail is captured and the
    // token was still issued.
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(sent).toHaveLength(0);

    const reset = await submitReset(token, nextPassword);
    expect(reset.status).toBe(200);
    expect(await signInStatus(user.email, nextPassword)).toBe(200);
  });
});

describe('password reset', () => {
  test('valid token changes the password and revokes every session', async () => {
    const user = await createUser();
    expect(await signInStatus(user.email, initialPassword)).toBe(200);
    expect(await sessionCount(user.id)).toBeGreaterThan(0);

    const request = await requestReset(user.email);
    expect(request.status).toBe(200);
    const { token } = await resetRowFor(user.id);

    const reset = await submitReset(token, nextPassword);
    expect(reset.status).toBe(200);
    expect(await reset.json()).toEqual({ status: true });

    expect(await sessionCount(user.id)).toBe(0);
    expect(await signInStatus(user.email, initialPassword)).not.toBe(200);
    expect(await signInStatus(user.email, nextPassword)).toBe(200);
  });

  test('invalid, expired and replayed tokens leave the hash unchanged', async () => {
    const user = await createUser();
    const request = await requestReset(user.email);
    expect(request.status).toBe(200);
    const { token, row } = await resetRowFor(user.id);
    const originalHash = await credentialHash(user.id);

    const invalid = await submitReset('not-a-real-token-000000', nextPassword);
    expect(invalid.status).toBe(400);
    expect(await credentialHash(user.id)).toBe(originalHash);

    const db = auth.getAuthDb();
    await db
      .update(schema.verifications)
      .set({ expiresAt: new Date(Date.now() - 1_000) })
      .where(eq(schema.verifications.id, row.id));

    const expired = await submitReset(token, nextPassword);
    expect(expired.status).toBe(400);
    expect(await credentialHash(user.id)).toBe(originalHash);

    await db
      .delete(schema.verifications)
      .where(eq(schema.verifications.id, row.id));

    cooldown.resetAuthCooldowns();
    const fresh = await requestReset(user.email);
    expect(fresh.status).toBe(200);
    const freshToken = (await resetRowFor(user.id)).token;
    const hashBeforeReplay = await credentialHash(user.id);

    const first = await submitReset(freshToken, nextPassword);
    expect(first.status).toBe(200);
    const hashAfterFirst = await credentialHash(user.id);
    expect(hashAfterFirst).not.toBe(hashBeforeReplay);

    const replay = await submitReset(freshToken, 'Replayed-Horse-Battery-9');
    expect(replay.status).toBe(400);
    expect(await credentialHash(user.id)).toBe(hashAfterFirst);
    expect(await signInStatus(user.email, nextPassword)).toBe(200);
  });

  test('concurrent submissions with one token succeed exactly once', async () => {
    const user = await createUser();
    const request = await requestReset(user.email);
    expect(request.status).toBe(200);
    const { token } = await resetRowFor(user.id);

    const outcomes = await Promise.all([
      submitReset(token, 'Concurrent-One-Password-9'),
      submitReset(token, 'Concurrent-Two-Password-9'),
    ]);
    expect(outcomes.filter((response) => response.status === 200)).toHaveLength(
      1,
    );

    const first = await signInStatus(user.email, 'Concurrent-One-Password-9');
    const second = await signInStatus(user.email, 'Concurrent-Two-Password-9');
    expect([first, second].filter((status) => status === 200)).toHaveLength(1);
  });

  test('rejects passwords shorter than 8 and longer than 128 characters', async () => {
    const user = await createUser();
    const request = await requestReset(user.email);
    expect(request.status).toBe(200);
    const { token } = await resetRowFor(user.id);
    const originalHash = await credentialHash(user.id);

    const short = await submitReset(token, 'short');
    expect(short.status).toBe(400);

    const long = await submitReset(token, 'x'.repeat(129));
    expect(long.status).toBe(400);

    expect(await credentialHash(user.id)).toBe(originalHash);
    expect(await signInStatus(user.email, initialPassword)).toBe(200);
  });

  test('accepts the 8 and 128 character boundaries', async () => {
    const user = await createUser();
    const minimum = 'eightchr';

    const firstRequest = await requestReset(user.email);
    expect(firstRequest.status).toBe(200);
    const firstToken = (await resetRowFor(user.id)).token;
    const minimumReset = await submitReset(firstToken, minimum);
    expect(minimumReset.status).toBe(200);
    expect(await signInStatus(user.email, minimum)).toBe(200);

    cooldown.resetAuthCooldowns();
    const secondRequest = await requestReset(user.email);
    expect(secondRequest.status).toBe(200);
    const secondToken = (await resetRowFor(user.id)).token;
    const maximum = 'y'.repeat(128);
    const maximumReset = await submitReset(secondToken, maximum);
    expect(maximumReset.status).toBe(200);
    expect(await signInStatus(user.email, maximum)).toBe(200);
  });
});
