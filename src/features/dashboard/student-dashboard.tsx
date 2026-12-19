'use client';

import * as React from 'react';
import Link from 'next/link';
import { ArrowRight, CheckCircle2, Info, Layers, Target } from 'lucide-react';
import { cn } from '@/lib/ui/cn';
import type { UiLocale } from '@/lib/ui/types';
import { localeHref } from '@/features/application/locale';
import { useBanners } from '@/features/banners/use-banners';
import {
  buildStudentDashboardData,
  loadStudentDashboardData,
} from '@/features/student/student-data';
import { PageHeader } from '@/components/layout/page-header';
import {
  EmptyState,
  ErrorState,
  RowActionLink,
  SectionHeader,
} from '@/components/patterns';
import {
  ACTIVITY_ICON,
  ACTIVITY_TINT_CLASS,
} from '@/components/patterns/activity-badge';
import { formatResultScore } from '@/components/patterns/result-detail-helpers';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/state-feedback';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
  cardVariants,
} from '@/components/ui/card';
import {
  ASSESSMENT_BADGE_VARIANT,
  ActivityStatsGrid,
  ActivityTypeBadge,
  DashboardStateView,
  ProgressMeter,
  deriveUnitProgressStatus,
  formatAttemptTimestamp,
  formatUtcTimestamp,
  splitSyntheticTitle,
} from './dashboard-shared';
import {
  getStudentDashboardCopy,
  type StudentDashboardCopy,
} from './student-dashboard-copy';
import { StudentBannerCarousel } from './student-banner-carousel';
import {
  toUiIdentity,
  type DashboardIdentity,
  type DashboardResourceState,
  type DashboardState,
  type SessionSummary,
  type StudentDashboardData,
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
  data?: StudentDashboardData | null;
  className?: string;
}

const MAX_DASHBOARD_RECENT_ATTEMPTS = 3;

const DEFAULT_STUDENT_ROUTES = [
  '/app',
  '/app/learning',
  '/app/history',
  '/app/settings',
] as const;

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
                    {formatResultScore(summary.finalScore) ??
                      summary.finalScore}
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
            <RowActionLink
              href={localeHref(`/app/history/${routeSlug}`, locale)}
              label={copy.student.viewDetailAction}
              className="text-foreground/80 group-hover:bg-muted group-hover:text-foreground"
            />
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
  data,
  className,
}: StudentDashboardProps) {
  const copy = getStudentDashboardCopy(locale);
  const banners = useBanners(locale);
  const [liveData, setLiveData] = React.useState<StudentDashboardData | null>(
    null,
  );
  const [reloadNonce, setReloadNonce] = React.useState(0);

  const actor = profile ?? identity;
  const resolvedIdentity = actor ? toUiIdentity(actor) : null;
  const availableSet = React.useMemo(
    () => new Set(availableRoutes),
    [availableRoutes],
  );

  React.useEffect(() => {
    if (data !== undefined) return;
    let cancelled = false;
    async function load() {
      setLiveData(null);
      try {
        const loaded = await loadStudentDashboardData({ locale });
        if (cancelled) return;
        setLiveData(loaded);
      } catch {
        if (cancelled) return;
        setLiveData(
          buildStudentDashboardData({
            locale,
            units: null,
            sessions: null,
            activityStatistics: [],
            states: {
              learning: 'error',
              history: 'error',
              statistics: 'error',
            },
          }),
        );
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [data, locale, reloadNonce]);

  const resolvedData = data !== undefined ? data : liveData;
  const retry = React.useCallback(() => {
    if (onRetry) {
      onRetry();
      return;
    }
    setReloadNonce((value) => value + 1);
  }, [onRetry]);

  const effectiveState: DashboardState = !resolvedIdentity
    ? 'error'
    : isLoading
      ? 'loading'
      : error
        ? 'error'
        : state === 'empty'
          ? 'empty'
          : data !== undefined
            ? state
            : resolvedData === null
              ? 'loading'
              : state;

  const learningState: DashboardResourceState =
    resolvedData?.sectionStates.learning ?? 'loading';
  const historyState: DashboardResourceState =
    resolvedData?.sectionStates.history ?? 'loading';
  const statisticsState: DashboardResourceState =
    resolvedData?.sectionStates.statistics ?? 'loading';
  const rawRecentCount = resolvedData?.recentActivities?.length ?? 0;
  const recentRows = React.useMemo(() => {
    return (resolvedData?.recentActivities ?? [])
      .slice(0, MAX_DASHBOARD_RECENT_ATTEMPTS)
      .map((summary) => ({
        routeSlug: summary.status.sessionSlug,
        summary,
      }));
  }, [resolvedData?.recentActivities]);
  const recentTotal = Math.max(
    resolvedData?.attemptSummary?.sessionCount ?? 0,
    rawRecentCount,
  );
  const recentLimited = recentTotal > recentRows.length;
  const overallSummary = resolvedData?.attemptSummary ?? null;
  const overallMetrics = React.useMemo(
    () => [
      {
        label: copy.common.totalSessionsLabel,
        value: overallSummary ? String(overallSummary.sessionCount) : '-',
      },
      {
        label: copy.common.scoredSessionsLabel,
        value: overallSummary ? String(overallSummary.scoredCount) : '-',
      },
      {
        label: copy.common.pendingSessionsLabel,
        value: overallSummary ? String(overallSummary.pendingCount) : '-',
      },
      {
        label: copy.common.nonScoredSessionsLabel,
        value: overallSummary ? String(overallSummary.withoutScoreCount) : '-',
      },
    ],
    [copy.common, overallSummary],
  );
  const progress = resolvedData?.progress;
  const learningUnits = resolvedData?.learningUnits ?? [];

  const canOpenLearning = availableSet.has('/app/learning');
  const canOpenHistory = availableSet.has('/app/history');
  const welcomeTitle = resolvedIdentity
    ? `${copy.student.welcomePrefix} ${resolvedIdentity.displayName}`
    : copy.student.pageTitle;
  const continueHeadingId = React.useId();
  const overallHeadingId = React.useId();
  const activityHeadingId = React.useId();
  const recentHeadingId = React.useId();
  const resolvedRecentRows = recentRows;

  const showWelcomeIllustration =
    effectiveState !== 'ready' || banners.state !== 'ready';

  return (
    <div className={cn('space-y-8', className)}>
      <div className="flex items-start justify-between gap-6 border-b border-border pb-5">
        <PageHeader
          title={welcomeTitle}
          description={copy.student.welcomeSubtitle}
          className="min-w-0 flex-1 border-b-0 pb-0"
        />
        {showWelcomeIllustration ? (
          <div
            aria-hidden="true"
            className="hidden shrink-0 items-center justify-center rounded-2xl border border-border/60 bg-card/75 p-2 shadow-[var(--shadow-surface)] sm:flex"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/assets/images/book-mic-illustration.webp"
              alt=""
              width={632}
              height={632}
              loading="lazy"
              decoding="async"
              draggable={false}
              className="size-16 object-contain lg:size-20"
            />
          </div>
        ) : null}
      </div>

      {effectiveState === 'ready' ? (
        banners.state === 'loading' ? (
          <Skeleton className="aspect-[4/1] w-full" />
        ) : banners.state === 'ready' ? (
          <StudentBannerCarousel
            locale={locale}
            copy={copy.student}
            slides={banners.slides}
            canOpenLearning={canOpenLearning}
          />
        ) : null
      ) : null}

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
                    className="w-full sm:w-auto"
                  >
                    <Link href={localeHref('/app/learning', locale)}>
                      {copy.student.browseLearningAction}
                    </Link>
                  </Button>
                ) : null
              }
            />
            <div
              className={cn(
                cardVariants({ variant: 'subtle' }),
                'space-y-3 bg-card px-5 py-4',
              )}
            >
              <div className="flex flex-col gap-2.5 sm:flex-row sm:items-end sm:justify-between sm:gap-6">
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-1.5">
                    <p className="text-sm font-semibold text-foreground">
                      {copy.student.progressTitle}
                    </p>
                    <span
                      title={copy.student.progressMethodNote}
                      className="inline-flex items-center text-muted-foreground/80"
                    >
                      <Info className="size-3.5" aria-hidden="true" />
                      <span className="sr-only">
                        {copy.student.progressMethodNote}
                      </span>
                    </span>
                  </div>
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    {copy.student.progressDescription}
                  </p>
                </div>
                <div className="min-w-0 shrink-0 text-sm font-semibold tabular-nums text-foreground sm:text-right">
                  {progress?.status === 'ready' &&
                  progress.completedActivities !== null &&
                  progress.totalActivities !== null &&
                  progress.percent !== null ? (
                    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 sm:justify-end">
                      <span className="text-xs font-medium text-muted-foreground sm:text-sm">
                        {copy.student.progressSummary(
                          progress.completedActivities,
                          progress.totalActivities,
                        )}
                      </span>
                      <span className="text-lg font-bold text-foreground">
                        ({progress.percent}%)
                      </span>
                    </div>
                  ) : progress?.status === 'empty' ? (
                    <span className="text-muted-foreground">
                      {copy.student.progressNoActivities}
                    </span>
                  ) : (
                    <span className="text-muted-foreground">
                      {copy.student.progressUnavailable}
                    </span>
                  )}
                </div>
              </div>
              {progress?.status === 'ready' && progress.percent !== null ? (
                <ProgressMeter
                  value={progress.percent}
                  label={copy.student.progressTitle}
                  size="md"
                />
              ) : null}
            </div>
            {progress?.status === 'unavailable' ? (
              <p className="text-xs leading-relaxed text-muted-foreground">
                {copy.student.progressPartialDescription}
              </p>
            ) : null}
            {learningState === 'error' ? (
              <ErrorState
                title={copy.student.learningErrorTitle}
                description={copy.student.learningErrorDescription}
                onRetry={retry}
              />
            ) : learningState === 'loading' ? (
              <Skeleton className="h-32 w-full" />
            ) : learningUnits.length === 0 ? (
              <EmptyState
                title={copy.student.noPublishedUnits}
                description={copy.student.freeSelectionNote}
              />
            ) : (
              <div
                className={cn(
                  'grid gap-4',
                  learningUnits.length > 1 && 'md:grid-cols-2',
                )}
              >
                {learningUnits.map((unit) => {
                  const unitProgress = progress?.byUnit[unit.unitSlug];
                  const { isSynthetic, cleanTitle } = splitSyntheticTitle(
                    unit.unitTitle,
                  );
                  const {
                    hasReadyProgress,
                    unitTotal,
                    unitCompleted,
                    isUnitCompleted,
                    isUnitInProgress,
                    unitPercent,
                  } = deriveUnitProgressStatus(unitProgress);

                  return (
                    <Card
                      key={unit.unitSlug}
                      className="group flex flex-col justify-between transition-[border-color,box-shadow] duration-150 hover:border-foreground/20 hover:shadow-[var(--shadow-raised)]"
                    >
                      <CardHeader className="space-y-2 pb-3">
                        {isSynthetic || isUnitCompleted || isUnitInProgress ? (
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            {isSynthetic ? (
                              <Badge variant="neutral" size="sm">
                                {copy.student.syntheticBadgeLabel}
                              </Badge>
                            ) : (
                              <span />
                            )}
                            {isUnitCompleted ? (
                              <Badge variant="success" size="sm">
                                <CheckCircle2 aria-hidden="true" />
                                {copy.student.unitCompletedLabel}
                              </Badge>
                            ) : isUnitInProgress ? (
                              <Badge variant="default" size="sm">
                                {copy.student.unitInProgressLabel}
                              </Badge>
                            ) : null}
                          </div>
                        ) : null}
                        <CardTitle className="text-lg leading-snug">
                          {cleanTitle}
                        </CardTitle>
                        {unit.unitSummary ? (
                          <CardDescription className="line-clamp-2">
                            {unit.unitSummary}
                          </CardDescription>
                        ) : null}
                      </CardHeader>

                      <CardContent className="space-y-3.5 pb-4">
                        {unit.enabledActivities.length > 0 ? (
                          <div className="flex flex-wrap gap-1.5">
                            {unit.enabledActivities.map((activityType) => (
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
                        {unitProgress ? (
                          hasReadyProgress ? (
                            <div className="space-y-1.5">
                              <div className="flex items-center justify-between gap-2 text-xs">
                                <span className="text-muted-foreground">
                                  {copy.student.unitProgressSummary(
                                    unitCompleted,
                                    unitTotal,
                                  )}
                                </span>
                                <span className="font-semibold tabular-nums text-foreground">
                                  {unitPercent}%
                                </span>
                              </div>
                              <ProgressMeter
                                value={unitPercent}
                                label={`${cleanTitle} - ${copy.student.progressTitle}`}
                                size="sm"
                              />
                            </div>
                          ) : (
                            <p className="text-xs text-muted-foreground">
                              {unitProgress.status === 'empty'
                                ? copy.student.progressNoActivities
                                : copy.student.progressUnavailable}
                            </p>
                          )
                        ) : null}
                      </CardContent>

                      <CardFooter className="justify-between gap-3 border-t border-border/50 pt-3.5">
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                          <span className="inline-flex items-center gap-1.5">
                            <Layers className="size-3.5" aria-hidden="true" />
                            <span>
                              {copy.student.publishedScenariosCount(
                                unit.scenarioCount,
                              )}
                            </span>
                          </span>
                          <span className="inline-flex items-center gap-1.5">
                            <Target className="size-3.5" aria-hidden="true" />
                            <span>
                              {copy.student.objectivesCount(
                                unit.objectivesCount,
                              )}
                            </span>
                          </span>
                        </div>

                        {canOpenLearning ? (
                          <Button
                            asChild
                            size="sm"
                            variant={isUnitCompleted ? 'outline' : 'default'}
                          >
                            <Link href={unit.href}>
                              <span>
                                {isUnitCompleted
                                  ? copy.student.reviewUnitAction
                                  : isUnitInProgress
                                    ? copy.student.continueUnitAction
                                    : copy.student.openUnitAction}
                              </span>
                              <ArrowRight
                                className="size-3.5 transition-transform duration-150 group-hover:translate-x-0.5"
                                aria-hidden="true"
                              />
                            </Link>
                          </Button>
                        ) : null}
                      </CardFooter>
                    </Card>
                  );
                })}
              </div>
            )}
          </section>

          <section aria-labelledby={overallHeadingId} className="space-y-4">
            <SectionHeader
              id={overallHeadingId}
              title={copy.student.overallTitle}
              description={copy.student.overallDescription}
              divider
            />
            {historyState === 'error' ? (
              <ErrorState
                title={copy.student.historyErrorTitle}
                description={copy.student.historyErrorDescription}
                onRetry={retry}
              />
            ) : historyState === 'loading' ? (
              <Skeleton className="h-24 w-full" />
            ) : (
              <Card aria-label={copy.student.overallTitle}>
                <dl className="grid grid-cols-2 gap-4 p-4 sm:grid-cols-4 sm:gap-0 sm:divide-x sm:divide-border/60 sm:p-0">
                  {overallMetrics.map((metric) => (
                    <div key={metric.label} className="min-w-0 sm:px-5 sm:py-4">
                      <dt className="text-xs font-medium leading-snug text-muted-foreground">
                        {metric.label}
                      </dt>
                      <dd className="mt-1.5 text-2xl font-semibold leading-tight tracking-tight tabular-nums text-foreground">
                        {metric.value}
                      </dd>
                    </div>
                  ))}
                </dl>
                {overallSummary &&
                (overallSummary.withheldCount > 0 ||
                  overallSummary.failedOrCancelledCount > 0) ? (
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-border/50 px-4 py-2.5 text-xs text-muted-foreground tabular-nums sm:px-5">
                    <span>
                      {copy.common.withheldSessionsLabel}:{' '}
                      {overallSummary.withheldCount}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {copy.common.failedOrCancelledLabel}:{' '}
                      {overallSummary.failedOrCancelledCount}
                    </span>
                  </div>
                ) : null}
              </Card>
            )}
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
            {statisticsState === 'loading' ? (
              <Skeleton className="h-48 w-full" />
            ) : (
              <>
                {statisticsState === 'error' ? (
                  <ErrorState
                    title={copy.student.statisticsErrorTitle}
                    description={copy.student.statisticsErrorDescription}
                    onRetry={retry}
                  />
                ) : null}
                <ActivityStatsGrid
                  locale={locale}
                  items={resolvedData?.activityStatistics ?? []}
                />
              </>
            )}
          </section>

          <section aria-labelledby={recentHeadingId} className="space-y-4">
            <SectionHeader
              id={recentHeadingId}
              title={copy.student.recentTitle}
              description={copy.student.recentDescription}
              divider
              actions={
                canOpenHistory ? (
                  <Button asChild variant="outline" size="sm">
                    <Link href={localeHref('/app/history', locale)}>
                      {copy.student.viewHistoryAction}
                    </Link>
                  </Button>
                ) : null
              }
            />
            {recentLimited && historyState === 'ready' ? (
              <p
                role="status"
                className="text-xs leading-relaxed text-muted-foreground"
              >
                {copy.student.recentLimitedNotice(
                  recentRows.length,
                  recentTotal,
                )}
              </p>
            ) : null}
            {historyState === 'error' ? (
              <ErrorState
                title={copy.student.historyErrorTitle}
                description={copy.student.historyErrorDescription}
                onRetry={retry}
              />
            ) : historyState === 'loading' ? (
              <Skeleton className="h-32 w-full" />
            ) : resolvedRecentRows.length === 0 ? (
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
                {resolvedRecentRows.map(({ routeSlug, summary }) => (
                  <RecentAttemptCard
                    key={routeSlug}
                    routeSlug={routeSlug}
                    summary={summary}
                    locale={locale}
                    copy={copy}
                    canOpenHistory={canOpenHistory}
                  />
                ))}
                {recentLimited && canOpenHistory ? (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-card)] border border-border/80 bg-card/70 px-4 py-3">
                    <p className="text-xs leading-relaxed text-muted-foreground">
                      {copy.student.recentMoreHistoryPrompt(
                        recentTotal - resolvedRecentRows.length,
                      )}
                    </p>
                    <Button
                      asChild
                      variant="outline"
                      size="sm"
                      className="w-full sm:w-auto"
                    >
                      <Link href={localeHref('/app/history', locale)}>
                        <span>{copy.student.viewHistoryAction}</span>
                        <ArrowRight className="size-4" aria-hidden="true" />
                      </Link>
                    </Button>
                  </div>
                ) : null}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
