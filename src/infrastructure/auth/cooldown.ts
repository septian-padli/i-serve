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
}
