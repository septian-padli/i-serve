'use client';

import * as React from 'react';
import Link from 'next/link';
import { ChartNoAxesCombined, Plus, Settings } from 'lucide-react';
import { cn } from '@/lib/ui/cn';
import { getUiCopy } from '@/lib/ui/i18n';
import type { UiLocale } from '@/lib/ui/types';
import { localeHref } from '@/features/application/locale';
import { PageHeader } from '@/components/layout/page-header';
import {
  DataTable,
  DemoNotice,
  SectionCard,
  StatusBadge,
  type DataTableColumn,
} from '@/components/patterns';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { getLecturerDashboardCopy } from './lecturer-dashboard-copy';
import {
  ActivityTypeBadge,
  DashboardStateView,
  SessionOutcomeDisplay,
  formatUtcTimestamp,
} from './dashboard-shared';
import { createSyntheticLecturerDashboardFixture } from './synthetic-fixtures';
import {
  toUiIdentity,
  type DashboardIdentity,
  type DashboardState,
  type LecturerDashboardData,
  type SyntheticLecturerStudentStat,
  type SyntheticLecturerUnitStat,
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
  className?: string;
}

const DEFAULT_LECTURER_ROUTES = [
  '/admin',
  '/admin/learning',
  '/admin/learning/create',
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
    <section aria-labelledby={headingId} className="space-y-3">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0 space-y-1">
          <h2
            id={headingId}
            className="text-balance text-xl font-semibold leading-tight tracking-tight text-foreground sm:text-2xl"
          >
            {title}
          </h2>
          <p className="max-w-prose text-sm leading-relaxed text-muted-foreground">
            {description}
          </p>
        </div>
        {actions ? (
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            {actions}
          </div>
        ) : null}
      </div>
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

  const resolvedData =
    effectiveState === 'ready'
      ? (data ?? createSyntheticLecturerDashboardFixture())
      : null;

  const canManageLearning = availableSet.has('/admin/learning');
  const canCreateUnit =
    availableSet.has('/admin/learning/create') || canManageLearning;
  const canManageUsers = availableSet.has('/admin/users');
  const canViewResults = availableSet.has('/admin/results');
  const canOpenSettings = availableSet.has('/admin/settings');

  const overallMetricGroups = React.useMemo(() => {
    const aggregate = resolvedData?.overallStatistics.aggregate;
    if (!aggregate) return [];
    const total = Number(aggregate.sourceSessionCount);
    const scored = Number(aggregate.scoredSessionCount);
    const pending =
      Number(aggregate.statusCounts.assessment.pending ?? '0') +
      Number(aggregate.statusCounts.assessment.processing ?? '0');
    const withheld = Number(aggregate.statusCounts.assessment.withheld ?? '0');
    const failedOrCancelled =
      Number(aggregate.statusCounts.interaction.failed ?? '0') +
      Number(aggregate.statusCounts.interaction.cancelled ?? '0');
    return [
      {
        id: 'volume',
        metrics: [
          {
            label: copy.common.totalSessionsLabel,
            value: total,
          },
          {
            label: copy.common.scoredSessionsLabel,
            value: scored,
          },
          {
            label: copy.common.nonScoredSessionsLabel,
            value: Math.max(0, total - scored),
          },
        ],
      },
      {
        id: 'outcomes',
        metrics: [
          {
            label: copy.common.pendingSessionsLabel,
            value: pending,
          },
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
  }, [copy.common, resolvedData]);

  const studentColumns = React.useMemo<
    DataTableColumn<SyntheticLecturerStudentStat>[]
  >(
    () => [
      {
        id: 'participant',
        header: copy.lecturer.columns.participant,
        isRowHeader: true,
        cell: (row) => (
          <div className="space-y-0.5">
            <p className="font-medium text-foreground">{row.studentLabel}</p>
            <p className="text-xs text-muted-foreground">{row.studentSlug}</p>
          </div>
        ),
      },
      {
        id: 'conversation',
        header: copy.lecturer.columns.conversation,
        align: 'right',
        cell: (row) => row.conversationSessions,
      },
      {
        id: 'activity',
        header: copy.lecturer.columns.activity,
        align: 'right',
        cell: (row) => row.activitySessions,
      },
      {
        id: 'vocabFocus',
        header: copy.lecturer.columns.vocabFocus,
        align: 'right',
        cell: (row) => row.vocabFocusSessions,
      },
      {
        id: 'nonScored',
        header: copy.lecturer.columns.nonScored,
        align: 'right',
        cell: (row) => (
          <span className="text-muted-foreground">{row.nonScoredSessions}</span>
        ),
      },
      {
        id: 'lastActivity',
        header: copy.lecturer.columns.lastActivity,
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
              cell: (row: SyntheticLecturerStudentStat) => (
                <Button asChild variant="outline" size="sm">
                  <Link
                    href={localeHref(`/admin/users/${row.studentSlug}`, locale)}
                  >
                    {copy.lecturer.inspectUserAction}
                  </Link>
                </Button>
              ),
            },
          ]
        : []),
    ],
    [canManageUsers, copy.lecturer, locale],
  );

  const unitColumns = React.useMemo<
    DataTableColumn<SyntheticLecturerUnitStat>[]
  >(
    () => [
      {
        id: 'unit',
        header: copy.lecturer.columns.unit,
        isRowHeader: true,
        cell: (row) => (
          <div className="space-y-0.5">
            <p className="font-medium text-foreground">{row.unitTitle}</p>
            <p className="text-xs text-muted-foreground">
              {copy.lecturer.columns.scenarios}: {row.scenarioCount}
            </p>
          </div>
        ),
      },
      {
        id: 'status',
        header: copy.lecturer.columns.status,
        cell: (row) => (
          <StatusBadge status={row.publicationStatus} locale={locale} />
        ),
      },
      {
        id: 'conversation',
        header: copy.lecturer.columns.conversation,
        align: 'right',
        cell: (row) => row.conversationSessions,
      },
      {
        id: 'activity',
        header: copy.lecturer.columns.activity,
        align: 'right',
        cell: (row) => row.activitySessions,
      },
      {
        id: 'vocabFocus',
        header: copy.lecturer.columns.vocabFocus,
        align: 'right',
        cell: (row) => row.vocabFocusSessions,
      },
      ...(canManageLearning
        ? [
            {
              id: 'action',
              header: copy.lecturer.columns.action,
              align: 'right' as const,
              cell: (row: SyntheticLecturerUnitStat) => (
                <Button asChild variant="outline" size="sm">
                  <Link href={localeHref(row.href, locale)}>
                    {copy.lecturer.manageUnitAction}
                  </Link>
                </Button>
              ),
            },
          ]
        : []),
    ],
    [canManageLearning, copy.lecturer, locale],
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
        actions={
          resolvedIdentity ? (
            <div className="flex flex-wrap items-center gap-2">
              {canCreateUnit ? (
                <Button asChild size="sm">
                  <Link href={localeHref('/admin/learning/create', locale)}>
                    <Plus className="size-4" aria-hidden="true" />
                    <span>{copy.lecturer.createUnitAction}</span>
                  </Link>
                </Button>
              ) : null}
              {canViewResults ? (
                <Button asChild variant="outline" size="sm">
                  <Link href={localeHref('/admin/results', locale)}>
                    <ChartNoAxesCombined
                      className="size-4"
                      aria-hidden="true"
                    />
                    <span>{copy.lecturer.viewResultsAction}</span>
                  </Link>
                </Button>
              ) : null}
              {canOpenSettings ? (
                <Button asChild variant="ghost" size="sm">
                  <Link href={localeHref('/admin/settings', locale)}>
                    <Settings className="size-4" aria-hidden="true" />
                    <span>{copy.lecturer.settingsAction}</span>
                  </Link>
                </Button>
              ) : null}
            </div>
          ) : null
        }
      />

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
          {resolvedData.fixtureMeta.isSynthetic ? (
            <DemoNotice variant="synthetic" locale={locale} />
          ) : null}

          <SectionCard
            title={copy.lecturer.overallTitle}
            description={copy.lecturer.overallDescription}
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
                const primarySeries = aggregate?.scoreSeries[0] ?? null;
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
                        <div className="flex items-baseline justify-between gap-3">
                          <dt className="text-muted-foreground">
                            {copy.common.averageSampleLabel}
                          </dt>
                          <dd className="font-semibold text-foreground tabular-nums">
                            {primarySeries?.averageScore ??
                              copy.common.noScoreRecorded}
                          </dd>
                        </div>
                      </dl>
                    ) : (
                      <p className="text-sm text-muted-foreground">
                        {copy.common.noScoreRecorded}
                      </p>
                    )}
                    {primarySeries ? (
                      <p className="text-xs leading-relaxed text-muted-foreground">
                        {copy.common.scoreScaleLabel}:{' '}
                        {primarySeries.scoreScale.minimum}
                        {locale === 'id' ? ' s.d. ' : ' to '}
                        {primarySeries.scoreScale.maximum} (
                        {copy.common.eligibleCountLabel}:{' '}
                        {primarySeries.eligibleCount})
                      </p>
                    ) : null}
                  </div>
                );
              })}
            </div>
          </SectionCard>

          <MonitoringSection
            title={copy.lecturer.unitStatsTitle}
            description={copy.lecturer.unitStatsDescription}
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
              mobileLayout="cards"
              locale={locale}
            />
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
              mobileLayout="cards"
              locale={locale}
            />
          </MonitoringSection>

          <MonitoringSection
            title={copy.lecturer.recentTitle}
            description={copy.lecturer.recentDescription}
            actions={
              canViewResults ? (
                <Button asChild variant="outline" size="sm">
                  <Link href={localeHref('/admin/results', locale)}>
                    {copy.lecturer.viewResultsAction}
                  </Link>
                </Button>
              ) : null
            }
          >
            <ul className="divide-y divide-border rounded-xl border border-border bg-card px-4 sm:px-6">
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
                    {canViewResults ? (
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
