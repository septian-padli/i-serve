import { createHash, randomBytes } from 'node:crypto';

/**
 * Opaque browser-side invitation context.
 *
 * The cookie carries an independent 256-bit secret, never the emailed token.
 * Only its SHA-256 digest is persisted on the invitation row, so a database
 * read cannot reconstruct the cookie value.
 */
export const INVITATION_CONTINUATION_COOKIE = 'iserve_invitation_context';

/** The continuation is deliberately short-lived; the invitation itself is not. */
export const INVITATION_CONTINUATION_TTL_MS = 30 * 60 * 1000;

const SECRET_BYTES = 32;
const TTL_SECONDS = Math.floor(INVITATION_CONTINUATION_TTL_MS / 1000);

/** 256 random bits encoded as 43 base64url characters. */
export function createContinuationSecret(): string {
  return randomBytes(SECRET_BYTES).toString('base64url');
}

/** SHA-256 hex of the continuation secret; the only value persisted. */
export function hashContinuationSecret(secret: string): string {
  return createHash('sha256').update(secret).digest('hex');
}

/** Reads the continuation secret from the request Cookie header. */
export function readContinuationSecret(request: Request): string | null {
  const header = request.headers.get('cookie');
  if (!header) return null;

  for (const part of header.split(';')) {
    const separator = part.indexOf('=');
    if (separator === -1) continue;
    const name = part.slice(0, separator).trim();
    if (name !== INVITATION_CONTINUATION_COOKIE) continue;
    const value = part.slice(separator + 1).trim();
    return value.length > 0 ? value : null;
  }

  return null;
}

/**
 * Secure cookies follow the parsed auth URL scheme, matching Better Auth's own
 * cookie policy. Read directly from the environment so a Cookie builder does
 * not require the full server environment to be valid.
 */
function authUrlIsHttps(): boolean {
  const value = process.env.BETTER_AUTH_URL;
  if (!value) return false;
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
}

function cookieAttributes(): string[] {
  const attributes = [
    `Max-Age=${TTL_SECONDS}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
  ];
  if (authUrlIsHttps()) attributes.push('Secure');
  return attributes;
}

/** Full Set-Cookie value that stores the continuation secret. */
export function continuationCookie(secret: string): string {
  return [
    `${INVITATION_CONTINUATION_COOKIE}=${secret}`,
    ...cookieAttributes(),
  ].join('; ');
}

/** Full Set-Cookie value that immediately expires the continuation cookie. */
export function clearContinuationCookie(): string {
  return [
    `${INVITATION_CONTINUATION_COOKIE}=`,
    'Max-Age=0',
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    ...(authUrlIsHttps() ? ['Secure'] : []),
  ].join('; ');
}
