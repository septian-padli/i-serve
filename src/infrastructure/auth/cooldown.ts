/**
 * Per-process auth email cooldown.
 *
 * A cooldown never authorizes anything; it only bounds repeated delivery for
 * one normalized address. The store is deliberately in-memory, following the
 * ADR-047 per-process abuse-guard decision: it resets on restart and must be
 * replaced by a shared limiter before multi-instance deployment.
 */
const DEFAULT_WINDOW_MS = 60_000;
const MAX_ENTRIES = 10_000;
const MAX_KEY_LENGTH = 512;

const entries = new Map<string, number>();

/**
 * Returns true when `key` was not seen inside `windowMs`, then records `now`.
 *
 * The map is hard-bounded: expired entries are swept first, then the oldest
 * recorded key is evicted until one slot is free. Without the second step an
 * unauthenticated caller could grow the map without limit inside one window.
 */
export function consumeAuthCooldown(
  key: string,
  windowMs: number = DEFAULT_WINDOW_MS,
  now: number = Date.now(),
): boolean {
  const boundedKey =
    key.length > MAX_KEY_LENGTH ? key.slice(0, MAX_KEY_LENGTH) : key;
  const last = entries.get(boundedKey);
  if (last !== undefined && now - last < windowMs) return false;

  if (entries.size >= MAX_ENTRIES) {
    for (const [existingKey, at] of entries) {
      if (now - at >= windowMs) entries.delete(existingKey);
    }
    while (entries.size >= MAX_ENTRIES) {
      const oldestKey = entries.keys().next().value;
      if (oldestKey === undefined) break;
      entries.delete(oldestKey);
    }
  }

  entries.set(boundedKey, now);
  return true;
}

/** Test-only: clears every recorded cooldown. */
export function resetAuthCooldowns(): void {
  entries.clear();
  buckets.clear();
}

export interface AuthRateLimitPolicy {
  /** Maximum admitted requests inside one fixed window. */
  max: number;
  windowMs: number;
}

interface RateLimitBucket {
  windowStart: number;
  windowMs: number;
  count: number;
}

const buckets = new Map<string, RateLimitBucket>();

function pruneRateLimitBuckets(now: number): void {
  if (buckets.size < MAX_ENTRIES) return;
  for (const [existingKey, bucket] of buckets) {
    if (now - bucket.windowStart >= bucket.windowMs) {
      buckets.delete(existingKey);
    }
  }
  while (buckets.size >= MAX_ENTRIES) {
    const oldestKey = buckets.keys().next().value;
    if (oldestKey === undefined) break;
    buckets.delete(oldestKey);
  }
}

/**
 * Fixed-window counter for unauthenticated or sensitive operations. Like the
 * cooldown it is deliberately per-process and must move to a shared store
 * before multi-instance deployment; it never authorizes anything.
 */
export function consumeAuthRateLimit(
  key: string,
  policy: AuthRateLimitPolicy,
  now: number = Date.now(),
): boolean {
  if (!Number.isInteger(policy.max) || policy.max <= 0) {
    throw new Error('Auth rate-limit max must be a positive integer');
  }
  if (!Number.isInteger(policy.windowMs) || policy.windowMs <= 0) {
    throw new Error('Auth rate-limit window must be a positive integer');
  }
  const boundedKey =
    key.length > MAX_KEY_LENGTH ? key.slice(0, MAX_KEY_LENGTH) : key;
  const existing = buckets.get(boundedKey);
  if (!existing || now - existing.windowStart >= policy.windowMs) {
    pruneRateLimitBuckets(now);
    buckets.set(boundedKey, {
      windowStart: now,
      windowMs: policy.windowMs,
      count: 1,
    });
    return true;
  }
  if (existing.count >= policy.max) return false;
  existing.count += 1;
  return true;
}
