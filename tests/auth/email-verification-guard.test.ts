import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { SQL } from 'bun';
import { createHash, randomBytes } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import { eq } from 'drizzle-orm';
import { assertIsolatedTestDatabase } from '../../scripts/database/guard';
import { runMigrations } from '../../scripts/database/migrate';
import {
  invitationPreviewSchema,
  invitationRegistrationResultSchema,
  problemSchema,
  profileSchema,
} from '../../src/contracts/dto';
import { INVITATION_CONTINUATION_COOKIE } from '../../src/features/invitations/continuation';
import {
  setMailer,
  type EmailMessage,
  type Mailer,
} from '../../src/infrastructure/email';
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
type BootstrapModule =
  typeof import('../../src/features/identity/lecturer-bootstrap');
type AuthRoute = typeof import('../../src/app/api/auth/[...all]/route');
type MeRoute = typeof import('../../src/app/api/v1/me/route');
type SessionsRoute = typeof import('../../src/app/api/v1/sessions/route');
type PreviewRoute =
  typeof import('../../src/app/api/v1/invitations/preview/route');
type RegisterRoute =
  typeof import('../../src/app/api/v1/invitations/register/route');
type AcceptRoute =
  typeof import('../../src/app/api/v1/invitations/accept/route');
type UpgradeModule = typeof import('../../src/realtime/upgrade-auth');

let setupSql: SQL;
let auth: AuthModule;
let schema: SchemaModule;
let bootstrap: BootstrapModule;
let authRoute: AuthRoute;
let meRoute: MeRoute;
let sessionsRoute: SessionsRoute;
let previewRoute: PreviewRoute;
let registerRoute: RegisterRoute;
let acceptRoute: AcceptRoute;
let upgrade: UpgradeModule;

const sentMessages: EmailMessage[] = [];
const fakeMailer: Mailer = {
  async send(message) {
    sentMessages.push(message);
  },
};

let lecturerEmail = '';
let lecturerProfileId = '';
let lecturerCookie = '';

function cookieHeader(response: Response): string {
  return response.headers
    .getSetCookie()
    .map((value) => value.split(';', 1)[0])
    .filter(Boolean)
    .join('; ');
}

function continuationCookie(response: Response): string {
  const cookie = response.headers
    .getSetCookie()
    .find((value) => value.startsWith(`${INVITATION_CONTINUATION_COOKIE}=`));
  if (!cookie) throw new Error('Preview response set no continuation cookie');
  return cookie.split(';', 1)[0]!;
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

async function signUpStudent(email: string, name: string) {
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
  const cookie = cookieHeader(response);
  expect(cookie).not.toBe('');
  return cookie;
}

async function createVerifiedStudent(email: string, name: string) {
  await signUpStudent(email, name);
  await markFixtureAccountVerified(auth.getAuthDb(), email);
  return signIn(email);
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

async function callMe(cookie: string) {
  return meRoute.GET(
    new Request(`${BASE_URL}/api/v1/me`, {
      headers: cookie ? { cookie } : {},
    }),
  );
}

function tokenHash(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

async function seedInvitation(email: string) {
  const token = randomBytes(32).toString('base64url');
  const [row] = await auth
    .getAuthDb()
    .insert(schema.lecturerInvitations)
    .values({
      issuedBy: lecturerProfileId,
      email,
      tokenHash: tokenHash(token),
      expiresAt: new Date(Date.now() + 7 * 86_400_000),
    })
    .returning();
  if (!row) throw new Error('Invitation insert returned no row');
  return { token, row };
}

function upgradeMessage(cookie: string): IncomingMessage {
  return {
    url: `/ws/v1/conversation/ses-${'a'.repeat(24)}`,
    headers: {
      origin: BASE_URL,
      cookie,
      'sec-websocket-protocol': upgrade.CONVERSATION_WS_SUBPROTOCOL,
    },
  } as unknown as IncomingMessage;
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
  bootstrap = await import('../../src/features/identity/lecturer-bootstrap');
  authRoute = await import('../../src/app/api/auth/[...all]/route');
  meRoute = await import('../../src/app/api/v1/me/route');
  sessionsRoute = await import('../../src/app/api/v1/sessions/route');
  previewRoute = await import('../../src/app/api/v1/invitations/preview/route');
  registerRoute =
    await import('../../src/app/api/v1/invitations/register/route');
  acceptRoute = await import('../../src/app/api/v1/invitations/accept/route');
  upgrade = await import('../../src/realtime/upgrade-auth');
  setMailer(fakeMailer);
  lecturerEmail = `guard.lecturer.${Date.now()}@example.test`;
  await bootstrap.bootstrapFirstLecturer({
    email: lecturerEmail,
    password,
    name: 'Guard Lecturer',
  });
  lecturerProfileId = (await profileByEmail(lecturerEmail)).id;
  lecturerCookie = await signIn(lecturerEmail);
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

describe('unverified session guard', () => {
  test('allows reading the profile but blocks every protected path', async () => {
    const email = `guard.unverified.${Date.now()}@example.test`;
    const cookie = await createVerifiedStudent(email, 'Guard Student');
    const db = auth.getAuthDb();
    await db
      .update(schema.users)
      .set({ emailVerified: false, updatedAt: new Date() })
      .where(eq(schema.users.email, email));

    const me = await callMe(cookie);
    expect(me.status).toBe(200);
    const meProfile = profileSchema.parse(await me.json());
    expect(meProfile.email).toBe(email);
    expect(meProfile.role).toBe('student');
    expect(meProfile.status).toBe('active');

    const patch = await meRoute.PATCH(
      new Request(`${BASE_URL}/api/v1/me`, {
        method: 'PATCH',
        headers: {
          origin: BASE_URL,
          'content-type': 'application/json',
          cookie,
        },
        body: JSON.stringify({ name: 'Renamed Student' }),
      }),
    );
    expect(patch.status).toBe(403);
    expect(problemSchema.parse(await patch.json()).code).toBe(
      'EMAIL_NOT_VERIFIED',
    );

    const sessionCreate = await sessionsRoute.POST(
      new Request(`${BASE_URL}/api/v1/sessions`, {
        method: 'POST',
        headers: {
          origin: BASE_URL,
          'content-type': 'application/json',
          cookie,
        },
        body: JSON.stringify({ activityType: 'conversation' }),
      }),
    );
    expect(sessionCreate.status).toBe(403);
    expect(problemSchema.parse(await sessionCreate.json()).code).toBe(
      'EMAIL_NOT_VERIFIED',
    );

    const upgradeResult = await upgrade.authorizeConversationUpgrade(
      db,
      upgradeMessage(cookie),
      { allowedOrigins: new Set([BASE_URL]) },
    );
    expect(upgradeResult.ok).toBe(false);
    if (upgradeResult.ok) throw new Error('Upgrade unexpectedly authorized');
    expect(upgradeResult.status).toBe(403);
    expect(upgradeResult.message).toBe('Email address is not verified');

    const changePassword = await callAuth('/change-password', 'POST', {
      cookie,
      body: {
        currentPassword: password,
        newPassword: 'Next-Correct-Horse-Battery-9',
      },
    });
    expect(changePassword.status).toBe(403);
    expect(problemSchema.parse(await changePassword.json()).code).toBe(
      'EMAIL_NOT_VERIFIED',
    );

    await markFixtureAccountVerified(db, email);
    const nextCookie = await signIn(email);
    const restored = await callMe(nextCookie);
    expect(restored.status).toBe(200);
    const restoredProfile = profileSchema.parse(await restored.json());
    expect(restoredProfile.role).toBe('student');
    expect(restoredProfile.status).toBe('active');
  });
});

describe('verified and disabled accounts', () => {
  test('a verified account is unaffected and sign-in sends no verification mail', async () => {
    const email = `guard.verified.${Date.now()}@example.test`;
    await signUpStudent(email, 'Verified Student');
    await markFixtureAccountVerified(auth.getAuthDb(), email);
    sentMessages.length = 0;

    const cookie = await signIn(email);
    expect(sentMessages).toHaveLength(0);
    const me = await callMe(cookie);
    expect(me.status).toBe(200);
    expect(profileSchema.parse(await me.json()).role).toBe('student');
  });

  test('an inactive profile reports ACCOUNT_INACTIVE before EMAIL_NOT_VERIFIED', async () => {
    const email = `guard.inactive.${Date.now()}@example.test`;
    const cookie = await createVerifiedStudent(email, 'Inactive Student');
    const profile = await profileByEmail(email);
    await auth
      .getAuthDb()
      .update(schema.userProfiles)
      .set({ status: 'inactive', updatedAt: new Date() })
      .where(eq(schema.userProfiles.id, profile.id));
    expect((await userByEmail(email)).emailVerified).toBe(true);

    const me = await callMe(cookie);
    expect(me.status).toBe(403);
    const problem = problemSchema.parse(await me.json());
    expect(problem.code).toBe('ACCOUNT_INACTIVE');
    expect(problem.code).not.toBe('EMAIL_NOT_VERIFIED');
  });
});

describe('lecturer invitation compatibility', () => {
  test('bootstrap provisions a verified Lecturer that can sign in', async () => {
    const user = await userByEmail(lecturerEmail);
    expect(user.emailVerified).toBe(true);
    expect(lecturerCookie).not.toBe('');
    const me = await callMe(lecturerCookie);
    expect(me.status).toBe(200);
    const profile = profileSchema.parse(await me.json());
    expect(profile.role).toBe('lecturer');
    expect(profile.email).toBe(lecturerEmail);
  });

  test('invited Lecturer registration provisions a verified account', async () => {
    const email = `guard.invited.${Date.now()}@example.test`;
    const { token, row } = await seedInvitation(email);

    const preview = await previewRoute.POST(
      new Request(`${BASE_URL}/api/v1/invitations/preview`, {
        method: 'POST',
        headers: { origin: BASE_URL, 'content-type': 'application/json' },
        body: JSON.stringify({ token }),
      }),
    );
    expect(preview.status).toBe(200);
    expect(invitationPreviewSchema.parse(await preview.json()).onboarding).toBe(
      'create',
    );
    const continuation = continuationCookie(preview);

    const registered = await registerRoute.POST(
      new Request(`${BASE_URL}/api/v1/invitations/register`, {
        method: 'POST',
        headers: {
          origin: BASE_URL,
          'content-type': 'application/json',
          'idempotency-key': `guard-register-${crypto.randomUUID()}`,
          cookie: continuation,
        },
        body: JSON.stringify({ name: 'Invited Lecturer', password }),
      }),
    );
    expect(registered.status).toBe(200);
    const result = invitationRegistrationResultSchema.parse(
      await registered.json(),
    );
    expect(result.profile.role).toBe('lecturer');
    expect(result.profile.email).toBe(email);
    expect(result.sessionEstablished).toBe(true);
    expect((await userByEmail(email)).emailVerified).toBe(true);
    expect((await signIn(email)).length).toBeGreaterThan(0);

    const [consumed] = await auth
      .getAuthDb()
      .select()
      .from(schema.lecturerInvitations)
      .where(eq(schema.lecturerInvitations.id, row.id));
    expect(consumed?.acceptedAt).not.toBeNull();
  });

  test('public registration ignores a forged role and invitation token', async () => {
    const email = `guard.forged.${Date.now()}@example.test`;
    const { token, row } = await seedInvitation(email);

    const response = await callAuth('/sign-up/email', 'POST', {
      body: {
        name: 'Forged Lecturer',
        email,
        password,
        role: 'lecturer',
        token,
      },
    });
    expect(response.status).toBe(200);
    expect(response.headers.getSetCookie()).toHaveLength(0);
    await markFixtureAccountVerified(auth.getAuthDb(), email);

    const cookie = await signIn(email);
    const me = await callMe(cookie);
    expect(me.status).toBe(200);
    expect(profileSchema.parse(await me.json()).role).toBe('student');
    const [untouched] = await auth
      .getAuthDb()
      .select()
      .from(schema.lecturerInvitations)
      .where(eq(schema.lecturerInvitations.id, row.id));
    expect(untouched?.acceptedAt).toBeNull();
    expect(untouched?.revokedAt).toBeNull();
  });

  test('a verified Student is promoted by accepting an invitation', async () => {
    const email = `guard.promote.${Date.now()}@example.test`;
    const cookie = await createVerifiedStudent(email, 'Promoted Student');
    const { token } = await seedInvitation(email);

    const accepted = await acceptRoute.POST(
      new Request(`${BASE_URL}/api/v1/invitations/accept`, {
        method: 'POST',
        headers: {
          origin: BASE_URL,
          'content-type': 'application/json',
          'idempotency-key': `guard-accept-${crypto.randomUUID()}`,
          cookie,
        },
        body: JSON.stringify({ token }),
      }),
    );
    expect(accepted.status).toBe(200);
    const profile = profileSchema.parse(await accepted.json());
    expect(profile.role).toBe('lecturer');
    expect(profile.email).toBe(email);
    expect((await userByEmail(email)).emailVerified).toBe(true);
    expect((await signIn(email)).length).toBeGreaterThan(0);
  });
});
