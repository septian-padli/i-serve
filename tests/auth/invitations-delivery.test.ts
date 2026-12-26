import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { SQL } from 'bun';
import { createHash } from 'node:crypto';
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { eq, sql } from 'drizzle-orm';
import { assertIsolatedTestDatabase } from '../../scripts/database/guard';
import { runMigrations } from '../../scripts/database/migrate';
import { profileSchema } from '../../src/contracts/dto';
import type { CurrentIdentity } from '../../src/infrastructure/auth/guard';
import {
  createDatabaseClient,
  type DatabaseClient,
} from '../../src/infrastructure/database/client';
import { lecturerInvitations } from '../../src/infrastructure/database/schema';
import {
  setMailer,
  type EmailMessage,
  type Mailer,
} from '../../src/infrastructure/email';
import {
  createInvitation,
  previewInvitation,
} from '../../src/features/invitations/invitation-service';
import { newUserSlug } from '../database/helpers';

const originalDevUrl = process.env.DATABASE_URL;
const testUrl = process.env.TEST_DATABASE_URL;

if (!testUrl) throw new Error('TEST_DATABASE_URL is required');
if (!originalDevUrl) throw new Error('DATABASE_URL is required');
assertIsolatedTestDatabase(testUrl, originalDevUrl);
process.env.DATABASE_URL = testUrl;

const MIGRATIONS_DIR = resolve(import.meta.dir, '../../drizzle');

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
  const authUserId = `auth_delivery_${suffix}`;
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

function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

async function rawInvitationInsert(values: {
  issuedBy: string;
  email: string;
  tokenHash?: string;
  deliveryState?: string;
  continuationHash?: string | null;
  continuationExpiresAt?: Date | null;
}): Promise<void> {
  const tokenHash = values.tokenHash ?? sha256(`token-${crypto.randomUUID()}`);
  const deliveryState = values.deliveryState ?? 'delivered';
  const continuationHash = values.continuationHash ?? null;
  const continuationExpiresAt = values.continuationExpiresAt ?? null;
  await setupSql`
    INSERT INTO app.lecturer_invitations
      (issued_by, email, token_hash, expires_at, delivery_state,
       continuation_hash, continuation_expires_at)
    VALUES (
      ${values.issuedBy}, ${values.email}, ${tokenHash},
      now() + interval '7 days', ${deliveryState},
      ${continuationHash}, ${continuationExpiresAt}
    )
  `;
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

describe('delivery lifecycle', () => {
  test('sends the replacement email before revoking the old pending row', async () => {
    sentMessages.length = 0;
    const lecturer = await createActor('lecturer', 'reissue');
    const email = `reissue.${Date.now()}@example.test`;

    const first = await createInvitation(db, lecturer, { email });
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    const firstToken = lastToken();

    const observations: Array<{
      deliveredNotRevoked: number;
      pendingDelivery: number;
    }> = [];
    setMailer({
      async send(message) {
        const rows = await db
          .select()
          .from(lecturerInvitations)
          .where(eq(lecturerInvitations.email, email));
        observations.push({
          deliveredNotRevoked: rows.filter(
            (row) =>
              row.deliveryState === 'delivered' &&
              row.revokedAt === null &&
              row.acceptedAt === null,
          ).length,
          pendingDelivery: rows.filter(
            (row) => row.deliveryState === 'pending_delivery',
          ).length,
        });
        sentMessages.push(message);
      },
    });

    try {
      const second = await createInvitation(db, lecturer, {
        email: email.toUpperCase(),
      });
      expect(second.ok).toBe(true);
      if (!second.ok) return;
    } finally {
      setMailer(fakeMailer);
    }

    // At SMTP hand-off the old delivered row was still usable and the new row
    // was still invisible.
    expect(observations).toHaveLength(1);
    expect(observations[0]).toEqual({
      deliveredNotRevoked: 1,
      pendingDelivery: 1,
    });

    const rows = await db
      .select()
      .from(lecturerInvitations)
      .where(eq(lecturerInvitations.email, email));
    expect(rows).toHaveLength(2);
    const oldRow = rows.find((row) => row.id === first.data.invitationId);
    const newRow = rows.find((row) => row.id !== first.data.invitationId);
    expect(oldRow?.revokedAt).not.toBeNull();
    expect(oldRow?.pendingSlot).toBe(false);
    expect(newRow?.deliveryState).toBe('delivered');
    expect(newRow?.pendingSlot).toBe(true);
    expect(newRow?.revokedAt).toBeNull();
    expect(rows.filter((row) => row.pendingSlot)).toHaveLength(1);

    // The old token is no longer usable; the replacement token is.
    const oldPreview = await previewInvitation(db, firstToken);
    expect(oldPreview.ok).toBe(false);
    const newPreview = await previewInvitation(db, lastToken());
    expect(newPreview.ok).toBe(true);
  });

  test('SMTP failure on a replacement preserves the old usable invitation', async () => {
    sentMessages.length = 0;
    const lecturer = await createActor('lecturer', 'reissue-failure');
    const email = `reissue.failure.${Date.now()}@example.test`;

    const first = await createInvitation(db, lecturer, { email });
    expect(first.ok).toBe(true);
    if (!first.ok) return;

    failNextSend = true;
    const second = await createInvitation(db, lecturer, { email });
    expect(second.ok).toBe(false);
    if (second.ok) return;
    expect(second.failure.status).toBe(503);
    expect(second.failure.code).toBe('TECHNICAL_FAILURE');

    const rows = await db
      .select()
      .from(lecturerInvitations)
      .where(eq(lecturerInvitations.email, email));
    expect(rows).toHaveLength(1);
    expect(rows[0]?.id).toBe(first.data.invitationId);
    expect(rows[0]?.deliveryState).toBe('delivered');
    expect(rows[0]?.pendingSlot).toBe(true);
    expect(rows[0]?.revokedAt).toBeNull();
  });

  test('SMTP failure on a first invitation leaves no usable row', async () => {
    sentMessages.length = 0;
    const lecturer = await createActor('lecturer', 'first-failure');
    const email = `first.failure.${Date.now()}@example.test`;

    failNextSend = true;
    const result = await createInvitation(db, lecturer, { email });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.failure.status).toBe(503);

    const rows = await db
      .select()
      .from(lecturerInvitations)
      .where(eq(lecturerInvitations.email, email));
    expect(rows).toHaveLength(0);
  });
});

describe('database integrity constraints', () => {
  test('the partial unique index rejects a second pending slot per email', async () => {
    const lecturer = await createActor('lecturer', 'index');
    const email = `index.${Date.now()}@example.test`;

    await rawInvitationInsert({
      issuedBy: lecturer.profileId,
      email,
    });
    await setupSql`
      UPDATE app.lecturer_invitations
         SET pending_slot = true
       WHERE lower(email) = ${email}
    `;

    let error: unknown;
    try {
      await rawInvitationInsert({
        issuedBy: lecturer.profileId,
        email: email.toUpperCase(),
      });
      await setupSql`
        UPDATE app.lecturer_invitations
           SET pending_slot = true
         WHERE lower(email) = ${email}
           AND pending_slot = false
      `;
    } catch (caught) {
      error = caught;
    }

    const failure = error as { errno?: string; constraint?: string };
    expect(failure.errno).toBe('23505');
    expect(failure.constraint).toBe(
      'lecturer_invitations_one_pending_email_key',
    );

    const rows = await db
      .select()
      .from(lecturerInvitations)
      .where(sql`lower(${lecturerInvitations.email}) = ${email}`);
    expect(rows).toHaveLength(2);
    expect(rows.filter((row) => row.pendingSlot)).toHaveLength(1);
  });

  test('delivery_state rejects unknown values', async () => {
    const lecturer = await createActor('lecturer', 'state');
    let error: unknown;
    try {
      await rawInvitationInsert({
        issuedBy: lecturer.profileId,
        email: `state.${Date.now()}@example.test`,
        deliveryState: 'unknown_state',
      });
    } catch (caught) {
      error = caught;
    }

    const failure = error as { errno?: string; constraint?: string };
    expect(failure.errno).toBe('23514');
    expect(failure.constraint).toBe('lecturer_invitations_delivery_state_chk');
  });

  test('continuation hash and expiry are both null or both present', async () => {
    const lecturer = await createActor('lecturer', 'continuation');
    const email = `continuation.${Date.now()}@example.test`;
    const future = new Date(Date.now() + 60 * 60 * 1000);

    const hashOnly = await captureError(() =>
      rawInvitationInsert({
        issuedBy: lecturer.profileId,
        email: `${email}.hash`,
        continuationHash: sha256('continuation-secret'),
      }),
    );
    expect(hashOnly?.errno).toBe('23514');
    expect(hashOnly?.constraint).toBe('lecturer_invitations_continuation_chk');

    const expiryOnly = await captureError(() =>
      rawInvitationInsert({
        issuedBy: lecturer.profileId,
        email: `${email}.expiry`,
        continuationExpiresAt: future,
      }),
    );
    expect(expiryOnly?.errno).toBe('23514');
    expect(expiryOnly?.constraint).toBe(
      'lecturer_invitations_continuation_chk',
    );

    await rawInvitationInsert({
      issuedBy: lecturer.profileId,
      email: `${email}.valid`,
      continuationHash: sha256('continuation-valid'),
      continuationExpiresAt: future,
    });
    const [valid] = await db
      .select()
      .from(lecturerInvitations)
      .where(eq(lecturerInvitations.email, `${email}.valid`));
    expect(valid?.continuationHash).not.toBeNull();
    expect(valid?.continuationExpiresAt).not.toBeNull();
  });
});

async function captureError(
  work: () => Promise<void>,
): Promise<{ errno?: string; constraint?: string } | null> {
  try {
    await work();
    return null;
  } catch (error) {
    return error as { errno?: string; constraint?: string };
  }
}

describe('migration backfill', () => {
  test('0007 backfills one usable pending slot from legacy rows', async () => {
    // Rebuild the pre-0007 schema in the isolated database. This runs last in
    // the file, after the application tests above.
    await setupSql`DROP SCHEMA IF EXISTS app CASCADE`;
    await setupSql`DROP SCHEMA IF EXISTS drizzle CASCADE`;
    await setupSql`DROP SCHEMA IF EXISTS pgboss CASCADE`;

    const temporaryMigrations = mkdtempSync(
      join(tmpdir(), 'iserve-invitation-migrations-'),
    );
    try {
      const journal = JSON.parse(
        readFileSync(join(MIGRATIONS_DIR, 'meta/_journal.json'), 'utf8'),
      ) as {
        entries: Array<{ idx: number; tag: string }>;
      };
      journal.entries = journal.entries.filter((entry) => entry.idx <= 6);
      mkdirSync(join(temporaryMigrations, 'meta'), { recursive: true });
      writeFileSync(
        join(temporaryMigrations, 'meta/_journal.json'),
        JSON.stringify(journal),
      );
      for (const entry of journal.entries) {
        copyFileSync(
          join(MIGRATIONS_DIR, `${entry.tag}.sql`),
          join(temporaryMigrations, `${entry.tag}.sql`),
        );
      }

      await runMigrations(testUrl, temporaryMigrations);

      const authUserId = `auth_legacy_${Date.now()}`;
      await setupSql`
        INSERT INTO app.users ("id", "name", "email", "emailVerified", "createdAt", "updatedAt")
        VALUES (${authUserId}, 'Legacy Lecturer', ${`legacy.${Date.now()}@example.test`}, true, now(), now())
      `;
      const [profile] = await setupSql`
        INSERT INTO app.user_profiles (auth_user_id, slug, role, status)
        VALUES (${authUserId}, ${newUserSlug()}, 'lecturer', 'active')
        RETURNING id
      `;

      const email = `backfill.${Date.now()}@example.test`;
      await setupSql`
        INSERT INTO app.lecturer_invitations
          (issued_by, email, token_hash, created_at, expires_at)
        VALUES (
          ${profile.id}, ${email}, ${sha256('legacy-old')},
          now() - interval '2 days', now() + interval '5 days'
        )
      `;
      await setupSql`
        INSERT INTO app.lecturer_invitations
          (issued_by, email, token_hash, created_at, expires_at)
        VALUES (
          ${profile.id}, ${email}, ${sha256('legacy-new')},
          now() - interval '1 day', now() + interval '6 days'
        )
      `;

      await runMigrations(testUrl);

      const rows = await db
        .select()
        .from(lecturerInvitations)
        .where(eq(lecturerInvitations.email, email));
      expect(rows).toHaveLength(2);
      expect(rows.filter((row) => row.pendingSlot)).toHaveLength(1);
      expect(rows.every((row) => row.deliveryState === 'delivered')).toBe(true);
      expect(rows.every((row) => row.continuationHash === null)).toBe(true);
      const slotted = rows.find((row) => row.pendingSlot);
      expect(slotted?.id).toBe(
        rows.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0]
          ?.id,
      );
    } finally {
      rmSync(temporaryMigrations, { recursive: true, force: true });
    }
  });
});
