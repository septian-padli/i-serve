'use client';

import * as React from 'react';
import Link from 'next/link';
import { ArrowRight, Layers, Target } from 'lucide-react';
import { cn } from '@/lib/ui/cn';
import type { UiLocale } from '@/lib/ui/types';
import { localeHref } from '@/features/application/locale';
import { summarizeSessions } from '@/features/student/student-helpers';
import {
  toSessionSummary,
  toUnitPublic,
  usePrototype,
} from '@/features/prototype';
import { PageHeader } from '@/components/layout/page-header';
import {
  EmptyState,
  MetricGrid,
  SectionHeader,
  type StatCardProps,
} from '@/components/patterns';
import {
  ACTIVITY_ICON,
  ACTIVITY_TINT_CLASS,
} from '@/components/patterns/activity-badge';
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
import {
  ASSESSMENT_BADGE_VARIANT,
  ActivityStatsGrid,
  ActivityTypeBadge,
  DashboardStateView,
  formatAttemptTimestamp,
  formatUtcTimestamp,
} from './dashboard-shared';
import {
  getStudentDashboardCopy,
  type StudentDashboardCopy,
} from './student-dashboard-copy';
import { StudentBannerCarousel } from './student-banner-carousel';
import {
  toUiIdentity,
  type ActivityType,
  type DashboardIdentity,
  type DashboardState,
  type SessionSummary,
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

const INTERACTION_INDICATOR: Record<
  SessionSummary['status']['interactionStatus'],
  { dot: string; text: string }
> = {
  finished: {
    dot: 'bg-success',
    text: 'text-muted-foreground',
  },
  failed: {
    dot: 'bg-destructive',
    text: 'font-medium text-destructive-subtle-foreground',
  },
  cancelled: {
    dot: 'bg-warning',
    text: 'font-medium text-warning-subtle-foreground',
  },
  interrupted: {
    dot: 'bg-warning',
    text: 'font-medium text-warning-subtle-foreground',
  },
  created: {
    dot: 'bg-muted-foreground',
    text: 'text-muted-foreground',
  },
  active: {
    dot: 'bg-info',
    text: 'text-muted-foreground',
  },
};

function RecentAttemptCard({
  routeSlug,
  summary,
  locale,
  copy,
  canOpenHistory,
}: {
  routeSlug: string;
  summary: SessionSummary;
  locale: UiLocale;
  copy: StudentDashboardCopy;
  canOpenHistory: boolean;
}) {
  const { activityType, interactionStatus, assessmentStatus, createdAt } =
    summary.status;
  const Icon = ACTIVITY_ICON[activityType];
  const interactionStyle = INTERACTION_INDICATOR[interactionStatus];
  const hasScore = summary.finalScore !== null;

  return (
    <Card className="group transition-[border-color,box-shadow] duration-150 hover:border-foreground/20 hover:shadow-[var(--shadow-raised)]">
      <div className="flex flex-col gap-3.5 p-4 sm:flex-row sm:items-center sm:justify-between sm:gap-6 sm:px-5 sm:py-4">
        <div className="flex min-w-0 items-start gap-3.5 sm:items-center">
          <span
            aria-hidden="true"
            className={cn(
              'flex size-10 shrink-0 items-center justify-center rounded-md sm:size-11',
              ACTIVITY_TINT_CLASS[activityType],
            )}
          >
            <Icon className="size-4 sm:size-5" />
          </span>

          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
              <ActivityTypeBadge
                locale={locale}
                activityType={activityType}
                size="sm"
                showIcon={false}
              />
              <span className="truncate font-medium text-muted-foreground">
                {summary.unitTitle}
              </span>
              <span aria-hidden="true">·</span>
              <time
                dateTime={createdAt}
                title={formatUtcTimestamp(createdAt, locale)}
                className="whitespace-nowrap"
              >
                {formatAttemptTimestamp(createdAt, locale)}
              </time>
            </div>

            <h3 className="text-base font-semibold leading-snug text-foreground">
              {summary.scenarioTitle}
            </h3>

            <p className="flex items-center gap-1.5 text-xs">
              <span
                aria-hidden="true"
                className={cn(
                  'size-1.5 shrink-0 rounded-full',
                  interactionStyle.dot,
                )}
              />
              <span className={interactionStyle.text}>
                {copy.common.interactionStatusLabels[interactionStatus]}
              </span>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/60 pt-3 sm:shrink-0 sm:justify-end sm:gap-5 sm:border-t-0 sm:pt-0">
          <div className="flex flex-wrap items-center gap-3.5">
            {assessmentStatus ? (
              <Badge
                variant={ASSESSMENT_BADGE_VARIANT[assessmentStatus]}
                size="sm"
              >
                {copy.common.assessmentStatusLabels[assessmentStatus]}
              </Badge>
            ) : null}

            <div className="min-w-[5.25rem] sm:text-right">
              {hasScore ? (
                <div className="flex flex-col sm:items-end">
                  <span className="text-[0.6875rem] font-medium uppercase tracking-[0.08em] text-muted-foreground">
                    {copy.student.scoreLabel}
                  </span>
                  <span className="text-xl font-bold leading-tight tabular-nums text-foreground">
                    {summary.finalScore}
                  </span>
                </div>
              ) : (
                <div className="flex flex-col sm:items-end">
                  <span
                    aria-hidden="true"
                    className="text-lg font-semibold leading-tight tabular-nums text-muted-foreground"
                  >
                    —
                  </span>
                  <span className="text-xs leading-tight text-muted-foreground">
                    {copy.common.noScoreRecorded}
                  </span>
                </div>
              )}
            </div>
          </div>

          {canOpenHistory ? (
            <Button
              asChild
              variant="ghost"
              size="sm"
              className="text-foreground/80 group-hover:bg-muted group-hover:text-foreground"
            >
              <Link href={localeHref(`/app/history/${routeSlug}`, locale)}>
                <span>{copy.student.viewDetailAction}</span>
                <ArrowRight
                  className="size-4 transition-transform duration-150 group-hover:translate-x-0.5"
                  aria-hidden="true"
                />
              </Link>
            </Button>
          ) : null}
        </div>
      </div>
    </Card>
  );
}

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

  const liveOverallMetrics = React.useMemo<StatCardProps[]>(() => {
    const stats = summarizeSessions(ownSessions);
    const tones: NonNullable<StatCardProps['tone']>[] = [
      'ai-activity',
      'conversation',
      'vocab-focus',
      'ai-activity',
      'vocab-focus',
      'conversation',
    ];
    const metrics: StatCardProps[] = [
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
    return metrics.map((metric, index) => ({
      ...metric,
      tone: tones[index % tones.length],
    }));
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
  const welcomeTitle = resolvedIdentity
    ? `${copy.student.welcomePrefix} ${resolvedIdentity.displayName}`
    : copy.student.pageTitle;
  const continueHeadingId = React.useId();
  const overallHeadingId = React.useId();
  const activityHeadingId = React.useId();
  const recentHeadingId = React.useId();

  return (
    <div className={cn('space-y-8', className)}>
      {effectiveState === 'ready' ? (
        <StudentBannerCarousel
          locale={locale}
          copy={copy.student}
          canOpenLearning={canOpenLearning}
        />
      ) : null}

      <PageHeader
        title={welcomeTitle}
        description={copy.student.welcomeSubtitle}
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
          <section aria-labelledby={continueHeadingId} className="space-y-4">
            <SectionHeader
              id={continueHeadingId}
              title={copy.student.continueTitle}
              description={copy.student.continueDescription}
              divider
              actions={
                canOpenLearning ? (
                  <Button
                    asChild
                    variant="outline"
                    size="sm"
                  >
                    <Link href={localeHref('/app/learning', locale)}>
                      {copy.student.browseLearningAction}
                    </Link>
                  </Button>
                ) : null
              }
            />
            {publishedUnits.length === 0 ? (
              <EmptyState
                title={copy.student.noPublishedUnits}
                description={copy.student.freeSelectionNote}
              />
            ) : (
              <>
                <div
                  className={cn(
                    'grid gap-4',
                    publishedUnits.length > 1 && 'md:grid-cols-2',
                  )}
                >
                  {publishedUnits.map(
                    ({ unit, publicUnit, enabledActivities, href }) => (
                      <Card
                        key={unit.slug}
                        className="group flex flex-col justify-between transition-[border-color,box-shadow] duration-150 hover:border-foreground/20 hover:shadow-[var(--shadow-raised)]"
                      >
                        <CardHeader className="pb-3">
                          <CardTitle className="text-lg">
                            {unit.title}
                          </CardTitle>
                          {unit.summary ? (
                            <CardDescription>{unit.summary}</CardDescription>
                          ) : null}
                        </CardHeader>

                        <CardContent className="pb-4">
                          {enabledActivities.length > 0 ? (
                            <div className="flex flex-wrap gap-1.5">
                              {enabledActivities.map((activityType) => (
                                <ActivityTypeBadge
                                  key={activityType}
                                  locale={locale}
                                  activityType={activityType}
                                  size="sm"
                                />
                              ))}
                            </div>
                          ) : (
                            <p className="text-xs font-medium text-muted-foreground">
                              {copy.student.noPublishedScenariosInUnit}
                            </p>
                          )}
                        </CardContent>

                        <CardFooter className="justify-between gap-3 bg-muted/35">
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                            <span className="inline-flex items-center gap-1.5">
                              <Layers className="size-3.5" aria-hidden="true" />
                              <span>
                                {copy.student.publishedScenariosCount(
                                  publicUnit.scenarios.length,
                                )}
                              </span>
                            </span>
                            <span className="inline-flex items-center gap-1.5">
                              <Target className="size-3.5" aria-hidden="true" />
                              <span>
                                {copy.student.objectivesCount(
                                  publicUnit.objectives.length,
                                )}
                              </span>
                            </span>
                          </div>

                          {canOpenLearning ? (
                            <Button asChild size="sm">
                              <Link href={href}>
                                <span>{copy.student.openUnitAction}</span>
                                <ArrowRight
                                  className="size-3.5 transition-transform duration-150 group-hover:translate-x-0.5"
                                  aria-hidden="true"
                                />
                              </Link>
                            </Button>
                          ) : null}
                        </CardFooter>
                      </Card>
                    ),
                  )}
                </div>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  {copy.student.freeSelectionNote}
                </p>
              </>
            )}
          </section>

          <section aria-labelledby={overallHeadingId} className="space-y-4">
            <SectionHeader
              id={overallHeadingId}
              title={copy.student.overallTitle}
              description={copy.student.overallDescription}
              divider
            />
            <MetricGrid
              items={liveOverallMetrics}
              columns={6}
              ariaLabel={copy.student.overallTitle}
            />
            <p className="text-xs leading-relaxed text-muted-foreground">
              {copy.common.noCombinedScoreNote}
            </p>
          </section>
          <section aria-labelledby={activityHeadingId} className="space-y-4">
            <SectionHeader
              id={activityHeadingId}
              title={copy.student.activityStatsTitle}
              description={copy.student.activityStatsDescription}
              divider
            />
            <ActivityStatsGrid locale={locale} items={liveActivitySummaries} />
          </section>

          <section aria-labelledby={recentHeadingId} className="space-y-4">
            <SectionHeader
              id={recentHeadingId}
              title={copy.student.recentTitle}
              description={copy.student.recentDescription}
              divider
              actions={
                canOpenHistory ? (
                  <Button
                    asChild
                    variant="outline"
                    size="sm"
                  >
                    <Link href={localeHref('/app/history', locale)}>
                      {copy.student.viewHistoryAction}
                    </Link>
                  </Button>
                ) : null
              }
            />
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
              <div className="space-y-3">
                {recentRows.map(({ routeSlug, summary }) => (
                  <RecentAttemptCard
                    key={routeSlug}
                    routeSlug={routeSlug}
                    summary={summary}
                    locale={locale}
                    copy={copy}
                    canOpenHistory={canOpenHistory}
                  />
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
