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
  loginBuckets.clear();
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
// Separate store: a flood of sign-in addresses must not evict other buckets.
const loginBuckets = new Map<string, RateLimitBucket>();

function pruneRateLimitBuckets(
  buckets: Map<string, RateLimitBucket>,
  now: number,
): void {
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
    pruneRateLimitBuckets(buckets, now);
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

/** Wrong passwords admitted per email address inside one fixed window. */
export const LOGIN_FAILURE_POLICY: AuthRateLimitPolicy = {
  max: 10,
  windowMs: 15 * 60_000,
};

function loginKey(email: string): string {
  return email.toLowerCase().slice(0, MAX_KEY_LENGTH);
}

export type LoginAttempt =
  | { allowed: false; retryAfterSeconds: number }
  | {
      allowed: true;
      /** Returns the reserved slot when the password was not wrong. */
      release: () => void;
    };

/**
 * Reserves one wrong-password slot for `email` before the password is checked,
 * so parallel guesses cannot pass the limit together. The window starts at the
 * first reservation and is never extended by later or refused attempts.
 */
export function beginLoginAttempt(
  email: string,
  now: number = Date.now(),
): LoginAttempt {
  const { max, windowMs } = LOGIN_FAILURE_POLICY;
  const key = loginKey(email);
  let bucket = loginBuckets.get(key);
  if (!bucket || now - bucket.windowStart >= windowMs) {
    loginBuckets.delete(key);
    pruneRateLimitBuckets(loginBuckets, now);
    bucket = { windowStart: now, windowMs, count: 0 };
    loginBuckets.set(key, bucket);
  }
  if (bucket.count >= max) {
    return {
      allowed: false,
      retryAfterSeconds: Math.ceil(
        (bucket.windowStart + windowMs - now) / 1000,
      ),
    };
  }
  bucket.count += 1;
  const reserved = bucket;
  return {
    allowed: true,
    release: () => {
      reserved.count -= 1;
      if (reserved.count === 0 && loginBuckets.get(key) === reserved) {
        loginBuckets.delete(key);
      }
    },
  };
}

/** Forgets wrong passwords after a successful sign-in or password reset. */
export function clearLoginFailures(email: string): void {
  loginBuckets.delete(loginKey(email));
}
