'use client';

import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import { CACHE_TTL_MS } from './query-client';
import { isSessionInvalidatingFailure } from './cache-security';

/**
 * Read-view adapters over TanStack Query. They keep the repository's existing
 * loader functions (canonical DTOs) and expose the same state vocabulary the
 * views already use, so migration changes the fetch wiring, not the UI.
 *
 * All data keys are account/role-scoped through `keys` and derived from the
 * active ProtectedDashboardSession profile.
 */
interface ScopedQueryConfig {
  readonly profileSlug: string;
  readonly role: 'student' | 'lecturer';
}

export type ScopedQueryState<TData> =
  | { status: 'loading'; data: null; error: null; refetch: () => void }
  | { status: 'ready'; data: TData; error: null; refetch: () => void }
  | {
      status: 'error';
      data: null;
      error: Error;
      refetch: () => void;
      invalidated: boolean;
    };

export function mapScopedQuery<TData>(
  result: UseQueryResult<TData, Error>,
): ScopedQueryState<TData> {
  if (result.isPending) {
    return {
      status: 'loading',
      data: null,
      error: null,
      refetch: () => void result.refetch(),
    };
  }
  if (result.isError) {
    return {
      status: 'error',
      data: null,
      error: result.error,
      refetch: () => void result.refetch(),
      invalidated: isSessionInvalidatingFailure(result.error),
    };
  }
  return {
    status: 'ready',
    data: result.data,
    error: null,
    refetch: () => void result.refetch(),
  };
}

/** Read-view hook facade used by migrated views. */
export function useScopedQuery<TData>(
  config: ScopedQueryConfig,
  resource: string,
  queryKey: readonly unknown[],
  fetcher: (context: { signal: AbortSignal }) => Promise<TData>,
  ttl?: keyof typeof CACHE_TTL_MS,
): ScopedQueryState<TData> {
  const result = useQuery<TData, Error>({
    queryKey,
    queryFn: ({ signal }) => fetcher({ signal }),
    meta: ttl ? { ttl } : undefined,
  });
  return mapScopedQuery(result);
}

