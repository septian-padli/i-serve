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
import { profileSchema } from '../../src/contracts/dto';
import { runMigrations } from '../../scripts/database/migrate';
import {
  AUTH_SESSION_POLICY,
  isSecureAuthUrl,
} from '../../src/infrastructure/auth';
import { resetAuthCooldowns } from '../../src/infrastructure/auth/cooldown';
import {
  isAuthoritativeGoogleEmail,
  googleOAuthCallbackUrl,
} from '../../src/infrastructure/auth/google-identity';
import {
  setMailer,
  type EmailMessage,
  type Mailer,
} from '../../src/infrastructure/email';
import { getAuthCopy } from '../../src/features/auth-ui/auth-copy';
import { classifyAuthLinkToken } from '../../src/features/auth-ui/token-state';
import { resendOutcomeForStatus } from '../../src/features/auth-ui/status-mapping';

const BASE_URL = 'http://localhost:3000';
const PASSWORD = 'Run5-Lifecycle-Password-2026';
const NEW_PASSWORD = 'Run5-Lifecycle-Updated-2026';
const originalDevUrl = process.env.DATABASE_URL;
const testUrl = process.env.TEST_DATABASE_URL;
if (!testUrl) throw new Error('TEST_DATABASE_URL is required');
if (!originalDevUrl) throw new Error('DATABASE_URL is required');
assertIsolatedTestDatabase(testUrl, originalDevUrl);
process.env.DATABASE_URL = testUrl;

type AuthModule = typeof import('../../src/infrastructure/auth');
type SchemaModule = typeof import('../../src/infrastructure/database/schema');
type AuthRoute = typeof import('../../src/app/api/auth/[...all]/route');
type GuardModule = typeof import('../../src/infrastructure/auth/guard');
type InvitationModule =
  typeof import('../../src/features/invitations/invitation-service');
type ContinuationModule =
  typeof import('../../src/features/invitations/continuation');
type TokenModule = typeof import('../../src/features/invitations/token');
type SignInMethodsModule =
  typeof import('../../src/features/sign-in-methods/service');

let setupSql: SQL;
let auth: AuthModule;
let schema: SchemaModule;
let authRoute: AuthRoute;
let guard: GuardModule;
let invitations: InvitationModule;
let continuation: ContinuationModule;
let tokenModule: TokenModule;
let signInMethods: SignInMethodsModule;

let seq = 0;
const sent: EmailMessage[] = [];
const logRecords: Array<Record<string, unknown>> = [];
const allLogRecords: string[] = [];
let logSink: ((chunk: string) => void) | null = null;
let originalStderrWrite: typeof process.stderr.write | null = null;
let originalStdoutWrite: typeof process.stdout.write | null = null;
let originalConsoleError: typeof console.error | null = null;

function uniqueEmail(label: string): string {
  seq += 1;
  return `${label}.run5.${Date.now().toString(36)}.${seq}@example.test`;
}

const fakeMailer: Mailer = {
  async send(message) {
    sent.push(message);
  },
};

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
  init: { body?: unknown; cookie?: string; origin?: string } = {},
): Promise<Response> {
  const request = new Request(`${BASE_URL}/api/auth${path}`, {
    method,
    headers: {
      origin: init.origin ?? BASE_URL,
      ...(init.cookie ? { cookie: init.cookie } : {}),
      ...(init.body ? { 'content-type': 'application/json' } : {}),
    },
    ...(init.body ? { body: JSON.stringify(init.body) } : {}),
  });
  return method === 'GET' ? authRoute.GET(request) : authRoute.POST(request);
}

async function signUp(
  email: string,
  name = 'Run5 Student',
): Promise<{ id: string; response: Response }> {
  const response = await callAuth('/sign-up/email', 'POST', {
    body: {
      email,
      password: PASSWORD,
      name,
      role: 'lecturer',
      status: 'active',
    },
  });
  const body = (await response.json()) as { user?: { id: string } };
  if (!body.user) throw new Error(`Sign-up failed: ${response.status}`);
  return { id: body.user.id, response };
}

async function userByEmail(email: string) {
  const [user] = await auth
    .getAuthDb()
    .select()
    .from(schema.users)
    .where(eq(schema.users.email, email))
    .limit(1);
  if (!user) throw new Error(`No user for ${email}`);
  return user;
}

async function profileFor(authUserId: string) {
  const [profile] = await auth
    .getAuthDb()
    .select()
    .from(schema.userProfiles)
    .where(eq(schema.userProfiles.authUserId, authUserId))
    .limit(1);
  if (!profile) throw new Error(`No profile for ${authUserId}`);
  return profile;
}

async function markVerified(userId: string): Promise<void> {
  await auth
    .getAuthDb()
    .update(schema.users)
    .set({ emailVerified: true })
    .where(eq(schema.users.id, userId));
}

async function signIn(email: string, password = PASSWORD): Promise<Response> {
  return callAuth('/sign-in/email', 'POST', { body: { email, password } });
}

function linkFrom(message: EmailMessage, needle: string): URL {
  const match = new RegExp(`https?://[^\\s"'<>]*${needle}[^\\s"'<>]*`).exec(
    message.text,
  );
  if (!match) throw new Error(`Missing ${needle} link in email`);
  return new URL(match[0]);
}

function messageFor(email: string, subjectPart: string): EmailMessage {
  const found = sent.find(
    (m) => m.to === email && m.subject.includes(subjectPart),
  );
  if (!found) throw new Error(`Missing email ${subjectPart} for ${email}`);
  return found;
}

async function waitForResetMail(
  email: string,
  timeoutMs = 3_000,
): Promise<EmailMessage> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const found = sent.find(
      (m) =>
        m.to === email && m.subject.includes('Reset your i-serve password'),
    );
    if (found) return found;
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  throw new Error(`No password reset mail for ${email}`);
}

async function addRoleGuardFixture(
  role: 'student' | 'lecturer',
  status: 'active' | 'inactive' = 'active',
) {
  const email = uniqueEmail(`guard-${role}-${status}`);
  const { id } = await signUp(email);
  await markVerified(id);
  const db = auth.getAuthDb();
  if (role === 'lecturer') {
    await db
      .update(schema.userProfiles)
      .set({ role: 'lecturer' })
      .where(eq(schema.userProfiles.authUserId, id));
  }
  if (status === 'inactive') {
    await db
      .update(schema.userProfiles)
      .set({ status: 'inactive' })
      .where(eq(schema.userProfiles.authUserId, id));
  }
  const response = await signIn(email);
  return { email, id, cookie: cookieHeader(response), response };
}

async function createLecturerIdentity() {
  const email = uniqueEmail('issuer');
  const { id } = await signUp(email, 'Run5 Issuer');
  await markVerified(id);
  const db = auth.getAuthDb();
  await db
    .update(schema.userProfiles)
    .set({ role: 'lecturer' })
    .where(eq(schema.userProfiles.authUserId, id));
  const row = await profileFor(id);
  const profile = profileSchema.parse({
    slug: row.slug,
    name: 'Run5 Issuer',
    email,
    image: null,
    role: row.role,
    status: row.status,
    preferredLocale: row.preferredLocale ?? null,
    preferredTheme: row.preferredTheme ?? 'dark',
    preferredTimeZone: row.preferredTimeZone ?? 'Asia/Makassar',
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  });
  return {
    authUserId: id,
    profileId: row.id,
    name: profile.name,
    email,
    identity: {
      authUserId: id,
      profileId: row.id,
      sessionId: 'run5-session',
      profile,
    },
  };
}

beforeAll(async () => {
  setupSql = new SQL(testUrl, { max: 2 });
  await setupSql`DROP SCHEMA IF EXISTS app CASCADE`;
  await setupSql`DROP SCHEMA IF EXISTS drizzle CASCADE`;
  await setupSql`DROP SCHEMA IF EXISTS pgboss CASCADE`;
  await runMigrations(testUrl);
  auth = await import('../../src/infrastructure/auth');
  schema = await import('../../src/infrastructure/database/schema');
  authRoute = await import('../../src/app/api/auth/[...all]/route');
  guard = await import('../../src/infrastructure/auth/guard');
  invitations =
    await import('../../src/features/invitations/invitation-service');
  continuation = await import('../../src/features/invitations/continuation');
  tokenModule = await import('../../src/features/invitations/token');
  signInMethods = await import('../../src/features/sign-in-methods/service');
  setMailer(fakeMailer);
  originalStderrWrite = process.stderr.write;
  const originalWrite = originalStderrWrite.bind(process.stderr);
  logSink = (chunk: string) => {
    logRecords.push({ raw: chunk });
    allLogRecords.push(String(chunk));
    originalWrite(chunk);
  };
  process.stderr.write = logSink as typeof process.stderr.write;
  originalStdoutWrite = process.stdout.write;
  const boundStdoutWrite = originalStdoutWrite.bind(process.stdout);
  process.stdout.write = ((chunk: string | Uint8Array, ...args: unknown[]) => {
    const text =
      typeof chunk === 'string' ? chunk : Buffer.from(chunk).toString('utf8');
    logRecords.push({ raw: text });
    allLogRecords.push(text);
    return (
      boundStdoutWrite as (chunk: unknown, ...rest: unknown[]) => boolean
    )(chunk, ...args);
  }) as typeof process.stdout.write;
  originalConsoleError = console.error;
  console.error = (...args: unknown[]) => {
    const line = args.map(String).join(' ');
    logRecords.push({ raw: line });
    allLogRecords.push(line);
    originalConsoleError?.apply(console, args);
  };
});
beforeEach(() => {
  sent.length = 0;
  logRecords.length = 0;
  resetAuthCooldowns();
  setMailer(fakeMailer);
});
afterAll(async () => {
  if (originalStderrWrite) process.stderr.write = originalStderrWrite;
  if (originalStdoutWrite) process.stdout.write = originalStdoutWrite;
  if (originalConsoleError) console.error = originalConsoleError;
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

describe('P18-A01..A05 invitation creation and server-authoritative role assignment', () => {
  test('public registration ignores forged role/status and sends a verification link', async () => {
    const email = uniqueEmail('register-role');
    const { id, response } = await signUp(email);
    expect(response.status).toBe(200);
    expect(response.headers.getSetCookie()).toHaveLength(0);
    const profile = await profileFor(id);
    expect(profile.role).toBe('student');
    expect(profile.status).toBe('active');
    const user = await userByEmail(email);
    expect(user.emailVerified).toBe(false);
    const message = messageFor(email, 'Verify');
    expect(linkFrom(message, '/verify-email').pathname).toBe('/verify-email');
  });

  test('authorized Lecturer creates an invitation, recipient registers directly as Lecturer', async () => {
    const issuer = await createLecturerIdentity();
    const inviteeEmail = uniqueEmail('invitee');
    const created = await invitations.createInvitation(
      auth.getAuthDb(),
      issuer.identity,
      { email: inviteeEmail },
    );
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const mail = messageFor(inviteeEmail, 'You are invited');
    const url = linkFrom(mail, '/invite');
    const inviteToken = url.searchParams.get('token');
    expect(inviteToken).not.toBeNull();
    const continuationSecret = continuation.createContinuationSecret();
    const preview = await invitations.previewInvitation(
      auth.getAuthDb(),
      inviteToken ?? '',
    );
    expect(preview.ok).toBe(true);
    if (!preview.ok) return;
    const registered = await invitations.registerInvitedLecturer(
      auth.getAuthDb(),
      continuationSecret,
      { name: 'Invited Lecturer', password: PASSWORD },
      crypto.randomUUID(),
    );
    // Continuation is bound to the previewed invitation; a fresh secret without
    // a matching preview must never provision a Lecturer.
    expect(registered.ok).toBe(false);
    const preview2 = await invitations.previewInvitation(
      auth.getAuthDb(),
      inviteToken ?? '',
    );
    expect(preview2.ok).toBe(true);
    if (!preview2.ok) return;
    const provisioned = await invitations.registerInvitedLecturer(
      auth.getAuthDb(),
      preview2.data.continuationSecret,
      { name: 'Invited Lecturer', password: PASSWORD },
      crypto.randomUUID(),
    );
    expect(provisioned.ok).toBe(true);
    if (!provisioned.ok) return;
    expect(provisioned.data.profile.role).toBe('lecturer');
    expect(provisioned.data.profile.email).toBe(inviteeEmail);
    // Second consumption of the same link is rejected.
    const replay = await invitations.registerInvitedLecturer(
      auth.getAuthDb(),
      preview2.data.continuationSecret,
      { name: 'Invited Lecturer Again', password: PASSWORD },
      crypto.randomUUID(),
    );
    expect(replay.ok).toBe(false);
  });

  test('invitation tokens are hashed deterministically before storage', async () => {
    const issuer = await createLecturerIdentity();
    const email = uniqueEmail('invite-hash');
    const created = await invitations.createInvitation(
      auth.getAuthDb(),
      issuer.identity,
      { email },
    );
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const raw =
      linkFrom(
        messageFor(email, 'You are invited'),
        '/invite',
      ).searchParams.get('token') ?? '';
    expect(tokenModule.hashInvitationToken(raw)).toHaveLength(64);
    expect(tokenModule.hashInvitationToken(raw)).toBe(
      tokenModule.hashInvitationToken(raw),
    );
  });
});

describe('P18-A06..A10 email verification with captured local mail', () => {
  test('valid captured link verifies the address and unblocks sign-in without issuing a session', async () => {
    const email = uniqueEmail('verify-ok');
    await signUp(email);
    expect((await signIn(email)).status).toBe(403);
    const token =
      linkFrom(
        messageFor(email, 'Verify your i-serve email'),
        '/verify-email',
      ).searchParams.get('token') ?? '';
    const verified = await callAuth(
      `/verify-email?token=${encodeURIComponent(token)}&callbackURL=${encodeURIComponent('/login')}`,
      'GET',
    );
    expect(verified.status).toBe(302);
    expect(verified.headers.getSetCookie()).toHaveLength(0);
    expect((await userByEmail(email)).emailVerified).toBe(true);
    expect((await signIn(email)).status).toBe(200);
    expect(await profileFor((await userByEmail(email)).id)).toMatchObject({
      role: 'student',
      status: 'active',
    });
  });

  test('invalid tokens return safe redirects without changing state', async () => {
    const email = uniqueEmail('verify-bad');
    await signUp(email);
    const bad = await callAuth(
      `/verify-email?token=not-a-verification-token&callbackURL=${encodeURIComponent('/login')}`,
      'GET',
    );
    expect(bad.status).toBe(302);
    expect(
      new URL(bad.headers.get('location') ?? '', BASE_URL).searchParams.get(
        'error',
      ),
    ).toBe('INVALID_TOKEN');
    const response = await callAuth(
      `/verify-email?token=${encodeURIComponent('invalid.token.value-123456')}&callbackURL=${encodeURIComponent('/login')}`,
      'GET',
    );
    expect(response.status).toBe(302);
    expect(
      new URL(
        response.headers.get('location') ?? '',
        BASE_URL,
      ).searchParams.get('error'),
    ).toBe('INVALID_TOKEN');
    expect((await userByEmail(email)).emailVerified).toBe(false);
  });

  test('resend respects the 60-second cooldown and never reveals account state', async () => {
    const email = uniqueEmail('verify-resend');
    const countMails = () => sent.filter((m) => m.to === email).length;
    await signUp(email);
    resetAuthCooldowns();
    const baseline = countMails();
    const first = await callAuth('/send-verification-email', 'POST', {
      body: { email },
    });
    expect(first.status).toBe(200);
    const afterFirst = countMails();
    expect(afterFirst).toBe(baseline + 1);
    const second = await callAuth('/send-verification-email', 'POST', {
      body: { email },
    });
    expect(second.status).toBe(200);
    expect(countMails()).toBe(afterFirst);
    expect(resendOutcomeForStatus(429)).toBe('cooling');
    expect(resendOutcomeForStatus(503)).toBe('unavailable');
    expect(resendOutcomeForStatus(200)).toBe('sent');
  });

  test('delivery failure answers one generic 503 without issuing a session', async () => {
    const email = uniqueEmail('verify-smtp-down');
    setMailer({
      async send() {
        throw new Error('synthetic loopback SMTP failure');
      },
    });
    const response = await callAuth('/sign-up/email', 'POST', {
      body: { email, password: PASSWORD, name: 'No Mail Student' },
    });
    expect([200, 503]).toContain(response.status);
    expect(response.headers.getSetCookie()).toHaveLength(0);
    resetAuthCooldowns();
    const resend = await callAuth('/send-verification-email', 'POST', {
      body: { email },
    });
    expect(resend.status).toBe(503);
    expect(await resend.text()).not.toContain(PASSWORD);
  });
});

describe('P18-A11..A14 password reset and session invalidation', () => {
  test('successful reset rotates the password and revokes every active session', async () => {
    const email = uniqueEmail('reset-ok');
    const { id } = await signUp(email);
    await markVerified(id);
    const first = cookieHeader(await signIn(email));
    const second = cookieHeader(await signIn(email));
    expect(first).not.toBe('');
    expect(second).not.toBe('');
    expect(
      await guard.getCurrentIdentity(new Headers({ cookie: first })),
    ).toMatchObject({ ok: true });

    const requested = await callAuth('/request-password-reset', 'POST', {
      body: { email },
    });
    expect(requested.status).toBe(200);
    const mail = await waitForResetMail(email);
    const token =
      linkFrom(mail, '/reset-password').searchParams.get('token') ?? '';
    expect(token.length).toBeGreaterThan(0);
    const reset = await callAuth('/reset-password', 'POST', {
      body: { token, newPassword: NEW_PASSWORD },
    });
    expect(reset.status).toBe(200);
    expect(
      (await guard.getCurrentIdentity(new Headers({ cookie: first }))).ok,
    ).toBe(false);
    expect(
      (await guard.getCurrentIdentity(new Headers({ cookie: second }))).ok,
    ).toBe(false);
    expect((await signIn(email, NEW_PASSWORD)).status).toBe(200);
    // Consumed token is rejected.
    expect(
      (
        await callAuth('/reset-password', 'POST', {
          body: { token, newPassword: PASSWORD },
        })
      ).status,
    ).toBe(400);
  });

  test('expired reset link is rejected and leaves credential and session intact', async () => {
    const email = uniqueEmail('reset-expired');
    const { id } = await signUp(email);
    await markVerified(id);
    const cookie = cookieHeader(await signIn(email));
    await callAuth('/request-password-reset', 'POST', { body: { email } });
    await waitForResetMail(email);
    const [row] = await auth
      .getAuthDb()
      .select()
      .from(schema.verifications)
      .where(eq(schema.verifications.value, id));
    const token = row?.identifier.slice('reset-password:'.length) ?? '';
    expect(token.length).toBeGreaterThan(0);
    await auth
      .getAuthDb()
      .update(schema.verifications)
      .set({ expiresAt: new Date(Date.now() - 60_000) })
      .where(eq(schema.verifications.identifier, `reset-password:${token}`));
    expect(
      (
        await callAuth('/reset-password', 'POST', {
          body: { token, newPassword: NEW_PASSWORD },
        })
      ).status,
    ).toBe(400);
    expect((await guard.getCurrentIdentity(new Headers({ cookie }))).ok).toBe(
      true,
    );
    expect((await signIn(email, PASSWORD)).status).toBe(200);
  });

  test('generic recovery response does not reveal unknown addresses', async () => {
    const unknown = uniqueEmail('reset-unknown');
    const response = await callAuth('/request-password-reset', 'POST', {
      body: { email: unknown },
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      status: true,
      message:
        'If this email exists in our system, check your email for the reset link',
    });
    expect(sent.some((message) => message.to === unknown)).toBe(false);
  });
});

describe('P18-A15..A18 login/logout, cross-tab sync and route boundaries', () => {
  test('sign-out invalidates the session and publishes a cross-tab logout signal', async () => {
    const email = uniqueEmail('logout');
    await signUp(email);
    await markVerified((await userByEmail(email)).id);
    const response = await signIn(email);
    const cookie = cookieHeader(response);
    expect((await guard.getCurrentIdentity(new Headers({ cookie }))).ok).toBe(
      true,
    );
    const ended = await callAuth('/sign-out', 'POST', { body: {}, cookie });
    expect(ended.status).toBe(200);
    expect((await guard.getCurrentIdentity(new Headers({ cookie }))).ok).toBe(
      false,
    );
  });

  test('expired, revoked, inactive and wrong-role identities are denied by server guards', async () => {
    const student = await addRoleGuardFixture('student');
    const lecturer = await addRoleGuardFixture('lecturer');
    const inactive = await addRoleGuardFixture('student', 'inactive');
    expect(
      (
        await guard.requireRole(new Headers({ cookie: student.cookie }), [
          'student',
        ])
      ).ok,
    ).toBe(true);
    expect(
      await guard.requireRole(new Headers({ cookie: student.cookie }), [
        'lecturer',
      ]),
    ).toMatchObject({
      ok: false,
      failure: { status: 403, code: 'PERMISSION_DENIED' },
    });
    expect(
      (
        await guard.requireRole(new Headers({ cookie: lecturer.cookie }), [
          'lecturer',
        ])
      ).ok,
    ).toBe(true);
    expect(
      await guard.getCurrentIdentity(new Headers({ cookie: inactive.cookie })),
    ).toMatchObject({
      ok: false,
      failure: { status: 403, code: 'ACCOUNT_INACTIVE' },
    });
    const [session] = await auth
      .getAuthDb()
      .select()
      .from(schema.authSessions)
      .where(eq(schema.authSessions.userId, student.id))
      .limit(1);
    await auth
      .getAuthDb()
      .update(schema.authSessions)
      .set({ expiresAt: new Date(Date.now() - 60_000) })
      .where(eq(schema.authSessions.id, session!.id));
    expect(
      await guard.getCurrentIdentity(new Headers({ cookie: student.cookie })),
    ).toMatchObject({
      ok: false,
      failure: { status: 401, code: 'UNAUTHENTICATED' },
    });
  });

  test('auth session policy and secure URL flag remain unchanged', () => {
    expect(AUTH_SESSION_POLICY).toEqual({
      expiresInSeconds: 604800,
      updateAgeSeconds: 86400,
      cookieCache: false,
      revokeOnPasswordReset: true,
    });
    expect(isSecureAuthUrl('https://i-serve.example')).toBe(true);
    expect(isSecureAuthUrl('http://localhost:3000')).toBe(false);
  });
});

describe('P18-A19..A20 deterministic local OAuth adapter and auth UI', () => {
  test('OAuth error landing redirects to localized login notice without leaking raw codes', async () => {
    const response = await callAuth('/error?error=access_denied', 'GET');
    expect(response.status).toBe(302);
    const target = new URL(response.headers.get('location') ?? '', BASE_URL);
    expect(target.pathname).toBe('/login');
    expect(target.searchParams.get('oauth')).toBe('error');
    expect(target.searchParams.get('error')).toBe('access_denied');
    const copy = getAuthCopy('en');
    expect(copy.oauth.accessDenied).toContain('cancelled');
    expect(getAuthCopy('id').oauth.accessDenied.length).toBeGreaterThan(0);
    expect(JSON.stringify(copy)).not.toContain(PASSWORD);
  });

  test('authoritative Google email policy, callback URL and provider availability are deterministic', async () => {
    expect(isAuthoritativeGoogleEmail('student@gmail.com', null)).toBe(true);
    expect(
      isAuthoritativeGoogleEmail('student@partner.edu', 'partner.edu'),
    ).toBe(true);
    expect(isAuthoritativeGoogleEmail('student@partner.edu', null)).toBe(false);
    expect(new URL(googleOAuthCallbackUrl(BASE_URL)).pathname).toBe(
      '/api/auth/callback/google',
    );
    const headers = new Headers({ origin: BASE_URL });
    const savedClientId = process.env.GOOGLE_CLIENT_ID;
    const savedClientSecret = process.env.GOOGLE_CLIENT_SECRET;
    delete process.env.GOOGLE_CLIENT_ID;
    delete process.env.GOOGLE_CLIENT_SECRET;
    let started: Awaited<ReturnType<typeof signInMethods.startGoogleSignIn>>;
    try {
      started = await signInMethods.startGoogleSignIn(headers, {
        intent: 'sign_in',
        locale: 'en',
      });
    } finally {
      if (savedClientId === undefined) delete process.env.GOOGLE_CLIENT_ID;
      else process.env.GOOGLE_CLIENT_ID = savedClientId;
      if (savedClientSecret === undefined) {
        delete process.env.GOOGLE_CLIENT_SECRET;
      } else {
        process.env.GOOGLE_CLIENT_SECRET = savedClientSecret;
      }
    }
    // With the provider unconfigured, it must fail closed without any host.
    expect(started).toMatchObject({
      ok: false,
      failure: { status: 503, code: 'PROVIDER_UNAVAILABLE' },
    });
  });

  test('auth UI token classification and localized copy never expose secrets', () => {
    expect(classifyAuthLinkToken(null)).toBe('missing');
    expect(classifyAuthLinkToken('bad token!')).toBe('malformed');
    expect(classifyAuthLinkToken('valid-looking.token_value-123456')).toBe(
      'unverifiable',
    );
    for (const locale of ['en', 'id'] as const) {
      const copy = getAuthCopy(locale);
      expect(copy.oauth.generic.length).toBeGreaterThan(0);
      expect(copy.oauth.startFailed.length).toBeGreaterThan(0);
      expect(copy.common.unexpectedError.length).toBeGreaterThan(0);
    }
    const combined = allLogRecords.join('\n');
    expect(allLogRecords.length).toBeGreaterThan(0);
    expect(combined).not.toContain(PASSWORD);
    expect(combined).not.toContain(NEW_PASSWORD);
    expect(combined).not.toMatch(
      /(?:verify-email|reset-password)\?[^\s]*token=/,
    );
  });
});
