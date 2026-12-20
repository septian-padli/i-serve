'use client';

import { QueryClientProvider } from '@tanstack/react-query';
import * as React from 'react';
import { useProtectedSession } from '@/features/application/protected-dashboard';
import type { Profile } from '@/contracts/dto/profile';
import {
  SESSION_INVALIDATED_EVENT,
  disposeQueryClient,
} from './cache-security';
import { createQueryClientForScope } from './query-client';

export const SESSION_SYNC_KEY = 'iserve:session-sync';
export const CACHE_CLEAR_EVENT = 'iserve:cache-clear';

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

  React.useEffect(
    () => () => {
      disposeQueryClient(client);
    },
    [client],
  );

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
    const onStorage = (event: StorageEvent) => {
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
      window.removeEventListener(SESSION_INVALIDATED_EVENT, clearAndReload);
      window.removeEventListener(CACHE_CLEAR_EVENT, clearWithoutReload);
      window.removeEventListener('storage', onStorage);
    };
  }, [client]);

  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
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
