import { createHash, randomBytes } from 'node:crypto';

/** 256 bits of entropy; base64url encodes the raw bytes to 43 characters. */
export const INVITATION_TOKEN_BYTES = 32;

/**
 * Creates a fresh invitation token and its storage hash.
 *
 * The raw token is returned exactly once (to be placed in the invite link) and
 * is never persisted; only the SHA-256 hex digest is stored.
 */
export function createInvitationToken(): { token: string; tokenHash: string } {
  const token = randomBytes(INVITATION_TOKEN_BYTES).toString('base64url');
  return { token, tokenHash: hashInvitationToken(token) };
}

/** SHA-256 hex of the raw token; the only value persisted. */
export function hashInvitationToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}
