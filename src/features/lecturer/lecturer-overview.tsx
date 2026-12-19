'use client';

import * as React from 'react';
import dynamic from 'next/dynamic';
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
const DATE_ONLY_RE = /^\d{4}-\d{2}-\d{2}$/;
function utcDateOffsetString(daysDelta: number): string {
  const now = new Date();
  const shifted = new Date(
    Date.UTC(
      now.getUTCFullYear(),
      now.getUTCMonth(),
      now.getUTCDate() + daysDelta,
    ),
  );
  return shifted.toISOString().slice(0, 10);
}
function utcStartOfDate(value: string): string | undefined {
  if (!DATE_ONLY_RE.test(value)) return undefined;
  return `${value}T00:00:00.000Z`;
}
function utcExclusiveEndOfDate(value: string): string | undefined {
  if (!DATE_ONLY_RE.test(value)) return undefined;
  const [year, month, day] = value.split('-').map(Number);
  if (!year || !month || !day) return undefined;
  const date = new Date(Date.UTC(year, month - 1, day + 1));
  if (Number.isNaN(date.getTime())) return undefined;
  return date.toISOString();
}
const DevelopmentPreview =
  process.env.NODE_ENV === 'development'
    ? dynamic(() =>
        import('./lecturer-dashboard-preview').then(
          (module) => module.LecturerDashboardPreview,
        ),
      )
    : null;

export function LecturerOverview() {
  return DevelopmentPreview ? (
    <DevelopmentPreview
      renderPersisted={(controls) => (
        <PersistedLecturerOverview previewControls={controls} />
      )}
    />
  ) : (
    <PersistedLecturerOverview />
  );
}

function PersistedLecturerOverview({
  previewControls,
}: {
  previewControls?: React.ReactNode;
}) {
  const { profile, locale } = useProtectedSession();
  const [data, setData] = React.useState<LecturerDashboardData | null>(null);
  const [viewState, setViewState] = React.useState<DashboardState>('loading');
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = React.useState(0);
  const [fromDate, setFromDate] = React.useState('');
  const [toDate, setToDate] = React.useState('');
  const requestSequence = React.useRef(0);
  React.useEffect(() => {
    const sequence = ++requestSequence.current;
    let cancelled = false;
    async function load() {
      setViewState('loading');
      setErrorMessage(null);
      const from = utcStartOfDate(fromDate);
      const to = utcExclusiveEndOfDate(toDate);
      if (from && to && from >= to) {
        setData(null);
        setViewState('error');
        setErrorMessage(
          locale === 'id'
            ? 'Tanggal awal harus sebelum tanggal akhir.'
            : 'The start date must be before the end date.',
        );
        return;
      }
      try {
        const loaded = await loadLecturerDashboardData({ from, to });
        if (cancelled || sequence !== requestSequence.current) return;
        setData(loaded);
        setViewState(loaded.summary.totalSessions === 0 ? 'empty' : 'ready');
      } catch {
        if (cancelled || sequence !== requestSequence.current) return;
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
  }, [fromDate, toDate, locale, reloadNonce]);
  const resultsParams = new URLSearchParams();
  if (fromDate) resultsParams.set('fromDate', fromDate);
  if (toDate) resultsParams.set('toDate', toDate);
  if (locale) resultsParams.set('locale', locale);
  const resultsHref = `/admin/results${resultsParams.size > 0 ? `?${resultsParams.toString()}` : ''}`;
  return (
    <LecturerDashboard
      profile={profile}
      locale={locale}
      previewControls={previewControls}
      data={data}
      state={viewState}
      isLoading={viewState === 'loading'}
      error={errorMessage}
      onRetry={() => setReloadNonce((value) => value + 1)}
      availableRoutes={AVAILABLE_LECTURER_ROUTES}
      periodFilter={{
        fromDate,
        toDate,
        onFromDateChange: setFromDate,
        onToDateChange: setToDate,
        onClear: () => {
          setFromDate('');
          setToDate('');
        },
        onSelectPreset: (preset) => {
          if (preset === 'all') {
            setFromDate('');
            setToDate('');
            return;
          }
          setFromDate(utcDateOffsetString(preset === '7d' ? -6 : -29));
          setToDate(utcDateOffsetString(0));
        },
      }}
      resultsHref={resultsHref}
      resolveResultHref={(sessionSlug) =>
        localeHref(`/admin/results/${sessionSlug}`, locale)
      }
    />
  );
}
