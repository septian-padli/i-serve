import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { SQL } from 'bun';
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
  INVITATION_TTL_MS,
  MAX_CREATES_PER_HOUR,
  acceptInvitation,
  createInvitation,
  previewInvitation,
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
    expect(email.text).toContain('2026-12-19');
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

  test('rate limits the sixth create within an hour', async () => {
    sentMessages.length = 0;
    const lecturer = await createActor('lecturer', 'limited');

    for (let index = 0; index < MAX_CREATES_PER_HOUR; index += 1) {
      const result = await createInvitation(db, lecturer, {
        email: `limit.${index}.${Date.now()}@example.test`,
      });
      expect(result.ok).toBe(true);
    }

    const sixth = await createInvitation(db, lecturer, {
      email: `limit.sixth.${Date.now()}@example.test`,
    });
    expect(sixth.ok).toBe(false);
    if (sixth.ok) return;
    expect(sixth.failure.status).toBe(429);
    expect(sixth.failure.code).toBe('RATE_LIMITED');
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
    expect(preview.data.status).toBe('valid');
    expect(preview.data.expiresAt).toBe(created.data.expiresAt);

    const missing = await previewInvitation(db, 'x'.repeat(43));
    expect(missing.ok).toBe(false);
    if (missing.ok) return;
    expect(missing.failure.status).toBe(404);
    expect(missing.failure.code).toBe('RESOURCE_NOT_FOUND');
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

    const accepted = await acceptInvitation(db, student, token, idempotencyKey);
    expect(accepted.ok).toBe(true);
    if (!accepted.ok) return;
    expect(accepted.data.role).toBe('lecturer');
    expect(accepted.data.status).toBe('active');
    expect(accepted.data.email).toBe(student.profile.email);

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

    const replayed = await acceptInvitation(db, student, token, idempotencyKey);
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
      token,
      'conflict-key-00000001',
    );
    expect(first.ok).toBe(true);

    const second = await acceptInvitation(
      db,
      student,
      token,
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
