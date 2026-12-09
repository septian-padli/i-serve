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
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { getStudentDashboardCopy } from './student-dashboard-copy';
import {
  ActivityStatsGrid,
  ActivityTypeBadge,
  DashboardStateView,
  OverallCountsSummary,
  SessionOutcomeDisplay,
  SyntheticSampleBanner,
  formatUtcTimestamp,
} from './dashboard-shared';
import { createSyntheticStudentDashboardFixture } from './synthetic-fixtures';
import {
  toUiIdentity,
  type DashboardIdentity,
  type DashboardState,
  type StudentDashboardData,
} from './types';

export interface StudentDashboardProps {
  profile?: DashboardIdentity;
  identity?: DashboardIdentity;
  locale?: UiLocale;
  data?: StudentDashboardData | null;
  state?: DashboardState;
  isLoading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  availableRoutes?: readonly string[];
  className?: string;
}

export function StudentDashboard({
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
}: StudentDashboardProps) {
  const copy = getStudentDashboardCopy(locale);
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
      ? (data ?? createSyntheticStudentDashboardFixture())
      : null;

  const canOpenHistory = availableSet.has('/app/history');

  return (
    <div className={cn('space-y-8', className)}>
      <PageHeader
        title={
          resolvedIdentity
            ? `${copy.student.welcomePrefix} ${resolvedIdentity.displayName}`
            : copy.student.pageTitle
        }
        description={copy.student.welcomeSubtitle}
        actions={
          resolvedIdentity ? (
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="default">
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
          loadingLabel={copy.student.loadingLabel}
          emptyTitle={copy.student.emptyTitle}
          emptyDescription={copy.student.emptyDescription}
          errorTitle={copy.student.errorTitle}
          errorDescription={error ?? copy.student.errorDescription}
          locale={locale}
          onRetry={onRetry}
        />
      ) : (
        <>
          <SyntheticSampleBanner locale={locale} />

          <section aria-labelledby="student-overall-heading">
            <h2 id="student-overall-heading" className="sr-only">
              {copy.student.overallTitle}
            </h2>
            <OverallCountsSummary
              locale={locale}
              statistics={resolvedData.overallStatistics}
              title={copy.student.overallTitle}
              description={copy.student.overallDescription}
            />
          </section>

          <section
            aria-labelledby="student-activity-stats-heading"
            className="space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="space-y-1">
                <h2
                  id="student-activity-stats-heading"
                  className="text-xl font-semibold tracking-tight text-foreground"
                >
                  {copy.student.activityStatsTitle}
                </h2>
                <p className="text-sm text-muted-foreground">
                  {copy.student.activityStatsDescription}
                </p>
              </div>
              <Badge variant="warning">{copy.common.sampleBadge}</Badge>
            </div>
            <ActivityStatsGrid
              locale={locale}
              items={resolvedData.activityStatistics}
            />
          </section>

          <section
            aria-labelledby="student-continue-heading"
            className="space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="space-y-1">
                <h2
                  id="student-continue-heading"
                  className="text-xl font-semibold tracking-tight text-foreground"
                >
                  {copy.student.continueTitle}
                </h2>
                <p className="text-sm text-muted-foreground">
                  {copy.student.continueDescription}
                </p>
              </div>
              <Badge variant="warning">{copy.common.sampleBadge}</Badge>
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              {resolvedData.continueLearning.map((item) => {
                const canOpenUnit =
                  availableSet.has(item.href) ||
                  availableSet.has('/app/learning');
                return (
                  <Card
                    key={`${item.unitSlug}-${item.scenarioSlug}`}
                    className="flex flex-col justify-between"
                  >
                    <CardHeader className="space-y-1.5">
                      <p className="text-xs font-medium text-muted-foreground">
                        {item.unitTitle}
                      </p>
                      <CardTitle>{item.scenarioTitle}</CardTitle>
                      <CardDescription>{item.contextSummary}</CardDescription>
                    </CardHeader>
                    <CardContent>
                      <div className="flex flex-wrap gap-1.5">
                        {item.enabledActivities.map((activityType) => (
                          <ActivityTypeBadge
                            key={activityType}
                            locale={locale}
                            activityType={activityType}
                          />
                        ))}
                      </div>
                    </CardContent>
                    <CardFooter className="justify-between">
                      {canOpenUnit ? (
                        <Button asChild size="sm">
                          <Link href={item.href}>
                            {copy.student.openUnitAction}
                          </Link>
                        </Button>
                      ) : (
                        <>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled
                          >
                            {copy.student.openUnitAction}
                          </Button>
                          <Badge variant="neutral">
                            {uiCopy.nav.comingSoon}
                          </Badge>
                        </>
                      )}
                    </CardFooter>
                  </Card>
                );
              })}
            </div>
          </section>

          <section
            aria-labelledby="student-recent-heading"
            className="space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-1">
                <h2
                  id="student-recent-heading"
                  className="text-xl font-semibold tracking-tight text-foreground"
                >
                  {copy.student.recentTitle}
                </h2>
                <p className="text-sm text-muted-foreground">
                  {copy.student.recentDescription}
                </p>
              </div>
              {canOpenHistory ? (
                <Button asChild variant="outline" size="sm">
                  <Link href="/app/history">
                    {copy.student.viewHistoryAction}
                  </Link>
                </Button>
              ) : null}
            </div>

            <div className="space-y-3">
              {resolvedData.recentActivities.map((entry) => (
                <Card key={entry.status.sessionSlug}>
                  <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <ActivityTypeBadge
                          locale={locale}
                          activityType={entry.status.activityType}
                        />
                        <span className="text-xs text-muted-foreground">
                          {formatUtcTimestamp(entry.status.createdAt, locale)}
                        </span>
                      </div>
                      <p className="font-semibold text-foreground">
                        {entry.scenarioTitle}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {entry.unitTitle}
                      </p>
                    </div>
                    <SessionOutcomeDisplay locale={locale} summary={entry} />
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
