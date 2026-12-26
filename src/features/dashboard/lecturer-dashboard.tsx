'use client';

import * as React from 'react';
import Link from 'next/link';
import {
  Activity,
  Award,
  BookOpen,
  Calendar,
  CheckCircle2,
  Settings2,
  Users,
} from 'lucide-react';
import { cn } from '@/lib/ui/cn';
import { getUiCopy } from '@/lib/ui/i18n';
import type { UiLocale } from '@/lib/ui/types';
import { localeHref } from '@/features/application/locale';
import { PageHeader } from '@/components/layout/page-header';
import {
  ACTIVITY_ICON,
  ACTIVITY_TINT_CLASS,
} from '@/components/patterns/activity-badge';
import {
  DataTable,
  MetricGrid,
  RowActionLink,
  SectionCard,
  SectionHeader,
  StatusBadge,
  Tabs,
  type DataTableColumn,
  type StatCardProps,
  type TabItem,
} from '@/components/patterns';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, cardVariants } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { getLecturerDashboardCopy } from './lecturer-dashboard-copy';
import {
  ActivityTypeBadge,
  DashboardStateView,
  SessionOutcomeDisplay,
  formatAttemptTimestamp,
  formatZonedTimestamp,
  splitSyntheticTitle,
} from './dashboard-shared';
import {
  CefrDistributionChart,
  DailyActivityTrendChart,
  OutcomeDistributionChart,
  ScoreSeriesChart,
  UnitActivityChart,
  type OutcomeSegmentInput,
} from './lecturer-dashboard-charts';
import {
  toUiIdentity,
  type ActivityType,
  type DashboardIdentity,
  type DashboardState,
  type LecturerDashboardData,
  type LecturerStudentStat,
  type LecturerUnitStat,
} from './types';
import {
  TIME_ZONE_LABELS,
  zonedDateString,
  type TimeZone,
} from '@/lib/time-zone';
import { useTimeZone } from '@/lib/ui/time-zone-context';

function displayComparisonKey(comparisonKey: string): string {
  const parts = comparisonKey.split(':');
  const last = parts[parts.length - 1];
  if (parts.length > 1 && (last === 'synthetic' || last === 'real')) {
    return parts.slice(0, -1).join(':');
  }
  return comparisonKey;
}
export type PeriodPreset = 'all' | '7d' | '30d' | 'custom';

export interface LecturerPeriodFilterProps {
  fromDate: string;
  toDate: string;
  onFromDateChange: (value: string) => void;
  onToDateChange: (value: string) => void;
  onClear: () => void;
  activePreset?: PeriodPreset;
  onSelectPreset?: (preset: Exclude<PeriodPreset, 'custom'>) => void;
}

export interface LecturerDashboardProps {
  profile?: DashboardIdentity;
  identity?: DashboardIdentity;
  locale?: UiLocale;
  data?: LecturerDashboardData | null;
  state?: DashboardState;
  isLoading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  availableRoutes?: readonly string[];
  resolveResultHref?: (canonicalSessionSlug: string) => string;
  periodFilter?: LecturerPeriodFilterProps;
  resultsHref?: string;
  previewControls?: React.ReactNode;
  onPreviewDetail?: (kind: 'student' | 'unit' | 'result', slug: string) => void;
  overallDescription?: string;
  className?: string;
}

const DEFAULT_LECTURER_ROUTES = [
  '/admin',
  '/admin/learning',
  '/admin/learning/create',
  '/admin/banners',
  '/admin/users',
  '/admin/results',
  '/admin/settings',
] as const;

const ACTIVITY_CARD_TONE: Record<
  ActivityType,
  'conversation' | 'ai-activity' | 'vocab-focus'
> = {
  conversation: 'conversation',
  activity: 'ai-activity',
  vocab_focus: 'vocab-focus',
};

const WORKSPACE_TILE_STYLE: Record<ActivityType, string> = {
  conversation:
    'border-[var(--activity-conversation-line)] bg-[var(--activity-conversation-soft)] text-[var(--activity-conversation-ink)]',
  activity:
    'border-[var(--activity-ai-line)] bg-[var(--activity-ai-soft)] text-[var(--activity-ai-ink)]',
  vocab_focus:
    'border-[var(--activity-vocab-line)] bg-[var(--activity-vocab-soft)] text-[var(--activity-vocab-ink)]',
};

const ACTIVITY_BAR_FILL: Record<ActivityType, string> = {
  conversation: 'bg-[var(--activity-conversation-ink)]',
  activity: 'bg-[var(--activity-ai-ink)]',
  vocab_focus: 'bg-[var(--activity-vocab-ink)]',
};

function resolvePresetFromDates(
  fromDate: string,
  toDate: string,
  timeZone: TimeZone,
): PeriodPreset {
  if (!fromDate && !toDate) return 'all';
  const today = zonedDateString(timeZone);
  if (toDate === today && fromDate === zonedDateString(timeZone, -6))
    return '7d';
  if (toDate === today && fromDate === zonedDateString(timeZone, -29))
    return '30d';
  return 'custom';
}

function MonitoringSection({
  title,
  description,
  actions,
  children,
}: {
  title: string;
  description: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  const headingId = React.useId();
  return (
    <section aria-labelledby={headingId} className="space-y-4">
      <SectionHeader
        id={headingId}
        title={title}
        description={description}
        actions={actions}
      />
      {children}
    </section>
  );
}

export function LecturerDashboard({
  profile,
  identity,
  locale = 'en',
  data,
  state = 'ready',
  isLoading = false,
  error = null,
  onRetry,
  availableRoutes,
  resolveResultHref,
  periodFilter,
  resultsHref,
  previewControls,
  onPreviewDetail,
  overallDescription,
  className,
}: LecturerDashboardProps) {
  const timeZone = useTimeZone();
  const copy = getLecturerDashboardCopy(locale, TIME_ZONE_LABELS[timeZone]);
  const uiCopy = getUiCopy(locale);
  const actor = profile ?? identity;
  const resolvedIdentity = actor ? toUiIdentity(actor) : null;
  const availableSet = React.useMemo(
    () => new Set(availableRoutes ?? DEFAULT_LECTURER_ROUTES),
    [availableRoutes],
  );

  const effectiveState: DashboardState = !resolvedIdentity
    ? 'error'
    : isLoading
      ? 'loading'
      : error
        ? 'error'
        : state === 'empty' || data === null
          ? 'empty'
          : state;

  const resolvedData = effectiveState === 'ready' ? (data ?? null) : null;

  const canManageLearning = availableSet.has('/admin/learning');
  const canManageUsers = availableSet.has('/admin/users');
  const canViewResults = availableSet.has('/admin/results');

  const activePreset = React.useMemo(() => {
    if (!periodFilter) return 'all' as const;
    return (
      periodFilter.activePreset ??
      resolvePresetFromDates(
        periodFilter.fromDate,
        periodFilter.toDate,
        timeZone,
      )
    );
  }, [periodFilter, timeZone]);

  const handlePresetClick = React.useCallback(
    (preset: Exclude<PeriodPreset, 'custom'>) => {
      if (!periodFilter) return;
      if (periodFilter.onSelectPreset) {
        periodFilter.onSelectPreset(preset);
        return;
      }
      if (preset === 'all') {
        periodFilter.onClear();
        return;
      }
      const today = zonedDateString(timeZone);
      const from = zonedDateString(timeZone, preset === '7d' ? -6 : -29);
      periodFilter.onFromDateChange(from);
      periodFilter.onToDateChange(today);
    },
    [periodFilter, timeZone],
  );

  const activePeriodText = React.useMemo(() => {
    const period = resolvedData?.reportingPeriod;
    if (!period || (period.from === null && period.to === null)) {
      if (periodFilter && (periodFilter.fromDate || periodFilter.toDate)) {
        return `${periodFilter.fromDate || '…'} – ${periodFilter.toDate || '…'} ${TIME_ZONE_LABELS[timeZone]}`;
      }
      return copy.lecturer.allTimePeriodLabel;
    }
    return `${period.from ? formatZonedTimestamp(period.from, locale, timeZone) : copy.lecturer.allTimePeriodLabel} – ${period.to ? formatZonedTimestamp(period.to, locale, timeZone) : copy.lecturer.allTimePeriodLabel}`;
  }, [
    copy.lecturer,
    locale,
    periodFilter,
    resolvedData?.reportingPeriod,
    timeZone,
  ]);

  const kpiItems = React.useMemo<StatCardProps[]>(() => {
    if (!resolvedData) return [];
    const { summary, workspaceSummary } = resolvedData;
    const total = summary.totalSessions;
    const scored = summary.scoredSessionCount;
    const nonScored = Math.max(0, total - scored);
    const completed = summary.completedInteractionCount;
    const completionRate =
      total > 0 ? Math.round((completed / total) * 100) : 0;
    const totalUnits =
      workspaceSummary.publishedUnits + workspaceSummary.draftUnits;

    return [
      {
        label: copy.lecturer.participatingStudentsLabel,
        value: summary.participantCount,
        helperText: copy.lecturer.ofActiveStudentsHelper(
          workspaceSummary.activeStudents,
        ),
        icon: <Users className="size-4" />,
        tone: 'secondary',
      },
      {
        label: copy.common.totalSessionsLabel,
        value: total,
        helperText: copy.lecturer.completedInteractionsHelper(
          completed,
          completionRate,
        ),
        icon: <Activity className="size-4" />,
        tone: 'vocab-focus',
      },
      {
        label: copy.common.scoredSessionsLabel,
        value: scored,
        helperText: copy.lecturer.nonScoredHelper(nonScored),
        icon: <CheckCircle2 className="size-4" />,
        tone: 'ai-activity',
      },
      {
        label: copy.lecturer.catalogReadinessLabel,
        value: workspaceSummary.publishedUnits,
        helperText: copy.lecturer.catalogReadinessHelper(
          workspaceSummary.publishedUnits,
          totalUnits,
          workspaceSummary.publishedScenarios,
          workspaceSummary.activeBanners,
        ),
        icon: <BookOpen className="size-4" />,
        tone: 'conversation',
      },
    ];
  }, [copy.common, copy.lecturer, resolvedData]);

  const outcomeSegments = React.useMemo<OutcomeSegmentInput[]>(() => {
    const summary = resolvedData?.summary;
    if (!summary) return [];
    const scored = summary.scoredSessionCount;
    const pending =
      Number(summary.statusCounts.assessment.pending ?? '0') +
      Number(summary.statusCounts.assessment.processing ?? '0');
    const withheld = Number(summary.statusCounts.assessment.withheld ?? '0');
    const failedOrCancelled =
      Number(summary.statusCounts.interaction.failed ?? '0') +
      Number(summary.statusCounts.interaction.cancelled ?? '0');
    const otherUnscored = Math.max(
      0,
      summary.totalSessions - (scored + pending + withheld + failedOrCancelled),
    );
    const base: OutcomeSegmentInput[] = [
      {
        id: 'scored',
        label: copy.lecturer.outcomeSegments.scored,
        value: scored,
      },
      {
        id: 'pending',
        label: copy.lecturer.outcomeSegments.pending,
        value: pending,
      },
      {
        id: 'withheld',
        label: copy.lecturer.outcomeSegments.withheld,
        value: withheld,
      },
      {
        id: 'failedOrCancelled',
        label: copy.lecturer.outcomeSegments.failedOrCancelled,
        value: failedOrCancelled,
      },
    ];
    if (otherUnscored > 0) {
      base.push({
        id: 'otherUnscored',
        label: copy.lecturer.outcomeSegments.otherUnscored,
        value: otherUnscored,
      });
    }
    return base;
  }, [copy.lecturer.outcomeSegments, resolvedData?.summary]);

  const studentColumns = React.useMemo<DataTableColumn<LecturerStudentStat>[]>(
    () => [
      {
        id: 'participant',
        header: copy.lecturer.columns.participant,
        isRowHeader: true,
        enableSorting: true,
        sortValue: (row) => row.studentLabel,
        cell: (row) => (
          <div className="space-y-0.5">
            <p className="font-medium text-foreground">{row.studentLabel}</p>
            <p className="text-xs text-muted-foreground">{row.studentSlug}</p>
          </div>
        ),
      },
      {
        id: 'sessions',
        header: copy.lecturer.columns.sessions,
        align: 'right',
        enableSorting: true,
        sortValue: (row) => row.sessionCount,
        cell: (row) => row.sessionCount,
      },
      {
        id: 'conversation',
        header: copy.lecturer.columns.conversation,
        align: 'right',
        enableSorting: true,
        sortValue: (row) => row.conversationSessions,
        cell: (row) => row.conversationSessions,
      },
      {
        id: 'activity',
        header: copy.lecturer.columns.activity,
        align: 'right',
        enableSorting: true,
        sortValue: (row) => row.activitySessions,
        cell: (row) => row.activitySessions,
      },
      {
        id: 'vocabFocus',
        header: copy.lecturer.columns.vocabFocus,
        align: 'right',
        enableSorting: true,
        sortValue: (row) => row.vocabFocusSessions,
        cell: (row) => row.vocabFocusSessions,
      },
      {
        id: 'nonScored',
        header: copy.lecturer.columns.nonScored,
        align: 'right',
        enableSorting: true,
        sortValue: (row) => row.nonScoredSessions,
        cell: (row) => (
          <span className="text-muted-foreground">{row.nonScoredSessions}</span>
        ),
      },
      {
        id: 'lastActivity',
        header: copy.lecturer.columns.lastActivity,
        enableSorting: true,
        sortValue: (row) => row.lastActivityAt,
        cell: (row) => (
          <span className="text-xs text-muted-foreground">
            {formatZonedTimestamp(row.lastActivityAt, locale, timeZone)}
          </span>
        ),
      },
      ...(canManageUsers
        ? [
            {
              id: 'action',
              header: copy.lecturer.columns.action,
              align: 'right' as const,
              hideable: false,
              cell: (row: LecturerStudentStat) => (
                <div className="flex justify-end">
                  {onPreviewDetail ? (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        onPreviewDetail('student', row.studentSlug)
                      }
                    >
                      {copy.lecturer.inspectUserAction}
                    </Button>
                  ) : (
                    <RowActionLink
                      href={localeHref(
                        `/admin/users/${row.studentSlug}`,
                        locale,
                      )}
                      label={copy.lecturer.inspectUserAction}
                    />
                  )}
                </div>
              ),
            },
          ]
        : []),
    ],
    [canManageUsers, copy.lecturer, locale, onPreviewDetail, timeZone],
  );

  const unitColumns = React.useMemo<DataTableColumn<LecturerUnitStat>[]>(
    () => [
      {
        id: 'unit',
        header: copy.lecturer.columns.unit,
        isRowHeader: true,
        enableSorting: true,
        sortValue: (row) => splitSyntheticTitle(row.unitTitle),
        cell: (row) => (
          <div className="space-y-0.5">
            <p className="font-medium text-foreground">
              {splitSyntheticTitle(row.unitTitle)}
            </p>
            <p className="text-xs text-muted-foreground">
              {copy.lecturer.columns.scenarios}:{' '}
              {row.scenarioCount ?? copy.common.unavailableLabel}
            </p>
          </div>
        ),
      },
      {
        id: 'status',
        header: copy.lecturer.columns.status,
        enableSorting: true,
        sortValue: (row) => row.publicationStatus,
        cell: (row) => (
          <StatusBadge status={row.publicationStatus} locale={locale} />
        ),
      },
      {
        id: 'sessions',
        header: copy.lecturer.columns.sessions,
        align: 'right',
        enableSorting: true,
        sortValue: (row) => row.sessionCount,
        cell: (row) => row.sessionCount,
      },
      {
        id: 'conversation',
        header: copy.lecturer.columns.conversation,
        align: 'right',
        enableSorting: true,
        sortValue: (row) => row.conversationSessions,
        cell: (row) => row.conversationSessions,
      },
      {
        id: 'activity',
        header: copy.lecturer.columns.activity,
        align: 'right',
        enableSorting: true,
        sortValue: (row) => row.activitySessions,
        cell: (row) => row.activitySessions,
      },
      {
        id: 'vocabFocus',
        header: copy.lecturer.columns.vocabFocus,
        align: 'right',
        enableSorting: true,
        sortValue: (row) => row.vocabFocusSessions,
        cell: (row) => row.vocabFocusSessions,
      },
      ...(canManageLearning
        ? [
            {
              id: 'action',
              header: copy.lecturer.columns.action,
              align: 'right' as const,
              hideable: false,
              cell: (row: LecturerUnitStat) => (
                <div className="flex justify-end">
                  {onPreviewDetail ? (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => onPreviewDetail('unit', row.unitSlug)}
                    >
                      {copy.lecturer.manageUnitAction}
                    </Button>
                  ) : (
                    <RowActionLink
                      href={localeHref(row.href, locale)}
                      label={copy.lecturer.manageUnitAction}
                      icon={<Settings2 aria-hidden="true" />}
                    />
                  )}
                </div>
              ),
            },
          ]
        : []),
    ],
    [
      canManageLearning,
      copy.common.unavailableLabel,
      copy.lecturer,
      locale,
      onPreviewDetail,
    ],
  );

  const monitoringTabs = React.useMemo<TabItem[]>(() => {
    if (!resolvedData) return [];
    return [
      {
        id: 'units',
        label: copy.lecturer.unitsTabLabel,
        tone: 'peach',
        badge: (
          <Badge variant="vocab-focus" size="sm">
            {resolvedData.unitStatistics.length}
          </Badge>
        ),
        content: (
          <div className="space-y-3">
            <DataTable
              columns={unitColumns}
              rows={resolvedData.unitStatistics}
              getRowKey={(row) => row.unitSlug}
              caption={copy.lecturer.unitStatsTitle}
              variant="compact"
              mobileLayout="scroll"
              locale={locale}
              preferences={{ tableId: 'lecturer-dashboard-units' }}
            />
            {resolvedData.tableLimits.unitStatistics.truncated ? (
              <p
                role="status"
                className="text-xs leading-relaxed text-muted-foreground"
              >
                {copy.lecturer.boundedTableNotice(
                  resolvedData.tableLimits.unitStatistics.returnedCount,
                  resolvedData.tableLimits.unitStatistics.totalCount,
                )}{' '}
                {canManageLearning ? (
                  <Link
                    href={localeHref('/admin/learning', locale)}
                    className="font-medium text-secondary underline-offset-4 hover:underline"
                  >
                    {copy.lecturer.manageLearningAction}
                  </Link>
                ) : null}
              </p>
            ) : null}
          </div>
        ),
      },
      {
        id: 'participants',
        label: copy.lecturer.participantsTabLabel,
        tone: 'mint',
        badge: (
          <Badge variant="ai-activity" size="sm">
            {resolvedData.studentStatistics.length}
          </Badge>
        ),
        content: (
          <div className="space-y-3">
            <DataTable
              columns={studentColumns}
              rows={resolvedData.studentStatistics}
              getRowKey={(row) => row.studentSlug}
              caption={copy.lecturer.studentStatsTitle}
              variant="compact"
              mobileLayout="cards"
              locale={locale}
              preferences={{ tableId: 'lecturer-dashboard-students' }}
            />
            {resolvedData.tableLimits.studentStatistics.truncated ? (
              <p
                role="status"
                className="text-xs leading-relaxed text-muted-foreground"
              >
                {copy.lecturer.boundedTableNotice(
                  resolvedData.tableLimits.studentStatistics.returnedCount,
                  resolvedData.tableLimits.studentStatistics.totalCount,
                )}{' '}
                {canManageUsers ? (
                  <Link
                    href={localeHref('/admin/users', locale)}
                    className="font-medium text-secondary underline-offset-4 hover:underline"
                  >
                    {copy.lecturer.manageUsersAction}
                  </Link>
                ) : null}
              </p>
            ) : null}
          </div>
        ),
      },
    ];
  }, [
    canManageLearning,
    canManageUsers,
    copy.lecturer,
    locale,
    resolvedData,
    studentColumns,
    unitColumns,
  ]);

  const workspaceTiles = React.useMemo(() => {
    const ws = resolvedData?.workspaceSummary;
    if (!ws) return [];
    return [
      {
        label: copy.lecturer.workspaceMetrics.activeStudents,
        value: ws.activeStudents,
        sub: `${copy.lecturer.workspaceMetrics.inactiveStudents}: ${ws.inactiveStudents}`,
        activityType: 'conversation' as const,
      },
      {
        label: copy.lecturer.workspaceMetrics.activeLecturers,
        value: ws.activeLecturers,
        sub: `${copy.lecturer.workspaceMetrics.pendingInvitations}: ${ws.pendingInvitations}`,
        activityType: 'activity' as const,
      },
      {
        label: copy.lecturer.workspaceMetrics.publishedUnits,
        value: ws.publishedUnits,
        sub: `${copy.lecturer.workspaceMetrics.draftUnits}: ${ws.draftUnits}`,
        activityType: 'vocab_focus' as const,
      },
      {
        label: copy.lecturer.workspaceMetrics.publishedScenarios,
        value: ws.publishedScenarios,
        sub: `${copy.lecturer.workspaceMetrics.draftScenarios}: ${ws.draftScenarios}`,
        activityType: 'activity' as const,
      },
      {
        label: copy.lecturer.workspaceMetrics.activeBanners,
        value: `${ws.activeBanners}/${ws.totalBanners}`,
        sub: undefined,
        activityType: 'vocab_focus' as const,
      },
    ];
  }, [copy.lecturer.workspaceMetrics, resolvedData?.workspaceSummary]);

  const overallHeadingId = React.useId();
  const activityHeadingId = React.useId();

  return (
    <div className={cn('space-y-6 sm:space-y-8', className)}>
      <PageHeader
        title={
          resolvedIdentity
            ? `${copy.lecturer.welcomePrefix} ${resolvedIdentity.displayName}`
            : copy.lecturer.pageTitle
        }
        description={copy.lecturer.welcomeSubtitle}
        status={
          resolvedIdentity ? (
            <Badge variant="secondary">
              {uiCopy.roles[resolvedIdentity.role]}
            </Badge>
          ) : null
        }
      />

      {previewControls}

      {periodFilter ? (
        <Card variant="subtle" className="bg-card/85">
          <CardContent className="flex flex-col gap-4 pt-4 sm:pt-5">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <Calendar
                    className="size-4 text-primary"
                    aria-hidden="true"
                  />
                  <span className="text-sm font-semibold text-foreground">
                    {copy.lecturer.periodFilterTitle}
                  </span>
                  <Badge variant="neutral" size="sm">
                    {copy.lecturer.activePeriodLabel}: {activePeriodText}
                  </Badge>
                </div>
                <div
                  role="group"
                  aria-label={copy.lecturer.periodFilterTitle}
                  className="flex flex-wrap items-center gap-2"
                >
                  {(['all', '7d', '30d'] as const).map((preset) => {
                    const selected = activePreset === preset;
                    return (
                      <Button
                        key={preset}
                        type="button"
                        size="sm"
                        variant={selected ? 'secondary' : 'outline'}
                        aria-pressed={selected}
                        onClick={() => handlePresetClick(preset)}
                      >
                        {copy.lecturer.periodPresets[preset]}
                      </Button>
                    );
                  })}
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-[minmax(0,11rem)_minmax(0,11rem)_auto] sm:items-end">
                <div className="space-y-1">
                  <Label
                    htmlFor="lecturer-period-from"
                    className="text-xs text-muted-foreground"
                  >
                    {copy.lecturer.periodFromLabel}
                  </Label>
                  <Input
                    id="lecturer-period-from"
                    type="date"
                    value={periodFilter.fromDate}
                    onChange={(event) =>
                      periodFilter.onFromDateChange(event.target.value)
                    }
                  />
                </div>
                <div className="space-y-1">
                  <Label
                    htmlFor="lecturer-period-to"
                    className="text-xs text-muted-foreground"
                  >
                    {copy.lecturer.periodToLabel}
                  </Label>
                  <Input
                    id="lecturer-period-to"
                    type="date"
                    value={periodFilter.toDate}
                    onChange={(event) =>
                      periodFilter.onToDateChange(event.target.value)
                    }
                  />
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={periodFilter.onClear}
                >
                  {copy.lecturer.clearPeriodAction}
                </Button>
              </div>
            </div>
            <p className="text-xs leading-relaxed text-muted-foreground">
              {copy.lecturer.periodNote}
            </p>
          </CardContent>
        </Card>
      ) : null}

      {effectiveState !== 'ready' || !resolvedData ? (
        <DashboardStateView
          state={effectiveState === 'ready' ? 'empty' : effectiveState}
          loadingLabel={copy.lecturer.loadingLabel}
          emptyTitle={copy.lecturer.emptyTitle}
          emptyDescription={copy.lecturer.emptyDescription}
          errorTitle={copy.lecturer.errorTitle}
          errorDescription={error ?? copy.lecturer.errorDescription}
          locale={locale}
          onRetry={onRetry}
        />
      ) : (
        <>
          <section aria-labelledby={overallHeadingId} className="space-y-4">
            <SectionHeader
              id={overallHeadingId}
              title={copy.lecturer.overallTitle}
              description={
                overallDescription ?? copy.lecturer.overallDescription
              }
              actions={
                <Badge variant="neutral" size="sm">
                  {copy.lecturer.calculatedAtLabel}:{' '}
                  {formatZonedTimestamp(
                    resolvedData.calculatedAt,
                    locale,
                    timeZone,
                  )}
                </Badge>
              }
            />

            <MetricGrid columns={4} items={kpiItems} />

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-card px-4 py-3 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                {Object.entries(resolvedData.summary.statusCounts.assessment)
                  .filter(([, count]) => count !== undefined)
                  .map(([status, count]) => (
                    <Badge key={status} variant="neutral" size="sm">
                      {copy.common.assessmentStatusLabels[
                        status as keyof typeof copy.common.assessmentStatusLabels
                      ] ?? status}
                      {': '}
                      {count}
                    </Badge>
                  ))}
              </div>
              <p className="text-muted-foreground">
                {copy.common.noCombinedScoreNote}
              </p>
            </div>
          </section>

          <div className="grid gap-6 lg:grid-cols-12">
            <SectionCard
              className="lg:col-span-7"
              title={copy.lecturer.trendTitle}
              description={copy.lecturer.trendDescription}
            >
              <DailyActivityTrendChart
                data={resolvedData.dailyActivityTrend}
                locale={locale}
                activityLabels={copy.common.activityLabels}
                sessionsAxisLabel={copy.lecturer.trendSessionsAxisLabel}
                ariaLabel={copy.lecturer.trendChartAriaLabel}
                emptyLabel={copy.lecturer.trendEmptyLabel}
              />
              {resolvedData.tableLimits.dailyActivityTrend.truncated ? (
                <p
                  role="status"
                  className="mt-3 text-xs leading-relaxed text-muted-foreground"
                >
                  {copy.lecturer.trendTruncatedNotice(
                    resolvedData.tableLimits.dailyActivityTrend.returnedCount,
                    resolvedData.tableLimits.dailyActivityTrend.totalCount,
                  )}
                </p>
              ) : null}
            </SectionCard>

            <SectionCard
              className="lg:col-span-5"
              title={copy.lecturer.outcomeTitle}
              description={copy.lecturer.outcomeDescription}
            >
              <div className="space-y-4">
                <OutcomeDistributionChart
                  segments={outcomeSegments}
                  totalSessions={resolvedData.summary.totalSessions}
                  totalLabel={copy.lecturer.outcomeTotalLabel}
                  ariaLabel={copy.lecturer.outcomeChartAriaLabel}
                  emptyLabel={copy.lecturer.emptyTitle}
                />
                <p className="text-xs leading-relaxed text-muted-foreground">
                  {copy.lecturer.outcomeNonScoredNote}
                </p>
              </div>
            </SectionCard>
          </div>

          <section aria-labelledby={activityHeadingId} className="space-y-4">
            <SectionHeader
              id={activityHeadingId}
              title={copy.lecturer.activityStatsTitle}
              description={copy.lecturer.activityStatsDescription}
              divider
            />
            <div className="grid gap-5 lg:grid-cols-3">
              {resolvedData.activityStatistics.activities.map((item) => {
                const { activityType, statistics } = item;
                const aggregate = statistics.aggregate;
                const scoreSeries = aggregate?.scoreSeries ?? [];
                const total = aggregate
                  ? Number(aggregate.sourceSessionCount)
                  : 0;
                const scored = aggregate
                  ? Number(aggregate.scoredSessionCount)
                  : 0;
                const scoredPercent =
                  total > 0 ? Math.round((scored / total) * 100) : 0;
                const Icon = ACTIVITY_ICON[activityType];

                return (
                  <Card
                    key={activityType}
                    tone={ACTIVITY_CARD_TONE[activityType]}
                    className="flex min-w-0 flex-col justify-between p-4 sm:p-5"
                  >
                    <div className="space-y-4">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span
                            aria-hidden="true"
                            className="flex size-9 shrink-0 items-center justify-center rounded-md border border-border/60 bg-card/90 text-foreground"
                          >
                            <Icon className="size-4" />
                          </span>
                          <div className="min-w-0">
                            <h3 className="text-base font-semibold leading-tight text-foreground">
                              {copy.common.activityLabels[activityType]}
                            </h3>
                            <p className="mt-0.5 text-xs text-muted-foreground">
                              {copy.lecturer.scoredRatioLabel(scored, total)}
                            </p>
                          </div>
                        </div>
                        <StatusBadge
                          status={statistics.status}
                          locale={locale}
                        />
                      </div>

                      <div className="space-y-1.5">
                        <div
                          className="h-2 w-full overflow-hidden rounded-full bg-card/80"
                          aria-hidden="true"
                        >
                          <div
                            className={cn(
                              'h-full rounded-full transition-[width] duration-300',
                              ACTIVITY_BAR_FILL[activityType],
                            )}
                            style={{ width: `${scoredPercent}%` }}
                          />
                        </div>
                        <dl className="grid grid-cols-2 gap-3 text-xs">
                          <div className="rounded-md bg-card/80 px-3 py-2">
                            <dt className="text-muted-foreground">
                              {copy.common.totalSessionsLabel}
                            </dt>
                            <dd className="mt-0.5 text-lg font-semibold tabular-nums text-foreground">
                              {aggregate ? aggregate.sourceSessionCount : 0}
                            </dd>
                          </div>
                          <div className="rounded-md bg-card/80 px-3 py-2">
                            <dt className="text-muted-foreground">
                              {copy.common.scoredSessionsLabel}
                            </dt>
                            <dd className="mt-0.5 text-lg font-semibold tabular-nums text-foreground">
                              {aggregate ? aggregate.scoredSessionCount : 0}
                            </dd>
                          </div>
                        </dl>
                      </div>

                      {scoreSeries.length > 0 ? (
                        <div className="space-y-2">
                          <p className="text-xs font-medium text-muted-foreground">
                            {copy.lecturer.scoreDefinitionsLabel}
                          </p>
                          {scoreSeries.map((series) => (
                            <div
                              key={`${series.activityType}|${series.comparisonKey}|${series.synthetic === true ? 'synthetic' : 'real'}`}
                              className={cn(
                                cardVariants({ variant: 'subtle' }),
                                'space-y-1 bg-card px-3 py-2.5 text-xs',
                              )}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-medium text-muted-foreground">
                                  {copy.common.averageSampleLabel}
                                </span>
                                <span className="text-sm font-bold tabular-nums text-foreground">
                                  {series.averageScore ??
                                    copy.common.noScoreRecorded}
                                </span>
                              </div>
                              {series.synthetic === true ? (
                                <Badge variant="neutral" size="sm">
                                  {copy.lecturer.practiceSeriesLabel}
                                </Badge>
                              ) : null}
                              <p className="break-words text-muted-foreground">
                                {displayComparisonKey(series.comparisonKey)}
                              </p>
                              <p className="leading-relaxed text-muted-foreground">
                                {copy.common.scoreScaleLabel}:{' '}
                                {series.scoreScale.minimum}
                                {locale === 'id' ? ' s.d. ' : ' to '}
                                {series.scoreScale.maximum} (
                                {copy.common.eligibleCountLabel}:{' '}
                                {series.eligibleCount})
                              </p>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p className="rounded-md bg-card/65 px-3 py-2.5 text-xs leading-relaxed text-muted-foreground">
                          {copy.lecturer.noComparableScoresLabel}
                        </p>
                      )}
                    </div>
                  </Card>
                );
              })}
            </div>
          </section>

          <div className="grid gap-6 lg:grid-cols-12">
            <SectionCard
              className="lg:col-span-6"
              title={copy.lecturer.scoreComparisonTitle}
              description={copy.lecturer.scoreComparisonDescription}
            >
              <ScoreSeriesChart
                activityStatistics={resolvedData.activityStatistics}
                activityLabels={copy.common.activityLabels}
                scalePrefix={copy.lecturer.scoreScalePrefix}
                practiceSuffix={copy.lecturer.practiceSeriesSuffix}
                ariaLabel={copy.lecturer.scoreComparisonAriaLabel}
                emptyLabel={copy.lecturer.scoreComparisonEmptyLabel}
              />
            </SectionCard>

            <SectionCard
              className="lg:col-span-6"
              title={copy.lecturer.cefrTitle}
              description={copy.lecturer.cefrDescription}
              badge={
                resolvedData.cefrDistribution.length > 0 ? (
                  <Badge variant="secondary" size="sm">
                    <Award className="size-3.5" aria-hidden="true" />
                    <span>A1–C2</span>
                  </Badge>
                ) : null
              }
            >
              <CefrDistributionChart
                data={resolvedData.cefrDistribution}
                activityLabels={copy.common.activityLabels}
                sessionsAxisLabel={copy.lecturer.trendSessionsAxisLabel}
                ariaLabel={copy.lecturer.cefrChartAriaLabel}
                emptyLabel={copy.lecturer.cefrEmptyLabel}
              />
            </SectionCard>
          </div>

          <SectionCard
            title={copy.lecturer.workspaceTitle}
            description={copy.lecturer.workspaceDescription}
          >
            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
              {workspaceTiles.map((tile) => (
                <div
                  key={tile.label}
                  className={cn(
                    'rounded-md border px-3.5 py-3',
                    WORKSPACE_TILE_STYLE[tile.activityType],
                  )}
                >
                  <dt className="text-xs font-medium text-muted-foreground">
                    {tile.label}
                  </dt>
                  <dd className="mt-1 text-xl font-semibold tracking-tight tabular-nums text-foreground">
                    {tile.value}
                  </dd>
                  {tile.sub ? (
                    <p className="mt-1 text-xs text-muted-foreground">
                      {tile.sub}
                    </p>
                  ) : null}
                </div>
              ))}
            </dl>
          </SectionCard>

          <SectionCard
            title={copy.lecturer.unitChartTitle}
            description={copy.lecturer.unitChartDescription}
            actions={
              canManageLearning ? (
                <Button asChild variant="outline" size="sm">
                  <Link href={localeHref('/admin/learning', locale)}>
                    {copy.lecturer.manageLearningAction}
                  </Link>
                </Button>
              ) : null
            }
          >
            <UnitActivityChart
              units={resolvedData.unitStatistics}
              activityLabels={copy.common.activityLabels}
              sessionsAxisLabel={copy.lecturer.trendSessionsAxisLabel}
              ariaLabel={copy.lecturer.unitChartAriaLabel}
              emptyLabel={copy.lecturer.unitChartEmptyLabel}
            />
            {resolvedData.unitStatistics.filter((u) => u.sessionCount > 0)
              .length > 8 ? (
              <p className="mt-2 text-xs text-muted-foreground">
                {copy.lecturer.unitChartTopNote}
              </p>
            ) : null}
          </SectionCard>

          <MonitoringSection
            title={copy.lecturer.monitoringTitle}
            description={`${copy.lecturer.monitoringDescription} ${copy.lecturer.unitCatalogScopeNote}`}
            actions={
              <div className="flex flex-wrap gap-2">
                {canManageLearning ? (
                  <Button asChild variant="outline" size="sm">
                    <Link href={localeHref('/admin/learning', locale)}>
                      {copy.lecturer.manageLearningAction}
                    </Link>
                  </Button>
                ) : null}
                {canManageUsers ? (
                  <Button asChild variant="outline" size="sm">
                    <Link href={localeHref('/admin/users', locale)}>
                      {copy.lecturer.manageUsersAction}
                    </Link>
                  </Button>
                ) : null}
              </div>
            }
          >
            <Tabs
              ariaLabel={copy.lecturer.monitoringTitle}
              defaultValue="units"
              tone="secondary"
              items={monitoringTabs}
            />
          </MonitoringSection>

          <MonitoringSection
            title={copy.lecturer.recentTitle}
            description={
              resolvedData.summary.totalSessions >
              resolvedData.recentActivities.length
                ? `${copy.lecturer.recentDescription} ${copy.lecturer.recentLimitedNotice(
                    resolvedData.recentActivities.length,
                    resolvedData.summary.totalSessions,
                  )}`
                : copy.lecturer.recentDescription
            }
            actions={
              canViewResults ? (
                <Button asChild variant="outline" size="sm">
                  <Link
                    href={resultsHref ?? localeHref('/admin/results', locale)}
                  >
                    {copy.lecturer.viewResultsAction}
                  </Link>
                </Button>
              ) : null
            }
          >
            <ul className="space-y-3">
              {resolvedData.recentActivities.map((entry) => {
                const activityType = entry.session.status.activityType;
                const Icon = ACTIVITY_ICON[activityType];
                return (
                  <li key={entry.session.status.sessionSlug}>
                    <Card className="transition-[border-color,box-shadow] duration-150 hover:border-foreground/20 hover:shadow-[var(--shadow-raised)]">
                      <div className="flex flex-col gap-3.5 p-4 sm:flex-row sm:items-center sm:justify-between sm:gap-6 sm:px-5 sm:py-4">
                        <div className="flex min-w-0 items-start gap-3.5 sm:items-center">
                          <span
                            aria-hidden="true"
                            className={cn(
                              'flex size-10 shrink-0 items-center justify-center rounded-md',
                              ACTIVITY_TINT_CLASS[activityType],
                            )}
                          >
                            <Icon className="size-4" />
                          </span>
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                              <span className="font-semibold text-foreground">
                                {entry.studentName}
                              </span>
                              <ActivityTypeBadge
                                locale={locale}
                                activityType={activityType}
                                size="sm"
                                showIcon={false}
                              />
                              <time
                                dateTime={entry.session.status.createdAt}
                                title={formatZonedTimestamp(
                                  entry.session.status.createdAt,
                                  locale,
                                  timeZone,
                                )}
                              >
                                {formatAttemptTimestamp(
                                  entry.session.status.createdAt,
                                  locale,
                                  timeZone,
                                )}
                              </time>
                            </div>
                            <p className="text-sm font-semibold text-foreground">
                              {splitSyntheticTitle(entry.session.scenarioTitle)}
                            </p>
                            <p className="text-xs text-muted-foreground">
                              {splitSyntheticTitle(entry.session.unitTitle)}
                            </p>
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/60 pt-3 sm:shrink-0 sm:justify-end sm:border-t-0 sm:pt-0">
                          <SessionOutcomeDisplay
                            locale={locale}
                            summary={entry.session}
                          />
                          {canViewResults && onPreviewDetail ? (
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() =>
                                onPreviewDetail(
                                  'result',
                                  entry.session.status.sessionSlug,
                                )
                              }
                            >
                              {copy.lecturer.inspectResultAction}
                            </Button>
                          ) : canViewResults ? (
                            <Button asChild variant="outline" size="sm">
                              <Link
                                href={
                                  resolveResultHref
                                    ? resolveResultHref(
                                        entry.session.status.sessionSlug,
                                      )
                                    : localeHref(
                                        `/admin/results/${entry.session.status.sessionSlug}`,
                                        locale,
                                      )
                                }
                              >
                                {copy.lecturer.inspectResultAction}
                              </Link>
                            </Button>
                          ) : null}
                        </div>
                      </div>
                    </Card>
                  </li>
                );
              })}
            </ul>
          </MonitoringSection>
        </>
      )}
    </div>
  );
}
