'use client';

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ComponentType,
  type ReactNode,
} from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import type { Profile } from '@/contracts/dto/profile';
import { toast } from 'sonner';
import {
  identityClient,
  ApiProblemError,
} from '@/features/identity/api-client';
import type { UiIdentity, UiLocale } from '@/lib/ui/types';
import { Toaster } from '@/components/ui/sonner';
import { publishSessionEnded } from '@/lib/query/cache-sync';
import {
  CACHE_CLEAR_EVENT,
  ProtectedQueryProvider,
} from '@/lib/query/protected-query-provider';
import { DocumentLanguage } from './document-language';
import { localeHref, localeHrefWithQuery, resolveLocale } from './locale';
import { toTimeZone } from '@/lib/time-zone';
import { TimeZoneContext } from '@/lib/ui/time-zone-context';

export type AppearanceTheme = Profile['preferredTheme'];

interface ProtectedSessionValue {
  readonly profile: Profile;
  readonly locale: UiLocale;
  readonly updateProfile: (next: Profile) => void;
  readonly appearance: AppearanceTheme;
  readonly setAppearance: (next: AppearanceTheme) => void;
  readonly appearancePending: boolean;
  readonly appearanceError: string | null;
  readonly appearanceSaved: boolean;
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

/**
 * Persists the account appearance through the canonical profile operation.
 * A stale ETag (another tab edited the profile) refetches once and retries, so
 * concurrent language, display-name and appearance updates never overwrite each
 * other silently.
 */
async function persistAppearance(next: AppearanceTheme): Promise<Profile> {
  const current = await identityClient.getMe();
  if (!current.etag) throw new Error('Profile precondition header missing');
  try {
    const saved = await identityClient.updateMe(
      { preferredTheme: next },
      current.etag,
    );
    return saved.data;
  } catch (error) {
    if (!(error instanceof ApiProblemError) || error.status !== 412)
      throw error;
    const refreshed = await identityClient.getMe();
    if (!refreshed.etag) throw error;
    const retried = await identityClient.updateMe(
      { preferredTheme: next },
      refreshed.etag,
    );
    return retried.data;
  }
}

function appearanceErrorCopy(locale: UiLocale): string {
  return locale === 'id'
    ? 'Tampilan belum tersimpan. Coba lagi.'
    : 'Appearance was not saved. Try again.';
}

/** Focused practice routes own their header, main landmark and exit controls. */
const FOCUSED_PRACTICE_ROUTE =
  /^\/app\/learning\/[^/]+\/[^/]+\/(?:conversation(?:\/live)?|activity|vocab-focus)$/;

/**
 * Persistent, role/account-scoped authenticated shell. Appearance and locale
 * state stay keyed by account; feature data comes from authoritative APIs.
 */
export interface ProtectedDashboardProps {
  profile: Profile;
  preferredLocale: UiLocale | null;
  Shell: ProtectedDashboardShell;
  Dashboard: ProtectedDashboardView;
  availableRoutes: readonly string[];
  focusedPractice?: boolean;
  children: ReactNode;
}

export function ProtectedDashboard(props: ProtectedDashboardProps) {
  // Keying by account makes switching accounts reset every appearance and
  // session state, so a previous user's preference can never leak.
  return <ProtectedDashboardSession key={props.profile.slug} {...props} />;
}

function ProtectedDashboardSession({
  profile,
  preferredLocale,
  Shell,
  Dashboard,
  availableRoutes,
  focusedPractice = false,
  children,
}: ProtectedDashboardProps) {
  const [pending, setPending] = useState(false);
  const [overrideProfile, setOverrideProfile] = useState<Profile | null>(null);
  const [appearance, setAppearance] = useState<AppearanceTheme>(
    profile.preferredTheme,
  );
  const [appearancePending, setAppearancePending] = useState(false);
  const [appearanceError, setAppearanceError] = useState<string | null>(null);
  const [appearanceSaved, setAppearanceSaved] = useState(false);
  const appearanceRequest = useRef(0);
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
    try {
      const response = await fetch('/api/auth/sign-out', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
      });
      if (!response.ok) throw new Error('Sign-out failed');
      publishSessionEnded();
      window.dispatchEvent(new CustomEvent(CACHE_CLEAR_EVENT));
      window.location.assign(localeHref('/login', locale));
    } catch {
      toast.error(
        locale === 'id'
          ? 'Tidak dapat keluar. Coba lagi.'
          : 'Unable to sign out. Try again.',
      );
      setPending(false);
    }
  }
  const changeAppearance = useCallback(
    async (next: AppearanceTheme) => {
      if (next === appearance) return;
      const previous = appearance;
      const request = ++appearanceRequest.current;
      setAppearance(next);
      setAppearancePending(true);
      setAppearanceError(null);
      setAppearanceSaved(false);
      try {
        const saved = await persistAppearance(next);
        if (request !== appearanceRequest.current) return;
        setAppearance(saved.preferredTheme);
        setAppearanceSaved(true);
        setOverrideProfile((current) =>
          current &&
          current.slug === saved.slug &&
          current.updatedAt > saved.updatedAt
            ? current
            : saved,
        );
      } catch {
        if (request !== appearanceRequest.current) return;
        setAppearance(previous);
        setAppearanceError(appearanceErrorCopy(locale));
      } finally {
        if (request === appearanceRequest.current) setAppearancePending(false);
      }
    },
    [appearance, locale],
  );
  const session = useMemo(
    () => ({
      profile: currentProfile,
      locale,
      updateProfile: setOverrideProfile,
      appearance,
      setAppearance: changeAppearance,
      appearancePending,
      appearanceError,
      appearanceSaved,
    }),
    [
      currentProfile,
      locale,
      appearance,
      changeAppearance,
      appearancePending,
      appearanceError,
      appearanceSaved,
    ],
  );
  const identity: UiIdentity = {
    displayName: currentProfile.name,
    email: currentProfile.email,
    role: currentProfile.role,
  };
  return (
    <ProtectedDashboardViewContext.Provider value={Dashboard}>
      <ProtectedSessionContext.Provider value={session}>
        <TimeZoneContext.Provider
          value={toTimeZone(currentProfile.preferredTimeZone)}
        >
          <ProtectedQueryProvider>
            <div data-appearance={appearance} className="contents">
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
                  {children}
                </Shell>
              )}
              <Toaster />
            </div>
          </ProtectedQueryProvider>
        </TimeZoneContext.Provider>
      </ProtectedSessionContext.Provider>
    </ProtectedDashboardViewContext.Provider>
  );
}
