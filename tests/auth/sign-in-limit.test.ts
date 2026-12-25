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
const PASSWORD = 'Correct-Horse-9';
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

type CooldownModule = typeof import('../../src/infrastructure/auth/cooldown');

let setupSql: SQL;
let auth: typeof import('../../src/infrastructure/auth');
let schema: typeof import('../../src/infrastructure/database/schema');
let email: typeof import('../../src/infrastructure/email');
let http: typeof import('../../src/infrastructure/auth/http');
let cooldown: CooldownModule;
let counter = 0;
const sent: Array<{ to: string; text: string }> = [];

function uniqueEmail(label: string): string {
  counter += 1;
  return `${label}.${Date.now().toString(36)}.${counter}@example.test`;
}

function post(
  path: string,
  body: unknown,
  headers: Record<string, string> = {},
): Promise<Response> {
  return http.handleAuthRequest(
    new Request(`${BASE_URL}/api/auth${path}`, {
      method: 'POST',
      headers: {
        origin: BASE_URL,
        'content-type': 'application/json',
        ...headers,
      },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    }),
  );
}

const signIn = (address: string, password = PASSWORD) =>
  post('/sign-in/email', { email: address, password });

async function createUser(label: string, verified = true): Promise<string> {
  const address = uniqueEmail(label);
  const response = await post('/sign-up/email', {
    name: 'Class Student',
    email: address,
    password: PASSWORD,
  });
  expect(response.status).toBe(200);
  if (verified) {
    await auth
      .getAuthDb()
      .update(schema.users)
      .set({ emailVerified: true })
      .where(eq(schema.users.email, address));
  }
  return address;
}

async function failTimes(address: string, times: number): Promise<number[]> {
  const statuses: number[] = [];
  for (let index = 0; index < times; index += 1) {
    statuses.push((await signIn(address, 'Wrong-Horse-9')).status);
  }
  return statuses;
}

beforeAll(async () => {
  setupSql = new SQL(testUrl, { max: 2 });
  await setupSql`DROP SCHEMA IF EXISTS app CASCADE`;
  await setupSql`DROP SCHEMA IF EXISTS drizzle CASCADE`;
  await setupSql`DROP SCHEMA IF EXISTS pgboss CASCADE`;
  await runMigrations(testUrl);
  auth = await import('../../src/infrastructure/auth');
  schema = await import('../../src/infrastructure/database/schema');
  email = await import('../../src/infrastructure/email');
  cooldown = await import('../../src/infrastructure/auth/cooldown');
  http = await import('../../src/infrastructure/auth/http');
  email.setMailer({
    async send(message) {
      sent.push({ to: message.to, text: message.text });
    },
  });
});

beforeEach(() => cooldown.resetAuthCooldowns());

afterAll(async () => {
  email.setMailer(null);
  await auth.closeAuth();
  await setupSql.close({ timeout: 1 });
  process.env.DATABASE_URL = originalDevUrl;
});

describe('a class sharing one network', () => {
  test('40 students register, resend, recover and sign in together', async () => {
    const students = await Promise.all(
      Array.from({ length: 40 }, () => createUser('class')),
    );
    const all = async (run: (address: string) => Promise<Response>) =>
      new Set((await Promise.all(students.map(run))).map((r) => r.status));

    expect(
      await all((address) =>
        post('/send-verification-email', { email: address }),
      ),
    ).toEqual(new Set([200]));
    expect(
      await all((address) =>
        post('/request-password-reset', { email: address }),
      ),
    ).toEqual(new Set([200]));
    expect(
      await all(() =>
        post('/reset-password', { token: 'unknown', newPassword: PASSWORD }),
      ),
    ).toEqual(new Set([400]));
    expect(await all((address) => signIn(address))).toEqual(new Set([200]));
  }, 60_000);
});

describe('wrong-password limit per email', () => {
  test('refuses the 11th attempt, even with the right password', async () => {
    const address = await createUser('limit');
    const neighbour = await createUser('neighbour');
    expect(await failTimes(address, 10)).toEqual(Array(10).fill(401));

    const refused = await signIn(address.toUpperCase());
    expect(refused.status).toBe(429);
    expect(((await refused.json()) as { code: string }).code).toBe(
      'RATE_LIMITED',
    );
    const wait = Number(refused.headers.get('retry-after'));
    expect(wait).toBeGreaterThan(0);
    expect(wait).toBeLessThanOrEqual(900);
    expect((await signIn(neighbour)).status).toBe(200);
  }, 30_000);

  test('treats an unknown address exactly like a known one', async () => {
    const statuses = await failTimes(uniqueEmail('nobody'), 11);
    expect(statuses).toEqual([...Array(10).fill(401), 429]);
  }, 30_000);

  test('parallel guesses cannot pass the limit together', async () => {
    const address = await createUser('parallel');
    const responses = await Promise.all(
      Array.from({ length: 30 }, () => signIn(address, 'Wrong-Horse-9')),
    );
    const statuses = responses.map((response) => response.status);
    expect(statuses.filter((status) => status === 401)).toHaveLength(10);
    expect(statuses.filter((status) => status === 429)).toHaveLength(20);
  }, 30_000);

  test('a successful sign-in forgets earlier mistakes', async () => {
    const address = await createUser('success');
    await failTimes(address, 9);
    expect((await signIn(address)).status).toBe(200);
    expect(await failTimes(address, 10)).toEqual(Array(10).fill(401));
  }, 30_000);

  test('unverified accounts, foreign origins and invalid input do not count', async () => {
    const address = await createUser('unverified', false);
    for (let index = 0; index < 11; index += 1) {
      expect((await signIn(address)).status).toBe(403);
      expect(
        (
          await post(
            '/sign-in/email',
            { email: address, password: 'Wrong-Horse-9' },
            { origin: 'https://evil.example' },
          )
        ).status,
      ).toBe(403);
      expect((await post('/sign-in/email', { email: address })).status).toBe(
        400,
      );
    }
    expect((await signIn(address, 'Wrong-Horse-9')).status).toBe(401);
  }, 60_000);

  test('a request without a readable email is rejected', async () => {
    expect((await post('/sign-in/email', '{broken')).status).toBe(400);
    expect((await post('/sign-in/email', { password: 'x' })).status).toBe(400);
    expect(
      (
        await post(
          '/sign-in/email',
          { email: 'a@example.test', password: 'x' },
          { 'content-type': 'text/plain' },
        )
      ).status,
    ).toBe(400);
  });

  test('a completed password reset ends the lockout', async () => {
    const address = await createUser('reset');
    await failTimes(address, 10);
    expect((await signIn(address)).status).toBe(429);

    sent.length = 0;
    await post('/request-password-reset', { email: address });
    const deadline = Date.now() + 2_000;
    while (sent.length === 0 && Date.now() < deadline) await Bun.sleep(5);
    const token = /[?&]token=([^&\s]+)/.exec(sent[0]?.text ?? '')?.[1];
    expect(token).toBeDefined();
    const newPassword = 'Changed-Horse-9';
    expect((await post('/reset-password', { token, newPassword })).status).toBe(
      200,
    );
    expect((await signIn(address, newPassword)).status).toBe(200);
  }, 30_000);

  test('the wait never extends and ends 15 minutes after the first mistake', () => {
    const start = 1_000;
    for (let index = 0; index < 10; index += 1) {
      expect(
        cooldown.beginLoginAttempt('a@x.test', start + index).allowed,
      ).toBe(true);
    }
    expect(cooldown.beginLoginAttempt('a@x.test', start + 60_000)).toEqual({
      allowed: false,
      retryAfterSeconds: 840,
    });
    expect(
      cooldown.beginLoginAttempt('a@x.test', start + 15 * 60_000).allowed,
    ).toBe(true);
  });
});
