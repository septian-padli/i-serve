'use client';

import * as React from 'react';
import Link from 'next/link';
import { getUiCopy } from '@/lib/ui/i18n';
import { localeHref } from '@/features/application/locale';
import { useProtectedSession } from '@/features/application/protected-dashboard';
import { formatUtcTimestamp } from '@/features/dashboard/dashboard-shared';
import {
  toHistoryPage,
  usePrototype,
  type PrototypeSession,
} from '@/features/prototype';
import {
  DataTable,
  EmptyState,
  ErrorState,
  FilterBar,
  MetricGrid,
  PageHeader,
  Pagination,
  StatusBadge,
  type DataTableColumn,
} from '@/components/patterns';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { getStudentUiCopy } from './student-copy';
import {
  assessmentStatusBadgeKind,
  getOwnSessions,
  interactionStatusBadgeKind,
  summarizeSessions,
} from './student-helpers';

const CURSOR_BATCH_SIZE = 4;

interface HistoryRow {
  routeSlug: string;
  session: PrototypeSession;
  summary: ReturnType<typeof toHistoryPage>['items'][number];
}

function matchesStatusFilter(
  session: PrototypeSession,
  statusFilter: string,
): boolean {
  switch (statusFilter) {
    case 'all':
      return true;
    case 'completed':
      return session.assessmentStatus === 'completed';
    case 'pending':
      return (
        session.assessmentStatus === 'pending' ||
        session.assessmentStatus === 'processing'
      );
    case 'withheld':
      return session.assessmentStatus === 'withheld';
    case 'failed':
      return (
        session.interactionStatus === 'failed' ||
        session.assessmentStatus === 'failed'
      );
    case 'cancelled':
      return (
        session.interactionStatus === 'cancelled' ||
        session.assessmentStatus === 'not_applicable'
      );
    default:
      return true;
  }
}

export function HistoryList() {
  const { locale } = useProtectedSession();
  const copy = getStudentUiCopy(locale);
  const uiCopy = getUiCopy(locale);
  const { state, actions } = usePrototype();

  const [search, setSearch] = React.useState('');
  const [activityFilter, setActivityFilter] = React.useState('all');
  const [statusFilter, setStatusFilter] = React.useState('all');
  const [unitFilter, setUnitFilter] = React.useState('all');
  const [visibleLimit, setVisibleLimit] = React.useState(CURSOR_BATCH_SIZE);

  const ownSessions = React.useMemo(
    () => getOwnSessions(state.sessions, state.activeUserSlug),
    [state.activeUserSlug, state.sessions],
  );

  const unitOptions = React.useMemo(() => {
    const seen = new Map<string, string>();
    for (const session of ownSessions) {
      if (!seen.has(session.unitSlug)) {
        seen.set(session.unitSlug, session.unitTitle);
      }
    }
    return [
      { value: 'all', label: copy.history.allOption },
      ...Array.from(seen.entries()).map(([value, label]) => ({
        value,
        label,
      })),
    ];
  }, [copy.history.allOption, ownSessions]);

  const filteredSessions = React.useMemo(() => {
    const query = search.trim().toLowerCase();
    return ownSessions.filter((session) => {
      if (activityFilter !== 'all' && session.activityType !== activityFilter) {
        return false;
      }
      if (unitFilter !== 'all' && session.unitSlug !== unitFilter) {
        return false;
      }
      if (!matchesStatusFilter(session, statusFilter)) {
        return false;
      }
      if (!query) return true;
      return (
        session.scenarioTitle.toLowerCase().includes(query) ||
        session.unitTitle.toLowerCase().includes(query) ||
        session.slug.toLowerCase().includes(query)
      );
    });
  }, [activityFilter, ownSessions, search, statusFilter, unitFilter]);

  const filteredStats = React.useMemo(
    () => summarizeSessions(filteredSessions),
    [filteredSessions],
  );

  const visibleSessions = React.useMemo(
    () => filteredSessions.slice(0, visibleLimit),
    [filteredSessions, visibleLimit],
  );

  const hasActiveFilters =
    search.trim().length > 0 ||
    activityFilter !== 'all' ||
    statusFilter !== 'all' ||
    unitFilter !== 'all';

  const hasMore = visibleSessions.length < filteredSessions.length;
  const historyPage = React.useMemo(
    () =>
      toHistoryPage(visibleSessions, {
        nextCursor: hasMore ? `cursor-${visibleSessions.length}` : null,
      }),
    [hasMore, visibleSessions],
  );

  const rows = React.useMemo<HistoryRow[]>(
    () =>
      visibleSessions.map((session, index) => ({
        routeSlug: session.slug,
        session,
        summary: historyPage.items[index],
      })),
    [historyPage.items, visibleSessions],
  );

  const resetFilters = () => {
    setSearch('');
    setActivityFilter('all');
    setStatusFilter('all');
    setUnitFilter('all');
    setVisibleLimit(CURSOR_BATCH_SIZE);
  };

  if (state.activeUserSlug === null) {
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
        <ErrorState
          title={copy.common.notFoundTitle}
          description={copy.common.actionErrors.account_required}
          onRetry={() => actions.reset()}
          retryLabel={copy.common.backToHome}
        />
      </div>
    );
  }

  const columns: DataTableColumn<HistoryRow>[] = [
    {
      id: 'activity',
      header: copy.history.columns.activity,
      cell: (row) => (
        <Badge variant="outline">
          {copy.common.activityNames[row.summary.status.activityType]}
        </Badge>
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
      <article className="rounded-xl border border-border bg-card p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-1.5">
            <Badge variant="outline">
              {copy.common.activityNames[summary.status.activityType]}
            </Badge>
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
        <div className="space-y-1.5">
          <h2
            id="history-breakdown-title"
            className="text-lg font-semibold tracking-tight text-foreground sm:text-xl"
          >
            {copy.history.summaryTitle}
          </h2>
          <p className="max-w-3xl text-sm leading-relaxed text-muted-foreground">
            {copy.history.summaryDescription}
          </p>
        </div>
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
          onChange: (value) => {
            setSearch(value);
            setVisibleLimit(CURSOR_BATCH_SIZE);
          },
          label: copy.history.searchLabel,
          placeholder: copy.history.searchPlaceholder,
        }}
        filters={[
          {
            id: 'history-activity',
            label: copy.history.activityFilterLabel,
            value: activityFilter,
            onChange: (value) => {
              setActivityFilter(value);
              setVisibleLimit(CURSOR_BATCH_SIZE);
            },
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
            onChange: (value) => {
              setStatusFilter(value);
              setVisibleLimit(CURSOR_BATCH_SIZE);
            },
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
            onChange: (value) => {
              setUnitFilter(value);
              setVisibleLimit(CURSOR_BATCH_SIZE);
            },
            options: unitOptions,
          },
        ]}
        onReset={resetFilters}
        hasActiveFilters={hasActiveFilters}
      />

      {ownSessions.length === 0 ? (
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

          {filteredSessions.length > 0 ? (
            <Pagination
              mode="cursor"
              hasMore={historyPage.pagination.hasMore}
              loadedCount={rows.length}
              totalCount={filteredSessions.length}
              onLoadMore={() =>
                setVisibleLimit((prev) => prev + CURSOR_BATCH_SIZE)
              }
              locale={locale}
            />
          ) : null}
        </div>
      )}
    </div>
  );
}
