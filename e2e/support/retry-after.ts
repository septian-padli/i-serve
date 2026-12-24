/**
 * Bounded retry wait for an HTTP 429 response. Prefers x-retry-after, falls
 * back to retry-after, validates finite numeric values and clamps the final
 * wait to at most 15 seconds (default 11).
 */
export function retryDelaySeconds(
  xRetryAfter: string | null | undefined,
  retryAfter: string | null | undefined,
): number {
  for (const raw of [xRetryAfter, retryAfter]) {
    if (raw === null || raw === undefined || raw.trim() === '') continue;
    const parsed = Number(raw);
    if (Number.isFinite(parsed)) {
      return Math.min(Math.max(parsed, 1) + 1, 15);
    }
  }
  return 11;
}
