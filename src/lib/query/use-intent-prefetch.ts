'use client';

import * as React from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { CACHE_TTL_MS } from './query-client';
import {
  INTENT_PREFETCH_DELAY_MS,
  cancelIntentPrefetch,
  isCachedQueryFresh,
  isIntentPrefetchAllowed,
  startIntentPrefetch,
} from './intent-prefetch';

export interface IntentPrefetchOptions<TData> {
  readonly queryKey: readonly unknown[];
  readonly fetcher: (context: { signal: AbortSignal }) => Promise<TData>;
  readonly ttl: keyof typeof CACHE_TTL_MS;
  readonly delayMs?: number;
  readonly enabled?: boolean;
}

export interface IntentPrefetchHandlers {
  readonly onMouseEnter: () => void;
  readonly onMouseLeave: () => void;
  readonly onFocus: () => void;
  readonly onBlur: () => void;
  readonly onTouchStart: () => void;
}

/**
 * Delayed intent prefetch for one read-only resource. It never runs on mount
 * or for every card, skips fresh cache entries and constrained networks, and
 * cancels an unconsumed request when mouse/focus intent disappears.
 */
export function useIntentPrefetch<TData>(
  options: IntentPrefetchOptions<TData>,
): IntentPrefetchHandlers {
  const client = useQueryClient();
  const { queryKey, fetcher, ttl, delayMs = INTENT_PREFETCH_DELAY_MS } =
    options;
  const enabled = options.enabled ?? true;
  const keySignature = JSON.stringify(queryKey);
  const timerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const queryKeyRef = React.useRef(queryKey);
  const fetcherRef = React.useRef(fetcher);

  React.useEffect(() => {
    queryKeyRef.current = queryKey;
    fetcherRef.current = fetcher;
  }, [queryKey, fetcher]);

  const clearTimer = React.useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const cancel = React.useCallback(() => {
    clearTimer();
    cancelIntentPrefetch(client, queryKeyRef.current);
  }, [clearTimer, client]);

  const start = React.useCallback(() => {
    if (!enabled) return;
    if (timerRef.current) return;
    if (!isIntentPrefetchAllowed()) return;
    if (isCachedQueryFresh(client, queryKeyRef.current, ttl)) return;
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      if (!enabled || !isIntentPrefetchAllowed()) return;
      if (isCachedQueryFresh(client, queryKeyRef.current, ttl)) return;
      startIntentPrefetch(client, queryKeyRef.current, fetcherRef.current);
    }, delayMs);
  }, [client, delayMs, enabled, ttl]);

  React.useEffect(
    () => () => {
      clearTimer();
    },
    [clearTimer],
  );

  // Re-run cleanup when the key changes so a pending timer cannot target the
  // previous resource.
  React.useEffect(() => clearTimer, [clearTimer, keySignature]);

  return {
    onMouseEnter: start,
    onMouseLeave: cancel,
    onFocus: start,
    onBlur: cancel,
    onTouchStart: start,
  };
}
