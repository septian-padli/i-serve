import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { SQL } from 'bun';
import { createHash, randomBytes } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { assertIsolatedTestDatabase } from '../../scripts/database/guard';
import { runMigrations } from '../../scripts/database/migrate';
import {
  invitationPageSchema,
  invitationPreviewSchema,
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
type AcceptRoute =
  typeof import('../../src/app/api/v1/invitations/accept/route');
type RevokeRoute =
  typeof import('../../src/app/api/v1/invitations/[invitationId]/revoke/route');

let setupSql: SQL;
let auth: AuthModule;
let schema: SchemaModule;
let bootstrap: BootstrapModule;
let meRoute: MeRoute;
let invitationsRoute: InvitationsRoute;
let previewRoute: PreviewRoute;
let acceptRoute: AcceptRoute;
let revokeRoute: RevokeRoute;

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
  return cookieHeader(response);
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
  acceptRoute = await import('../../src/app/api/v1/invitations/accept/route');
  revokeRoute =
    await import('../../src/app/api/v1/invitations/[invitationId]/revoke/route');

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
});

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
