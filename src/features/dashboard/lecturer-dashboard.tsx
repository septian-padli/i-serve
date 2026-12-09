'use client';

import * as React from 'react';
import Link from 'next/link';
import { cn } from '@/lib/ui/cn';
import { getUiCopy } from '@/lib/ui/i18n';
import type { UiLocale } from '@/lib/ui/types';
import { PageHeader } from '@/components/layout/page-header';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { getLecturerDashboardCopy } from './lecturer-dashboard-copy';
import {
  ActivityStatsGrid,
  ActivityTypeBadge,
  DashboardStateView,
  OverallCountsSummary,
  SessionOutcomeDisplay,
  SyntheticSampleBanner,
  formatUtcTimestamp,
} from './dashboard-shared';
import { createSyntheticLecturerDashboardFixture } from './synthetic-fixtures';
import {
  toUiIdentity,
  type DashboardIdentity,
  type DashboardState,
  type LecturerDashboardData,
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
  className?: string;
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
  availableRoutes = [],
  className,
}: LecturerDashboardProps) {
  const copy = getLecturerDashboardCopy(locale);
  const uiCopy = getUiCopy(locale);
  const actor = profile ?? identity;
  const resolvedIdentity = actor ? toUiIdentity(actor) : null;
  const availableSet = React.useMemo(
    () => new Set(availableRoutes),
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
  const canManageUsers = availableSet.has('/admin/users');
  const canViewResults = availableSet.has('/admin/results');

  return (
    <div className={cn('space-y-8', className)}>
      <PageHeader
        title={
          resolvedIdentity
            ? `${copy.lecturer.welcomePrefix} ${resolvedIdentity.displayName}`
            : copy.lecturer.pageTitle
        }
        description={copy.lecturer.welcomeSubtitle}
        actions={
          resolvedIdentity ? (
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="secondary">
                {uiCopy.roles[resolvedIdentity.role]}
              </Badge>
              {resolvedIdentity.email ? (
                <span className="text-xs text-muted-foreground">
                  {resolvedIdentity.email}
                </span>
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
          <SyntheticSampleBanner locale={locale} />

          <section aria-labelledby="lecturer-overall-heading">
            <h2 id="lecturer-overall-heading" className="sr-only">
              {copy.lecturer.overallTitle}
            </h2>
            <OverallCountsSummary
              locale={locale}
              statistics={resolvedData.overallStatistics}
              title={copy.lecturer.overallTitle}
              description={copy.lecturer.overallDescription}
            />
          </section>

          <section
            aria-labelledby="lecturer-activity-stats-heading"
            className="space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="space-y-1">
                <h2
                  id="lecturer-activity-stats-heading"
                  className="text-xl font-semibold tracking-tight text-foreground"
                >
                  {copy.lecturer.activityStatsTitle}
                </h2>
                <p className="text-sm text-muted-foreground">
                  {copy.lecturer.activityStatsDescription}
                </p>
              </div>
              <Badge variant="warning">{copy.common.sampleBadge}</Badge>
            </div>
            <ActivityStatsGrid
              locale={locale}
              items={resolvedData.activityStatistics.activities}
            />
          </section>

          <section
            aria-labelledby="lecturer-unit-stats-heading"
            className="space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-1">
                <h2
                  id="lecturer-unit-stats-heading"
                  className="text-xl font-semibold tracking-tight text-foreground"
                >
                  {copy.lecturer.unitStatsTitle}
                </h2>
                <p className="text-sm text-muted-foreground">
                  {copy.lecturer.unitStatsDescription}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Badge variant="warning">{copy.common.sampleBadge}</Badge>
                {canManageLearning ? (
                  <Button asChild variant="outline" size="sm">
                    <Link href="/admin/learning">
                      {copy.lecturer.manageLearningAction}
                    </Link>
                  </Button>
                ) : null}
              </div>
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              {resolvedData.unitStatistics.map((unit) => (
                <Card key={unit.unitSlug}>
                  <CardHeader className="pb-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <CardTitle className="text-base">
                        {unit.unitTitle}
                      </CardTitle>
                      <Badge
                        variant={
                          unit.publicationStatus === 'published'
                            ? 'success'
                            : 'neutral'
                        }
                      >
                        {uiCopy.statuses[unit.publicationStatus]}
                      </Badge>
                    </div>
                    <CardDescription>
                      {copy.lecturer.columns.scenarios}: {unit.scenarioCount}
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    <dl className="grid grid-cols-3 gap-2 text-center text-xs">
                      <div className="rounded-md border border-border bg-background p-2">
                        <dt className="text-muted-foreground">
                          {copy.lecturer.columns.conversation}
                        </dt>
                        <dd className="mt-0.5 text-base font-bold tabular-nums text-foreground">
                          {unit.conversationSessions}
                        </dd>
                      </div>
                      <div className="rounded-md border border-border bg-background p-2">
                        <dt className="text-muted-foreground">
                          {copy.lecturer.columns.activity}
                        </dt>
                        <dd className="mt-0.5 text-base font-bold tabular-nums text-foreground">
                          {unit.activitySessions}
                        </dd>
                      </div>
                      <div className="rounded-md border border-border bg-background p-2">
                        <dt className="text-muted-foreground">
                          {copy.lecturer.columns.vocabFocus}
                        </dt>
                        <dd className="mt-0.5 text-base font-bold tabular-nums text-foreground">
                          {unit.vocabFocusSessions}
                        </dd>
                      </div>
                    </dl>
                  </CardContent>
                </Card>
              ))}
            </div>
          </section>

          <section
            aria-labelledby="lecturer-student-stats-heading"
            className="space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-1">
                <h2
                  id="lecturer-student-stats-heading"
                  className="text-xl font-semibold tracking-tight text-foreground"
                >
                  {copy.lecturer.studentStatsTitle}
                </h2>
                <p className="text-sm text-muted-foreground">
                  {copy.lecturer.studentStatsDescription}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Badge variant="warning">{copy.common.sampleBadge}</Badge>
                {canManageUsers ? (
                  <Button asChild variant="outline" size="sm">
                    <Link href="/admin/users">
                      {copy.lecturer.manageUsersAction}
                    </Link>
                  </Button>
                ) : null}
              </div>
            </div>

            <Card>
              <div
                tabIndex={0}
                role="region"
                aria-label={copy.lecturer.studentStatsTitle}
                className="overflow-x-auto focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                <table className="w-full min-w-[36rem] border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-border bg-muted/50 text-xs font-semibold text-muted-foreground">
                      <th scope="col" className="px-4 py-3">
                        {copy.lecturer.columns.participant}
                      </th>
                      <th scope="col" className="px-4 py-3 text-right">
                        {copy.lecturer.columns.conversation}
                      </th>
                      <th scope="col" className="px-4 py-3 text-right">
                        {copy.lecturer.columns.activity}
                      </th>
                      <th scope="col" className="px-4 py-3 text-right">
                        {copy.lecturer.columns.vocabFocus}
                      </th>
                      <th scope="col" className="px-4 py-3 text-right">
                        {copy.lecturer.columns.nonScored}
                      </th>
                      <th scope="col" className="px-4 py-3">
                        {copy.lecturer.columns.lastActivity}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {resolvedData.studentStatistics.map((row) => (
                      <tr key={row.studentSlug}>
                        <th
                          scope="row"
                          className="px-4 py-3 font-medium text-foreground"
                        >
                          {row.studentLabel}
                        </th>
                        <td className="px-4 py-3 text-right tabular-nums text-foreground">
                          {row.conversationSessions}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums text-foreground">
                          {row.activitySessions}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums text-foreground">
                          {row.vocabFocusSessions}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums text-muted-foreground">
                          {row.nonScoredSessions}
                        </td>
                        <td className="px-4 py-3 text-xs text-muted-foreground">
                          {formatUtcTimestamp(row.lastActivityAt, locale)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          </section>

          <section
            aria-labelledby="lecturer-recent-heading"
            className="space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-1">
                <h2
                  id="lecturer-recent-heading"
                  className="text-xl font-semibold tracking-tight text-foreground"
                >
                  {copy.lecturer.recentTitle}
                </h2>
                <p className="text-sm text-muted-foreground">
                  {copy.lecturer.recentDescription}
                </p>
              </div>
              {canViewResults ? (
                <Button asChild variant="outline" size="sm">
                  <Link href="/admin/results">
                    {copy.lecturer.viewResultsAction}
                  </Link>
                </Button>
              ) : null}
            </div>

            <div className="space-y-3">
              {resolvedData.recentActivities.map((entry) => (
                <Card key={entry.session.status.sessionSlug}>
                  <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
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
                    <SessionOutcomeDisplay
                      locale={locale}
                      summary={entry.session}
                    />
                  </CardContent>
                </Card>
              ))}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
