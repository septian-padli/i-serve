import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { SQL } from 'bun';
import { createHash } from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import { assertIsolatedTestDatabase } from '../../scripts/database/guard';
import { runMigrations } from '../../scripts/database/migrate';
import { profileSchema } from '../../src/contracts/dto';
import type { CurrentIdentity } from '../../src/infrastructure/auth/guard';
import {
  createDatabaseClient,
  type DatabaseClient,
} from '../../src/infrastructure/database/client';
import {
  lecturerInvitations,
  userProfiles,
  users,
} from '../../src/infrastructure/database/schema';
import {
  setMailer,
  type EmailMessage,
  type Mailer,
} from '../../src/infrastructure/email';
import { buildInvitationEmail } from '../../src/features/invitations/email-templates';
import {
  INVITATION_CONTINUATION_COOKIE,
  clearContinuationCookie,
  continuationCookie,
} from '../../src/features/invitations/continuation';
import {
  INVITATION_TTL_MS,
  MAX_CREATES_PER_HOUR,
  acceptInvitation,
  createInvitation,
  listInvitations,
  previewInvitation,
  registerInvitedLecturer,
  resolveInvitationContext,
  revokeInvitation,
} from '../../src/features/invitations/invitation-service';
import {
  createInvitationToken,
  hashInvitationToken,
} from '../../src/features/invitations/token';
import { createPublishedConversationFixture } from '../conversation/helpers/sealed-fixture';
import { createConversationSession, newUserSlug } from '../database/helpers';

const originalDevUrl = process.env.DATABASE_URL;
const testUrl = process.env.TEST_DATABASE_URL;

if (!testUrl) throw new Error('TEST_DATABASE_URL is required');
if (!originalDevUrl) throw new Error('DATABASE_URL is required');
assertIsolatedTestDatabase(testUrl, originalDevUrl);
// Invited-Lecturer provisioning uses the Better Auth singleton, which reads
// DATABASE_URL lazily. Point it at the isolated database for this process.
process.env.DATABASE_URL = testUrl;

const BETTER_AUTH_ORIGIN = new URL(
  process.env.BETTER_AUTH_URL ?? 'http://localhost:3000',
).origin;

let setupSql: SQL;
let client: DatabaseClient;
let db: DatabaseClient['db'];
let actorCounter = 0;

const sentMessages: EmailMessage[] = [];
let failNextSend = false;

const fakeMailer: Mailer = {
  async send(message) {
    if (failNextSend) {
      failNextSend = false;
      throw new Error('synthetic SMTP failure');
    }
    sentMessages.push(message);
  },
};

async function createActor(
  role: 'student' | 'lecturer',
  label = 'actor',
): Promise<CurrentIdentity> {
  const suffix = `${Date.now().toString(36)}${actorCounter++}`;
  const authUserId = `auth_inv_${suffix}`;
  const email = `${label}.${suffix}@example.test`;
  const name = `${label} ${suffix}`;

  await setupSql`
    INSERT INTO app.users ("id", "name", "email", "emailVerified", "createdAt", "updatedAt")
    VALUES (${authUserId}, ${name}, ${email}, false, now(), now())
  `;
  const [row] = await setupSql`
    INSERT INTO app.user_profiles (auth_user_id, slug, role, status)
    VALUES (${authUserId}, ${newUserSlug()}, ${role}, 'active')
    RETURNING id, slug, role, status, preferred_locale, created_at, updated_at
  `;

  const profile = profileSchema.parse({
    slug: row.slug,
    name,
    email,
    image: null,
    role: row.role,
    status: row.status,
    preferredLocale: row.preferred_locale ?? null,
    preferredTheme: row.preferred_theme ?? 'dark',
    preferredTimeZone: row.preferred_time_zone ?? 'Asia/Makassar',
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
  });

  return {
    authUserId,
    profileId: row.id,
    sessionId: `ses_${suffix}`,
    profile,
  };
}

function lastToken(): string {
  const message = sentMessages.at(-1);
  if (!message) throw new Error('No invitation email was sent');
  const match = /\/invite\?token=([A-Za-z0-9_-]+)/.exec(message.text);
  if (!match) throw new Error('Invitation email has no invite token');
  return decodeURIComponent(match[1]);
}

beforeAll(async () => {
  setupSql = new SQL(testUrl, { max: 2 });
  await setupSql`DROP SCHEMA IF EXISTS app CASCADE`;
  await setupSql`DROP SCHEMA IF EXISTS drizzle CASCADE`;
  await setupSql`DROP SCHEMA IF EXISTS pgboss CASCADE`;
  await runMigrations(testUrl);

  client = createDatabaseClient(testUrl);
  db = client.db;
  setMailer(fakeMailer);
});

afterAll(async () => {
  try {
    setMailer(null);
    await client.close();
    await setupSql.close();
  } finally {
    process.env.DATABASE_URL = originalDevUrl;
  }
});

describe('invitation token', () => {
  test('is 43 base64url characters and hashes to a stable SHA-256 hex', () => {
    const { token, tokenHash } = createInvitationToken();

    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(tokenHash).toMatch(/^[0-9a-f]{64}$/);
    expect(tokenHash).toBe(hashInvitationToken(token));
    expect(tokenHash).toBe(hashInvitationToken(token));
    expect(hashInvitationToken(token)).not.toBe(token);
  });
});

describe('buildInvitationEmail', () => {
  test('is bilingual and carries only the invite URL, issuer, and expiry', () => {
    const expiry = new Date('2026-12-19T12:00:00.000Z');
    const email = buildInvitationEmail({
      inviteUrl: 'https://i-serve.example/invite?token=abc',
      expiresAt: expiry,
      issuerName: 'Dr. Issuer',
    });

    expect(email.subject).toContain('i-serve');
    expect(email.text).toContain('You are invited to join i-serve');
    expect(email.text).toContain('Anda diundang bergabung ke i-serve');
    expect(email.text).toContain('https://i-serve.example/invite?token=abc');
    expect(email.text).toContain('Dr. Issuer');
    expect(email.text).toContain('19-12-2026 20:00 WITA');
    expect(email.text.toLowerCase()).toContain('do not forward');
    expect(email.html).toContain('https://i-serve.example/invite?token=abc');
  });
});

describe('createInvitation', () => {
  test('stores only the token hash, returns the DTO, and emails the invite URL', async () => {
    sentMessages.length = 0;
    const lecturer = await createActor('lecturer', 'creator');
    const email = `invitee.${Date.now()}@example.test`;

    const result = await createInvitation(db, lecturer, { email });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.email).toBe(email);
    expect(result.data.status).toBe('pending');
    expect(result.data.acceptedAt).toBeNull();
    expect(result.data.revokedAt).toBeNull();
    expect('token' in result.data).toBe(false);

    const emailSent = sentMessages.at(-1);
    expect(emailSent?.to).toBe(email);
    const token = lastToken();
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(emailSent?.text).toContain(
      `${BETTER_AUTH_ORIGIN}/invite?token=${token}`,
    );
    expect(emailSent?.text).toContain(lecturer.profile.name);

    const [row] = await db
      .select()
      .from(lecturerInvitations)
      .where(eq(lecturerInvitations.id, result.data.invitationId))
      .limit(1);

    expect(row?.tokenHash).toBe(hashInvitationToken(token));
    expect(row?.tokenHash).not.toBe(token);
    expect(JSON.stringify(row)).not.toContain(token);

    const ttl = new Date(result.data.expiresAt).getTime() - Date.now();
    expect(ttl).toBeGreaterThan(INVITATION_TTL_MS - 60_000);
    expect(ttl).toBeLessThanOrEqual(INVITATION_TTL_MS + 60_000);
  });

  test('replaces an existing pending invitation for the same email atomically', async () => {
    sentMessages.length = 0;
    const lecturer = await createActor('lecturer', 'replacer');
    const email = `replace.${Date.now()}@example.test`;

    const first = await createInvitation(db, lecturer, { email });
    const second = await createInvitation(db, lecturer, {
      email: email.toUpperCase(),
    });
    expect(first.ok).toBe(true);
    expect(second.ok).toBe(true);
    if (!first.ok || !second.ok) return;

    const rows = await db
      .select()
      .from(lecturerInvitations)
      .where(sql`lower(${lecturerInvitations.email}) = ${email}`);

    expect(rows).toHaveLength(2);
    const replaced = rows.find((row) => row.id === first.data.invitationId);
    const current = rows.find((row) => row.id === second.data.invitationId);
    expect(replaced?.revokedAt).not.toBeNull();
    expect(current?.revokedAt).toBeNull();
    expect(current?.acceptedAt).toBeNull();
    expect(rows.filter((row) => row.revokedAt === null)).toHaveLength(1);
  });

  test('enforces the hourly create allowance per Lecturer', async () => {
    sentMessages.length = 0;
    const lecturer = await createActor('lecturer', 'limited');
    const suffix = Date.now().toString(36);

    // Seed the quota directly: creating every row through `createInvitation`
    // would send 100 emails and slow the suite without adding coverage.
    await setupSql`
      INSERT INTO app.lecturer_invitations
        (issued_by, email, token_hash, expires_at, delivery_state, pending_slot)
      SELECT ${lecturer.profileId},
             'quota.' || series || '.' || ${suffix} || '@example.test',
             md5(series::text || ${suffix} || random()::text),
             now() + interval '7 days',
             'delivered',
             false
        FROM generate_series(1, ${MAX_CREATES_PER_HOUR - 1}::int) AS series
    `;

    const lastAllowed = await createInvitation(db, lecturer, {
      email: `quota.last.${suffix}@example.test`,
    });
    expect(lastAllowed.ok).toBe(true);

    const overLimit = await createInvitation(db, lecturer, {
      email: `quota.over.${suffix}@example.test`,
    });
    expect(overLimit.ok).toBe(false);
    if (overLimit.ok) return;
    expect(overLimit.failure.status).toBe(429);
    expect(overLimit.failure.code).toBe('RATE_LIMITED');
  });

  test('rejects a Student who already has practice history', async () => {
    const student = await createActor('student', 'experienced');
    const fixture = await createPublishedConversationFixture(setupSql);
    await createConversationSession(setupSql, {
      studentId: student.profileId,
      unitVersionId: fixture.unitVersionId,
      scenarioVersionId: fixture.scenarioVersionId,
      activityConfigurationVersionId: fixture.configurationVersionId,
      aiConfigurationVersionId: fixture.aiConfigurationVersionId,
    });

    const lecturer = await createActor('lecturer', 'historycheck');
    const result = await createInvitation(db, lecturer, {
      email: student.profile.email,
    });

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.failure.status).toBe(409);
    expect(result.failure.code).toBe('INVITATION_INVALID');
  });

  test('deletes the row and returns 503 when the email cannot be delivered', async () => {
    sentMessages.length = 0;
    const lecturer = await createActor('lecturer', 'failmail');
    const email = `undeliverable.${Date.now()}@example.test`;

    failNextSend = true;
    const result = await createInvitation(db, lecturer, { email });

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.failure.status).toBe(503);
    expect(result.failure.code).toBe('TECHNICAL_FAILURE');
    expect(result.failure.detail).toBe(
      'Invitation email could not be delivered',
    );

    const rows = await db
      .select()
      .from(lecturerInvitations)
      .where(sql`lower(${lecturerInvitations.email}) = ${email}`);
    expect(rows).toHaveLength(0);
  });
});

describe('previewInvitation', () => {
  test('returns valid for a pending token and 404 for an unknown token', async () => {
    sentMessages.length = 0;
    const lecturer = await createActor('lecturer', 'previewer');
    const created = await createInvitation(db, lecturer, {
      email: `preview.${Date.now()}@example.test`,
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    const token = lastToken();
    const preview = await previewInvitation(db, token);
    expect(preview.ok).toBe(true);
    if (!preview.ok) return;
    expect(preview.data.preview.status).toBe('valid');
    expect(preview.data.preview.email).toBe(created.data.email);
    expect(preview.data.preview.expiresAt).toBe(created.data.expiresAt);
    expect(preview.data.preview.onboarding).toBe('create');
    expect(preview.data.continuationSecret).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(preview.data.continuationSecret).not.toBe(token);

    const [notConsumed] = await db
      .select()
      .from(lecturerInvitations)
      .where(eq(lecturerInvitations.id, created.data.invitationId))
      .limit(1);
    expect(notConsumed?.acceptedAt).toBeNull();
    expect(notConsumed?.revokedAt).toBeNull();
    expect(notConsumed?.continuationHash).not.toBe(
      preview.data.continuationSecret,
    );

    const context = await resolveInvitationContext(
      db,
      preview.data.continuationSecret,
    );
    expect(context.ok).toBe(true);
    if (!context.ok) return;
    expect(context.data).toEqual(preview.data.preview);

    const missing = await previewInvitation(db, 'x'.repeat(43));
    expect(missing.ok).toBe(false);
    if (missing.ok) return;
    expect(missing.failure.status).toBe(404);
    expect(missing.failure.code).toBe('RESOURCE_NOT_FOUND');

    const empty = await previewInvitation(db, '');
    expect(empty.ok).toBe(false);
    if (empty.ok) return;
    expect(empty.failure).toEqual(NOT_FOUND_FAILURE);

    const malformed = await previewInvitation(db, 'not-a-valid-token');
    expect(malformed.ok).toBe(false);
    if (malformed.ok) return;
    expect(malformed.failure).toEqual(NOT_FOUND_FAILURE);
  });
});

describe('acceptInvitation', () => {
  test('promotes the Student, verifies the email, and replays with the same key', async () => {
    sentMessages.length = 0;
    const student = await createActor('student', 'promotable');
    const lecturer = await createActor('lecturer', 'accepter');

    const created = await createInvitation(db, lecturer, {
      email: student.profile.email,
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const token = lastToken();
    const idempotencyKey = 'accept-key-0000000001';

    const accepted = await acceptInvitation(
      db,
      student,
      { token },
      idempotencyKey,
    );
    expect(accepted.ok).toBe(true);
    if (!accepted.ok) return;
    expect(accepted.data.role).toBe('lecturer');
    expect(accepted.data.status).toBe('active');
    expect(accepted.data.email).toBe(student.profile.email);
    expect(JSON.stringify(accepted.data)).not.toContain(token);

    const [invitationRow] = await db
      .select()
      .from(lecturerInvitations)
      .where(eq(lecturerInvitations.id, created.data.invitationId))
      .limit(1);
    expect(invitationRow?.acceptedAt).not.toBeNull();
    expect(invitationRow?.acceptedBy).toBe(student.profileId);

    const [profileRow] = await db
      .select({ role: userProfiles.role, status: userProfiles.status })
      .from(userProfiles)
      .where(eq(userProfiles.id, student.profileId))
      .limit(1);
    expect(profileRow?.role).toBe('lecturer');
    expect(profileRow?.status).toBe('active');

    const [authUser] = await db
      .select({ emailVerified: users.emailVerified })
      .from(users)
      .where(eq(users.id, student.authUserId))
      .limit(1);
    expect(authUser?.emailVerified).toBe(true);

    const replayed = await acceptInvitation(
      db,
      student,
      { token },
      idempotencyKey,
    );
    expect(replayed.ok).toBe(true);
    if (!replayed.ok) return;
    expect(replayed.data.slug).toBe(accepted.data.slug);
  });

  test('conflicts when a consumed token is replayed with a different key', async () => {
    sentMessages.length = 0;
    const student = await createActor('student', 'conflicting');
    const lecturer = await createActor('lecturer', 'conflictissuer');

    const created = await createInvitation(db, lecturer, {
      email: student.profile.email,
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const token = lastToken();

    const first = await acceptInvitation(
      db,
      student,
      { token },
      'conflict-key-00000001',
    );
    expect(first.ok).toBe(true);

    const second = await acceptInvitation(
      db,
      student,
      { token },
      'conflict-key-00000002',
    );
    expect(second.ok).toBe(false);
    if (second.ok) return;
    expect(second.failure.status).toBe(409);
    expect(second.failure.code).toBe('IDEMPOTENCY_CONFLICT');
  });
});

describe('revokeInvitation', () => {
  test('returns 404 when a different Lecturer tries to revoke', async () => {
    sentMessages.length = 0;
    const issuer = await createActor('lecturer', 'issuer');
    const other = await createActor('lecturer', 'other');

    const created = await createInvitation(db, issuer, {
      email: `revoke.${Date.now()}@example.test`,
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    const result = await revokeInvitation(db, other, created.data.invitationId);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.failure.status).toBe(404);
    expect(result.failure.code).toBe('RESOURCE_NOT_FOUND');
  });
});

async function replyCountsForEmail(email: string) {
  const [usersRow] = await setupSql`
    SELECT count(*)::int AS count FROM app.users WHERE lower(email) = ${email}
  `;
  const [profilesRow] = await setupSql`
    SELECT count(*)::int AS count
      FROM app.user_profiles AS profile
      JOIN app.users AS auth_user ON auth_user.id = profile.auth_user_id
     WHERE lower(auth_user.email) = ${email}
  `;
  const [accountsRow] = await setupSql`
    SELECT count(*)::int AS count
      FROM app.accounts AS account
      JOIN app.users AS auth_user ON auth_user.id = account."userId"
     WHERE lower(auth_user.email) = ${email}
       AND account."providerId" = 'credential'
  `;
  return {
    users: usersRow?.count ?? 0,
    profiles: profilesRow?.count ?? 0,
    credentialAccounts: accountsRow?.count ?? 0,
  };
}

async function invitationById(invitationId: string) {
  const [row] = await db
    .select()
    .from(lecturerInvitations)
    .where(eq(lecturerInvitations.id, invitationId))
    .limit(1);
  return row;
}

const NOT_FOUND_FAILURE = {
  status: 404,
  code: 'RESOURCE_NOT_FOUND',
  detail: 'Invitation was not found',
} as const;

describe('registerInvitedLecturer', () => {
  test('previews without consuming, then provisions exactly one Lecturer', async () => {
    sentMessages.length = 0;
    const lecturer = await createActor('lecturer', 'registrar');
    const email = `new.lecturer.${Date.now()}@example.test`;
    const idempotencyKey = `register-key-${Date.now()}-0001`;
    const password = 'Correct-Horse-Battery-9';

    const created = await createInvitation(db, lecturer, { email });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const token = lastToken();

    const preview = await previewInvitation(db, token);
    expect(preview.ok).toBe(true);
    if (!preview.ok) return;
    expect(preview.data.preview).toMatchObject({
      status: 'valid',
      email,
      onboarding: 'create',
    });

    const before = await invitationById(created.data.invitationId);
    expect(before?.acceptedAt).toBeNull();
    expect(before?.revokedAt).toBeNull();

    const result = await registerInvitedLecturer(
      db,
      preview.data.continuationSecret,
      { name: 'New Lecturer', password },
      idempotencyKey,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.alreadyProvisioned).toBe(false);
    expect(result.data.profile).toMatchObject({
      email,
      name: 'New Lecturer',
      role: 'lecturer',
      status: 'active',
    });

    const counts = await replyCountsForEmail(email);
    expect(counts).toEqual({
      users: 1,
      profiles: 1,
      credentialAccounts: 1,
    });

    const [authUser] = await setupSql`
      SELECT "emailVerified" FROM app.users WHERE lower(email) = ${email}
    `;
    expect(authUser?.emailVerified).toBe(true);

    const row = await invitationById(created.data.invitationId);
    expect(row?.acceptedAt).not.toBeNull();
    expect(row?.pendingSlot).toBe(false);
    expect(row?.idempotencyHash).toBe(
      hashIdempotencyKeyForTest(idempotencyKey),
    );
    expect(JSON.stringify(row)).not.toContain(token);
    expect(JSON.stringify(result.data)).not.toContain(token);

    const consumedContext = await resolveInvitationContext(
      db,
      preview.data.continuationSecret,
    );
    expect(consumedContext.ok).toBe(false);
    if (consumedContext.ok) return;
    expect(consumedContext.failure).toEqual(NOT_FOUND_FAILURE);
  });

  test('rejects client-supplied email and role fields', async () => {
    sentMessages.length = 0;
    const lecturer = await createActor('lecturer', 'injection');
    const email = `injection.${Date.now()}@example.test`;
    const attackerEmail = `attacker.${Date.now()}@example.test`;

    const created = await createInvitation(db, lecturer, { email });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const preview = await previewInvitation(db, lastToken());
    expect(preview.ok).toBe(true);
    if (!preview.ok) return;

    const injected = await registerInvitedLecturer(
      db,
      preview.data.continuationSecret,
      {
        name: 'Injected Lecturer',
        password: 'Correct-Horse-Battery-9',
        email: attackerEmail,
        role: 'lecturer',
      } as never,
      `injection-key-${Date.now()}`,
    );

    expect(injected.ok).toBe(false);
    if (injected.ok) return;
    expect(injected.failure.status).toBe(422);
    expect(injected.failure.code).toBe('VALIDATION_FAILED');
    expect(await replyCountsForEmail(attackerEmail)).toEqual({
      users: 0,
      profiles: 0,
      credentialAccounts: 0,
    });
    const row = await invitationById(created.data.invitationId);
    expect(row?.acceptedAt).toBeNull();
  });

  test('replays the same key and rejects a different key after consumption', async () => {
    sentMessages.length = 0;
    const lecturer = await createActor('lecturer', 'registrar-replay');
    const email = `replay.lecturer.${Date.now()}@example.test`;
    const idempotencyKey = `register-replay-key-${Date.now()}`;
    const password = 'Correct-Horse-Battery-9';
    const input = { name: 'Replay Lecturer', password };

    const created = await createInvitation(db, lecturer, { email });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const preview = await previewInvitation(db, lastToken());
    expect(preview.ok).toBe(true);
    if (!preview.ok) return;

    const first = await registerInvitedLecturer(
      db,
      preview.data.continuationSecret,
      input,
      idempotencyKey,
    );
    expect(first.ok).toBe(true);
    if (!first.ok) return;

    const replay = await registerInvitedLecturer(
      db,
      preview.data.continuationSecret,
      input,
      idempotencyKey,
    );
    expect(replay.ok).toBe(true);
    if (!replay.ok) return;
    expect(replay.data.alreadyProvisioned).toBe(true);
    expect(replay.data.profile.slug).toBe(first.data.profile.slug);

    const different = await registerInvitedLecturer(
      db,
      preview.data.continuationSecret,
      input,
      `${idempotencyKey}-different`,
    );
    expect(different.ok).toBe(false);
    if (different.ok) return;
    expect(different.failure.status).toBe(409);
    expect(different.failure.code).toBe('IDEMPOTENCY_CONFLICT');

    expect(await replyCountsForEmail(email)).toEqual({
      users: 1,
      profiles: 1,
      credentialAccounts: 1,
    });
  });

  test('returns the uniform 404 for missing, expired, revoked and accepted previews', async () => {
    sentMessages.length = 0;
    const lecturer = await createActor('lecturer', 'preview-invalid');
    const emailPrefix = `preview.invalid.${Date.now()}`;

    const created = await createInvitation(db, lecturer, {
      email: `${emailPrefix}.valid@example.test`,
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    const missing = await previewInvitation(db, 'x'.repeat(43));
    expect(missing.ok).toBe(false);
    if (missing.ok) return;
    expect(missing.failure).toEqual(NOT_FOUND_FAILURE);
    expect(JSON.stringify(missing.failure)).not.toContain(emailPrefix);

    const expired = await createInvitation(db, lecturer, {
      email: `${emailPrefix}.expired@example.test`,
    });
    expect(expired.ok).toBe(true);
    if (!expired.ok) return;
    const expiredToken = lastToken();
    await setupSql`
      UPDATE app.lecturer_invitations
         SET expires_at = created_at + interval '1 millisecond'
       WHERE id = ${expired.data.invitationId}
    `;

    const revoked = await createInvitation(db, lecturer, {
      email: `${emailPrefix}.revoked@example.test`,
    });
    expect(revoked.ok).toBe(true);
    if (!revoked.ok) return;
    const revokedToken = lastToken();
    await setupSql`
      UPDATE app.lecturer_invitations
         SET revoked_at = now(), pending_slot = false
       WHERE id = ${revoked.data.invitationId}
    `;

    const accepted = await createInvitation(db, lecturer, {
      email: `${emailPrefix}.accepted@example.test`,
    });
    expect(accepted.ok).toBe(true);
    if (!accepted.ok) return;
    const acceptedToken = lastToken();
    const acceptedProfile = await createActor('student', 'accepted-target');
    await setupSql`
      UPDATE app.lecturer_invitations
         SET accepted_at = now(), accepted_by = ${acceptedProfile.profileId}, pending_slot = false
       WHERE id = ${accepted.data.invitationId}
    `;

    for (const token of [expiredToken, revokedToken, acceptedToken]) {
      const preview = await previewInvitation(db, token);
      expect(preview.ok).toBe(false);
      if (preview.ok) return;
      expect(preview.failure).toEqual(NOT_FOUND_FAILURE);
      expect(JSON.stringify(preview.failure)).not.toContain(token);
    }
  });
});

describe('existing Student promotion', () => {
  test('previews sign_in and promotes in place exactly once', async () => {
    sentMessages.length = 0;
    const student = await createActor('student', 'promotable-continuation');
    const lecturer = await createActor('lecturer', 'promoter');
    const idempotencyKey = `promote-key-${Date.now()}`;

    const created = await createInvitation(db, lecturer, {
      email: student.profile.email,
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    const preview = await previewInvitation(db, lastToken());
    expect(preview.ok).toBe(true);
    if (!preview.ok) return;
    expect(preview.data.preview.onboarding).toBe('sign_in');

    const accepted = await acceptInvitation(
      db,
      student,
      { continuationSecret: preview.data.continuationSecret },
      idempotencyKey,
    );
    expect(accepted.ok).toBe(true);
    if (!accepted.ok) return;
    expect(accepted.data.role).toBe('lecturer');
    expect(accepted.data.email).toBe(student.profile.email);

    const counts = await replyCountsForEmail(student.profile.email);
    expect(counts.users).toBe(1);
    expect(counts.profiles).toBe(1);

    const [authUser] = await setupSql`
      SELECT "emailVerified" FROM app.users WHERE id = ${student.authUserId}
    `;
    expect(authUser?.emailVerified).toBe(true);

    const row = await invitationById(created.data.invitationId);
    expect(row?.acceptedAt).not.toBeNull();
    expect(row?.acceptedBy).toBe(student.profileId);
    expect(row?.pendingSlot).toBe(false);

    const replay = await acceptInvitation(
      db,
      student,
      { continuationSecret: preview.data.continuationSecret },
      idempotencyKey,
    );
    expect(replay.ok).toBe(true);
    if (!replay.ok) return;
    expect(replay.data.slug).toBe(accepted.data.slug);
  });

  test('returns 409 for a different key and 404 for another identity', async () => {
    sentMessages.length = 0;
    const student = await createActor('student', 'promotion-conflict');
    const otherStudent = await createActor('student', 'promotion-other');
    const lecturer = await createActor('lecturer', 'promoter-conflict');

    const created = await createInvitation(db, lecturer, {
      email: student.profile.email,
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const token = lastToken();

    const first = await acceptInvitation(
      db,
      student,
      { token },
      `promotion-key-${Date.now()}-1`,
    );
    expect(first.ok).toBe(true);
    if (!first.ok) return;

    const differentKey = await acceptInvitation(
      db,
      student,
      { token },
      `promotion-key-${Date.now()}-2`,
    );
    expect(differentKey.ok).toBe(false);
    if (differentKey.ok) return;
    expect(differentKey.failure.status).toBe(409);
    expect(differentKey.failure.code).toBe('IDEMPOTENCY_CONFLICT');

    const otherIdentity = await acceptInvitation(
      db,
      otherStudent,
      { token },
      `promotion-key-${Date.now()}-3`,
    );
    expect(otherIdentity.ok).toBe(false);
    if (otherIdentity.ok) return;
    expect(otherIdentity.failure.status).toBe(404);
    expect(otherIdentity.failure.code).toBe('RESOURCE_NOT_FOUND');
  });

  test('rejects a Student who gained practice history after the invitation', async () => {
    sentMessages.length = 0;
    const student = await createActor('student', 'late-history');
    const lecturer = await createActor('lecturer', 'late-history-issuer');

    const created = await createInvitation(db, lecturer, {
      email: student.profile.email,
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const token = lastToken();

    const fixture = await createPublishedConversationFixture(setupSql);
    await createConversationSession(setupSql, {
      studentId: student.profileId,
      unitVersionId: fixture.unitVersionId,
      scenarioVersionId: fixture.scenarioVersionId,
      activityConfigurationVersionId: fixture.configurationVersionId,
      aiConfigurationVersionId: fixture.aiConfigurationVersionId,
    });

    const accepted = await acceptInvitation(
      db,
      student,
      { token },
      `late-history-key-${Date.now()}`,
    );
    expect(accepted.ok).toBe(false);
    if (accepted.ok) return;
    expect(accepted.failure.status).toBe(409);
    expect(accepted.failure.code).toBe('INVITATION_INVALID');

    const [profileRow] = await setupSql`
      SELECT role FROM app.user_profiles WHERE id = ${student.profileId}
    `;
    expect(profileRow?.role).toBe('student');
    const row = await invitationById(created.data.invitationId);
    expect(row?.acceptedAt).toBeNull();
  });

  test('returns 403 and does not consume when the signed-in email differs', async () => {
    sentMessages.length = 0;
    const invited = await createActor('student', 'invited-email');
    const other = await createActor('student', 'other-email');
    const lecturer = await createActor('lecturer', 'mismatch-issuer');

    const created = await createInvitation(db, lecturer, {
      email: invited.profile.email,
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const token = lastToken();

    const mismatch = await acceptInvitation(
      db,
      other,
      { token },
      `mismatch-key-${Date.now()}`,
    );
    expect(mismatch.ok).toBe(false);
    if (mismatch.ok) return;
    expect(mismatch.failure.status).toBe(403);
    expect(mismatch.failure.code).toBe('PERMISSION_DENIED');

    const row = await invitationById(created.data.invitationId);
    expect(row?.acceptedAt).toBeNull();
    const [otherProfile] = await setupSql`
      SELECT role FROM app.user_profiles WHERE id = ${other.profileId}
    `;
    expect(otherProfile?.role).toBe('student');
  });

  test('rejects an invitation to an already-active Lecturer', async () => {
    sentMessages.length = 0;
    const lecturer = await createActor('lecturer', 'active-issuer');
    const activeLecturer = await createActor('lecturer', 'active-target');

    const created = await createInvitation(db, lecturer, {
      email: activeLecturer.profile.email,
    });
    expect(created.ok).toBe(false);
    if (created.ok) return;
    expect(created.failure.status).toBe(409);
    expect(created.failure.code).toBe('INVALID_TRANSITION');
  });
});

describe('token lifecycle and cookie policy', () => {
  test('preview and context never consume; the continuation cookie is scoped', () => {
    const secret = 'a'.repeat(43);
    const previous = process.env.BETTER_AUTH_URL;

    try {
      process.env.BETTER_AUTH_URL = 'http://localhost:3000';
      const httpCookie = continuationCookie(secret);
      expect(httpCookie).toContain(
        `${INVITATION_CONTINUATION_COOKIE}=${secret}`,
      );
      expect(httpCookie).toContain('Max-Age=1800');
      expect(httpCookie).toContain('Path=/');
      expect(httpCookie).toContain('HttpOnly');
      expect(httpCookie).toContain('SameSite=Lax');
      expect(httpCookie).not.toContain('Secure');

      process.env.BETTER_AUTH_URL = 'https://i-serve.example';
      expect(continuationCookie(secret)).toContain('Secure');

      const cleared = clearContinuationCookie();
      expect(cleared).toContain('Max-Age=0');
      expect(cleared).toContain('HttpOnly');
      expect(cleared).toContain('SameSite=Lax');
    } finally {
      process.env.BETTER_AUTH_URL = previous;
    }
  });

  test('lists only delivered rows and never reports an expired row as pending', async () => {
    sentMessages.length = 0;
    const lecturer = await createActor('lecturer', 'lister');

    const pendingDeliveryEmail = `pending.delivery.${Date.now()}@example.test`;
    await db.insert(lecturerInvitations).values({
      issuedBy: lecturer.profileId,
      email: pendingDeliveryEmail,
      tokenHash: hashInvitationToken(createInvitationToken().token),
      expiresAt: new Date(Date.now() + 86_400_000),
      deliveryState: 'pending_delivery',
      pendingSlot: false,
    });

    const expired = await createInvitation(db, lecturer, {
      email: `expired.list.${Date.now()}@example.test`,
    });
    expect(expired.ok).toBe(true);
    if (!expired.ok) return;
    await setupSql`
      UPDATE app.lecturer_invitations
         SET expires_at = created_at + interval '1 millisecond',
             pending_slot = false
       WHERE id = ${expired.data.invitationId}
    `;

    const listed = await listInvitations(
      db,
      new URLSearchParams({ page: '1', pageSize: '100' }),
    );
    expect(listed.ok).toBe(true);
    if (!listed.ok) return;

    expect(
      listed.data.items.some((item) => item.email === pendingDeliveryEmail),
    ).toBe(false);
    const expiredItem = listed.data.items.find(
      (item) => item.invitationId === expired.data.invitationId,
    );
    expect(expiredItem?.status).toBe('expired');
    expect(
      listed.data.items.every(
        (item) =>
          item.status !== 'pending' || item.email !== pendingDeliveryEmail,
      ),
    ).toBe(true);
  });
});

function hashIdempotencyKeyForTest(idempotencyKey: string): string {
  return createHash('sha256').update(idempotencyKey).digest('hex');
}
