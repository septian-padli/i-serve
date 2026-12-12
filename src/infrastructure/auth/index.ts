import { betterAuth, type Auth, type BetterAuthOptions } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { getServerEnvironment } from '../config/env';
import {
  accounts,
  authSessions,
  users,
  verifications,
} from '../database/schema';
import { ensureStudentProfile } from '../../features/identity/profile';
import { sendEmailVerificationEmail } from '../../features/email-verification/mailer';
import { sendPasswordResetEmail } from '../../features/password-recovery/mailer';
import { closeAuthDatabase, getAuthDb } from './database';

const SESSION_EXPIRY_SECONDS = 60 * 60 * 24 * 7;
const SESSION_REFRESH_SECONDS = 60 * 60 * 24;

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
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: true,
      disableSignUp: false,
      resetPasswordTokenExpiresIn: 60 * 30,
      revokeSessionsOnPasswordReset: true,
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
      accountLinking: { enabled: false, disableImplicitLinking: true },
    },
    session: {
      expiresIn: SESSION_EXPIRY_SECONDS,
      updateAge: SESSION_REFRESH_SECONDS,
      cookieCache: { enabled: false },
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
      // Better Auth skips origin checks when NODE_ENV=test; keep them active.
      disableOriginCheck: false,
      disableCSRFCheck: false,
      // Next Route Handlers expose no peer-socket API. Until trusted ingress is
      // approved, ignore every client-supplied forwarded header and keep the
      // deliberately coarse shared per-path limiter.
      ipAddress: { ipAddressHeaders: [] },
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
