'use client';

import { cardVariants } from '@/components/ui/card';
import * as React from 'react';
import Link from 'next/link';
import { Settings2 } from 'lucide-react';
import { cn } from '@/lib/ui/cn';
import { getUiCopy } from '@/lib/ui/i18n';
import type { UiLocale } from '@/lib/ui/types';
import { localeHref } from '@/features/application/locale';
import { PageHeader } from '@/components/layout/page-header';
import {
  DataTable,
  RowActionLink,
  SectionCard,
  SectionHeader,
  StatusBadge,
  type DataTableColumn,
} from '@/components/patterns';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { getLecturerDashboardCopy } from './lecturer-dashboard-copy';
import {
  ActivityTypeBadge,
  DashboardStateView,
  SessionOutcomeDisplay,
  formatUtcTimestamp,
} from './dashboard-shared';
import {
  toUiIdentity,
  type DashboardIdentity,
  type DashboardState,
  type LecturerDashboardData,
  type LecturerStudentStat,
  type LecturerUnitStat,
} from './types';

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
  periodFilter?: {
    fromDate: string;
    toDate: string;
    onFromDateChange: (value: string) => void;
    onToDateChange: (value: string) => void;
    onClear: () => void;
  };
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
  const copy = getLecturerDashboardCopy(locale);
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
  const activePeriodText = React.useMemo(() => {
    const period = resolvedData?.reportingPeriod;
    if (!period || (period.from === null && period.to === null)) {
      return copy.lecturer.allTimePeriodLabel;
    }
    return `${period.from ? formatUtcTimestamp(period.from, locale) : copy.lecturer.allTimePeriodLabel} – ${period.to ? formatUtcTimestamp(period.to, locale) : copy.lecturer.allTimePeriodLabel}`;
  }, [copy.lecturer, locale, resolvedData?.reportingPeriod]);

  const overallMetricGroups = React.useMemo(() => {
    const summary = resolvedData?.summary;
    if (!summary) return [];
    const total = summary.totalSessions;
    const scored = summary.scoredSessionCount;
    const pending =
      Number(summary.statusCounts.assessment.pending ?? '0') +
      Number(summary.statusCounts.assessment.processing ?? '0');
    const withheld = Number(summary.statusCounts.assessment.withheld ?? '0');
    const failedOrCancelled =
      Number(summary.statusCounts.interaction.failed ?? '0') +
      Number(summary.statusCounts.interaction.cancelled ?? '0');
    return [
      {
        id: 'volume',
        metrics: [
          {
            label: copy.lecturer.participatingStudentsLabel,
            value: summary.participantCount,
          },
          {
            label: copy.common.totalSessionsLabel,
            value: total,
          },
          {
            label: copy.lecturer.completedInteractionsLabel,
            value: summary.completedInteractionCount,
          },
        ],
      },
      {
        id: 'assessment',
        metrics: [
          {
            label: copy.common.scoredSessionsLabel,
            value: scored,
          },
          {
            label: copy.common.nonScoredSessionsLabel,
            value: Math.max(0, total - scored),
          },
          {
            label: copy.common.pendingSessionsLabel,
            value: pending,
          },
        ],
      },
      {
        id: 'outcomes',
        metrics: [
          {
            label: copy.common.withheldSessionsLabel,
            value: withheld,
          },
          {
            label: copy.common.failedOrCancelledLabel,
            value: failedOrCancelled,
          },
        ],
      },
    ];
  }, [copy.common, copy.lecturer, resolvedData]);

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
            {formatUtcTimestamp(row.lastActivityAt, locale)}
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
    [canManageUsers, copy.lecturer, locale, onPreviewDetail],
  );

  const unitColumns = React.useMemo<DataTableColumn<LecturerUnitStat>[]>(
    () => [
      {
        id: 'unit',
        header: copy.lecturer.columns.unit,
        isRowHeader: true,
        enableSorting: true,
        sortValue: (row) => row.unitTitle,
        cell: (row) => (
          <div className="space-y-0.5">
            <p className="font-medium text-foreground">{row.unitTitle}</p>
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

  return (
    <div className={cn('space-y-6', className)}>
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
        <SectionCard
          title={copy.lecturer.periodFilterTitle}
          description={copy.lecturer.periodNote}
        >
          <div className="flex flex-col gap-4">
            <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-end">
              <div className="space-y-1.5">
                <Label htmlFor="lecturer-period-from">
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
              <div className="space-y-1.5">
                <Label htmlFor="lecturer-period-to">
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
                onClick={periodFilter.onClear}
              >
                {copy.lecturer.clearPeriodAction}
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              {copy.lecturer.activePeriodLabel}: {activePeriodText}
            </p>
          </div>
        </SectionCard>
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
          <SectionCard
            title={copy.lecturer.overallTitle}
            description={overallDescription ?? copy.lecturer.overallDescription}
          >
            <div className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2 sm:gap-8">
                {overallMetricGroups.map((group) => (
                  <dl
                    key={group.id}
                    className="grid grid-cols-3 gap-x-4 gap-y-3"
                  >
                    {group.metrics.map((metric) => (
                      <div key={metric.label} className="min-w-0 space-y-1">
                        <dt className="text-xs font-medium leading-snug text-muted-foreground">
                          {metric.label}
                        </dt>
                        <dd className="text-xl font-semibold leading-tight tracking-tight text-foreground tabular-nums sm:text-2xl">
                          {metric.value}
                        </dd>
                      </div>
                    ))}
                  </dl>
                ))}
              </div>
              <div className="flex flex-wrap gap-2">
                {Object.entries(resolvedData.summary.statusCounts.assessment)
                  .filter(([, count]) => count !== undefined)
                  .map(([status, count]) => (
                    <Badge key={status} variant="neutral">
                      {copy.common.assessmentStatusLabels[
                        status as keyof typeof copy.common.assessmentStatusLabels
                      ] ?? status}
                      {': '}
                      {count}
                    </Badge>
                  ))}
              </div>
              <p className="text-xs leading-relaxed text-muted-foreground">
                {copy.lecturer.calculatedAtLabel}:{' '}
                {formatUtcTimestamp(resolvedData.calculatedAt, locale)}
              </p>
              <p className="text-xs leading-relaxed text-muted-foreground">
                {copy.common.noCombinedScoreNote}
              </p>
            </div>
          </SectionCard>

          <SectionCard
            title={copy.lecturer.activityStatsTitle}
            description={copy.lecturer.activityStatsDescription}
          >
            <div className="grid gap-6 md:grid-cols-3">
              {resolvedData.activityStatistics.activities.map((item) => {
                const { activityType, statistics } = item;
                const aggregate = statistics.aggregate;
                const scoreSeries = aggregate?.scoreSeries ?? [];
                return (
                  <div key={activityType} className="min-w-0 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-sm font-semibold text-foreground">
                        {copy.common.activityLabels[activityType]}
                      </h3>
                      <StatusBadge status={statistics.status} locale={locale} />
                    </div>
                    {aggregate ? (
                      <dl className="space-y-1.5 text-sm">
                        <div className="flex items-baseline justify-between gap-3">
                          <dt className="text-muted-foreground">
                            {copy.common.totalSessionsLabel}
                          </dt>
                          <dd className="font-semibold text-foreground tabular-nums">
                            {aggregate.sourceSessionCount}
                          </dd>
                        </div>
                        <div className="flex items-baseline justify-between gap-3">
                          <dt className="text-muted-foreground">
                            {copy.common.scoredSessionsLabel}
                          </dt>
                          <dd className="font-semibold text-foreground tabular-nums">
                            {aggregate.scoredSessionCount}
                          </dd>
                        </div>
                      </dl>
                    ) : (
                      <p className="text-sm text-muted-foreground">
                        {copy.common.noScoreRecorded}
                      </p>
                    )}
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
                                {copy.lecturer.syntheticSeriesLabel}
                              </Badge>
                            ) : null}
                            <p className="break-words text-muted-foreground">
                              {series.comparisonKey}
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
                      <p className="text-xs leading-relaxed text-muted-foreground">
                        {copy.lecturer.noComparableScoresLabel}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </SectionCard>

          <MonitoringSection
            title={copy.lecturer.unitStatsTitle}
            description={`${copy.lecturer.unitStatsDescription} ${copy.lecturer.unitCatalogScopeNote}`}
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
                className="mt-3 text-xs leading-relaxed text-muted-foreground"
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
          </MonitoringSection>

          <MonitoringSection
            title={copy.lecturer.studentStatsTitle}
            description={copy.lecturer.studentStatsDescription}
            actions={
              canManageUsers ? (
                <Button asChild variant="outline" size="sm">
                  <Link href={localeHref('/admin/users', locale)}>
                    {copy.lecturer.manageUsersAction}
                  </Link>
                </Button>
              ) : null
            }
          >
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
                className="mt-3 text-xs leading-relaxed text-muted-foreground"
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
            <ul
              className={cn(
                cardVariants(),
                'divide-y divide-border px-4 sm:px-6',
              )}
            >
              {resolvedData.recentActivities.map((entry) => (
                <li
                  key={entry.session.status.sessionSlug}
                  className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-foreground">
                        {entry.studentName}
                      </span>
                      <ActivityTypeBadge
                        locale={locale}
                        activityType={entry.session.status.activityType}
                      />
                      <span className="text-xs text-muted-foreground">
                        {formatUtcTimestamp(
                          entry.session.status.createdAt,
                          locale,
                        )}
                      </span>
                    </div>
                    <p className="text-sm font-medium text-foreground">
                      {entry.session.scenarioTitle}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {entry.session.unitTitle}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-3">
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
                </li>
              ))}
            </ul>
          </MonitoringSection>
        </>
      )}
    </div>
  );
}
