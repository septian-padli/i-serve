import { getServerEnvironment, resolveGoogleOAuthConfig } from '../config/env';
import { getLogger } from '../observability/logger';

/**
 * Google-owned mailbox domains whose `email_verified` claim is authoritative
 * without a Workspace hosted-domain (`hd`) claim.
 */
const GOOGLE_OWNED_MAILBOX_DOMAINS: Record<string, true> = {
  'gmail.com': true,
  'googlemail.com': true,
};

/**
 * A Google-only account cannot confirm a password it does not have, so its
 * session must be recent enough to count as a reauthentication.
 */
export const GOOGLE_OAUTH_REAUTH_MAX_AGE_SECONDS = 300;

/** Environment-specific provider callback. Never hard-code a host. */
export function googleOAuthCallbackUrl(baseUrl: string): string {
  return new URL('/api/auth/callback/google', baseUrl).toString();
}

/**
 * Whether the provider is usable at all. A partial credential pair is a
 * deployment error: it is reported through the logger and Google stays
 * disabled, so email/password authentication keeps working while the
 * misconfiguration remains visible in the logs.
 */
export function isGoogleOAuthConfigured(): boolean {
  try {
    return resolveGoogleOAuthConfig(getServerEnvironment()) !== null;
  } catch (error) {
    getLogger().error(
      {
        reason: 'GOOGLE_OAUTH_CONFIGURATION_INCOMPLETE',
        error: error instanceof Error ? error.message : 'unknown',
      },
      'Google OAuth configuration is incomplete; the provider stays disabled',
    );
    return false;
  }
}

/**
 * Google proves ownership of an address in three ways. `email_verified` alone
 * covers only Google-owned mailboxes and Workspace accounts, whose verified
 * `hd` claim names the hosted domain. Any other address (for example a
 * third-party mailbox registered as a Google account) gets `email_verified`
 * from Google without proving control of that mailbox, so the application
 * requires its own verification email before granting access.
 */
export function isAuthoritativeGoogleEmail(
  email: string,
  hostedDomain: string | null | undefined,
): boolean {
  const trimmed = email.trim().toLowerCase();
  const separator = trimmed.lastIndexOf('@');
  if (separator <= 0 || separator === trimmed.length - 1) return false;
  const domain = trimmed.slice(separator + 1);
  if (hostedDomain !== null && hostedDomain !== undefined) {
    const normalizedHost = hostedDomain.trim().toLowerCase();
    if (normalizedHost !== '') return true;
  }
  return GOOGLE_OWNED_MAILBOX_DOMAINS[domain] === true;
}
