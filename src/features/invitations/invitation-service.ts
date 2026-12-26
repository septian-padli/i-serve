import { createHash } from 'node:crypto';
import { and, asc, desc, eq, gte, isNull, lte, ne, sql } from 'drizzle-orm';
import {
  invitationCreateSchema,
  invitationPageSchema,
  invitationPreviewSchema,
  invitationRegistrationSchema,
  invitationSchema,
  type Invitation,
  type InvitationPage,
  type InvitationPreview,
  type Profile,
} from '@/contracts/dto';
import type { CurrentIdentity } from '@/infrastructure/auth/guard';
import { getServerEnvironment } from '@/infrastructure/config/env';
import type { DatabaseClient } from '@/infrastructure/database/client';
import {
  lecturerInvitations,
  practiceSessions,
  userProfiles,
  users,
} from '@/infrastructure/database/schema';
import { getMailer } from '@/infrastructure/email';
import { getLogger } from '@/infrastructure/observability/logger';
import { toProfileDto } from '@/features/identity/profile';
import {
  parseOffsetPagination,
  zodIssues,
  type DomainFailure,
} from '@/features/learning-content/http';
import {
  INVITATION_CONTINUATION_TTL_MS,
  createContinuationSecret,
  hashContinuationSecret,
} from './continuation';
import { buildInvitationEmail } from './email-templates';
import {
  hashInvitationPassword,
  provisionInvitedLecturer,
} from './provisioning';
import { createInvitationToken, hashInvitationToken } from './token';

type AppDb = DatabaseClient['db'];
type Queryable = Pick<AppDb, 'select'>;

export type ServiceResult<T> =
  { ok: true; data: T } | { ok: false; failure: DomainFailure };

/** Invitations stay usable for seven days after issuance. */
export const INVITATION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
export const MAX_PENDING_PER_EMAIL = 1;
/**
 * Hourly create allowance per Lecturer. Raised from 5 to 100 by ADR-051; the
 * count includes revoked and expired rows created in the last hour.
 */
export const MAX_CREATES_PER_HOUR = 100;

const IDEMPOTENCY_KEY_MIN_LENGTH = 16;
const IDEMPOTENCY_KEY_MAX_LENGTH = 200;
const SORT_FIELDS = new Set(['createdAt', 'expiresAt']);
const DIRECTIONS = new Set(['asc', 'desc']);
const MAX_OFFSET = 2_000_000_000;

/**
 * Per-process fixed-window limiter for public invitation endpoints.
 *
 * This is intentionally memory-only and per server process. It raises the cost
 * of token/cookie guessing on a single instance but is not a distributed quota;
 * a restart or a second instance resets it. No Redis or persisted counter is
 * introduced for the pilot.
 */
const RATE_LIMIT_BUCKETS = new Map<
  string,
  { windowStart: number; count: number }
>();
const RATE_LIMIT_MAX_BUCKETS = 10_000;
const PREVIEW_RATE_LIMIT = { max: 30, windowMs: 10 * 60 * 1000 };
const REGISTER_RATE_LIMIT = { max: 20, windowMs: 10 * 60 * 1000 };
const ACCEPT_RATE_LIMIT = { max: 30, windowMs: 10 * 60 * 1000 };
/**
 * Coarse process-wide ceilings supplement the per-key buckets. Without a
 * trusted client address, an attacker can rotate token/cookie values, so the
 * global bucket bounds password-hash and lookup work even when every key is
 * fresh. It is intentionally generous for the pilot and still per process.
 */
const PREVIEW_GLOBAL_RATE_LIMIT = { max: 1200, windowMs: 10 * 60 * 1000 };
const REGISTER_GLOBAL_RATE_LIMIT = { max: 200, windowMs: 10 * 60 * 1000 };
const ACCEPT_GLOBAL_RATE_LIMIT = { max: 600, windowMs: 10 * 60 * 1000 };

type InvitationRow = typeof lecturerInvitations.$inferSelect;
type DatabaseError = Error & { errno?: string; constraint?: string };

function consumeRateLimit(
  key: string,
  limits: { max: number; windowMs: number },
): boolean {
  const now = Date.now();
  if (RATE_LIMIT_BUCKETS.size >= RATE_LIMIT_MAX_BUCKETS) {
    for (const [bucketKey, bucket] of RATE_LIMIT_BUCKETS) {
      if (now - bucket.windowStart >= limits.windowMs) {
        RATE_LIMIT_BUCKETS.delete(bucketKey);
      }
    }
    if (RATE_LIMIT_BUCKETS.size >= RATE_LIMIT_MAX_BUCKETS) {
      RATE_LIMIT_BUCKETS.clear();
    }
  }

  const bucket = RATE_LIMIT_BUCKETS.get(key);
  if (!bucket || now - bucket.windowStart >= limits.windowMs) {
    RATE_LIMIT_BUCKETS.set(key, { windowStart: now, count: 1 });
    return true;
  }
  if (bucket.count >= limits.max) return false;
  bucket.count += 1;
  return true;
}

function isUniqueViolation(error: unknown, constraint: string): boolean {
  return (
    error instanceof Error &&
    (error as DatabaseError).errno === '23505' &&
    (error as DatabaseError).constraint === constraint
  );
}

function hashIdempotencyKey(idempotencyKey: string): string {
  return createHash('sha256').update(idempotencyKey).digest('hex');
}

/**
 * Computed status: expiration is derived from `expiresAt` and never written
 * back to the row.
 */
function invitationStatus(row: InvitationRow, now: Date): Invitation['status'] {
  if (row.acceptedAt) return 'accepted';
  if (row.revokedAt) return 'revoked';
  if (row.expiresAt.getTime() <= now.getTime()) return 'expired';
  return 'pending';
}

function toInvitationDto(row: InvitationRow, now: Date): Invitation {
  return invitationSchema.parse({
    invitationId: row.id,
    email: row.email,
    status: invitationStatus(row, now),
    createdAt: row.createdAt.toISOString(),
    expiresAt: row.expiresAt.toISOString(),
    acceptedAt: row.acceptedAt?.toISOString() ?? null,
    revokedAt: row.revokedAt?.toISOString() ?? null,
  });
}

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function validationFailure(
  detail: string,
  issues?: DomainFailure['issues'],
): ServiceResult<never> {
  return {
    ok: false,
    failure: { status: 422, code: 'VALIDATION_FAILED', detail, issues },
  };
}

function notFoundFailure(): ServiceResult<never> {
  return {
    ok: false,
    failure: {
      status: 404,
      code: 'RESOURCE_NOT_FOUND',
      detail: 'Invitation was not found',
    },
  };
}

function invalidTransitionFailure(detail: string): ServiceResult<never> {
  return {
    ok: false,
    failure: { status: 409, code: 'INVALID_TRANSITION', detail },
  };
}

function invitationInvalidFailure(detail: string): ServiceResult<never> {
  return {
    ok: false,
    failure: { status: 409, code: 'INVITATION_INVALID', detail },
  };
}

function idempotencyConflictFailure(): ServiceResult<never> {
  return {
    ok: false,
    failure: {
      status: 409,
      code: 'IDEMPOTENCY_CONFLICT',
      detail: 'Idempotency-Key was already used with a different request',
    },
  };
}

function rateLimitedFailure(): ServiceResult<never> {
  return {
    ok: false,
    failure: {
      status: 429,
      code: 'RATE_LIMITED',
      detail: 'Too many invitation attempts; retry later',
    },
  };
}

function internalFailure(detail: string): ServiceResult<never> {
  return {
    ok: false,
    failure: { status: 500, code: 'INTERNAL_ERROR', detail },
  };
}

function serviceUnavailableFailure(detail: string): ServiceResult<never> {
  return {
    ok: false,
    failure: { status: 503, code: 'TECHNICAL_FAILURE', detail },
  };
}

function idempotencyKeyIsValid(idempotencyKey: string): boolean {
  return (
    idempotencyKey.length >= IDEMPOTENCY_KEY_MIN_LENGTH &&
    idempotencyKey.length <= IDEMPOTENCY_KEY_MAX_LENGTH
  );
}

function idempotencyKeyFailure(): ServiceResult<never> {
  return {
    ok: false,
    failure: {
      status: 400,
      code: 'VALIDATION_FAILED',
      detail: 'Idempotency-Key header must be between 16 and 200 characters',
    },
  };
}

/** A delivered row is usable only while pending and unexpired. */
function invitationIsUsable(row: InvitationRow, now: Date): boolean {
  return (
    row.deliveryState === 'delivered' &&
    row.acceptedAt === null &&
    row.revokedAt === null &&
    row.expiresAt.getTime() > now.getTime()
  );
}

/** A continuation resolves only while its independent 30-minute window holds. */
function continuationIsUsable(row: InvitationRow, now: Date): boolean {
  return (
    invitationIsUsable(row, now) &&
    row.continuationHash !== null &&
    row.continuationExpiresAt !== null &&
    row.continuationExpiresAt.getTime() > now.getTime()
  );
}

const PROFILE_SELECTION = {
  profileId: userProfiles.id,
  slug: userProfiles.slug,
  role: userProfiles.role,
  status: userProfiles.status,
  preferredLocale: userProfiles.preferredLocale,
  preferredTheme: userProfiles.preferredTheme,
  preferredTimeZone: userProfiles.preferredTimeZone,
  profileCreatedAt: userProfiles.createdAt,
  profileUpdatedAt: userProfiles.updatedAt,
  name: users.name,
  email: users.email,
  image: users.image,
} as const;

async function loadProfileById(
  db: Queryable,
  profileId: string,
): Promise<Profile | null> {
  const [row] = await db
    .select(PROFILE_SELECTION)
    .from(userProfiles)
    .innerJoin(users, eq(users.id, userProfiles.authUserId))
    .where(eq(userProfiles.id, profileId))
    .limit(1);
  return row ? toProfileDto(row) : null;
}

async function resolveOnboarding(
  db: Queryable,
  normalizedEmail: string,
): Promise<InvitationPreview['onboarding']> {
  const [existing] = await db
    .select({ id: users.id })
    .from(users)
    .where(sql`lower(${users.email}) = ${normalizedEmail}`)
    .limit(1);
  return existing ? 'sign_in' : 'create';
}

async function idempotencyKeyUsedElsewhere(
  db: Queryable,
  idempotencyHash: string,
  invitationId: string,
): Promise<boolean> {
  const [row] = await db
    .select({ id: lecturerInvitations.id })
    .from(lecturerInvitations)
    .where(
      and(
        eq(lecturerInvitations.idempotencyHash, idempotencyHash),
        ne(lecturerInvitations.id, invitationId),
      ),
    )
    .limit(1);
  return row !== undefined;
}

/** Owning profiles with any practice session are treated as having history. */
async function profileHasResearchHistory(
  db: Queryable,
  profileId: string,
): Promise<boolean> {
  const [row] = await db
    .select({ sessionId: practiceSessions.id })
    .from(practiceSessions)
    .where(eq(practiceSessions.studentId, profileId))
    .limit(1);
  return row !== undefined;
}

export async function listInvitations(
  db: AppDb,
  searchParams: URLSearchParams,
): Promise<ServiceResult<InvitationPage>> {
  const paginationParsed = parseOffsetPagination(searchParams);
  if (!paginationParsed.ok) return paginationParsed;
  const { page, pageSize, offset } = paginationParsed.pagination;

  if (!Number.isSafeInteger(offset) || offset > MAX_OFFSET) {
    return {
      ok: false,
      failure: {
        status: 400,
        code: 'VALIDATION_FAILED',
        detail: 'page query parameter exceeds maximum offset',
      },
    };
  }

  const rawSort = searchParams.get('sort') ?? 'createdAt';
  if (!SORT_FIELDS.has(rawSort)) {
    return {
      ok: false,
      failure: {
        status: 400,
        code: 'VALIDATION_FAILED',
        detail: 'Invalid sort query parameter',
      },
    };
  }
  const sort = rawSort as 'createdAt' | 'expiresAt';

  const rawDirection = searchParams.get('direction') ?? 'desc';
  if (!DIRECTIONS.has(rawDirection)) {
    return {
      ok: false,
      failure: {
        status: 400,
        code: 'VALIDATION_FAILED',
        detail: 'Invalid direction query parameter',
      },
    };
  }
  const direction = rawDirection as 'asc' | 'desc';

  const deliveredOnly = eq(lecturerInvitations.deliveryState, 'delivered');

  const [{ totalCount }] = await db
    .select({ totalCount: sql<string>`count(*)::text` })
    .from(lecturerInvitations)
    .where(deliveredOnly);

  const orderColumn =
    sort === 'expiresAt'
      ? lecturerInvitations.expiresAt
      : lecturerInvitations.createdAt;
  const primaryOrder =
    direction === 'asc' ? asc(orderColumn) : desc(orderColumn);
  const secondaryOrder =
    direction === 'asc'
      ? asc(lecturerInvitations.id)
      : desc(lecturerInvitations.id);

  const rows = await db
    .select()
    .from(lecturerInvitations)
    .where(deliveredOnly)
    .orderBy(primaryOrder, secondaryOrder)
    .limit(pageSize)
    .offset(offset);

  const now = new Date();
  const pageDto = invitationPageSchema.parse({
    items: rows.map((row) => toInvitationDto(row, now)),
    pagination: { page, pageSize, total: totalCount ?? '0' },
  });

  return { ok: true, data: pageDto };
}

/**
 * Completes a delivery after SMTP accepted the message.
 *
 * Delivery and finalization are separate commits, so a sender crash between
 * them leaves an invisible `pending_delivery` row and the previous delivered
 * invitation usable. The advisory lock serializes reissues for one normalized
 * email, and the partial unique index is the final guard that only one usable
 * pending row exists. Exactly-once email delivery is not claimed.
 */
async function finalizeInvitationDelivery(
  db: AppDb,
  invitationId: string,
  normalizedEmail: string,
): Promise<ServiceResult<InvitationRow>> {
  const run = () =>
    db.transaction<ServiceResult<InvitationRow>>(async (tx) => {
      const now = new Date();

      await tx.execute(
        sql`SELECT pg_advisory_xact_lock(hashtext(${`invitation-delivery:${normalizedEmail}`}))`,
      );

      const rows = await tx
        .select()
        .from(lecturerInvitations)
        .where(sql`lower(${lecturerInvitations.email}) = ${normalizedEmail}`)
        .for('update');

      const target = rows.find((row) => row.id === invitationId);
      if (
        !target ||
        target.deliveryState !== 'pending_delivery' ||
        target.acceptedAt !== null ||
        target.revokedAt !== null
      ) {
        return serviceUnavailableFailure(
          'Invitation delivery could not be finalized',
        );
      }

      await tx
        .update(lecturerInvitations)
        .set({ pendingSlot: false })
        .where(
          and(
            sql`lower(${lecturerInvitations.email}) = ${normalizedEmail}`,
            eq(lecturerInvitations.pendingSlot, true),
            lte(lecturerInvitations.expiresAt, now),
          ),
        );

      await tx
        .update(lecturerInvitations)
        .set({ revokedAt: now, pendingSlot: false })
        .where(
          and(
            sql`lower(${lecturerInvitations.email}) = ${normalizedEmail}`,
            isNull(lecturerInvitations.acceptedAt),
            isNull(lecturerInvitations.revokedAt),
            eq(lecturerInvitations.deliveryState, 'delivered'),
            ne(lecturerInvitations.id, invitationId),
          ),
        );

      const [delivered] = await tx
        .update(lecturerInvitations)
        .set({ deliveryState: 'delivered', pendingSlot: true })
        .where(eq(lecturerInvitations.id, invitationId))
        .returning();

      if (!delivered) {
        return internalFailure('Invitation delivery finalization failed');
      }

      return { ok: true, data: delivered };
    });

  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      return await run();
    } catch (error) {
      const conflict = isUniqueViolation(
        error,
        'lecturer_invitations_one_pending_email_key',
      );
      if (!conflict) {
        getLogger().child({ component: 'invitations' }).error(
          {
            err: error,
            invitationId,
          },
          'Invitation delivery finalization failed',
        );
        return serviceUnavailableFailure(
          'Invitation delivery could not be finalized',
        );
      }
      // A concurrent finalization won the slot. The transaction rolled back,
      // so the new row is still pending_delivery; re-read and retry once.
    }
  }

  return serviceUnavailableFailure(
    'Invitation delivery could not be finalized',
  );
}

export async function createInvitation(
  db: AppDb,
  identity: CurrentIdentity,
  input: { email: string },
): Promise<ServiceResult<Invitation>> {
  const parsedInput = invitationCreateSchema.safeParse(input);
  if (!parsedInput.success) {
    return validationFailure(
      'Invitation create payload failed validation',
      zodIssues(parsedInput.error),
    );
  }

  const email = normalizeEmail(parsedInput.data.email);
  const now = new Date();
  const hourAgo = new Date(now.getTime() - 60 * 60 * 1000);
  const expiresAt = new Date(now.getTime() + INVITATION_TTL_MS);

  const created = await db.transaction<
    ServiceResult<{ invitation: InvitationRow; token: string }>
  >(async (tx) => {
    const [{ createdInLastHour }] = await tx
      .select({ createdInLastHour: sql<string>`count(*)::text` })
      .from(lecturerInvitations)
      .where(
        and(
          eq(lecturerInvitations.issuedBy, identity.profileId),
          gte(lecturerInvitations.createdAt, hourAgo),
        ),
      );

    if (Number(createdInLastHour ?? '0') >= MAX_CREATES_PER_HOUR) {
      return {
        ok: false,
        failure: {
          status: 429,
          code: 'RATE_LIMITED',
          detail: 'Too many invitations created in the last hour',
        },
      };
    }

    const [targetProfile] = await tx
      .select({
        profileId: userProfiles.id,
        role: userProfiles.role,
        status: userProfiles.status,
      })
      .from(userProfiles)
      .innerJoin(users, eq(users.id, userProfiles.authUserId))
      .where(sql`lower(${users.email}) = ${email}`)
      .limit(1);

    if (targetProfile) {
      if (
        targetProfile.role === 'lecturer' &&
        targetProfile.status === 'active'
      ) {
        return invalidTransitionFailure(
          'Target account is already an active Lecturer',
        );
      }
      if (targetProfile.role === 'student') {
        const hasHistory = await profileHasResearchHistory(
          tx,
          targetProfile.profileId,
        );
        if (hasHistory) {
          return invitationInvalidFailure(
            'Student already has practice history and cannot be promoted by invitation',
          );
        }
      }
    }

    // Expiry is not a write, so a slot occupied by an expired row is released
    // explicitly before the new invisible delivery row is inserted.
    await tx
      .update(lecturerInvitations)
      .set({ pendingSlot: false })
      .where(
        and(
          sql`lower(${lecturerInvitations.email}) = ${email}`,
          eq(lecturerInvitations.pendingSlot, true),
          lte(lecturerInvitations.expiresAt, now),
        ),
      );

    const { token, tokenHash } = createInvitationToken();
    const [invitation] = await tx
      .insert(lecturerInvitations)
      .values({
        issuedBy: identity.profileId,
        email,
        tokenHash,
        expiresAt,
        deliveryState: 'pending_delivery',
        pendingSlot: false,
      })
      .returning();

    if (!invitation) {
      return internalFailure('Invitation insert returned no row');
    }

    return { ok: true, data: { invitation, token } };
  });

  if (!created.ok) return created;

  const { invitation, token } = created.data;
  const origin = new URL(getServerEnvironment().BETTER_AUTH_URL).origin;
  const inviteUrl = `${origin}/invite?token=${encodeURIComponent(token)}`;

  try {
    const emailContent = buildInvitationEmail({
      inviteUrl,
      expiresAt: invitation.expiresAt,
      issuerName: identity.profile.name,
    });
    await getMailer().send({
      to: invitation.email,
      subject: emailContent.subject,
      text: emailContent.text,
      html: emailContent.html,
    });
  } catch (error) {
    // The send never reached the relay: remove only this invisible row. The
    // previously delivered pending invitation stays usable and untouched.
    getLogger().child({ component: 'invitations' }).error(
      {
        err: error,
        invitationId: invitation.id,
      },
      'Invitation email delivery failed',
    );
    await db
      .delete(lecturerInvitations)
      .where(
        and(
          eq(lecturerInvitations.id, invitation.id),
          eq(lecturerInvitations.deliveryState, 'pending_delivery'),
        ),
      );
    return serviceUnavailableFailure('Invitation email could not be delivered');
  }

  // SMTP has accepted the message. Finalization is a separate commit; if it
  // still fails the new row stays invisible and the old invitation remains the
  // only usable one. This is not exactly-once email delivery.
  const finalized = await finalizeInvitationDelivery(db, invitation.id, email);
  if (!finalized.ok) {
    getLogger()
      .child({ component: 'invitations' })
      .error(
        { invitationId: invitation.id },
        'Invitation delivered but finalization did not commit',
      );
    return finalized;
  }

  return { ok: true, data: toInvitationDto(finalized.data, new Date()) };
}

/**
 * Public-safe invitation check. Issues a fresh continuation secret without
 * consuming the invitation; only its hash and expiry are written to the row.
 */
export async function previewInvitation(
  db: AppDb,
  token: string,
): Promise<
  ServiceResult<{ preview: InvitationPreview; continuationSecret: string }>
> {
  const tokenHash = hashInvitationToken(token);
  if (
    !consumeRateLimit('preview:global', PREVIEW_GLOBAL_RATE_LIMIT) ||
    !consumeRateLimit(`preview:${tokenHash}`, PREVIEW_RATE_LIMIT)
  ) {
    return rateLimitedFailure();
  }

  const [row] = await db
    .select()
    .from(lecturerInvitations)
    .where(eq(lecturerInvitations.tokenHash, tokenHash))
    .limit(1);

  const now = new Date();
  if (!row || !invitationIsUsable(row, now)) return notFoundFailure();

  const normalizedEmail = normalizeEmail(row.email);
  const onboarding = await resolveOnboarding(db, normalizedEmail);
  const continuationSecret = createContinuationSecret();
  const continuationExpiresAt = new Date(
    now.getTime() + INVITATION_CONTINUATION_TTL_MS,
  );

  const [continued] = await db
    .update(lecturerInvitations)
    .set({
      continuationHash: hashContinuationSecret(continuationSecret),
      continuationExpiresAt,
    })
    .where(
      and(
        eq(lecturerInvitations.id, row.id),
        eq(lecturerInvitations.deliveryState, 'delivered'),
        isNull(lecturerInvitations.acceptedAt),
        isNull(lecturerInvitations.revokedAt),
      ),
    )
    .returning({ id: lecturerInvitations.id });

  if (!continued) return notFoundFailure();

  return {
    ok: true,
    data: {
      preview: invitationPreviewSchema.parse({
        status: 'valid',
        expiresAt: row.expiresAt.toISOString(),
        email: row.email,
        onboarding,
      }),
      continuationSecret,
    },
  };
}

/** Resolves the public invitation context from the continuation cookie. */
export async function resolveInvitationContext(
  db: AppDb,
  continuationSecret: string | null,
): Promise<ServiceResult<InvitationPreview>> {
  if (!continuationSecret) return notFoundFailure();

  const continuationHash = hashContinuationSecret(continuationSecret);
  const [row] = await db
    .select()
    .from(lecturerInvitations)
    .where(eq(lecturerInvitations.continuationHash, continuationHash))
    .limit(1);

  const now = new Date();
  if (!row || !continuationIsUsable(row, now)) return notFoundFailure();

  const onboarding = await resolveOnboarding(db, normalizeEmail(row.email));
  return {
    ok: true,
    data: invitationPreviewSchema.parse({
      status: 'valid',
      expiresAt: row.expiresAt.toISOString(),
      email: row.email,
      onboarding,
    }),
  };
}

/**
 * Direct Lecturer registration for a new invitee.
 *
 * The invited email and the Lecturer role come only from the locked invitation
 * row. The auth user, credential account, Lecturer profile and invitation
 * consumption share one PostgreSQL transaction.
 */
export async function registerInvitedLecturer(
  db: AppDb,
  continuationSecret: string | null,
  input: { name: string; password: string },
  idempotencyKey: string,
): Promise<ServiceResult<{ profile: Profile; alreadyProvisioned: boolean }>> {
  if (!idempotencyKeyIsValid(idempotencyKey)) return idempotencyKeyFailure();

  const parsedInput = invitationRegistrationSchema.safeParse(input);
  if (!parsedInput.success) {
    return validationFailure(
      'Invitation registration payload failed validation',
      zodIssues(parsedInput.error),
    );
  }

  if (!continuationSecret) return notFoundFailure();

  const continuationHash = hashContinuationSecret(continuationSecret);
  if (
    !consumeRateLimit('register:global', REGISTER_GLOBAL_RATE_LIMIT) ||
    !consumeRateLimit(`register:${continuationHash}`, REGISTER_RATE_LIMIT)
  ) {
    return rateLimitedFailure();
  }

  const idempotencyHash = hashIdempotencyKey(idempotencyKey);
  const { context, passwordHash } = await hashInvitationPassword(
    parsedInput.data.password,
  );

  let outcome: ServiceResult<{
    profile: Profile;
    alreadyProvisioned: boolean;
  }>;
  try {
    outcome = await db.transaction<
      ServiceResult<{ profile: Profile; alreadyProvisioned: boolean }>
    >(async (tx) => {
      const [invitation] = await tx
        .select()
        .from(lecturerInvitations)
        .where(eq(lecturerInvitations.continuationHash, continuationHash))
        .for('update')
        .limit(1);

      if (!invitation) {
        // The browser may have lost the continuation after a completed call;
        // the durable Idempotency-Key hash still identifies that outcome.
        const [replay] = await tx
          .select()
          .from(lecturerInvitations)
          .where(eq(lecturerInvitations.idempotencyHash, idempotencyHash))
          .for('update')
          .limit(1);
        if (!replay?.acceptedAt || !replay.acceptedBy) {
          return notFoundFailure();
        }
        const replayedProfile = await loadProfileById(tx, replay.acceptedBy);
        if (!replayedProfile) return notFoundFailure();
        return {
          ok: true,
          data: { profile: replayedProfile, alreadyProvisioned: true },
        };
      }

      const now = new Date();
      if (invitation.acceptedAt) {
        if (invitation.idempotencyHash !== idempotencyHash) {
          return idempotencyConflictFailure();
        }
        if (!invitation.acceptedBy) return notFoundFailure();
        const replayedProfile = await loadProfileById(
          tx,
          invitation.acceptedBy,
        );
        if (!replayedProfile) return notFoundFailure();
        return {
          ok: true,
          data: { profile: replayedProfile, alreadyProvisioned: true },
        };
      }

      if (invitation.revokedAt || !continuationIsUsable(invitation, now)) {
        return notFoundFailure();
      }

      const invitedEmail = normalizeEmail(invitation.email);

      const [existingUser] = await tx
        .select({ id: users.id })
        .from(users)
        .where(sql`lower(${users.email}) = ${invitedEmail}`)
        .limit(1);
      if (existingUser) {
        return invitationInvalidFailure(
          'Invitation cannot be used to create this account',
        );
      }

      const [existingProfile] = await tx
        .select({ id: userProfiles.id })
        .from(userProfiles)
        .innerJoin(users, eq(users.id, userProfiles.authUserId))
        .where(sql`lower(${users.email}) = ${invitedEmail}`)
        .limit(1);
      if (existingProfile) {
        return invitationInvalidFailure(
          'Invitation cannot be used to create this account',
        );
      }

      if (
        await idempotencyKeyUsedElsewhere(tx, idempotencyHash, invitation.id)
      ) {
        return idempotencyConflictFailure();
      }

      const provisioned = await provisionInvitedLecturer(
        tx,
        context,
        passwordHash,
        {
          email: invitedEmail,
          name: parsedInput.data.name,
          now,
        },
      );

      await tx
        .update(lecturerInvitations)
        .set({
          acceptedAt: now,
          acceptedBy: provisioned.profileId,
          idempotencyHash,
          pendingSlot: false,
        })
        .where(eq(lecturerInvitations.id, invitation.id));

      return {
        ok: true,
        data: {
          profile: provisioned.profile,
          alreadyProvisioned: false,
        },
      };
    });
  } catch (error) {
    if (isUniqueViolation(error, 'lecturer_invitations_idempotency_hash_key')) {
      return idempotencyConflictFailure();
    }
    if (isUniqueViolation(error, 'users_email_unique')) {
      // A concurrent public registration won the email; the transaction rolled
      // back, so the invitation remains usable by the right owner.
      return invitationInvalidFailure(
        'Invitation cannot be used to create this account',
      );
    }
    throw error;
  }

  return outcome;
}

/** Promotes an existing eligible Student to Lecturer in place. */
export async function acceptInvitation(
  db: AppDb,
  identity: CurrentIdentity,
  input: { token?: string; continuationSecret?: string },
  idempotencyKey: string,
): Promise<ServiceResult<Profile>> {
  if (!idempotencyKeyIsValid(idempotencyKey)) return idempotencyKeyFailure();

  if (!input.token && !input.continuationSecret) {
    return validationFailure(
      'Invitation acceptance requires a token or continuation cookie',
    );
  }

  if (
    !consumeRateLimit('accept:global', ACCEPT_GLOBAL_RATE_LIMIT) ||
    !consumeRateLimit(`accept:${identity.profileId}`, ACCEPT_RATE_LIMIT)
  ) {
    return rateLimitedFailure();
  }

  const idempotencyHash = hashIdempotencyKey(idempotencyKey);

  try {
    return await db.transaction<ServiceResult<Profile>>(async (tx) => {
      const now = new Date();
      let invitation: InvitationRow | undefined;

      if (input.token) {
        const [row] = await tx
          .select()
          .from(lecturerInvitations)
          .where(
            eq(lecturerInvitations.tokenHash, hashInvitationToken(input.token)),
          )
          .for('update')
          .limit(1);
        invitation = row;
      } else if (input.continuationSecret) {
        const [row] = await tx
          .select()
          .from(lecturerInvitations)
          .where(
            eq(
              lecturerInvitations.continuationHash,
              hashContinuationSecret(input.continuationSecret),
            ),
          )
          .for('update')
          .limit(1);
        invitation = row;
      }

      if (!invitation) {
        // Cookie-only replay after the browser cleared its continuation: the
        // durable Idempotency-Key hash identifies the same caller.
        if (!input.token && input.continuationSecret) {
          const [replay] = await tx
            .select()
            .from(lecturerInvitations)
            .where(eq(lecturerInvitations.idempotencyHash, idempotencyHash))
            .for('update')
            .limit(1);
          if (replay?.acceptedAt && replay.acceptedBy === identity.profileId) {
            const replayedProfile = await loadProfileById(
              tx,
              identity.profileId,
            );
            if (replayedProfile) {
              return { ok: true, data: replayedProfile };
            }
          }
        }
        return notFoundFailure();
      }

      if (invitation.acceptedAt) {
        // Durable replay wins even after expiry: the invitation was already
        // consumed, and only the same identity with the same key observes it.
        // A different Idempotency-Key for an invitation this same caller
        // already consumed is a conflicting intent; other callers get 404.
        if (invitation.acceptedBy !== identity.profileId) {
          return notFoundFailure();
        }
        if (invitation.idempotencyHash !== idempotencyHash) {
          return idempotencyConflictFailure();
        }
        const replayedProfile = await loadProfileById(tx, identity.profileId);
        return replayedProfile
          ? { ok: true, data: replayedProfile }
          : notFoundFailure();
      }

      if (
        invitation.revokedAt ||
        invitation.expiresAt.getTime() <= now.getTime()
      ) {
        return notFoundFailure();
      }

      if (invitation.deliveryState !== 'delivered') return notFoundFailure();

      if (
        normalizeEmail(invitation.email) !==
        normalizeEmail(identity.profile.email)
      ) {
        return {
          ok: false,
          failure: {
            status: 403,
            code: 'PERMISSION_DENIED',
            detail: 'Invitation email does not match the signed-in account',
          },
        };
      }

      // The profile row lock is the concurrency boundary against practice
      // session inserts: their foreign key takes a KEY SHARE lock, so an
      // eligible Student cannot acquire history between this check and commit.
      const [profileRow] = await tx
        .select()
        .from(userProfiles)
        .where(eq(userProfiles.id, identity.profileId))
        .for('update')
        .limit(1);

      if (!profileRow) {
        return {
          ok: false,
          failure: {
            status: 404,
            code: 'RESOURCE_NOT_FOUND',
            detail: 'Profile was not found',
          },
        };
      }
      if (
        profileRow.role !== 'student' ||
        profileRow.status !== 'active' ||
        !profileRow.authUserId
      ) {
        return invitationInvalidFailure(
          'Only an active Student with a linked account can accept an invitation',
        );
      }

      const hasHistory = await profileHasResearchHistory(tx, profileRow.id);
      if (hasHistory) {
        return invitationInvalidFailure(
          'Student already has practice history and cannot be promoted by invitation',
        );
      }

      if (
        await idempotencyKeyUsedElsewhere(tx, idempotencyHash, invitation.id)
      ) {
        return idempotencyConflictFailure();
      }

      await tx
        .update(userProfiles)
        .set({ role: 'lecturer', updatedAt: now })
        .where(eq(userProfiles.id, profileRow.id));

      await tx
        .update(users)
        .set({ emailVerified: true, updatedAt: now })
        .where(eq(users.id, profileRow.authUserId));

      await tx
        .update(lecturerInvitations)
        .set({
          acceptedAt: now,
          acceptedBy: profileRow.id,
          idempotencyHash,
          pendingSlot: false,
        })
        .where(eq(lecturerInvitations.id, invitation.id));

      const updated = await loadProfileById(tx, profileRow.id);
      if (!updated) {
        return internalFailure('Invitation acceptance failed to persist');
      }

      return { ok: true, data: updated };
    });
  } catch (error) {
    if (isUniqueViolation(error, 'lecturer_invitations_idempotency_hash_key')) {
      return idempotencyConflictFailure();
    }
    throw error;
  }
}

export async function revokeInvitation(
  db: AppDb,
  identity: CurrentIdentity,
  invitationId: string,
): Promise<ServiceResult<Invitation>> {
  return db.transaction<ServiceResult<Invitation>>(async (tx) => {
    const [invitation] = await tx
      .select()
      .from(lecturerInvitations)
      .where(eq(lecturerInvitations.id, invitationId))
      .for('update')
      .limit(1);

    if (!invitation || invitation.issuedBy !== identity.profileId) {
      return notFoundFailure();
    }

    const now = new Date();
    if (
      invitation.acceptedAt ||
      invitation.revokedAt ||
      invitation.expiresAt.getTime() <= now.getTime()
    ) {
      return invalidTransitionFailure(
        'Only a pending invitation can be revoked',
      );
    }

    const [revoked] = await tx
      .update(lecturerInvitations)
      .set({
        revokedAt: now,
        pendingSlot: false,
        continuationHash: null,
        continuationExpiresAt: null,
      })
      .where(eq(lecturerInvitations.id, invitation.id))
      .returning();

    if (!revoked) {
      return {
        ok: false,
        failure: {
          status: 500,
          code: 'INTERNAL_ERROR',
          detail: 'Invitation revocation failed to persist',
        },
      };
    }

    return { ok: true, data: toInvitationDto(revoked, now) };
  });
}
