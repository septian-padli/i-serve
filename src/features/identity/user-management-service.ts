import { and, asc, desc, eq, ilike, or, sql, type SQL } from 'drizzle-orm';
import {
  userPageSchema,
  type AccountStatusPatch,
  type Profile,
  type ProfilePatch,
  type UserPage,
} from '../../contracts/dto';
import { getAuth } from '../../infrastructure/auth';
import type { CurrentIdentity } from '../../infrastructure/auth/guard';
import type { DatabaseClient } from '../../infrastructure/database/client';
import {
  authSessions,
  userProfiles,
  users,
} from '../../infrastructure/database/schema';
import { verifyIfMatch } from '../learning-content/etag';
import {
  parseOffsetPagination,
  parseUserSlugParam,
  type DomainFailure,
} from '../learning-content/http';
import { profileEtag, toProfileDto } from './profile';

type AppDb = DatabaseClient['db'];

type ServiceResult<T> =
  { ok: true; data: T } | { ok: false; failure: DomainFailure };

const SORT_FIELDS = new Set(['createdAt', 'name', 'email', 'status']);
const DIRECTIONS = new Set(['asc', 'desc']);
const ROLES = new Set(['student', 'lecturer']);
const STATUSES = new Set(['active', 'inactive']);
const MAX_OFFSET = 2_000_000_000;

function escapeIlikePattern(raw: string): string {
  return raw
    .replaceAll('\\', '\\\\')
    .replaceAll('%', '\\%')
    .replaceAll('_', '\\_');
}

function buildProfileFromRows(
  profileRow: typeof userProfiles.$inferSelect,
  userRow: typeof users.$inferSelect,
): Profile {
  return toProfileDto({
    profileId: profileRow.id,
    slug: profileRow.slug,
    role: profileRow.role,
    status: profileRow.status,
    preferredLocale: profileRow.preferredLocale,
    preferredTheme: profileRow.preferredTheme,
    preferredTimeZone: profileRow.preferredTimeZone,
    profileCreatedAt: profileRow.createdAt,
    profileUpdatedAt: profileRow.updatedAt,
    name: userRow.name,
    email: userRow.email,
    image: userRow.image,
  });
}

export interface ProfileWithEtag {
  profile: Profile;
  etag: string;
}

/**
 * Updates the authenticated caller's display name (via Better Auth server API)
 * and/or `preferredLocale` with strong ETag (`If-Match`) optimistic locking.
 */
export async function updateOwnProfile(
  db: AppDb,
  headers: Headers,
  identity: CurrentIdentity,
  patch: ProfilePatch,
  ifMatchHeader: string | null,
): Promise<ServiceResult<ProfileWithEtag>> {
  const trimmedName = patch.name !== undefined ? patch.name.trim() : undefined;
  if (trimmedName !== undefined && trimmedName.length === 0) {
    return {
      ok: false,
      failure: {
        status: 422,
        code: 'VALIDATION_FAILED',
        detail: 'Name must not be blank',
        issues: [
          {
            path: 'name',
            code: 'too_small',
            message: 'Name must not be blank',
          },
        ],
      },
    };
  }

  return db.transaction(async (tx) => {
    const [profileRow] = await tx
      .select()
      .from(userProfiles)
      .where(eq(userProfiles.id, identity.profileId))
      .for('update')
      .limit(1);

    if (!profileRow || !profileRow.authUserId) {
      return {
        ok: false,
        failure: {
          status: 404,
          code: 'RESOURCE_NOT_FOUND',
          detail: 'Profile was not found',
        },
      };
    }

    const [userRow] = await tx
      .select()
      .from(users)
      .where(eq(users.id, profileRow.authUserId))
      .limit(1);

    if (!userRow) {
      return {
        ok: false,
        failure: {
          status: 404,
          code: 'RESOURCE_NOT_FOUND',
          detail: 'Auth user was not found',
        },
      };
    }

    const currentProfile = buildProfileFromRows(profileRow, userRow);
    const currentEtag = profileEtag(currentProfile);
    const match = verifyIfMatch(ifMatchHeader, currentEtag);
    if (!match.ok) return match;

    const nameChanged =
      trimmedName !== undefined && trimmedName !== userRow.name;
    const localeChanged =
      patch.preferredLocale !== undefined &&
      patch.preferredLocale !== profileRow.preferredLocale;
    const themeChanged =
      patch.preferredTheme !== undefined &&
      patch.preferredTheme !== profileRow.preferredTheme;
    const timeZoneChanged =
      patch.preferredTimeZone !== undefined &&
      patch.preferredTimeZone !== profileRow.preferredTimeZone;

    if (!nameChanged && !localeChanged && !themeChanged && !timeZoneChanged) {
      return {
        ok: true,
        data: {
          profile: currentProfile,
          etag: currentEtag,
        },
      };
    }

    if (nameChanged && trimmedName !== undefined) {
      await getAuth().api.updateUser({
        headers,
        body: { name: trimmedName },
      });
    }

    const now = new Date();
    const [updatedProfileRow] = await tx
      .update(userProfiles)
      .set({
        updatedAt: now,
        ...(patch.preferredLocale !== undefined
          ? { preferredLocale: patch.preferredLocale }
          : {}),
        ...(patch.preferredTheme !== undefined
          ? { preferredTheme: patch.preferredTheme }
          : {}),
        ...(patch.preferredTimeZone !== undefined
          ? { preferredTimeZone: patch.preferredTimeZone }
          : {}),
      })
      .where(eq(userProfiles.id, profileRow.id))
      .returning();

    const [freshUserRow] = await tx
      .select()
      .from(users)
      .where(eq(users.id, profileRow.authUserId))
      .limit(1);

    if (!updatedProfileRow || !freshUserRow) {
      return {
        ok: false,
        failure: {
          status: 500,
          code: 'INTERNAL_ERROR',
          detail: 'Profile update failed to persist',
        },
      };
    }

    const updatedProfile = buildProfileFromRows(
      updatedProfileRow,
      freshUserRow,
    );
    return {
      ok: true,
      data: {
        profile: updatedProfile,
        etag: profileEtag(updatedProfile),
      },
    };
  });
}

export async function listUsers(
  db: AppDb,
  searchParams: URLSearchParams,
): Promise<ServiceResult<UserPage>> {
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
  const sort = rawSort as 'createdAt' | 'name' | 'email' | 'status';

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

  const rawRole = searchParams.get('role');
  if (rawRole !== null && !ROLES.has(rawRole)) {
    return {
      ok: false,
      failure: {
        status: 400,
        code: 'VALIDATION_FAILED',
        detail: 'Invalid role query parameter',
      },
    };
  }
  const role = rawRole as 'student' | 'lecturer' | null;

  const rawStatus = searchParams.get('status');
  if (rawStatus !== null && !STATUSES.has(rawStatus)) {
    return {
      ok: false,
      failure: {
        status: 400,
        code: 'VALIDATION_FAILED',
        detail: 'Invalid status query parameter',
      },
    };
  }
  const status = rawStatus as 'active' | 'inactive' | null;

  const hasSearch = searchParams.has('search');
  const rawSearch = searchParams.get('search');
  if (hasSearch && (!rawSearch || rawSearch.trim().length === 0)) {
    return {
      ok: false,
      failure: {
        status: 400,
        code: 'VALIDATION_FAILED',
        detail: 'search query parameter must not be empty',
      },
    };
  }

  const filters: SQL[] = [];
  if (role) filters.push(eq(userProfiles.role, role));
  if (status) filters.push(eq(userProfiles.status, status));
  if (rawSearch && rawSearch.trim().length > 0) {
    const pattern = `%${escapeIlikePattern(rawSearch.trim())}%`;
    const searchCond = or(
      ilike(users.name, pattern),
      ilike(users.email, pattern),
      ilike(userProfiles.slug, pattern),
    );
    if (searchCond) filters.push(searchCond);
  }

  const whereClause = filters.length > 0 ? and(...filters) : undefined;

  const orderColumn =
    sort === 'name'
      ? users.name
      : sort === 'email'
        ? users.email
        : sort === 'status'
          ? userProfiles.status
          : userProfiles.createdAt;
  const primaryOrder =
    direction === 'asc' ? asc(orderColumn) : desc(orderColumn);
  const secondaryOrder =
    direction === 'asc' ? asc(userProfiles.id) : desc(userProfiles.id);

  const [{ totalCount }] = await db
    .select({ totalCount: sql<string>`count(*)::text` })
    .from(userProfiles)
    .innerJoin(users, eq(users.id, userProfiles.authUserId))
    .where(whereClause);

  const rows = await db
    .select({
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
    })
    .from(userProfiles)
    .innerJoin(users, eq(users.id, userProfiles.authUserId))
    .where(whereClause)
    .orderBy(primaryOrder, secondaryOrder)
    .limit(pageSize)
    .offset(offset);

  const pageDto = userPageSchema.parse({
    items: rows.map((row) => toProfileDto(row)),
    pagination: {
      page,
      pageSize,
      total: totalCount ?? '0',
    },
  });

  return { ok: true, data: pageDto };
}

export async function getUserBySlug(
  db: AppDb,
  rawUserSlug: string,
): Promise<ServiceResult<ProfileWithEtag>> {
  const slugParsed = parseUserSlugParam(rawUserSlug);
  if (!slugParsed.ok) return slugParsed;

  const [row] = await db
    .select({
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
    })
    .from(userProfiles)
    .innerJoin(users, eq(users.id, userProfiles.authUserId))
    .where(eq(userProfiles.slug, slugParsed.slug))
    .limit(1);

  if (!row) {
    return {
      ok: false,
      failure: {
        status: 404,
        code: 'RESOURCE_NOT_FOUND',
        detail: 'Account was not found',
      },
    };
  }

  const profile = toProfileDto(row);
  return {
    ok: true,
    data: {
      profile,
      etag: profileEtag(profile),
    },
  };
}

/**
 * Activates or deactivates a Student account (`If-Match` guarded).
 * Lecturer-target mutations remain blocked (`403 PERMISSION_DENIED`) pending O-09.
 * Deactivation immediately revokes active Better Auth sessions while preserving
 * all historic learning sessions and assessment records.
 */
export async function setStudentAccountStatus(
  db: AppDb,
  rawUserSlug: string,
  patch: AccountStatusPatch,
  ifMatchHeader: string | null,
): Promise<ServiceResult<ProfileWithEtag>> {
  const slugParsed = parseUserSlugParam(rawUserSlug);
  if (!slugParsed.ok) return slugParsed;

  return db.transaction(async (tx) => {
    const [profileRow] = await tx
      .select()
      .from(userProfiles)
      .where(eq(userProfiles.slug, slugParsed.slug))
      .for('update')
      .limit(1);

    if (!profileRow) {
      return {
        ok: false,
        failure: {
          status: 404,
          code: 'RESOURCE_NOT_FOUND',
          detail: 'Account was not found',
        },
      };
    }

    if (profileRow.role !== 'student') {
      return {
        ok: false,
        failure: {
          status: 403,
          code: 'PERMISSION_DENIED',
          detail:
            'Lecturer account status management is not permitted pending O-09',
        },
      };
    }

    if (!profileRow.authUserId) {
      return {
        ok: false,
        failure: {
          status: 409,
          code: 'INVALID_TRANSITION',
          detail: 'Account has no linked authentication identity',
        },
      };
    }

    const [userRow] = await tx
      .select()
      .from(users)
      .where(eq(users.id, profileRow.authUserId))
      .limit(1);

    if (!userRow) {
      return {
        ok: false,
        failure: {
          status: 404,
          code: 'RESOURCE_NOT_FOUND',
          detail: 'Auth user was not found',
        },
      };
    }

    const currentProfile = buildProfileFromRows(profileRow, userRow);
    const currentEtag = profileEtag(currentProfile);
    const match = verifyIfMatch(ifMatchHeader, currentEtag);
    if (!match.ok) return match;

    if (patch.status === 'inactive') {
      await tx
        .delete(authSessions)
        .where(eq(authSessions.userId, profileRow.authUserId));
    }

    if (profileRow.status === patch.status) {
      return {
        ok: true,
        data: {
          profile: currentProfile,
          etag: currentEtag,
        },
      };
    }

    const now = new Date();
    const [updatedRow] = await tx
      .update(userProfiles)
      .set({
        status: patch.status,
        statusChangedAt: now,
        updatedAt: now,
      })
      .where(eq(userProfiles.id, profileRow.id))
      .returning();

    if (!updatedRow) {
      return {
        ok: false,
        failure: {
          status: 500,
          code: 'INTERNAL_ERROR',
          detail: 'Account status update failed',
        },
      };
    }

    const updatedProfile = buildProfileFromRows(updatedRow, userRow);
    return {
      ok: true,
      data: {
        profile: updatedProfile,
        etag: profileEtag(updatedProfile),
      },
    };
  });
}
