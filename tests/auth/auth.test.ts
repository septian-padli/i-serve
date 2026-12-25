import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { SQL } from 'bun';
import { eq } from 'drizzle-orm';
import { hashPassword } from 'better-auth/crypto';
import { problemResponse } from '../../src/infrastructure/auth/problem';
import { setMailer } from '../../src/infrastructure/email';
import { assertIsolatedTestDatabase } from '../../scripts/database/guard';
import { runMigrations } from '../../scripts/database/migrate';
import {
  problemSchema,
  profileSchema,
  type Profile,
} from '../../src/contracts/dto';
import type { LecturerBootstrapError as LecturerBootstrapErrorInstance } from '../../src/features/identity/lecturer-bootstrap';
import { markFixtureAccountVerified } from './support/verified-accounts';

const BASE_URL = 'http://localhost:3000';
const SESSION_EXPIRY_SECONDS = 604800;
const SESSION_REFRESH_SECONDS = 86400;

const originalDevUrl = process.env.DATABASE_URL;
const testUrl = process.env.TEST_DATABASE_URL;

if (!testUrl) throw new Error('TEST_DATABASE_URL is required');
if (!originalDevUrl) throw new Error('DATABASE_URL is required');
assertIsolatedTestDatabase(testUrl, originalDevUrl);

type AuthModule = typeof import('../../src/infrastructure/auth');
type SchemaModule = typeof import('../../src/infrastructure/database/schema');
type ProfileModule = typeof import('../../src/features/identity/profile');
type BootstrapModule =
  typeof import('../../src/features/identity/lecturer-bootstrap');
type GuardModule = typeof import('../../src/infrastructure/auth/guard');
type AuthRoute = typeof import('../../src/app/api/auth/[...all]/route');
type MeRoute = typeof import('../../src/app/api/v1/me/route');

let setupSql: SQL;
let auth: AuthModule;
let schema: SchemaModule;
let profiles: ProfileModule;
let bootstrap: BootstrapModule;
let guard: GuardModule;
let authRoute: AuthRoute;
let meRoute: MeRoute;

const password = 'Correct-Horse-Battery-9';
const studentEmail = `student.${Date.now()}@example.test`;
let studentCookie = '';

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
  init: {
    body?: unknown;
    cookie?: string;
    origin?: string;
    forwardedFor?: string;
  } = {},
): Promise<Response> {
  const request = new Request(`${BASE_URL}/api/auth${path}`, {
    method,
    headers: {
      origin: init.origin ?? BASE_URL,
      ...(init.cookie ? { cookie: init.cookie } : {}),
      ...(init.forwardedFor ? { 'x-forwarded-for': init.forwardedFor } : {}),
      ...(init.body ? { 'content-type': 'application/json' } : {}),
    },
    ...(init.body ? { body: JSON.stringify(init.body) } : {}),
  });
  return method === 'GET' ? authRoute.GET(request) : authRoute.POST(request);
}

async function callMe(cookie: string, headers: Record<string, string> = {}) {
  return meRoute.GET(
    new Request(`${BASE_URL}/api/v1/me`, {
      headers: { ...(cookie ? { cookie } : {}), ...headers },
    }),
  );
}

async function signInWithApi(email: string, candidate = password) {
  const response = await auth.getAuth().api.signInEmail({
    body: { email, password: candidate },
    asResponse: true,
  });
  return { response, cookie: cookieHeader(response) };
}

async function profileForAuthUser(authUserId: string) {
  const db = auth.getAuthDb();
  const [profile] = await db
    .select()
    .from(schema.userProfiles)
    .where(eq(schema.userProfiles.authUserId, authUserId))
    .limit(1);
  return profile;
}

async function insertAuthUser(
  email: string,
  name: string,
): Promise<{ id: string; password: string }> {
  const db = auth.getAuthDb();
  const now = new Date();
  const id = `auth_${crypto.randomUUID()}`;
  await db.insert(schema.users).values({
    id,
    name,
    email,
    emailVerified: true,
    createdAt: now,
    updatedAt: now,
  });
  await db.insert(schema.accounts).values({
    id: `acc_${crypto.randomUUID()}`,
    accountId: id,
    providerId: 'credential',
    userId: id,
    password: await hashPassword(password),
    createdAt: now,
    updatedAt: now,
  });
  return { id, password };
}

async function callAuthRaw(
  path: string,
  body: string,
  prepare?: (request: Request) => void,
): Promise<Response> {
  const request = new Request(`${BASE_URL}/api/auth${path}`, {
    method: 'POST',
    headers: {
      origin: BASE_URL,
      'content-type': 'application/json',
    },
    body,
  });
  prepare?.(request);
  return authRoute.POST(request);
}

/** Builds an ASCII JSON body padded to an exact byte length. */
function jsonBodyOfSize(base: Record<string, string>, size: number): string {
  const empty = JSON.stringify({ ...base, pad: '' });
  const body = JSON.stringify({
    ...base,
    pad: 'x'.repeat(size - empty.length),
  });
  if (Buffer.byteLength(body) !== size) {
    throw new Error('jsonBodyOfSize produced an unexpected byte length');
  }
  return body;
}

function streamedRequest(
  path: string,
  body: ReadableStream<Uint8Array>,
  headers: Record<string, string>,
): Request {
  return new Request(`${BASE_URL}/api/auth${path}`, {
    method: 'POST',
    headers: {
      origin: BASE_URL,
      'content-type': 'application/json',
      ...headers,
    },
    body,
    duplex: 'half',
  } as RequestInit);
}

/** Infinite-looking JSON stream that counts bytes actually pulled. */
function countingJsonStream(email: string) {
  const encoder = new TextEncoder();
  let started = false;
  let pulled = 0;
  const stream = new ReadableStream<Uint8Array>(
    {
      pull(controller) {
        if (pulled > 1024 * 1024) {
          controller.close();
          return;
        }
        const chunk = started
          ? new Uint8Array(8192).fill(0x78)
          : encoder.encode(
              `{"email":"${email}","password":"${password}","name":"Body Cap Stream","pad":"`,
            );
        started = true;
        pulled += chunk.byteLength;
        controller.enqueue(chunk);
      },
    },
    { highWaterMark: 0 },
  );
  return { stream, pulled: () => pulled };
}

beforeAll(async () => {
  // Mutate only at run time: module evaluation is shared with sibling files,
  // which compare DATABASE_URL against TEST_DATABASE_URL for isolation.
  process.env.DATABASE_URL = testUrl;
  setupSql = new SQL(testUrl, { max: 2 });
  await setupSql`DROP SCHEMA IF EXISTS app CASCADE`;
  await setupSql`DROP SCHEMA IF EXISTS drizzle CASCADE`;
  await setupSql`DROP SCHEMA IF EXISTS pgboss CASCADE`;
  await runMigrations(testUrl);

  // Runtime modules load only after DATABASE_URL points at the auth test
  // database; static imports would initialize the singleton against dev data.
  auth = await import('../../src/infrastructure/auth');
  schema = await import('../../src/infrastructure/database/schema');
  profiles = await import('../../src/features/identity/profile');
  bootstrap = await import('../../src/features/identity/lecturer-bootstrap');
  guard = await import('../../src/infrastructure/auth/guard');
  authRoute = await import('../../src/app/api/auth/[...all]/route');
  meRoute = await import('../../src/app/api/v1/me/route');
  // Sign-up queues a verification mail. Keep the suite offline and honest:
  // the fake accepts delivery so sign-up keeps its 200 contract here.
  setMailer({ async send() {} });
});

afterAll(async () => {
  try {
    setMailer(null);
    await auth.closeAuth();
  } finally {
    try {
      await setupSql.close();
    } finally {
      // Other test files in the same Bun process still compare DATABASE_URL
      // against TEST_DATABASE_URL for isolation; hand the dev URL back.
      if (originalDevUrl === undefined) delete process.env.DATABASE_URL;
      else process.env.DATABASE_URL = originalDevUrl;
    }
  }
});

describe('auth configuration', () => {
  test('uses seven-day sessions, 24-hour refresh and no cookie cache', () => {
    const options = auth.getAuth().options;
    expect(options.session?.expiresIn).toBe(SESSION_EXPIRY_SECONDS);
    expect(options.session?.updateAge).toBe(SESSION_REFRESH_SECONDS);
    expect(options.session?.cookieCache?.enabled).toBe(false);
    expect(options.rateLimit?.enabled).toBe(true);
    expect(options.emailAndPassword?.requireEmailVerification).toBe(true);
    expect(options.emailVerification?.expiresIn).toBe(60 * 60 * 24);
    expect(options.emailVerification?.sendOnSignUp).toBe(true);
    expect(options.emailVerification?.sendOnSignIn).toBe(false);
    expect(options.emailVerification?.autoSignInAfterVerification).toBe(false);
    // ADR-119: no bucket shared between every caller on these paths, in any
    // environment. Limits per email address live in `http.ts`.
    for (const path of [
      '/sign-in/email',
      '/sign-up/email',
      '/send-verification-email',
      '/request-password-reset',
      '/reset-password',
    ]) {
      expect(options.rateLimit?.customRules?.[path]).toBe(false);
    }
  });

  test('isolates signed-in sessions from another cookie namespace', async () => {
    const email = `cookie-namespace.${Date.now()}@example.test`;
    const { id } = await insertAuthUser(email, 'Cookie Namespace Student');
    await profiles.ensureStudentProfile(auth.getAuthDb(), {
      id,
      email,
      name: 'Cookie Namespace Student',
    });
    const { response, cookie } = await signInWithApi(email);
    expect(response.status).toBe(200);
    const prefix = process.env.BETTER_AUTH_COOKIE_PREFIX ?? 'better-auth';
    expect(cookie).toContain(`${prefix}.session_token=`);
    expect((await callMe(cookie)).status).toBe(200);
    const foreignCookie = cookie.replace(
      `${prefix}.session_token=`,
      'other-worktree.session_token=',
    );
    expect((await callMe(foreignCookie)).status).toBe(401);
  });

  test('derives the secure cookie flag from the parsed URL scheme', () => {
    expect(auth.isSecureAuthUrl('https://example.test')).toBe(true);
    expect(auth.isSecureAuthUrl('HTTPS://example.test')).toBe(true);
    expect(auth.isSecureAuthUrl('http://example.test')).toBe(false);
    expect(() => auth.isSecureAuthUrl('not-a-url')).toThrow();
    expect(auth.getAuth().options.advanced?.useSecureCookies).toBe(
      auth.isSecureAuthUrl(process.env.BETTER_AUTH_URL as string),
    );
  });
});

describe('auth request body transport cap', () => {
  const limit = 64 * 1024;

  test('accepts exactly 64 KiB with a truthful length', async () => {
    const body = jsonBodyOfSize({}, limit);
    const response = await callAuthRaw('/sign-out', body, (request) => {
      request.headers.set('content-length', String(limit));
    });
    expect(response.status).toBe(200);
  });

  test('accepts exactly 64 KiB without a declared length', async () => {
    const body = jsonBodyOfSize({}, limit);
    const response = await callAuthRaw('/sign-out', body, (request) => {
      request.headers.delete('content-length');
    });
    expect(response.status).toBe(200);
  });

  test('accepts a small body without a declared length', async () => {
    const body = JSON.stringify({});
    const response = await callAuthRaw('/sign-out', body, (request) => {
      request.headers.delete('content-length');
    });
    expect(response.status).toBe(200);
  });

  test('rejects a truthful 64 KiB + 1 sign-up before user creation', async () => {
    const email = `cap-over.${Date.now()}@example.test`;
    const body = jsonBodyOfSize(
      { email, password, name: 'Body Cap Student' },
      limit + 1,
    );
    const response = await callAuthRaw('/sign-up/email', body, (request) => {
      request.headers.set('content-length', String(limit + 1));
    });
    expect(response.status).toBe(413);
    expect(response.headers.get('content-type')).toBe(
      'application/problem+json',
    );
    expect(response.headers.get('x-request-id')).toBeTruthy();
    const problem = problemSchema.parse(await response.json());
    expect(problem.code).toBe('PAYLOAD_TOO_LARGE');
    expect(problem.status).toBe(413);
    expect(problem.detail ?? '').not.toContain('pad');

    const db = auth.getAuthDb();
    const users = await db
      .select()
      .from(schema.users)
      .where(eq(schema.users.email, email));
    expect(users).toHaveLength(0);
  });

  test('rejects an over-cap sign-up that declares a small length', async () => {
    const email = `cap-mislead.${Date.now()}@example.test`;
    const body = jsonBodyOfSize(
      { email, password, name: 'Body Cap Student' },
      limit + 1,
    );
    const response = await callAuthRaw('/sign-up/email', body, (request) => {
      request.headers.set('content-length', '10');
    });
    expect(response.status).toBe(413);
    const problem = problemSchema.parse(await response.json());
    expect(problem.code).toBe('PAYLOAD_TOO_LARGE');

    const db = auth.getAuthDb();
    const users = await db
      .select()
      .from(schema.users)
      .where(eq(schema.users.email, email));
    expect(users).toHaveLength(0);
  });

  test('rejects an over-cap sign-in that declares a small length', async () => {
    const email = `cap-mislead-signin.${Date.now()}@example.test`;
    const { id } = await insertAuthUser(email, 'Body Cap Student');
    const db = auth.getAuthDb();
    const before = await db
      .select()
      .from(schema.authSessions)
      .where(eq(schema.authSessions.userId, id));

    const body = jsonBodyOfSize({ email, password }, limit + 1);
    const response = await callAuthRaw('/sign-in/email', body, (request) => {
      request.headers.set('content-length', '10');
    });
    expect(response.status).toBe(413);

    const after = await db
      .select()
      .from(schema.authSessions)
      .where(eq(schema.authSessions.userId, id));
    expect(after).toHaveLength(before.length);
  });

  test('rejects an over-cap sign-in with 413 and no new session', async () => {
    const email = `cap-signin.${Date.now()}@example.test`;
    const { id } = await insertAuthUser(email, 'Body Cap Student');
    const db = auth.getAuthDb();
    const before = await db
      .select()
      .from(schema.authSessions)
      .where(eq(schema.authSessions.userId, id));

    const body = jsonBodyOfSize({ email, password }, limit + 1);
    const response = await callAuthRaw('/sign-in/email', body);
    expect(response.status).toBe(413);

    const after = await db
      .select()
      .from(schema.authSessions)
      .where(eq(schema.authSessions.userId, id));
    expect(after).toHaveLength(before.length);
  });

  test('rejects an over-cap body with no declared length', async () => {
    const email = `cap-chunked.${Date.now()}@example.test`;
    const body = jsonBodyOfSize(
      { email, password, name: 'Body Cap Student' },
      limit + 1,
    );
    const response = await callAuthRaw('/sign-up/email', body, (request) => {
      request.headers.delete('content-length');
    });
    expect(response.status).toBe(413);
    const problem = problemSchema.parse(await response.json());
    expect(problem.code).toBe('PAYLOAD_TOO_LARGE');

    const db = auth.getAuthDb();
    const users = await db
      .select()
      .from(schema.users)
      .where(eq(schema.users.email, email));
    expect(users).toHaveLength(0);
  });

  test('bounds reads and cancels an over-cap stream', async () => {
    const email = `cap-stream.${Date.now()}@example.test`;
    const counted = countingJsonStream(email);
    const response = await authRoute.POST(
      streamedRequest('/sign-up/email', counted.stream, {
        'content-length': '10',
      }),
    );
    expect(response.status).toBe(413);
    const problem = problemSchema.parse(await response.json());
    expect(problem.code).toBe('PAYLOAD_TOO_LARGE');
    // One 8 KiB chunk and the request prefix may be prefetched before cancel.
    expect(counted.pulled()).toBeLessThanOrEqual(limit + 2 * 8192);

    const db = auth.getAuthDb();
    const users = await db
      .select()
      .from(schema.users)
      .where(eq(schema.users.email, email));
    expect(users).toHaveLength(0);
  });

  test('rejects a malformed content length safely', async () => {
    const email = `cap-malformed.${Date.now()}@example.test`;
    const body = JSON.stringify({
      email,
      password,
      name: 'Body Cap Student',
    });
    const response = await callAuthRaw('/sign-up/email', body, (request) => {
      request.headers.set('content-length', 'not-a-number');
    });
    expect(response.status).toBe(400);
    const problem = problemSchema.parse(await response.json());
    expect(problem.code).toBe('VALIDATION_FAILED');

    const db = auth.getAuthDb();
    const users = await db
      .select()
      .from(schema.users)
      .where(eq(schema.users.email, email));
    expect(users).toHaveLength(0);
  });

  test('rejects an unreadable body safely', async () => {
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        controller.error(new Error('body stream failed'));
      },
    });
    const response = await authRoute.POST(
      streamedRequest('/sign-up/email', body, { 'content-length': '10' }),
    );
    expect(response.status).toBe(400);
    const problem = problemSchema.parse(await response.json());
    expect(problem.code).toBe('VALIDATION_FAILED');
  });
});

describe('student registration and canonical profile', () => {
  test('registers an active Student and ignores forged role/status', async () => {
    const response = await callAuth('/sign-up/email', 'POST', {
      body: {
        email: studentEmail,
        password,
        name: 'Student One',
        role: 'lecturer',
        status: 'inactive',
      },
    });
    expect(response.status).toBe(200);
    // Verification gate: registration must not issue a session, because the
    // address is unproven until the emailed link is confirmed.
    expect(cookieHeader(response)).toBe('');

    const db = auth.getAuthDb();
    const [user] = await db
      .select()
      .from(schema.users)
      .where(eq(schema.users.email, studentEmail));
    expect(user).toBeDefined();
    expect(user.emailVerified).toBe(false);

    const profile = await profileForAuthUser(user.id);
    expect(profile).toBeDefined();
    expect(profile.role).toBe('student');
    expect(profile.status).toBe('active');
    expect(profile.slug).toMatch(/^usr-[A-Za-z0-9_-]{22,}$/);
    expect(
      /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        profile.id,
      ),
    ).toBe(true);

    const profilesForUser = await db
      .select()
      .from(schema.userProfiles)
      .where(eq(schema.userProfiles.authUserId, user.id));
    expect(profilesForUser).toHaveLength(1);

    // Later tests exercise the verified path. The token flow itself lives in
    // `email-verification-flow.test.ts`; here the fixture verifies directly.
    await markFixtureAccountVerified(db, studentEmail);
    const login = await signInWithApi(studentEmail);
    expect(login.response.status).toBe(200);
    studentCookie = login.cookie;
    expect(studentCookie.length).toBeGreaterThan(0);
    const setCookie = login.response.headers.getSetCookie().join('\n');
    expect(setCookie).toContain('HttpOnly');
    expect(setCookie).toContain('SameSite=Lax');
  }, 20_000);

  test('rejects duplicate email without a second profile', async () => {
    const response = await callAuth('/sign-up/email', 'POST', {
      body: {
        email: studentEmail,
        password,
        name: 'Duplicate Student',
      },
    });
    // With verification required, a duplicate sign-up answers with a synthetic
    // user and no session token, so the response cannot enumerate accounts.
    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      token?: string | null;
      user?: { email?: string };
    };
    expect(body.token).toBeNull();
    expect(body.user?.email).toBe(studentEmail);

    const db = auth.getAuthDb();
    const users = await db
      .select()
      .from(schema.users)
      .where(eq(schema.users.email, studentEmail));
    expect(users).toHaveLength(1);
    const profilesForUser = await db
      .select()
      .from(schema.userProfiles)
      .where(eq(schema.userProfiles.authUserId, users[0].id));
    expect(profilesForUser).toHaveLength(1);
  });

  test('rejects a blank name before user creation', async () => {
    const email = `blank-name.${Date.now()}@example.test`;
    const response = await callAuth('/sign-up/email', 'POST', {
      body: {
        email,
        password,
        name: '   ',
      },
    });
    expect(response.status).toBe(400);
    const body = (await response.json()) as { code?: string };
    expect(body.code).toBe('INVALID_NAME');

    const db = auth.getAuthDb();
    const users = await db
      .select()
      .from(schema.users)
      .where(eq(schema.users.email, email));
    expect(users).toHaveLength(0);
  });

  test('rejects a malformed image before user creation', async () => {
    const email = `bad-image.${Date.now()}@example.test`;
    const response = await callAuth('/sign-up/email', 'POST', {
      body: {
        email,
        password,
        name: 'Bad Image Student',
        image: 'not-a-uri',
      },
    });
    expect(response.status).toBe(400);
    const body = (await response.json()) as { code?: string };
    expect(body.code).toBe('INVALID_IMAGE');

    const db = auth.getAuthDb();
    const users = await db
      .select()
      .from(schema.users)
      .where(eq(schema.users.email, email));
    expect(users).toHaveLength(0);
  });

  test('rejects a malformed image in a form-encoded sign-up', async () => {
    const email = `bad-form-image.${Date.now()}@example.test`;
    const request = new Request(`${BASE_URL}/api/auth/sign-up/email`, {
      method: 'POST',
      headers: {
        origin: BASE_URL,
        'content-type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        email,
        password,
        name: 'Form Image Student',
        image: 'not-a-uri',
      }),
    });
    const response = await authRoute.POST(request);
    expect(response.status).toBe(400);

    const db = auth.getAuthDb();
    const users = await db
      .select()
      .from(schema.users)
      .where(eq(schema.users.email, email));
    expect(users).toHaveLength(0);
  });

  test('accepts a valid optional image and preserves it in Profile', async () => {
    const email = `image.${Date.now()}@example.test`;
    const image = 'https://example.test/avatar.png';
    const response = await callAuth('/sign-up/email', 'POST', {
      body: {
        email,
        password,
        name: 'Image Student',
        image,
      },
    });
    expect(response.status).toBe(200);
    const db = auth.getAuthDb();
    await markFixtureAccountVerified(db, email);
    const login = await signInWithApi(email);
    expect(login.response.status).toBe(200);
    const cookie = login.cookie;
    expect(cookie.length).toBeGreaterThan(0);

    const profileResponse = await callMe(cookie);
    expect(profileResponse.status).toBe(200);
    const profile = profileSchema.parse(await profileResponse.json());
    expect(profile.image).toBe(image);
  });

  test('serves canonical Profile with no-store, request id and strong ETag', async () => {
    const response = await callMe(studentCookie, {
      'x-request-id': 'auth-test-request',
    });
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(response.headers.get('x-request-id')).toBe('auth-test-request');

    const etag = response.headers.get('etag');
    expect(etag).toMatch(/^"[A-Za-z0-9_-]{43}"$/);

    const body = await response.json();
    const profile: Profile = profileSchema.parse(body);
    expect(profile.email).toBe(studentEmail);
    expect(profile.role).toBe('student');
    expect(profile.status).toBe('active');

    const conditional = await callMe(studentCookie, {
      'if-none-match': etag ?? '',
    });
    expect(conditional.status).toBe(304);
  });
});

describe('login, logout and native handler boundary', () => {
  test('logs in and invalidates the session on logout', async () => {
    const login = await callAuth('/sign-in/email', 'POST', {
      body: { email: studentEmail, password },
    });
    expect(login.status).toBe(200);
    const cookie = cookieHeader(login);
    expect(cookie.length).toBeGreaterThan(0);

    const before = await callMe(cookie);
    expect(before.status).toBe(200);

    const session = await callAuth('/get-session', 'GET', { cookie });
    expect(session.status).toBe(200);
    const sessionBody = (await session.json()) as { user?: { email?: string } };
    expect(sessionBody.user?.email).toBe(studentEmail);

    const logout = await callAuth('/sign-out', 'POST', { cookie });
    expect(logout.status).toBe(200);

    const after = await callMe(cookie);
    expect(after.status).toBe(401);
    const problem = problemSchema.parse(await after.json());
    expect(problem.code).toBe('UNAUTHENTICATED');
    expect(after.headers.get('cache-control')).toBe('no-store');
    expect(after.headers.get('x-request-id')).toBeTruthy();
  });

  test('rejects an untrusted origin before creating a session', async () => {
    const response = await callAuth('/sign-in/email', 'POST', {
      body: { email: studentEmail, password },
      origin: 'https://evil.example',
    });
    expect(response.status).toBe(403);
    expect(cookieHeader(response)).toBe('');
  });

  test('blocks unapproved identity mutation endpoints', async () => {
    const { cookie } = await signInWithApi(studentEmail);
    const response = await callAuth('/update-user', 'POST', {
      body: { name: 'Hijacked Name' },
      cookie,
    });
    expect(response.status).toBe(403);

    const db = auth.getAuthDb();
    const [user] = await db
      .select()
      .from(schema.users)
      .where(eq(schema.users.email, studentEmail));
    expect(user.name).toBe('Student One');

    const link = await callAuth('/link-social', 'POST', {
      body: { provider: 'google' },
      cookie,
    });
    expect(link.status).toBe(403);
  });
});

describe('authorization guards', () => {
  test('denies an inactive account even with a valid session', async () => {
    const { cookie } = await signInWithApi(studentEmail);
    const db = auth.getAuthDb();
    const [user] = await db
      .select()
      .from(schema.users)
      .where(eq(schema.users.email, studentEmail));

    await db
      .update(schema.userProfiles)
      .set({ status: 'inactive', updatedAt: new Date() })
      .where(eq(schema.userProfiles.authUserId, user.id));

    const response = await callMe(cookie);
    expect(response.status).toBe(403);
    const problem = problemSchema.parse(await response.json());
    expect(problem.code).toBe('ACCOUNT_INACTIVE');

    const session = await guard.getCurrentIdentity(new Headers({ cookie }));
    expect(session.ok).toBe(false);
    if (!session.ok) {
      expect(session.failure.code).toBe('ACCOUNT_INACTIVE');
      expect(session.failure.actualRole).toBe('student');
      expect(session.failure.preferredLocale).toBeNull();
    }

    await db
      .update(schema.userProfiles)
      .set({ status: 'active', updatedAt: new Date() })
      .where(eq(schema.userProfiles.authUserId, user.id));
  });

  test('denies the wrong role and allows the matching role', async () => {
    const { cookie } = await signInWithApi(studentEmail);
    const headers = new Headers({ cookie });

    const denied = await guard.requireRole(headers, ['lecturer']);
    expect(denied.ok).toBe(false);
    if (!denied.ok) {
      expect(denied.failure.status).toBe(403);
      expect(denied.failure.code).toBe('PERMISSION_DENIED');
      expect(denied.failure.actualRole).toBe('student');
      expect(denied.failure.preferredLocale).toBeNull();
    }

    const allowed = await guard.requireRole(headers, ['student']);
    expect(allowed.ok).toBe(true);
  });

  test('rejects an expired session', async () => {
    const { cookie } = await signInWithApi(studentEmail);
    const db = auth.getAuthDb();
    const [user] = await db
      .select()
      .from(schema.users)
      .where(eq(schema.users.email, studentEmail));
    await db
      .update(schema.authSessions)
      .set({ expiresAt: new Date(Date.now() - 60_000) })
      .where(eq(schema.authSessions.userId, user.id));

    const response = await callMe(cookie);
    expect(response.status).toBe(401);
  });

  test('rejects a revoked session', async () => {
    const { cookie } = await signInWithApi(studentEmail);
    const db = auth.getAuthDb();
    const [user] = await db
      .select()
      .from(schema.users)
      .where(eq(schema.users.email, studentEmail));
    await db
      .delete(schema.authSessions)
      .where(eq(schema.authSessions.userId, user.id));

    const response = await callMe(cookie);
    expect(response.status).toBe(401);
  });

  test('fails closed for an orphan auth user and reconciles idempotently', async () => {
    const email = `orphan.${Date.now()}@example.test`;
    const { id } = await insertAuthUser(email, 'Orphan Student');
    const { cookie } = await signInWithApi(email);
    expect(cookie.length).toBeGreaterThan(0);

    const denied = await callMe(cookie);
    expect(denied.status).toBe(403);
    const problem = problemSchema.parse(await denied.json());
    expect(problem.code).toBe('PERMISSION_DENIED');

    const first = await profiles.reconcileMissingStudentProfiles(
      auth.getAuthDb(),
    );
    expect(first).toBeGreaterThanOrEqual(1);
    const repaired = await profiles.findProfileByAuthUserId(
      auth.getAuthDb(),
      id,
    );
    expect(repaired?.row.role).toBe('student');
    expect(repaired?.row.status).toBe('active');

    const allowed = await callMe(cookie);
    expect(allowed.status).toBe(200);

    const second = await profiles.reconcileMissingStudentProfiles(
      auth.getAuthDb(),
    );
    expect(second).toBe(0);
  });
});

describe('restricted Lecturer bootstrap', () => {
  test('creates exactly one Lecturer under concurrent attempts', async () => {
    const stamp = Date.now();
    const results = await Promise.allSettled([
      bootstrap.bootstrapFirstLecturer({
        email: `lecturer.a.${stamp}@example.test`,
        password: 'Lecturer-Password-1',
        name: 'First Lecturer',
      }),
      bootstrap.bootstrapFirstLecturer({
        email: `lecturer.b.${stamp}@example.test`,
        password: 'Lecturer-Password-2',
        name: 'Second Lecturer',
      }),
    ]);

    const fulfilled = results.filter((result) => result.status === 'fulfilled');
    const rejected = results.filter((result) => result.status === 'rejected');
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);

    const failure = rejected[0] as PromiseRejectedResult;
    expect(failure.reason).toBeInstanceOf(bootstrap.LecturerBootstrapError);
    expect((failure.reason as LecturerBootstrapErrorInstance).code).toBe(
      'LECTURER_EXISTS',
    );

    const db = auth.getAuthDb();
    const lecturers = await db
      .select()
      .from(schema.userProfiles)
      .where(eq(schema.userProfiles.role, 'lecturer'));
    expect(lecturers).toHaveLength(1);
    expect(lecturers[0].status).toBe('active');

    const lecturerEmail = (fulfilled[0] as PromiseFulfilledResult<Profile>)
      .value.email;
    const [lecturerUser] = await db
      .select()
      .from(schema.users)
      .where(eq(schema.users.email, lecturerEmail));
    const bootstrapSessions = await db
      .select()
      .from(schema.authSessions)
      .where(eq(schema.authSessions.userId, lecturerUser.id));
    expect(bootstrapSessions).toHaveLength(0);

    const { cookie } = await signInWithApi(
      lecturerEmail,
      lecturerEmail.includes('.a.')
        ? 'Lecturer-Password-1'
        : 'Lecturer-Password-2',
    );
    const lecturerAccess = await guard.requireRole(new Headers({ cookie }), [
      'lecturer',
    ]);
    expect(lecturerAccess.ok).toBe(true);
  });
});

describe('rate limiting boundary', () => {
  test('ignores forwarded headers and keeps the shared bucket bounded', async () => {
    expect(
      auth.getAuth().options.advanced?.ipAddress?.ipAddressHeaders,
    ).toEqual([]);

    const first = await callAuth('/ok', 'GET', {
      forwardedFor: '198.51.100.10',
    });
    const second = await callAuth('/ok', 'GET', {
      forwardedFor: '198.51.100.10',
    });
    const exhausted = await callAuth('/ok', 'GET', {
      forwardedFor: '198.51.100.10',
    });
    const switched = await callAuth('/ok', 'GET', {
      forwardedFor: '198.51.100.11',
    });
    const noHeader = await callAuth('/ok', 'GET');

    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(exhausted.status).toBe(429);
    expect(switched.status).toBe(429);
    expect(noHeader.status).toBe(429);
  });
});

describe('problem response mapping', () => {
  test('serializes a 503 dependency failure as RFC 9457', async () => {
    const response = problemResponse(
      new Request(`${BASE_URL}/api/v1/me`),
      503,
      'TECHNICAL_FAILURE',
      'Identity lookup unavailable',
    );
    expect(response.status).toBe(503);
    expect(response.headers.get('content-type')).toBe(
      'application/problem+json',
    );
    expect(response.headers.get('cache-control')).toBe('no-store');
    const problem = problemSchema.parse(await response.json());
    expect(problem.code).toBe('TECHNICAL_FAILURE');
    expect(problem.requestId).toBeTruthy();
  });
});
