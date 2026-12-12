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

const entries = new Map<string, number>();

/** Returns true when `key` was not seen inside `windowMs`, then records `now`. */
export function consumeAuthCooldown(
  key: string,
  windowMs: number = DEFAULT_WINDOW_MS,
  now: number = Date.now(),
): boolean {
  if (entries.size > MAX_ENTRIES) {
    for (const [existingKey, at] of entries) {
      if (now - at >= windowMs) entries.delete(existingKey);
    }
  }
  const last = entries.get(key);
  if (last !== undefined && now - last < windowMs) return false;
  entries.set(key, now);
  return true;
}

/** Test-only: clears every recorded cooldown. */
export function resetAuthCooldowns(): void {
  entries.clear();
}
