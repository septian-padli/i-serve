'use client';

import * as React from 'react';
import Link from 'next/link';
import { Download } from 'lucide-react';
import type {
  ActivityType,
  AssessmentStatus,
  InteractionStatus,
  LecturerResultSummary,
  PilotStatistics,
  ResultPage,
  Profile,
  UnitManagement,
} from '@/contracts/dto';
import { localeHref } from '@/features/application/locale';
import { useProtectedSession } from '@/features/application/protected-dashboard';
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
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { getLecturerCopy } from './copy';
const PAGE_SIZE = 10;
const DATE_ONLY_RE = /^\d{4}-\d{2}-\d{2}$/;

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
  const { locale } = useProtectedSession();
  const copy = getLecturerCopy(locale);

  const [search, setSearch] = React.useState('');
  const [studentFilter, setStudentFilter] = React.useState('all');
  const [unitFilter, setUnitFilter] = React.useState('all');
  const [scenarioFilter, setScenarioFilter] = React.useState('all');
  const [activityFilter, setActivityFilter] = React.useState<
    'all' | ActivityType
  >('all');
  const [interactionFilter, setInteractionFilter] = React.useState<
    'all' | InteractionStatus
  >('all');
  const [statusFilter, setStatusFilter] = React.useState<
    'all' | AssessmentStatus
  >('all');
  const [fromDate, setFromDate] = React.useState(
    DATE_ONLY_RE.test(initialFromDate) ? initialFromDate : '',
  );
  const [toDate, setToDate] = React.useState(
    DATE_ONLY_RE.test(initialToDate) ? initialToDate : '',
  );
  const [page, setPage] = React.useState(1);
  const [studentOptions, setStudentOptions] = React.useState<Profile[]>([]);
  const [scenarioOptions, setScenarioOptions] = React.useState<
    Array<{ value: string; label: string }>
  >([]);

  const [loadState, setLoadState] = React.useState<
    'loading' | 'ready' | 'error'
  >('loading');
  const [resultPage, setResultPage] = React.useState<ResultPage | null>(null);
  const [pilotStats, setPilotStats] = React.useState<PilotStatistics | null>(
    null,
  );
  const [units, setUnits] = React.useState<UnitManagement[]>([]);
  const [exportNotice, setExportNotice] = React.useState<{
    variant: 'warning' | 'success' | 'destructive';
    title: string;
    message: string;
  } | null>(null);
  const [isExporting, setIsExporting] = React.useState(false);
  const [reloadNonce, setReloadNonce] = React.useState(0);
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
    }),
    [
      activityFilter,
      fromDate,
      interactionFilter,
      scenarioFilter,
      statusFilter,
      studentFilter,
      toDate,
      unitFilter,
    ],
  );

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
            ...resultQuery,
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
  }, [page, reloadNonce, resultQuery]);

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
    setStudentFilter('all');
    setUnitFilter('all');
    setScenarioFilter('all');
    setActivityFilter('all');
    setInteractionFilter('all');
    setStatusFilter('all');
    setFromDate('');
    setToDate('');
    setPage(1);
  };

  const hasActiveFilters =
    search.trim().length > 0 ||
    studentFilter !== 'all' ||
    unitFilter !== 'all' ||
    scenarioFilter !== 'all' ||
    activityFilter !== 'all' ||
    interactionFilter !== 'all' ||
    statusFilter !== 'all' ||
    fromDate.length > 0 ||
    toDate.length > 0;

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
        tone: 'primary',
      },
      {
        label: copy.results.allTimeScoredLabel('Meet the Guest'),
        value: conv ? Number(conv.scoredSessionCount) : null,
        emptyValueLabel: copy.common.unavailableLabel,
      },
      {
        label: copy.results.allTimeScoredLabel('Catch the Point'),
        value: act ? Number(act.scoredSessionCount) : null,
        emptyValueLabel: copy.common.unavailableLabel,
      },
      {
        label: copy.results.allTimeScoredLabel('Language Boost'),
        value: voc ? Number(voc.scoredSessionCount) : null,
        emptyValueLabel: copy.common.unavailableLabel,
      },
    ];
  }, [copy.common.unavailableLabel, copy.results, pilotStats, resultPage]);

  const handleExportCsv = async () => {
    setExportNotice(null);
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
      setExportNotice({
        variant: 'success',
        title: copy.results.csvExportSuccessTitle,
        message: copy.results.csvExportSuccessMessage,
      });
    } catch (err) {
      if (
        err instanceof ApiProblemError &&
        err.code === 'EXPORT_POLICY_REQUIRED'
      ) {
        setExportNotice({
          variant: 'warning',
          title: copy.results.csvExportTitle,
          message: copy.results.csvExportPolicyPendingMessage,
        });
      } else if (
        err instanceof ApiProblemError &&
        err.code === 'PAYLOAD_TOO_LARGE'
      ) {
        setExportNotice({
          variant: 'warning',
          title: copy.results.csvExportTitle,
          message: copy.results.csvExportSizeLimitMessage,
        });
      } else if (
        err instanceof ApiProblemError &&
        err.code === 'VALIDATION_FAILED'
      ) {
        setExportNotice({
          variant: 'destructive',
          title: copy.results.csvExportErrorTitle,
          message: copy.results.csvExportInvalidFilterMessage,
        });
      } else {
        setExportNotice({
          variant: 'destructive',
          title: copy.results.csvExportErrorTitle,
          message: copy.results.csvExportErrorFallback,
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
              <Badge variant="neutral">
                {copy.results.csvUnavailableBadge}
              </Badge>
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
        <Alert variant={exportNotice.variant} title={exportNotice.title}>
          <p>{exportNotice.message}</p>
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
            onChange: (value) => {
              setStudentFilter(value);
              setPage(1);
            },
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
              setUnitFilter(value);
              setScenarioFilter('all');
              setScenarioOptions([]);
              setPage(1);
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
            onChange: (value) => {
              setScenarioFilter(value);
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
            onChange: (value) => {
              setInteractionFilter(value as 'all' | InteractionStatus);
              setPage(1);
            },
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
            onChange: (value) => {
              setStatusFilter(value as 'all' | AssessmentStatus);
              setPage(1);
            },
          },
        ]}
        hasActiveFilters={hasActiveFilters}
        onReset={resetFilters}
      />

      <div className="grid gap-3 rounded-lg border border-border/80 bg-card/70 p-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="results-date-from">
            {copy.results.dateFromLabel}
          </Label>
          <Input
            id="results-date-from"
            type="date"
            value={fromDate}
            onChange={(event) => {
              setFromDate(event.target.value);
              setPage(1);
            }}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="results-date-to">{copy.results.dateToLabel}</Label>
          <Input
            id="results-date-to"
            type="date"
            value={toDate}
            onChange={(event) => {
              setToDate(event.target.value);
              setPage(1);
            }}
          />
        </div>
        <p className="text-xs leading-relaxed text-muted-foreground sm:col-span-2">
          {copy.results.dateRangeNote}
        </p>
      </div>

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
          <LoadingState label={copy.results.loadingLabel} />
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
                        {copy.results.resetFiltersLabel}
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
