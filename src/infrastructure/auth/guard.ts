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
}

export type IdentityResult =
  | { ok: true; identity: CurrentIdentity }
  | { ok: false; failure: IdentityFailure };

function failure(
  status: IdentityFailure['status'],
  code: ProblemCode,
  detail: string,
): IdentityResult {
  return { ok: false, failure: { status, code, detail } };
}

/**
 * Resolves the Better Auth session and re-reads role/status from PostgreSQL.
 *
 * Every call performs both checks. No role, status or profile value is cached
 * in a cookie, so revocation and deactivation apply on the next request.
 */
export async function getCurrentIdentity(
  headers: Headers,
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
      return failure(403, 'ACCOUNT_INACTIVE', 'Account is inactive');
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

/** Protected-access guard: a valid session plus an active canonical profile. */
export async function requireIdentity(
  headers: Headers,
): Promise<IdentityResult> {
  return getCurrentIdentity(headers);
}

/** Protected-access guard with an explicit product-role check. */
export async function requireRole(
  headers: Headers,
  roles: readonly Role[],
): Promise<IdentityResult> {
  const result = await getCurrentIdentity(headers);
  if (!result.ok) return result;
  if (!roles.includes(result.identity.profile.role)) {
    return failure(403, 'PERMISSION_DENIED', 'Role is not permitted');
  }
  return result;
}
