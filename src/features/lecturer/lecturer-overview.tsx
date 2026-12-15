'use client';

import * as React from 'react';
import { localeHref } from '@/features/application/locale';
import { useProtectedSession } from '@/features/application/protected-dashboard';
import { LecturerDashboard } from '@/features/dashboard/lecturer-dashboard';
import type {
  DashboardState,
  LecturerDashboardData,
} from '@/features/dashboard/types';
import { loadLecturerDashboardData } from './lecturer-dashboard-data';

const AVAILABLE_LECTURER_ROUTES = [
  '/admin',
  '/admin/learning',
  '/admin/learning/create',
  '/admin/banners',
  '/admin/users',
  '/admin/results',
  '/admin/settings',
] as const;

export function LecturerOverview() {
  const { profile, locale } = useProtectedSession();
  const [data, setData] = React.useState<LecturerDashboardData | null>(null);
  const [viewState, setViewState] = React.useState<DashboardState>('loading');
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = React.useState(0);

  React.useEffect(() => {
    let cancelled = false;
    async function load() {
      setViewState('loading');
      setErrorMessage(null);
      try {
        const loaded = await loadLecturerDashboardData();
        if (cancelled) return;
        if (loaded.summary.totalSessions === 0) {
          setData(null);
          setViewState('empty');
          return;
        }
        setData(loaded);
        setViewState('ready');
      } catch {
        if (cancelled) return;
        setData(null);
        setViewState('error');
        setErrorMessage(
          locale === 'id'
            ? 'Gagal memuat dasbor dosen dari data tersimpan.'
            : 'Unable to load the lecturer dashboard from persisted data.',
        );
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [locale, reloadNonce]);

  return (
    <LecturerDashboard
      profile={profile}
      locale={locale}
      data={data}
      state={viewState}
      isLoading={viewState === 'loading'}
      error={errorMessage}
      onRetry={() => setReloadNonce((value) => value + 1)}
      availableRoutes={AVAILABLE_LECTURER_ROUTES}
      resolveResultHref={(sessionSlug) =>
        localeHref(`/admin/results/${sessionSlug}`, locale)
      }
    />
  );
}
