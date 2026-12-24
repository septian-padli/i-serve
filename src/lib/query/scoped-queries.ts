'use client';

import * as React from 'react';
import {
  useQuery,
  useQueryClient,
  type UseQueryResult,
} from '@tanstack/react-query';
import type { AccessSnapshot } from '@/contracts/dto';
import { ApiProblemError } from '@/features/learning-content/api-client';
import {
  accessSnapshotRevision,
  allRequestedAvailable,
  fetchAccessSnapshot,
  type AccessRequest,
} from './access-client';
import {
  QueryClientDisposedError,
  SESSION_INVALIDATED_EVENT,
  assertClientActive,
  isSessionInvalidatingFailure,
  resourceTargetFromQueryKey,
} from './cache-security';
import { evictTargets } from './invalidation';
import { CACHE_TTL_MS } from './query-client';
import { useAccessValidationContext } from './access-validation-context';

/**
 * Canonical, stable dependency signal for `validationDeps`. Spreading the
 * caller array into the effect dependency list changes identity every render
 * and cannot be checked by the hooks linter; serializing preserves the exact
 * revalidation semantics while staying a single primitive dependency.
 */
export function validationDependencySignal(
  validationDeps: readonly unknown[] | undefined,
): string {
  return JSON.stringify(validationDeps ?? []);
}

interface ScopedQueryConfig {
  readonly profileSlug: string;
  readonly role: 'student' | 'lecturer';
}

export type ScopedQueryState<TData> =
  | { status: 'loading'; data: null; error: null; refetch: () => void }
  | {
      status: 'ready';
      data: TData;
      error: null;
      refetch: () => void;
      isRefreshing: boolean;
      refreshError: Error | null;
    }
  | {
      status: 'error';
      data: null;
      error: Error;
      refetch: () => void;
      invalidated: boolean;
    };

interface QueryEnvelope<TData> {
  readonly value: TData;
  readonly accessRequest: AccessRequest;
  readonly revision: string;
}

export type ValidationState =
  | { readonly state: 'idle'; readonly key: string; readonly trigger: number }
  | {
      readonly state: 'pending';
      readonly key: string;
      readonly trigger: number;
    }
  | { readonly state: 'ok'; readonly key: string; readonly trigger: number }
  | {
      readonly state: 'error';
      readonly key: string;
      readonly trigger: number;
      readonly error: Error;
    };

/**
 * Resolves the effective validation state for the current render.
 *
 * Cached data remains hidden on initial mounts, scope/filter changes, errors
 * and bfcache restorations (`validation.key !== validationScopeKey` or
 * `validation.state !== 'ok'`). When the current scope has already validated
 * cleanly (`validation.state === 'ok'`) and a trigger increments in place
 * (e.g. tab visibility resume or reconnect), keep displaying cached data while
 * revalidating fail-closed in the background.
 */
export function resolveAuthorizedValidationState(params: {
  readonly validation: ValidationState;
  readonly validationScopeKey: string;
  readonly validationTrigger: number;
  readonly hasCachedEnvelope: boolean;
}): {
  readonly currentValidation: ValidationState;
  readonly isBackgroundRevalidating: boolean;
} {
  const {
    validation,
    validationScopeKey,
    validationTrigger,
    hasCachedEnvelope,
  } = params;
  const validationMatches =
    validation.key === validationScopeKey &&
    validation.trigger === validationTrigger;
  if (validationMatches) {
    return {
      currentValidation: validation,
      isBackgroundRevalidating: false,
    };
  }
  const isBackgroundRevalidating =
    validation.key === validationScopeKey &&
    validation.state === 'ok' &&
    hasCachedEnvelope;
  if (isBackgroundRevalidating) {
    return {
      currentValidation: {
        state: 'ok',
        key: validationScopeKey,
        trigger: validationTrigger,
      },
      isBackgroundRevalidating: true,
    };
  }
  return {
    currentValidation: hasCachedEnvelope
      ? {
          state: 'pending',
          key: validationScopeKey,
          trigger: validationTrigger,
        }
      : {
          state: 'idle',
          key: validationScopeKey,
          trigger: validationTrigger,
        },
    isBackgroundRevalidating: false,
  };
}

/**
 * A settled validation is only reusable for the exact query key and trigger
 * that produced it. Pending/idle states and mismatched keys must validate
 * again on mount, dependency change or resume/reconnect.
 */
export function isValidationSettled(
  validation: ValidationState,
  key: string,
  trigger: number,
): boolean {
  return (
    validation.key === key &&
    validation.trigger === trigger &&
    validation.state !== 'idle' &&
    validation.state !== 'pending'
  );
}

function scopeMismatchError(): ApiProblemError {
  return new ApiProblemError({
    status: 401,
    code: 'UNAUTHENTICATED',
    message: 'Session account or role scope changed',
  });
}

function resourceUnavailableError(): ApiProblemError {
  return new ApiProblemError({
    status: 404,
    code: 'RESOURCE_NOT_FOUND',
    message: 'Resource is not available for this account',
  });
}

function handleSessionError(
  error: unknown,
  client: ReturnType<typeof useQueryClient>,
): boolean {
  if (!isSessionInvalidatingFailure(error)) return false;
  void client.cancelQueries();
  client.clear();
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(SESSION_INVALIDATED_EVENT));
  }
  return true;
}

export function isAuthorizationFailure(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const status = (error as { status?: unknown }).status;
  // 400 is a request/validation failure, not an authorization decision.
  return status === 401 || status === 403 || status === 404;
}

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
  if (
    result.isError &&
    (result.data === undefined || isAuthorizationFailure(result.error))
  ) {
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
    data: result.data as TData,
    error: null,
    refetch: () => void result.refetch(),
    isRefreshing: result.isFetching,
    refreshError: result.error ?? null,
  };
}

export interface AuthorizedQueryOptions<TData> {
  readonly profileSlug: string;
  readonly role: 'student' | 'lecturer';
  readonly queryKey: readonly unknown[];
  readonly fetch: (context: { signal: AbortSignal }) => Promise<TData>;
  /**
   * Resources that must be freshly validated before cached data is displayed.
   * Static requirements are used when data is already cached; for composite
   * queries `accessFor` derives the exact resources from fetched data.
   */
  readonly access?: AccessRequest;
  readonly accessFor?: (data: TData) => AccessRequest;
  /**
   * Validate the static `access` snapshot before the data GET, so a denied
   * resource never triggers a data request. Ignored when `accessFor` derives
   * the request from fetched data.
   */
  readonly validateBeforeFetch?: boolean;
  readonly ttl?: keyof typeof CACHE_TTL_MS;
  readonly enabled?: boolean;
  /** Re-run fresh validation when these values change (e.g. filters). */
  readonly validationDeps?: readonly unknown[];
  /** Called after a fetch+authorization succeeds (e.g. seed canonical aliases). */
  readonly onValidated?: (data: TData, snapshot: AccessSnapshot) => void;
  /**
   * Optional atomic consistency check between fetched data and the validated
   * snapshot (e.g. card page revision must equal the fresh collection
   * revision). One controlled refetch is attempted before failing closed.
   */
  readonly consistency?: (data: TData, snapshot: AccessSnapshot) => boolean;
}

/**
 * Authorized read-view hook.
 *
 * - Query cache holds only the canonical safe DTO plus its opaque access
 *   revision; sensitive data must never be passed here.
 * - A cached entry is never displayed on initial mount, scope/filter change,
 *   prior validation error or bfcache `pageshow` restoration until a fresh
 *   authoritative access validation succeeds and matches the recorded revision
 *   and availability. Pending, denied, offline and validation errors hide
 *   restricted data and return a recoverable error state.
 * - In-place resumes (`visibilitychange` to visible and `online` reconnects on
 *   an already-validated scope) revalidate in the background while keeping the
 *   validated UI mounted (`isRefreshing: true`), and fail closed immediately if
 *   access is denied, revoked or the revision changes.
 * - New fetches validate within the query function before committing cache.
 */
export function useAuthorizedQuery<TData>(
  options: AuthorizedQueryOptions<TData>,
): ScopedQueryState<TData> {
  const client = useQueryClient();
  const {
    profileSlug,
    role,
    queryKey,
    fetch: fetcher,
    access,
    accessFor,
    validateBeforeFetch = false,
    ttl,
    enabled = true,
    validationDeps = [],
    onValidated,
    consistency,
  } = options;
  const keySig = JSON.stringify(queryKey);
  const validationDepSignal = validationDependencySignal(validationDeps);
  // Validation state is keyed by both the query identity and the caller's
  // canonical validation dependencies, so a filter change can never match an
  // earlier successful validation.
  const validationScopeKey = `${keySig}\u0000${validationDepSignal}`;
  const staticAccess = access ?? {};
  const [validation, setValidation] = React.useState<ValidationState>({
    state: 'idle',
    key: '',
    trigger: -1,
  });
  const [validationTrigger, setValidationTrigger] = React.useState(0);
  const accessContext = useAccessValidationContext(validationTrigger);
  const queryKeyRef = React.useRef(queryKey);
  const keyRef = React.useRef(validationScopeKey);
  const triggerRef = React.useRef(validationTrigger);
  React.useEffect(() => {
    queryKeyRef.current = queryKey;
  }, [queryKey]);
  React.useEffect(() => {
    keyRef.current = validationScopeKey;
  }, [validationScopeKey]);
  React.useEffect(() => {
    triggerRef.current = validationTrigger;
  }, [validationTrigger]);

  const query = useQuery<QueryEnvelope<TData>, Error>({
    queryKey,
    enabled,
    meta: ttl ? { ttl } : undefined,
    queryFn: async ({ signal }) => {
      assertClientActive(client);
      let value: TData;
      let request: AccessRequest;
      let snapshot: AccessSnapshot;
      if (validateBeforeFetch && !accessFor) {
        // Availability-sensitive read: prove access before the data GET so a
        // denied resource never produces a data request.
        request = staticAccess;
        snapshot = await fetchAccessSnapshot(request, {
          signal,
          context: accessContext,
        });
        if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
        if (
          snapshot.scope.profileSlug !== profileSlug ||
          snapshot.scope.role !== role
        ) {
          throw scopeMismatchError();
        }
        if (!allRequestedAvailable(snapshot, request)) {
          throw resourceUnavailableError();
        }
        value = await fetcher({ signal });
        if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
      } else {
        value = await fetcher({ signal });
        if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
        request = accessFor?.(value) ?? staticAccess;
        snapshot = await fetchAccessSnapshot(request, {
          signal,
          context: accessContext,
        });
        if (consistency && !consistency(value, snapshot)) {
          value = await fetcher({ signal });
          if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
          request = accessFor?.(value) ?? staticAccess;
          snapshot = await fetchAccessSnapshot(request, {
            signal,
            context: accessContext,
          });
          if (!consistency(value, snapshot)) {
            throw new Error('Fetched data did not match the fresh validation');
          }
        }
        if (
          snapshot.scope.profileSlug !== profileSlug ||
          snapshot.scope.role !== role
        ) {
          throw scopeMismatchError();
        }
        if (!allRequestedAvailable(snapshot, request)) {
          throw resourceUnavailableError();
        }
      }
      assertClientActive(client);
      if (onValidated) {
        try {
          onValidated(value, snapshot);
        } catch {
          // Seeding aliases is an optimization and must not fail the query.
        }
      }
      const nextEnvelope = {
        value,
        accessRequest: request,
        revision: accessSnapshotRevision(snapshot, request),
      };
      if (keyRef.current === validationScopeKey) {
        setValidation({
          state: 'ok',
          key: validationScopeKey,
          trigger: triggerRef.current,
        });
      }
      return nextEnvelope;
    },
  });

  // A settled validation for the current key+trigger must not rerun; the
  // query-data dependency below only catches a first commit after mount.
  const validationSettled = isValidationSettled(
    validation,
    validationScopeKey,
    validationTrigger,
  );

  // Fresh validation on mount, key change, resume/visibility/pageshow and
  // reconnect. It only validates; it never calls the data GET itself.
  React.useEffect(() => {
    if (!enabled || validationSettled) return;
    const trigger = validationTrigger;
    const effectQueryKey = queryKeyRef.current;
    const envelope = client.getQueryData<QueryEnvelope<TData>>(effectQueryKey);
    if (!envelope) return;
    const controller = new AbortController();
    void (async () => {
      try {
        const snapshot = await fetchAccessSnapshot(envelope.accessRequest, {
          signal: controller.signal,
          context: accessContext,
        });
        if (controller.signal.aborted) return;
        if (
          snapshot.scope.profileSlug !== profileSlug ||
          snapshot.scope.role !== role
        ) {
          throw scopeMismatchError();
        }
        const freshRevision = accessSnapshotRevision(
          snapshot,
          envelope.accessRequest,
        );
        if (
          envelope.accessRequest.catalog &&
          freshRevision !== envelope.revision
        ) {
          // Collection revision changed (membership, metadata, order, total
          // or eligibility): drop the cached page and refetch through the
          // validated path. No stale cards are displayed while refetching.
          await client.resetQueries({
            queryKey: effectQueryKey,
            exact: true,
          });
          if (
            controller.signal.aborted ||
            keyRef.current !== validationScopeKey
          ) {
            return;
          }
          setValidation({
            state: 'ok',
            key: validationScopeKey,
            trigger,
          });
          return;
        }
        if (!allRequestedAvailable(snapshot, envelope.accessRequest)) {
          // Revoked/unpublished/denied: evict the affected resource and its
          // aggregate aliases instead of refetching or displaying stale data.
          const target = resourceTargetFromQueryKey(
            { profileSlug, role },
            effectQueryKey,
          );
          if (target) {
            evictTargets(client, { profileSlug, role }, [target]);
          } else {
            void client.cancelQueries({
              queryKey: effectQueryKey,
              exact: true,
            });
            client.removeQueries({ queryKey: effectQueryKey, exact: true });
          }
          if (keyRef.current === validationScopeKey) {
            setValidation({
              state: 'error',
              key: validationScopeKey,
              trigger,
              error: resourceUnavailableError(),
            });
          }
          return;
        }
        if (freshRevision !== envelope.revision) {
          // Resource version changed: drop the cached copy and let the query
          // refetch through the validated path.
          await client.resetQueries({ queryKey: effectQueryKey, exact: true });
          if (
            controller.signal.aborted ||
            keyRef.current !== validationScopeKey
          ) {
            return;
          }
          setValidation({
            state: 'ok',
            key: validationScopeKey,
            trigger,
          });
          return;
        }
        if (keyRef.current === validationScopeKey) {
          setValidation({
            state: 'ok',
            key: validationScopeKey,
            trigger,
          });
        }
      } catch (caught) {
        if (controller.signal.aborted) return;
        const error =
          caught instanceof Error
            ? caught
            : new Error('Access validation failed');
        handleSessionError(error, client);
        if (keyRef.current === validationScopeKey) {
          setValidation({
            state: 'error',
            key: validationScopeKey,
            trigger,
            error,
          });
        }
      }
    })();
    return () => controller.abort();
  }, [
    validationScopeKey,
    enabled,
    profileSlug,
    role,
    validationTrigger,
    validationSettled,
    query.dataUpdatedAt,
    accessContext,
    client,
  ]);

  React.useEffect(() => {
    if (!enabled || typeof window === 'undefined') return;
    const onResume = () => setValidationTrigger((value) => value + 1);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') onResume();
    };
    const onPageShow = (event: PageTransitionEvent) => {
      // Initial document loads emit pageshow with persisted=false; only
      // bfcache restores (or synthetic pageshow events) invalidate in-place.
      if (event.persisted === false) return;
      setValidation({ state: 'idle', key: '', trigger: -1 });
      setValidationTrigger((value) => value + 1);
    };
    window.addEventListener('online', onResume);
    window.addEventListener('pageshow', onPageShow);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('online', onResume);
      window.removeEventListener('pageshow', onPageShow);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [enabled]);

  const envelope = query.data;
  const hasCachedEnvelope = Boolean(
    envelope ?? client.getQueryData<QueryEnvelope<TData>>(queryKey),
  );
  const { currentValidation, isBackgroundRevalidating } =
    resolveAuthorizedValidationState({
      validation,
      validationScopeKey,
      validationTrigger,
      hasCachedEnvelope,
    });
  const validRevision =
    currentValidation.state === 'idle' || currentValidation.state === 'ok';

  const refetch = () => {
    setValidationTrigger((value) => value + 1);
    if (query.isError) void query.refetch();
  };

  if (!enabled) {
    return {
      status: 'loading',
      data: null,
      error: null,
      refetch,
    };
  }

  if (currentValidation.state === 'error') {
    return {
      status: 'error',
      data: null,
      error: currentValidation.error,
      refetch,
      invalidated: isSessionInvalidatingFailure(currentValidation.error),
    };
  }

  if (currentValidation.state === 'pending') {
    return { status: 'loading', data: null, error: null, refetch };
  }

  if (query.isError) {
    const error = query.error;
    const canRetain =
      currentValidation.state === 'ok' &&
      envelope !== undefined &&
      !isAuthorizationFailure(error);
    if (canRetain) {
      return {
        status: 'ready',
        data: envelope.value,
        error: null,
        refetch,
        isRefreshing: query.isFetching || isBackgroundRevalidating,
        refreshError: error,
      };
    }
    return {
      status: 'error',
      data: null,
      error,
      refetch,
      invalidated: isSessionInvalidatingFailure(error),
    };
  }

  if (query.isPending || !envelope || !validRevision) {
    return { status: 'loading', data: null, error: null, refetch };
  }

  return {
    status: 'ready',
    data: envelope.value,
    error: null,
    refetch,
    isRefreshing: query.isFetching || isBackgroundRevalidating,
    refreshError: query.error ?? null,
  };
}

/** Backward-compatible facade; enforces fresh scope validation for safe data. */
export function useScopedQuery<TData>(
  config: ScopedQueryConfig,
  _resource: string,
  queryKey: readonly unknown[],
  fetcher: (context: { signal: AbortSignal }) => Promise<TData>,
  ttl?: keyof typeof CACHE_TTL_MS,
): ScopedQueryState<TData> {
  return useAuthorizedQuery({
    profileSlug: config.profileSlug,
    role: config.role,
    queryKey,
    fetch: fetcher,
    access: {},
    ttl,
  });
}

export { QueryClientDisposedError };
