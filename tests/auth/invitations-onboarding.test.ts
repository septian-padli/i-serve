import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { SQL } from 'bun';
import { createHash, randomBytes } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { assertIsolatedTestDatabase } from '../../scripts/database/guard';
import { runMigrations } from '../../scripts/database/migrate';
import {
  invitationPreviewSchema,
  invitationRegistrationResultSchema,
  problemSchema,
  profileSchema,
  type Profile,
} from '../../src/contracts/dto';
import {
  setMailer,
  type EmailMessage,
  type Mailer,
} from '../../src/infrastructure/email';
import { INVITATION_CONTINUATION_COOKIE } from '../../src/features/invitations/continuation';
import { createPublishedConversationFixture } from '../conversation/helpers/sealed-fixture';
import { createConversationSession } from '../database/helpers';
import { markFixtureAccountVerified } from './support/verified-accounts';

const BASE_URL = 'http://localhost:3000';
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
type PreviewRoute =
  typeof import('../../src/app/api/v1/invitations/preview/route');
type ContextRoute =
  typeof import('../../src/app/api/v1/invitations/context/route');
type RegisterRoute =
  typeof import('../../src/app/api/v1/invitations/register/route');
type AcceptRoute =
  typeof import('../../src/app/api/v1/invitations/accept/route');

const password = 'Correct-Horse-Battery-9';
const stamp = Date.now();

let setupSql: SQL;
let auth: AuthModule;
let schema: SchemaModule;
let bootstrap: BootstrapModule;
let previewRoute: PreviewRoute;
let contextRoute: ContextRoute;
let registerRoute: RegisterRoute;
let acceptRoute: AcceptRoute;

let lecturerEmail = '';
let lecturerProfileId = '';
let lecturerCookie = '';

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

function continuationCookie(response: Response): string {
  const cookie = response.headers
    .getSetCookie()
    .find((value) => value.startsWith(`${INVITATION_CONTINUATION_COOKIE}=`));
  if (!cookie) throw new Error('Preview response did not set a continuation');
  return cookie.split(';', 1)[0];
}

function rawToken(): string {
  return randomBytes(32).toString('base64url');
}

function tokenHash(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

function idempotencyKey(label: string): string {
  return `onboarding-${label}-${crypto.randomUUID()}`;
}

async function signInWithApi(email: string, candidate = password) {
  const response = await auth.getAuth().api.signInEmail({
    body: { email, password: candidate },
    asResponse: true,
  });
  return { response, cookie: cookieHeader(response) };
}

async function signUpStudent(email: string, name: string) {
  const response = await auth.getAuth().api.signUpEmail({
    body: { email, password, name },
    asResponse: true,
  });
  expect(response.status).toBe(200);
  expect(cookieHeader(response)).toBe('');
  await markFixtureAccountVerified(auth.getAuthDb(), email);
  // Registration issues no session until the address is verified.
  const { response: signInResponse, cookie } = await signInWithApi(email);
  expect(signInResponse.status).toBe(200);
  return cookie;
}

async function profileFor(cookie: string): Promise<Profile> {
  const response = await auth
    .getAuth()
    .api.getSession({ headers: new Headers(cookie ? { cookie } : {}) });
  expect(response?.user).toBeTruthy();
  const db = auth.getAuthDb();
  const [profile] = await db
    .select()
    .from(schema.userProfiles)
    .where(eq(schema.userProfiles.authUserId, response?.user?.id ?? ''));
  expect(profile).toBeTruthy();
  return profileSchema.parse({
    slug: profile.slug,
    name: response?.user?.name,
    email: response?.user?.email,
    image: response?.user?.image ?? null,
    role: profile.role,
    status: profile.status,
    preferredLocale: profile.preferredLocale ?? null,
    preferredTheme: profile.preferredTheme,
    createdAt: new Date(profile.createdAt).toISOString(),
    updatedAt: new Date(profile.updatedAt).toISOString(),
  });
}

async function findProfileIdByEmail(email: string): Promise<string> {
  const db = auth.getAuthDb();
  const [profile] = await db
    .select()
    .from(schema.userProfiles)
    .innerJoin(
      schema.users,
      eq(schema.users.id, schema.userProfiles.authUserId),
    )
    .where(eq(schema.users.email, email));
  return profile.user_profiles.id;
}

async function seedInvitation(options: {
  email: string;
  token: string;
  createdAt?: Date;
  expiresAt?: Date;
  revokedAt?: Date | null;
  acceptedAt?: Date | null;
  acceptedBy?: string | null;
}) {
  const db = auth.getAuthDb();
  const [row] = await db
    .insert(schema.lecturerInvitations)
    .values({
      issuedBy: lecturerProfileId,
      acceptedBy: options.acceptedBy ?? null,
      email: options.email,
      tokenHash: tokenHash(options.token),
      createdAt: options.createdAt,
      expiresAt: options.expiresAt ?? new Date(Date.now() + 7 * 86_400_000),
      revokedAt: options.revokedAt ?? null,
      acceptedAt: options.acceptedAt ?? null,
    })
    .returning();
  return row;
}

async function callPreview(token: string) {
  return previewRoute.POST(
    new Request(`${BASE_URL}/api/v1/invitations/preview`, {
      method: 'POST',
      headers: { origin: BASE_URL, 'content-type': 'application/json' },
      body: JSON.stringify({ token }),
    }),
  );
}

async function callContext(cookie: string) {
  return contextRoute.GET(
    new Request(`${BASE_URL}/api/v1/invitations/context`, {
      headers: cookie ? { cookie } : {},
    }),
  );
}

async function callRegister(cookie: string, body: unknown, key: string) {
  return registerRoute.POST(
    new Request(`${BASE_URL}/api/v1/invitations/register`, {
      method: 'POST',
      headers: {
        origin: BASE_URL,
        'content-type': 'application/json',
        'idempotency-key': key,
        ...(cookie ? { cookie } : {}),
      },
      body: JSON.stringify(body),
    }),
  );
}

async function callAccept(cookie: string, key: string, body: unknown = {}) {
  return acceptRoute.POST(
    new Request(`${BASE_URL}/api/v1/invitations/accept`, {
      method: 'POST',
      headers: {
        origin: BASE_URL,
        'content-type': 'application/json',
        'idempotency-key': key,
        ...(cookie ? { cookie } : {}),
      },
      body: JSON.stringify(body),
    }),
  );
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
  previewRoute = await import('../../src/app/api/v1/invitations/preview/route');
  contextRoute = await import('../../src/app/api/v1/invitations/context/route');
  registerRoute =
    await import('../../src/app/api/v1/invitations/register/route');
  acceptRoute = await import('../../src/app/api/v1/invitations/accept/route');

  setMailer(fakeMailer);

  lecturerEmail = `onboarding.lecturer.${stamp}@example.test`;
  await bootstrap.bootstrapFirstLecturer({
    email: lecturerEmail,
    password,
    name: 'Onboarding Lecturer',
  });
  lecturerProfileId = await findProfileIdByEmail(lecturerEmail);
  ({ cookie: lecturerCookie } = await signInWithApi(lecturerEmail));
}, 30_000);

afterAll(async () => {
  setMailer(null);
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

describe('new Lecturer onboarding', () => {
  test('creates an account from a previewed continuation and establishes a session', async () => {
    sentMessages.length = 0;
    const email = `new.onboarding.${stamp}@example.test`;
    const token = rawToken();
    const seeded = await seedInvitation({ email, token });
    const key = idempotencyKey('register');

    const preview = await callPreview(token);
    expect(preview.status).toBe(200);
    const previewBody = invitationPreviewSchema.parse(await preview.json());
    expect(previewBody).toMatchObject({
      status: 'valid',
      email,
      onboarding: 'create',
    });
    expect(JSON.stringify(previewBody)).not.toContain(token);
    const continuation = continuationCookie(preview);

    const context = await callContext(continuation);
    expect(context.status).toBe(200);
    expect(invitationPreviewSchema.parse(await context.json())).toEqual(
      previewBody,
    );

    const registered = await callRegister(
      continuation,
      { name: 'Onboarded Lecturer', password },
      key,
    );
    expect(registered.status).toBe(200);
    const body = invitationRegistrationResultSchema.parse(
      await registered.json(),
    );
    expect(body.sessionEstablished).toBe(true);
    expect(body.profile).toMatchObject({
      email,
      name: 'Onboarded Lecturer',
      role: 'lecturer',
      status: 'active',
    });
    expect(JSON.stringify(body)).not.toContain(token);

    const db = auth.getAuthDb();
    const [consumed] = await db
      .select()
      .from(schema.lecturerInvitations)
      .where(eq(schema.lecturerInvitations.id, seeded.id));
    expect(consumed.acceptedAt).not.toBeNull();
    expect(consumed.pendingSlot).toBe(false);

    const replay = await callRegister(
      continuation,
      { name: 'Onboarded Lecturer', password },
      key,
    );
    expect(replay.status).toBe(200);
    const replayBody = invitationRegistrationResultSchema.parse(
      await replay.json(),
    );
    expect(replayBody.profile.slug).toBe(body.profile.slug);

    const conflict = await callRegister(
      continuation,
      { name: 'Onboarded Lecturer', password },
      idempotencyKey('register-conflict'),
    );
    expect(conflict.status).toBe(409);
    expect(problemSchema.parse(await conflict.json()).code).toBe(
      'IDEMPOTENCY_CONFLICT',
    );

    const signedIn = await signInWithApi(email);
    expect(signedIn.response.status).toBe(200);
    expect((await profileFor(signedIn.cookie)).role).toBe('lecturer');
  });
});

describe('existing Student onboarding', () => {
  test('signs in and resumes the invitation context before accepting', async () => {
    const email = `promotable.onboarding.${stamp}@example.test`;
    await signUpStudent(email, 'Promotable Student');
    const token = rawToken();
    const seeded = await seedInvitation({ email, token });

    const preview = await callPreview(token);
    expect(preview.status).toBe(200);
    expect(invitationPreviewSchema.parse(await preview.json()).onboarding).toBe(
      'sign_in',
    );
    const continuation = continuationCookie(preview);

    const signedIn = await signInWithApi(email);
    expect(signedIn.response.status).toBe(200);

    const context = await callContext(continuation);
    expect(context.status).toBe(200);
    expect(invitationPreviewSchema.parse(await context.json()).email).toBe(
      email,
    );

    const sessionAndContinuation = `${signedIn.cookie}; ${continuation}`;
    const key = idempotencyKey('promote');
    const accepted = await callAccept(sessionAndContinuation, key);
    expect(accepted.status).toBe(200);
    const profile = profileSchema.parse(await accepted.json());
    expect(profile.role).toBe('lecturer');

    const db = auth.getAuthDb();
    const [row] = await db
      .select()
      .from(schema.lecturerInvitations)
      .where(eq(schema.lecturerInvitations.id, seeded.id));
    expect(row.acceptedAt).not.toBeNull();
    expect(row.pendingSlot).toBe(false);

    const [authUser] = await db
      .select()
      .from(schema.users)
      .where(eq(schema.users.email, email));
    expect(authUser.emailVerified).toBe(true);
    const profiles = await db
      .select()
      .from(schema.userProfiles)
      .where(eq(schema.userProfiles.authUserId, authUser.id));
    expect(profiles).toHaveLength(1);
    expect(profiles[0]?.role).toBe('lecturer');

    const replay = await callAccept(sessionAndContinuation, key);
    expect(replay.status).toBe(200);
    expect(profileSchema.parse(await replay.json()).slug).toBe(profile.slug);

    const conflict = await callAccept(
      sessionAndContinuation,
      idempotencyKey('promote-conflict'),
    );
    expect(conflict.status).toBe(409);
    expect(problemSchema.parse(await conflict.json()).code).toBe(
      'IDEMPOTENCY_CONFLICT',
    );
  });

  test('rejects a Student who gained practice history after the invitation', async () => {
    const email = `history.onboarding.${stamp}@example.test`;
    await signUpStudent(email, 'History Student');
    const token = rawToken();
    await seedInvitation({ email, token });
    const profileId = await findProfileIdByEmail(email);

    const fixture = await createPublishedConversationFixture(setupSql);
    await createConversationSession(setupSql, {
      studentId: profileId,
      unitVersionId: fixture.unitVersionId,
      scenarioVersionId: fixture.scenarioVersionId,
      activityConfigurationVersionId: fixture.configurationVersionId,
      aiConfigurationVersionId: fixture.aiConfigurationVersionId,
    });

    const signedIn = await signInWithApi(email);
    const accepted = await callAccept(
      signedIn.cookie,
      idempotencyKey('history'),
      { token },
    );
    expect(accepted.status).toBe(409);
    expect(problemSchema.parse(await accepted.json()).code).toBe(
      'INVITATION_INVALID',
    );

    const db = auth.getAuthDb();
    const [row] = await db
      .select()
      .from(schema.userProfiles)
      .where(eq(schema.userProfiles.id, profileId));
    expect(row.role).toBe('student');
  });

  test('rejects a disabled invitee in the guard before acceptance', async () => {
    const email = `disabled.onboarding.${stamp}@example.test`;
    await signUpStudent(email, 'Disabled Student');
    const token = rawToken();
    const seeded = await seedInvitation({ email, token });

    const db = auth.getAuthDb();
    await db
      .update(schema.userProfiles)
      .set({ status: 'inactive' })
      .where(eq(schema.userProfiles.id, await findProfileIdByEmail(email)));

    const signedIn = await signInWithApi(email);
    const accepted = await callAccept(
      signedIn.cookie,
      idempotencyKey('disabled'),
      { token },
    );
    expect(accepted.status).toBe(403);
    expect(problemSchema.parse(await accepted.json()).code).toBe(
      'ACCOUNT_INACTIVE',
    );

    const [row] = await db
      .select()
      .from(schema.lecturerInvitations)
      .where(eq(schema.lecturerInvitations.id, seeded.id));
    expect(row.acceptedAt).toBeNull();
  });

  test('rejects a signed-in account that does not match the invitation email', async () => {
    const email = `mismatch.onboarding.${stamp}@example.test`;
    const otherEmail = `other.onboarding.${stamp}@example.test`;
    await signUpStudent(otherEmail, 'Other Student');
    const token = rawToken();
    const seeded = await seedInvitation({ email, token });

    const signedIn = await signInWithApi(otherEmail);
    const accepted = await callAccept(
      signedIn.cookie,
      idempotencyKey('mismatch'),
      { token },
    );
    expect(accepted.status).toBe(403);
    expect(problemSchema.parse(await accepted.json()).code).toBe(
      'PERMISSION_DENIED',
    );

    const db = auth.getAuthDb();
    const [row] = await db
      .select()
      .from(schema.lecturerInvitations)
      .where(eq(schema.lecturerInvitations.id, seeded.id));
    expect(row.acceptedAt).toBeNull();
  });

  test('rejects an active Lecturer invitee', async () => {
    const token = rawToken();
    const seeded = await seedInvitation({
      email: lecturerEmail,
      token,
    });

    const accepted = await callAccept(
      lecturerCookie,
      idempotencyKey('active-lecturer'),
      { token },
    );
    expect(accepted.status).toBe(409);
    expect(problemSchema.parse(await accepted.json()).code).toBe(
      'INVITATION_INVALID',
    );

    const db = auth.getAuthDb();
    const [row] = await db
      .select()
      .from(schema.lecturerInvitations)
      .where(eq(schema.lecturerInvitations.id, seeded.id));
    expect(row.acceptedAt).toBeNull();
  });
});
