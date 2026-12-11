'use client';

import {
  createContext,
  useContext,
  useMemo,
  useState,
  type ComponentType,
  type ReactNode,
} from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import { PROTOTYPE_SLUGS, PrototypeProvider } from '@/features/prototype';
import type {
  PrototypeLecturerHandler,
  PrototypeStateExtension,
} from '@/features/prototype/store';
import type { Profile } from '@/contracts/dto/profile';
import type { UiIdentity, UiLocale } from '@/lib/ui/types';
import { DocumentLanguage } from './document-language';
import { localeHref, localeHrefWithQuery, resolveLocale } from './locale';

interface ProtectedSessionValue {
  readonly profile: Profile;
  readonly locale: UiLocale;
  readonly updateProfile: (next: Profile) => void;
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

export interface ProtectedDashboardShellProps {
  readonly locale: UiLocale;
  readonly identity: UiIdentity;
  readonly availableRoutes: readonly string[];
  readonly localeHrefBuilder: (next: UiLocale) => string;
  readonly onSignOut: () => void;
  readonly signOutLoading: boolean;
  readonly children: ReactNode;
}

export interface ProtectedDashboardViewProps {
  readonly profile: Profile;
  readonly locale: UiLocale;
}

export type ProtectedDashboardShell =
  ComponentType<ProtectedDashboardShellProps>;
export type ProtectedDashboardView = ComponentType<ProtectedDashboardViewProps>;

/**
 * Role wrapper composition seam. The shared route renders whichever dashboard
 * its role wrapper supplied, so neither role module imports the other's view.
 */
const ProtectedDashboardViewContext =
  createContext<ProtectedDashboardView | null>(null);

export function useProtectedDashboardView(): ProtectedDashboardView {
  const view = useContext(ProtectedDashboardViewContext);
  if (!view) {
    throw new Error(
      'useProtectedDashboardView must be used within ProtectedDashboard.',
    );
  }
  return view;
}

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
  Shell,
  Dashboard,
  availableRoutes,
  focusedPractice = false,
  children,
}: {
  profile: Profile;
  preferredLocale: UiLocale | null;
  initialStateExtension?: PrototypeStateExtension;
  lecturerHandler?: PrototypeLecturerHandler;
  Shell: ProtectedDashboardShell;
  Dashboard: ProtectedDashboardView;
  availableRoutes: readonly string[];
  focusedPractice?: boolean;
  children: ReactNode;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [overrideProfile, setOverrideProfile] = useState<Profile | null>(null);

  const currentProfile =
    overrideProfile &&
    overrideProfile.slug === profile.slug &&
    overrideProfile.updatedAt >= profile.updatedAt
      ? overrideProfile
      : profile;

  const pathname =
    usePathname() ?? (currentProfile.role === 'lecturer' ? '/admin' : '/app');
  const search = useSearchParams().toString();
  const effectivePreferredLocale =
    overrideProfile && currentProfile === overrideProfile
      ? currentProfile.preferredLocale
      : (preferredLocale ?? currentProfile.preferredLocale);
  const locale = resolveLocale(
    new URLSearchParams(search).get('locale') ?? undefined,
    effectivePreferredLocale,
  );
  const focused = focusedPractice && FOCUSED_PRACTICE_ROUTE.test(pathname);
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
  const session = useMemo(
    () => ({
      profile: currentProfile,
      locale,
      updateProfile: setOverrideProfile,
    }),
    [currentProfile, locale],
  );
  const identity: UiIdentity = {
    displayName: currentProfile.name,
    email: currentProfile.email,
    role: currentProfile.role,
  };
  return (
    <PrototypeProvider
      key={currentProfile.slug}
      initialUserSlug={PROTOTYPE_SLUGS.users.student}
      initialStateExtension={initialStateExtension}
      lecturerHandler={lecturerHandler}
    >
      <ProtectedDashboardViewContext.Provider value={Dashboard}>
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
      </ProtectedDashboardViewContext.Provider>
    </PrototypeProvider>
  );
}
