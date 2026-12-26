'use client';

import * as React from 'react';
import Link from 'next/link';
import { Check, ChevronDown, Download, Search } from 'lucide-react';
import type {
  ActivityType,
  AssessmentStatus,
  InteractionStatus,
  LecturerResultSummary,
} from '@/contracts/dto';
import { localeHref } from '@/features/application/locale';
import { useProtectedSession } from '@/features/application/protected-dashboard';
import { useAuthorizedQuery } from '@/lib/query/scoped-queries';
import { keys } from '@/lib/query/keys';
import { identityClient } from '@/features/identity/api-client';
import {
  ActivityTypeBadge,
  formatZonedTimestamp,
  splitSyntheticTitle,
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { toast } from 'sonner';
import { getLecturerCopy } from './copy';
import {
  applyLookupPage,
  createLookupPaginationState,
  lookupHasMore,
  lookupSearchKey,
  lookupStateForScope,
  nextLookupPage,
  type LookupOption,
  type LookupPaginationState,
} from './lookup-pagination';
import type { QueryKey } from '@tanstack/react-query';
import {
  exclusiveEndOfZonedDate,
  startOfZonedDate,
  TIME_ZONE_LABELS,
} from '@/lib/time-zone';
import { useTimeZone } from '@/lib/ui/time-zone-context';
const DATE_ONLY_RE = /^\d{4}-\d{2}-\d{2}$/;
const RESULTS_DEFAULT_SORT = {
  sort: 'createdAt',
  direction: 'desc' as const,
};

const LOOKUP_PAGE_SIZE = 20;
const LOOKUP_DEBOUNCE_MS = 300;
function LookupSearchFilter({
  profileSlug,
  scopeKey = '',
  queryKeyFor,
  loadOptions,
  defaultValue = 'all',
  value,
  label,
  allLabel,
  placeholder,
  loadMoreLabel,
  loadingMoreLabel,
  retryLabel,
  onChange,
}: {
  profileSlug: string;
  scopeKey?: string;
  queryKeyFor: (search: string | undefined, page: number) => QueryKey;
  loadOptions: (
    search: string | undefined,
    page: number,
    signal: AbortSignal,
  ) => Promise<{ items: LookupOption[]; hasMore: boolean }>;
  defaultValue?: string;
  value: string;
  label: string;
  allLabel: string;
  placeholder: string;
  loadMoreLabel: string;
  loadingMoreLabel: string;
  retryLabel: string;
  onChange: (value: string) => void;
}) {
  const triggerId = React.useId();
  const inputId = React.useId();
  const [open, setOpen] = React.useState(false);
  const [queryInput, setQueryInput] = React.useState('');
  const [debouncedSearch, setDebouncedSearch] = React.useState('');
  const [lookupState, setLookupState] = React.useState<LookupPaginationState>(
    () => createLookupPaginationState(scopeKey, undefined),
  );
  const [selectedLabel, setSelectedLabel] = React.useState('');
  const searchKey = React.useMemo(
    () => lookupSearchKey(debouncedSearch),
    [debouncedSearch],
  );
  React.useEffect(() => {
    const timer = setTimeout(
      () => setDebouncedSearch(queryInput.trim()),
      LOOKUP_DEBOUNCE_MS,
    );
    return () => clearTimeout(timer);
  }, [queryInput]);
  const activeLookup = lookupStateForScope(lookupState, scopeKey, searchKey);
  const optionsQuery = useAuthorizedQuery({
    profileSlug,
    role: 'lecturer',
    queryKey: queryKeyFor(searchKey, activeLookup.page),
    fetch: ({ signal }) => loadOptions(searchKey, activeLookup.page, signal),
    access: {},
    ttl: 'lecturerManagement',
  });
  const readyResult =
    optionsQuery.status === 'ready' ? optionsQuery.data : null;
  if (readyResult !== null && lookupState.appliedResult !== readyResult) {
    setLookupState((current) =>
      applyLookupPage(current, scopeKey, searchKey, readyResult),
    );
  }
  const items = activeLookup.items;
  const hasMore = activeLookup.hasMore;
  const selectedItem = items.find((item) => item.value === value);
  const options = [
    { value: defaultValue, label: allLabel },
    ...(value !== defaultValue && !selectedItem
      ? [{ value, label: selectedLabel || value }]
      : []),
    ...items,
  ];
  const isLoadingMore =
    optionsQuery.status === 'loading' && activeLookup.page > 1;
  const loadError = optionsQuery.status === 'error' ? optionsQuery.error : null;
  const activeLabel =
    options.find((option) => option.value === value)?.label ?? value;
  return (
    <div className="min-w-0">
      <Label
        htmlFor={triggerId}
        className="mb-1.5 block text-sm leading-5 font-medium"
      >
        {label}
      </Label>
      <DropdownMenu open={open} onOpenChange={setOpen}>
        <DropdownMenuTrigger asChild>
          <button
            id={triggerId}
            type="button"
            aria-label={label}
            className="group flex min-h-11 w-full cursor-pointer items-center justify-between gap-2 rounded-[var(--radius-input)] border border-input bg-card px-3.5 py-2 text-left text-base text-foreground shadow-xs transition-colors duration-150 hover:bg-muted/40 focus-visible:border-ring focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring sm:min-h-9 sm:py-1 sm:text-sm"
          >
            <span className="truncate">{activeLabel}</span>
            <ChevronDown
              className="size-4 shrink-0 text-muted-foreground transition-transform duration-150 group-data-[state=open]:rotate-180"
              aria-hidden="true"
            />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="start"
          className="w-(--radix-dropdown-menu-trigger-width) min-w-[16rem] p-2"
        >
          <div
            className="relative mb-2"
            onKeyDown={(event) => event.stopPropagation()}
          >
            <Search
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              id={inputId}
              type="search"
              autoFocus
              aria-label={placeholder}
              value={queryInput}
              placeholder={placeholder}
              onChange={(event) => setQueryInput(event.target.value)}
              className="min-h-9 py-1 pl-9 text-sm"
            />
          </div>
          <DropdownMenuGroup className="max-h-60 overflow-y-auto">
            {options.map((option) => {
              const isSelected = option.value === value;
              return (
                <DropdownMenuItem
                  key={option.value}
                  onSelect={() => {
                    setSelectedLabel(
                      option.value === defaultValue ? '' : option.label,
                    );
                    onChange(option.value);
                  }}
                  className="justify-between gap-2"
                >
                  <span className="truncate">{option.label}</span>
                  {isSelected ? (
                    <Check
                      className="size-4 shrink-0 text-primary"
                      aria-hidden="true"
                    />
                  ) : null}
                </DropdownMenuItem>
              );
            })}
          </DropdownMenuGroup>
          {loadError ? (
            <div
              className="mt-2 space-y-1.5 border-t border-border/60 px-1 pt-2"
              role="alert"
            >
              <p className="text-xs text-destructive">{loadError.message}</p>
              <Button
                type="button"
                variant="outline"
                size="xs"
                onClick={() => void optionsQuery.refetch()}
              >
                {retryLabel}
              </Button>
            </div>
          ) : null}
          {hasMore ? (
            <div className="mt-2 border-t border-border/60 pt-2">
              <Button
                type="button"
                variant="outline"
                size="xs"
                className="w-full"
                disabled={optionsQuery.status === 'loading'}
                onClick={(event) => {
                  event.preventDefault();
                  if (optionsQuery.status === 'loading') return;
                  setLookupState((current) =>
                    nextLookupPage(current, scopeKey, searchKey),
                  );
                }}
              >
                {isLoadingMore ? loadingMoreLabel : loadMoreLabel}
              </Button>
            </div>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

export function ResultMonitoring({
  initialFromDate = '',
  initialToDate = '',
}: {
  initialFromDate?: string;
  initialToDate?: string;
} = {}) {
  const timeZone = useTimeZone();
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
  const [isExporting, setIsExporting] = React.useState(false);
  const csvNoteId = React.useId();

  const resultQuery = React.useMemo(
    () => ({
      unitSlug: unitFilter === 'all' ? undefined : unitFilter,
      scenarioSlug: scenarioFilter === 'all' ? undefined : scenarioFilter,
      activityType: activityFilter === 'all' ? undefined : activityFilter,
      interactionStatus:
        interactionFilter === 'all' ? undefined : interactionFilter,
      assessmentStatus: statusFilter === 'all' ? undefined : statusFilter,
      studentSlug: studentFilter === 'all' ? undefined : studentFilter,
      from: startOfZonedDate(fromDate, timeZone),
      to: exclusiveEndOfZonedDate(toDate, timeZone),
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
      timeZone,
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
  const resultsQuery = useAuthorizedQuery({
    profileSlug: profile.slug,
    role: 'lecturer',
    queryKey: keys.lecturerResults(profile.slug, listParams),
    fetch: ({ signal }) => m06Client.listResults(listParams, { signal }),
    access: {},
    ttl: 'lecturerManagement',
  });
  const statsQuery = useAuthorizedQuery({
    profileSlug: profile.slug,
    role: 'lecturer',
    queryKey: keys.lecturerPilotStatistics(profile.slug),
    fetch: ({ signal }) => m06Client.getPilotStatistics({ signal }),
    access: {},
    ttl: 'lecturerManagement',
  });
  const resultPage = resultsQuery.status === 'ready' ? resultsQuery.data : null;
  const pilotStats = statsQuery.status === 'ready' ? statsQuery.data : null;
  const loadState: 'loading' | 'ready' | 'error' =
    resultsQuery.status === 'error'
      ? 'error'
      : resultsQuery.status === 'loading'
        ? 'loading'
        : 'ready';
  const resultsRefreshError =
    resultsQuery.status === 'ready' ? resultsQuery.refreshError : null;
  const statsRefreshError =
    statsQuery.status === 'ready' ? statsQuery.refreshError : null;
  const statsLoadFailed = statsQuery.status === 'error';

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
            prefetch={false}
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
            {splitSyntheticTitle(row.session.scenarioTitle)}
          </p>
          <p className="text-xs text-muted-foreground">
            {splitSyntheticTitle(row.session.unitTitle)}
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
          {formatZonedTimestamp(row.session.status.createdAt, locale, timeZone)}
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
            prefetch={false}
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
        <div className="space-y-3">
          <MetricGrid
            items={summaryStats}
            columns={4}
            ariaLabel={copy.results.statsTitle}
          />
          {statsLoadFailed || statsRefreshError ? (
            <div
              role="status"
              className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-md)] border border-border bg-card px-4 py-3 text-sm text-muted-foreground"
            >
              <span>
                {locale === 'id'
                  ? 'Statistik pilot tidak tersedia saat ini.'
                  : 'Pilot statistics are currently unavailable.'}
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => statsQuery.refetch()}
              >
                {locale === 'id' ? 'Coba lagi' : 'Try again'}
              </Button>
            </div>
          ) : null}
        </div>
      </SectionCard>

      <SectionCard title={copy.results.tableCaption}>
        <div className="space-y-4">
          <p
            id={csvNoteId}
            className="text-xs leading-relaxed text-muted-foreground"
          >
            {copy.results.csvExportDescription}
          </p>
          {resultsRefreshError ? (
            <div
              role="status"
              className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-md)] border border-border bg-card px-4 py-3 text-sm text-muted-foreground"
            >
              <span>
                {locale === 'id'
                  ? 'Gagal memperbarui daftar hasil. Data terakhir tetap ditampilkan.'
                  : 'Unable to refresh results. Showing the last loaded data.'}
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => resultsQuery.refetch()}
              >
                {locale === 'id' ? 'Coba lagi' : 'Try again'}
              </Button>
            </div>
          ) : null}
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
                  <LookupSearchFilter
                    profileSlug={profile.slug}
                    queryKeyFor={(search, page) =>
                      keys.lecturerLookupUnits(profile.slug, search, page)
                    }
                    loadOptions={async (search, page, signal) => {
                      const res = await m02Client.listUnits(
                        {
                          page,
                          pageSize: LOOKUP_PAGE_SIZE,
                          sort: 'title',
                          direction: 'asc',
                          search: search || undefined,
                        },
                        { signal },
                      );
                      return {
                        items: res.items.map((item) => ({
                          value: item.slug,
                          label: splitSyntheticTitle(
                            item.published?.content.title ??
                              item.draft?.content.title ??
                              item.slug,
                          ),
                        })),
                        hasMore: lookupHasMore(res.pagination),
                      };
                    }}
                    value={unitFilter}
                    loadMoreLabel={copy.results.loadMoreLabel}
                    loadingMoreLabel={copy.results.loadingMoreLabel}
                    retryLabel={copy.results.lookupRetryLabel}
                    label={copy.results.unitFilterLabel}
                    allLabel={copy.results.allOption}
                    placeholder={
                      locale === 'id' ? 'Cari judul unit' : 'Search unit title'
                    }
                    onChange={(value) =>
                      urlState.setFilters({ unit: value, scenario: 'all' })
                    }
                  />
                  <LookupSearchFilter
                    profileSlug={profile.slug}
                    queryKeyFor={(search, page) =>
                      keys.lecturerLookupStudents(profile.slug, search, page)
                    }
                    loadOptions={async (search, page, signal) => {
                      const res = await identityClient.listUsers(
                        {
                          page,
                          pageSize: LOOKUP_PAGE_SIZE,
                          role: 'student',
                          sort: 'name',
                          direction: 'asc',
                          search: search || undefined,
                        },
                        { signal },
                      );
                      return {
                        items: res.items.map((item) => ({
                          value: item.slug,
                          label: item.name,
                        })),
                        hasMore: lookupHasMore(res.pagination),
                      };
                    }}
                    value={studentFilter}
                    loadMoreLabel={copy.results.loadMoreLabel}
                    loadingMoreLabel={copy.results.loadingMoreLabel}
                    retryLabel={copy.results.lookupRetryLabel}
                    label={copy.results.studentFilterLabel}
                    allLabel={copy.results.allOption}
                    placeholder={
                      locale === 'id'
                        ? 'Cari nama mahasiswa'
                        : 'Search student name'
                    }
                    onChange={(value) => urlState.setFilter('student', value)}
                  />
                  {unitFilter === 'all' ? null : (
                    <LookupSearchFilter
                      key={unitFilter}
                      profileSlug={profile.slug}
                      queryKeyFor={(search, page) =>
                        keys.lecturerLookupScenarios(
                          profile.slug,
                          unitFilter,
                          search,
                          page,
                        )
                      }
                      loadOptions={async (search, page, signal) => {
                        const res = await m02Client.listScenarios(
                          unitFilter,
                          {
                            page,
                            pageSize: LOOKUP_PAGE_SIZE,
                            sort: 'title',
                            direction: 'asc',
                            search: search || undefined,
                          },
                          { signal },
                        );
                        return {
                          items: res.items.map((item) => ({
                            value: item.slug,
                            label: splitSyntheticTitle(
                              item.published?.content.title ??
                                item.draft?.content.title ??
                                item.slug,
                            ),
                          })),
                          hasMore: lookupHasMore(res.pagination),
                        };
                      }}
                      value={scenarioFilter}
                      loadMoreLabel={copy.results.loadMoreLabel}
                      loadingMoreLabel={copy.results.loadingMoreLabel}
                      retryLabel={copy.results.lookupRetryLabel}
                      label={copy.results.scenarioFilterLabel}
                      allLabel={copy.results.allOption}
                      placeholder={
                        locale === 'id'
                          ? 'Cari judul skenario'
                          : 'Search scenario title'
                      }
                      onChange={(value) =>
                        urlState.setFilter('scenario', value)
                      }
                    />
                  )}
                  <div className="min-w-0">
                    <Label
                      htmlFor="results-date-from"
                      className="mb-1.5 block text-sm leading-5 font-medium"
                    >
                      {copy.results.dateFromLabel.replace(
                        '{zone}',
                        TIME_ZONE_LABELS[timeZone],
                      )}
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
                      {copy.results.dateToLabel.replace(
                        '{zone}',
                        TIME_ZONE_LABELS[timeZone],
                      )}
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
              helperText: (
                <p>
                  {copy.results.dateRangeNote.replace(
                    '{zone}',
                    TIME_ZONE_LABELS[timeZone],
                  )}
                </p>
              ),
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
                locale={locale}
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
