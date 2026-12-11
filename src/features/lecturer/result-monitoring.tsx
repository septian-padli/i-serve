'use client';

import * as React from 'react';
import Link from 'next/link';
import { Download } from 'lucide-react';
import { localeHref } from '@/features/application/locale';
import { useProtectedSession } from '@/features/application/protected-dashboard';
import { summarizeSessions } from '@/features/student/student-helpers';
import {
  ActivityTypeBadge,
  formatUtcTimestamp,
} from '@/features/dashboard/dashboard-shared';
import {
  toSessionSummary,
  useSessions,
  useUnits,
  useUsers,
  type PrototypeActivityType,
  type PrototypeSession,
} from '@/features/prototype';
import {
  DataTable,
  EmptyState,
  FilterBar,
  MetricGrid,
  PageHeader,
  Pagination,
  SectionCard,
  StatusBadge,
  type DataTableColumn,
  type StatCardProps,
} from '@/components/patterns';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { getLecturerCopy } from './copy';

const PAGE_SIZE = 5;
const SYNTHETIC_REFERENCE_MS = Date.parse('2026-12-09T12:00:00Z');
const DAY_MS = 24 * 60 * 60 * 1000;

type PeriodFilter = 'all' | 'last_24h' | 'last_7d' | 'older';

function matchesPeriod(createdAt: string, period: PeriodFilter): boolean {
  if (period === 'all') return true;
  const ts = Date.parse(createdAt);
  if (Number.isNaN(ts)) return true;
  const ageMs = SYNTHETIC_REFERENCE_MS - ts;
  if (period === 'last_24h') return ageMs <= DAY_MS;
  if (period === 'last_7d') return ageMs <= 7 * DAY_MS;
  return ageMs > 7 * DAY_MS;
}

export function ResultMonitoring() {
  const { locale } = useProtectedSession();
  const copy = getLecturerCopy(locale);
  const sessions = useSessions();
  const units = useUnits();
  const users = useUsers();

  const [search, setSearch] = React.useState('');
  const [studentFilter, setStudentFilter] = React.useState('all');
  const [unitFilter, setUnitFilter] = React.useState('all');
  const [activityFilter, setActivityFilter] = React.useState<
    'all' | PrototypeActivityType
  >('all');
  const [periodFilter, setPeriodFilter] = React.useState<PeriodFilter>('all');
  const [page, setPage] = React.useState(1);
  const csvNoteId = React.useId();

  const studentNameBySlug = React.useMemo(() => {
    const map = new Map<string, string>();
    for (const user of users) {
      map.set(user.slug, user.name);
    }
    return map;
  }, [users]);

  const filteredSessions = React.useMemo(() => {
    const query = search.trim().toLowerCase();
    return sessions
      .filter((session) => {
        if (studentFilter !== 'all' && session.ownerSlug !== studentFilter) {
          return false;
        }
        if (unitFilter !== 'all' && session.unitSlug !== unitFilter) {
          return false;
        }
        if (
          activityFilter !== 'all' &&
          session.activityType !== activityFilter
        ) {
          return false;
        }
        if (!matchesPeriod(session.createdAt, periodFilter)) {
          return false;
        }
        if (!query) return true;
        const studentName =
          studentNameBySlug.get(session.ownerSlug) ?? session.ownerSlug;
        return (
          studentName.toLowerCase().includes(query) ||
          session.unitTitle.toLowerCase().includes(query) ||
          session.scenarioTitle.toLowerCase().includes(query) ||
          session.slug.toLowerCase().includes(query)
        );
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [
    activityFilter,
    periodFilter,
    search,
    sessions,
    studentFilter,
    studentNameBySlug,
    unitFilter,
  ]);

  const totalPages = Math.max(
    1,
    Math.ceil(filteredSessions.length / PAGE_SIZE),
  );
  const safePage = Math.min(page, totalPages);
  const pagedSessions = React.useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filteredSessions.slice(start, start + PAGE_SIZE);
  }, [filteredSessions, safePage]);

  const resetFilters = () => {
    setSearch('');
    setStudentFilter('all');
    setUnitFilter('all');
    setActivityFilter('all');
    setPeriodFilter('all');
    setPage(1);
  };

  const hasActiveFilters =
    search.trim().length > 0 ||
    studentFilter !== 'all' ||
    unitFilter !== 'all' ||
    activityFilter !== 'all' ||
    periodFilter !== 'all';

  const sessionStats = summarizeSessions(filteredSessions);

  const summaryStats: StatCardProps[] = [
    {
      label: locale === 'id' ? 'Total cocok' : 'Matching sessions',
      value: sessionStats.total,
      tone: 'primary',
    },
    {
      label: locale === 'id' ? 'Sesi berskor' : 'Scored sessions',
      value: sessionStats.scored,
    },
    {
      label: locale === 'id' ? 'Menunggu' : 'Pending',
      value: sessionStats.pending,
    },
    {
      label: locale === 'id' ? 'Ditahan (NE)' : 'Withheld (NE)',
      value: sessionStats.withheld,
    },
    {
      label: locale === 'id' ? 'Gagal / dibatalkan' : 'Failed / cancelled',
      value: sessionStats.failedOrCancelled,
      tone: 'muted',
    },
    {
      label: locale === 'id' ? 'Tanpa skor' : 'Without score',
      value: sessionStats.withoutScore,
      tone: 'muted',
    },
  ];

  const columns: DataTableColumn<PrototypeSession>[] = [
    {
      id: 'student',
      header: copy.results.columns.student,
      isRowHeader: true,
      cell: (session) => {
        const studentName =
          studentNameBySlug.get(session.ownerSlug) ?? session.ownerSlug;
        return (
          <div className="space-y-0.5">
            <Link
              href={localeHref(`/admin/users/${session.ownerSlug}`, locale)}
              className="inline-flex min-h-11 min-w-11 items-center font-semibold text-foreground underline-offset-4 hover:text-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring md:min-h-0 md:min-w-0"
            >
              {studentName}
            </Link>
            <p className="text-xs text-muted-foreground">{session.slug}</p>
          </div>
        );
      },
    },
    {
      id: 'activity',
      header: copy.results.columns.activity,
      cell: (session) => (
        <ActivityTypeBadge
          locale={locale}
          activityType={session.activityType}
        />
      ),
    },
    {
      id: 'unitScenario',
      header: copy.results.columns.unitScenario,
      cell: (session) => (
        <div className="space-y-0.5">
          <p className="font-medium text-foreground">{session.scenarioTitle}</p>
          <p className="text-xs text-muted-foreground">{session.unitTitle}</p>
        </div>
      ),
    },
    {
      id: 'status',
      header: copy.results.columns.status,
      cell: (session) => {
        const summary = toSessionSummary(session);
        return (
          <div className="flex flex-wrap gap-1.5">
            <StatusBadge
              status={
                summary.status.interactionStatus === 'created'
                  ? 'pending'
                  : summary.status.interactionStatus
              }
              label={
                summary.status.interactionStatus === 'created'
                  ? locale === 'id'
                    ? 'Dibuat'
                    : 'Created'
                  : undefined
              }
              locale={locale}
            />
            {summary.status.assessmentStatus ? (
              <StatusBadge
                status={
                  summary.status.assessmentStatus === 'not_applicable'
                    ? 'unavailable'
                    : summary.status.assessmentStatus
                }
                label={
                  summary.status.assessmentStatus === 'not_applicable'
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
      cell: (session) => (
        <span
          className={
            session.finalScore !== null
              ? 'font-semibold tabular-nums text-foreground'
              : 'text-sm text-muted-foreground'
          }
        >
          {session.finalScore !== null
            ? session.finalScore
            : copy.common.noScoreRecorded}
        </span>
      ),
    },
    {
      id: 'createdAt',
      header: copy.results.columns.createdAt,
      cell: (session) => (
        <span className="text-xs text-muted-foreground">
          {formatUtcTimestamp(session.createdAt, locale)}
        </span>
      ),
    },
    {
      id: 'action',
      header: copy.results.columns.action,
      align: 'right',
      cell: (session) => (
        <Button asChild variant="outline" size="sm">
          <Link href={localeHref(`/admin/results/${session.slug}`, locale)}>
            {copy.results.inspectAction}
          </Link>
        </Button>
      ),
    },
  ];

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
                disabled
                aria-describedby={csvNoteId}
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

      <FilterBar
        locale={locale}
        search={{
          value: search,
          onChange: (value) => {
            setSearch(value);
            setPage(1);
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
              ...users
                .filter((u) => u.role === 'student')
                .map((u) => ({ value: u.slug, label: u.name })),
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
              ...units.map((u) => ({ value: u.slug, label: u.title })),
            ],
            onChange: (value) => {
              setUnitFilter(value);
              setPage(1);
            },
          },
          {
            id: 'results-activity',
            label: copy.results.activityFilterLabel,
            value: activityFilter,
            options: [
              { value: 'all', label: copy.results.allOption },
              { value: 'conversation', label: 'AI Conversation' },
              { value: 'activity', label: 'AI Activity' },
              { value: 'vocab_focus', label: 'Vocab Focus' },
            ],
            onChange: (value) => {
              setActivityFilter(value as 'all' | PrototypeActivityType);
              setPage(1);
            },
          },
          {
            id: 'results-period',
            label: copy.results.periodFilterLabel,
            value: periodFilter,
            options: [
              { value: 'all', label: copy.results.periods.all },
              { value: 'last_24h', label: copy.results.periods.last_24h },
              { value: 'last_7d', label: copy.results.periods.last_7d },
              { value: 'older', label: copy.results.periods.older },
            ],
            onChange: (value) => {
              setPeriodFilter(value as PeriodFilter);
              setPage(1);
            },
          },
        ]}
        hasActiveFilters={hasActiveFilters}
        onReset={resetFilters}
      />

      <SectionCard
        title={copy.results.statsTitle}
        description={copy.results.statsDescription}
      >
        <MetricGrid
          items={summaryStats}
          columns={3}
          ariaLabel={copy.results.statsTitle}
        />
      </SectionCard>

      <SectionCard title={copy.results.tableCaption}>
        <div className="space-y-4">
          <DataTable
            columns={columns}
            rows={pagedSessions}
            getRowKey={(session) => session.slug}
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
                      {locale === 'id' ? 'Atur ulang filter' : 'Reset filters'}
                    </Button>
                  ) : undefined
                }
              />
            }
          />
          {filteredSessions.length > 0 ? (
            <Pagination
              mode="offset"
              page={safePage}
              totalPages={totalPages}
              totalItems={filteredSessions.length}
              onPageChange={setPage}
              locale={locale}
            />
          ) : null}
        </div>
      </SectionCard>
    </div>
  );
}
