'use client';

import * as React from 'react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { SectionCard } from '@/components/patterns/section-card';
import { useProtectedSession } from '@/features/application/protected-dashboard';
import { LecturerDashboard } from '@/features/dashboard/lecturer-dashboard';
import {
  SessionOutcomeDisplay,
  formatZonedTimestamp,
  splitSyntheticTitle,
} from '@/features/dashboard/dashboard-shared';
import type { DashboardState } from '@/features/dashboard/types';
import { buildPreviewDashboardData } from './lecturer-dashboard-preview-data';
import { useTimeZone } from '@/lib/ui/time-zone-context';

const STORAGE_KEY = 'iserve:admin-dashboard-preview:v1';
type Source = 'persisted' | 'mock';
type Preset = 'ready' | 'empty' | 'loading' | 'error';
type Detail = { kind: 'student' | 'unit' | 'result'; slug: string };
const PRESETS: Preset[] = ['ready', 'empty', 'loading', 'error'];
const MOCK_ROUTES = [
  '/admin/learning',
  '/admin/learning/create',
  '/admin/banners',
  '/admin/users',
  '/admin/results',
];
const subscribeNoop = () => () => {};
interface Preference {
  source: Source;
  preset: Preset;
  storageBlocked: boolean;
}

function readPreference(): Preference {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (raw) {
      try {
        const saved: unknown = JSON.parse(raw);
        if (
          saved &&
          typeof saved === 'object' &&
          'source' in saved &&
          'preset' in saved &&
          (saved.source === 'persisted' || saved.source === 'mock') &&
          PRESETS.includes(saved.preset as Preset)
        ) {
          return {
            source: saved.source,
            preset: saved.preset as Preset,
            storageBlocked: false,
          };
        }
      } catch {
        // Ignore malformed preferences and use the safe defaults.
      }
    }
    return { source: 'persisted', preset: 'ready', storageBlocked: false };
  } catch {
    return { source: 'persisted', preset: 'ready', storageBlocked: true };
  }
}

export function LecturerDashboardPreview({
  renderPersisted,
}: {
  renderPersisted: (controls: React.ReactNode) => React.ReactNode;
}) {
  const { locale } = useProtectedSession();
  const hydrated = React.useSyncExternalStore(
    subscribeNoop,
    () => true,
    () => false,
  );
  if (!hydrated) {
    return (
      <p role="status" className="text-sm text-muted-foreground">
        {locale === 'id'
          ? 'Menyiapkan sumber data dasbor…'
          : 'Preparing dashboard data source…'}
      </p>
    );
  }
  return <PreviewControls renderPersisted={renderPersisted} />;
}

function PreviewControls({
  renderPersisted,
}: {
  renderPersisted: (controls: React.ReactNode) => React.ReactNode;
}) {
  const timeZone = useTimeZone();
  const { profile, locale } = useProtectedSession();
  const id = locale === 'id';
  const [initial] = React.useState(readPreference);
  const [source, setSource] = React.useState<Source>(initial.source);
  const [preset, setPreset] = React.useState<Preset>(initial.preset);
  const [storageBlocked, setStorageBlocked] = React.useState(
    initial.storageBlocked,
  );
  const [fromDate, setFromDate] = React.useState('');
  const [toDate, setToDate] = React.useState('');
  const [detail, setDetail] = React.useState<Detail | null>(null);
  const detailRef = React.useRef<HTMLDivElement>(null);
  const detailReturnFocusRef = React.useRef<HTMLElement | null>(null);

  function persist(nextSource: Source, nextPreset: Preset) {
    try {
      sessionStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ source: nextSource, preset: nextPreset }),
      );
    } catch {
      setStorageBlocked(true);
    }
  }
  React.useEffect(() => {
    if (detail) detailRef.current?.focus();
  }, [detail]);
  function openDetail(kind: Detail['kind'], slug: string) {
    if (document.activeElement instanceof HTMLElement) {
      detailReturnFocusRef.current = document.activeElement;
    }
    setDetail({ kind, slug });
  }
  function closeDetail() {
    setDetail(null);
    window.requestAnimationFrame(() => detailReturnFocusRef.current?.focus());
  }

  function reset() {
    setFromDate('');
    setToDate('');
    setDetail(null);
    setPreset('ready');
    persist(source, 'ready');
  }
  function changeSource(value: Source) {
    setFromDate('');
    setToDate('');
    setDetail(null);
    setPreset('ready');
    setSource(value);
    persist(value, 'ready');
  }
  function changePreset(value: Preset) {
    setDetail(null);
    setPreset(value);
    persist(source, value);
  }
  const preview = React.useMemo(() => {
    try {
      return {
        data: buildPreviewDashboardData(fromDate, toDate),
        invalid: false,
      };
    } catch {
      return { data: null, invalid: true };
    }
  }, [fromDate, toDate]);
  const state: DashboardState = preview.invalid
    ? 'error'
    : preset === 'ready' && preview.data?.summary.totalSessions === 0
      ? 'empty'
      : preset;
  const controls = (
    <Card
      variant="subtle"
      className="bg-card/80"
      aria-label={id ? 'Pratinjau data dasbor' : 'Dashboard data preview'}
    >
      <CardContent className="space-y-3 pt-4 sm:space-y-2.5 sm:px-5 sm:py-3.5">
        <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
          <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
            <div className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-2">
              <Label
                htmlFor="dashboard-data-source"
                className="text-xs text-muted-foreground sm:whitespace-nowrap"
              >
                {id ? 'Sumber data' : 'Data source'}
              </Label>
              <Select
                value={source}
                onValueChange={(value) => changeSource(value as Source)}
              >
                <SelectTrigger
                  id="dashboard-data-source"
                  className="w-full whitespace-nowrap sm:w-auto sm:min-w-40"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="persisted">
                    {id ? 'Data tersimpan' : 'Persisted data'}
                  </SelectItem>
                  <SelectItem value="mock">
                    {id ? 'Pratinjau UI' : 'UI preview'}
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>
            {source === 'mock' ? (
              <>
                <div className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-2">
                  <Label
                    htmlFor="dashboard-preview-state"
                    className="text-xs text-muted-foreground sm:whitespace-nowrap"
                  >
                    {id ? 'Skenario' : 'Preset'}
                  </Label>
                  <Select
                    value={preset}
                    onValueChange={(value) => changePreset(value as Preset)}
                  >
                    <SelectTrigger
                      id="dashboard-preview-state"
                      className="w-full whitespace-nowrap sm:w-auto sm:min-w-36"
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {PRESETS.map((value) => (
                        <SelectItem key={value} value={value}>
                          {
                            {
                              ready: id ? 'Terisi' : 'Populated',
                              empty: id ? 'Kosong' : 'Empty',
                              loading: id ? 'Memuat' : 'Loading',
                              error: id ? 'Gagal' : 'Error',
                            }[value]
                          }
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  className="w-full sm:w-auto"
                  onClick={reset}
                >
                  {id ? 'Atur ulang' : 'Reset'}
                </Button>
              </>
            ) : null}
          </div>
          {source === 'mock' ? (
            <Badge
              variant="secondary"
              size="sm"
              className="order-first self-start sm:order-none sm:self-center"
            >
              {id ? 'Pratinjau · Data UI' : 'Preview · UI data'}
            </Badge>
          ) : null}
        </div>
        <p
          className="text-xs leading-relaxed text-muted-foreground"
          role="status"
        >
          {source === 'mock'
            ? id
              ? 'Data pratinjau di memori (contoh: 7–9 Des 2026). Detail baris dibuka di sandbox; bukan penilaian akademik.'
              : 'In-memory preview data (sample: Dec 7–9, 2026). Row details stay in this sandbox; not academic assessments.'
            : id
              ? 'Menggunakan data API tersimpan.'
              : 'Using persisted API data.'}
        </p>
        {storageBlocked ? (
          <p role="status" className="text-xs text-muted-foreground">
            {id
              ? 'Penyimpanan tab tidak tersedia; pilihan hanya bertahan selama halaman terbuka.'
              : 'Tab storage is unavailable; choices last only while this page stays open.'}
          </p>
        ) : null}
      </CardContent>
    </Card>
  );

  if (source === 'persisted') return renderPersisted(controls);

  const data = preview.data;
  const student =
    detail?.kind === 'student'
      ? data?.studentStatistics.find((row) => row.studentSlug === detail.slug)
      : null;
  const unit =
    detail?.kind === 'unit'
      ? data?.unitStatistics.find((row) => row.unitSlug === detail.slug)
      : null;
  const result =
    detail?.kind === 'result'
      ? data?.recentActivities.find(
          (row) => row.session.status.sessionSlug === detail.slug,
        )
      : null;
  return (
    <>
      <LecturerDashboard
        profile={profile}
        locale={locale}
        data={data}
        state={state}
        isLoading={state === 'loading'}
        error={
          state === 'error'
            ? preview.invalid
              ? id
                ? 'Periksa tanggal: gunakan tanggal yang valid dan jangan melewati tanggal akhir.'
                : 'Check the dates: use valid dates and a start that does not follow the end.'
              : id
                ? 'Simulasi gagal memuat. Coba lagi untuk kembali ke data pratinjau terisi.'
                : 'Simulated load failure. Retry to return to populated preview data.'
            : null
        }
        onRetry={reset}
        previewControls={controls}
        availableRoutes={MOCK_ROUTES}
        onPreviewDetail={openDetail}
        overallDescription={
          id
            ? 'Jumlah sesi dan status hasil dari data pratinjau di memori; sesi tanpa skor tetap dibedakan dari skor nol.'
            : 'Session counts and outcome states from in-memory preview data, keeping non-scored attempts distinct from zero.'
        }
        periodFilter={{
          fromDate,
          toDate,
          onFromDateChange: (value) => {
            setFromDate(value);
            setDetail(null);
          },
          onToDateChange: (value) => {
            setToDate(value);
            setDetail(null);
          },
          onClear: () => {
            setFromDate('');
            setToDate('');
            setDetail(null);
          },
          onSelectPreset: (nextPreset) => {
            if (nextPreset === 'all') {
              setFromDate('');
              setToDate('');
            } else if (nextPreset === '7d') {
              setFromDate('2026-12-03');
              setToDate('2026-12-09');
            } else {
              setFromDate('2026-11-10');
              setToDate('2026-12-09');
            }
            setDetail(null);
          },
        }}
      />
      {detail && (student || unit || result) ? (
        <div
          ref={detailRef}
          role="region"
          aria-label={id ? 'Detail pratinjau' : 'Preview details'}
          tabIndex={-1}
          className="mt-6 scroll-mt-6 outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <SectionCard
            title={id ? 'Detail pratinjau' : 'Preview details'}
            description={
              id
                ? 'Hanya data pratinjau di memori. Tidak ada perubahan akun atau hasil tersimpan.'
                : 'In-memory preview data only. No persisted account or result changes.'
            }
          >
            <div className="space-y-3">
              <p className="font-medium">
                {student?.studentLabel ??
                  (unit ? splitSyntheticTitle(unit.unitTitle) : undefined) ??
                  (result
                    ? splitSyntheticTitle(result.session.scenarioTitle)
                    : undefined)}
              </p>
              {student || unit ? (
                <p className="text-sm">
                  {id ? 'Jumlah sesi' : 'Sessions'}:{' '}
                  {student?.sessionCount ?? unit?.sessionCount}
                </p>
              ) : null}
              {student ? (
                <p className="text-sm">
                  {id ? 'Aktivitas terakhir' : 'Last activity'}:{' '}
                  {formatZonedTimestamp(
                    student.lastActivityAt,
                    locale,
                    timeZone,
                  )}
                </p>
              ) : null}
              {unit ? (
                <p className="text-sm">
                  {id ? 'Skenario' : 'Scenarios'}: {unit.scenarioCount}
                </p>
              ) : null}
              {result ? (
                <>
                  <p className="text-sm">
                    {result.studentName} ·{' '}
                    {splitSyntheticTitle(result.session.unitTitle)}
                  </p>
                  <SessionOutcomeDisplay
                    locale={locale}
                    summary={result.session}
                  />
                </>
              ) : null}
              <Button variant="outline" onClick={closeDetail}>
                {id ? 'Tutup detail' : 'Close details'}
              </Button>
            </div>
          </SectionCard>
        </div>
      ) : null}
    </>
  );
}
