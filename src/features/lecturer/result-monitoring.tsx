'use client';

import * as React from 'react';
import Link from 'next/link';
import { Download } from 'lucide-react';
import type {
  ActivityType,
  AssessmentStatus,
  InteractionStatus,
  LecturerResultSummary,
  Profile,
  UnitManagement,
} from '@/contracts/dto';
import { localeHref } from '@/features/application/locale';
import { useProtectedSession } from '@/features/application/protected-dashboard';
import { useQuery } from '@tanstack/react-query';
import { CACHE_TTL_MS } from '@/lib/query/query-client';
import { keys } from '@/lib/query/keys';
import { identityClient } from '@/features/identity/api-client';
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
  LoadingState,
  MetricGrid,
  PageHeader,
  RowActionLink,
  SectionCard,
  StatusBadge,
  useDataTableUrlState,
  type DataTableColumn,
  type StatCardProps,
} from '@/components/patterns';
import { formatResultScore } from '@/components/patterns/result-detail-helpers';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { toast } from 'sonner';
import { getLecturerCopy } from './copy';
const DATE_ONLY_RE = /^\d{4}-\d{2}-\d{2}$/;
const RESULTS_DEFAULT_SORT = {
  sort: 'createdAt',
  direction: 'desc' as const,
};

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

export function ResultMonitoring({
  initialFromDate = '',
  initialToDate = '',
}: {
  initialFromDate?: string;
  initialToDate?: string;
} = {}) {
  const { profile, locale } = useProtectedSession();
  const copy = getLecturerCopy(locale);

  const urlState = useDataTableUrlState({
    allowedSorts: ['createdAt', 'updatedAt', 'studentName', 'activityType'],
    defaultSort: RESULTS_DEFAULT_SORT,
    filterDefaults: {
      student: 'all',
      unit: 'all',
      scenario: 'all',
      activity: 'all',
      interaction: 'all',
      assessment: 'all',
      fromDate: DATE_ONLY_RE.test(initialFromDate) ? initialFromDate : '',
      toDate: DATE_ONLY_RE.test(initialToDate) ? initialToDate : '',
    },
  });
  const search = urlState.search;
  const studentFilter = urlState.filters.student ?? 'all';
  const unitFilter = urlState.filters.unit ?? 'all';
  const scenarioFilter = urlState.filters.scenario ?? 'all';
  const activityFilter = (urlState.filters.activity ?? 'all') as
    'all' | ActivityType;
  const interactionFilter = (urlState.filters.interaction ?? 'all') as
    'all' | InteractionStatus;
  const statusFilter = (urlState.filters.assessment ?? 'all') as
    'all' | AssessmentStatus;
  const fromDate = urlState.filters.fromDate ?? '';
  const toDate = urlState.filters.toDate ?? '';
  const page = urlState.page;
  const pageSize = urlState.pageSize;
  const setPage = urlState.setPage;
  const [studentOptions, setStudentOptions] = React.useState<Profile[]>([]);
  const [scenarioOptions, setScenarioOptions] = React.useState<
    Array<{ value: string; label: string }>
  >([]);

  const [units, setUnits] = React.useState<UnitManagement[]>([]);
  const [isExporting, setIsExporting] = React.useState(false);
  const csvNoteId = React.useId();

  React.useEffect(() => {
    let cancelled = false;
    async function loadUnitsOnce() {
      try {
        const all: UnitManagement[] = [];
        let unitPage = 1;
        let total = 0;
        for (;;) {
          const res = await m02Client.listUnits({
            page: unitPage,
            pageSize: 100,
            sort: 'title',
            direction: 'asc',
          });
          all.push(...res.items);
          total = Number(res.pagination.total);
          if (all.length >= total || res.items.length === 0) break;
          unitPage += 1;
        }
        if (!cancelled) setUnits(all);
      } catch {
        // Unit dropdown stays empty if unit listing fails; table still loads.
      }
    }
    async function loadStudentsOnce() {
      try {
        const all: Profile[] = [];
        let userPage = 1;
        let total = 0;
        for (;;) {
          const res = await identityClient.listUsers({
            page: userPage,
            pageSize: 100,
            role: 'student',
            sort: 'name',
            direction: 'asc',
          });
          all.push(...res.items);
          total = Number(res.pagination.total);
          if (all.length >= total || res.items.length === 0) break;
          userPage += 1;
        }
        if (!cancelled) setStudentOptions(all);
      } catch {
        // The Student filter remains usable with All when options fail.
      }
    }
    void loadUnitsOnce();
    void loadStudentsOnce();
    return () => {
      cancelled = true;
    };
  }, []);

  React.useEffect(() => {
    if (unitFilter === 'all') return;
    let cancelled = false;
    async function loadScenarios() {
      try {
        const all: Array<{ value: string; label: string }> = [];
        let scenarioPage = 1;
        let total = 0;
        for (;;) {
          const res = await m02Client.listScenarios(unitFilter, {
            page: scenarioPage,
            pageSize: 100,
            sort: 'title',
            direction: 'asc',
          });
          for (const item of res.items) {
            const title =
              item.published?.content.title ?? item.draft?.content.title;
            all.push({ value: item.slug, label: title ?? item.slug });
          }
          total = Number(res.pagination.total);
          if (all.length >= total || res.items.length === 0) break;
          scenarioPage += 1;
        }
        if (!cancelled) setScenarioOptions(all);
      } catch {
        if (!cancelled) setScenarioOptions([]);
      }
    }
    void loadScenarios();
    return () => {
      cancelled = true;
    };
  }, [unitFilter]);

  const resultQuery = React.useMemo(
    () => ({
      unitSlug: unitFilter === 'all' ? undefined : unitFilter,
      scenarioSlug: scenarioFilter === 'all' ? undefined : scenarioFilter,
      activityType: activityFilter === 'all' ? undefined : activityFilter,
      interactionStatus:
        interactionFilter === 'all' ? undefined : interactionFilter,
      assessmentStatus: statusFilter === 'all' ? undefined : statusFilter,
      studentSlug: studentFilter === 'all' ? undefined : studentFilter,
      from: utcStartOfDate(fromDate),
      to: utcExclusiveEndOfDate(toDate),
      search: search || undefined,
    }),
    [
      activityFilter,
      fromDate,
      interactionFilter,
      scenarioFilter,
      search,
      statusFilter,
      studentFilter,
      toDate,
      unitFilter,
    ],
  );

  const listParams = React.useMemo(
    () => ({
      page,
      pageSize,
      sort: (urlState.sorting.sort ?? 'createdAt') as
        'createdAt' | 'updatedAt' | 'studentName' | 'activityType',
      direction: urlState.sorting.direction ?? 'desc',
      ...resultQuery,
    }),
    [
      page,
      pageSize,
      urlState.sorting.sort,
      urlState.sorting.direction,
      resultQuery,
    ],
  );
  const resultsQuery = useQuery({
    queryKey: keys.lecturerResults(profile.slug, listParams),
    queryFn: ({ signal }) =>
      m06Client.listResults(listParams, { signal }),
    meta: { ttl: 'lecturerManagement' as const },
    staleTime: CACHE_TTL_MS.lecturerManagement,
  });
  const statsQuery = useQuery({
    queryKey: keys.lecturerPilotStatistics(profile.slug),
    queryFn: ({ signal }) => m06Client.getPilotStatistics({ signal }),
    meta: { ttl: 'lecturerManagement' as const },
    staleTime: CACHE_TTL_MS.lecturerManagement,
  });
  const resultPage = resultsQuery.data ?? null;
  const pilotStats = statsQuery.data ?? null;
  const loadState: 'loading' | 'ready' | 'error' = resultsQuery.isError
    ? 'error'
    : resultsQuery.isPending
      ? 'loading'
      : 'ready';

  const rows = resultPage?.items ?? [];

  const resetFilters = () => {
    urlState.reset();
  };

  const hasActiveFilters =
    urlState.hasActiveFilters || fromDate.length > 0 || toDate.length > 0;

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
        label: copy.results.matchingResultsLabel,
        value: Number(resultPage?.pagination.total ?? '0'),
        tone: 'muted',
        helperText:
          locale === 'id' ? 'Sesuai filter aktif' : 'Current filter query',
      },
      {
        label: copy.results.allTimeScoredLabel('Meet the Guest'),
        value: conv ? Number(conv.scoredSessionCount) : null,
        emptyValueLabel: copy.common.unavailableLabel,
        tone: 'conversation',
        helperText:
          locale === 'id' ? 'Total keseluruhan' : 'All-time pilot total',
      },
      {
        label: copy.results.allTimeScoredLabel('Catch the Point'),
        value: act ? Number(act.scoredSessionCount) : null,
        emptyValueLabel: copy.common.unavailableLabel,
        tone: 'ai-activity',
        helperText:
          locale === 'id' ? 'Total keseluruhan' : 'All-time pilot total',
      },
      {
        label: copy.results.allTimeScoredLabel('Language Boost'),
        value: voc ? Number(voc.scoredSessionCount) : null,
        emptyValueLabel: copy.common.unavailableLabel,
        tone: 'vocab-focus',
        helperText:
          locale === 'id' ? 'Total keseluruhan' : 'All-time pilot total',
      },
    ];
  }, [
    copy.common.unavailableLabel,
    copy.results,
    locale,
    pilotStats,
    resultPage,
  ]);

  const handleExportCsv = async () => {
    setIsExporting(true);
    try {
      const { csv, filename } = await m06Client.exportResultsCsv({
        ...resultQuery,
      });
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = filename;
      anchor.click();
      URL.revokeObjectURL(url);
      toast.success(copy.results.csvExportSuccessTitle, {
        description: copy.results.csvExportSuccessMessage,
      });
    } catch (err) {
      if (
        err instanceof ApiProblemError &&
        err.code === 'EXPORT_POLICY_REQUIRED'
      ) {
        toast.warning(copy.results.csvExportTitle, {
          description: copy.results.csvExportPolicyPendingMessage,
        });
      } else if (
        err instanceof ApiProblemError &&
        err.code === 'PAYLOAD_TOO_LARGE'
      ) {
        toast.warning(copy.results.csvExportTitle, {
          description: copy.results.csvExportSizeLimitMessage,
        });
      } else if (
        err instanceof ApiProblemError &&
        err.code === 'VALIDATION_FAILED'
      ) {
        toast.error(copy.results.csvExportErrorTitle, {
          description: copy.results.csvExportInvalidFilterMessage,
        });
      } else {
        toast.error(copy.results.csvExportErrorTitle, {
          description: copy.results.csvExportErrorFallback,
        });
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
      enableSorting: true,
      sortKey: 'studentName',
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
      enableSorting: true,
      sortKey: 'activityType',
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
            ? (formatResultScore(row.session.finalScore) ??
              row.session.finalScore)
            : copy.common.noScoreRecorded}
        </span>
      ),
    },
    {
      id: 'createdAt',
      header: copy.results.columns.createdAt,
      enableSorting: true,
      sortKey: 'createdAt',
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
      hideable: false,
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
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
  React.useEffect(() => {
    if (loadState === 'ready' && page > totalPages) {
      setPage(totalPages);
    }
  }, [loadState, page, totalPages, setPage]);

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
          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto sm:justify-end">
            <Badge variant="neutral">{copy.results.csvUnavailableBadge}</Badge>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="flex-1 sm:flex-initial"
              disabled={isExporting}
              aria-describedby={csvNoteId}
              onClick={() => void handleExportCsv()}
            >
              <Download className="size-4" aria-hidden="true" />
              <span>{copy.results.csvExportButton}</span>
            </Button>
          </div>
        }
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
        <div className="space-y-4">
          <p
            id={csvNoteId}
            className="text-xs leading-relaxed text-muted-foreground"
          >
            {copy.results.csvExportDescription}
          </p>
          <DataTable
            columns={columns}
            rows={rows}
            getRowKey={(row) => row.session.status.sessionSlug}
            caption={copy.results.tableCaption}
            state={loadState}
            mobileLayout="cards"
            locale={locale}
            preferences={{ tableId: 'lecturer-results' }}
            sorting={{
              sort: urlState.sorting.sort,
              direction: urlState.sorting.direction,
              defaultSort: RESULTS_DEFAULT_SORT,
              onChange: urlState.setSorting,
            }}
            pagination={{
              mode: 'server',
              page,
              pageSize,
              totalItems: totalCount,
              onPageChange: urlState.setPage,
              onPageSizeChange: urlState.setPageSize,
            }}
            toolbar={{
              variant: 'embedded',
              search: {
                value: urlState.searchInput,
                onChange: urlState.setSearchInput,
                placeholder: copy.results.searchPlaceholder,
              },
              filters: [
                {
                  id: 'results-student',
                  label: copy.results.studentFilterLabel,
                  value: studentFilter,
                  options: [
                    { value: 'all', label: copy.results.allOption },
                    ...studentOptions.map((student) => ({
                      value: student.slug,
                      label: student.name,
                    })),
                  ],
                  onChange: (value) => urlState.setFilter('student', value),
                },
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
                    urlState.setFilters({ unit: value, scenario: 'all' });
                    setScenarioOptions([]);
                  },
                },
                {
                  id: 'results-scenario',
                  label: copy.results.scenarioFilterLabel,
                  value: scenarioFilter,
                  options: [
                    { value: 'all', label: copy.results.allOption },
                    ...(unitFilter === 'all' ? [] : scenarioOptions),
                  ],
                  onChange: (value) => urlState.setFilter('scenario', value),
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
                  onChange: (value) => urlState.setFilter('activity', value),
                },
                {
                  id: 'results-interaction',
                  label: copy.results.interactionFilterLabel,
                  value: interactionFilter,
                  options: [
                    { value: 'all', label: copy.results.allOption },
                    ...(
                      Object.entries(copy.results.interactionStatuses) as Array<
                        [InteractionStatus, string]
                      >
                    ).map(([value, label]) => ({ value, label })),
                  ],
                  onChange: (value) => urlState.setFilter('interaction', value),
                },
                {
                  id: 'results-assessment',
                  label: copy.results.assessmentFilterLabel,
                  value: statusFilter,
                  options: [
                    { value: 'all', label: copy.results.allOption },
                    ...(
                      Object.entries(copy.results.assessmentStatuses) as Array<
                        [AssessmentStatus, string]
                      >
                    ).map(([value, label]) => ({ value, label })),
                  ],
                  onChange: (value) => urlState.setFilter('assessment', value),
                },
              ],
              hasActiveFilters,
              onReset: resetFilters,
              extraFilters: (
                <>
                  <div className="min-w-0">
                    <Label
                      htmlFor="results-date-from"
                      className="mb-1.5 block text-sm leading-5 font-medium"
                    >
                      {copy.results.dateFromLabel}
                    </Label>
                    <Input
                      id="results-date-from"
                      type="date"
                      className="sm:min-h-9 sm:py-1"
                      value={fromDate}
                      onChange={(event) =>
                        urlState.setFilter('fromDate', event.target.value)
                      }
                    />
                  </div>
                  <div className="min-w-0">
                    <Label
                      htmlFor="results-date-to"
                      className="mb-1.5 block text-sm leading-5 font-medium"
                    >
                      {copy.results.dateToLabel}
                    </Label>
                    <Input
                      id="results-date-to"
                      type="date"
                      className="sm:min-h-9 sm:py-1"
                      value={toDate}
                      onChange={(event) =>
                        urlState.setFilter('toDate', event.target.value)
                      }
                    />
                  </div>
                </>
              ),
              helperText: <p>{copy.results.dateRangeNote}</p>,
            }}
            loadingState={<LoadingState label={copy.results.loadingLabel} />}
            errorState={
              <ErrorState
                title={copy.common.errorPrefix}
                description={copy.results.emptyDescription}
                onRetry={() => {
                  void resultsQuery.refetch();
                  void statsQuery.refetch();
                }}
              />
            }
            emptyState={
              <EmptyState
                title={copy.results.emptyTitle}
                description={copy.results.emptyDescription}
              />
            }
            noResultsState={
              <EmptyState
                title={copy.results.emptyTitle}
                description={copy.results.emptyDescription}
                action={
                  <Button
                    type="button"
                    variant="outline"
                    onClick={resetFilters}
                  >
                    {copy.results.resetFiltersLabel}
                  </Button>
                }
              />
            }
          />
        </div>
      </SectionCard>
    </div>
  );
}
