'use client';

import { cn } from '@/lib/ui/cn';
import { cardVariants } from '@/components/ui/card';
import * as React from 'react';
import Link from 'next/link';
import type { HistoryPage, SessionSummary } from '@/contracts/dto';
import { getUiCopy } from '@/lib/ui/i18n';
import { localeHref } from '@/features/application/locale';
import { useProtectedSession } from '@/features/application/protected-dashboard';
import { formatUtcTimestamp } from '@/features/dashboard/dashboard-shared';
import {
  m03Client,
  type HistoryQueryParams,
} from '@/features/conversation/api-client';
import {
  DataTable,
  EmptyState,
  ErrorState,
  FilterBar,
  LoadingState,
  MetricGrid,
  PageHeader,
  Pagination,
  SectionHeader,
  StatusBadge,
  type DataTableColumn,
} from '@/components/patterns';
import { ActivityBadge } from '@/components/patterns/activity-badge';
import { Button } from '@/components/ui/button';
import { getStudentUiCopy } from './student-copy';
import {
  assessmentStatusBadgeKind,
  interactionStatusBadgeKind,
} from './student-helpers';

const PAGE_LIMIT = 10;

interface HistoryRow {
  routeSlug: string;
  summary: SessionSummary;
}

function buildApiFilters(
  activityFilter: string,
  statusFilter: string,
): HistoryQueryParams {
  const params: HistoryQueryParams = { limit: PAGE_LIMIT };
  if (
    activityFilter === 'conversation' ||
    activityFilter === 'activity' ||
    activityFilter === 'vocab_focus'
  ) {
    params.activityType = activityFilter;
  }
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

  const [items, setItems] = React.useState<SessionSummary[]>(
    initialPage?.items ?? [],
  );
  const [nextCursor, setNextCursor] = React.useState<string | null>(
    initialPage?.pagination.nextCursor ?? null,
  );
  const [hasMore, setHasMore] = React.useState<boolean>(
    initialPage?.pagination.hasMore ?? false,
  );
  const [loadState, setLoadState] = React.useState<
    'loading' | 'ready' | 'error'
  >(initialPage !== undefined ? 'ready' : 'loading');
  const [loadingMore, setLoadingMore] = React.useState(false);
  const [reloadNonce, setReloadNonce] = React.useState(0);

  const [search, setSearch] = React.useState('');
  const [activityFilter, setActivityFilter] = React.useState('all');
  const [statusFilter, setStatusFilter] = React.useState('all');
  const [unitFilter, setUnitFilter] = React.useState('all');

  React.useEffect(() => {
    if (
      initialPage !== undefined &&
      activityFilter === 'all' &&
      statusFilter === 'all' &&
      reloadNonce === 0
    ) {
      return;
    }

    let cancelled = false;
    async function loadFirstPage() {
      setLoadState('loading');
      try {
        const page = await m03Client.listHistory(
          buildApiFilters(activityFilter, statusFilter),
        );
        if (cancelled) return;
        setItems(page.items);
        setNextCursor(page.pagination.nextCursor);
        setHasMore(page.pagination.hasMore);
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
  }, [activityFilter, statusFilter, reloadNonce, initialPage]);

  const handleLoadMore = async () => {
    if (!nextCursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const page = await m03Client.listHistory({
        ...buildApiFilters(activityFilter, statusFilter),
        cursor: nextCursor,
      });
      setItems((prev) => [...prev, ...page.items]);
      setNextCursor(page.pagination.nextCursor);
      setHasMore(page.pagination.hasMore);
    } finally {
      setLoadingMore(false);
    }
  };

  const unitOptions = React.useMemo(() => {
    const seen = new Map<string, string>();
    for (const item of items) {
      if (!seen.has(item.unitSlug)) {
        seen.set(item.unitSlug, item.unitTitle);
      }
    }
    return [
      { value: 'all', label: copy.history.allOption },
      ...Array.from(seen.entries()).map(([value, label]) => ({
        value,
        label,
      })),
    ];
  }, [copy.history.allOption, items]);

  const filteredItems = React.useMemo(() => {
    const query = search.trim().toLowerCase();
    return items.filter((item) => {
      if (unitFilter !== 'all' && item.unitSlug !== unitFilter) {
        return false;
      }
      if (!query) return true;
      return (
        item.scenarioTitle.toLowerCase().includes(query) ||
        item.unitTitle.toLowerCase().includes(query) ||
        item.status.sessionSlug.toLowerCase().includes(query)
      );
    });
  }, [items, search, unitFilter]);

  const filteredStats = React.useMemo(() => {
    let scored = 0;
    let pendingOrWithheld = 0;
    let failedOrCancelled = 0;

    for (const item of filteredItems) {
      const { interactionStatus, assessmentStatus } = item.status;
      if (assessmentStatus === 'completed' && item.finalScore !== null) {
        scored += 1;
      } else if (
        interactionStatus === 'cancelled' ||
        interactionStatus === 'failed' ||
        assessmentStatus === 'failed' ||
        assessmentStatus === 'not_applicable'
      ) {
        failedOrCancelled += 1;
      } else if (
        assessmentStatus === 'pending' ||
        assessmentStatus === 'processing' ||
        assessmentStatus === 'withheld' ||
        interactionStatus === 'finished'
      ) {
        pendingOrWithheld += 1;
      }
    }

    return {
      total: filteredItems.length,
      scored,
      pendingOrWithheld,
      failedOrCancelled,
    };
  }, [filteredItems]);

  const hasActiveFilters =
    search.trim().length > 0 ||
    activityFilter !== 'all' ||
    statusFilter !== 'all' ||
    unitFilter !== 'all';

  const rows = React.useMemo<HistoryRow[]>(
    () =>
      filteredItems.map((summary) => ({
        routeSlug: summary.status.sessionSlug,
        summary,
      })),
    [filteredItems],
  );

  const resetFilters = () => {
    setSearch('');
    setActivityFilter('all');
    setStatusFilter('all');
    setUnitFilter('all');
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
        <div className="min-w-0 space-y-0.5">
          <p className="font-semibold text-foreground">
            {row.summary.scenarioTitle}
          </p>
          <p className="text-xs text-muted-foreground">
            {row.summary.unitTitle}
          </p>
        </div>
      ),
    },
    {
      id: 'date',
      header: copy.history.columns.date,
      cell: (row) => (
        <span className="whitespace-nowrap text-xs text-muted-foreground">
          {formatUtcTimestamp(row.summary.status.createdAt, locale)}
        </span>
      ),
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
      cell: (row) =>
        row.summary.finalScore !== null ? (
          <span className="text-base font-semibold tabular-nums text-foreground">
            {row.summary.finalScore}
          </span>
        ) : (
          <span className="text-xs font-medium text-muted-foreground">
            {copy.common.noScore}
          </span>
        ),
    },
    {
      id: 'action',
      header: copy.history.columns.action,
      align: 'right',
      cell: (row) => (
        <Button
          asChild
          variant="outline"
          size="sm"
          className="min-h-11 sm:min-h-11"
        >
          <Link href={localeHref(`/app/history/${row.routeSlug}`, locale)}>
            {copy.common.viewResult}
          </Link>
        </Button>
      ),
    },
  ];

  const renderMobileRow = (row: HistoryRow) => {
    const { summary } = row;
    return (
      <article className={cn(cardVariants(), 'p-4')}>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-1.5">
            <ActivityBadge activityType={summary.status.activityType}>
              {copy.common.activityNames[summary.status.activityType]}
            </ActivityBadge>
            <h3 className="text-base font-semibold leading-snug text-foreground">
              {summary.scenarioTitle}
            </h3>
            <p className="text-sm text-muted-foreground">{summary.unitTitle}</p>
          </div>
          <div className="w-28 shrink-0 text-right">
            <p className="text-xs font-medium text-muted-foreground">
              {copy.history.columns.score}
            </p>
            {summary.finalScore !== null ? (
              <p className="text-lg font-semibold tabular-nums text-foreground">
                {summary.finalScore}
              </p>
            ) : (
              <p className="text-xs font-medium leading-snug break-words text-muted-foreground">
                {copy.common.noScore}
              </p>
            )}
          </div>
        </div>

        <p className="mt-3 text-xs text-muted-foreground">
          <span className="sr-only">{copy.history.columns.date}: </span>
          {formatUtcTimestamp(summary.status.createdAt, locale)}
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

        <Button asChild variant="outline" className="mt-4 min-h-11 w-full">
          <Link href={localeHref(`/app/history/${row.routeSlug}`, locale)}>
            {copy.common.viewResult}
          </Link>
        </Button>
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
              value: filteredStats.total,
              tone: 'primary',
            },
            {
              label: copy.history.scoredLabel,
              value: filteredStats.scored,
            },
            {
              label: copy.history.pendingLabel,
              value: filteredStats.pendingOrWithheld,
            },
            {
              label: copy.history.failedOrCancelledLabel,
              value: filteredStats.failedOrCancelled,
            },
          ]}
        />
        <p className="text-xs leading-relaxed text-muted-foreground">
          {copy.common.noCombinedScore}
        </p>
      </section>

      <FilterBar
        locale={locale}
        search={{
          value: search,
          onChange: setSearch,
          label: copy.history.searchLabel,
          placeholder: copy.history.searchPlaceholder,
        }}
        filters={[
          {
            id: 'history-activity',
            label: copy.history.activityFilterLabel,
            value: activityFilter,
            onChange: setActivityFilter,
            options: [
              { value: 'all', label: copy.history.allOption },
              {
                value: 'conversation',
                label: copy.common.activityNames.conversation,
              },
              { value: 'activity', label: copy.common.activityNames.activity },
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
            onChange: setStatusFilter,
            options: [
              { value: 'all', label: copy.history.statusOptions.all },
              {
                value: 'completed',
                label: copy.history.statusOptions.completed,
              },
              { value: 'pending', label: copy.history.statusOptions.pending },
              { value: 'withheld', label: copy.history.statusOptions.withheld },
              { value: 'failed', label: copy.history.statusOptions.failed },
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
            onChange: setUnitFilter,
            options: unitOptions,
          },
        ]}
        onReset={resetFilters}
        hasActiveFilters={hasActiveFilters}
      />

      {loadState === 'loading' ? (
        <LoadingState label={copy.learning.loadingLabel} />
      ) : loadState === 'error' ? (
        <ErrorState
          title={copy.learning.errorTitle}
          description={copy.learning.errorDescription}
          onRetry={() => setReloadNonce((n) => n + 1)}
        />
      ) : items.length === 0 && !hasActiveFilters ? (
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
      ) : (
        <div className="space-y-4">
          <DataTable
            columns={columns}
            rows={rows}
            getRowKey={(row) => row.routeSlug}
            caption={copy.history.tableCaption}
            mobileLayout="cards"
            mobileRender={renderMobileRow}
            locale={locale}
            emptyState={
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

          {filteredItems.length > 0 ? (
            <Pagination
              mode="cursor"
              hasMore={hasMore}
              loadedCount={rows.length}
              loadingMore={loadingMore}
              onLoadMore={() => void handleLoadMore()}
              locale={locale}
            />
          ) : null}
        </div>
      )}
    </div>
  );
}
