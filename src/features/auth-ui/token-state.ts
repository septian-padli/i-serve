/**
 * Structural classification for reset/invitation links.
 *
 * This is presentation-only: the foundation has no recovery or invitation
 * service, so a token can never be verified, consumed or judged expired here.
 * The helper only distinguishes a missing link from a string that cannot be a
 * link token, and otherwise reports that the link is unverifiable.
 */
export type AuthLinkTokenState = 'missing' | 'malformed' | 'unverifiable';

const LINK_TOKEN_PATTERN = /^[A-Za-z0-9._~-]{16,256}$/;

export function classifyAuthLinkToken(
  token: string | null | undefined,
): AuthLinkTokenState {
  const value = token?.trim() ?? '';
  if (value.length === 0) {
    return 'missing';
  }
  return LINK_TOKEN_PATTERN.test(value) ? 'unverifiable' : 'malformed';
}
