import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { SQL } from 'bun';
import { randomUUID } from 'node:crypto';
import { assertIsolatedTestDatabase } from '../../scripts/database/guard';
import { runMigrations } from '../../scripts/database/migrate';
import { problemSchema } from '../../src/contracts/dto';
import { signInMethodsSchema } from '../../src/contracts/dto/sign-in-methods';
import { resetAuthCooldowns } from '../../src/infrastructure/auth/cooldown';
import { markFixtureAccountVerified } from './support/verified-accounts';

const BASE_URL = 'http://localhost:3000';
const originalDevUrl = process.env.DATABASE_URL;
const originalClientId = process.env.GOOGLE_CLIENT_ID;
const originalClientSecret = process.env.GOOGLE_CLIENT_SECRET;
const testUrl = process.env.TEST_DATABASE_URL;

// Routes and the auth singleton are imported dynamically after the isolated
// database URL is bound, because module initialisation reads the environment.

if (!testUrl) throw new Error('TEST_DATABASE_URL is required');
if (!originalDevUrl) throw new Error('DATABASE_URL is required');
assertIsolatedTestDatabase(testUrl, originalDevUrl);

type AuthModule = typeof import('../../src/infrastructure/auth');
type MethodsRoute =
  typeof import('../../src/app/api/v1/account/sign-in-methods/route');
type LinkRoute =
  typeof import('../../src/app/api/v1/account/sign-in-methods/google/link/route');
type DisconnectRoute =
  typeof import('../../src/app/api/v1/account/sign-in-methods/google/disconnect/route');
type PasswordRoute =
  typeof import('../../src/app/api/v1/account/sign-in-methods/password/route');
type StartRoute = typeof import('../../src/app/api/v1/auth/google/start/route');

let setupSql: SQL;
let auth: AuthModule;
let methodsRoute: MethodsRoute;
let linkRoute: LinkRoute;
let disconnectRoute: DisconnectRoute;
let passwordRoute: PasswordRoute;
let startRoute: StartRoute;

const password = 'Correct-Horse-Battery-9';
const stamp = Date.now();
let counter = 0;

interface Fixture {
  userId: string;
  email: string;
  cookie: string;
}

async function createVerifiedUser(label: string): Promise<Fixture> {
  counter += 1;
  const email = `${label}.${stamp}.${counter}@example.test`;
  const signUp = await auth.getAuth().api.signUpEmail({
    body: { email, password, name: `Fixture ${label}` },
    asResponse: true,
  });
  expect(signUp.status).toBe(200);
  await markFixtureAccountVerified(auth.getAuthDb(), email);
  const signedIn = await signIn(email);
  const userId = await userIdFor(email);
  return { userId, email, cookie: signedIn };
}

async function userIdFor(email: string): Promise<string> {
  const rows = await setupSql`
    SELECT id FROM app.users WHERE email = ${email} LIMIT 1
  `;
  if (rows.length === 0) throw new Error(`No user for ${email}`);
  return rows[0].id as string;
}

function cookieHeader(response: Response): string {
  return response.headers
    .getSetCookie()
    .map((value) => value.split(';', 1)[0])
    .filter((value) => value.includes('='))
    .join('; ');
}

async function signIn(email: string): Promise<string> {
  const response = await auth.getAuth().api.signInEmail({
    body: { email, password },
    asResponse: true,
  });
  expect(response.status).toBe(200);
  const cookie = cookieHeader(response);
  expect(cookie).not.toBe('');
  return cookie;
}

async function addGoogleAccount(userId: string): Promise<string> {
  const accountId = `google-sub-${randomUUID()}`;
  await setupSql`
    INSERT INTO app.accounts
      (id, "accountId", "providerId", "userId", password, "createdAt", "updatedAt")
    VALUES
      (${randomUUID()}, ${accountId}, 'google', ${userId}, NULL, now(), now())
  `;
  return accountId;
}

async function removeCredentialAccount(userId: string): Promise<void> {
  await setupSql`
    DELETE FROM app.accounts
     WHERE "userId" = ${userId} AND "providerId" = 'credential'
  `;
}

async function ageSessions(userId: string): Promise<void> {
  await setupSql`
    UPDATE app.sessions
       SET "createdAt" = now() - interval '10 minutes'
     WHERE "userId" = ${userId}
  `;
}

async function countGoogleAccounts(userId: string): Promise<number> {
  const rows = await setupSql`
    SELECT count(*)::int AS count FROM app.accounts
     WHERE "userId" = ${userId} AND "providerId" = 'google'
  `;
  return rows[0].count as number;
}

async function countSessions(userId: string): Promise<number> {
  const rows = await setupSql`
    SELECT count(*)::int AS count FROM app.sessions WHERE "userId" = ${userId}
  `;
  return rows[0].count as number;
}

function getMethods(cookie: string): Promise<Response> {
  return methodsRoute.GET(
    new Request(`${BASE_URL}/api/v1/account/sign-in-methods`, {
      headers: cookie ? { cookie } : {},
    }),
  );
}

function postJson(
  path: string,
  handler: (request: Request) => Promise<Response>,
  cookie: string,
  body: unknown,
  origin = BASE_URL,
): Promise<Response> {
  return handler(
    new Request(`${BASE_URL}${path}`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin,
        ...(cookie ? { cookie } : {}),
      },
      body: JSON.stringify(body),
    }),
  );
}

beforeAll(async () => {
  process.env.DATABASE_URL = testUrl;
  process.env.GOOGLE_CLIENT_ID =
    'test-only-google-client-id.apps.googleusercontent.com';
  process.env.GOOGLE_CLIENT_SECRET = 'test-only-google-client-secret';
  auth = await import('../../src/infrastructure/auth');
  await auth.closeAuth();
  setupSql = new SQL(testUrl, { max: 2 });
  await setupSql`DROP SCHEMA IF EXISTS app CASCADE`;
  await setupSql`DROP SCHEMA IF EXISTS drizzle CASCADE`;
  await setupSql`DROP SCHEMA IF EXISTS pgboss CASCADE`;
  await runMigrations(testUrl);
  methodsRoute =
    await import('../../src/app/api/v1/account/sign-in-methods/route');
  linkRoute =
    await import('../../src/app/api/v1/account/sign-in-methods/google/link/route');
  disconnectRoute =
    await import('../../src/app/api/v1/account/sign-in-methods/google/disconnect/route');
  passwordRoute =
    await import('../../src/app/api/v1/account/sign-in-methods/password/route');
  startRoute = await import('../../src/app/api/v1/auth/google/start/route');
});

afterAll(async () => {
  try {
    await auth.closeAuth();
  } finally {
    try {
      await setupSql.close();
    } finally {
      process.env.DATABASE_URL = originalDevUrl;
      if (originalClientId === undefined) delete process.env.GOOGLE_CLIENT_ID;
      else process.env.GOOGLE_CLIENT_ID = originalClientId;
      if (originalClientSecret === undefined) {
        delete process.env.GOOGLE_CLIENT_SECRET;
      } else {
        process.env.GOOGLE_CLIENT_SECRET = originalClientSecret;
      }
    }
  }
});

describe('GET /api/v1/account/sign-in-methods', () => {
  test('denies anonymous callers', async () => {
    const response = await getMethods('');
    expect(response.status).toBe(401);
    expect(problemSchema.parse(await response.json()).code).toBe(
      'UNAUTHENTICATED',
    );
  });

  test('projects a password-only account without credential material', async () => {
    const fixture = await createVerifiedUser('methods.password');
    const response = await getMethods(fixture.cookie);
    expect(response.status).toBe(200);
    const body = await response.text();
    const methods = signInMethodsSchema.parse(JSON.parse(body));
    expect(methods).toEqual({
      hasPassword: true,
      google: null,
      canSetPassword: false,
      canChangePassword: true,
      canDisconnectGoogle: false,
      reauth: { method: 'password', maxSessionAgeSeconds: 300 },
    });
    expect(body).not.toContain('accessToken');
    expect(body).not.toContain('refreshToken');
    expect(body).not.toContain('idToken');
    expect(body).not.toContain('accountId');
    expect(body).not.toContain('passwordHash');
  });

  test('projects a dual-method account', async () => {
    const fixture = await createVerifiedUser('methods.dual');
    await addGoogleAccount(fixture.userId);
    const methods = signInMethodsSchema.parse(
      await (await getMethods(fixture.cookie)).json(),
    );
    expect(methods.google?.connected).toBe(true);
    expect(methods.google?.email).toBe(fixture.email);
    expect(methods.google?.linkedAt).not.toBeNull();
    expect(methods.canSetPassword).toBe(false);
    expect(methods.canChangePassword).toBe(true);
    expect(methods.canDisconnectGoogle).toBe(true);
  });
});

describe('explicit Google linking', () => {
  test('starts from an authenticated session without a password and enforces a trusted origin', async () => {
    const fixture = await createVerifiedUser('link.reauth');
    const anonymous = await postJson(
      '/api/v1/account/sign-in-methods/google/link',
      linkRoute.POST,
      '',
      {},
    );
    expect(anonymous.status).toBe(401);
    const untrusted = await postJson(
      '/api/v1/account/sign-in-methods/google/link',
      linkRoute.POST,
      fixture.cookie,
      {},
      'http://evil.example',
    );
    expect(untrusted.status).toBe(403);
    const legacyPassword = await postJson(
      '/api/v1/account/sign-in-methods/google/link',
      linkRoute.POST,
      fixture.cookie,
      { password },
    );
    expect(legacyPassword.status).toBe(422);
    const accepted = await postJson(
      '/api/v1/account/sign-in-methods/google/link',
      linkRoute.POST,
      fixture.cookie,
      {},
    );
    expect(accepted.status).toBe(200);
    expect(await countGoogleAccounts(fixture.userId)).toBe(0);
  });
  test('builds a PKCE authorization URL bound to the authenticated identity', async () => {
    const fixture = await createVerifiedUser('link.start');
    const response = await postJson(
      '/api/v1/account/sign-in-methods/google/link',
      linkRoute.POST,
      fixture.cookie,
      {},
    );
    expect(response.status).toBe(200);
    // The database state is bound to a signed cookie; dropping it makes the
    // provider callback fail with "State not persisted correctly".
    expect(
      response.headers
        .getSetCookie()
        .some((cookie) => cookie.startsWith('better-auth.state=')),
    ).toBe(true);
    const { url } = (await response.json()) as { url: string };
    const authorization = new URL(url);
    expect(authorization.host).toBe('accounts.google.com');
    const query = authorization.searchParams;
    const callbackURI = new URL(query.get('redirect_uri') ?? '');
    expect(callbackURI.toString()).toBe(`${BASE_URL}/api/auth/callback/google`);
    expect(query.get('code_challenge')).toBeTruthy();
    expect(query.get('code_challenge_method')).toBe('S256');
    expect(query.get('state')).toBeTruthy();
    expect(query.get('access_type')).toBe('online');
    expect(query.get('scope')?.split(' ').sort()).toEqual([
      'email',
      'openid',
      'profile',
    ]);
    // Starting a link does not create the association; only the callback does.
    expect(await countGoogleAccounts(fixture.userId)).toBe(0);
  });

  test('rejects an already connected account', async () => {
    const fixture = await createVerifiedUser('link.exists');
    await addGoogleAccount(fixture.userId);
    const response = await postJson(
      '/api/v1/account/sign-in-methods/google/link',
      linkRoute.POST,
      fixture.cookie,
      {},
    );
    expect(response.status).toBe(409);
    expect(problemSchema.parse(await response.json()).code).toBe(
      'INVALID_TRANSITION',
    );
  });
});

describe('Google start', () => {
  test('derives the callback from server configuration and rejects unknown fields', async () => {
    resetAuthCooldowns();
    const response = await postJson(
      '/api/v1/auth/google/start',
      startRoute.POST,
      '',
      { intent: 'sign_in', locale: 'id' },
    );
    expect(response.status).toBe(200);
    expect(
      response.headers
        .getSetCookie()
        .some((cookie) => cookie.startsWith('better-auth.state=')),
    ).toBe(true);
    const { url } = (await response.json()) as { url: string };
    const query = new URL(url).searchParams;
    expect(new URL(query.get('redirect_uri') ?? '').toString()).toBe(
      `${BASE_URL}/api/auth/callback/google`,
    );
    resetAuthCooldowns();
    const rejected = await postJson(
      '/api/v1/auth/google/start',
      startRoute.POST,
      '',
      { intent: 'sign_in', locale: 'id', callbackURL: 'https://evil.example' },
    );
    expect(rejected.status).toBe(422);
  });

  test('returns 503 when the provider is not configured', async () => {
    resetAuthCooldowns();
    process.env.GOOGLE_CLIENT_ID = '';
    process.env.GOOGLE_CLIENT_SECRET = '';
    try {
      const response = await postJson(
        '/api/v1/auth/google/start',
        startRoute.POST,
        '',
        { intent: 'sign_in', locale: 'en' },
      );
      expect(response.status).toBe(503);
      expect(problemSchema.parse(await response.json()).code).toBe(
        'PROVIDER_UNAVAILABLE',
      );
    } finally {
      if (originalClientId === undefined) delete process.env.GOOGLE_CLIENT_ID;
      else process.env.GOOGLE_CLIENT_ID = originalClientId;
      if (originalClientSecret === undefined) {
        delete process.env.GOOGLE_CLIENT_SECRET;
      } else {
        process.env.GOOGLE_CLIENT_SECRET = originalClientSecret;
      }
    }
  });
});

describe('disconnect and initial password', () => {
  test('refuses to remove the last usable method', async () => {
    const fixture = await createVerifiedUser('disconnect.last');
    await removeCredentialAccount(fixture.userId);
    await addGoogleAccount(fixture.userId);
    const methods = signInMethodsSchema.parse(
      await (await getMethods(fixture.cookie)).json(),
    );
    expect(methods.hasPassword).toBe(false);
    expect(methods.canDisconnectGoogle).toBe(false);
    const response = await postJson(
      '/api/v1/account/sign-in-methods/google/disconnect',
      disconnectRoute.POST,
      fixture.cookie,
      {},
    );
    expect(response.status).toBe(409);
    expect(await countGoogleAccounts(fixture.userId)).toBe(1);
  });

  test('disconnects Google only after password confirmation and revokes other sessions', async () => {
    const fixture = await createVerifiedUser('disconnect.dual');
    await addGoogleAccount(fixture.userId);
    // A second live session for another device.
    await signIn(fixture.email);
    expect(await countSessions(fixture.userId)).toBe(2);

    const wrong = await postJson(
      '/api/v1/account/sign-in-methods/google/disconnect',
      disconnectRoute.POST,
      fixture.cookie,
      { password: 'wrong-password' },
    );
    expect(wrong.status).toBe(403);
    expect(await countGoogleAccounts(fixture.userId)).toBe(1);

    const response = await postJson(
      '/api/v1/account/sign-in-methods/google/disconnect',
      disconnectRoute.POST,
      fixture.cookie,
      { password },
    );
    expect(response.status).toBe(200);
    const methods = signInMethodsSchema.parse(await response.json());
    expect(methods.google).toBeNull();
    expect(methods.hasPassword).toBe(true);
    expect(await countGoogleAccounts(fixture.userId)).toBe(0);
    expect(await countSessions(fixture.userId)).toBe(1);
  });

  test('creates the first password for a Google-only account and rejects a second one', async () => {
    const fixture = await createVerifiedUser('password.first');
    await removeCredentialAccount(fixture.userId);
    await addGoogleAccount(fixture.userId);

    const conflict = await postJson(
      '/api/v1/account/sign-in-methods/password',
      passwordRoute.POST,
      fixture.cookie,
      {
        newPassword: 'another-password-1',
        confirmPassword: 'another-password-1',
      },
    );
    // No credential account remains, so the first set is allowed.
    expect(conflict.status).toBe(200);
    const created = signInMethodsSchema.parse(await conflict.json());
    expect(created.hasPassword).toBe(true);
    expect(created.canSetPassword).toBe(false);

    const second = await postJson(
      '/api/v1/account/sign-in-methods/password',
      passwordRoute.POST,
      fixture.cookie,
      {
        newPassword: 'another-password-2',
        confirmPassword: 'another-password-2',
      },
    );
    expect(second.status).toBe(409);
    expect(problemSchema.parse(await second.json()).code).toBe(
      'INVALID_TRANSITION',
    );
  });

  test('requires a fresh session for a Google-only account', async () => {
    const fixture = await createVerifiedUser('reauth.google');
    await removeCredentialAccount(fixture.userId);
    await addGoogleAccount(fixture.userId);
    await ageSessions(fixture.userId);
    const response = await postJson(
      '/api/v1/account/sign-in-methods/password',
      passwordRoute.POST,
      fixture.cookie,
      {
        newPassword: 'fresh-session-required',
        confirmPassword: 'fresh-session-required',
      },
    );
    expect(response.status).toBe(428);
    expect(problemSchema.parse(await response.json()).code).toBe(
      'PRECONDITION_REQUIRED',
    );
  });

  test('rejects an initial password when a credential password already exists', async () => {
    const fixture = await createVerifiedUser('password.existing');
    const response = await postJson(
      '/api/v1/account/sign-in-methods/password',
      passwordRoute.POST,
      fixture.cookie,
      {
        newPassword: 'another-password-3',
        confirmPassword: 'another-password-3',
      },
    );
    expect(response.status).toBe(409);
  });
});
