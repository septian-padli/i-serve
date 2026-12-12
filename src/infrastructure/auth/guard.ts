import type { ProblemCode, Profile } from '../../contracts/dto';
import { findProfileByAuthUserId } from '../../features/identity/profile';
import { getAuth } from './index';
import { getAuthDb } from './database';

export type Role = Profile['role'];

export interface CurrentIdentity {
  authUserId: string;
  profileId: string;
  sessionId: string;
  profile: Profile;
}

export interface IdentityFailure {
  status: 401 | 403 | 503;
  code: ProblemCode;
  detail: string;
  /** Present only when the profile is already known (role mismatch/inactive). */
  preferredLocale?: Profile['preferredLocale'];
  /** Present only when the profile is already known (role mismatch/inactive). */
  actualRole?: Role;
}

export type IdentityResult =
  | { ok: true; identity: CurrentIdentity }
  | { ok: false; failure: IdentityFailure };

export interface IdentityOptions {
  /** Allows an unverified account to read its own minimal profile shell. */
  allowUnverified?: boolean;
}

function failure(
  status: IdentityFailure['status'],
  code: ProblemCode,
  detail: string,
  known?: {
    preferredLocale: Profile['preferredLocale'];
    actualRole: Role;
  },
): IdentityResult {
  return {
    ok: false,
    failure: { status, code, detail, ...(known ?? {}) },
  };
}

/**
 * Resolves the Better Auth session and re-reads role/status from PostgreSQL.
 *
 * Every call performs both checks. No role, status or profile value is cached
 * in a cookie, so revocation and deactivation apply on the next request.
 */
export async function getCurrentIdentity(
  headers: Headers,
  options?: IdentityOptions,
): Promise<IdentityResult> {
  try {
    const session = await getAuth().api.getSession({ headers });
    if (!session?.user || !session.session) {
      return failure(401, 'UNAUTHENTICATED', 'No valid session');
    }

    const found = await findProfileByAuthUserId(getAuthDb(), session.user.id);
    if (!found) {
      return failure(403, 'PERMISSION_DENIED', 'Account is not provisioned');
    }
    if (found.row.status !== 'active') {
      return failure(403, 'ACCOUNT_INACTIVE', 'Account is inactive', {
        preferredLocale: found.profile.preferredLocale,
        actualRole: found.profile.role,
      });
    }
    if (
      session.user.emailVerified !== true &&
      options?.allowUnverified !== true
    ) {
      return failure(
        403,
        'EMAIL_NOT_VERIFIED',
        'Email address is not verified',
        {
          preferredLocale: found.profile.preferredLocale,
          actualRole: found.profile.role,
        },
      );
    }

    return {
      ok: true,
      identity: {
        authUserId: session.user.id,
        profileId: found.row.profileId,
        sessionId: session.session.id,
        profile: found.profile,
      },
    };
  } catch {
    return failure(503, 'TECHNICAL_FAILURE', 'Identity lookup unavailable');
  }
}

/** Protected-access guard with an explicit product-role check. */
export async function requireRole(
  headers: Headers,
  roles: readonly Role[],
): Promise<IdentityResult> {
  const result = await getCurrentIdentity(headers);
  if (!result.ok) return result;
  if (!roles.includes(result.identity.profile.role)) {
    return failure(403, 'PERMISSION_DENIED', 'Role is not permitted', {
      preferredLocale: result.identity.profile.preferredLocale,
      actualRole: result.identity.profile.role,
    });
  }
  return result;
}
