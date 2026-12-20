'use client';

import * as React from 'react';
import Link from 'next/link';
import { cn } from '@/lib/ui/cn';
import { cardVariants } from '@/components/ui/card';
import { Plus, Settings2 } from 'lucide-react';
import type { UnitManagement as UnitManagementDto } from '@/contracts/dto';
import { localeHref } from '@/features/application/locale';
import { useProtectedSession } from '@/features/application/protected-dashboard';
import { useAuthorizedQuery } from '@/lib/query/scoped-queries';
import { keys } from '@/lib/query/keys';
import { formatUtcTimestamp } from '@/features/dashboard/dashboard-shared';
import { m02Client } from '@/features/learning-content/api-client';
import { m06Client } from '@/features/results/api-client';
import {
  DataTable,
  EmptyState,
  ErrorState,
  LoadingState,
  PageHeader,
  RowActionLink,
  SectionCard,
  StatusBadge,
  useDataTableUrlState,
  type DataTableColumn,
} from '@/components/patterns';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { getLecturerCopy } from './copy';
import { mapWithConcurrency } from './shared';
const UNITS_DEFAULT_SORT = { sort: 'updatedAt', direction: 'desc' as const };
const MAX_UNIT_REQUEST_CONCURRENCY = 4;
const EMPTY_SCENARIO_COUNTS: Record<string, number | null> = {};
const EMPTY_SESSION_COUNTS: Record<string, number | null> = {};

function unitDisplayContent(unit: UnitManagementDto) {
  return (
    unit.draft?.content ??
    unit.published?.content ?? {
      title: unit.slug,
      summary: null,
      objectives: [],
      materials: { type: 'doc' as const, content: [] },
    }
  );
}

function hasUnpublishedDraft(unit: UnitManagementDto): boolean {
  return unit.status === 'published' && unit.draft !== null;
}

function renderMetricCount(count: number) {
  return (
    <span
      className={
        count > 0 ? 'font-medium text-foreground' : 'text-muted-foreground'
      }
    >
      {count}
    </span>
  );
}

export function UnitManagement() {
  const { profile, locale } = useProtectedSession();
  const copy = getLecturerCopy(locale);

  const urlState = useDataTableUrlState({
    namespace: 'units',
    allowedSorts: ['title', 'slug', 'updatedAt'],
    defaultSort: UNITS_DEFAULT_SORT,
    filterDefaults: { status: 'all' },
  });
  const search = urlState.search;
  const statusFilter =
    (urlState.filters.status as 'all' | 'draft' | 'published') ?? 'all';
  const page = urlState.page;
  const pageSize = urlState.pageSize;
  const unitsParams = React.useMemo(
    () => ({
      page,
      pageSize,
      sort: (urlState.sorting.sort ?? 'updatedAt') as
        'title' | 'slug' | 'updatedAt',
      direction: urlState.sorting.direction ?? 'desc',
      status: statusFilter === 'all' ? undefined : statusFilter,
      search: search || undefined,
    }),
    [
      page,
      pageSize,
      urlState.sorting.sort,
      urlState.sorting.direction,
      statusFilter,
      search,
    ],
  );
  const unitsQuery = useAuthorizedQuery({
    profileSlug: profile.slug,
    role: 'lecturer',
    queryKey: keys.lecturerUnits(profile.slug, unitsParams),
    fetch: async ({ signal }) => {
      const res = await m02Client.listUnits(unitsParams, { signal });
      const counts = await mapWithConcurrency(
        res.items,
        MAX_UNIT_REQUEST_CONCURRENCY,
        async (u) => {
          try {
            const sc = await m02Client.listScenarios(
              u.slug,
              { page: 1, pageSize: 1 },
              { signal },
            );
            return [u.slug, Number(sc.pagination.total)] as const;
          } catch {
            // A failed count is unknown, never an authoritative zero.
            return [u.slug, null] as const;
          }
        },
      );
      return {
        items: res.items,
        total: Number(res.pagination.total),
        scenarioCounts: Object.fromEntries(counts) as Record<
          string,
          number | null
        >,
      };
    },
    access: {},
    ttl: 'lecturerManagement',
  });
  const unitsData = unitsQuery.status === 'ready' ? unitsQuery.data : null;
  const units = React.useMemo(() => unitsData?.items ?? [], [unitsData]);
  const totalItems = unitsData?.total ?? 0;
  const scenarioCounts = unitsData?.scenarioCounts ?? EMPTY_SCENARIO_COUNTS;
  const unitSlugsKey = units.map((u) => u.slug).join(',');
  const sessionCountsQuery = useAuthorizedQuery({
    profileSlug: profile.slug,
    role: 'lecturer',
    queryKey: keys.lecturerUnitStatisticsBatch(profile.slug, unitSlugsKey),
    fetch: async ({ signal }) => {
      const entries = await mapWithConcurrency(
        units,
        MAX_UNIT_REQUEST_CONCURRENCY,
        async (unit) => {
          try {
            const view = await m06Client.getUnitStatistics(unit.slug, {
              signal,
            });
            const aggregate = view.status === 'ready' ? view.aggregate : null;
            return [
              unit.slug,
              aggregate ? Number(aggregate.sourceSessionCount) : null,
            ] as const;
          } catch {
            return [unit.slug, null] as const;
          }
        },
      );
      return Object.fromEntries(entries) as Record<string, number | null>;
    },
    access: {},
    ttl: 'lecturerManagement',
    enabled: units.length > 0,
  });
  const sessionCounts =
    sessionCountsQuery.status === 'ready'
      ? sessionCountsQuery.data
      : EMPTY_SESSION_COUNTS;
  const effectiveViewState: 'loading' | 'ready' | 'error' =
    unitsQuery.status === 'error'
      ? 'error'
      : unitsQuery.status === 'loading'
        ? 'loading'
        : 'ready';
  const unitsRefreshError =
    unitsQuery.status === 'ready' ? unitsQuery.refreshError : null;
  const sessionCountsRefreshError =
    sessionCountsQuery.status === 'ready'
      ? sessionCountsQuery.refreshError
      : null;

  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  React.useEffect(() => {
    if (effectiveViewState === 'ready' && page > totalPages) {
      urlState.setPage(totalPages);
    }
  }, [effectiveViewState, page, totalPages, urlState]);

  const resetFilters = () => {
    urlState.reset();
  };

  const renderUnitStatus = React.useCallback(
    (unit: UnitManagementDto) => {
      if (!hasUnpublishedDraft(unit)) {
        return <StatusBadge status={unit.status} locale={locale} />;
      }
      return (
        <div className="flex flex-wrap items-center gap-1.5">
          <StatusBadge status={unit.status} locale={locale} />
          <Badge variant="warning" size="sm">
            {copy.learning.draftChangesBadge}
          </Badge>
        </div>
      );
    },
    [copy.learning.draftChangesBadge, locale],
  );

  const columns = React.useMemo<DataTableColumn<UnitManagementDto>[]>(
    () => [
      {
        id: 'unit',
        header: copy.learning.columns.unit,
        isRowHeader: true,
        enableSorting: true,
        sortKey: 'title',
        cell: (unit) => {
          const content = unitDisplayContent(unit);
          return (
            <div className="min-w-0">
              <div className="space-y-0.5">
                <Link
                  href={localeHref(`/admin/learning/${unit.slug}`, locale)}
                  className="inline-flex min-h-11 min-w-11 items-center font-semibold text-foreground underline-offset-4 hover:text-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring md:min-h-0 md:min-w-0"
                >
                  {content.title}
                </Link>
                <p
                  className="max-w-[32ch] truncate font-mono text-[11px] text-muted-foreground/80"
                  title={unit.slug}
                >
                  {unit.slug}
                </p>
              </div>
              {content.summary ? (
                <p
                  className="mt-1 line-clamp-1 max-w-sm text-xs text-muted-foreground"
                  title={content.summary}
                >
                  {content.summary}
                </p>
              ) : null}
            </div>
          );
        },
      },
      {
        id: 'status',
        header: copy.learning.columns.status,
        cell: (unit) => renderUnitStatus(unit),
      },
      {
        id: 'scenarios',
        header: copy.learning.columns.scenarios,
        align: 'right',
        cell: (unit) => {
          const count = scenarioCounts[unit.slug];
          if (count === undefined || count === null) {
            return (
              <span className="text-muted-foreground">
                {copy.common.unavailableLabel}
              </span>
            );
          }
          return renderMetricCount(count);
        },
      },
      {
        id: 'sessions',
        header: copy.learning.columns.sessions,
        align: 'right',
        cell: (unit) => {
          const count = sessionCounts[unit.slug];
          if (count === undefined) return <span>-</span>;
          if (count === null) {
            return (
              <span className="text-muted-foreground">
                {copy.common.unavailableLabel}
              </span>
            );
          }
          return renderMetricCount(count);
        },
      },
      {
        id: 'updatedAt',
        header: copy.learning.columns.updatedAt,
        enableSorting: true,
        sortKey: 'updatedAt',
        headerClassName: 'whitespace-nowrap',
        cellClassName: 'whitespace-nowrap',
        cell: (unit) => (
          <span className="whitespace-nowrap text-xs tabular-nums text-muted-foreground">
            {formatUtcTimestamp(unit.updatedAt, locale)}
          </span>
        ),
      },
      {
        id: 'action',
        header: copy.learning.columns.action,
        align: 'right',
        hideable: false,
        cell: (unit) => (
          <div className="flex justify-end">
            <RowActionLink
              href={localeHref(`/admin/learning/${unit.slug}`, locale)}
              label={copy.learning.manageAction}
              icon={<Settings2 aria-hidden="true" />}
            />
          </div>
        ),
      },
    ],
    [
      copy.learning,
      locale,
      renderUnitStatus,
      scenarioCounts,
      sessionCounts,
      copy.common.unavailableLabel,
    ],
  );

  const hasActiveFilters = urlState.hasActiveFilters;

  const renderUnitCard = (unit: UnitManagementDto) => {
    const content = unitDisplayContent(unit);
    const scenarioCount = scenarioCounts[unit.slug];
    const sessionCount = sessionCounts[unit.slug];
    return (
      <article className={cn(cardVariants(), 'p-4')}>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-0.5">
            <Link
              href={localeHref(`/admin/learning/${unit.slug}`, locale)}
              className="inline-flex min-h-11 items-center text-base font-semibold leading-tight text-foreground underline-offset-4 hover:text-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              {content.title}
            </Link>
            <p
              className="break-words font-mono text-[11px] text-muted-foreground/80"
              title={unit.slug}
            >
              {unit.slug}
            </p>
          </div>
          <div className="flex shrink-0 flex-col items-end gap-1">
            {renderUnitStatus(unit)}
          </div>
        </div>

        {content.summary ? (
          <p className="mt-2 line-clamp-2 text-sm leading-relaxed text-muted-foreground">
            {content.summary}
          </p>
        ) : null}

        <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 border-t border-border pt-3">
          <div className="space-y-0.5">
            <dt className="text-xs font-medium text-muted-foreground">
              {copy.learning.columns.scenarios}
            </dt>
            <dd
              className={cn(
                'text-sm font-semibold tabular-nums',
                scenarioCount && scenarioCount > 0
                  ? 'text-foreground'
                  : 'text-muted-foreground',
              )}
            >
              {scenarioCount === undefined || scenarioCount === null
                ? copy.common.unavailableLabel
                : scenarioCount}
            </dd>
          </div>
          <div className="space-y-0.5">
            <dt className="text-xs font-medium text-muted-foreground">
              {copy.learning.columns.sessions}
            </dt>
            <dd
              className={cn(
                'text-sm font-semibold tabular-nums',
                sessionCount && sessionCount > 0
                  ? 'text-foreground'
                  : 'text-muted-foreground',
              )}
            >
              {sessionCount === undefined || sessionCount === null
                ? copy.common.unavailableLabel
                : sessionCount}
            </dd>
          </div>
          <div className="col-span-2 space-y-0.5">
            <dt className="text-xs font-medium text-muted-foreground">
              {copy.learning.columns.updatedAt}
            </dt>
            <dd className="text-sm tabular-nums text-muted-foreground">
              {formatUtcTimestamp(unit.updatedAt, locale)}
            </dd>
          </div>
        </dl>

        <Button asChild variant="outline" className="mt-4 w-full">
          <Link href={localeHref(`/admin/learning/${unit.slug}`, locale)}>
            {copy.learning.manageAction}
          </Link>
        </Button>
      </article>
    );
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={copy.learning.title}
        description={copy.learning.description}
        breadcrumbs={[
          { label: copy.nav.dashboard, href: localeHref('/admin', locale) },
          { label: copy.nav.learning },
        ]}
        breadcrumbLabel={copy.nav.workspaceNavLabel}
        actions={
          <Button asChild size="default" className="w-full sm:w-auto">
            <Link href={localeHref('/admin/learning/create', locale)}>
              <Plus className="size-4" aria-hidden="true" />
              <span>{copy.learning.createUnitCta}</span>
            </Link>
          </Button>
        }
      />

      <SectionCard
        title={copy.learning.tableCaption}
        description={copy.learning.tableDescription}
        badge={
          effectiveViewState === 'ready' ? (
            <Badge variant="neutral">
              {copy.learning.unitCountLabel(totalItems)}
            </Badge>
          ) : undefined
        }
      >
        <div className="space-y-4">
          {unitsRefreshError || sessionCountsRefreshError ? (
            <div
              role="status"
              className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-md)] border border-border bg-card px-4 py-3 text-sm text-muted-foreground"
            >
              <span>
                {locale === 'id'
                  ? 'Gagal memperbarui data. Data terakhir tetap ditampilkan.'
                  : 'Unable to refresh data. Showing the last loaded data.'}
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  if (unitsRefreshError) unitsQuery.refetch();
                  if (sessionCountsRefreshError) sessionCountsQuery.refetch();
                }}
              >
                {locale === 'id' ? 'Coba lagi' : 'Try again'}
              </Button>
            </div>
          ) : null}
          <DataTable
            columns={columns}
            rows={units}
            getRowKey={(unit) => unit.slug}
            caption={copy.learning.tableCaption}
            state={effectiveViewState}
            mobileLayout="cards"
            mobileRender={renderUnitCard}
            locale={locale}
            preferences={{ tableId: 'lecturer-units' }}
            sorting={{
              sort: urlState.sorting.sort,
              direction: urlState.sorting.direction,
              defaultSort: UNITS_DEFAULT_SORT,
              onChange: urlState.setSorting,
            }}
            pagination={{
              mode: 'server',
              page,
              pageSize,
              totalItems,
              onPageChange: urlState.setPage,
              onPageSizeChange: urlState.setPageSize,
            }}
            toolbar={{
              variant: 'embedded',
              search: {
                value: urlState.searchInput,
                onChange: urlState.setSearchInput,
                placeholder: copy.learning.searchPlaceholder,
              },
              filters: [
                {
                  id: 'unit-status',
                  label: copy.learning.statusFilterLabel,
                  value: statusFilter,
                  options: [
                    { value: 'all', label: copy.learning.allStatuses },
                    {
                      value: 'published',
                      label: locale === 'id' ? 'Terbit' : 'Published',
                    },
                    {
                      value: 'draft',
                      label: locale === 'id' ? 'Draf' : 'Draft',
                    },
                  ],
                  onChange: (value) => urlState.setFilter('status', value),
                },
              ],
              hasActiveFilters,
              onReset: resetFilters,
            }}
            loadingState={<LoadingState label={copy.learning.loadingLabel} />}
            errorState={
              <ErrorState
                title={copy.learning.errorTitle}
                description={copy.learning.errorDescription}
                onRetry={() => void unitsQuery.refetch()}
                retryLabel={locale === 'id' ? 'Coba lagi' : 'Try again'}
              />
            }
            emptyState={
              <EmptyState
                title={copy.learning.emptyTitle}
                description={copy.learning.emptyDescription}
                action={
                  <Button asChild>
                    <Link href={localeHref('/admin/learning/create', locale)}>
                      {copy.learning.createUnitCta}
                    </Link>
                  </Button>
                }
              />
            }
            noResultsState={
              <EmptyState
                title={copy.learning.filteredEmptyTitle}
                description={copy.learning.filteredEmptyDescription}
                action={
                  <Button
                    type="button"
                    variant="outline"
                    onClick={resetFilters}
                  >
                    {locale === 'id' ? 'Atur ulang filter' : 'Reset filters'}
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
