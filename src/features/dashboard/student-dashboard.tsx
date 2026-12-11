'use client';

import * as React from 'react';
import Link from 'next/link';
import { ArrowRight, BookOpen, History, Settings } from 'lucide-react';
import { cn } from '@/lib/ui/cn';
import { getUiCopy } from '@/lib/ui/i18n';
import type { UiLocale } from '@/lib/ui/types';
import { localeHref } from '@/features/application/locale';
import { summarizeSessions } from '@/features/student/student-helpers';
import {
  toSessionSummary,
  toUnitPublic,
  usePrototype,
} from '@/features/prototype';
import {
  EmptyState,
  MetricGrid,
  SectionCard,
  StatusBadge,
} from '@/components/patterns';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  ActivityStatsGrid,
  ActivityTypeBadge,
  DashboardStateView,
  SessionOutcomeDisplay,
  formatUtcTimestamp,
} from './dashboard-shared';
import { getStudentDashboardCopy } from './student-dashboard-copy';
import {
  toUiIdentity,
  type ActivityType,
  type DashboardIdentity,
  type DashboardState,
  type StatisticsView,
  type SyntheticStudentActivitySummary,
} from './types';

export interface StudentDashboardProps {
  profile?: DashboardIdentity;
  identity?: DashboardIdentity;
  locale?: UiLocale;
  state?: DashboardState;
  isLoading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  availableRoutes?: readonly string[];
  className?: string;
}

const DEFAULT_STUDENT_ROUTES = [
  '/app',
  '/app/learning',
  '/app/history',
  '/app/settings',
] as const;

const ACTIVITY_ORDER: readonly ActivityType[] = [
  'conversation',
  'activity',
  'vocab_focus',
];

export function StudentDashboard({
  profile,
  identity,
  locale = 'en',
  state = 'ready',
  isLoading = false,
  error = null,
  onRetry,
  availableRoutes = DEFAULT_STUDENT_ROUTES,
  className,
}: StudentDashboardProps) {
  const copy = getStudentDashboardCopy(locale);
  const uiCopy = getUiCopy(locale);
  const { state: prototypeState } = usePrototype();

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
        : state === 'empty'
          ? 'empty'
          : state;

  const ownSessions = React.useMemo(
    () =>
      prototypeState.activeUserSlug
        ? prototypeState.sessions.filter(
            (session) => session.ownerSlug === prototypeState.activeUserSlug,
          )
        : [],
    [prototypeState.activeUserSlug, prototypeState.sessions],
  );

  const publishedUnits = React.useMemo(
    () =>
      prototypeState.units
        .filter((unit) => unit.status === 'published')
        .map((unit) => {
          const publicUnit = toUnitPublic(unit, prototypeState.scenarios);
          const enabledActivities = Array.from(
            new Set(
              publicUnit.scenarios.flatMap((scenario) =>
                scenario.activities
                  .filter((activity) => activity.available)
                  .map((activity) => activity.activityType),
              ),
            ),
          );
          return {
            unit,
            publicUnit,
            enabledActivities,
            href: localeHref(`/app/learning/${unit.slug}`, locale),
          };
        }),
    [locale, prototypeState.scenarios, prototypeState.units],
  );

  const liveOverallMetrics = React.useMemo(() => {
    const stats = summarizeSessions(ownSessions);
    return [
      { label: copy.common.totalSessionsLabel, value: String(stats.total) },
      { label: copy.common.scoredSessionsLabel, value: String(stats.scored) },
      {
        label: copy.common.nonScoredSessionsLabel,
        value: String(stats.withoutScore),
      },
      {
        label: copy.common.pendingSessionsLabel,
        value: String(stats.pending),
      },
      {
        label: copy.common.withheldSessionsLabel,
        value: String(stats.withheld),
      },
      {
        label: copy.common.failedOrCancelledLabel,
        value: String(stats.failedOrCancelled),
      },
    ];
  }, [copy.common, ownSessions]);

  const liveActivitySummaries = React.useMemo<
    readonly SyntheticStudentActivitySummary[]
  >(() => {
    return ACTIVITY_ORDER.map((activityType) => {
      const matching = ownSessions.filter(
        (session) => session.activityType === activityType,
      );
      const scoredCount = matching.filter(
        (session) =>
          session.assessmentStatus === 'completed' &&
          session.finalScore !== null,
      ).length;
      const baseView: StatisticsView = prototypeState.statistics.byActivity[
        activityType
      ] ?? { status: 'unavailable', aggregate: null };

      if (!prototypeState.activeUserSlug) {
        return {
          activityType,
          statistics: { status: 'unavailable', aggregate: null },
        };
      }

      if (baseView.status === 'pending' || baseView.status === 'unavailable') {
        return {
          activityType,
          statistics: {
            status: baseView.status,
            aggregate:
              matching.length > 0
                ? {
                    definitionVersion: 'synthetic-v1',
                    calculatedAt: '2026-12-09T03:00:00Z',
                    sourceSessionCount: String(matching.length),
                    scoredSessionCount: String(scoredCount),
                    statusCounts: { interaction: {}, assessment: {} },
                    activityBreakdown: [
                      {
                        activityType,
                        sessionCount: String(matching.length),
                        scoredSessionCount: String(scoredCount),
                      },
                    ],
                    scoreSeries: [],
                  }
                : null,
          },
        };
      }

      return {
        activityType,
        statistics: {
          status: baseView.status,
          aggregate: baseView.aggregate
            ? {
                ...baseView.aggregate,
                sourceSessionCount: String(matching.length),
                scoredSessionCount: String(scoredCount),
                activityBreakdown: [
                  {
                    activityType,
                    sessionCount: String(matching.length),
                    scoredSessionCount: String(scoredCount),
                  },
                ],
              }
            : null,
        },
      };
    });
  }, [ownSessions, prototypeState.activeUserSlug, prototypeState.statistics]);

  const recentRows = React.useMemo(() => {
    return ownSessions.slice(0, 5).map((session) => {
      const summary = toSessionSummary(session);
      return { routeSlug: session.slug, summary };
    });
  }, [ownSessions]);

  const canOpenLearning = availableSet.has('/app/learning');
  const canOpenHistory = availableSet.has('/app/history');
  const canOpenSettings = availableSet.has('/app/settings');
  const welcomeTitle = resolvedIdentity
    ? `${copy.student.welcomePrefix} ${resolvedIdentity.displayName}`
    : copy.student.pageTitle;
  const overallHeadingId = React.useId();
  const activityHeadingId = React.useId();

  return (
    <div className={cn('space-y-8', className)}>
      <header className="border-b border-border pb-6 sm:pb-8">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0 space-y-3.5">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <h1 className="max-w-3xl break-words text-balance text-4xl font-bold leading-[1.08] tracking-tight text-foreground sm:text-[2.75rem]">
                {welcomeTitle}
              </h1>
              {resolvedIdentity ? (
                <Badge variant="default">
                  {uiCopy.roles[resolvedIdentity.role]}
                </Badge>
              ) : null}
            </div>
            <p className="max-w-2xl text-base leading-relaxed text-muted-foreground">
              {copy.student.welcomeSubtitle}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 lg:shrink-0 lg:justify-end">
            {canOpenLearning ? (
              <Button asChild size="lg">
                <Link href={localeHref('/app/learning', locale)}>
                  <BookOpen className="size-4" aria-hidden="true" />
                  <span>{copy.student.browseLearningAction}</span>
                </Link>
              </Button>
            ) : null}
            {canOpenHistory ? (
              <Button asChild variant="ghost" size="sm">
                <Link href={localeHref('/app/history', locale)}>
                  <History className="size-4" aria-hidden="true" />
                  <span>{copy.student.viewHistoryAction}</span>
                </Link>
              </Button>
            ) : null}
            {canOpenSettings ? (
              <Button asChild variant="ghost" size="sm">
                <Link href={localeHref('/app/settings', locale)}>
                  <Settings className="size-4" aria-hidden="true" />
                  <span>{copy.student.openSettingsAction}</span>
                </Link>
              </Button>
            ) : null}
          </div>
        </div>
      </header>

      {effectiveState !== 'ready' ? (
        <DashboardStateView
          state={effectiveState}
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
          <SectionCard
            title={copy.student.continueTitle}
            description={copy.student.continueDescription}
          >
            <div className="space-y-4">
              {publishedUnits.length === 0 ? (
                <EmptyState
                  title={copy.student.noPublishedUnits}
                  description={copy.student.freeSelectionNote}
                />
              ) : (
                <div className="divide-y divide-border">
                  {publishedUnits.map(
                    ({ unit, publicUnit, enabledActivities, href }) => (
                      <article
                        key={unit.slug}
                        className="grid gap-4 py-4 first:pt-0 last:pb-0 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center lg:gap-8"
                      >
                        <div className="min-w-0 space-y-2">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
                            <h3 className="text-base font-semibold leading-snug text-foreground sm:text-lg">
                              {unit.title}
                            </h3>
                            <StatusBadge status="published" locale={locale} />
                          </div>
                          {unit.summary ? (
                            <p className="max-w-3xl text-sm leading-relaxed text-muted-foreground">
                              {unit.summary}
                            </p>
                          ) : null}
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                            <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                              <span>
                                {copy.student.publishedScenariosCount(
                                  publicUnit.scenarios.length,
                                )}
                              </span>
                              <span aria-hidden="true">/</span>
                              <span>
                                {copy.student.objectivesCount(
                                  publicUnit.objectives.length,
                                )}
                              </span>
                            </div>
                            {enabledActivities.length > 0 ? (
                              <div className="flex flex-wrap gap-1.5">
                                {enabledActivities.map((activityType) => (
                                  <ActivityTypeBadge
                                    key={activityType}
                                    locale={locale}
                                    activityType={activityType}
                                  />
                                ))}
                              </div>
                            ) : (
                              <p className="text-xs font-medium text-muted-foreground">
                                {copy.student.noPublishedScenariosInUnit}
                              </p>
                            )}
                          </div>
                        </div>

                        {canOpenLearning ? (
                          <div className="flex lg:justify-end">
                            <Button
                              asChild
                              className="w-full sm:w-auto lg:w-auto"
                            >
                              <Link href={href}>
                                <span>{copy.student.openUnitAction}</span>
                                <ArrowRight
                                  className="size-4"
                                  aria-hidden="true"
                                />
                              </Link>
                            </Button>
                          </div>
                        ) : null}
                      </article>
                    ),
                  )}
                </div>
              )}
              <p className="text-xs leading-relaxed text-muted-foreground">
                {copy.student.freeSelectionNote}
              </p>
            </div>
          </SectionCard>

          <section aria-labelledby={overallHeadingId} className="space-y-3">
            <div className="flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between sm:gap-6">
              <h2
                id={overallHeadingId}
                className="text-lg font-semibold leading-tight tracking-tight text-foreground sm:text-xl"
              >
                {copy.student.overallTitle}
              </h2>
              <p className="max-w-xl text-xs leading-relaxed text-muted-foreground sm:text-right">
                {copy.student.overallDescription}
              </p>
            </div>
            <MetricGrid
              items={liveOverallMetrics}
              columns={6}
              ariaLabel={copy.student.overallTitle}
            />
            <p className="text-xs leading-relaxed text-muted-foreground">
              {copy.common.noCombinedScoreNote}
            </p>
          </section>

          <section aria-labelledby={activityHeadingId} className="space-y-3">
            <div className="flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between sm:gap-6">
              <h2
                id={activityHeadingId}
                className="text-lg font-semibold leading-tight tracking-tight text-foreground sm:text-xl"
              >
                {copy.student.activityStatsTitle}
              </h2>
              <p className="max-w-xl text-xs leading-relaxed text-muted-foreground sm:text-right">
                {copy.student.activityStatsDescription}
              </p>
            </div>
            <ActivityStatsGrid locale={locale} items={liveActivitySummaries} />
          </section>

          <SectionCard
            title={copy.student.recentTitle}
            description={copy.student.recentDescription}
            actions={
              canOpenHistory ? (
                <Button asChild variant="outline" size="sm">
                  <Link href={localeHref('/app/history', locale)}>
                    {copy.student.viewHistoryAction}
                  </Link>
                </Button>
              ) : null
            }
          >
            {recentRows.length === 0 ? (
              <EmptyState
                title={copy.student.emptyRecentTitle}
                description={copy.student.emptyRecentDescription}
                action={
                  canOpenLearning ? (
                    <Button asChild size="sm">
                      <Link href={localeHref('/app/learning', locale)}>
                        {copy.student.browseLearningAction}
                      </Link>
                    </Button>
                  ) : undefined
                }
              />
            ) : (
              <div className="divide-y divide-border">
                {recentRows.map(({ routeSlug, summary }) => (
                  <div
                    key={routeSlug}
                    className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between sm:gap-6"
                  >
                    <div className="min-w-0 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <ActivityTypeBadge
                          locale={locale}
                          activityType={summary.status.activityType}
                        />
                        <span className="text-xs text-muted-foreground">
                          {formatUtcTimestamp(summary.status.createdAt, locale)}
                        </span>
                      </div>
                      <p className="text-sm font-semibold leading-snug text-foreground sm:text-base">
                        {summary.scenarioTitle}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {summary.unitTitle}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-3 sm:shrink-0">
                      <SessionOutcomeDisplay
                        locale={locale}
                        summary={summary}
                      />
                      {canOpenHistory ? (
                        <Button asChild variant="outline" size="sm">
                          <Link
                            href={localeHref(
                              `/app/history/${routeSlug}`,
                              locale,
                            )}
                          >
                            {copy.student.viewDetailAction}
                          </Link>
                        </Button>
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </SectionCard>
        </>
      )}
    </div>
  );
}
