'use client';

import {
  createContext,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { StudentShell } from '@/components/layout/student-shell';
import { LecturerShell } from '@/components/layout/lecturer-shell';
import { StudentDashboard, LecturerDashboard } from '@/features/dashboard';
import { PROTOTYPE_SLUGS, PrototypeProvider } from '@/features/prototype';
import type { Profile } from '@/contracts/dto/profile';
import type { UiLocale } from '@/lib/ui/types';
import { DocumentLanguage } from './document-language';
import { localeHref } from './locale';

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

export function ProtectedDashboard({
  profile,
  locale,
  children,
}: {
  profile: Profile;
  locale: UiLocale;
  children?: ReactNode;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const lecturer = profile.role === 'lecturer';
  const path = lecturer ? '/admin' : '/app';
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
  return (
    <PrototypeProvider
      key={profile.slug}
      initialUserSlug={lecturer ? null : PROTOTYPE_SLUGS.users.student}
    >
      <ProtectedSessionContext.Provider value={session}>
        <Shell
          locale={locale}
          identity={{
            displayName: profile.name,
            email: profile.email,
            role: profile.role,
          }}
          availableRoutes={[path]}
          localeHrefBuilder={(next) => localeHref(path, next)}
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
          {children ??
            (lecturer ? (
              <LecturerDashboard profile={profile} locale={locale} />
            ) : (
              <StudentDashboard profile={profile} locale={locale} />
            ))}
        </Shell>
      </ProtectedSessionContext.Provider>
    </PrototypeProvider>
  );
}
