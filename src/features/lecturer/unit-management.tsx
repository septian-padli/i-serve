'use client';

import * as React from 'react';
import Link from 'next/link';
import { cn } from '@/lib/ui/cn';
import { cardVariants } from '@/components/ui/card';
import { Plus, Settings2 } from 'lucide-react';
import type { UnitManagement as UnitManagementDto } from '@/contracts/dto';
import { localeHref } from '@/features/application/locale';
import { useProtectedSession } from '@/features/application/protected-dashboard';
import { formatUtcTimestamp } from '@/features/dashboard/dashboard-shared';
import { m02Client } from '@/features/learning-content/api-client';
import { m06Client } from '@/features/results/api-client';
import {
  DataTable,
  EmptyState,
  ErrorState,
  FilterBar,
  LoadingState,
  PageHeader,
  Pagination,
  RowActionLink,
  SectionCard,
  StatusBadge,
  type DataTableColumn,
} from '@/components/patterns';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { getLecturerCopy } from './copy';
import { mapWithConcurrency } from './shared';
const PAGE_SIZE = 10;
const MAX_UNIT_REQUEST_CONCURRENCY = 4;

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
  const { locale } = useProtectedSession();
  const copy = getLecturerCopy(locale);

  const [search, setSearch] = React.useState('');
  const [debouncedSearch, setDebouncedSearch] = React.useState('');
  const [statusFilter, setStatusFilter] = React.useState<
    'all' | 'draft' | 'published'
  >('all');
  const [page, setPage] = React.useState(1);
  const [reloadNonce, setReloadNonce] = React.useState(0);

  const [viewState, setViewState] = React.useState<'ready' | 'error'>('ready');
  const [loadedKey, setLoadedKey] = React.useState('');
  const [units, setUnits] = React.useState<UnitManagementDto[]>([]);
  const [totalItems, setTotalItems] = React.useState(0);
  const [scenarioCounts, setScenarioCounts] = React.useState<
    Record<string, number>
  >({});
  const [sessionCounts, setSessionCounts] = React.useState<
    Record<string, number | null>
  >({});

  const handleSearchChange = (value: string) => {
    setSearch(value);
    if (!value.trim()) {
      setDebouncedSearch('');
      setPage(1);
    }
  };

  React.useEffect(() => {
    const trimmed = search.trim();
    if (!trimmed) return;
    const timer = window.setTimeout(() => {
      setDebouncedSearch(trimmed);
      setPage(1);
    }, 200);
    return () => window.clearTimeout(timer);
  }, [search]);

  const queryKey = `${page}:${statusFilter}:${debouncedSearch}:${reloadNonce}`;
  const effectiveViewState: 'loading' | 'ready' | 'error' =
    loadedKey !== queryKey ? 'loading' : viewState;

  React.useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const res = await m02Client.listUnits({
          page,
          pageSize: PAGE_SIZE,
          sort: 'updatedAt',
          direction: 'desc',
          status: statusFilter === 'all' ? undefined : statusFilter,
          search: debouncedSearch || undefined,
        });
        const counts = await mapWithConcurrency(
          res.items,
          MAX_UNIT_REQUEST_CONCURRENCY,
          async (u) => {
            try {
              const sc = await m02Client.listScenarios(u.slug, {
                page: 1,
                pageSize: 1,
              });
              return [u.slug, Number(sc.pagination.total)] as const;
            } catch {
              return [u.slug, 0] as const;
            }
          },
        );
        if (cancelled) return;
        setUnits(res.items);
        setTotalItems(Number(res.pagination.total));
        setScenarioCounts(Object.fromEntries(counts));
        setViewState('ready');
        setLoadedKey(queryKey);
      } catch {
        if (cancelled) return;
        setViewState('error');
        setLoadedKey(queryKey);
      }
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, [page, statusFilter, debouncedSearch, reloadNonce, queryKey]);

  React.useEffect(() => {
    if (units.length === 0) {
      return;
    }
    let cancelled = false;
    async function loadStatistics() {
      const entries = await mapWithConcurrency(
        units,
        MAX_UNIT_REQUEST_CONCURRENCY,
        async (unit) => {
          try {
            const view = await m06Client.getUnitStatistics(unit.slug);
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
      if (cancelled) return;
      setSessionCounts(Object.fromEntries(entries));
    }
    void loadStatistics();
    return () => {
      cancelled = true;
    };
  }, [units]);

  const totalPages = Math.max(1, Math.ceil(totalItems / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);

  const resetFilters = () => {
    setSearch('');
    setDebouncedSearch('');
    setStatusFilter('all');
    setPage(1);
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
        cell: (unit) => renderMetricCount(scenarioCounts[unit.slug] ?? 0),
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

  const hasActiveFilters = search.trim().length > 0 || statusFilter !== 'all';

  const renderUnitCard = (unit: UnitManagementDto) => {
    const content = unitDisplayContent(unit);
    const scenarioCount = scenarioCounts[unit.slug] ?? 0;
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
                scenarioCount > 0 ? 'text-foreground' : 'text-muted-foreground',
              )}
            >
              {scenarioCount}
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
          <FilterBar
            locale={locale}
            variant="embedded"
            search={{
              value: search,
              onChange: handleSearchChange,
              placeholder: copy.learning.searchPlaceholder,
            }}
            filters={[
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
                  { value: 'draft', label: locale === 'id' ? 'Draf' : 'Draft' },
                ],
                onChange: (value) => {
                  setStatusFilter(value as 'all' | 'draft' | 'published');
                  setPage(1);
                },
              },
            ]}
            hasActiveFilters={hasActiveFilters}
            onReset={resetFilters}
          />

          <DataTable
            columns={columns}
            rows={units}
            getRowKey={(unit) => unit.slug}
            caption={copy.learning.tableCaption}
            state={effectiveViewState}
            mobileLayout="cards"
            mobileRender={renderUnitCard}
            locale={locale}
            loadingState={<LoadingState label={copy.learning.loadingLabel} />}
            errorState={
              <ErrorState
                title={copy.learning.errorTitle}
                description={copy.learning.errorDescription}
                onRetry={() => setReloadNonce((n) => n + 1)}
                retryLabel={locale === 'id' ? 'Coba lagi' : 'Try again'}
              />
            }
            emptyState={
              <EmptyState
                title={
                  hasActiveFilters
                    ? copy.learning.filteredEmptyTitle
                    : copy.learning.emptyTitle
                }
                description={
                  hasActiveFilters
                    ? copy.learning.filteredEmptyDescription
                    : copy.learning.emptyDescription
                }
                action={
                  hasActiveFilters ? (
                    <Button
                      type="button"
                      variant="outline"
                      onClick={resetFilters}
                    >
                      {locale === 'id' ? 'Atur ulang filter' : 'Reset filters'}
                    </Button>
                  ) : (
                    <Button asChild>
                      <Link href={localeHref('/admin/learning/create', locale)}>
                        {copy.learning.createUnitCta}
                      </Link>
                    </Button>
                  )
                }
              />
            }
          />

          {effectiveViewState === 'ready' &&
          totalItems > 0 &&
          totalPages > 1 ? (
            <Pagination
              mode="offset"
              page={safePage}
              totalPages={totalPages}
              totalItems={totalItems}
              onPageChange={setPage}
              locale={locale}
            />
          ) : null}
        </div>
      </SectionCard>
    </div>
  );
}
