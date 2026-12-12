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
const password = 'Concurrent-Horse-Battery-9';

function uniqueEmail(label: string): string {
  counter += 1;
  return `${label}.${Date.now().toString(36)}.${counter}@example.test`;
}

function postAuth(path: string, body: unknown): Promise<Response> {
  return authRoute.POST(
    new Request(`${BASE_URL}/api/auth${path}`, {
      method: 'POST',
      headers: { origin: BASE_URL, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    }),
  );
}

async function createUser(): Promise<{
  id: string;
  email: string;
  password: string;
}> {
  const address = uniqueEmail('pwrec-race');
  const response = await auth.getAuth().api.signUpEmail({
    body: { name: 'Recovery race', email: address, password },
    asResponse: true,
  });
  expect(response.status).toBe(200);
  const body = (await response.json()) as { user: { id: string } };
  // Recovery fixtures represent established, verified accounts.
  await auth
    .getAuthDb()
    .update(schema.users)
    .set({ emailVerified: true })
    .where(eq(schema.users.id, body.user.id));
  return { id: body.user.id, email: address, password };
}

async function requestToken(userId: string): Promise<string> {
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

async function signInStatus(address: string, candidate: string) {
  const response = await auth.getAuth().api.signInEmail({
    body: { email: address, password: candidate },
    asResponse: true,
  });
  return response.status;
}

beforeAll(async () => {
  process.env.DATABASE_URL = testUrl;
  setupSql = new SQL(testUrl, { max: 2 });
  await setupSql`DROP SCHEMA IF EXISTS app CASCADE`;
  await setupSql`DROP SCHEMA IF EXISTS drizzle CASCADE`;
  await setupSql`DROP SCHEMA IF EXISTS pgboss CASCADE`;
  await runMigrations(testUrl);
  await runMigrations(testUrl);

  // Runtime modules load only after DATABASE_URL points at the isolated test
  // database; static imports would initialize the singleton against dev data.
  auth = await import('../../src/infrastructure/auth');
  schema = await import('../../src/infrastructure/database/schema');
  email = await import('../../src/infrastructure/email');
  cooldown = await import('../../src/infrastructure/auth/cooldown');
  authRoute = await import('../../src/app/api/auth/[...all]/route');
});

beforeEach(() => {
  sent.length = 0;
  cooldown.resetAuthCooldowns();
  email.setMailer({
    async send(message) {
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

describe('password recovery concurrency', () => {
  test('simultaneous requests for one address deliver one mail', async () => {
    const user = await createUser();
    const responses = await Promise.all([
      postAuth('/request-password-reset', { email: user.email }),
      postAuth('/request-password-reset', { email: user.email }),
      postAuth('/request-password-reset', { email: user.email }),
    ]);

    for (const response of responses) {
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({
        status: true,
        message:
          'If this email exists in our system, check your email for the reset link',
      });
    }
    expect(await waitForMailCount(1)).toBe(1);

    const rows = await auth
      .getAuthDb()
      .select({ id: schema.verifications.id })
      .from(schema.verifications)
      .where(eq(schema.verifications.value, user.id));
    expect(rows).toHaveLength(1);
  });

  test('different addresses are not blocked by each other', async () => {
    const first = await createUser();
    const second = await createUser();
    await Promise.all([
      postAuth('/request-password-reset', { email: first.email }),
      postAuth('/request-password-reset', { email: second.email }),
    ]);
    expect(await waitForMailCount(2)).toBe(2);
    expect(sent.map((message) => message.to).sort()).toEqual(
      [first.email, second.email].sort(),
    );
  });

  test('one reset token yields exactly one credential change under a race', async () => {
    const user = await createUser();
    const request = await postAuth('/request-password-reset', {
      email: user.email,
    });
    expect(request.status).toBe(200);
    const token = await requestToken(user.id);

    const candidates = [
      'Race-One-Password-9',
      'Race-Two-Password-9',
      'Race-Three-Password-9',
      'Race-Four-Password-9',
      'Race-Five-Password-9',
    ];
    const responses = await Promise.all(
      candidates.map((newPassword) =>
        postAuth('/reset-password', { token, newPassword }),
      ),
    );

    expect(
      responses.filter((response) => response.status === 200),
    ).toHaveLength(1);

    const statuses = await Promise.all(
      candidates.map((candidate) => signInStatus(user.email, candidate)),
    );
    expect(statuses.filter((status) => status === 200)).toHaveLength(1);
  });
});
