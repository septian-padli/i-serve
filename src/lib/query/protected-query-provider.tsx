'use client';

import { QueryClientProvider } from '@tanstack/react-query';
import * as React from 'react';
import { useProtectedSession } from '@/features/application/protected-dashboard';
import { createQueryClientForScope } from './query-client';

export const SESSION_SYNC_KEY = 'iserve:session-sync';

/**
 * Mounts one persistent QueryClientProvider per authenticated account and
 * role. The provider sits inside ProtectedDashboardSession, which is keyed by
 * the profile slug, so switching accounts remounts it and builds a fresh
 * client with no access to the previous scope's memory.
 *
 * Cleanup guarantees:
 * - role change inside one mount clears the client before rendering children;
 * - a 401 anywhere in a query clears the scope and tells the server guard to
 *   re-evaluate the session;
 * - a cross-tab sign-out marker clears the scope and forces revalidation.
 */
export function ProtectedQueryProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const { profile } = useProtectedSession();
  const [client] = React.useState(() => createQueryClientForScope());
  const scopeKey = `${profile.role}:${profile.slug}`;
  const [mountedScope, setMountedScope] = React.useState(scopeKey);
  if (mountedScope !== scopeKey) {
    client.clear();
    setMountedScope(scopeKey);
  }
  React.useEffect(() => {
    if (typeof window === 'undefined') return;
    const clearScope = () => {
      void client.cancelQueries();
      client.clear();
      window.location.reload();
    };
    const onSessionInvalidated = () => clearScope();
    const onStorage = (event: StorageEvent) => {
      if (event.key === SESSION_SYNC_KEY && event.newValue) {
        clearScope();
      }
    };
    window.addEventListener('iserve:session-invalidated', onSessionInvalidated);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(
        'iserve:session-invalidated',
        onSessionInvalidated,
      );
      window.removeEventListener('storage', onStorage);
    };
  }, [client]);
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}
