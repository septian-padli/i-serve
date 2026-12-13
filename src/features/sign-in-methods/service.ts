import { eq, sql } from 'drizzle-orm';
import {
  type GoogleLinkRequest,
  type GoogleSignInStart,
  type SetInitialPasswordRequest,
  type SignInMethods,
  googleSignInStartSchema,
  signInMethodsSchema,
} from '@/contracts/dto/sign-in-methods';
import { sendSignInMethodChangeEmail } from '@/features/account-security/mailer';
import type { DomainFailure } from '@/features/learning-content/http';
import { getAuth } from '@/infrastructure/auth';
import { getAuthDb } from '@/infrastructure/auth/database';
import type { DatabaseClient } from '@/infrastructure/database/client';
import {
  GOOGLE_OAUTH_REAUTH_MAX_AGE_SECONDS,
  isGoogleOAuthConfigured,
} from '@/infrastructure/auth/google-identity';
import type { CurrentIdentity } from '@/infrastructure/auth/guard';
import { getServerEnvironment } from '@/infrastructure/config/env';
import { accounts } from '@/infrastructure/database/schema';
import { getLogger } from '@/infrastructure/observability/logger';

type AppDb = DatabaseClient['db'];

export type ServiceResult<T> =
  { ok: true; data: T } | { ok: false; failure: DomainFailure };

/** Projection row: never carries tokens or hashes beyond a presence flag. */
interface AccountRow {
  id: string;
  providerId: string;
  createdAt: Date;
  hasPassword: boolean;
}

const CREDENTIAL_PROVIDER = 'credential';
const GOOGLE_PROVIDER = 'google';

/**
 * Reads only the metadata the projection needs. The password column is reduced
 * to a boolean inside SQL so no hash reaches application memory.
 */
async function readAccountRows(
  db: AppDb,
  authUserId: string,
): Promise<AccountRow[]> {
  return db
    .select({
      id: accounts.id,
      providerId: accounts.providerId,
      createdAt: accounts.createdAt,
      hasPassword: sql<boolean>`${accounts.password} is not null`,
    })
    .from(accounts)
    .where(eq(accounts.userId, authUserId));
}

function findGoogleRow(rows: readonly AccountRow[]): AccountRow | undefined {
  return rows.find((row) => row.providerId === GOOGLE_PROVIDER);
}

function credentialHasPassword(rows: readonly AccountRow[]): boolean {
  return rows.some(
    (row) => row.providerId === CREDENTIAL_PROVIDER && row.hasPassword,
  );
}

/**
 * Builds the canonical `SignInMethods` projection. `google.email` is the
 * account email because linking forbids different emails; no account id, token,
 * scope or hash is ever selected into the response.
 */
export function projectSignInMethods(
  rows: readonly AccountRow[],
  identity: CurrentIdentity,
): SignInMethods {
  const hasPassword = credentialHasPassword(rows);
  const googleRow = findGoogleRow(rows);
  const google =
    googleRow === undefined
      ? null
      : {
          connected: true,
          email: identity.profile.email,
          linkedAt: googleRow.createdAt.toISOString(),
        };
  return signInMethodsSchema.parse({
    hasPassword,
    google,
    canSetPassword: google !== null && !hasPassword,
    canChangePassword: hasPassword,
    canDisconnectGoogle: google !== null && hasPassword,
    reauth: {
      method: hasPassword ? 'password' : 'google',
      maxSessionAgeSeconds: GOOGLE_OAUTH_REAUTH_MAX_AGE_SECONDS,
    },
  });
}

/** Session-age check for Google-only accounts (no password to verify). */
async function sessionIsFresh(
  headers: Headers,
  maxAgeSeconds: number,
): Promise<boolean> {
  const session = await getAuth().api.getSession({ headers });
  if (!session?.session) return false;
  const createdAt = new Date(session.session.createdAt).getTime();
  if (!Number.isFinite(createdAt)) return false;
  return Date.now() - createdAt < maxAgeSeconds * 1000;
}

function passwordReauthFailure(): DomainFailure {
  return {
    status: 403,
    code: 'PERMISSION_DENIED',
    detail: 'Password confirmation failed or was not provided',
  };
}

function googleReauthFailure(): DomainFailure {
  return {
    status: 428,
    code: 'PRECONDITION_REQUIRED',
    detail:
      'Reauthentication required: re-sign in with Google to continue, or confirm your password',
  };
}

/**
 * Enforces the reauthentication policy shared by every sensitive mutation.
 *
 * Credential holders confirm their password; a Google-only account has nothing
 * to confirm, so its current session must be younger than
 * `GOOGLE_OAUTH_REAUTH_MAX_AGE_SECONDS`. The failure never reveals whether a
 * password exists.
 */
async function requireReauthentication(
  headers: Headers,
  hasPassword: boolean,
  password: string | undefined,
): Promise<DomainFailure | null> {
  if (hasPassword) {
    if (password === undefined || password === '') {
      return passwordReauthFailure();
    }
    try {
      await getAuth().api.verifyPassword({ headers, body: { password } });
      return null;
    } catch {
      return passwordReauthFailure();
    }
  }
  const fresh = await sessionIsFresh(
    headers,
    GOOGLE_OAUTH_REAUTH_MAX_AGE_SECONDS,
  );
  return fresh ? null : googleReauthFailure();
}

interface AuthApiErrorLike {
  statusCode?: number;
  body?: { code?: string };
  code?: string;
}

function asAuthApiError(error: unknown): AuthApiErrorLike | null {
  if (typeof error !== 'object' || error === null) return null;
  return error as AuthApiErrorLike;
}

const LAST_ACCOUNT_CODES: Record<string, true> = {
  FAILED_TO_UNLINK_LAST_ACCOUNT: true,
  ACCOUNT_NOT_FOUND: true,
  PROVIDER_NOT_FOUND: true,
};
const PASSWORD_CONFLICT_CODES: Record<string, true> = {
  PASSWORD_ALREADY_SET: true,
  USER_ALREADY_HAS_PASSWORD: true,
};

/**
 * Maps a Better Auth failure onto the app error contract without leaking
 * provider internals. Unknown shapes fall back to a generic 503.
 */
function mapAuthApiFailure(error: unknown): DomainFailure {
  const parsed = asAuthApiError(error);
  const code = parsed?.body?.code ?? parsed?.code ?? '';
  const statusCode = parsed?.statusCode ?? 0;
  if (PASSWORD_CONFLICT_CODES[code] === true) {
    return {
      status: 409,
      code: 'INVALID_TRANSITION',
      detail: 'A password is already set for this account',
    };
  }
  if (LAST_ACCOUNT_CODES[code] === true) {
    return {
      status: 409,
      code: 'INVALID_TRANSITION',
      detail: 'The sign-in method cannot be changed in the current state',
    };
  }
  if (code === 'SESSION_NOT_FRESH') {
    return googleReauthFailure();
  }
  if (statusCode === 401 || code === 'UNAUTHORIZED') {
    return {
      status: 401,
      code: 'UNAUTHENTICATED',
      detail: 'No valid session',
    };
  }
  if (code === 'INVALID_PASSWORD') {
    return passwordReauthFailure();
  }
  return {
    status: 503,
    code: 'TECHNICAL_FAILURE',
    detail: 'The sign-in method provider call failed',
  };
}

function providerUnavailable(): DomainFailure {
  return {
    status: 503,
    code: 'PROVIDER_UNAVAILABLE',
    detail: 'Google sign-in is not available',
  };
}

/** Authorization URL plus the state cookie the browser must return. */
export interface GoogleAuthorization {
  url: string;
  cookies: string[];
}

/**
 * Reads a Better Auth social-authorization response without discarding its
 * signed state cookie. Better Auth binds the database-stored state to that
 * cookie, so the route must forward it or the provider callback fails.
 */
async function readGoogleAuthorization(
  response: Response,
): Promise<ServiceResult<GoogleAuthorization>> {
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as {
      code?: string;
      message?: string;
    } | null;
    return {
      ok: false,
      failure: mapAuthApiFailure({ statusCode: response.status, body }),
    };
  }
  const payload = (await response.json().catch(() => null)) as {
    url?: string;
  } | null;
  if (payload?.url === undefined || payload.url === '') {
    return { ok: false, failure: providerUnavailable() };
  }
  return {
    ok: true,
    data: { url: payload.url, cookies: response.headers.getSetCookie() },
  };
}

/** Role-scoped settings path; students live under the app shell. */
export function signInMethodsSettingsPath(
  role: 'student' | 'lecturer',
  locale: 'en' | 'id',
): string {
  const path = role === 'lecturer' ? '/admin/settings' : '/app/settings';
  return `${path}?locale=${locale}`;
}

function absoluteUrl(path: string): string {
  return new URL(path, getServerEnvironment().BETTER_AUTH_URL).toString();
}

function resolveLocale(identity: CurrentIdentity): 'en' | 'id' {
  return identity.profile.preferredLocale === 'id' ? 'id' : 'en';
}

/**
 * Sends the security notification after the mutation has committed. Failures
 * are logged and swallowed so delivery never rolls back or reports as done.
 */
async function notifyChange(input: {
  identity: CurrentIdentity;
  event: 'google_connected' | 'google_disconnected' | 'password_added';
}): Promise<void> {
  try {
    await sendSignInMethodChangeEmail({
      userId: input.identity.authUserId,
      email: input.identity.profile.email,
      name: input.identity.profile.name,
      event: input.event,
      occurredAt: new Date(),
    });
  } catch (error) {
    getLogger().warn(
      { userId: input.identity.authUserId, event: input.event },
      'Sign-in method change notification failed',
    );
    void error;
  }
}

async function loadProjection(
  db: AppDb,
  identity: CurrentIdentity,
): Promise<SignInMethods> {
  const rows = await readAccountRows(db, identity.authUserId);
  return projectSignInMethods(rows, identity);
}

/** `GET /api/v1/account/sign-in-methods`. */
export async function getSignInMethods(
  identity: CurrentIdentity,
): Promise<ServiceResult<SignInMethods>> {
  try {
    return { ok: true, data: await loadProjection(getAuthDb(), identity) };
  } catch {
    return {
      ok: false,
      failure: {
        status: 503,
        code: 'TECHNICAL_FAILURE',
        detail: 'Sign-in methods are temporarily unavailable',
      },
    };
  }
}

/**
 * Issues a Google authorization URL for account linking.
 *
 * Reauthentication gates the request; state is DB-backed and bound to the
 * current session by Better Auth. The link itself commits on the OAuth
 * callback, so the change notification is sent there, not here.
 */
export async function linkGoogleAccount(
  headers: Headers,
  identity: CurrentIdentity,
  body: GoogleLinkRequest,
): Promise<ServiceResult<GoogleAuthorization>> {
  if (!isGoogleOAuthConfigured()) {
    return { ok: false, failure: providerUnavailable() };
  }
  const db = getAuthDb();
  let rows: AccountRow[];
  try {
    rows = await readAccountRows(db, identity.authUserId);
  } catch {
    return {
      ok: false,
      failure: {
        status: 503,
        code: 'TECHNICAL_FAILURE',
        detail: 'Sign-in methods are temporarily unavailable',
      },
    };
  }
  if (findGoogleRow(rows) !== undefined) {
    return {
      ok: false,
      failure: {
        status: 409,
        code: 'INVALID_TRANSITION',
        detail: 'Google sign-in is already connected',
      },
    };
  }
  const reauthFailure = await requireReauthentication(
    headers,
    credentialHasPassword(rows),
    body.password,
  );
  if (reauthFailure !== null) return { ok: false, failure: reauthFailure };

  const locale = resolveLocale(identity);
  try {
    const response = await getAuth().api.linkSocialAccount({
      headers,
      body: {
        provider: 'google',
        callbackURL: absoluteUrl(
          signInMethodsSettingsPath(identity.profile.role, locale),
        ),
        errorCallbackURL: absoluteUrl(`/login?locale=${locale}&oauth=error`),
        disableRedirect: true,
      },
      asResponse: true,
    });
    return await readGoogleAuthorization(response);
  } catch (error) {
    return { ok: false, failure: mapAuthApiFailure(error) };
  }
}

/**
 * Disconnects Google after reauthentication and a last-method check.
 *
 * Better Auth refuses to unlink the final account, and `allowUnlinkingAll` is
 * false; this service additionally requires a password so the account can never
 * become unreachable. A session that is authenticated but not "fresh" for the
 * library's own 24 hour window is handled by the same guarded delete, because
 * the password/Google reauthentication above already satisfies our stricter
 * policy.
 */
export async function disconnectGoogleAccount(
  headers: Headers,
  identity: CurrentIdentity,
  body: { password?: string },
): Promise<ServiceResult<SignInMethods>> {
  const db = getAuthDb();
  let rows: AccountRow[];
  try {
    rows = await readAccountRows(db, identity.authUserId);
  } catch {
    return {
      ok: false,
      failure: {
        status: 503,
        code: 'TECHNICAL_FAILURE',
        detail: 'Sign-in methods are temporarily unavailable',
      },
    };
  }
  const googleRow = findGoogleRow(rows);
  if (googleRow === undefined) {
    return {
      ok: false,
      failure: {
        status: 409,
        code: 'INVALID_TRANSITION',
        detail: 'Google sign-in is not connected',
      },
    };
  }
  const hasPassword = credentialHasPassword(rows);
  if (!hasPassword) {
    return {
      ok: false,
      failure: {
        status: 409,
        code: 'INVALID_TRANSITION',
        detail: 'The last usable sign-in method cannot be removed',
      },
    };
  }
  const reauthFailure = await requireReauthentication(
    headers,
    hasPassword,
    body.password,
  );
  if (reauthFailure !== null) return { ok: false, failure: reauthFailure };

  try {
    await getAuth().api.unlinkAccount({
      headers,
      body: { accountId: googleRow.id },
    });
  } catch (error) {
    // Better Auth rejects stale sessions and last-account removal. Our own
    // reauthentication already ran, so a freshness rejection means the caller
    // must reauthenticate again; everything else maps by error code.
    return { ok: false, failure: mapAuthApiFailure(error) };
  }

  try {
    await getAuth().api.revokeOtherSessions({ headers });
  } catch (error) {
    getLogger().warn(
      { userId: identity.authUserId },
      'Revoking other sessions after disconnect failed',
    );
    void error;
  }

  await notifyChange({ identity, event: 'google_disconnected' });

  try {
    return {
      ok: true,
      data: await loadProjection(db, identity),
    };
  } catch {
    return {
      ok: false,
      failure: {
        status: 503,
        code: 'TECHNICAL_FAILURE',
        detail: 'Sign-in methods are temporarily unavailable',
      },
    };
  }
}

/**
 * Sets the first credential password for a Google-only account.
 *
 * A pre-existing password is a transition the API refuses with 409; the caller
 * uses the change-password flow instead. Other sessions are revoked because
 * adding a credential widens how the account can be reached.
 */
export async function setInitialPassword(
  headers: Headers,
  identity: CurrentIdentity,
  body: SetInitialPasswordRequest,
): Promise<ServiceResult<SignInMethods>> {
  const db = getAuthDb();
  let rows: AccountRow[];
  try {
    rows = await readAccountRows(db, identity.authUserId);
  } catch {
    return {
      ok: false,
      failure: {
        status: 503,
        code: 'TECHNICAL_FAILURE',
        detail: 'Sign-in methods are temporarily unavailable',
      },
    };
  }
  if (credentialHasPassword(rows)) {
    return {
      ok: false,
      failure: {
        status: 409,
        code: 'INVALID_TRANSITION',
        detail: 'A password is already set for this account',
      },
    };
  }
  const reauthFailure = await requireReauthentication(
    headers,
    false,
    undefined,
  );
  if (reauthFailure !== null) return { ok: false, failure: reauthFailure };

  try {
    await getAuth().api.setPassword({
      headers,
      body: { newPassword: body.newPassword },
    });
  } catch (error) {
    return { ok: false, failure: mapAuthApiFailure(error) };
  }

  try {
    await getAuth().api.revokeOtherSessions({ headers });
  } catch (error) {
    getLogger().warn(
      { userId: identity.authUserId },
      'Revoking other sessions after password set failed',
    );
    void error;
  }

  await notifyChange({ identity, event: 'password_added' });

  try {
    return { ok: true, data: await loadProjection(db, identity) };
  } catch {
    return {
      ok: false,
      failure: {
        status: 503,
        code: 'TECHNICAL_FAILURE',
        detail: 'Sign-in methods are temporarily unavailable',
      },
    };
  }
}

/**
 * Starts a Google reauthentication for the signed-in account. The callback
 * returns to the role settings page so the flow lands where the mutation began.
 */
export async function startGoogleReauthentication(
  headers: Headers,
  identity: CurrentIdentity,
  locale: 'en' | 'id',
): Promise<ServiceResult<GoogleAuthorization>> {
  if (!isGoogleOAuthConfigured()) {
    return { ok: false, failure: providerUnavailable() };
  }
  try {
    const response = await getAuth().api.signInSocial({
      headers,
      body: {
        provider: 'google',
        callbackURL: absoluteUrl(
          signInMethodsSettingsPath(identity.profile.role, locale),
        ),
        errorCallbackURL: absoluteUrl(`/login?locale=${locale}&oauth=error`),
        disableRedirect: true,
      },
      asResponse: true,
    });
    return await readGoogleAuthorization(response);
  } catch (error) {
    return { ok: false, failure: mapAuthApiFailure(error) };
  }
}

/**
 * Public Google sign-in start. The server chooses every return path from the
 * intent; a client-supplied URL is never accepted. A missing provider
 * configuration is `503 PROVIDER_UNAVAILABLE`, never a silent redirect.
 */
export async function startGoogleSignIn(
  headers: Headers,
  body: GoogleSignInStart,
): Promise<ServiceResult<GoogleAuthorization>> {
  const parsed = googleSignInStartSchema.safeParse(body);
  if (!parsed.success) {
    return {
      ok: false,
      failure: {
        status: 422,
        code: 'VALIDATION_FAILED',
        detail: 'Google sign-in payload failed validation',
      },
    };
  }
  if (!isGoogleOAuthConfigured()) {
    return { ok: false, failure: providerUnavailable() };
  }
  const { intent, locale } = parsed.data;
  const callbackPath =
    intent === 'invite'
      ? `/invite?locale=${locale}`
      : `/login?locale=${locale}&oauth=complete`;
  try {
    const response = await getAuth().api.signInSocial({
      headers,
      body: {
        provider: 'google',
        callbackURL: absoluteUrl(callbackPath),
        errorCallbackURL: absoluteUrl(`/login?locale=${locale}&oauth=error`),
        disableRedirect: true,
      },
      asResponse: true,
    });
    return await readGoogleAuthorization(response);
  } catch (error) {
    return { ok: false, failure: mapAuthApiFailure(error) };
  }
}
