'use client';

import * as React from 'react';
import dynamic from 'next/dynamic';
import { localeHref } from '@/features/application/locale';
import { useProtectedSession } from '@/features/application/protected-dashboard';
import { LecturerDashboard } from '@/features/dashboard/lecturer-dashboard';
import type { DashboardState } from '@/features/dashboard/types';
import { loadLecturerDashboardData } from './lecturer-dashboard-data';
import { useAuthorizedQuery } from '@/lib/query/scoped-queries';
import { keys } from '@/lib/query/keys';
import {
  exclusiveEndOfZonedDate,
  startOfZonedDate,
  zonedDateString,
} from '@/lib/time-zone';
import { useTimeZone } from '@/lib/ui/time-zone-context';

const AVAILABLE_LECTURER_ROUTES = [
  '/admin',
  '/admin/learning',
  '/admin/learning/create',
  '/admin/banners',
  '/admin/users',
  '/admin/results',
  '/admin/settings',
] as const;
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
  const timeZone = useTimeZone();
  const { profile, locale } = useProtectedSession();
  const [fromDate, setFromDate] = React.useState('');
  const [toDate, setToDate] = React.useState('');
  const from = startOfZonedDate(fromDate, timeZone);
  const to = exclusiveEndOfZonedDate(toDate, timeZone);
  const rangeInvalid = Boolean(from && to && from >= to);
  const dashboardQuery = useAuthorizedQuery({
    profileSlug: profile.slug,
    role: 'lecturer',
    queryKey: keys.lecturerDashboard(profile.slug, fromDate, toDate),
    fetch: ({ signal }) => loadLecturerDashboardData({ from, to }, { signal }),
    access: {},
    ttl: 'lecturerManagement',
    enabled: !rangeInvalid && profile.role === 'lecturer',
  });
  const data =
    rangeInvalid || dashboardQuery.status !== 'ready'
      ? null
      : dashboardQuery.data;
  const errorMessage = rangeInvalid
    ? locale === 'id'
      ? 'Tanggal awal harus sebelum tanggal akhir.'
      : 'The start date must be before the end date.'
    : dashboardQuery.status === 'error'
      ? locale === 'id'
        ? 'Gagal memuat dasbor dosen dari data tersimpan.'
        : 'Unable to load the lecturer dashboard from persisted data.'
      : null;
  const refreshErrorMessage =
    !rangeInvalid &&
    dashboardQuery.status === 'ready' &&
    dashboardQuery.refreshError
      ? locale === 'id'
        ? 'Gagal memperbarui dasbor. Data terakhir tetap ditampilkan.'
        : 'Unable to refresh the dashboard. Showing the last loaded data.'
      : null;
  const viewState: DashboardState = rangeInvalid
    ? 'error'
    : dashboardQuery.status === 'error'
      ? 'error'
      : dashboardQuery.status === 'loading'
        ? 'loading'
        : dashboardQuery.data.summary.totalSessions === 0
          ? 'empty'
          : 'ready';
  const resultsParams = new URLSearchParams();
  if (fromDate) resultsParams.set('fromDate', fromDate);
  if (toDate) resultsParams.set('toDate', toDate);
  if (locale) resultsParams.set('locale', locale);
  const resultsHref = `/admin/results${resultsParams.size > 0 ? `?${resultsParams.toString()}` : ''}`;
  return (
    <>
      {refreshErrorMessage ? (
        <div
          role="status"
          className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-md)] border border-border bg-card px-4 py-3 text-sm text-muted-foreground"
        >
          <span>{refreshErrorMessage}</span>
          <button
            type="button"
            className="min-h-11 shrink-0 font-medium text-foreground underline underline-offset-4 md:min-h-0"
            onClick={() => dashboardQuery.refetch()}
          >
            {locale === 'id' ? 'Coba lagi' : 'Try again'}
          </button>
        </div>
      ) : null}
      <LecturerDashboard
        profile={profile}
        locale={locale}
        previewControls={previewControls}
        data={data}
        state={viewState}
        isLoading={viewState === 'loading'}
        error={errorMessage}
        onRetry={() => dashboardQuery.refetch()}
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
            setFromDate(zonedDateString(timeZone, preset === '7d' ? -6 : -29));
            setToDate(zonedDateString(timeZone));
          },
        }}
        resultsHref={resultsHref}
        resolveResultHref={(sessionSlug) =>
          localeHref(`/admin/results/${sessionSlug}`, locale)
        }
      />
    </>
  );
}
