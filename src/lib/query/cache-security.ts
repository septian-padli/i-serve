'use client';

import type { QueryClient } from '@tanstack/react-query';
import { keys } from './keys';

/**
 * Fail-closed cache-security helpers. Every path here guarantees restricted
 * cached payloads stop being served the moment account validity, role or
 * resource authorization is no longer established.
 *
 * Nothing here persists to browser storage; cached data lives only in memory.
 */
export interface CacheScope {
  readonly profileSlug: string;
  readonly role: 'student' | 'lecturer';
}

/**
 * Removes every cached query of the given scope and cancels its in-flight
 * requests. Used on logout, account switch and confirmed session revocation.
 * The provider also swaps the QueryClient instance afterwards; this call makes
 * the outgoing client inert immediately for cross-tab reuse windows.
 */
export async function clearScopeCache(
  client: QueryClient,
  scope: CacheScope,
): Promise<void> {
  const prefix = keys.scope(scope.profileSlug, scope.role);
  await client.cancelQueries({ queryKey: prefix });
  client.removeQueries({ queryKey: prefix });
}

/**
 * Removes the whole cache. Used when the app leaves the authenticated shell
 * entirely (signed out) so no personal payload survives in memory.
 */
export async function clearAllCache(client: QueryClient): Promise<void> {
  await client.cancelQueries();
  client.clear();
}

/**
 * Resource-level 403 handling: hide the affected data without logging out.
 * Removes the query for that resource (and optional ancestor resource groups)
 * so stale restricted rows cannot reappear on back/forward navigation.
 */
export function evictForbiddenResource(
  client: QueryClient,
  scope: CacheScope,
  resource: string,
  ...identifiers: ReadonlyArray<unknown>
): void {
  const prefix = keys.scope(scope.profileSlug, scope.role);
  client.removeQueries({
    queryKey: [...prefix, resource, ...identifiers],
    exact: identifiers.length > 0 ? undefined : false,
  });
}

/**
 * True when a 401/403 should be treated as session invalidation (clearing the
 * whole scope) instead of a per-resource denial. 401 always invalidates the
 * session; 403 only invalidates the session for account-level guard codes.
 */
export function isSessionInvalidatingFailure(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const status = (error as { status?: unknown }).status;
  if (status === 401) return true;
  if (status !== 403) return false;
  const code = (error as { code?: unknown }).code;
  return code === 'UNAUTHENTICATED' || code === 'ACCOUNT_INACTIVE';
}
