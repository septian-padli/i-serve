'use client';

import * as React from 'react';
import dynamic from 'next/dynamic';
import { localeHref } from '@/features/application/locale';
import { useProtectedSession } from '@/features/application/protected-dashboard';
import { LecturerDashboard } from '@/features/dashboard/lecturer-dashboard';
import type { DashboardState } from '@/features/dashboard/types';
import { loadLecturerDashboardData } from './lecturer-dashboard-data';
import { useQuery } from '@tanstack/react-query';
import { CACHE_TTL_MS } from '@/lib/query/query-client';
import { keys } from '@/lib/query/keys';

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
  const [fromDate, setFromDate] = React.useState('');
  const [toDate, setToDate] = React.useState('');
  const from = utcStartOfDate(fromDate);
  const to = utcExclusiveEndOfDate(toDate);
  const rangeInvalid = Boolean(from && to && from >= to);
  const dashboardQuery = useQuery({
    queryKey: keys.lecturerDashboard(profile.slug, fromDate, toDate),
    queryFn: () => loadLecturerDashboardData({ from, to }),
    enabled: !rangeInvalid && profile.role === 'lecturer',
    meta: { ttl: 'lecturerManagement' as const },
    staleTime: CACHE_TTL_MS.lecturerManagement,
  });
  const data = rangeInvalid ? null : (dashboardQuery.data ?? null);
  const errorMessage = rangeInvalid
    ? locale === 'id'
      ? 'Tanggal awal harus sebelum tanggal akhir.'
      : 'The start date must be before the end date.'
    : dashboardQuery.isError
      ? locale === 'id'
        ? 'Gagal memuat dasbor dosen dari data tersimpan.'
        : 'Unable to load the lecturer dashboard from persisted data.'
      : null;
  const viewState: DashboardState = rangeInvalid
    ? 'error'
    : dashboardQuery.isError
      ? 'error'
      : dashboardQuery.isPending
        ? 'loading'
        : dashboardQuery.data && dashboardQuery.data.summary.totalSessions === 0
          ? 'empty'
          : 'ready';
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
      onRetry={() => void dashboardQuery.refetch()}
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
