import { and, eq } from 'drizzle-orm';
import { betterAuth, type Auth, type BetterAuthOptions } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { getServerEnvironment, resolveGoogleOAuthConfig } from '../config/env';
import {
  accounts,
  authSessions,
  users,
  verifications,
} from '../database/schema';
import { ensureStudentProfile } from '../../features/identity/profile';
import { sendSignInMethodChangeEmail } from '../../features/account-security/mailer';
import { sendEmailVerificationEmail } from '../../features/email-verification/mailer';
import { sendPasswordResetEmail } from '../../features/password-recovery/mailer';
import { closeAuthDatabase, getAuthDb } from './database';
import { isAuthoritativeGoogleEmail } from './google-identity';

const SESSION_EXPIRY_SECONDS = 60 * 60 * 24 * 7;
const SESSION_REFRESH_SECONDS = 60 * 60 * 24;

/**
 * Explicit session policy. The values are unchanged from the accepted auth
 * baseline: a seven-day absolute session that refreshes at most once a day, no
 * client-readable cookie cache, and password reset revokes every session.
 */
export const AUTH_SESSION_POLICY = {
  expiresInSeconds: SESSION_EXPIRY_SECONDS,
  updateAgeSeconds: SESSION_REFRESH_SECONDS,
  cookieCache: false,
  revokeOnPasswordReset: true,
} as const;

export type AuthService = Auth<BetterAuthOptions>;

/**
 * Secure cookies follow the parsed auth URL scheme. The environment schema
 * rejects URLs that neither `http:` nor `https:`, so an invalid value never
 * reaches here.
 */
export function isSecureAuthUrl(value: string): boolean {
  return new URL(value).protocol === 'https:';
}

function createAuth(): AuthService {
  const environment = getServerEnvironment();
  const secureCookies = isSecureAuthUrl(environment.BETTER_AUTH_URL);
  const google = resolveGoogleOAuthConfig(environment);

  const options: BetterAuthOptions = {
    baseURL: environment.BETTER_AUTH_URL,
    secret: environment.BETTER_AUTH_SECRET,
    database: drizzleAdapter(getAuthDb(), {
      provider: 'pg',
      usePlural: true,
      transaction: true,
      schema: {
        users,
        accounts,
        sessions: authSessions,
        verifications,
      },
    }),
    socialProviders: google
      ? {
          google: {
            clientId: google.clientId,
            clientSecret: google.clientSecret,
            // The provider defaults are exactly the identity scopes
            // `openid email profile`; no API, Drive, Gmail or offline access.
            includeGrantedScopes: false,
            accessType: 'online',
            // A Google account without authoritative email ownership gets no
            // session: the local verification email above must be completed and
            // the user signs in again.
            requireEmailVerification: true,
            mapProfileToUser: (profile) => ({
              emailVerified: isAuthoritativeGoogleEmail(
                profile.email,
                profile.hd,
              ),
            }),
          },
        }
      : undefined,
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: true,
      disableSignUp: false,
      resetPasswordTokenExpiresIn: 60 * 30,
      revokeSessionsOnPasswordReset: AUTH_SESSION_POLICY.revokeOnPasswordReset,
      sendResetPassword: async ({ user, token }) => {
        await sendPasswordResetEmail({
          userId: user.id,
          email: user.email,
          name: user.name,
          token,
        });
      },
    },
    emailVerification: {
      expiresIn: 60 * 60 * 24,
      sendOnSignUp: true,
      sendOnSignIn: false,
      autoSignInAfterVerification: false,
      sendVerificationEmail: async ({ user, token }) => {
        await sendEmailVerificationEmail({
          userId: user.id,
          email: user.email,
          name: user.name,
          token,
        });
      },
    },
    user: {
      changeEmail: { enabled: false },
      deleteUser: { enabled: false },
    },
    account: {
      // Google id/access tokens are retained only because the library stores
      // them per account; encrypt at rest and request no refresh token
      // (`accessType: 'online'`). Nothing exposes them to clients.
      encryptOAuthTokens: true,
      accountLinking: {
        enabled: true,
        // Never link on a matching email during sign-in. Linking requires the
        // authenticated `link-social` action; a collision fails closed.
        disableImplicitLinking: true,
        allowDifferentEmails: false,
        allowUnlinkingAll: false,
      },
    },
    session: {
      expiresIn: AUTH_SESSION_POLICY.expiresInSeconds,
      updateAge: AUTH_SESSION_POLICY.updateAgeSeconds,
      cookieCache: { enabled: AUTH_SESSION_POLICY.cookieCache },
    },
    rateLimit: {
      enabled: true,
      storage: 'memory',
      window: 60,
      max: 100,
      customRules: {
        '/ok': { window: 10, max: 2 },
        '/send-verification-email': { window: 60, max: 5 },
        /**
         * `bun test tests/auth` runs every file in one process, so the library's
         * default `/sign-up` and `/sign-in` rule (3 per 10 seconds) throttles
         * unrelated tests that create fixture accounts, producing a flaky 429.
         * Relax only the HTTP throttle under `NODE_ENV=test`; production and
         * development keep the library defaults, and the limiter mechanism is
         * still exercised by the `/ok` rule above and the forwarded-header test.
         */
        ...(process.env.NODE_ENV === 'test'
          ? {
              '/sign-up/email': { window: 10, max: 1_000 },
              '/sign-in/email': { window: 10, max: 1_000 },
              // The resend suite clears its own 60-second cooldown between
              // tests; the per-path throttle would otherwise accumulate across
              // files sharing one process. Production keeps 5 per minute.
              '/send-verification-email': { window: 10, max: 1_000 },
            }
          : {}),
        '/request-password-reset': { window: 60, max: 5 },
        '/reset-password': { window: 60, max: 10 },
        /**
         * Recovery paths share one process-wide per-path bucket across every
         * test file, so the same `NODE_ENV=test` relaxation keeps the recovery
         * suite from throttling itself. Production and development keep the
         * 5/10 per 60 seconds rules above.
         */
        ...(process.env.NODE_ENV === 'test'
          ? {
              '/request-password-reset': { window: 10, max: 1_000 },
              '/reset-password': { window: 10, max: 1_000 },
            }
          : {}),
      },
    },
    trustedOrigins: [environment.BETTER_AUTH_URL],
    advanced: {
      cookiePrefix: environment.BETTER_AUTH_COOKIE_PREFIX,
      // Better Auth skips origin checks when NODE_ENV=test; keep them active.
      disableOriginCheck: false,
      disableCSRFCheck: false,
      // Next Route Handlers expose no peer-socket API. A forwarded address is
      // trusted only when TRUSTED_CLIENT_IP_HEADER names it explicitly and the
      // deployment keeps the app port behind that ingress; otherwise every
      // client-supplied header is ignored and the coarse shared limiter stays.
      ipAddress: {
        ipAddressHeaders:
          environment.TRUSTED_CLIENT_IP_HEADER === ''
            ? []
            : [environment.TRUSTED_CLIENT_IP_HEADER],
      },
      useSecureCookies: secureCookies,
      defaultCookieAttributes: {
        httpOnly: true,
        sameSite: 'lax',
        secure: secureCookies,
        path: '/',
      },
    },
    databaseHooks: {
      user: {
        create: {
          after: async (user) => {
            await ensureStudentProfile(getAuthDb(), {
              id: user.id,
              email: user.email,
              name: user.name,
              image: user.image,
            });
          },
        },
      },
      account: {
        create: {
          /**
           * Explicit Google linking commits when the provider callback creates
           * the account row, so that is the only reliable success signal. A
           * brand-new Google registration has no credential account yet and is
           * not a sign-in method change, so it is skipped.
           */
          after: async (account) => {
            if (account.providerId !== 'google') return;
            try {
              const db = getAuthDb();
              const [credential] = await db
                .select({ id: accounts.id })
                .from(accounts)
                .where(
                  and(
                    eq(accounts.userId, account.userId),
                    eq(accounts.providerId, 'credential'),
                  ),
                )
                .limit(1);
              if (!credential) return;
              const [user] = await db
                .select({ email: users.email, name: users.name })
                .from(users)
                .where(eq(users.id, account.userId))
                .limit(1);
              if (!user) return;
              void sendSignInMethodChangeEmail({
                userId: account.userId,
                email: user.email,
                name: user.name,
                event: 'google_connected',
                occurredAt: account.createdAt ?? new Date(),
              });
            } catch {
              // Notification delivery is best effort and must never fail the
              // provider callback or the committed link.
            }
          },
        },
      },
    },
  };

  return betterAuth(options);
}

let authInstance: AuthService | null = null;

/** Lazily created singleton used by every server-side auth call. */
export function getAuth(): AuthService {
  authInstance ??= createAuth();
  return authInstance;
}

export async function closeAuth(): Promise<void> {
  authInstance = null;
  await closeAuthDatabase();
}

export {
  closeAuthDatabase,
  getAuthDatabase,
  getAuthDb,
  getAuthSql,
} from './database';
