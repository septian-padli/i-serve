'use client';

import * as React from 'react';
import Link from 'next/link';
import { Plus } from 'lucide-react';
import { localeHref } from '@/features/application/locale';
import { useProtectedSession } from '@/features/application/protected-dashboard';
import { formatUtcTimestamp } from '@/features/dashboard/dashboard-shared';
import {
  useScenarios,
  useSessions,
  useUnits,
  type PrototypeContentStatus,
  type PrototypeUnit,
} from '@/features/prototype';
import {
  DataTable,
  EmptyState,
  ErrorState,
  FilterBar,
  LoadingState,
  PageHeader,
  Pagination,
  SectionCard,
  StatusBadge,
  type DataTableColumn,
} from '@/components/patterns';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { getLecturerCopy } from './copy';
import { LecturerRouteStrip, LecturerSyntheticBanner } from './shared';

const PAGE_SIZE = 5;

export function UnitManagement() {
  const { locale } = useProtectedSession();
  const copy = getLecturerCopy(locale);
  const units = useUnits();
  const scenarios = useScenarios();
  const sessions = useSessions();

  const [search, setSearch] = React.useState('');
  const [statusFilter, setStatusFilter] = React.useState<
    'all' | PrototypeContentStatus
  >('all');
  const [page, setPage] = React.useState(1);
  const [viewState, setViewState] = React.useState<
    'ready' | 'loading' | 'error'
  >('ready');

  const scenarioCountByUnit = React.useMemo(() => {
    const map = new Map<string, number>();
    for (const scenario of scenarios) {
      map.set(scenario.unitSlug, (map.get(scenario.unitSlug) ?? 0) + 1);
    }
    return map;
  }, [scenarios]);

  const sessionCountByUnit = React.useMemo(() => {
    const map = new Map<string, number>();
    for (const session of sessions) {
      map.set(session.unitSlug, (map.get(session.unitSlug) ?? 0) + 1);
    }
    return map;
  }, [sessions]);

  const filteredUnits = React.useMemo(() => {
    const query = search.trim().toLowerCase();
    return units.filter((unit) => {
      if (statusFilter !== 'all' && unit.status !== statusFilter) {
        return false;
      }
      if (!query) return true;
      return (
        unit.title.toLowerCase().includes(query) ||
        unit.slug.toLowerCase().includes(query) ||
        (unit.summary ?? '').toLowerCase().includes(query)
      );
    });
  }, [search, statusFilter, units]);

  const totalPages = Math.max(1, Math.ceil(filteredUnits.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedUnits = React.useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filteredUnits.slice(start, start + PAGE_SIZE);
  }, [filteredUnits, safePage]);

  const resetFilters = () => {
    setSearch('');
    setStatusFilter('all');
    setPage(1);
  };

  const columns = React.useMemo<DataTableColumn<PrototypeUnit>[]>(
    () => [
      {
        id: 'unit',
        header: copy.learning.columns.unit,
        isRowHeader: true,
        cell: (unit) => (
          <div className="space-y-1">
            <Link
              href={localeHref(`/admin/learning/${unit.slug}`, locale)}
              className="font-semibold text-foreground underline-offset-4 hover:text-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              {unit.title}
            </Link>
            <p className="text-xs text-muted-foreground">{unit.slug}</p>
            {unit.summary ? (
              <p className="max-w-md text-xs leading-relaxed text-muted-foreground">
                {unit.summary}
              </p>
            ) : null}
          </div>
        ),
      },
      {
        id: 'status',
        header: copy.learning.columns.status,
        cell: (unit) => <StatusBadge status={unit.status} locale={locale} />,
      },
      {
        id: 'scenarios',
        header: copy.learning.columns.scenarios,
        align: 'right',
        cell: (unit) => scenarioCountByUnit.get(unit.slug) ?? 0,
      },
      {
        id: 'sessions',
        header: copy.learning.columns.sessions,
        align: 'right',
        cell: (unit) => sessionCountByUnit.get(unit.slug) ?? 0,
      },
      {
        id: 'updatedAt',
        header: copy.learning.columns.updatedAt,
        cell: (unit) => (
          <span className="text-xs text-muted-foreground">
            {formatUtcTimestamp(unit.updatedAt, locale)}
          </span>
        ),
      },
      {
        id: 'action',
        header: copy.learning.columns.action,
        align: 'right',
        cell: (unit) => (
          <Button asChild variant="outline" size="sm">
            <Link href={localeHref(`/admin/learning/${unit.slug}`, locale)}>
              {copy.learning.manageAction}
            </Link>
          </Button>
        ),
      },
    ],
    [copy.learning, locale, scenarioCountByUnit, sessionCountByUnit],
  );

  const hasActiveFilters = search.trim().length > 0 || statusFilter !== 'all';

  return (
    <div className="space-y-6">
      <LecturerRouteStrip locale={locale} />

      <PageHeader
        title={copy.learning.title}
        description={copy.learning.description}
        breadcrumbs={[
          { label: copy.nav.dashboard, href: localeHref('/admin', locale) },
          { label: copy.nav.learning },
        ]}
        breadcrumbLabel={copy.nav.workspaceNavLabel}
        status={<StatusBadge status="synthetic" locale={locale} />}
        actions={
          <Button asChild>
            <Link href={localeHref('/admin/learning/create', locale)}>
              <Plus className="size-4" aria-hidden="true" />
              <span>{copy.learning.createUnitCta}</span>
            </Link>
          </Button>
        }
      />

      <LecturerSyntheticBanner locale={locale} />

      <FilterBar
        locale={locale}
        search={{
          value: search,
          onChange: (value) => {
            setSearch(value);
            setPage(1);
          },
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
              {
                value: 'disabled',
                label: locale === 'id' ? 'Nonaktif' : 'Disabled',
              },
            ],
            onChange: (value) => {
              setStatusFilter(value as 'all' | PrototypeContentStatus);
              setPage(1);
            },
          },
        ]}
        hasActiveFilters={hasActiveFilters}
        onReset={resetFilters}
        actions={
          <div className="min-w-40">
            <Label
              htmlFor="learning-state-preview"
              className="mb-1.5 block text-xs"
            >
              {copy.learning.statePreviewLabel}
            </Label>
            <Select
              id="learning-state-preview"
              value={viewState}
              onChange={(event) =>
                setViewState(
                  event.target.value as 'ready' | 'loading' | 'error',
                )
              }
            >
              <option value="ready">{copy.learning.stateReady}</option>
              <option value="loading">{copy.learning.stateLoading}</option>
              <option value="error">{copy.learning.stateError}</option>
            </Select>
          </div>
        }
      />

      <SectionCard
        title={copy.learning.tableCaption}
        badge={<StatusBadge status="synthetic" locale={locale} />}
      >
        <div className="space-y-4">
          <DataTable
            columns={columns}
            rows={pagedUnits}
            getRowKey={(unit) => unit.slug}
            caption={copy.learning.tableCaption}
            state={viewState}
            mobileLayout="cards"
            locale={locale}
            loadingState={<LoadingState label={copy.learning.loadingLabel} />}
            errorState={
              <ErrorState
                title={copy.learning.errorTitle}
                description={copy.learning.errorDescription}
                onRetry={() => setViewState('ready')}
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

          {viewState === 'ready' && filteredUnits.length > 0 ? (
            <Pagination
              mode="offset"
              page={safePage}
              totalPages={totalPages}
              totalItems={filteredUnits.length}
              onPageChange={setPage}
              locale={locale}
            />
          ) : null}
        </div>
      </SectionCard>
    </div>
  );
}
