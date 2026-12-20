'use client';

import { QueryCache, QueryClient, focusManager } from '@tanstack/react-query';
import type { Query } from '@tanstack/query-core';
import { ApiProblemError } from '@/features/learning-content/api-client';
import { isSessionInvalidatingFailure } from './cache-security';

/**
 * Cache policy constants (Balanced configuration, approved for R01).
 * `refetchOnWindowFocus` stays disabled: focus is not proof of data change and
 * it would fight with server `no-store` semantics on restricted resources.
 */
export const CACHE_TTL_MS = {
  /** Ordinary safe read views. */
  default: 45_000,
  /** Published learning content and banner metadata. */
  publishedContent: 180_000,
  /** Personal progress/projection surfaces. */
  personalProjection: 20_000,
  /** Student history list. */
  studentHistory: 45_000,
  /** Lecturer mutable read-only management views. */
  lecturerManagement: 20_000,
  /** Finalized assessment result display (freshly authorized only). */
  finalizedResult: 60_000,
  /** Inactive query garbage collection. */
  gcTime: 300_000,
} as const;

export type CacheTtlKey = keyof typeof CACHE_TTL_MS;

declare module '@tanstack/react-query' {
  interface Register {
    queryMeta: { ttl?: CacheTtlKey };
  }
}

const MS_PER_SECOND = 1000;
const MAX_RETRY_AFTER_DELAY_MS = 30_000;

/** Retry-After-aware transient retry: at most one attempt for safe GETs. */
const TRANSIENT_STATUS = new Set([408, 500, 502, 503, 504]);

export function isTransientGetError(error: unknown): boolean {
  return error instanceof ApiProblemError && TRANSIENT_STATUS.has(error.status);
}

function retryAfterMsFromHeaders(error: ApiProblemError): number | undefined {
  const raw = error.headers?.get('retry-after');
  if (!raw) return undefined;
  const seconds = Number(raw);
  if (Number.isFinite(seconds)) {
    return Math.min(seconds * MS_PER_SECOND, MAX_RETRY_AFTER_DELAY_MS);
  }
  const dateMs = Date.parse(raw);
  if (Number.isFinite(dateMs)) {
    return Math.min(Math.max(dateMs - Date.now(), 0), MAX_RETRY_AFTER_DELAY_MS);
  }
  return undefined;
}

type ScopeQuery = Query;

function resolveStaleTimeMs(query: ScopeQuery): number {
  const ttl = query.meta?.ttl;
  return ttl ? CACHE_TTL_MS[ttl] : CACHE_TTL_MS.default;
}

/**
 * Creates the single QueryClient used by one authenticated account/role
 * scope. The provider recreates it only when that scope changes, so cached
 * data is never shared across accounts or roles.
 */
export function createQueryClientForScope(): QueryClient {
  const client: QueryClient = new QueryClient({
    queryCache: new QueryCache({
      onError: (error, query) => {
        if (!(error instanceof ApiProblemError)) return;
        if (error.status === 401 || isSessionInvalidatingFailure(error)) {
          // Session invalidation: cancel in-flight requests, drop every
          // cached entry for this scope and reload through the server guard.
          void client.cancelQueries();
          client.clear();
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent('iserve:session-invalidated'));
          }
          return;
        }
        if (error.status === 403) {
          // Resource-level denial: never keep the restricted payload around.
          client.removeQueries({ queryKey: query.queryKey, exact: true });
        }
      },
    }),
    defaultOptions: {
      queries: {
        staleTime: resolveStaleTimeMs,
        gcTime: CACHE_TTL_MS.gcTime,
        refetchOnWindowFocus: false,
        refetchOnReconnect: true,
        retry: (failureCount, error) =>
          failureCount < 1 && isTransientGetError(error),
        retryDelay: (attempt, error) => {
          const hint =
            error instanceof ApiProblemError
              ? retryAfterMsFromHeaders(error)
              : undefined;
          if (
            hint !== undefined &&
            hint > 0 &&
            hint <= MAX_RETRY_AFTER_DELAY_MS
          ) {
            return hint;
          }
          return Math.min(1000 * 2 ** attempt, 5000);
        },
      },
      mutations: {
        retry: false,
      },
    },
  });
  return client;
}
// TanStack's own focus manager already tracks visibility; register the default
// window listeners so background refresh happens only on reconnect events we
// explicitly allow, never on plain window focus.
focusManager.setEventListener((setFocused) => {
  if (typeof window === 'undefined' || !window.addEventListener) {
    return () => {};
  }
  const onFocus = () => setFocused(true);
  const onBlur = () => setFocused(false);
  window.addEventListener('focus', onFocus, false);
  window.addEventListener('blur', onBlur, false);
  return () => {
    window.removeEventListener('focus', onFocus);
    window.removeEventListener('blur', onBlur);
  };
});
