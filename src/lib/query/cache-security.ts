'use client';

import type { QueryClient } from '@tanstack/react-query';
import { keys } from './keys';
import { evictTargets, type InvalidationTarget } from './invalidation';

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

export const SESSION_INVALIDATED_EVENT = 'iserve:session-invalidated';

const disposedClients = new WeakSet<QueryClient>();

/** Marks a client inert so late in-flight completions cannot repopulate it. */
export function disposeQueryClient(client: QueryClient): void {
  disposedClients.add(client);
  void client.cancelQueries();
  client.clear();
}

export function isQueryClientDisposed(client: QueryClient): boolean {
  return disposedClients.has(client);
}

export class QueryClientDisposedError extends Error {
  constructor() {
    super('QueryClient disposed for this account scope');
    this.name = 'AbortError';
  }
}

export function assertClientActive(client: QueryClient): void {
  if (disposedClients.has(client)) throw new QueryClientDisposedError();
}

/**
 * Removes every cached query of the given scope and cancels its in-flight
 * requests. Used on logout, account switch and confirmed session revocation.
 */
export async function clearScopeCache(
  client: QueryClient,
  scope: CacheScope,
): Promise<void> {
  const prefix = keys.scope(scope.profileSlug, scope.role);
  await client.cancelQueries({ queryKey: prefix });
  client.removeQueries({ queryKey: prefix });
}

/** Removes the whole cache. Used when leaving the authenticated shell. */
export async function clearAllCache(client: QueryClient): Promise<void> {
  await client.cancelQueries();
  client.clear();
}

/**
 * Resource-level denial handling: hide the affected data and every aggregate
 * alias without logging out the rest of the valid account scope.
 */
export function evictForbiddenResource(
  client: QueryClient,
  scope: CacheScope,
  resource: string,
  ...identifiers: ReadonlyArray<unknown>
): void {
  const stringIds = identifiers.filter(
    (value): value is string => typeof value === 'string',
  );
  const targets: InvalidationTarget[] = [];
  if (resource === 'unit') {
    targets.push({ resource: 'unit', unitSlug: stringIds[0] });
  } else if (resource === 'scenario') {
    targets.push({
      resource: 'scenario',
      unitSlug: stringIds[0],
      scenarioSlug: stringIds[1],
    });
  } else if (resource === 'result' || resource === 'result-summary') {
    targets.push({ resource: 'result', sessionSlug: stringIds[0] });
  } else if (resource === 'banners') {
    targets.push({ resource: 'banner' });
  } else if (resource === 'users' || resource === 'user') {
    targets.push({ resource: 'lecturer-user', userSlug: stringIds[0] });
  } else if (resource === 'units' || resource === 'unit-management') {
    targets.push({ resource: 'lecturer-unit', unitSlug: stringIds[0] });
  } else if (resource === 'scenarios' || resource === 'scenario-management') {
    targets.push({
      resource: 'lecturer-scenario',
      unitSlug: stringIds[0],
      scenarioSlug: stringIds[1],
    });
  } else {
    const prefix = keys.scope(scope.profileSlug, scope.role);
    client.removeQueries({
      queryKey: [...prefix, resource, ...identifiers],
    });
    return;
  }
  evictTargets(client, scope, targets);
}

/**
 * True when a 401/account-level 403 must invalidate the whole session scope.
 * Resource-level 403/404 are handled by targeted eviction instead.
 */
export function isSessionInvalidatingFailure(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const status = (error as { status?: unknown }).status;
  if (status === 401) return true;
  if (status !== 403) return false;
  const code = (error as { code?: unknown }).code;
  return (
    code === 'UNAUTHENTICATED' ||
    code === 'ACCOUNT_INACTIVE' ||
    code === 'EMAIL_NOT_VERIFIED'
  );
}

export function isResourceDenial(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const status = (error as { status?: unknown }).status;
  return status === 403 || status === 404;
}

/**
 * Resolves the resource family + identifiers carried by a scoped query key
 * so a resource-level error on one query evicts its aggregate aliases too.
 */
export function resourceTargetFromQueryKey(
  scope: CacheScope,
  queryKey: readonly unknown[],
): InvalidationTarget | null {
  const prefix = keys.scope(scope.profileSlug, scope.role);
  if (queryKey.length <= prefix.length) return null;
  if (!prefix.every((part, index) => queryKey[index] === part)) return null;
  const resource = String(queryKey[prefix.length] ?? '');
  const first = queryKey[prefix.length + 1];
  const second = queryKey[prefix.length + 2];
  switch (resource) {
    case 'unit':
      return { resource: 'unit', unitSlug: String(first ?? '') };
    case 'scenario':
      return {
        resource: 'scenario',
        unitSlug: String(first ?? ''),
        scenarioSlug: String(second ?? ''),
      };
    case 'catalog':
      return { resource: 'catalog' };
    case 'banners':
      return { resource: 'banner' };
    case 'result-summary':
      return { resource: 'result', sessionSlug: String(first ?? '') };
    case 'user':
      return { resource: 'lecturer-user', userSlug: String(first ?? '') };
    case 'unit-scenarios':
    case 'unit-management':
      return { resource: 'lecturer-unit', unitSlug: String(first ?? '') };
    default:
      return null;
  }
}
