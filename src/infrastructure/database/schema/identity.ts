import { sql } from 'drizzle-orm';
import {
  check,
  foreignKey,
  index,
  boolean,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import {
  appSchema,
  createdAt,
  isUserSlug,
  oneOf,
  uuidPk,
  updatedAt,
} from './common';

/**
 * Better Auth core tables, generated from better-auth 1.7.30 `getSchema()` with
 * `drizzleAdapter(..., { provider: "pg", usePlural: true })`.
 *
 * Physical names follow the library contract: plural table names and camelCase
 * column names (DB-21 library mapping exception). The auth runtime must pass the
 * same `usePlural: true` option. Do not rename these columns by hand.
 */
export const users = appSchema.table('users', {
  id: text().primaryKey(),
  name: text().notNull(),
  email: text().notNull().unique(),
  emailVerified: boolean('emailVerified').notNull().default(false),
  image: text(),
  createdAt: timestamp('createdAt', {
    withTimezone: true,
    mode: 'date',
  }).notNull(),
  updatedAt: timestamp('updatedAt', {
    withTimezone: true,
    mode: 'date',
  }).notNull(),
});

export const accounts = appSchema.table(
  'accounts',
  {
    id: text().primaryKey(),
    accountId: text('accountId').notNull(),
    providerId: text('providerId').notNull(),
    userId: text('userId').notNull(),
    accessToken: text('accessToken'),
    refreshToken: text('refreshToken'),
    idToken: text('idToken'),
    accessTokenExpiresAt: timestamp('accessTokenExpiresAt', {
      withTimezone: true,
      mode: 'date',
    }),
    refreshTokenExpiresAt: timestamp('refreshTokenExpiresAt', {
      withTimezone: true,
      mode: 'date',
    }),
    scope: text(),
    password: text(),
    createdAt: timestamp('createdAt', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
    updatedAt: timestamp('updatedAt', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
  },
  (table) => [
    index('accounts_user_id_idx').on(table.userId),
    uniqueIndex('accounts_provider_account_key').on(
      table.providerId,
      table.accountId,
    ),
    /**
     * One credential account and at most one Google identity per application
     * user. The provider/account key above stops one identity from attaching to
     * two users; this partial index stops two identities of the same kind from
     * attaching to one user, including two concurrent link flows.
     */
    uniqueIndex('accounts_user_provider_key')
      .on(table.userId, table.providerId)
      .where(sql`${table.providerId} IN ('credential', 'google')`),
    foreignKey({
      name: 'accounts_user_id_fk',
      columns: [table.userId],
      foreignColumns: [users.id],
    })
      .onDelete('cascade')
      .onUpdate('restrict'),
  ],
);

export const authSessions = appSchema.table(
  'sessions',
  {
    id: text().primaryKey(),
    expiresAt: timestamp('expiresAt', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
    token: text().notNull().unique(),
    createdAt: timestamp('createdAt', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
    updatedAt: timestamp('updatedAt', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
    ipAddress: text('ipAddress'),
    userAgent: text('userAgent'),
    userId: text('userId').notNull(),
  },
  (table) => [
    index('sessions_user_id_idx').on(table.userId),
    index('sessions_expires_at_idx').on(table.expiresAt),
    foreignKey({
      name: 'sessions_user_id_fk',
      columns: [table.userId],
      foreignColumns: [users.id],
    })
      .onDelete('cascade')
      .onUpdate('restrict'),
  ],
);

export const verifications = appSchema.table(
  'verifications',
  {
    id: text().primaryKey(),
    identifier: text().notNull(),
    value: text().notNull(),
    expiresAt: timestamp('expiresAt', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
    createdAt: timestamp('createdAt', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
    updatedAt: timestamp('updatedAt', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
  },
  (table) => [
    index('verifications_identifier_idx').on(table.identifier),
    index('verifications_expires_at_idx').on(table.expiresAt),
  ],
);

/** Application identity, role and opaque route slug. Owns no credentials. */
export const userProfiles = appSchema.table(
  'user_profiles',
  {
    id: uuidPk(),
    authUserId: text('auth_user_id'),
    slug: text().notNull(),
    role: text().notNull(),
    status: text().notNull(),
    preferredLocale: text('preferred_locale'),
    preferredTheme: text('preferred_theme').notNull().default('dark'),
    preferredTimeZone: text('preferred_time_zone')
      .notNull()
      .default('Asia/Makassar'),
    statusChangedAt: timestamp('status_changed_at', {
      withTimezone: true,
      mode: 'date',
    })
      .notNull()
      .defaultNow(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    unique('user_profiles_auth_user_id_key').on(table.authUserId),
    unique('user_profiles_slug_key').on(table.slug),
    index('user_profiles_role_status_id_idx').on(
      table.role,
      table.status,
      table.id,
    ),
    foreignKey({
      name: 'user_profiles_auth_user_id_fk',
      columns: [table.authUserId],
      foreignColumns: [users.id],
    })
      .onDelete('restrict')
      .onUpdate('restrict'),
    check('user_profiles_id_uuidv7_chk', sql`app.uuid_v7_valid(${table.id})`),
    check('user_profiles_role_chk', oneOf(table.role, ['student', 'lecturer'])),
    check(
      'user_profiles_status_chk',
      oneOf(table.status, ['active', 'inactive']),
    ),
    check(
      'user_profiles_active_link_chk',
      sql`${table.status} <> 'active' OR ${table.authUserId} IS NOT NULL`,
    ),
    check(
      'user_profiles_locale_chk',
      sql`${table.preferredLocale} IS NULL OR ${table.preferredLocale} IN ('en', 'id')`,
    ),
    check(
      'user_profiles_theme_chk',
      oneOf(table.preferredTheme, ['dark', 'light']),
    ),
    check(
      'user_profiles_time_zone_chk',
      oneOf(table.preferredTimeZone, [
        'Asia/Jakarta',
        'Asia/Makassar',
        'Asia/Jayapura',
      ]),
    ),
    check('user_profiles_slug_chk', isUserSlug(table.slug)),
  ],
);

/** Single-use authorized Lecturer invitation. Raw token is never stored. */
export const lecturerInvitations = appSchema.table(
  'lecturer_invitations',
  {
    id: uuidPk(),
    issuedBy: uuid('issued_by').notNull(),
    acceptedBy: uuid('accepted_by'),
    email: text().notNull(),
    tokenHash: text('token_hash').notNull(),
    /**
     * Internal delivery lifecycle. A row only becomes `delivered` after the
     * relay accepted the message and the finalization transaction committed;
     * `pending_delivery` rows are never exposed or usable.
     */
    deliveryState: text('delivery_state').notNull().default('delivered'),
    /** SHA-256 of the durable acceptance/registration Idempotency-Key. */
    idempotencyHash: text('idempotency_hash'),
    /**
     * True for the single usable pending invitation of an email. Expiry is not
     * a write, so the slot is released explicitly when a row expires during a
     * later issue; the partial unique index enforces single-pending semantics
     * without depending on a non-immutable `now()` predicate.
     */
    pendingSlot: boolean('pending_slot').notNull().default(false),
    /** SHA-256 of the opaque browser continuation secret, never the raw id. */
    continuationHash: text('continuation_hash'),
    continuationExpiresAt: timestamp('continuation_expires_at', {
      withTimezone: true,
      mode: 'date',
    }),
    expiresAt: timestamp('expires_at', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
    acceptedAt: timestamp('accepted_at', { withTimezone: true, mode: 'date' }),
    revokedAt: timestamp('revoked_at', { withTimezone: true, mode: 'date' }),
    createdAt: createdAt(),
  },
  (table) => [
    unique('lecturer_invitations_token_hash_key').on(table.tokenHash),
    unique('lecturer_invitations_continuation_hash_key').on(
      table.continuationHash,
    ),
    unique('lecturer_invitations_idempotency_hash_key').on(
      table.idempotencyHash,
    ),
    uniqueIndex('lecturer_invitations_one_pending_email_key')
      .on(sql`lower(${table.email})`)
      .where(sql`${table.pendingSlot} = true`),
    index('lecturer_invitations_email_expires_idx').on(
      table.email,
      table.expiresAt,
    ),
    index('lecturer_invitations_expires_idx').on(table.expiresAt),
    index('lecturer_invitations_issued_by_idx').on(table.issuedBy),
    index('lecturer_invitations_accepted_by_idx').on(table.acceptedBy),
    foreignKey({
      name: 'lecturer_invitations_issued_by_fk',
      columns: [table.issuedBy],
      foreignColumns: [userProfiles.id],
    })
      .onDelete('restrict')
      .onUpdate('restrict'),
    foreignKey({
      name: 'lecturer_invitations_accepted_by_fk',
      columns: [table.acceptedBy],
      foreignColumns: [userProfiles.id],
    })
      .onDelete('set null')
      .onUpdate('restrict'),
    check(
      'lecturer_invitations_id_uuidv7_chk',
      sql`app.uuid_v7_valid(${table.id})`,
    ),
    check(
      'lecturer_invitations_expiry_chk',
      sql`${table.expiresAt} > ${table.createdAt}`,
    ),
    check(
      'lecturer_invitations_consumption_chk',
      sql`NOT (${table.acceptedAt} IS NOT NULL AND ${table.revokedAt} IS NOT NULL)
        AND (${table.acceptedAt} IS NULL OR ${table.acceptedAt} >= ${table.createdAt})
        AND (${table.revokedAt} IS NULL OR ${table.revokedAt} >= ${table.createdAt})
        AND (${table.acceptedBy} IS NULL OR ${table.acceptedAt} IS NOT NULL)`,
    ),
    check(
      'lecturer_invitations_email_chk',
      sql`length(btrim(${table.email})) > 3`,
    ),
    check(
      'lecturer_invitations_delivery_state_chk',
      oneOf(table.deliveryState, ['pending_delivery', 'delivered']),
    ),
    check(
      'lecturer_invitations_continuation_chk',
      sql`(${table.continuationHash} IS NULL) = (${table.continuationExpiresAt} IS NULL)`,
    ),
    check(
      'lecturer_invitations_pending_slot_chk',
      sql`NOT ${table.pendingSlot}
        OR (${table.acceptedAt} IS NULL
          AND ${table.revokedAt} IS NULL
          AND ${table.deliveryState} = 'delivered')`,
    ),
  ],
);

export type UserProfile = typeof userProfiles.$inferSelect;
export type NewUserProfile = typeof userProfiles.$inferInsert;
export type LecturerInvitation = typeof lecturerInvitations.$inferSelect;
