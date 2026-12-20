'use client';

import { QueryCache, QueryClient, focusManager } from '@tanstack/react-query';
import type { Query } from '@tanstack/query-core';
import { ApiProblemError } from '@/features/learning-content/api-client';
import {
  SESSION_INVALIDATED_EVENT,
  evictForbiddenResource,
  isSessionInvalidatingFailure,
  resourceTargetFromQueryKey,
  type CacheScope,
} from './cache-security';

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
  /** Finalized safe result summary (conservative; fresh access gate always). */
  finalizedResult: 45_000,
  /** Inactive query garbage collection (inactive GC 300s). */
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
  if (error instanceof ApiProblemError) {
    return TRANSIENT_STATUS.has(error.status);
  }
  // Fetch network failures surface as TypeError; retry once, never AbortError.
  return error instanceof TypeError && error.name !== 'AbortError';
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
    return Math.min(
      Math.max(dateMs - Date.now(), 0),
      MAX_RETRY_AFTER_DELAY_MS,
    );
  }
  return undefined;
}

type ScopeQuery = Query;

function resolveStaleTimeMs(query: ScopeQuery): number {
  const ttl = query.meta?.ttl;
  return ttl ? CACHE_TTL_MS[ttl] : CACHE_TTL_MS.default;
}

function handleSessionInvalidation(client: QueryClient): void {
  void client.cancelQueries();
  client.clear();
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(SESSION_INVALIDATED_EVENT));
  }
}

/**
 * Creates the single QueryClient used by one authenticated account/role
 * scope. The provider recreates it only when that scope changes, so cached
 * data is never shared across accounts or roles.
 */
export function createQueryClientForScope(scope?: CacheScope): QueryClient {
  const client: QueryClient = new QueryClient({
    queryCache: new QueryCache({
      onError: (error, query) => {
        if (!(error instanceof ApiProblemError)) return;
        if (error.status === 401 || isSessionInvalidatingFailure(error)) {
          handleSessionInvalidation(client);
          return;
        }
        if (scope && (error.status === 403 || error.status === 404)) {
          if (query.getObserversCount() > 0) {
            // Removing an actively observed query makes the observer refetch
            // immediately, which repeats the denied request in a loop. The
            // authorization error already hides cached data; a later mount
            // still performs fresh validation and evicts on denial.
            return;
          }
          const target = resourceTargetFromQueryKey(scope, query.queryKey);
          if (target) {
            if (
              target.resource === 'unit' ||
              target.resource === 'scenario' ||
              target.resource === 'result' ||
              target.resource === 'banner' ||
              target.resource === 'lecturer-user' ||
              target.resource === 'lecturer-unit'
            ) {
              // Evict only the affected resource and aggregate aliases.
              void client.cancelQueries({ queryKey: query.queryKey });
              const mapping: Record<string, [string, ...unknown[]]> = {
                unit: ['unit', target.unitSlug],
                scenario: [
                  'scenario',
                  target.unitSlug,
                  target.scenarioSlug,
                ],
                result: ['result', target.sessionSlug],
                banner: ['banners'],
                'lecturer-user': ['user', target.userSlug],
                'lecturer-unit': ['unit', target.unitSlug],
              };
              const [resource, ...ids] = mapping[target.resource] ?? [];
              if (resource) {
                evictForbiddenResource(client, scope, resource, ...ids);
              }
            } else {
              void client.cancelQueries({ queryKey: query.queryKey });
              client.removeQueries({ queryKey: query.queryKey, exact: true });
            }
          } else {
            // Unknown key shape: evict exactly this entry, never the account.
            void client.cancelQueries({ queryKey: query.queryKey });
            client.removeQueries({ queryKey: query.queryKey, exact: true });
          }
          return;
        }
        if (error.status === 403) {
          void client.cancelQueries({ queryKey: query.queryKey });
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
