'use client';

import { cn } from '@/lib/ui/cn';
import { cardVariants } from '@/components/ui/card';
import * as React from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  Award,
  ChevronRight,
  Clock,
  ListChecks,
} from 'lucide-react';
import type { HistoryPage, SessionSummary } from '@/contracts/dto';
import { getUiCopy } from '@/lib/ui/i18n';
import { localeHref } from '@/features/application/locale';
import { useProtectedSession } from '@/features/application/protected-dashboard';
import { Skeleton } from '@/components/ui/state-feedback';
import {
  m03Client,
  type HistoryQueryParams,
} from '@/features/conversation/api-client';
import {
  DataTable,
  EmptyState,
  ErrorState,
  MetricGrid,
  PageHeader,
  RowActionLink,
  SectionHeader,
  StatusBadge,
  useDataTableUrlState,
  type DataTableColumn,
} from '@/components/patterns';
import { m02Client } from '@/features/learning-content/api-client';
import { useQuery } from '@tanstack/react-query';
import { CACHE_TTL_MS } from '@/lib/query/query-client';
import { keys, type HistoryFilters } from '@/lib/query/keys';
import { ActivityBadge } from '@/components/patterns/activity-badge';
import { formatResultScore } from '@/components/patterns/result-detail-helpers';
import { Button } from '@/components/ui/button';
import { HistoryOutcomeChart } from './history-outcome-chart';
import { getStudentUiCopy } from './student-copy';
import {
  assessmentStatusBadgeKind,
  formatRelativeTimestamp,
  formatStudentDateTime,
  interactionStatusBadgeKind,
} from './student-helpers';

const PAGE_LIMIT = 10;

function HistoryTableSkeleton({ label }: { label: string }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(cardVariants({ variant: 'default' }), 'overflow-hidden')}
    >
      <span className="sr-only">{label}</span>
      <div className="hidden border-b border-border bg-muted/40 px-4 py-3 sm:block">
        <div className="flex gap-6">
          {[18, 30, 16, 14, 12].map((width, index) => (
            <Skeleton
              key={index}
              className="h-3"
              style={{ width: `${width}%` }}
            />
          ))}
        </div>
      </div>
      <div className="divide-y divide-border">
        {Array.from({ length: 5 }).map((_, rowIndex) => (
          <div key={rowIndex} className="space-y-2 px-4 py-4 sm:py-3.5">
            <div className="flex items-center gap-3">
              <Skeleton className="h-4 w-16" />
              <Skeleton className="h-4 flex-1 sm:max-w-64" />
              <Skeleton className="ml-auto hidden h-4 w-14 sm:block" />
            </div>
            <div className="flex items-center gap-3">
              <Skeleton className="h-3 w-28" />
              <Skeleton className="ml-auto h-3 w-10" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

interface HistoryRow {
  routeSlug: string;
  summary: SessionSummary;
}

function buildApiFilters(
  activityFilter: string,
  statusFilter: string,
  unitFilter: string,
  search: string,
): HistoryQueryParams {
  const params: HistoryQueryParams = { limit: PAGE_LIMIT };
  if (
    activityFilter === 'conversation' ||
    activityFilter === 'activity' ||
    activityFilter === 'vocab_focus'
  ) {
    params.activityType = activityFilter;
  }
  if (unitFilter !== 'all') params.unitSlug = unitFilter;
  if (search.trim()) params.search = search.trim();
  switch (statusFilter) {
    case 'completed':
      params.assessmentStatus = 'completed';
      break;
    case 'pending':
      params.assessmentStatus = 'pending';
      break;
    case 'withheld':
      params.assessmentStatus = 'withheld';
      break;
    case 'failed':
      params.interactionStatus = 'failed';
      break;
    case 'cancelled':
      params.interactionStatus = 'cancelled';
      break;
  }
  return params;
}

export function HistoryList({
  initialPage,
}: {
  initialPage?: HistoryPage | null;
}) {
  const { locale } = useProtectedSession();
  const copy = getStudentUiCopy(locale);
  const uiCopy = getUiCopy(locale);

  const urlState = useDataTableUrlState({
    namespace: 'history',
    filterDefaults: { activity: 'all', status: 'all', unit: 'all' },
  });
  const search = urlState.search;
  const activityFilter = urlState.filters.activity ?? 'all';
  const statusFilter = urlState.filters.status ?? 'all';
  const unitFilter = urlState.filters.unit ?? 'all';
  const hasActiveFilters = urlState.hasActiveFilters;

  const { profile } = useProtectedSession();
  const [appendedItems, setAppendedItems] = React.useState<SessionSummary[]>(
    [],
  );
  const [appendedCursor, setAppendedCursor] = React.useState<{
    nextCursor: string | null;
    hasMore: boolean;
  }>({
    nextCursor: initialPage?.pagination.nextCursor ?? null,
    hasMore: initialPage?.pagination.hasMore ?? false,
  });
  const [loadingMore, setLoadingMore] = React.useState(false);
  const [loadMoreError, setLoadMoreError] = React.useState<string | null>(null);
  const unitOptionsQuery = useQuery({
    queryKey: ['iserve', 'resource', 'lookup:student-units'],
    queryFn: async ({ signal }) => {
      const all: Array<{ value: string; label: string }> = [];
      let pageNo = 1;
      let total = 0;
      for (;;) {
        const res = await m02Client.listPublicUnits(
          {
            page: pageNo,
            pageSize: 100,
            sort: 'title',
            direction: 'asc',
          },
          { signal },
        );
        for (const item of res.items) {
          all.push({ value: item.slug, label: item.title });
        }
        total = Number(res.pagination.total);
        if (all.length >= total || res.items.length === 0) break;
        pageNo += 1;
      }
      return all;
    },
    staleTime: CACHE_TTL_MS.publishedContent,
  });
  const unitOptions = React.useMemo<Array<{ value: string; label: string }>>(
    () =>
      unitOptionsQuery.data
        ? [
            { value: 'all', label: copy.history.allOption },
            ...unitOptionsQuery.data,
          ]
        : [{ value: 'all', label: copy.history.allOption }],
    [unitOptionsQuery.data, copy.history.allOption],
  );
  const historyFilters: HistoryFilters = {
    search,
    activityFilter,
    statusFilter,
    unitFilter,
  };
  const historyQuery = useQuery({
    queryKey: keys.studentHistory(profile.slug, historyFilters),
    queryFn: ({ signal }) =>
      m03Client.listHistory(
        buildApiFilters(activityFilter, statusFilter, unitFilter, search),
        { signal },
      ),
    enabled: profile.role === 'student',
    staleTime: CACHE_TTL_MS.studentHistory,
    retry: false,
  });
  const historyPage = historyQuery.data ?? initialPage ?? null;
  const nextCursor = appendedCursor.nextCursor ?? historyPage?.pagination.nextCursor ?? null;
  const hasMore =
    appendedCursor.nextCursor !== null
      ? appendedCursor.hasMore
      : (historyPage?.pagination.hasMore ?? false);
  const items = React.useMemo<SessionSummary[]>(() => {
    if (appendedItems.length === 0) return historyPage?.items ?? [];
    const seen = new Set(
      (historyPage?.items ?? []).map((item) => item.status.sessionSlug),
    );
    return [
      ...(historyPage?.items ?? []),
      ...appendedItems.filter(
        (item) => !seen.has(item.status.sessionSlug),
      ),
    ];
  }, [appendedItems, historyPage]);
  const summary = {
    total: historyPage?.summary?.total ?? items.length,
    scored: historyPage?.summary?.scored ?? 0,
    pendingOrWithheld: historyPage?.summary?.pendingOrWithheld ?? 0,
    failedOrCancelled: historyPage?.summary?.failedOrCancelled ?? 0,
  };
  const loadState: 'loading' | 'ready' | 'error' = historyQuery.isError
    ? 'error'
    : historyPage
      ? 'ready'
      : 'loading';
  const handleLoadMore = async () => {
    if (!nextCursor || loadingMore) return;
    setLoadingMore(true);
    setLoadMoreError(null);
    try {
      const page = await m03Client.listHistory({
        ...buildApiFilters(activityFilter, statusFilter, unitFilter, search),
        cursor: nextCursor,
      });
      setAppendedItems((prev) => {
        const seen = new Set(
          [...items, ...prev].map((item) => item.status.sessionSlug),
        );
        const fresh = page.items.filter(
          (item) => !seen.has(item.status.sessionSlug),
        );
        return [...prev, ...fresh];
      });
      setAppendedCursor({
        nextCursor: page.pagination.nextCursor,
        hasMore: page.pagination.hasMore,
      });
    } catch {
      setLoadMoreError(
        locale === 'id'
          ? 'Gagal memuat halaman berikutnya.'
          : 'Unable to load the next page.',
      );
    } finally {
      setLoadingMore(false);
    }
  };

  const mergedUnitOptions = React.useMemo(() => {
    if (unitOptions.length > 1) return unitOptions;
    const seen = new Map<string, string>();
    for (const item of items) {
      if (!seen.has(item.unitSlug)) seen.set(item.unitSlug, item.unitTitle);
    }
    return [
      { value: 'all', label: copy.history.allOption },
      ...Array.from(seen.entries()).map(([value, label]) => ({ value, label })),
    ];
  }, [copy.history.allOption, items, unitOptions]);

  const rows = React.useMemo<HistoryRow[]>(
    () =>
      items.map((item) => ({
        routeSlug: item.status.sessionSlug,
        summary: item,
      })),
    [items],
  );

  const resetFilters = () => {
    urlState.reset();
  };

  const columns: DataTableColumn<HistoryRow>[] = [
    {
      id: 'activity',
      header: copy.history.columns.activity,
      cell: (row) => (
        <ActivityBadge activityType={row.summary.status.activityType}>
          {copy.common.activityNames[row.summary.status.activityType]}
        </ActivityBadge>
      ),
    },
    {
      id: 'scenario',
      header: copy.history.columns.scenario,
      isRowHeader: true,
      cell: (row) => (
        <div className="min-w-0 space-y-1 py-0.5">
          <p className="font-semibold leading-snug text-foreground">
            <Link
              href={localeHref(`/app/history/${row.routeSlug}`, locale)}
              className="inline-flex items-center gap-1 rounded-sm underline-offset-4 transition-colors after:absolute after:inset-0 after:rounded-[inherit] hover:underline focus-visible:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              {row.summary.scenarioTitle}
              <ChevronRight
                className="size-3.5 shrink-0 text-muted-foreground opacity-0 transition-[opacity,transform] duration-150 group-hover:translate-x-0.5 group-hover:opacity-100 motion-reduce:transition-none"
                aria-hidden="true"
              />
            </Link>
          </p>
          <p className="text-xs leading-relaxed text-muted-foreground">
            {row.summary.unitTitle}
          </p>
        </div>
      ),
    },
    {
      id: 'date',
      header: copy.history.columns.date,
      cell: (row) => {
        const absolute = formatStudentDateTime(
          row.summary.status.createdAt,
          locale,
        );
        const relative = formatRelativeTimestamp(
          row.summary.status.createdAt,
          locale,
        );
        return (
          <span
            className="whitespace-nowrap text-xs text-muted-foreground"
            title={relative ? absolute : undefined}
          >
            {relative ?? absolute}
          </span>
        );
      },
    },
    {
      id: 'interaction',
      header: copy.history.columns.interaction,
      cell: (row) => (
        <StatusBadge
          status={interactionStatusBadgeKind(
            row.summary.status.interactionStatus,
          )}
          label={
            copy.common.interactionStatuses[
              row.summary.status.interactionStatus
            ]
          }
          locale={locale}
        />
      ),
    },
    {
      id: 'assessment',
      header: copy.history.columns.assessment,
      cell: (row) => (
        <StatusBadge
          status={assessmentStatusBadgeKind(
            row.summary.status.assessmentStatus,
          )}
          label={
            row.summary.status.assessmentStatus
              ? copy.common.assessmentStatuses[
                  row.summary.status.assessmentStatus
                ]
              : copy.common.noScore
          }
          locale={locale}
        />
      ),
    },
    {
      id: 'score',
      header: copy.history.columns.score,
      align: 'right',
      cell: (row) => {
        const score =
          row.summary.finalScore === null
            ? null
            : Number(row.summary.finalScore);
        return score !== null && Number.isFinite(score) ? (
          <span className="block text-base font-semibold tabular-nums text-primary">
            {formatResultScore(row.summary.finalScore) ??
              row.summary.finalScore}
          </span>
        ) : (
          <span
            aria-label={copy.common.noScore}
            title={copy.common.noScore}
            className="text-sm font-medium text-muted-foreground"
          >
            -
          </span>
        );
      },
    },
    {
      id: 'action',
      header: copy.history.columns.action,
      align: 'right',
      cell: (row) => (
        <div className="flex justify-end">
          <RowActionLink
            href={localeHref(`/app/history/${row.routeSlug}`, locale)}
            label={copy.common.viewResult}
            visibleLabel={copy.history.viewAction}
            className="relative z-10"
          />
        </div>
      ),
    },
  ];

  const renderMobileRow = (row: HistoryRow) => {
    const { summary } = row;
    const score =
      summary.finalScore === null ? null : Number(summary.finalScore);
    const absoluteDate = formatStudentDateTime(
      summary.status.createdAt,
      locale,
    );
    const relativeDate = formatRelativeTimestamp(
      summary.status.createdAt,
      locale,
    );
    const hasScore = score !== null && Number.isFinite(score);
    const detailHref = localeHref(`/app/history/${row.routeSlug}`, locale);
    return (
      <Link
        href={detailHref}
        className={cn(
          cardVariants(),
          'block p-3.5 transition-colors duration-150 hover:bg-muted/20 active:bg-muted/30 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring motion-reduce:transition-none',
        )}
      >
        <div className="flex items-center justify-between gap-2">
          <ActivityBadge activityType={summary.status.activityType}>
            {copy.common.activityNames[summary.status.activityType]}
          </ActivityBadge>
          <span
            className="flex shrink-0 items-center gap-1 text-xs text-muted-foreground"
            title={relativeDate ? absoluteDate : undefined}
          >
            <span className="sr-only">{copy.history.columns.date}: </span>
            <span>{relativeDate ?? absoluteDate}</span>
            <ChevronRight className="size-3.5" aria-hidden="true" />
          </span>
        </div>

        <div className="mt-2.5 flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <h3 className="line-clamp-2 text-sm font-semibold leading-snug text-foreground">
              {summary.scenarioTitle}
            </h3>
            <p className="mt-0.5 truncate text-xs text-muted-foreground">
              {summary.unitTitle}
            </p>
          </div>
          {hasScore ? (
            <div className="shrink-0 text-right">
              <span className="sr-only">{copy.history.columns.score}: </span>
              <p className="text-base font-semibold leading-none tabular-nums text-primary">
                {formatResultScore(summary.finalScore) ?? summary.finalScore}
              </p>
            </div>
          ) : (
            <span className="sr-only">
              {copy.history.columns.score}: {copy.common.noScore}
            </span>
          )}
        </div>

        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
          <StatusBadge
            status={interactionStatusBadgeKind(
              summary.status.interactionStatus,
            )}
            label={
              copy.common.interactionStatuses[summary.status.interactionStatus]
            }
            locale={locale}
          />
          <StatusBadge
            status={assessmentStatusBadgeKind(summary.status.assessmentStatus)}
            label={
              summary.status.assessmentStatus
                ? copy.common.assessmentStatuses[
                    summary.status.assessmentStatus
                  ]
                : copy.common.noScore
            }
            locale={locale}
          />
        </div>
      </Link>
    );
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={copy.history.title}
        description={copy.history.description}
        breadcrumbs={[
          { label: copy.nav.home, href: localeHref('/app', locale) },
          { label: copy.nav.history },
        ]}
      />

      <section aria-labelledby="history-breakdown-title" className="space-y-3">
        <SectionHeader
          id="history-breakdown-title"
          title={copy.history.summaryTitle}
          description={copy.history.summaryDescription}
        />
        <MetricGrid
          columns={4}
          ariaLabel={copy.history.summaryTitle}
          className="grid-cols-2 xl:grid-cols-4"
          items={[
            {
              label: copy.history.totalLabel,
              value: summary.total,
              tone: 'primary',
              icon: <ListChecks className="size-4" />,
            },
            {
              label: copy.history.scoredLabel,
              value: summary.scored,
              tone: 'success',
              icon: <Award className="size-4" />,
            },
            {
              label: copy.history.pendingLabel,
              value: summary.pendingOrWithheld,
              tone: 'warning',
              icon: <Clock className="size-4" />,
            },
            {
              label: copy.history.failedOrCancelledLabel,
              value: summary.failedOrCancelled,
              tone: 'muted',
              icon: <AlertTriangle className="size-4" />,
            },
          ]}
        />
        <HistoryOutcomeChart
          total={summary.total}
          scored={summary.scored}
          pendingOrWithheld={summary.pendingOrWithheld}
          failedOrCancelled={summary.failedOrCancelled}
          title={copy.history.compositionTitle}
          ariaLabel={copy.history.compositionAriaLabel}
          labels={{
            scored: copy.history.scoredLabel,
            pendingOrWithheld: copy.history.pendingLabel,
            failedOrCancelled: copy.history.failedOrCancelledLabel,
            inProgress: copy.history.inProgressLabel,
          }}
        />
        <p className="text-xs leading-relaxed text-muted-foreground">
          {copy.common.noCombinedScore}
        </p>
      </section>

      <DataTable
        columns={columns}
        rows={rows}
        getRowKey={(row) => row.routeSlug}
        getRowClassName={() =>
          'group relative transition-colors duration-150 motion-reduce:transition-none'
        }
        caption={copy.history.tableCaption}
        state={loadState}
        mobileLayout="cards"
        mobileRender={renderMobileRow}
        locale={locale}
        preferences={{ tableId: 'student-history' }}
        pagination={{
          mode: 'cursor',
          hasMore,
          onLoadMore: () => void handleLoadMore(),
          loadingMore,
          error: loadMoreError,
          onRetry: () => void handleLoadMore(),
        }}
        toolbar={{
          mobileCollapsible: true,
          className:
            'bg-card/95 lg:sticky lg:top-16 lg:z-20 lg:backdrop-blur-sm',
          search: {
            value: urlState.searchInput,
            onChange: urlState.setSearchInput,
            label: copy.history.searchLabel,
            placeholder: copy.history.searchPlaceholder,
          },
          filters: [
            {
              id: 'history-activity',
              label: copy.history.activityFilterLabel,
              value: activityFilter,
              onChange: (value) => urlState.setFilter('activity', value),
              options: [
                { value: 'all', label: copy.history.allOption },
                {
                  value: 'conversation',
                  label: copy.common.activityNames.conversation,
                },
                {
                  value: 'activity',
                  label: copy.common.activityNames.activity,
                },
                {
                  value: 'vocab_focus',
                  label: copy.common.activityNames.vocab_focus,
                },
              ],
            },
            {
              id: 'history-status',
              label: copy.history.statusFilterLabel,
              value: statusFilter,
              onChange: (value) => urlState.setFilter('status', value),
              options: [
                { value: 'all', label: copy.history.statusOptions.all },
                {
                  value: 'completed',
                  label: copy.history.statusOptions.completed,
                },
                {
                  value: 'pending',
                  label: copy.history.statusOptions.pending,
                },
                {
                  value: 'withheld',
                  label: copy.history.statusOptions.withheld,
                },
                {
                  value: 'failed',
                  label: copy.history.statusOptions.failed,
                },
                {
                  value: 'cancelled',
                  label: copy.history.statusOptions.cancelled,
                },
              ],
            },
            {
              id: 'history-unit',
              label: copy.history.unitFilterLabel,
              value: unitFilter,
              onChange: (value) => urlState.setFilter('unit', value),
              options: mergedUnitOptions,
            },
          ],
          onReset: resetFilters,
          hasActiveFilters,
        }}
        loadingState={
          <HistoryTableSkeleton label={copy.learning.loadingLabel} />
        }
        errorState={
          <ErrorState
            title={copy.learning.errorTitle}
            description={copy.learning.errorDescription}
            onRetry={() => void historyQuery.refetch()}
          />
        }
        emptyState={
          <EmptyState
            title={copy.history.emptyTitle}
            description={copy.history.emptyNoSessionsDescription}
            action={
              <Button asChild variant="secondary" size="sm" className="min-h-11 sm:min-h-11">
                <Link href={localeHref('/app/learning', locale)}>
                  {copy.history.browseUnitsAction}
                </Link>
              </Button>
            }
          />
        }
        noResultsState={
          <EmptyState
            title={copy.history.emptyTitle}
            description={copy.history.emptyFilteredDescription}
            action={
              <Button
                type="button"
                variant="outline"
                className="min-h-11 sm:min-h-11"
                onClick={resetFilters}
              >
                {uiCopy.patterns.filterBar.reset}
              </Button>
            }
          />
        }
      />
    </div>
  );
}
