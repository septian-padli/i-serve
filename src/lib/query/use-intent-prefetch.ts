'use client';

import * as React from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { CACHE_TTL_MS } from './query-client';
import { SESSION_INVALIDATED_EVENT } from './cache-security';
import {
  INTENT_PREFETCH_DELAY_MS,
  INTENT_PREFETCH_MAX_AGE_MS,
  cancelIntentPrefetch,
  isCachedQueryFresh,
  isIntentPrefetchAllowed,
  startIntentPrefetch,
} from './intent-prefetch';

export const INTENT_TOUCH_CANCEL_TOLERANCE_PX = 12;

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
  readonly onTouchStart: (event?: React.TouchEvent<Element>) => void;
  readonly onTouchMove: (event?: React.TouchEvent<Element>) => void;
  readonly onTouchCancel: () => void;
  readonly onScroll: () => void;
  readonly onClick: () => void;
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
  const {
    queryKey,
    fetcher,
    ttl,
    delayMs = INTENT_PREFETCH_DELAY_MS,
  } = options;
  const enabled = options.enabled ?? true;
  const keySignature = JSON.stringify(queryKey);
  const timerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const touchOriginRef = React.useRef<{
    x: number;
    y: number;
  } | null>(null);
  const handoffRef = React.useRef(false);
  const handoffTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(
    null,
  );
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
    touchOriginRef.current = null;
    handoffRef.current = false;
    if (handoffTimerRef.current) {
      clearTimeout(handoffTimerRef.current);
      handoffTimerRef.current = null;
    }
    cancelIntentPrefetch(client, queryKeyRef.current);
  }, [clearTimer, client]);

  const handoff = React.useCallback(() => {
    handoffRef.current = true;
    if (handoffTimerRef.current) clearTimeout(handoffTimerRef.current);
    handoffTimerRef.current = setTimeout(() => {
      handoffTimerRef.current = null;
      handoffRef.current = false;
      cancelIntentPrefetch(client, queryKeyRef.current);
    }, INTENT_PREFETCH_MAX_AGE_MS);
  }, [client]);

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

  // Cancel pending timers and unconsumed requests on unmount, key changes and
  // QueryClient/session replacement. A clicked link hands its prefetch to the
  // destination, so the unmount cleanup must not abort that request before the
  // destination query consumes it. The handoff timer still cancels entries
  // that no destination ever claims. The cleanup closure captures the old
  // client and query key before the ref update effect runs for the new render.
  React.useEffect(() => {
    if (!enabled) {
      cancel();
      return;
    }
    return () => {
      if (handoffRef.current) {
        clearTimer();
        touchOriginRef.current = null;
        return;
      }
      cancel();
    };
  }, [cancel, clearTimer, enabled, keySignature]);

  React.useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleScroll = () => cancel();
    const handleVisibility = () => {
      if (document.visibilityState !== 'visible') cancel();
    };
    const handleOffline = () => cancel();
    const handleSessionInvalidated = () => cancel();
    window.addEventListener('scroll', handleScroll, {
      capture: true,
      passive: true,
    });
    window.addEventListener('offline', handleOffline);
    window.addEventListener(
      SESSION_INVALIDATED_EVENT,
      handleSessionInvalidated,
    );
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.removeEventListener('scroll', handleScroll, true);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener(
        SESSION_INVALIDATED_EVENT,
        handleSessionInvalidated,
      );
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [cancel]);

  return {
    onMouseEnter: start,
    onMouseLeave: cancel,
    onFocus: start,
    onBlur: cancel,
    onTouchStart: (event) => {
      const touch = event?.touches?.[0];
      touchOriginRef.current = touch
        ? { x: touch.clientX, y: touch.clientY }
        : null;
      start();
    },
    onTouchMove: (event) => {
      const touch = event?.touches?.[0];
      const origin = touchOriginRef.current;
      if (touch && origin) {
        const moved = Math.hypot(
          touch.clientX - origin.x,
          touch.clientY - origin.y,
        );
        if (moved <= INTENT_TOUCH_CANCEL_TOLERANCE_PX) return;
      }
      cancel();
    },
    onTouchCancel: cancel,
    onScroll: cancel,
    onClick: handoff,
  };
}
