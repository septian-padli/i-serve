'use client';

import {
  createContext,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import { StudentShell } from '@/components/layout/student-shell';
import { LecturerShell } from '@/components/layout/lecturer-shell';
import { PROTOTYPE_SLUGS, PrototypeProvider } from '@/features/prototype';
import type {
  PrototypeLecturerHandler,
  PrototypeStateExtension,
} from '@/features/prototype/store';
import type { Profile } from '@/contracts/dto/profile';
import type { UiLocale } from '@/lib/ui/types';
import { DocumentLanguage } from './document-language';
import { localeHref, localeHrefWithQuery, resolveLocale } from './locale';

interface ProtectedSessionValue {
  readonly profile: Profile;
  readonly locale: UiLocale;
}

const ProtectedSessionContext = createContext<ProtectedSessionValue | null>(
  null,
);

export function useProtectedSession(): ProtectedSessionValue {
  const value = useContext(ProtectedSessionContext);
  if (!value) {
    throw new Error(
      'useProtectedSession must be used within ProtectedDashboard.',
    );
  }
  return value;
}

const STUDENT_ROUTES = [
  '/app',
  '/app/learning',
  '/app/history',
  '/app/settings',
] as const;

const LECTURER_ROUTES = [
  '/admin',
  '/admin/learning',
  '/admin/users',
  '/admin/results',
  '/admin/settings',
] as const;

/** Focused practice routes own their header, main landmark and exit controls. */
const FOCUSED_PRACTICE_ROUTE =
  /^\/app\/learning\/[^/]+\/[^/]+\/(?:conversation|activity|vocab-focus)$/;

/**
 * Persistent, role/account-scoped prototype shell. Mounted by the protected
 * segment layouts so in-memory drafts survive client navigation. A full page
 * load, sign-out or account change mounts a new provider and resets the state.
 */
export function ProtectedDashboard({
  profile,
  preferredLocale,
  initialStateExtension,
  lecturerHandler,
  children,
}: {
  profile: Profile;
  preferredLocale: UiLocale | null;
  initialStateExtension?: PrototypeStateExtension;
  lecturerHandler?: PrototypeLecturerHandler;
  children: ReactNode;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pathname =
    usePathname() ?? (profile.role === 'lecturer' ? '/admin' : '/app');
  const search = useSearchParams().toString();
  const locale = resolveLocale(
    new URLSearchParams(search).get('locale') ?? undefined,
    preferredLocale,
  );
  const lecturer = profile.role === 'lecturer';
  const focused = !lecturer && FOCUSED_PRACTICE_ROUTE.test(pathname);
  const availableRoutes = lecturer ? LECTURER_ROUTES : STUDENT_ROUTES;
  const localeHrefBuilder = useMemo(
    () => (next: UiLocale) => localeHrefWithQuery(pathname, search, next),
    [pathname, search],
  );

  async function signOut() {
    setPending(true);
    setError(null);
    try {
      const response = await fetch('/api/auth/sign-out', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
      });
      if (!response.ok) throw new Error('Sign-out failed');
      window.location.assign(localeHref('/login', locale));
    } catch {
      setError(
        locale === 'id'
          ? 'Tidak dapat keluar. Coba lagi.'
          : 'Unable to sign out. Try again.',
      );
      setPending(false);
    }
  }

  const Shell = lecturer ? LecturerShell : StudentShell;
  const session = useMemo(() => ({ profile, locale }), [profile, locale]);
  const identity = {
    displayName: profile.name,
    email: profile.email,
    role: profile.role,
  };

  return (
    <PrototypeProvider
      key={profile.slug}
      initialUserSlug={PROTOTYPE_SLUGS.users.student}
      initialStateExtension={initialStateExtension}
      lecturerHandler={lecturerHandler}
    >
      <ProtectedSessionContext.Provider value={session}>
        {focused ? (
          <>
            <DocumentLanguage locale={locale} />
            {children}
          </>
        ) : (
          <Shell
            locale={locale}
            identity={identity}
            availableRoutes={availableRoutes}
            localeHrefBuilder={localeHrefBuilder}
            onSignOut={signOut}
            signOutLoading={pending}
          >
            <DocumentLanguage locale={locale} />
            {error ? (
              <p
                role="alert"
                className="mb-4 rounded-md border border-destructive p-3 text-destructive"
              >
                {error}
              </p>
            ) : null}
            {children}
          </Shell>
        )}
      </ProtectedSessionContext.Provider>
    </PrototypeProvider>
  );
}
