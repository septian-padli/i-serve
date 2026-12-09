'use client';

import * as React from 'react';
import Link from 'next/link';
import { ArrowRight, BookOpen, History, Settings } from 'lucide-react';
import { cn } from '@/lib/ui/cn';
import { getUiCopy } from '@/lib/ui/i18n';
import type { UiLocale } from '@/lib/ui/types';
import { localeHref } from '@/features/application/locale';
import { toUnitPublic, usePrototype } from '@/features/prototype';
import {
  DemoNotice,
  EmptyState,
  MetricGrid,
  PageHeader,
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
  type SessionSummary,
  type StatisticsView,
  type StudentDashboardData,
  type SyntheticStudentActivitySummary,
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
  data,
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
        : state === 'empty' || data === null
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
    const total = ownSessions.length;
    const scored = ownSessions.filter(
      (session) =>
        session.assessmentStatus === 'completed' && session.finalScore !== null,
    ).length;
    const withoutScore = Math.max(0, total - scored);
    const pending = ownSessions.filter(
      (session) =>
        session.assessmentStatus === 'pending' ||
        session.assessmentStatus === 'processing',
    ).length;
    const withheld = ownSessions.filter(
      (session) => session.assessmentStatus === 'withheld',
    ).length;
    const failedOrCancelled = ownSessions.filter(
      (session) =>
        session.interactionStatus === 'failed' ||
        session.interactionStatus === 'cancelled',
    ).length;

    return [
      { label: copy.common.totalSessionsLabel, value: String(total) },
      { label: copy.common.scoredSessionsLabel, value: String(scored) },
      {
        label: copy.common.nonScoredSessionsLabel,
        value: String(withoutScore),
      },
      { label: copy.common.pendingSessionsLabel, value: String(pending) },
      { label: copy.common.withheldSessionsLabel, value: String(withheld) },
      {
        label: copy.common.failedOrCancelledLabel,
        value: String(failedOrCancelled),
      },
    ];
  }, [copy.common, ownSessions]);

  const liveActivitySummaries = React.useMemo<
    readonly SyntheticStudentActivitySummary[]
  >(() => {
    if (data) return data.activityStatistics;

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
  }, [
    data,
    ownSessions,
    prototypeState.activeUserSlug,
    prototypeState.statistics,
  ]);

  const recentRows = React.useMemo(() => {
    if (data) {
      return data.recentActivities.map((summary) => ({
        routeSlug: summary.status.sessionSlug,
        summary,
      }));
    }
    return ownSessions.slice(0, 5).map((session) => {
      const summary: SessionSummary = {
        status: {
          sessionSlug: session.canonicalSlug,
          activityType: session.activityType,
          interactionStatus: session.interactionStatus,
          endReason: session.endReason,
          assessmentStatus: session.assessmentStatus,
          feedbackStatus: session.feedbackStatus,
          stateRevision: session.stateRevision,
          startedAt: session.startedAt,
          endedAt: session.endedAt,
          createdAt: session.createdAt,
          updatedAt: session.updatedAt,
          pollAfterMs: session.pollAfterMs,
        },
        unitSlug: session.unitSlug,
        scenarioSlug: session.scenarioSlug,
        unitTitle: session.unitTitle,
        scenarioTitle: session.scenarioTitle,
        finalScore: session.finalScore,
      };
      return { routeSlug: session.slug, summary };
    });
  }, [data, ownSessions]);

  const canOpenLearning = availableSet.has('/app/learning');
  const canOpenHistory = availableSet.has('/app/history');
  const canOpenSettings = availableSet.has('/app/settings');

  return (
    <div className={cn('space-y-8', className)}>
      <PageHeader
        title={
          resolvedIdentity
            ? `${copy.student.welcomePrefix} ${resolvedIdentity.displayName}`
            : copy.student.pageTitle
        }
        description={copy.student.welcomeSubtitle}
        status={
          resolvedIdentity ? (
            <Badge variant="default">
              {uiCopy.roles[resolvedIdentity.role]}
            </Badge>
          ) : undefined
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {canOpenLearning ? (
              <Button asChild size="sm">
                <Link href={localeHref('/app/learning', locale)}>
                  <BookOpen className="size-4" aria-hidden="true" />
                  <span>{copy.student.browseLearningAction}</span>
                </Link>
              </Button>
            ) : null}
            {canOpenHistory ? (
              <Button asChild variant="outline" size="sm">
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
        }
      />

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
          <DemoNotice variant="synthetic" locale={locale} />

          <div className="grid gap-6 lg:grid-cols-[1.15fr_0.85fr] lg:items-start">
            <SectionCard
              title={copy.student.continueTitle}
              description={copy.student.continueDescription}
              badge={<StatusBadge status="synthetic" locale={locale} />}
            >
              <div className="space-y-4">
                {publishedUnits.length === 0 ? (
                  <EmptyState
                    title={copy.student.noPublishedUnits}
                    description={copy.student.freeSelectionNote}
                  />
                ) : (
                  <div className="space-y-3">
                    {publishedUnits.map(
                      ({ unit, publicUnit, enabledActivities, href }) => (
                        <article
                          key={unit.slug}
                          className="flex flex-col justify-between gap-4 rounded-lg border border-border bg-background p-4 sm:flex-row sm:items-center"
                        >
                          <div className="min-w-0 space-y-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <h3 className="text-base font-semibold text-foreground">
                                {unit.title}
                              </h3>
                              <StatusBadge status="published" locale={locale} />
                            </div>
                            {unit.summary ? (
                              <p className="text-sm leading-relaxed text-muted-foreground">
                                {unit.summary}
                              </p>
                            ) : null}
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
                              <div className="flex flex-wrap gap-1.5 pt-0.5">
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

                          <div className="shrink-0">
                            {canOpenLearning ? (
                              <Button asChild size="sm">
                                <Link href={href}>
                                  <span>{copy.student.openUnitAction}</span>
                                  <ArrowRight
                                    className="size-4"
                                    aria-hidden="true"
                                  />
                                </Link>
                              </Button>
                            ) : null}
                          </div>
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

            <SectionCard
              title={copy.student.overallTitle}
              description={copy.student.overallDescription}
              badge={<Badge variant="warning">{copy.common.sampleBadge}</Badge>}
            >
              <div className="space-y-4">
                <MetricGrid
                  items={liveOverallMetrics}
                  columns={2}
                  ariaLabel={copy.student.overallTitle}
                />
                <p className="text-xs leading-relaxed text-muted-foreground">
                  {copy.common.noCombinedScoreNote}
                </p>
              </div>
            </SectionCard>
          </div>

          <SectionCard
            title={copy.student.activityStatsTitle}
            description={copy.student.activityStatsDescription}
            badge={<Badge variant="warning">{copy.common.sampleBadge}</Badge>}
          >
            <ActivityStatsGrid locale={locale} items={liveActivitySummaries} />
          </SectionCard>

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
              <div className="divide-y divide-border rounded-lg border border-border bg-card">
                {recentRows.map(({ routeSlug, summary }) => (
                  <div
                    key={routeSlug}
                    className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <ActivityTypeBadge
                          locale={locale}
                          activityType={summary.status.activityType}
                        />
                        <span className="text-xs text-muted-foreground">
                          {formatUtcTimestamp(summary.status.createdAt, locale)}
                        </span>
                      </div>
                      <p className="font-semibold text-foreground">
                        {summary.scenarioTitle}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {summary.unitTitle}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-3">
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
