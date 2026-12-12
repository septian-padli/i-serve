import { and, asc, desc, eq, gt, gte, isNull, sql } from 'drizzle-orm';
import {
  invitationCreateSchema,
  invitationPageSchema,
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
import { buildInvitationEmail } from './email-templates';
import { createInvitationToken, hashInvitationToken } from './token';

type AppDb = DatabaseClient['db'];

export type ServiceResult<T> =
  { ok: true; data: T } | { ok: false; failure: DomainFailure };

/** Invitations stay usable for seven days after issuance. */
export const INVITATION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
export const MAX_PENDING_PER_EMAIL = 1;
export const MAX_CREATES_PER_HOUR = 5;

const IDEMPOTENCY_KEY_MIN_LENGTH = 16;
const IDEMPOTENCY_KEY_MAX_LENGTH = 200;
const SORT_FIELDS = new Set(['createdAt', 'expiresAt']);
const DIRECTIONS = new Set(['asc', 'desc']);
const MAX_OFFSET = 2_000_000_000;

type InvitationRow = typeof lecturerInvitations.$inferSelect;

/**
 * In-process replay cache for accepted invitations.
 *
 * This is intentionally memory-only: it covers duplicate requests handled by
 * the same server process, which is sufficient for the pilot (single instance).
 * A restart loses replays, and a second instance would not see them; durable
 * idempotency would require a persisted key table, which is out of scope.
 */
const ACCEPT_REPLAY_CACHE = new Map<
  string,
  { tokenHash: string; profileId: string; profile: Profile }
>();
const ACCEPT_REPLAY_CACHE_LIMIT = 1_000;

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

/** Owning profiles with any practice session are treated as having history. */
async function profileHasResearchHistory(
  db: Pick<AppDb, 'select'>,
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

  const [{ totalCount }] = await db
    .select({ totalCount: sql<string>`count(*)::text` })
    .from(lecturerInvitations);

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

    // A new invitation supersedes any still-pending one for the same email;
    // both statements commit in this transaction, so no gap exposes two
    // simultaneously pending invitations.
    await tx
      .update(lecturerInvitations)
      .set({ revokedAt: now })
      .where(
        and(
          sql`lower(${lecturerInvitations.email}) = ${email}`,
          isNull(lecturerInvitations.acceptedAt),
          isNull(lecturerInvitations.revokedAt),
          gt(lecturerInvitations.expiresAt, now),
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
      })
      .returning();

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
    // No fake success: if delivery fails the row is removed so the caller can
    // retry without leaving an unusable pending invitation behind.
    getLogger().child({ component: 'invitations' }).error(
      {
        err: error,
        invitationId: invitation.id,
      },
      'Invitation email delivery failed',
    );
    await db
      .delete(lecturerInvitations)
      .where(eq(lecturerInvitations.id, invitation.id));
    return {
      ok: false,
      failure: {
        status: 503,
        code: 'TECHNICAL_FAILURE',
        detail: 'Invitation email could not be delivered',
      },
    };
  }

  return { ok: true, data: toInvitationDto(invitation, now) };
}

export async function previewInvitation(
  db: AppDb,
  token: string,
): Promise<ServiceResult<InvitationPreview>> {
  const tokenHash = hashInvitationToken(token);
  const [row] = await db
    .select()
    .from(lecturerInvitations)
    .where(eq(lecturerInvitations.tokenHash, tokenHash))
    .limit(1);

  const now = new Date();
  const usable =
    row !== undefined &&
    row.acceptedAt === null &&
    row.revokedAt === null &&
    row.expiresAt.getTime() > now.getTime();

  if (!usable) return notFoundFailure();

  return {
    ok: true,
    data: { status: 'valid', expiresAt: row.expiresAt.toISOString() },
  };
}

function rememberAcceptance(
  idempotencyKey: string,
  entry: { tokenHash: string; profileId: string; profile: Profile },
): void {
  if (ACCEPT_REPLAY_CACHE.size >= ACCEPT_REPLAY_CACHE_LIMIT) {
    const oldest = ACCEPT_REPLAY_CACHE.keys().next().value;
    if (oldest !== undefined) ACCEPT_REPLAY_CACHE.delete(oldest);
  }
  ACCEPT_REPLAY_CACHE.set(idempotencyKey, entry);
}

export async function acceptInvitation(
  db: AppDb,
  identity: CurrentIdentity,
  token: string,
  idempotencyKey: string,
): Promise<ServiceResult<Profile>> {
  if (
    idempotencyKey.length < IDEMPOTENCY_KEY_MIN_LENGTH ||
    idempotencyKey.length > IDEMPOTENCY_KEY_MAX_LENGTH
  ) {
    return {
      ok: false,
      failure: {
        status: 400,
        code: 'VALIDATION_FAILED',
        detail: 'Idempotency-Key header must be between 16 and 200 characters',
      },
    };
  }

  const tokenHash = hashInvitationToken(token);
  const replay = ACCEPT_REPLAY_CACHE.get(idempotencyKey);
  if (replay) {
    if (
      replay.tokenHash !== tokenHash ||
      replay.profileId !== identity.profileId
    ) {
      return {
        ok: false,
        failure: {
          status: 409,
          code: 'IDEMPOTENCY_CONFLICT',
          detail: 'Idempotency-Key was already used with a different request',
        },
      };
    }
    return { ok: true, data: replay.profile };
  }

  const outcome = await db.transaction<ServiceResult<Profile>>(async (tx) => {
    const [invitation] = await tx
      .select()
      .from(lecturerInvitations)
      .where(eq(lecturerInvitations.tokenHash, tokenHash))
      .for('update')
      .limit(1);

    if (!invitation) return notFoundFailure();

    const now = new Date();
    if (
      invitation.revokedAt ||
      invitation.expiresAt.getTime() <= now.getTime()
    ) {
      return notFoundFailure();
    }
    if (invitation.acceptedAt) {
      // A different Idempotency-Key for an invitation this same caller already
      // consumed is a conflicting intent; other callers get the opaque 404.
      if (invitation.acceptedBy === identity.profileId) {
        return {
          ok: false,
          failure: {
            status: 409,
            code: 'IDEMPOTENCY_CONFLICT',
            detail:
              'Invitation has already been accepted with a different Idempotency-Key',
          },
        };
      }
      return notFoundFailure();
    }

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
    if (profileRow.role !== 'student') {
      return invalidTransitionFailure(
        'Only Student accounts can accept an invitation',
      );
    }
    if (!profileRow.authUserId) {
      return invalidTransitionFailure(
        'Account has no linked authentication identity',
      );
    }

    const hasHistory = await profileHasResearchHistory(tx, profileRow.id);
    if (hasHistory) {
      return invitationInvalidFailure(
        'Student already has practice history and cannot be promoted by invitation',
      );
    }

    await tx
      .update(lecturerInvitations)
      .set({ acceptedAt: now, acceptedBy: identity.profileId })
      .where(eq(lecturerInvitations.id, invitation.id));

    await tx
      .update(userProfiles)
      .set({ role: 'lecturer', updatedAt: now })
      .where(eq(userProfiles.id, profileRow.id));

    await tx
      .update(users)
      .set({ emailVerified: true, updatedAt: now })
      .where(eq(users.id, profileRow.authUserId));

    const [updated] = await tx
      .select({
        profileId: userProfiles.id,
        slug: userProfiles.slug,
        role: userProfiles.role,
        status: userProfiles.status,
        preferredLocale: userProfiles.preferredLocale,
        profileCreatedAt: userProfiles.createdAt,
        profileUpdatedAt: userProfiles.updatedAt,
        name: users.name,
        email: users.email,
        image: users.image,
      })
      .from(userProfiles)
      .innerJoin(users, eq(users.id, userProfiles.authUserId))
      .where(eq(userProfiles.id, profileRow.id))
      .limit(1);

    if (!updated) {
      return {
        ok: false,
        failure: {
          status: 500,
          code: 'INTERNAL_ERROR',
          detail: 'Invitation acceptance failed to persist',
        },
      };
    }

    return { ok: true, data: toProfileDto(updated) };
  });

  if (outcome.ok) {
    rememberAcceptance(idempotencyKey, {
      tokenHash,
      profileId: identity.profileId,
      profile: outcome.data,
    });
  }

  return outcome;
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
      .set({ revokedAt: now })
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
