import { createHash } from 'node:crypto';
import { eq, isNull } from 'drizzle-orm';
import type { DatabaseClient } from '../../infrastructure/database/client';
import { userProfiles, users } from '../../infrastructure/database/schema';
import { profileSchema, type Profile } from '../../contracts/dto';

type AuthDb = DatabaseClient['db'];

export interface AuthUserLike {
  id: string;
  email: string;
  name: string;
  image?: string | null;
}

interface ProfileRow {
  profileId: string;
  slug: string;
  role: string;
  status: string;
  preferredLocale: string | null;
  preferredTheme: string;
  preferredTimeZone: string;
  profileCreatedAt: Date;
  profileUpdatedAt: Date;
  name: string;
  email: string;
  image: string | null;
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

/** Canonical opaque UserSlug: `usr-` plus 128 random bits. */
export function createUserSlug(): string {
  return `usr-${crypto.randomUUID().replaceAll('-', '')}`;
}

/** Explicit database-to-wire mapper; the contract schema revalidates the result. */
export function toProfileDto(row: ProfileRow): Profile {
  return profileSchema.parse({
    slug: row.slug,
    name: row.name,
    email: row.email,
    image: row.image,
    role: row.role,
    status: row.status,
    preferredLocale: row.preferredLocale,
    preferredTheme: row.preferredTheme,
    preferredTimeZone: row.preferredTimeZone,
    createdAt: row.profileCreatedAt.toISOString(),
    updatedAt: row.profileUpdatedAt.toISOString(),
  });
}

/** Strong opaque ETag derived from the canonical representation only. */
export function profileEtag(profile: Profile): string {
  const digest = createHash('sha256')
    .update(JSON.stringify(profile))
    .digest('base64url');
  return `"${digest}"`;
}

export async function findProfileByAuthUserId(
  db: AuthDb,
  authUserId: string,
): Promise<{ row: ProfileRow; profile: Profile } | null> {
  const [row] = await db
    .select(PROFILE_SELECTION)
    .from(userProfiles)
    .innerJoin(users, eq(users.id, userProfiles.authUserId))
    .where(eq(userProfiles.authUserId, authUserId))
    .limit(1);
  if (!row) return null;
  return { row, profile: toProfileDto(row) };
}

/**
 * Idempotently attaches the canonical Student profile to an auth user.
 *
 * The unique `auth_user_id` constraint makes concurrent or replayed
 * provisioning safe. Existing profiles are returned unchanged, so this never
 * reactivates a disabled account or changes a role.
 */
export async function ensureStudentProfile(
  db: AuthDb,
  authUser: AuthUserLike,
): Promise<{ profileId: string; profile: Profile }> {
  await db
    .insert(userProfiles)
    .values({
      authUserId: authUser.id,
      slug: createUserSlug(),
      role: 'student',
      status: 'active',
    })
    .onConflictDoNothing({ target: userProfiles.authUserId });

  const existing = await findProfileByAuthUserId(db, authUser.id);
  if (!existing) {
    throw new Error('Auth user has no canonical profile after provisioning');
  }
  return { profileId: existing.row.profileId, profile: existing.profile };
}

/**
 * Fail-closed recovery for users created before profile provisioning
 * completed. Only missing profiles are created; existing roles and statuses
 * are never modified.
 */
export async function reconcileMissingStudentProfiles(
  db: AuthDb,
): Promise<number> {
  const orphans = await db
    .select({
      id: users.id,
      email: users.email,
      name: users.name,
      image: users.image,
    })
    .from(users)
    .leftJoin(userProfiles, eq(userProfiles.authUserId, users.id))
    .where(isNull(userProfiles.id));

  for (const orphan of orphans) {
    await ensureStudentProfile(db, orphan);
  }
  return orphans.length;
}
