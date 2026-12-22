import type { QueryClient } from '@tanstack/react-query';
import { CACHE_TTL_MS } from './query-client';

export const INTENT_PREFETCH_DELAY_MS = 150;
export const INTENT_PREFETCH_RETENTION_MS = 10_000;
export const INTENT_PREFETCH_MAX_AGE_MS = 5_000;

interface IntentPrefetchEntry {
  readonly controller: AbortController;
  readonly startedAt: number;
  readonly promise: Promise<unknown>;
  consumed: boolean;
  cleanupTimer: ReturnType<typeof setTimeout> | null;
}

const registry = new WeakMap<QueryClient, Map<string, IntentPrefetchEntry>>();

function entriesFor(client: QueryClient): Map<string, IntentPrefetchEntry> {
  let entries = registry.get(client);
  if (!entries) {
    entries = new Map();
    registry.set(client, entries);
  }
  return entries;
}

function keySignature(queryKey: readonly unknown[]): string {
  return JSON.stringify(queryKey);
}

export interface PrefetchEnvironment {
  readonly visibilityState?: DocumentVisibilityState;
  readonly online?: boolean;
  readonly saveData?: boolean;
  readonly effectiveType?: string;
  readonly prefersReducedData?: boolean;
}

/** Network visibility only; authorization is always validated by the destination query. */
export function isIntentPrefetchAllowed(
  env: PrefetchEnvironment = {
    visibilityState:
      typeof document === 'undefined' ? undefined : document.visibilityState,
    online: typeof navigator === 'undefined' ? undefined : navigator.onLine,
    saveData:
      typeof navigator === 'undefined'
        ? undefined
        : (
            navigator as Navigator & {
              connection?: { saveData?: boolean; effectiveType?: string };
            }
          ).connection?.saveData,
    effectiveType:
      typeof navigator === 'undefined'
        ? undefined
        : (
            navigator as Navigator & {
              connection?: { saveData?: boolean; effectiveType?: string };
            }
          ).connection?.effectiveType,
    prefersReducedData:
      typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-reduced-data: reduce)').matches
        : undefined,
  },
): boolean {
  if (env.visibilityState !== undefined && env.visibilityState !== 'visible') {
    return false;
  }
  if (env.online === false) return false;
  if (env.saveData === true) return false;
  if (env.prefersReducedData === true) return false;
  if (
    env.effectiveType !== undefined &&
    env.effectiveType !== '4g' &&
    env.effectiveType !== '5g'
  ) {
    return false;
  }
  return true;
}

/** True when the query cache already holds a fresh validated query. */
export function isCachedQueryFresh(
  client: QueryClient,
  queryKey: readonly unknown[],
  ttl: keyof typeof CACHE_TTL_MS,
): boolean {
  const state = client.getQueryState(queryKey);
  if (!state || state.isInvalidated) return false;
  if (!state.dataUpdatedAt) return false;
  return Date.now() - state.dataUpdatedAt < CACHE_TTL_MS[ttl];
}

/**
 * Starts one raw read-only GET for an intended navigation. The destination's
 * authoritative query still performs fresh access validation before display.
 */
export function startIntentPrefetch<TData>(
  client: QueryClient,
  queryKey: readonly unknown[],
  fetcher: (context: { signal: AbortSignal }) => Promise<TData>,
): void {
  const signature = keySignature(queryKey);
  const entries = entriesFor(client);
  const existing = entries.get(signature);
  if (existing) return;

  // At most one unconsumed speculative request may be live per QueryClient.
  // Consumed entries were removed by consumeIntentPrefetch and are owned by
  // their destination query, so they are never aborted here.
  for (const [otherSignature, otherEntry] of entries) {
    if (otherSignature === signature) continue;
    if (otherEntry.cleanupTimer) clearTimeout(otherEntry.cleanupTimer);
    entries.delete(otherSignature);
    otherEntry.controller.abort();
  }

  const controller = new AbortController();
  const startedAt = Date.now();
  const settle = (): void => {
    const current = entries.get(signature);
    if (current?.cleanupTimer) clearTimeout(current.cleanupTimer);
    entries.delete(signature);
  };
  const promise = fetcher({ signal: controller.signal })
    .then((value) => {
      const current = entries.get(signature);
      if (current === entry) {
        if (current.consumed) {
          entries.delete(signature);
        } else {
          current.cleanupTimer = setTimeout(() => {
            if (entries.get(signature) === entry) {
              controller.abort();
              entries.delete(signature);
            }
          }, INTENT_PREFETCH_RETENTION_MS);
        }
      }
      return value;
    })
    .catch((error: unknown) => {
      if (entries.get(signature) === entry) settle();
      throw error;
    });
  const entry: IntentPrefetchEntry = {
    controller,
    startedAt,
    promise,
    consumed: false,
    cleanupTimer: null,
  };
  // Prevent an unconsumed failed prefetch from becoming an unhandled rejection.
  void promise.catch(() => undefined);
  entries.set(signature, entry);
}

/** Cancels an unconsumed in-flight intent prefetch and forgets its bytes. */
export function cancelIntentPrefetch(
  client: QueryClient,
  queryKey: readonly unknown[],
): void {
  const signature = keySignature(queryKey);
  const entries = registry.get(client);
  const entry = entries?.get(signature);
  if (!entries || !entry || entry.consumed) return;
  if (entry.cleanupTimer) clearTimeout(entry.cleanupTimer);
  entries.delete(signature);
  entry.controller.abort();
}

/**
 * Hands a just-prefetched GET to the destination query exactly once. Expired
 * entries are discarded; a failed prefetch rejects so the normal query retry
 * path can run a fresh request.
 */
export function consumeIntentPrefetch<TData>(
  client: QueryClient,
  queryKey: readonly unknown[],
  signal?: AbortSignal,
): Promise<TData> | null {
  const signature = keySignature(queryKey);
  const entries = registry.get(client);
  const entry = entries?.get(signature);
  if (!entries || !entry) return null;
  if (Date.now() - entry.startedAt > INTENT_PREFETCH_MAX_AGE_MS) {
    if (entry.cleanupTimer) clearTimeout(entry.cleanupTimer);
    entries.delete(signature);
    entry.controller.abort();
    return null;
  }
  entry.consumed = true;
  entries.delete(signature);
  if (entry.cleanupTimer) clearTimeout(entry.cleanupTimer);
  if (signal) {
    if (signal.aborted) {
      entry.controller.abort();
      return Promise.reject(
        new DOMException('Aborted', 'AbortError'),
      ) as Promise<TData>;
    }
    signal.addEventListener('abort', () => entry.controller.abort(), {
      once: true,
    });
  }
  return entry.promise as Promise<TData>;
}
