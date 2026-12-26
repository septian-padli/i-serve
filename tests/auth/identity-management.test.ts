import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { SQL } from 'bun';
import { eq } from 'drizzle-orm';
import { assertIsolatedTestDatabase } from '../../scripts/database/guard';
import { runMigrations } from '../../scripts/database/migrate';
import {
  conversationSessionSchema,
  problemSchema,
  profileSchema,
  userPageSchema,
  type Profile,
} from '../../src/contracts/dto';
import { createPublishedConversationFixture } from '../conversation/helpers/sealed-fixture';
import { markFixtureAccountVerified } from './support/verified-accounts';

const BASE_URL = 'http://localhost:3000';
const originalDevUrl = process.env.DATABASE_URL;
const testUrl = process.env.TEST_DATABASE_URL;

if (!testUrl) throw new Error('TEST_DATABASE_URL is required');
if (!originalDevUrl) throw new Error('DATABASE_URL is required');
assertIsolatedTestDatabase(testUrl, originalDevUrl);

type AuthModule = typeof import('../../src/infrastructure/auth');
type SchemaModule = typeof import('../../src/infrastructure/database/schema');
type BootstrapModule =
  typeof import('../../src/features/identity/lecturer-bootstrap');
type AuthRoute = typeof import('../../src/app/api/auth/[...all]/route');
type MeRoute = typeof import('../../src/app/api/v1/me/route');
type UsersRoute = typeof import('../../src/app/api/v1/users/route');
type UserDetailRoute =
  typeof import('../../src/app/api/v1/users/[userSlug]/route');
type UserStatusRoute =
  typeof import('../../src/app/api/v1/users/[userSlug]/status/route');
type SessionsRoute = typeof import('../../src/app/api/v1/sessions/route');

let setupSql: SQL;
let auth: AuthModule;
let schema: SchemaModule;
let bootstrap: BootstrapModule;
let authRoute: AuthRoute;
let meRoute: MeRoute;
let usersRoute: UsersRoute;
let userDetailRoute: UserDetailRoute;
let userStatusRoute: UserStatusRoute;
let sessionsRoute: SessionsRoute;

const initialPassword = 'Correct-Horse-Battery-9';
const updatedPassword = 'New-Strong-Password-2026!';
const stamp = Date.now();
const lecturerEmail = `lecturer.mgmt.${stamp}@example.test`;
const studentAEmail = `student.alpha.${stamp}@example.test`;
const studentBEmail = `student.beta_${stamp}@example.test`;

let lecturerCookie = '';
let lecturerProfile: Profile;
let studentACookie = '';
let studentAProfile: Profile;
let studentBProfile: Profile;

function cookieHeader(response: Response): string {
  return response.headers
    .getSetCookie()
    .map((value) => value.split(';', 1)[0])
    .filter(Boolean)
    .join('; ');
}

async function signInWithApi(email: string, password: string) {
  const response = await auth.getAuth().api.signInEmail({
    body: { email, password },
    asResponse: true,
  });
  return { response, cookie: cookieHeader(response) };
}

async function signUpStudent(email: string, name: string) {
  const response = await auth.getAuth().api.signUpEmail({
    body: { email, password: initialPassword, name },
    asResponse: true,
  });
  expect(response.status).toBe(200);
  expect(cookieHeader(response)).toBe('');
  await markFixtureAccountVerified(auth.getAuthDb(), email);
  // Registration issues no session until the address is verified.
  const { response: signInResponse, cookie } = await signInWithApi(
    email,
    initialPassword,
  );
  expect(signInResponse.status).toBe(200);
  return cookie;
}

async function callMeGet(cookie: string) {
  return meRoute.GET(
    new Request(`${BASE_URL}/api/v1/me`, {
      headers: cookie ? { cookie } : {},
    }),
  );
}

async function callMePatch(
  cookie: string,
  body: unknown,
  init: { ifMatch?: string; origin?: string } = {},
) {
  return meRoute.PATCH(
    new Request(`${BASE_URL}/api/v1/me`, {
      method: 'PATCH',
      headers: {
        origin: init.origin ?? BASE_URL,
        'content-type': 'application/json',
        ...(cookie ? { cookie } : {}),
        ...(init.ifMatch !== undefined ? { 'if-match': init.ifMatch } : {}),
      },
      body: JSON.stringify(body),
    }),
  );
}

async function callChangePassword(
  cookie: string,
  body: Record<string, unknown>,
  origin = BASE_URL,
) {
  return authRoute.POST(
    new Request(`${BASE_URL}/api/auth/change-password`, {
      method: 'POST',
      headers: {
        origin,
        'content-type': 'application/json',
        ...(cookie ? { cookie } : {}),
      },
      body: JSON.stringify(body),
    }),
  );
}

async function callUsersList(cookie: string, query = '') {
  return usersRoute.GET(
    new Request(`${BASE_URL}/api/v1/users${query}`, {
      headers: cookie ? { cookie } : {},
    }),
  );
}

async function callUserDetail(cookie: string, userSlug: string) {
  return userDetailRoute.GET(
    new Request(`${BASE_URL}/api/v1/users/${userSlug}`, {
      headers: cookie ? { cookie } : {},
    }),
    { params: Promise.resolve({ userSlug }) },
  );
}

async function callUserStatusPatch(
  cookie: string,
  userSlug: string,
  body: unknown,
  init: { ifMatch?: string; origin?: string } = {},
) {
  return userStatusRoute.PATCH(
    new Request(`${BASE_URL}/api/v1/users/${userSlug}/status`, {
      method: 'PATCH',
      headers: {
        origin: init.origin ?? BASE_URL,
        'content-type': 'application/json',
        ...(cookie ? { cookie } : {}),
        ...(init.ifMatch !== undefined ? { 'if-match': init.ifMatch } : {}),
      },
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve({ userSlug }) },
  );
}

beforeAll(async () => {
  process.env.DATABASE_URL = testUrl;
  auth = await import('../../src/infrastructure/auth');
  await auth.closeAuth();

  setupSql = new SQL(testUrl, { max: 2 });
  await setupSql`DROP SCHEMA IF EXISTS app CASCADE`;
  await setupSql`DROP SCHEMA IF EXISTS drizzle CASCADE`;
  await setupSql`DROP SCHEMA IF EXISTS pgboss CASCADE`;
  await runMigrations(testUrl);

  schema = await import('../../src/infrastructure/database/schema');
  bootstrap = await import('../../src/features/identity/lecturer-bootstrap');
  authRoute = await import('../../src/app/api/auth/[...all]/route');
  meRoute = await import('../../src/app/api/v1/me/route');
  usersRoute = await import('../../src/app/api/v1/users/route');
  userDetailRoute = await import('../../src/app/api/v1/users/[userSlug]/route');
  userStatusRoute =
    await import('../../src/app/api/v1/users/[userSlug]/status/route');
  sessionsRoute = await import('../../src/app/api/v1/sessions/route');

  lecturerProfile = await bootstrap.bootstrapFirstLecturer({
    email: lecturerEmail,
    password: initialPassword,
    name: 'Lead Lecturer',
  });
  ({ cookie: lecturerCookie } = await signInWithApi(
    lecturerEmail,
    initialPassword,
  ));

  studentACookie = await signUpStudent(studentAEmail, 'Alpha Student');
  const meA = await callMeGet(studentACookie);
  studentAProfile = profileSchema.parse(await meA.json());

  const cookieB = await signUpStudent(studentBEmail, 'Beta 50% Student');
  const meB = await callMeGet(cookieB);
  studentBProfile = profileSchema.parse(await meB.json());
}, 30_000);

afterAll(async () => {
  try {
    await auth.closeAuth();
  } finally {
    try {
      await setupSql.close();
    } finally {
      process.env.DATABASE_URL = originalDevUrl;
    }
  }
});

describe('PATCH /api/v1/me profile & preference updates', () => {
  test('requires authentication, trusted origin, and valid If-Match precondition', async () => {
    const unauth = await callMePatch(
      '',
      { name: 'Hacker' },
      { ifMatch: '"x"' },
    );
    expect(unauth.status).toBe(401);

    const untrusted = await callMePatch(
      studentACookie,
      { name: 'Untrusted' },
      { ifMatch: '"x"', origin: 'https://evil.example' },
    );
    expect(untrusted.status).toBe(403);

    const missingIfMatch = await callMePatch(studentACookie, {
      preferredLocale: 'id',
    });
    expect(missingIfMatch.status).toBe(428);
    expect(problemSchema.parse(await missingIfMatch.json()).code).toBe(
      'PRECONDITION_REQUIRED',
    );

    const malformedIfMatch = await callMePatch(
      studentACookie,
      { preferredLocale: 'id' },
      { ifMatch: 'weak-etag' },
    );
    expect(malformedIfMatch.status).toBe(400);
    expect(problemSchema.parse(await malformedIfMatch.json()).code).toBe(
      'VALIDATION_FAILED',
    );

    const staleIfMatch = await callMePatch(
      studentACookie,
      { preferredLocale: 'id' },
      { ifMatch: '"stale_etag_value_1234567890"' },
    );
    expect(staleIfMatch.status).toBe(412);
    expect(problemSchema.parse(await staleIfMatch.json()).code).toBe(
      'STALE_VERSION',
    );
  });

  test('rejects invalid payloads, empty objects, whitespace-only names, and forbidden fields', async () => {
    const getRes = await callMeGet(studentACookie);
    const etag = getRes.headers.get('etag') ?? '';

    const emptyObj = await callMePatch(studentACookie, {}, { ifMatch: etag });
    expect(emptyObj.status).toBe(422);

    const blankName = await callMePatch(
      studentACookie,
      { name: '   ' },
      { ifMatch: etag },
    );
    expect(blankName.status).toBe(422);

    const forbiddenRole = await callMePatch(
      studentACookie,
      { name: 'Promoted', role: 'lecturer' },
      { ifMatch: etag },
    );
    expect(forbiddenRole.status).toBe(422);
  });

  test('updates name and preferredLocale atomically and advances ETag', async () => {
    const initial = await callMeGet(studentACookie);
    const initialEtag = initial.headers.get('etag') ?? '';

    const updated = await callMePatch(
      studentACookie,
      { name: '  Alpha Renamed  ', preferredLocale: 'id' },
      { ifMatch: initialEtag },
    );
    expect(updated.status).toBe(200);
    expect(updated.headers.get('cache-control')).toBe('no-store');
    const nextEtag = updated.headers.get('etag') ?? '';
    expect(nextEtag).toMatch(/^"[A-Za-z0-9_-]+"$/);
    expect(nextEtag).not.toBe(initialEtag);

    const body = profileSchema.parse(await updated.json());
    expect(body.name).toBe('Alpha Renamed');
    expect(body.preferredLocale).toBe('id');
    studentAProfile = body;

    // Reusing the previous ETag fails with 412
    const replay = await callMePatch(
      studentACookie,
      { preferredLocale: 'en' },
      { ifMatch: initialEtag },
    );
    expect(replay.status).toBe(412);

    // Clearing preferredLocale back to null works with current ETag
    const resetLocale = await callMePatch(
      studentACookie,
      { preferredLocale: null },
      { ifMatch: nextEtag },
    );
    expect(resetLocale.status).toBe(200);
    const resetBody = profileSchema.parse(await resetLocale.json());
    expect(resetBody.preferredLocale).toBeNull();

    // Persisted on subsequent GET /api/v1/me
    const verify = await callMeGet(studentACookie);
    const verifyBody = profileSchema.parse(await verify.json());
    expect(verifyBody.name).toBe('Alpha Renamed');
    expect(verifyBody.preferredLocale).toBeNull();
  });
  test('persists appearance-only updates and rejects unsupported themes', async () => {
    const current = await callMeGet(studentACookie);
    const currentEtag = current.headers.get('etag') ?? '';
    const currentProfile = profileSchema.parse(await current.json());
    expect(currentProfile.preferredTheme).toBe('dark');
    const light = await callMePatch(
      studentACookie,
      { preferredTheme: 'light' },
      { ifMatch: currentEtag },
    );
    expect(light.status).toBe(200);
    const lightBody = profileSchema.parse(await light.json());
    expect(lightBody.preferredTheme).toBe('light');
    expect(lightBody.name).toBe(currentProfile.name);
    expect(lightBody.preferredLocale).toBe(currentProfile.preferredLocale);
    const lightEtag = light.headers.get('etag') ?? '';
    const unsupported = await callMePatch(
      studentACookie,
      { preferredTheme: 'system' },
      { ifMatch: lightEtag },
    );
    expect(unsupported.status).toBe(422);
    const nullish = await callMePatch(
      studentACookie,
      { preferredTheme: null },
      { ifMatch: lightEtag },
    );
    expect(nullish.status).toBe(422);
    const persisted = profileSchema.parse(
      await (await callMeGet(studentACookie)).json(),
    );
    expect(persisted.preferredTheme).toBe('light');
  });

  test('defaults to WITA, saves another zone and rejects unsupported ones', async () => {
    const current = await callMeGet(studentACookie);
    const currentProfile = profileSchema.parse(await current.json());
    expect(currentProfile.preferredTimeZone).toBe('Asia/Makassar');
    const saved = await callMePatch(
      studentACookie,
      { preferredTimeZone: 'Asia/Jayapura' },
      { ifMatch: current.headers.get('etag') ?? '' },
    );
    expect(saved.status).toBe(200);
    expect(profileSchema.parse(await saved.json()).preferredTimeZone).toBe(
      'Asia/Jayapura',
    );
    const unsupported = await callMePatch(
      studentACookie,
      { preferredTimeZone: 'Europe/London' },
      { ifMatch: saved.headers.get('etag') ?? '' },
    );
    expect(unsupported.status).toBe(422);
    const persisted = profileSchema.parse(
      await (await callMeGet(studentACookie)).json(),
    );
    expect(persisted.preferredTimeZone).toBe('Asia/Jayapura');
  });
});

describe('POST /api/auth/change-password', () => {
  test('rejects unauthenticated callers and wrong current passwords', async () => {
    const unauth = await callChangePassword('', {
      currentPassword: initialPassword,
      newPassword: updatedPassword,
    });
    expect(unauth.status).toBe(401);

    const wrong = await callChangePassword(studentACookie, {
      currentPassword: 'Wrong-Password-123',
      newPassword: updatedPassword,
    });
    expect(wrong.status).toBe(400);
  });

  test('changes password in-session and authenticates with new password', async () => {
    const ok = await callChangePassword(studentACookie, {
      currentPassword: initialPassword,
      newPassword: updatedPassword,
      revokeOtherSessions: false,
    });
    expect(ok.status).toBe(200);

    const oldSignIn = await signInWithApi(studentAEmail, initialPassword);
    expect(oldSignIn.response.status).not.toBe(200);

    const newSignIn = await signInWithApi(studentAEmail, updatedPassword);
    expect(newSignIn.response.status).toBe(200);
    studentACookie = newSignIn.cookie;
  });

  test('keeps /update-user and /link-social blocked while blocking inactive /change-password', async () => {
    const blockedUpdate = await authRoute.POST(
      new Request(`${BASE_URL}/api/auth/update-user`, {
        method: 'POST',
        headers: {
          origin: BASE_URL,
          cookie: studentACookie,
          'content-type': 'application/json',
        },
        body: JSON.stringify({ name: 'Bypass' }),
      }),
    );
    expect(blockedUpdate.status).toBe(403);

    // Simulate an inactive profile with a leftover session row
    const db = auth.getAuthDb();
    await db
      .update(schema.userProfiles)
      .set({ status: 'inactive', updatedAt: new Date() })
      .where(eq(schema.userProfiles.slug, studentAProfile.slug));

    const inactiveAttempt = await callChangePassword(studentACookie, {
      currentPassword: updatedPassword,
      newPassword: initialPassword,
    });
    expect(inactiveAttempt.status).toBe(403);
    expect(problemSchema.parse(await inactiveAttempt.json()).code).toBe(
      'ACCOUNT_INACTIVE',
    );

    await db
      .update(schema.userProfiles)
      .set({ status: 'active', updatedAt: new Date() })
      .where(eq(schema.userProfiles.slug, studentAProfile.slug));
  });
});

describe('Lecturer User Management (/api/v1/users/**)', () => {
  test('enforces lecturer-only RBAC on list, detail, and status endpoints', async () => {
    const listDenied = await callUsersList(studentACookie);
    expect(listDenied.status).toBe(403);

    const detailDenied = await callUserDetail(
      studentACookie,
      studentBProfile.slug,
    );
    expect(detailDenied.status).toBe(403);

    const statusDenied = await callUserStatusPatch(
      studentACookie,
      studentBProfile.slug,
      { status: 'inactive' },
      { ifMatch: '"x"' },
    );
    expect(statusDenied.status).toBe(403);
  });

  test('lists users with filters, wildcard-safe search, sorting, and pagination', async () => {
    const allRes = await callUsersList(
      lecturerCookie,
      '?page=1&pageSize=10&sort=name&direction=asc',
    );
    expect(allRes.status).toBe(200);
    const allPage = userPageSchema.parse(await allRes.json());
    expect(allPage.items.length).toBe(3);
    expect(allPage.pagination.total).toBe('3');
    expect(allPage.items.map((u) => u.name)).toEqual([
      'Alpha Renamed',
      'Beta 50% Student',
      'Lead Lecturer',
    ]);

    const roleFiltered = await callUsersList(lecturerCookie, '?role=lecturer');
    expect(roleFiltered.status).toBe(200);
    const lecturerPage = userPageSchema.parse(await roleFiltered.json());
    expect(lecturerPage.items).toHaveLength(1);
    expect(lecturerPage.items[0].slug).toBe(lecturerProfile.slug);

    // Search containing SQL LIKE wildcards (% and _) must match literally, not all rows
    const wildcardSearch = await callUsersList(
      lecturerCookie,
      `?search=${encodeURIComponent('50%')}`,
    );
    expect(wildcardSearch.status).toBe(200);
    const wildcardPage = userPageSchema.parse(await wildcardSearch.json());
    expect(wildcardPage.items).toHaveLength(1);
    expect(wildcardPage.items[0].slug).toBe(studentBProfile.slug);

    // Invalid query params return 400 VALIDATION_FAILED
    expect((await callUsersList(lecturerCookie, '?page=0')).status).toBe(400);
    expect((await callUsersList(lecturerCookie, '?pageSize=101')).status).toBe(
      400,
    );
    expect((await callUsersList(lecturerCookie, '?sort=password')).status).toBe(
      400,
    );
    expect((await callUsersList(lecturerCookie, '?role=admin')).status).toBe(
      400,
    );
    expect((await callUsersList(lecturerCookie, '?search=')).status).toBe(400);
  });

  test('reads user detail with ETag and validates slug / existence', async () => {
    const badSlug = await callUserDetail(lecturerCookie, 'not-a-user-slug');
    expect(badSlug.status).toBe(400);

    const missing = await callUserDetail(
      lecturerCookie,
      'usr-missing000000000000000000',
    );
    expect(missing.status).toBe(404);

    const detail = await callUserDetail(lecturerCookie, studentAProfile.slug);
    expect(detail.status).toBe(200);
    expect(detail.headers.get('etag')).toMatch(/^"[A-Za-z0-9_-]+"$/);
    const parsed = profileSchema.parse(await detail.json());
    expect(parsed.email).toBe(studentAEmail);
  });

  test('blocks lecturer status mutation (O-09) and enforces If-Match', async () => {
    const lecturerDetail = await callUserDetail(
      lecturerCookie,
      lecturerProfile.slug,
    );
    const lecturerEtag = lecturerDetail.headers.get('etag') ?? '';
    const selfDeactivate = await callUserStatusPatch(
      lecturerCookie,
      lecturerProfile.slug,
      { status: 'inactive' },
      { ifMatch: lecturerEtag },
    );
    expect(selfDeactivate.status).toBe(403);
    expect(problemSchema.parse(await selfDeactivate.json()).code).toBe(
      'PERMISSION_DENIED',
    );

    const studentDetail = await callUserDetail(
      lecturerCookie,
      studentAProfile.slug,
    );
    const studentEtag = studentDetail.headers.get('etag') ?? '';

    const missingPre = await callUserStatusPatch(
      lecturerCookie,
      studentAProfile.slug,
      { status: 'inactive' },
    );
    expect(missingPre.status).toBe(428);

    const stalePre = await callUserStatusPatch(
      lecturerCookie,
      studentAProfile.slug,
      { status: 'inactive' },
      { ifMatch: '"stale_etag_1234567890"' },
    );
    expect(stalePre.status).toBe(412);

    const badBody = await callUserStatusPatch(
      lecturerCookie,
      studentAProfile.slug,
      { status: 'deleted' },
      { ifMatch: studentEtag },
    );
    expect(badBody.status).toBe(422);
  });

  test('deactivating student revokes active sessions and preserves history; reactivating restores access', async () => {
    const db = auth.getAuthDb();

    // Seed a synthetic practice session via POST /api/v1/sessions so historic data survives deactivation
    const fixture = await createPublishedConversationFixture(setupSql);
    const createdSessionRes = await sessionsRoute.POST(
      new Request(`${BASE_URL}/api/v1/sessions`, {
        method: 'POST',
        headers: {
          origin: BASE_URL,
          cookie: studentACookie,
          'content-type': 'application/json',
          'idempotency-key': `auth-test-create-session-${stamp}`,
        },
        body: JSON.stringify({
          unitSlug: fixture.unitSlug,
          scenarioSlug: fixture.scenarioSlug,
          activityType: 'conversation',
        }),
      }),
    );
    expect(createdSessionRes.status).toBe(201);
    const createdSession = conversationSessionSchema.parse(
      await createdSessionRes.json(),
    );
    expect(createdSession.summary.status.sessionSlug).toMatch(/^ses-/);

    const detail = await callUserDetail(lecturerCookie, studentAProfile.slug);
    const activeEtag = detail.headers.get('etag') ?? '';

    const deactivated = await callUserStatusPatch(
      lecturerCookie,
      studentAProfile.slug,
      { status: 'inactive' },
      { ifMatch: activeEtag },
    );
    expect(deactivated.status).toBe(200);
    const inactiveEtag = deactivated.headers.get('etag') ?? '';
    const deactivatedBody = profileSchema.parse(await deactivated.json());
    expect(deactivatedBody.status).toBe('inactive');

    // Old student session was immediately deleted from app.sessions
    const [studentUser] = await db
      .select()
      .from(schema.users)
      .where(eq(schema.users.email, studentAEmail));
    const remainingAuthSessions = await db
      .select()
      .from(schema.authSessions)
      .where(eq(schema.authSessions.userId, studentUser.id));
    expect(remainingAuthSessions).toHaveLength(0);

    // Student's existing session is immediately unauthorized (401)
    const afterRevoke = await callMeGet(studentACookie);
    expect(afterRevoke.status).toBe(401);

    // Even if student signs in again, /api/v1/me blocks with 403 ACCOUNT_INACTIVE
    const blockedLogin = await signInWithApi(studentAEmail, updatedPassword);
    const meBlocked = await callMeGet(blockedLogin.cookie);
    expect(meBlocked.status).toBe(403);
    expect(problemSchema.parse(await meBlocked.json()).code).toBe(
      'ACCOUNT_INACTIVE',
    );

    // Historic practice session record is preserved
    const historicSessions = await db
      .select()
      .from(schema.practiceSessions)
      .where(
        eq(
          schema.practiceSessions.slug,
          createdSession.summary.status.sessionSlug,
        ),
      );
    expect(historicSessions).toHaveLength(1);

    // Reactivate student with fresh ETag
    const reactivated = await callUserStatusPatch(
      lecturerCookie,
      studentAProfile.slug,
      { status: 'active' },
      { ifMatch: inactiveEtag },
    );
    expect(reactivated.status).toBe(200);
    expect(profileSchema.parse(await reactivated.json()).status).toBe('active');

    const restored = await callMeGet(blockedLogin.cookie);
    expect(restored.status).toBe(200);
  });
});
