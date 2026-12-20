/** Safety margin below which a signed read URL is never reused or started. */
export const SIGNED_READ_URL_SAFETY_MARGIN_MS = 60_000;

/**
 * Validates a signed read URL response without re-signing or extending it.
 * The URL is usable only when its expiry agrees with the response and remains
 * beyond the safety margin. Does not inspect or persist the signature value.
 */
export function isSignedReadUrlUsable(input: {
  url: string;
  expiresAt: string;
  now?: number;
}): boolean {
  const now = input.now ?? Date.now();
  const expiresMs = Date.parse(input.expiresAt);
  if (!Number.isFinite(expiresMs)) return false;
  if (expiresMs - now <= SIGNED_READ_URL_SAFETY_MARGIN_MS) return false;
  let parsed: URL;
  try {
    parsed = new URL(input.url, 'http://local.invalid');
  } catch {
    return false;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
  const urlExpires = parsed.searchParams.get('expires');
  if (urlExpires !== null) {
    const urlExpiresMs = Number(urlExpires);
    if (!Number.isFinite(urlExpiresMs) || urlExpiresMs !== expiresMs) {
      return false;
    }
  }
  return true;
}
