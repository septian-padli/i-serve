import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { SQL } from 'bun';
import { createHash } from 'node:crypto';
import { eq } from 'drizzle-orm';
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
} from '../../src/infrastructure/database/schema';
import {
  setMailer,
  type EmailMessage,
  type Mailer,
} from '../../src/infrastructure/email';
import {
  acceptInvitation,
  createInvitation,
  previewInvitation,
  registerInvitedLecturer,
  revokeInvitation,
} from '../../src/features/invitations/invitation-service';
import { newUserSlug } from '../database/helpers';

const originalDevUrl = process.env.DATABASE_URL;
const testUrl = process.env.TEST_DATABASE_URL;

if (!testUrl) throw new Error('TEST_DATABASE_URL is required');
if (!originalDevUrl) throw new Error('DATABASE_URL is required');
assertIsolatedTestDatabase(testUrl, originalDevUrl);
process.env.DATABASE_URL = testUrl;

let setupSql: SQL;
let client: DatabaseClient;
let db: DatabaseClient['db'];
let actorCounter = 0;

const sentMessages: EmailMessage[] = [];
const fakeMailer: Mailer = {
  async send(message) {
    sentMessages.push(message);
  },
};

async function createActor(
  role: 'student' | 'lecturer',
  label = 'actor',
): Promise<CurrentIdentity> {
  const suffix = `${Date.now().toString(36)}${actorCounter++}`;
  const authUserId = `auth_concurrent_${suffix}`;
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

  return {
    authUserId,
    profileId: row.id,
    sessionId: `ses_${suffix}`,
    profile: profileSchema.parse({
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
    }),
  };
}

function lastToken(): string {
  const message = sentMessages.at(-1);
  if (!message) throw new Error('No invitation email was sent');
  const match = /\/invite\?token=([A-Za-z0-9_-]+)/.exec(message.text);
  if (!match) throw new Error('Invitation email has no invite token');
  return decodeURIComponent(match[1]);
}

function idempotencyHash(key: string): string {
  return createHash('sha256').update(key).digest('hex');
}

async function countsForEmail(email: string) {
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
  `;
  return {
    users: usersRow?.count ?? 0,
    profiles: profilesRow?.count ?? 0,
    credentialAccounts: accountsRow?.count ?? 0,
  };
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

describe('concurrent invitation consumption', () => {
  test('two concurrent registrations create exactly one account and profile', async () => {
    sentMessages.length = 0;
    const lecturer = await createActor(
      'lecturer',
      'concurrent-register-issuer',
    );
    const email = `concurrent.register.${Date.now()}@example.test`;
    const password = 'Correct-Horse-Battery-9';

    const created = await createInvitation(db, lecturer, { email });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const preview = await previewInvitation(db, lastToken());
    expect(preview.ok).toBe(true);
    if (!preview.ok) return;

    const input = { name: 'Concurrent Lecturer', password };
    const results = await Promise.all([
      registerInvitedLecturer(
        db,
        preview.data.continuationSecret,
        input,
        `concurrent-register-a-${Date.now()}`,
      ),
      registerInvitedLecturer(
        db,
        preview.data.continuationSecret,
        input,
        `concurrent-register-b-${Date.now()}`,
      ),
    ]);

    const successes = results.filter((result) => result.ok);
    expect(successes).toHaveLength(1);
    expect(
      results.every(
        (result) =>
          result.ok ||
          result.failure.status === 404 ||
          result.failure.status === 409,
      ),
    ).toBe(true);

    expect(await countsForEmail(email)).toEqual({
      users: 1,
      profiles: 1,
      credentialAccounts: 1,
    });
    const [row] = await db
      .select()
      .from(lecturerInvitations)
      .where(eq(lecturerInvitations.id, created.data.invitationId));
    expect(row.acceptedAt).not.toBeNull();
    expect(row.acceptedBy).not.toBeNull();
  });

  test('two concurrent acceptances promote once and replay with the same key', async () => {
    sentMessages.length = 0;
    const student = await createActor('student', 'concurrent-accept');
    const lecturer = await createActor('lecturer', 'concurrent-accept-issuer');
    const key = `concurrent-accept-key-${Date.now()}`;

    const created = await createInvitation(db, lecturer, {
      email: student.profile.email,
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const token = lastToken();

    const results = await Promise.all([
      acceptInvitation(db, student, { token }, key),
      acceptInvitation(db, student, { token }, key),
    ]);
    expect(results.every((result) => result.ok)).toBe(true);

    const [profileRow] = await db
      .select()
      .from(userProfiles)
      .where(eq(userProfiles.id, student.profileId));
    expect(profileRow.role).toBe('lecturer');

    const rows = await db
      .select()
      .from(lecturerInvitations)
      .where(eq(lecturerInvitations.id, created.data.invitationId));
    expect(rows).toHaveLength(1);
    expect(rows[0]?.acceptedAt).not.toBeNull();
    expect(rows[0]?.acceptedBy).toBe(student.profileId);
    expect(rows[0]?.idempotencyHash).toBe(idempotencyHash(key));
  });

  test('concurrent reissues leave exactly one usable pending row', async () => {
    sentMessages.length = 0;
    const lecturer = await createActor('lecturer', 'concurrent-reissue');
    const email = `concurrent.reissue.${Date.now()}@example.test`;

    const results = await Promise.all([
      createInvitation(db, lecturer, { email }),
      createInvitation(db, lecturer, { email }),
    ]);
    expect(results.some((result) => result.ok)).toBe(true);

    const rows = await db
      .select()
      .from(lecturerInvitations)
      .where(eq(lecturerInvitations.email, email));

    const usable = rows.filter(
      (row) =>
        row.deliveryState === 'delivered' &&
        row.pendingSlot &&
        row.acceptedAt === null &&
        row.revokedAt === null &&
        row.expiresAt.getTime() > Date.now(),
    );
    expect(usable).toHaveLength(1);
    expect(
      rows.filter(
        (row) => row.deliveryState === 'delivered' && row.pendingSlot,
      ),
    ).toHaveLength(1);
    expect(
      rows.filter(
        (row) =>
          row.deliveryState === 'delivered' &&
          row.acceptedAt === null &&
          row.revokedAt === null &&
          !row.pendingSlot,
      ),
    ).toHaveLength(0);

    const [pendingDelivery] = await setupSql`
      SELECT count(*)::int AS count
        FROM app.lecturer_invitations
       WHERE lower(email) = ${email}
         AND delivery_state = 'pending_delivery'
    `;
    expect(pendingDelivery?.count ?? 0).toBe(0);
  });
});

describe('durable idempotency across a process restart', () => {
  test('replays a completed registration from the database after re-import', async () => {
    sentMessages.length = 0;
    const lecturer = await createActor('lecturer', 'restart-issuer');
    const email = `restart.lecturer.${Date.now()}@example.test`;
    const key = `restart-key-${Date.now()}`;
    const input = {
      name: 'Restarted Lecturer',
      password: 'Correct-Horse-Battery-9',
    };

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
      key,
    );
    expect(first.ok).toBe(true);
    if (!first.ok) return;

    const servicePath = '../../src/features/invitations/invitation-service';
    const restarted = (await import(
      `${servicePath}?restart=${Date.now()}`
    )) as typeof import('../../src/features/invitations/invitation-service');

    const replay = await restarted.registerInvitedLecturer(
      db,
      preview.data.continuationSecret,
      input,
      key,
    );
    expect(replay.ok).toBe(true);
    if (!replay.ok) return;
    expect(replay.data.alreadyProvisioned).toBe(true);
    expect(replay.data.profile.slug).toBe(first.data.profile.slug);
    expect(await countsForEmail(email)).toEqual({
      users: 1,
      profiles: 1,
      credentialAccounts: 1,
    });
  });
});

describe('failure invariants', () => {
  test('a revoked invitation grants no account and no privilege', async () => {
    sentMessages.length = 0;
    const lecturer = await createActor('lecturer', 'invariant-issuer');
    const email = `revoked.register.${Date.now()}@example.test`;

    const created = await createInvitation(db, lecturer, { email });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const preview = await previewInvitation(db, lastToken());
    expect(preview.ok).toBe(true);
    if (!preview.ok) return;

    const revoked = await revokeInvitation(
      db,
      lecturer,
      created.data.invitationId,
    );
    expect(revoked.ok).toBe(true);

    const attempted = await registerInvitedLecturer(
      db,
      preview.data.continuationSecret,
      { name: 'Revoked Lecturer', password: 'Correct-Horse-Battery-9' },
      `revoked-key-${Date.now()}`,
    );
    expect(attempted.ok).toBe(false);
    if (attempted.ok) return;
    expect(attempted.failure.status).toBe(404);

    expect(await countsForEmail(email)).toEqual({
      users: 0,
      profiles: 0,
      credentialAccounts: 0,
    });
  });

  test('leaves no auth user without a profile or accepted invitation without one', async () => {
    const [usersWithoutProfile] = await setupSql`
      SELECT count(*)::int AS count
        FROM app.users AS auth_user
        LEFT JOIN app.user_profiles AS profile
          ON profile.auth_user_id = auth_user.id
       WHERE profile.id IS NULL
    `;
    expect(usersWithoutProfile?.count ?? 0).toBe(0);

    const [acceptedWithoutProfile] = await setupSql`
      SELECT count(*)::int AS count
        FROM app.lecturer_invitations AS invitation
        LEFT JOIN app.user_profiles AS profile
          ON profile.id = invitation.accepted_by
       WHERE invitation.accepted_at IS NOT NULL
         AND profile.id IS NULL
    `;
    expect(acceptedWithoutProfile?.count ?? 0).toBe(0);

    const [privilegedWithoutInvitation] = await setupSql`
      SELECT count(*)::int AS count
        FROM app.user_profiles AS profile
        JOIN app.users AS auth_user ON auth_user.id = profile.auth_user_id
       WHERE profile.role = 'lecturer'
         AND (
           lower(auth_user.email) LIKE 'concurrent.register.%'
           OR lower(auth_user.email) LIKE 'concurrent.accept.%'
           OR lower(auth_user.email) LIKE 'restart.lecturer.%'
         )
         AND NOT EXISTS (
           SELECT 1
             FROM app.lecturer_invitations AS invitation
            WHERE invitation.accepted_by = profile.id
              AND invitation.accepted_at IS NOT NULL
         )
    `;
    expect(privilegedWithoutInvitation?.count ?? 0).toBe(0);
  });
});
