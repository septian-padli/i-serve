'use client';

import { QueryClientProvider } from '@tanstack/react-query';
import * as React from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import { useProtectedSession } from '@/features/application/protected-dashboard';
import type { Profile } from '@/contracts/dto/profile';
import {
  SESSION_INVALIDATED_EVENT,
  disposeQueryClient,
} from './cache-security';
import { createQueryClientForScope } from './query-client';
import {
  CACHE_SYNC_CHANNEL,
  CACHE_SYNC_KEY,
  createCacheSignalDeduplicator,
  getCacheSyncSourceId,
  parseCacheInvalidation,
} from './cache-sync';
import { applyInvalidationTargets } from './invalidation';
import {
  AccessValidationScopeContext,
  type AccessValidationScope,
} from './access-validation-context';

export const SESSION_SYNC_KEY = 'iserve:session-sync';
export const CACHE_CLEAR_EVENT = 'iserve:cache-clear';

let sessionGenerationSequence = 0;

interface NavigationVisit {
  readonly identity: string;
  readonly epoch: number;
}

/**
 * Publishes the account/role/session/navigation identity used to partition
 * fresh access validations. The visit epoch advances on every path or search
 * change, including navigating away and back to the same URL, so a previous
 * visit's queued or in-flight batch can never be joined.
 */
function AccessValidationScopeProvider({
  profileSlug,
  role,
  children,
}: {
  profileSlug: string;
  role: 'student' | 'lecturer';
  children: React.ReactNode;
}) {
  const pathname = usePathname() ?? '';
  const searchParams = useSearchParams();
  const search = searchParams?.toString() ?? '';
  const navigationIdentity = `${pathname}?${search}`;
  const [visit, setVisit] = React.useState<NavigationVisit>(() => ({
    identity: navigationIdentity,
    epoch: 0,
  }));
  // Supported "adjust state when props change" render-phase update: the
  // provider restarts its render before children commit with the new epoch.
  if (visit.identity !== navigationIdentity) {
    setVisit({ identity: navigationIdentity, epoch: visit.epoch + 1 });
  }
  const [sessionGeneration] = React.useState(
    () => `session-${(sessionGenerationSequence += 1)}`,
  );
  const value = React.useMemo<AccessValidationScope>(
    () => ({
      profileSlug,
      role,
      sessionGeneration,
      navigationKey: `${navigationIdentity}#${visit.epoch}`,
    }),
    [profileSlug, role, sessionGeneration, navigationIdentity, visit.epoch],
  );
  return (
    <AccessValidationScopeContext.Provider value={value}>
      {children}
    </AccessValidationScopeContext.Provider>
  );
}

function ScopedQueryClientProvider({
  profile,
  children,
}: {
  profile: Profile;
  children: React.ReactNode;
}) {
  const [client] = React.useState(() =>
    createQueryClientForScope({
      profileSlug: profile.slug,
      role: profile.role,
    }),
  );
  const mountedRef = React.useRef(false);

  React.useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      // React Strict Mode replay runs setup again in the same task. Defer
      // disposal so the replayed mount keeps the same live client.
      queueMicrotask(() => {
        if (!mountedRef.current) disposeQueryClient(client);
      });
    };
  }, [client]);

  React.useEffect(() => {
    if (typeof window === 'undefined') return;
    const clearWithoutReload = () => {
      void client.cancelQueries();
      client.clear();
    };
    const clearAndReload = () => {
      disposeQueryClient(client);
      window.location.reload();
    };
    const isFreshSignal = createCacheSignalDeduplicator();
    const onCacheSignal = (raw: unknown) => {
      const message = parseCacheInvalidation(raw, getCacheSyncSourceId());
      if (!message) return;
      if (
        message.scope.profileSlug !== profile.slug ||
        message.scope.role !== profile.role
      ) {
        return;
      }
      if (!isFreshSignal(message)) return;
      void applyInvalidationTargets(client, message.scope, message.targets);
    };
    let channel: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        channel = new BroadcastChannel(CACHE_SYNC_CHANNEL);
        channel.onmessage = (event: MessageEvent) => onCacheSignal(event.data);
      } catch {
        channel = null;
      }
    }
    const onStorage = (event: StorageEvent) => {
      if (event.key === CACHE_SYNC_KEY && event.newValue) {
        onCacheSignal(event.newValue);
        return;
      }
      if (event.key !== SESSION_SYNC_KEY || !event.newValue) return;
      let type = 'logout';
      try {
        const parsed = JSON.parse(event.newValue) as { type?: unknown };
        if (typeof parsed.type === 'string') type = parsed.type;
      } catch {
        // Ignore malformed marker; treat as logout signal only.
      }
      if (type === 'logout' || type === 'revoked' || type === 'signout') {
        clearAndReload();
      }
    };
    window.addEventListener(SESSION_INVALIDATED_EVENT, clearAndReload);
    window.addEventListener(CACHE_CLEAR_EVENT, clearWithoutReload);
    window.addEventListener('storage', onStorage);
    return () => {
      channel?.close();
      window.removeEventListener(SESSION_INVALIDATED_EVENT, clearAndReload);
      window.removeEventListener(CACHE_CLEAR_EVENT, clearWithoutReload);
      window.removeEventListener('storage', onStorage);
    };
  }, [client, profile.slug, profile.role]);

  return (
    <QueryClientProvider client={client}>
      <AccessValidationScopeProvider
        profileSlug={profile.slug}
        role={profile.role}
      >
        {children}
      </AccessValidationScopeProvider>
    </QueryClientProvider>
  );
}

/**
 * Mounts one persistent QueryClientProvider per authenticated account and
 * role. Keying the inner provider remounts it on account/role change; the
 * previous client is disposed and cleared on unmount so late responses cannot
 * repopulate it. A 401/account-level 403 or cross-tab logout clears the scope
 * and revalidates through the server guard.
 */
export function ProtectedQueryProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const { profile } = useProtectedSession();
  const scopeKey = `${profile.role}:${profile.slug}`;
  return (
    <ScopedQueryClientProvider key={scopeKey} profile={profile}>
      {children}
    </ScopedQueryClientProvider>
  );
}
