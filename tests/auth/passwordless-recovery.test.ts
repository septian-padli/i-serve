import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  test,
} from 'bun:test';
import { SQL } from 'bun';
import { and, eq } from 'drizzle-orm';
import { assertIsolatedTestDatabase } from '../../scripts/database/guard';
import { runMigrations } from '../../scripts/database/migrate';
import type { Mailer } from '../../src/infrastructure/email';

const BASE_URL = 'http://localhost:3000';
const originalDevUrl = process.env.DATABASE_URL;
const testUrl = process.env.TEST_DATABASE_URL;
if (!testUrl) throw new Error('TEST_DATABASE_URL is required');
if (!originalDevUrl) throw new Error('DATABASE_URL is required');
assertIsolatedTestDatabase(
  testUrl,
  originalDevUrl === testUrl ? undefined : originalDevUrl,
);

// The auth singleton resolves DATABASE_URL lazily; bind it before any import.
process.env.DATABASE_URL = testUrl;

type AuthModule = typeof import('../../src/infrastructure/auth');
type SchemaModule = typeof import('../../src/infrastructure/database/schema');
type EmailModule = typeof import('../../src/infrastructure/email');
type CooldownModule = typeof import('../../src/infrastructure/auth/cooldown');
type HttpModule = typeof import('../../src/infrastructure/auth/http');

let setupSql: SQL;
let auth: AuthModule;
let schema: SchemaModule;
let email: EmailModule;
let cooldown: CooldownModule;
let http: HttpModule;

const genericBody = {
  status: true,
  message:
    'If this email exists in our system, check your email for the reset link',
};

interface CapturedMail {
  to: string;
  subject: string;
}
const sent: CapturedMail[] = [];
let counter = 0;

function uniqueEmail(label: string): string {
  counter += 1;
  return `${label}.${Date.now().toString(36)}.${counter}@example.test`;
}

const fakeMailer: Mailer = {
  async send(message) {
    sent.push({ to: message.to, subject: message.subject });
  },
};

function authRequest(path: string, body: unknown): Promise<Response> {
  return http.handleAuthRequest(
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

async function waitForMailCount(expected: number, timeoutMs = 2_000) {
  const deadline = Date.now() + timeoutMs;
  while (sent.length < expected && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  return sent.length;
}

/** Creates a user with only a Google account and a verified email. */
async function createPasswordlessUser(): Promise<{
  id: string;
  email: string;
}> {
  const id = `auth_${crypto.randomUUID().replaceAll('-', '')}`;
  const addr = uniqueEmail('pwless');
  const db = auth.getAuthDb();
  await db.insert(schema.users).values({
    id,
    name: 'Passwordless Student',
    email: addr,
    emailVerified: true,
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  await db.insert(schema.accounts).values({
    id: `acc_${crypto.randomUUID().replaceAll('-', '')}`,
    accountId: `google-${id}`,
    providerId: 'google',
    userId: id,
    password: null,
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  return { id, email: addr };
}

/** Creates a credential account through the public API, then verifies it. */
async function createCredentialUser(): Promise<{ id: string; email: string }> {
  const addr = uniqueEmail('pwcred');
  const response = await auth.getAuth().api.signUpEmail({
    body: {
      name: 'Credential Student',
      email: addr,
      password: 'Initial-Horse-9',
    },
    asResponse: true,
  });
  expect(response.status).toBe(200);
  const body = (await response.json()) as { user: { id: string } };
  await auth
    .getAuthDb()
    .update(schema.users)
    .set({ emailVerified: true, updatedAt: new Date() })
    .where(eq(schema.users.id, body.user.id));
  return { id: body.user.id, email: addr };
}

async function resetRowsFor(userId: string) {
  return auth
    .getAuthDb()
    .select()
    .from(schema.verifications)
    .where(eq(schema.verifications.value, userId));
}

async function credentialAccountFor(userId: string) {
  const [row] = await auth
    .getAuthDb()
    .select()
    .from(schema.accounts)
    .where(
      and(
        eq(schema.accounts.userId, userId),
        eq(schema.accounts.providerId, 'credential'),
      ),
    )
    .limit(1);
  return row ?? null;
}

beforeAll(async () => {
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
  http = await import('../../src/infrastructure/auth/http');
});

beforeEach(() => {
  sent.length = 0;
  cooldown.resetAuthCooldowns();
  email.setMailer(fakeMailer);
});

afterAll(async () => {
  email.setMailer(null);
  await auth.closeAuth();
  await setupSql.close({ timeout: 1 });
  process.env.DATABASE_URL = originalDevUrl;
});

describe('passwordless account recovery gate', () => {
  test('a Google-only account gets the generic body, no token, and no mail', async () => {
    const user = await createPasswordlessUser();
    const response = await authRequest('/request-password-reset', {
      email: user.email,
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(genericBody);

    await waitForMailCount(1, 150);
    expect(sent).toHaveLength(0);
    expect(await resetRowsFor(user.id)).toHaveLength(0);
  });

  test('a credential account dispatches recovery and keeps the generic body', async () => {
    const user = await createCredentialUser();
    const response = await authRequest('/request-password-reset', {
      email: user.email,
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(genericBody);

    // Sign-up also sends a verification mail, so match the reset dispatch by
    // subject instead of assuming the first captured message.
    const deadline = Date.now() + 2_000;
    while (
      !sent.some((message) =>
        message.subject.includes('Reset your i-serve password'),
      ) &&
      Date.now() < deadline
    ) {
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
    const resetMessage = sent.find((message) =>
      message.subject.includes('Reset your i-serve password'),
    );
    const rows = await resetRowsFor(user.id);
    const hasResetRow = rows.some((row) =>
      row.identifier.startsWith('reset-password:'),
    );
    // Native dispatch either sends the reset mail or records the token row.
    expect(resetMessage !== undefined || hasResetRow).toBe(true);
    if (resetMessage) {
      expect(resetMessage.to).toBe(user.email);
    }
  });

  test('a reset token for a passwordless account is rejected without setting a password', async () => {
    const user = await createPasswordlessUser();
    const token = `pwless-token-${crypto.randomUUID()}`;
    const db = auth.getAuthDb();
    await db.insert(schema.verifications).values({
      id: `ver_${crypto.randomUUID().replaceAll('-', '')}`,
      identifier: `reset-password:${token}`,
      value: user.id,
      expiresAt: new Date(Date.now() + 60 * 60 * 1_000),
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const response = await authRequest('/reset-password', {
      token,
      newPassword: 'Attacker-Chosen-Password-9',
    });
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ code: 'INVALID_TOKEN' });

    // The account must not gain a credential password from the rejected reset.
    expect(await credentialAccountFor(user.id)).toBeNull();
  });
});
