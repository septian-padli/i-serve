'use client';

import * as React from 'react';
import Link from 'next/link';
import { Download } from 'lucide-react';
import type {
  ActivityType,
  AssessmentStatus,
  LecturerResultSummary,
  PilotStatistics,
  ResultPage,
  UnitManagement,
} from '@/contracts/dto';
import { localeHref } from '@/features/application/locale';
import { useProtectedSession } from '@/features/application/protected-dashboard';
import {
  ActivityTypeBadge,
  formatUtcTimestamp,
} from '@/features/dashboard/dashboard-shared';
import { m02Client } from '@/features/learning-content/api-client';
import { ApiProblemError, m06Client } from '@/features/results/api-client';
import {
  DataTable,
  EmptyState,
  ErrorState,
  FilterBar,
  LoadingState,
  MetricGrid,
  PageHeader,
  Pagination,
  RowActionLink,
  SectionCard,
  StatusBadge,
  type DataTableColumn,
  type StatCardProps,
} from '@/components/patterns';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { getLecturerCopy } from './copy';

const PAGE_SIZE = 10;

export function ResultMonitoring() {
  const { locale } = useProtectedSession();
  const copy = getLecturerCopy(locale);

  const [search, setSearch] = React.useState('');
  const [unitFilter, setUnitFilter] = React.useState('all');
  const [activityFilter, setActivityFilter] = React.useState<
    'all' | ActivityType
  >('all');
  const [statusFilter, setStatusFilter] = React.useState<
    'all' | AssessmentStatus
  >('all');
  const [page, setPage] = React.useState(1);

  const [loadState, setLoadState] = React.useState<
    'loading' | 'ready' | 'error'
  >('loading');
  const [resultPage, setResultPage] = React.useState<ResultPage | null>(null);
  const [pilotStats, setPilotStats] = React.useState<PilotStatistics | null>(
    null,
  );
  const [units, setUnits] = React.useState<UnitManagement[]>([]);
  const [exportNotice, setExportNotice] = React.useState<string | null>(null);
  const [isExporting, setIsExporting] = React.useState(false);
  const [reloadNonce, setReloadNonce] = React.useState(0);
  const csvNoteId = React.useId();

  React.useEffect(() => {
    let cancelled = false;
    async function loadUnitsOnce() {
      try {
        const res = await m02Client.listUnits({ page: 1, pageSize: 50 });
        if (!cancelled) setUnits(res.items);
      } catch {
        // Unit dropdown stays empty if unit listing fails; table still loads.
      }
    }
    void loadUnitsOnce();
    return () => {
      cancelled = true;
    };
  }, []);

  React.useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoadState('loading');
      try {
        const [pageData, statsData] = await Promise.all([
          m06Client.listResults({
            page,
            pageSize: PAGE_SIZE,
            sort: 'createdAt',
            direction: 'desc',
            unitSlug: unitFilter === 'all' ? undefined : unitFilter,
            activityType: activityFilter === 'all' ? undefined : activityFilter,
            assessmentStatus: statusFilter === 'all' ? undefined : statusFilter,
          }),
          m06Client.getPilotStatistics().catch(() => null),
        ]);
        if (cancelled) return;
        setResultPage(pageData);
        setPilotStats(statsData);
        setLoadState('ready');
      } catch {
        if (cancelled) return;
        setLoadState('error');
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [page, unitFilter, activityFilter, statusFilter, reloadNonce]);

  const rows = React.useMemo(() => {
    const items = resultPage?.items ?? [];
    const q = search.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (item) =>
        item.studentName.toLowerCase().includes(q) ||
        item.session.unitTitle.toLowerCase().includes(q) ||
        item.session.scenarioTitle.toLowerCase().includes(q) ||
        item.session.status.sessionSlug.toLowerCase().includes(q),
    );
  }, [resultPage, search]);

  const resetFilters = () => {
    setSearch('');
    setUnitFilter('all');
    setActivityFilter('all');
    setStatusFilter('all');
    setPage(1);
  };

  const hasActiveFilters =
    search.trim().length > 0 ||
    unitFilter !== 'all' ||
    activityFilter !== 'all' ||
    statusFilter !== 'all';

  const summaryStats: StatCardProps[] = React.useMemo(() => {
    const conv = pilotStats?.activities.find(
      (a) => a.activityType === 'conversation',
    )?.statistics.aggregate;
    const act = pilotStats?.activities.find(
      (a) => a.activityType === 'activity',
    )?.statistics.aggregate;
    const voc = pilotStats?.activities.find(
      (a) => a.activityType === 'vocab_focus',
    )?.statistics.aggregate;

    return [
      {
        label: locale === 'id' ? 'Total hasil tersaring' : 'Matching results',
        value: Number(resultPage?.pagination.total ?? '0'),
        tone: 'primary',
      },
      {
        label:
          locale === 'id'
            ? 'Meet the Guest (dinilai)'
            : 'Meet the Guest (scored)',
        value: conv ? Number(conv.scoredSessionCount) : 0,
      },
      {
        label:
          locale === 'id'
            ? 'Catch the Point (dinilai)'
            : 'Catch the Point (scored)',
        value: act ? Number(act.scoredSessionCount) : 0,
      },
      {
        label:
          locale === 'id'
            ? 'Language Boost (dinilai)'
            : 'Language Boost (scored)',
        value: voc ? Number(voc.scoredSessionCount) : 0,
      },
    ];
  }, [locale, pilotStats, resultPage]);

  const handleExportCsv = async () => {
    setExportNotice(null);
    setIsExporting(true);
    try {
      const { csv, filename } = await m06Client.exportResultsCsv({
        unitSlug: unitFilter === 'all' ? undefined : unitFilter,
        activityType: activityFilter === 'all' ? undefined : activityFilter,
        assessmentStatus: statusFilter === 'all' ? undefined : statusFilter,
      });
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = filename;
      anchor.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      if (
        err instanceof ApiProblemError &&
        err.code === 'EXPORT_POLICY_REQUIRED'
      ) {
        setExportNotice(
          locale === 'id'
            ? 'Ekspor CSV riset memerlukan persetujuan O-07/O-08 atau ENABLE_SYNTHETIC_CSV_EXPORT pada lingkungan staging/dev.'
            : err.message,
        );
      } else {
        setExportNotice(
          err instanceof Error ? err.message : copy.common.errorPrefix,
        );
      }
    } finally {
      setIsExporting(false);
    }
  };

  const columns: DataTableColumn<LecturerResultSummary>[] = [
    {
      id: 'student',
      header: copy.results.columns.student,
      isRowHeader: true,
      cell: (row) => (
        <div className="space-y-0.5">
          <Link
            href={localeHref(`/admin/users/${row.studentSlug}`, locale)}
            className="inline-flex min-h-11 min-w-11 items-center font-semibold text-foreground underline-offset-4 hover:text-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring md:min-h-0 md:min-w-0"
          >
            {row.studentName}
          </Link>
          <p className="text-xs text-muted-foreground">
            {row.session.status.sessionSlug}
          </p>
        </div>
      ),
    },
    {
      id: 'activity',
      header: copy.results.columns.activity,
      cell: (row) => (
        <ActivityTypeBadge
          locale={locale}
          activityType={row.session.status.activityType}
        />
      ),
    },
    {
      id: 'unitScenario',
      header: copy.results.columns.unitScenario,
      cell: (row) => (
        <div className="space-y-0.5">
          <p className="font-medium text-foreground">
            {row.session.scenarioTitle}
          </p>
          <p className="text-xs text-muted-foreground">
            {row.session.unitTitle}
          </p>
        </div>
      ),
    },
    {
      id: 'status',
      header: copy.results.columns.status,
      cell: (row) => {
        const s = row.session.status;
        return (
          <div className="flex flex-wrap gap-1.5">
            <StatusBadge
              status={
                s.interactionStatus === 'created'
                  ? 'pending'
                  : s.interactionStatus
              }
              label={
                s.interactionStatus === 'created'
                  ? locale === 'id'
                    ? 'Dibuat'
                    : 'Created'
                  : undefined
              }
              locale={locale}
            />
            {s.assessmentStatus ? (
              <StatusBadge
                status={
                  s.assessmentStatus === 'not_applicable'
                    ? 'unavailable'
                    : s.assessmentStatus
                }
                label={
                  s.assessmentStatus === 'not_applicable'
                    ? copy.common.noScoreRecorded
                    : undefined
                }
                locale={locale}
              />
            ) : null}
          </div>
        );
      },
    },
    {
      id: 'score',
      header: copy.results.columns.score,
      align: 'right',
      cell: (row) => (
        <span
          className={
            row.session.finalScore !== null
              ? 'font-semibold tabular-nums text-foreground'
              : 'text-sm text-muted-foreground'
          }
        >
          {row.session.finalScore !== null
            ? row.session.finalScore
            : copy.common.noScoreRecorded}
        </span>
      ),
    },
    {
      id: 'createdAt',
      header: copy.results.columns.createdAt,
      cell: (row) => (
        <span className="text-xs text-muted-foreground">
          {formatUtcTimestamp(row.session.status.createdAt, locale)}
        </span>
      ),
    },
    {
      id: 'action',
      header: copy.results.columns.action,
      align: 'right',
      cell: (row) => (
        <div className="flex justify-end">
          <RowActionLink
            href={localeHref(
              `/admin/results/${row.session.status.sessionSlug}`,
              locale,
            )}
            label={copy.results.inspectAction}
          />
        </div>
      ),
    },
  ];

  const totalCount = Number(resultPage?.pagination.total ?? '0');
  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));

  return (
    <div className="space-y-6">
      <PageHeader
        title={copy.results.title}
        description={copy.results.description}
        breadcrumbs={[
          { label: copy.nav.dashboard, href: localeHref('/admin', locale) },
          { label: copy.nav.results },
        ]}
        breadcrumbLabel={copy.nav.workspaceNavLabel}
        actions={
          <div className="flex max-w-xs flex-col gap-2 sm:items-end">
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isExporting}
                aria-describedby={csvNoteId}
                onClick={() => void handleExportCsv()}
              >
                <Download className="size-4" aria-hidden="true" />
                <span>{copy.results.csvExportButton}</span>
              </Button>
              <Badge variant="neutral">O-07 / O-08</Badge>
            </div>
            <p
              id={csvNoteId}
              className="text-left text-xs leading-relaxed text-muted-foreground sm:text-right"
            >
              {copy.results.csvExportDescription}
            </p>
          </div>
        }
      />

      {exportNotice ? (
        <Alert variant="warning" title={copy.results.csvExportTitle}>
          <p>{exportNotice}</p>
        </Alert>
      ) : null}

      <FilterBar
        locale={locale}
        search={{
          value: search,
          onChange: (value) => {
            setSearch(value);
          },
          placeholder: copy.results.searchPlaceholder,
        }}
        filters={[
          {
            id: 'results-unit',
            label: copy.results.unitFilterLabel,
            value: unitFilter,
            options: [
              { value: 'all', label: copy.results.allOption },
              ...units.map((u) => ({
                value: u.slug,
                label:
                  u.published?.content.title ??
                  u.draft?.content.title ??
                  u.slug,
              })),
            ],
            onChange: (value) => {
              setUnitFilter(value);
              setPage(1);
            },
          },
          {
            id: 'results-activity',
            label: copy.results.activityFilterLabel,
            value: activityFilter,
            options: [
              { value: 'all', label: copy.results.allOption },
              { value: 'conversation', label: 'Meet the Guest' },
              { value: 'activity', label: 'Catch the Point' },
              { value: 'vocab_focus', label: 'Language Boost' },
            ],
            onChange: (value) => {
              setActivityFilter(value as 'all' | ActivityType);
              setPage(1);
            },
          },
          {
            id: 'results-assessment',
            label: copy.resultDetail.assessmentLabel,
            value: statusFilter,
            options: [
              { value: 'all', label: copy.results.allOption },
              { value: 'completed', label: 'Completed' },
              { value: 'pending', label: 'Pending' },
              { value: 'withheld', label: 'Withheld (NE)' },
              { value: 'failed', label: 'Failed' },
            ],
            onChange: (value) => {
              setStatusFilter(value as 'all' | AssessmentStatus);
              setPage(1);
            },
          },
        ]}
        hasActiveFilters={hasActiveFilters}
        onReset={resetFilters}
      />

      <SectionCard
        title={copy.results.statsTitle}
        description={copy.results.statsDescription}
      >
        <MetricGrid
          items={summaryStats}
          columns={4}
          ariaLabel={copy.results.statsTitle}
        />
      </SectionCard>

      <SectionCard title={copy.results.tableCaption}>
        {loadState === 'loading' ? (
          <LoadingState
            label={locale === 'id' ? 'Memuat hasil...' : 'Loading results...'}
          />
        ) : loadState === 'error' ? (
          <ErrorState
            title={copy.common.errorPrefix}
            description={copy.results.emptyDescription}
            onRetry={() => setReloadNonce((n) => n + 1)}
          />
        ) : (
          <div className="space-y-4">
            <DataTable
              columns={columns}
              rows={rows}
              getRowKey={(row) => row.session.status.sessionSlug}
              caption={copy.results.tableCaption}
              mobileLayout="cards"
              locale={locale}
              emptyState={
                <EmptyState
                  title={copy.results.emptyTitle}
                  description={copy.results.emptyDescription}
                  action={
                    hasActiveFilters ? (
                      <Button
                        type="button"
                        variant="outline"
                        onClick={resetFilters}
                      >
                        {locale === 'id'
                          ? 'Atur ulang filter'
                          : 'Reset filters'}
                      </Button>
                    ) : undefined
                  }
                />
              }
            />
            {totalCount > 0 ? (
              <Pagination
                mode="offset"
                page={page}
                totalPages={totalPages}
                totalItems={totalCount}
                onPageChange={setPage}
                locale={locale}
              />
            ) : null}
          </div>
        )}
      </SectionCard>
    </div>
  );
}
