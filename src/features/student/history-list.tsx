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

/**
 * Decorative score gauge. The academic score scale is not ratified, so the bar
 * is normalised against the highest visible score in the current list instead
 * of a hardcoded maximum. The numeric value stays authoritative and the bar is
 * hidden from assistive technology.
 */
function ScoreMeter({
  score,
  max,
  className,
}: {
  score: number;
  max: number;
  className?: string;
}) {
  if (!(max > 0) || !Number.isFinite(score)) return null;
  const ratio = Math.min(1, Math.max(0, score / max));
  return (
    <span
      aria-hidden="true"
      className={cn(
        'block h-1.5 w-full overflow-hidden rounded-full bg-muted',
        className,
      )}
    >
      <span
        className="block h-full rounded-full bg-primary transition-[width] duration-300 motion-reduce:transition-none"
        style={{ width: `${Math.max(6, Math.round(ratio * 100))}%` }}
      />
    </span>
  );
}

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

  const [items, setItems] = React.useState<SessionSummary[]>(
    initialPage?.items ?? [],
  );
  const [nextCursor, setNextCursor] = React.useState<string | null>(
    initialPage?.pagination.nextCursor ?? null,
  );
  const [hasMore, setHasMore] = React.useState<boolean>(
    initialPage?.pagination.hasMore ?? false,
  );
  const [summary, setSummary] = React.useState({
    total: initialPage?.summary?.total ?? initialPage?.items.length ?? 0,
    scored: initialPage?.summary?.scored ?? 0,
    pendingOrWithheld: initialPage?.summary?.pendingOrWithheld ?? 0,
    failedOrCancelled: initialPage?.summary?.failedOrCancelled ?? 0,
  });
  const [loadState, setLoadState] = React.useState<
    'loading' | 'ready' | 'error'
  >(initialPage !== undefined ? 'ready' : 'loading');
  const [loadingMore, setLoadingMore] = React.useState(false);
  const [loadMoreError, setLoadMoreError] = React.useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = React.useState(0);
  const [unitOptions, setUnitOptions] = React.useState<
    Array<{ value: string; label: string }>
  >([{ value: 'all', label: copy.history.allOption }]);

  React.useEffect(() => {
    let cancelled = false;
    async function loadUnits() {
      try {
        const all: Array<{ value: string; label: string }> = [];
        let pageNo = 1;
        let total = 0;
        for (;;) {
          const res = await m02Client.listPublicUnits({
            page: pageNo,
            pageSize: 100,
            sort: 'title',
            direction: 'asc',
          });
          for (const item of res.items) {
            all.push({ value: item.slug, label: item.title });
          }
          total = Number(res.pagination.total);
          if (all.length >= total || res.items.length === 0) break;
          pageNo += 1;
        }
        if (!cancelled) {
          setUnitOptions([
            { value: 'all', label: copy.history.allOption },
            ...all,
          ]);
        }
      } catch {
        // Keep the loaded-page fallback options below.
      }
    }
    void loadUnits();
    return () => {
      cancelled = true;
    };
  }, [copy.history.allOption]);

  const queryKey = `${search}:${activityFilter}:${statusFilter}:${unitFilter}:${reloadNonce}`;

  React.useEffect(() => {
    if (initialPage !== undefined && queryKey === ':all:all:all:0') {
      return;
    }

    let cancelled = false;
    async function loadFirstPage() {
      setLoadState('loading');
      setLoadMoreError(null);
      try {
        const page = await m03Client.listHistory(
          buildApiFilters(activityFilter, statusFilter, unitFilter, search),
        );
        if (cancelled) return;
        setItems(page.items);
        setNextCursor(page.pagination.nextCursor);
        setHasMore(page.pagination.hasMore);
        if (page.summary) setSummary(page.summary);
        setLoadState('ready');
      } catch {
        if (cancelled) return;
        setLoadState('error');
      }
    }

    void loadFirstPage();
    return () => {
      cancelled = true;
    };
  }, [
    activityFilter,
    statusFilter,
    unitFilter,
    search,
    reloadNonce,
    initialPage,
    queryKey,
  ]);

  const handleLoadMore = async () => {
    if (!nextCursor || loadingMore) return;
    setLoadingMore(true);
    setLoadMoreError(null);
    try {
      const page = await m03Client.listHistory({
        ...buildApiFilters(activityFilter, statusFilter, unitFilter, search),
        cursor: nextCursor,
      });
      setItems((prev) => {
        const seen = new Set(prev.map((item) => item.status.sessionSlug));
        const fresh = page.items.filter(
          (item) => !seen.has(item.status.sessionSlug),
        );
        return [...prev, ...fresh];
      });
      setNextCursor(page.pagination.nextCursor);
      setHasMore(page.pagination.hasMore);
      if (page.summary) setSummary(page.summary);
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

  const scoreScaleMax = React.useMemo(() => {
    let max = 0;
    for (const item of items) {
      const parsed = item.finalScore === null ? NaN : Number(item.finalScore);
      if (Number.isFinite(parsed) && parsed > max) {
        max = parsed;
      }
    }
    return max;
  }, [items]);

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
          <div className="ml-auto w-full max-w-28 space-y-1.5">
            <span className="block text-base font-semibold tabular-nums text-foreground">
              {formatResultScore(row.summary.finalScore) ??
                row.summary.finalScore}
            </span>
            <ScoreMeter score={score} max={scoreScaleMax} />
          </div>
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
    return (
      <article
        className={cn(
          cardVariants(),
          'p-4 transition-shadow duration-150 hover:shadow-[var(--shadow-raised)] motion-reduce:transition-none',
        )}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-1.5">
            <ActivityBadge activityType={summary.status.activityType}>
              {copy.common.activityNames[summary.status.activityType]}
            </ActivityBadge>
            <h3 className="text-base font-semibold leading-snug text-foreground">
              <Link
                href={localeHref(`/app/history/${row.routeSlug}`, locale)}
                className="rounded-sm underline-offset-4 hover:underline focus-visible:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                {summary.scenarioTitle}
              </Link>
            </h3>
            <p className="text-sm text-muted-foreground">{summary.unitTitle}</p>
          </div>
          <div className="w-28 shrink-0 text-right">
            <p className="text-xs font-medium text-muted-foreground">
              {copy.history.columns.score}
            </p>
            {score !== null && Number.isFinite(score) ? (
              <>
                <p className="text-lg font-semibold tabular-nums text-foreground">
                  {formatResultScore(summary.finalScore) ?? summary.finalScore}
                </p>
                <ScoreMeter
                  score={score}
                  max={scoreScaleMax}
                  className="mt-1.5"
                />
              </>
            ) : (
              <p
                aria-label={copy.common.noScore}
                className="text-base font-medium text-muted-foreground"
              >
                -
              </p>
            )}
          </div>
        </div>

        <p
          className="mt-3 text-xs text-muted-foreground"
          title={relativeDate ? absoluteDate : undefined}
        >
          <span className="sr-only">{copy.history.columns.date}: </span>
          {relativeDate ?? absoluteDate}
        </p>

        <dl className="mt-3 grid gap-3 border-t border-border pt-3 sm:grid-cols-2">
          <div className="min-w-0 space-y-1">
            <dt className="text-xs font-medium text-muted-foreground">
              {copy.history.columns.interaction}
            </dt>
            <dd>
              <StatusBadge
                status={interactionStatusBadgeKind(
                  summary.status.interactionStatus,
                )}
                label={
                  copy.common.interactionStatuses[
                    summary.status.interactionStatus
                  ]
                }
                locale={locale}
              />
            </dd>
          </div>
          <div className="min-w-0 space-y-1">
            <dt className="text-xs font-medium text-muted-foreground">
              {copy.history.columns.assessment}
            </dt>
            <dd>
              <StatusBadge
                status={assessmentStatusBadgeKind(
                  summary.status.assessmentStatus,
                )}
                label={
                  summary.status.assessmentStatus
                    ? copy.common.assessmentStatuses[
                        summary.status.assessmentStatus
                      ]
                    : copy.common.noScore
                }
                locale={locale}
              />
            </dd>
          </div>
        </dl>

        <div className="mt-3 flex items-center justify-end border-t border-border pt-2.5">
          <RowActionLink
            href={localeHref(`/app/history/${row.routeSlug}`, locale)}
            label={copy.common.viewResult}
            visibleLabel={copy.common.viewResult}
          />
        </div>
      </article>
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
          loadedCount: rows.length,
          error: loadMoreError,
          onRetry: () => void handleLoadMore(),
        }}
        toolbar={{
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
            onRetry={() => setReloadNonce((n) => n + 1)}
          />
        }
        emptyState={
          <EmptyState
            title={copy.history.emptyTitle}
            description={copy.history.emptyNoSessionsDescription}
            action={
              <Button asChild size="sm" className="min-h-11 sm:min-h-11">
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
