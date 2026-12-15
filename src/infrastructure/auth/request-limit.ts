import { trustedClientIp } from './client-ip';
import { consumeAuthRateLimit, type AuthRateLimitPolicy } from './cooldown';

/**
 * Applies one fixed-window bucket per trusted client address, or one shared
 * bucket when no trusted ingress header is configured. Returns `false` when the
 * caller must answer 429.
 */
export function allowRequest(
  request: Request,
  scope: string,
  policy: AuthRateLimitPolicy,
): boolean {
  const clientIp = trustedClientIp(request.headers);
  return consumeAuthRateLimit(`${scope}:${clientIp ?? 'shared'}`, policy);
}
