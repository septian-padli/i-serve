import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { SQL } from 'bun';
import { createHash, randomBytes } from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import { assertIsolatedTestDatabase } from '../../scripts/database/guard';
import { runMigrations } from '../../scripts/database/migrate';
import {
  invitationPageSchema,
  invitationPreviewSchema,
  invitationRegistrationResultSchema,
  invitationSchema,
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
type MeRoute = typeof import('../../src/app/api/v1/me/route');
type InvitationsRoute = typeof import('../../src/app/api/v1/invitations/route');
type PreviewRoute =
  typeof import('../../src/app/api/v1/invitations/preview/route');
type ContextRoute =
  typeof import('../../src/app/api/v1/invitations/context/route');
type RegisterRoute =
  typeof import('../../src/app/api/v1/invitations/register/route');
type AcceptRoute =
  typeof import('../../src/app/api/v1/invitations/accept/route');
type RevokeRoute =
  typeof import('../../src/app/api/v1/invitations/[invitationId]/revoke/route');
type AuthRoute = typeof import('../../src/app/api/auth/[...all]/route');

let setupSql: SQL;
let auth: AuthModule;
let schema: SchemaModule;
let bootstrap: BootstrapModule;
let meRoute: MeRoute;
let invitationsRoute: InvitationsRoute;
let previewRoute: PreviewRoute;
let contextRoute: ContextRoute;
let registerRoute: RegisterRoute;
let acceptRoute: AcceptRoute;
let revokeRoute: RevokeRoute;
let authRoute: AuthRoute;

const initialPassword = 'Correct-Horse-Battery-9';
const stamp = Date.now();
const lecturerEmail = `lecturer.invites.${stamp}@example.test`;
const studentAcceptEmail = `student.accept.${stamp}@example.test`;
const studentRbacEmail = `student.rbac.${stamp}@example.test`;
const otherLecturerEmail = `lecturer.other.${stamp}@example.test`;

const IDEMPOTENCY_KEY = `invitation-accept-key-${stamp}`;
const UNKNOWN_INVITATION_ID = '0193a5b0-1234-7abc-8def-0123456789ab';

let lecturerCookie = '';
let studentAcceptCookie = '';
let studentRbacCookie = '';
let otherLecturerCookie = '';
let studentAcceptProfile: Profile;
let studentRbacProfile: Profile;
let lecturerProfileId = '';
let studentAcceptProfileId = '';
let studentRbacProfileId = '';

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

async function profileFor(cookie: string): Promise<Profile> {
  const response = await callMeGet(cookie);
  expect(response.status).toBe(200);
  return profileSchema.parse(await response.json());
}

async function callInvitationsGet(cookie: string, query = '') {
  return invitationsRoute.GET(
    new Request(`${BASE_URL}/api/v1/invitations${query}`, {
      headers: cookie ? { cookie } : {},
    }),
  );
}

async function callInvitationsCreate(
  cookie: string,
  body: unknown,
  init: { origin?: string; rawBody?: string } = {},
) {
  return invitationsRoute.POST(
    new Request(`${BASE_URL}/api/v1/invitations`, {
      method: 'POST',
      headers: {
        origin: init.origin ?? BASE_URL,
        'content-type': 'application/json',
        ...(cookie ? { cookie } : {}),
      },
      body: init.rawBody ?? JSON.stringify(body),
    }),
  );
}

async function callPreview(body: unknown, init: { rawBody?: string } = {}) {
  return previewRoute.POST(
    new Request(`${BASE_URL}/api/v1/invitations/preview`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: init.rawBody ?? JSON.stringify(body),
    }),
  );
}

async function callAccept(
  cookie: string,
  body: unknown,
  init: {
    idempotencyKey?: string | null;
    origin?: string;
    rawBody?: string;
  } = {},
) {
  const headers: Record<string, string> = {
    origin: init.origin ?? BASE_URL,
    'content-type': 'application/json',
    ...(cookie ? { cookie } : {}),
  };
  if (init.idempotencyKey !== null) {
    headers['idempotency-key'] = init.idempotencyKey ?? IDEMPOTENCY_KEY;
  }
  return acceptRoute.POST(
    new Request(`${BASE_URL}/api/v1/invitations/accept`, {
      method: 'POST',
      headers,
      body: init.rawBody ?? JSON.stringify(body),
    }),
  );
}

async function callRevoke(cookie: string, invitationId: string) {
  return revokeRoute.POST(
    new Request(`${BASE_URL}/api/v1/invitations/${invitationId}/revoke`, {
      method: 'POST',
      headers: {
        origin: BASE_URL,
        'content-type': 'application/json',
        ...(cookie ? { cookie } : {}),
      },
    }),
    { params: Promise.resolve({ invitationId }) },
  );
}

function createRawToken(): string {
  return randomBytes(32).toString('base64url');
}

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

function continuationCookieValue(response: Response): string {
  const cookie = response.headers
    .getSetCookie()
    .find((value) => value.startsWith(`${INVITATION_CONTINUATION_COOKIE}=`));
  if (!cookie) throw new Error('Preview response did not set a continuation');
  return cookie.split(';', 1)[0];
}

async function callContextGet(cookie: string) {
  return contextRoute.GET(
    new Request(`${BASE_URL}/api/v1/invitations/context`, {
      headers: cookie ? { cookie } : {},
    }),
  );
}

async function callContextDelete(cookie: string) {
  return contextRoute.DELETE(
    new Request(`${BASE_URL}/api/v1/invitations/context`, {
      method: 'DELETE',
      headers: cookie ? { cookie } : {},
    }),
  );
}

async function callRegister(
  cookie: string,
  body: unknown,
  idempotencyKey: string,
) {
  return registerRoute.POST(
    new Request(`${BASE_URL}/api/v1/invitations/register`, {
      method: 'POST',
      headers: {
        origin: BASE_URL,
        'content-type': 'application/json',
        'idempotency-key': idempotencyKey,
        ...(cookie ? { cookie } : {}),
      },
      body: JSON.stringify(body),
    }),
  );
}

async function callAuthSignUp(body: unknown) {
  return authRoute.POST(
    new Request(`${BASE_URL}/api/auth/sign-up/email`, {
      method: 'POST',
      headers: {
        origin: BASE_URL,
        'content-type': 'application/json',
      },
      body: JSON.stringify(body),
    }),
  );
}

async function findProfileIdByEmail(email: string): Promise<string> {
  const db = auth.getAuthDb();
  const [user] = await db
    .select()
    .from(schema.users)
    .where(eq(schema.users.email, email));
  const [profile] = await db
    .select()
    .from(schema.userProfiles)
    .where(eq(schema.userProfiles.authUserId, user.id));
  return profile.id;
}

async function seedInvitation(options: {
  email: string;
  token: string;
  issuedBy?: string;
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
      issuedBy: options.issuedBy ?? lecturerProfileId,
      acceptedBy: options.acceptedBy ?? null,
      email: options.email,
      tokenHash: hashToken(options.token),
      createdAt: options.createdAt,
      expiresAt: options.expiresAt ?? new Date(Date.now() + 7 * 86_400_000),
      revokedAt: options.revokedAt ?? null,
      acceptedAt: options.acceptedAt ?? null,
    })
    .returning();
  return row;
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
  meRoute = await import('../../src/app/api/v1/me/route');
  invitationsRoute = await import('../../src/app/api/v1/invitations/route');
  previewRoute = await import('../../src/app/api/v1/invitations/preview/route');
  contextRoute = await import('../../src/app/api/v1/invitations/context/route');
  registerRoute =
    await import('../../src/app/api/v1/invitations/register/route');
  acceptRoute = await import('../../src/app/api/v1/invitations/accept/route');
  revokeRoute =
    await import('../../src/app/api/v1/invitations/[invitationId]/revoke/route');
  authRoute = await import('../../src/app/api/auth/[...all]/route');

  setMailer(fakeMailer);

  await bootstrap.bootstrapFirstLecturer({
    email: lecturerEmail,
    password: initialPassword,
    name: 'Inviting Lecturer',
  });
  ({ cookie: lecturerCookie } = await signInWithApi(
    lecturerEmail,
    initialPassword,
  ));

  studentAcceptCookie = await signUpStudent(
    studentAcceptEmail,
    'Accepting Student',
  );
  studentAcceptProfile = await profileFor(studentAcceptCookie);
  expect(studentAcceptProfile.role).toBe('student');

  studentRbacCookie = await signUpStudent(studentRbacEmail, 'Rbac Student');
  studentRbacProfile = await profileFor(studentRbacCookie);
  expect(studentRbacProfile.role).toBe('student');

  otherLecturerCookie = await signUpStudent(
    otherLecturerEmail,
    'Other Lecturer',
  );

  lecturerProfileId = await findProfileIdByEmail(lecturerEmail);
  studentAcceptProfileId = await findProfileIdByEmail(studentAcceptEmail);
  studentRbacProfileId = await findProfileIdByEmail(studentRbacEmail);

  // Tests need a second active Lecturer to prove invitations stay hidden from
  // non-issuers. Bootstrap only provisions the first one, so promote directly.
  const db = auth.getAuthDb();
  const otherProfileId = await findProfileIdByEmail(otherLecturerEmail);
  await db
    .update(schema.userProfiles)
    .set({ role: 'lecturer', updatedAt: new Date() })
    .where(eq(schema.userProfiles.id, otherProfileId));
  const otherProfile = await profileFor(otherLecturerCookie);
  expect(otherProfile.role).toBe('lecturer');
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

describe('GET /api/v1/invitations', () => {
  test('rejects unauthenticated and non-lecturer callers', async () => {
    const unauthenticated = await callInvitationsGet('');
    expect(unauthenticated.status).toBe(401);
    expect(problemSchema.parse(await unauthenticated.json()).code).toBe(
      'UNAUTHENTICATED',
    );

    const forbidden = await callInvitationsGet(studentRbacCookie);
    expect(forbidden.status).toBe(403);
    expect(problemSchema.parse(await forbidden.json()).code).toBe(
      'PERMISSION_DENIED',
    );
  });

  test('lists invitations for the authenticated lecturer', async () => {
    const token = createRawToken();
    const seeded = await seedInvitation({
      email: `listed.${stamp}@example.test`,
      token,
    });

    const response = await callInvitationsGet(
      lecturerCookie,
      '?page=1&pageSize=10&sort=createdAt&direction=desc',
    );
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');

    const page = invitationPageSchema.parse(await response.json());
    expect(page.items.some((item) => item.invitationId === seeded.id)).toBe(
      true,
    );
  });
});

describe('POST /api/v1/invitations', () => {
  test('rejects unauthenticated, non-lecturer, malformed and invalid payloads', async () => {
    const unauthenticated = await callInvitationsCreate('', {
      email: `unauth.${stamp}@example.test`,
    });
    expect(unauthenticated.status).toBe(401);

    const forbidden = await callInvitationsCreate(studentRbacCookie, {
      email: `forbidden.${stamp}@example.test`,
    });
    expect(forbidden.status).toBe(403);

    const malformed = await callInvitationsCreate(lecturerCookie, null, {
      rawBody: '{"email":',
    });
    expect(malformed.status).toBe(400);
    expect(problemSchema.parse(await malformed.json()).code).toBe(
      'VALIDATION_FAILED',
    );

    const badEmail = await callInvitationsCreate(lecturerCookie, {
      email: 'not-an-email',
    });
    expect(badEmail.status).toBe(422);

    const extraField = await callInvitationsCreate(lecturerCookie, {
      email: `extra.${stamp}@example.test`,
      role: 'lecturer',
    });
    expect(extraField.status).toBe(422);
  });

  test('creates a pending invitation and delivers the token only by email', async () => {
    sentMessages.length = 0;
    const email = `created.${stamp}@example.test`;

    const response = await callInvitationsCreate(lecturerCookie, { email });
    expect(response.status).toBe(201);
    expect(response.headers.get('cache-control')).toBe('no-store');

    const body = (await response.json()) as Record<string, unknown>;
    expect(body.token).toBeUndefined();
    const invitation = invitationSchema.parse(body);
    expect(invitation.email).toBe(email);
    expect(invitation.status).toBe('pending');
    expect(invitation.acceptedAt).toBeNull();
    expect(invitation.revokedAt).toBeNull();

    expect(sentMessages).toHaveLength(1);
    expect(sentMessages[0]?.to).toBe(email);
    expect(sentMessages[0]?.text.length).toBeGreaterThan(0);

    const db = auth.getAuthDb();
    const rows = await db
      .select()
      .from(schema.lecturerInvitations)
      .where(eq(schema.lecturerInvitations.email, email));
    expect(rows).toHaveLength(1);
    expect(rows[0]?.tokenHash).not.toContain('=');
  });

  test('fails closed with 503 when email delivery fails', async () => {
    const email = `undeliverable.${stamp}@example.test`;
    setMailer({
      async send() {
        throw new Error('smtp unavailable');
      },
    });

    try {
      const response = await callInvitationsCreate(lecturerCookie, { email });
      expect(response.status).toBe(503);
      expect(problemSchema.parse(await response.json()).code).toBe(
        'TECHNICAL_FAILURE',
      );

      const db = auth.getAuthDb();
      const rows = await db
        .select()
        .from(schema.lecturerInvitations)
        .where(eq(schema.lecturerInvitations.email, email));
      expect(rows).toHaveLength(0);
    } finally {
      setMailer(fakeMailer);
    }
  });
});

describe('POST /api/v1/invitations/preview', () => {
  test('is public and reports a valid pending token', async () => {
    const token = createRawToken();
    await seedInvitation({
      email: `preview.${stamp}@example.test`,
      token,
    });

    const response = await callPreview({ token });
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    const preview = invitationPreviewSchema.parse(await response.json());
    expect(preview.status).toBe('valid');
  });

  test('returns 404 for an unknown token and rejects malformed input', async () => {
    const unknown = await callPreview({ token: createRawToken() });
    expect(unknown.status).toBe(404);
    expect(problemSchema.parse(await unknown.json()).code).toBe(
      'RESOURCE_NOT_FOUND',
    );

    const shortToken = await callPreview({ token: 'too-short' });
    expect(shortToken.status).toBe(422);

    const malformed = await callPreview(null, { rawBody: 'not json' });
    expect(malformed.status).toBe(400);
  });
});

describe('POST /api/v1/invitations/accept', () => {
  test('requires authentication and an Idempotency-Key header', async () => {
    const token = createRawToken();
    await seedInvitation({ email: studentAcceptEmail, token });

    const unauthenticated = await callAccept('', { token });
    expect(unauthenticated.status).toBe(401);

    const missingKey = await callAccept(
      studentAcceptCookie,
      { token },
      {
        idempotencyKey: null,
      },
    );
    expect(missingKey.status).toBe(400);
    expect(problemSchema.parse(await missingKey.json()).code).toBe(
      'VALIDATION_FAILED',
    );

    const shortKey = await callAccept(
      studentAcceptCookie,
      { token },
      {
        idempotencyKey: 'short',
      },
    );
    expect(shortKey.status).toBe(400);
  });

  test('consumes the invitation, promotes the student and verifies the email', async () => {
    const token = createRawToken();
    const seeded = await seedInvitation({
      email: studentAcceptEmail,
      token,
    });

    const response = await callAccept(studentAcceptCookie, { token });
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');

    const profile = profileSchema.parse(await response.json());
    expect(profile.email).toBe(studentAcceptEmail);
    expect(profile.role).toBe('lecturer');

    const db = auth.getAuthDb();
    const [user] = await db
      .select()
      .from(schema.users)
      .where(eq(schema.users.email, studentAcceptEmail));
    expect(user.emailVerified).toBe(true);

    const [consumed] = await db
      .select()
      .from(schema.lecturerInvitations)
      .where(eq(schema.lecturerInvitations.id, seeded.id));
    expect(consumed.acceptedAt).not.toBeNull();
    expect(consumed.acceptedBy).toBe(studentAcceptProfileId);

    // Exact replay of the same token + key returns the authoritative profile.
    const replay = await callAccept(studentAcceptCookie, { token });
    expect(replay.status).toBe(200);
    const replayProfile = profileSchema.parse(await replay.json());
    expect(replayProfile.slug).toBe(profile.slug);
  });
});

describe('POST /api/v1/invitations/{invitationId}/revoke', () => {
  test('rejects unauthenticated and non-lecturer callers', async () => {
    const token = createRawToken();
    const seeded = await seedInvitation({
      email: `revoke.rbac.${stamp}@example.test`,
      token,
    });

    const unauthenticated = await callRevoke('', seeded.id);
    expect(unauthenticated.status).toBe(401);

    const forbidden = await callRevoke(studentRbacCookie, seeded.id);
    expect(forbidden.status).toBe(403);
  });

  test('revokes a pending invitation for its issuer', async () => {
    const token = createRawToken();
    const seeded = await seedInvitation({
      email: `revoke.ok.${stamp}@example.test`,
      token,
    });

    const response = await callRevoke(lecturerCookie, seeded.id);
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');

    const invitation = invitationSchema.parse(await response.json());
    expect(invitation.invitationId).toBe(seeded.id);
    expect(invitation.status).toBe('revoked');
    expect(invitation.revokedAt).not.toBeNull();
  });

  test('hides invitations issued by another lecturer', async () => {
    const token = createRawToken();
    const seeded = await seedInvitation({
      email: `revoke.other.${stamp}@example.test`,
      token,
    });

    const response = await callRevoke(otherLecturerCookie, seeded.id);
    expect(response.status).toBe(404);
    expect(problemSchema.parse(await response.json()).code).toBe(
      'RESOURCE_NOT_FOUND',
    );

    const db = auth.getAuthDb();
    const [row] = await db
      .select()
      .from(schema.lecturerInvitations)
      .where(eq(schema.lecturerInvitations.id, seeded.id));
    expect(row.revokedAt).toBeNull();
  });

  test('returns 404 for an unknown invitation and 400 for a malformed id', async () => {
    const unknown = await callRevoke(lecturerCookie, UNKNOWN_INVITATION_ID);
    expect(unknown.status).toBe(404);
    expect(problemSchema.parse(await unknown.json()).code).toBe(
      'RESOURCE_NOT_FOUND',
    );

    const malformed = await callRevoke(lecturerCookie, 'not-a-uuid');
    expect(malformed.status).toBe(400);
    expect(problemSchema.parse(await malformed.json()).code).toBe(
      'VALIDATION_FAILED',
    );
  });

  test('rejects revoking an already accepted invitation', async () => {
    const token = createRawToken();
    // Seeded rows default `created_at` to now(); the constraint requires the
    // synthetic acceptance to be at or after it, so stamp it just ahead.
    const acceptedAt = new Date(Date.now() + 60_000);
    const seeded = await seedInvitation({
      email: studentRbacEmail,
      token,
      acceptedAt,
      acceptedBy: studentRbacProfileId,
    });

    const response = await callRevoke(lecturerCookie, seeded.id);
    expect(response.status).toBe(409);
    expect(problemSchema.parse(await response.json()).code).toBe(
      'INVALID_TRANSITION',
    );
  });
});

describe('invitation continuation and direct registration', () => {
  test('previews, resumes context, and provisions the invited Lecturer', async () => {
    const token = createRawToken();
    const email = `registered.lecturer.${stamp}@example.test`;
    const password = 'Correct-Horse-Battery-9';
    const idempotencyKey = `register-route-key-${stamp}`;
    const seeded = await seedInvitation({ email, token });

    const preview = await callPreview({ token });
    expect(preview.status).toBe(200);
    const previewBody = invitationPreviewSchema.parse(await preview.json());
    expect(JSON.stringify(previewBody)).not.toContain(token);
    expect(previewBody).toMatchObject({
      status: 'valid',
      email,
      onboarding: 'create',
    });

    const setCookie = preview.headers
      .getSetCookie()
      .find((value) => value.startsWith(`${INVITATION_CONTINUATION_COOKIE}=`));
    expect(setCookie).toContain('HttpOnly');
    expect(setCookie).toContain('SameSite=Lax');
    expect(setCookie).toContain('Path=/');
    expect(setCookie).toContain('Max-Age=1800');
    expect(setCookie).not.toContain('Secure');
    expect(previewBody).not.toHaveProperty('acceptedAt');
    expect(previewBody).not.toHaveProperty('revokedAt');

    const continuation = continuationCookieValue(preview);
    const context = await callContextGet(continuation);
    expect(context.status).toBe(200);
    expect(invitationPreviewSchema.parse(await context.json())).toEqual(
      previewBody,
    );

    const db = auth.getAuthDb();
    const [unconsumed] = await db
      .select()
      .from(schema.lecturerInvitations)
      .where(eq(schema.lecturerInvitations.id, seeded.id));
    expect(unconsumed.acceptedAt).toBeNull();
    expect(unconsumed.revokedAt).toBeNull();

    const registered = await callRegister(
      continuation,
      { name: 'Registered Lecturer', password },
      idempotencyKey,
    );
    expect(registered.status).toBe(200);
    expect(registered.headers.get('cache-control')).toBe('no-store');
    const registeredBody = invitationRegistrationResultSchema.parse(
      await registered.json(),
    );
    expect(registeredBody.sessionEstablished).toBe(true);
    expect(registeredBody.profile).toMatchObject({
      email,
      name: 'Registered Lecturer',
      role: 'lecturer',
      status: 'active',
    });
    expect(JSON.stringify(registeredBody)).not.toContain(token);

    const clearCookie = registered.headers
      .getSetCookie()
      .find((value) => value.startsWith(`${INVITATION_CONTINUATION_COOKIE}=`));
    expect(clearCookie).toContain('Max-Age=0');

    const [user] = await db
      .select()
      .from(schema.users)
      .where(sql`lower(${schema.users.email}) = ${email}`);
    expect(user.emailVerified).toBe(true);
    const [profile] = await db
      .select()
      .from(schema.userProfiles)
      .where(eq(schema.userProfiles.authUserId, user.id));
    expect(profile.role).toBe('lecturer');
    expect(profile.status).toBe('active');
    const accounts = await db
      .select()
      .from(schema.accounts)
      .where(eq(schema.accounts.userId, user.id));
    expect(
      accounts.filter((row) => row.providerId === 'credential'),
    ).toHaveLength(1);

    const [consumed] = await db
      .select()
      .from(schema.lecturerInvitations)
      .where(eq(schema.lecturerInvitations.id, seeded.id));
    expect(consumed.acceptedAt).not.toBeNull();
    expect(consumed.acceptedBy).toBe(profile.id);
    expect(consumed.pendingSlot).toBe(false);
    expect(consumed.idempotencyHash).toBe(hashToken(idempotencyKey));
    expect(JSON.stringify(consumed)).not.toContain(token);

    const consumedContext = await callContextGet(continuation);
    expect(consumedContext.status).toBe(404);
    expect(problemSchema.parse(await consumedContext.json()).code).toBe(
      'RESOURCE_NOT_FOUND',
    );

    const replay = await callRegister(
      continuation,
      { name: 'Registered Lecturer', password },
      idempotencyKey,
    );
    expect(replay.status).toBe(200);
    const replayBody = invitationRegistrationResultSchema.parse(
      await replay.json(),
    );
    expect(replayBody.profile.slug).toBe(registeredBody.profile.slug);

    const conflict = await callRegister(
      continuation,
      { name: 'Registered Lecturer', password },
      `register-route-conflict-${stamp}`,
    );
    expect(conflict.status).toBe(409);
    expect(problemSchema.parse(await conflict.json()).code).toBe(
      'IDEMPOTENCY_CONFLICT',
    );

    const signedIn = await signInWithApi(email, password);
    expect(signedIn.response.status).toBe(200);
    expect(signedIn.cookie.length).toBeGreaterThan(0);
    expect((await profileFor(signedIn.cookie)).role).toBe('lecturer');
  });

  test('rejects injected body fields and an expired or missing continuation', async () => {
    const token = createRawToken();
    const email = `register.injection.${stamp}@example.test`;
    const attackerEmail = `register.attacker.${stamp}@example.test`;
    const seeded = await seedInvitation({ email, token });
    const preview = await callPreview({ token });
    expect(preview.status).toBe(200);
    const continuation = continuationCookieValue(preview);

    const injected = await callRegister(
      continuation,
      {
        name: 'Injected Lecturer',
        password: 'Correct-Horse-Battery-9',
        email: attackerEmail,
        role: 'lecturer',
      },
      `injected-register-key-${stamp}`,
    );
    expect(injected.status).toBe(422);
    expect(problemSchema.parse(await injected.json()).code).toBe(
      'VALIDATION_FAILED',
    );

    const db = auth.getAuthDb();
    const attacker = await db
      .select()
      .from(schema.users)
      .where(sql`lower(${schema.users.email}) = ${attackerEmail}`);
    expect(attacker).toHaveLength(0);
    const [stillPending] = await db
      .select()
      .from(schema.lecturerInvitations)
      .where(eq(schema.lecturerInvitations.id, seeded.id));
    expect(stillPending.acceptedAt).toBeNull();

    const missing = await callRegister(
      '',
      { name: 'Missing Continuation', password: 'Correct-Horse-Battery-9' },
      `missing-continuation-key-${stamp}`,
    );
    expect(missing.status).toBe(404);
    expect(problemSchema.parse(await missing.json()).code).toBe(
      'RESOURCE_NOT_FOUND',
    );

    await db
      .update(schema.lecturerInvitations)
      .set({ continuationExpiresAt: new Date(Date.now() - 60_000) })
      .where(eq(schema.lecturerInvitations.id, seeded.id));
    const expired = await callRegister(
      continuation,
      { name: 'Expired Continuation', password: 'Correct-Horse-Battery-9' },
      `expired-continuation-key-${stamp}`,
    );
    expect(expired.status).toBe(404);
    expect(problemSchema.parse(await expired.json()).code).toBe(
      'RESOURCE_NOT_FOUND',
    );
  });

  test('clears the continuation cookie without consuming the invitation', async () => {
    const response = await callContextDelete(
      `${INVITATION_CONTINUATION_COOKIE}=continuation-secret`,
    );
    expect(response.status).toBe(204);
    expect(response.headers.get('cache-control')).toBe('no-store');
    const setCookie = response.headers.get('set-cookie') ?? '';
    expect(setCookie).toContain(`${INVITATION_CONTINUATION_COOKIE}=;`);
    expect(setCookie).toContain('Max-Age=0');
    expect(setCookie).toContain('HttpOnly');
    expect(setCookie).toContain('SameSite=Lax');
    expect(setCookie).toContain('Path=/');
  });

  test('rejects expired, revoked and accepted preview tokens uniformly', async () => {
    const expiredToken = createRawToken();
    const expired = await seedInvitation({
      email: `preview.expired.${stamp}@example.test`,
      token: expiredToken,
      createdAt: new Date(Date.now() - 2 * 86_400_000),
      expiresAt: new Date(Date.now() - 86_400_000),
    });
    expect(expired.id).toBeTruthy();

    const revokedToken = createRawToken();
    const revoked = await seedInvitation({
      email: `preview.revoked.${stamp}@example.test`,
      token: revokedToken,
      revokedAt: new Date(Date.now() + 60_000),
    });
    expect(revoked.id).toBeTruthy();

    const acceptedToken = createRawToken();
    const accepted = await seedInvitation({
      email: `preview.accepted.${stamp}@example.test`,
      token: acceptedToken,
      acceptedAt: new Date(Date.now() + 60_000),
      acceptedBy: studentRbacProfileId,
    });
    expect(accepted.id).toBeTruthy();

    for (const token of [expiredToken, revokedToken, acceptedToken]) {
      const response = await callPreview({ token });
      expect(response.status).toBe(404);
      const body = problemSchema.parse(await response.json());
      expect(body.code).toBe('RESOURCE_NOT_FOUND');
      expect(JSON.stringify(body)).not.toContain('@example.test');
    }
  });
});

describe('public registration boundaries', () => {
  test('ignores a client-supplied role and invitation token', async () => {
    const email = `public.role.${stamp}@example.test`;
    const token = createRawToken();
    const seeded = await seedInvitation({ email, token });

    const response = await callAuthSignUp({
      name: 'Public Student',
      email,
      password: initialPassword,
      role: 'lecturer',
      token,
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
    const profile = await profileFor(cookie);
    expect(profile.role).toBe('student');

    const db = auth.getAuthDb();
    const [invitation] = await db
      .select()
      .from(schema.lecturerInvitations)
      .where(eq(schema.lecturerInvitations.id, seeded.id));
    expect(invitation.acceptedAt).toBeNull();
    expect(invitation.revokedAt).toBeNull();
  });

  test('a disabled account is rejected by the guard before acceptance', async () => {
    const email = `disabled.invitee.${stamp}@example.test`;
    const token = createRawToken();
    const cookie = await signUpStudent(email, 'Disabled Invitee');
    const seeded = await seedInvitation({ email, token });

    const db = auth.getAuthDb();
    await db
      .update(schema.userProfiles)
      .set({ status: 'inactive' })
      .where(eq(schema.userProfiles.id, await findProfileIdByEmail(email)));

    const response = await callAccept(cookie, { token });
    expect(response.status).toBe(403);
    expect(problemSchema.parse(await response.json()).code).toBe(
      'ACCOUNT_INACTIVE',
    );

    const [row] = await db
      .select()
      .from(schema.lecturerInvitations)
      .where(eq(schema.lecturerInvitations.id, seeded.id));
    expect(row.acceptedAt).toBeNull();
  });

  test('returns 403 without consuming when the signed-in email differs', async () => {
    const token = createRawToken();
    const seeded = await seedInvitation({
      email: `different.invitee.${stamp}@example.test`,
      token,
    });

    const response = await callAccept(studentRbacCookie, { token });
    expect(response.status).toBe(403);
    expect(problemSchema.parse(await response.json()).code).toBe(
      'PERMISSION_DENIED',
    );

    const db = auth.getAuthDb();
    const [row] = await db
      .select()
      .from(schema.lecturerInvitations)
      .where(eq(schema.lecturerInvitations.id, seeded.id));
    expect(row.acceptedAt).toBeNull();
  });
});
