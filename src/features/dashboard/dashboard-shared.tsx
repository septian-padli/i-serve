import { cn } from '@/lib/ui/cn';
import * as React from 'react';
import { getUiCopy } from '@/lib/ui/i18n';
import type { UiLocale } from '@/lib/ui/types';
import { Badge, type BadgeProps } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  cardVariants,
} from '@/components/ui/card';
import {
  EmptyState,
  ErrorState,
  LoadingState,
} from '@/components/ui/state-feedback';
import { ActivityBadge } from '@/components/patterns/activity-badge';
import { MetricTile } from '@/components/patterns/stat-card';
import { SectionCard } from '@/components/patterns/section-card';
import { getDashboardCommonCopy } from './dashboard-copy';
import type {
  ActivityType,
  SessionSummary,
  StatisticsView,
  SyntheticStudentActivitySummary,
} from './types';

const MONTH_NAMES: Readonly<Record<UiLocale, readonly string[]>> = {
  en: [
    'Jan',
    'Feb',
    'Mar',
    'Apr',
    'May',
    'Jun',
    'Jul',
    'Aug',
    'Sep',
    'Oct',
    'Nov',
    'Dec',
  ],
  id: [
    'Jan',
    'Feb',
    'Mar',
    'Apr',
    'Mei',
    'Jun',
    'Jul',
    'Agu',
    'Sep',
    'Okt',
    'Nov',
    'Des',
  ],
};

function parseUtcParts(
  isoTimestamp: string,
  locale: UiLocale,
): {
  day: number;
  month: string;
  year: number;
  hours: string;
  minutes: string;
} | null {
  const date = new Date(isoTimestamp);
  if (Number.isNaN(date.getTime())) {
    return null;
  }
  return {
    day: date.getUTCDate(),
    month: MONTH_NAMES[locale][date.getUTCMonth()],
    year: date.getUTCFullYear(),
    hours: String(date.getUTCHours()).padStart(2, '0'),
    minutes: String(date.getUTCMinutes()).padStart(2, '0'),
  };
}

export function formatUtcTimestamp(
  isoTimestamp: string,
  locale: UiLocale,
): string {
  const parts = parseUtcParts(isoTimestamp, locale);
  if (!parts) {
    return isoTimestamp;
  }
  const { day, month, year, hours, minutes } = parts;
  if (locale === 'id') {
    return `${day} ${month} ${year}, ${hours}.${minutes} UTC`;
  }
  return `${month} ${day}, ${year}, ${hours}:${minutes} UTC`;
}

export function formatAttemptTimestamp(
  isoTimestamp: string,
  locale: UiLocale,
): string {
  const parts = parseUtcParts(isoTimestamp, locale);
  if (!parts) {
    return isoTimestamp;
  }
  const { day, month, year, hours, minutes } = parts;
  if (locale === 'id') {
    return `${day} ${month} ${year} · ${hours}.${minutes}`;
  }
  return `${month} ${day}, ${year} · ${hours}:${minutes}`;
}

export function OverallCountsSummary({
  locale,
  statistics,
  title,
  description,
}: {
  locale: UiLocale;
  statistics: StatisticsView;
  title: string;
  description: string;
}) {
  const copy = getDashboardCommonCopy(locale);
  const aggregate = statistics.aggregate;

  const totalSessions = aggregate ? Number(aggregate.sourceSessionCount) : null;
  const scoredSessions = aggregate
    ? Number(aggregate.scoredSessionCount)
    : null;
  const nonScoredSessions =
    totalSessions !== null && scoredSessions !== null
      ? Math.max(0, totalSessions - scoredSessions)
      : null;

  const withheldCount = aggregate?.statusCounts.assessment.withheld
    ? Number(aggregate.statusCounts.assessment.withheld)
    : 0;
  const pendingCount =
    (aggregate?.statusCounts.assessment.pending
      ? Number(aggregate.statusCounts.assessment.pending)
      : 0) +
    (aggregate?.statusCounts.assessment.processing
      ? Number(aggregate.statusCounts.assessment.processing)
      : 0);
  const failedOrCancelledCount =
    (aggregate?.statusCounts.interaction.failed
      ? Number(aggregate.statusCounts.interaction.failed)
      : 0) +
    (aggregate?.statusCounts.interaction.cancelled
      ? Number(aggregate.statusCounts.interaction.cancelled)
      : 0);

  const metrics = [
    {
      label: copy.totalSessionsLabel,
      value: totalSessions !== null ? String(totalSessions) : '-',
    },
    {
      label: copy.scoredSessionsLabel,
      value: scoredSessions !== null ? String(scoredSessions) : '-',
    },
    {
      label: copy.nonScoredSessionsLabel,
      value: nonScoredSessions !== null ? String(nonScoredSessions) : '-',
    },
    {
      label: copy.withheldSessionsLabel,
      value: String(withheldCount),
    },
    {
      label: copy.pendingSessionsLabel,
      value: String(pendingCount),
    },
    {
      label: copy.failedOrCancelledLabel,
      value: String(failedOrCancelledCount),
    },
  ];

  return (
    <SectionCard title={title} description={description}>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {metrics.map((metric) => (
          <MetricTile
            key={metric.label}
            className="p-3 sm:p-3.5"
            label={metric.label}
            value={metric.value}
          />
        ))}
      </div>
      <p className="mt-4 text-xs leading-relaxed text-muted-foreground">
        {copy.noCombinedScoreNote}
      </p>
    </SectionCard>
  );
}

const STATS_BADGE_VARIANT: Record<
  StatisticsView['status'],
  BadgeProps['variant']
> = {
  ready: 'info',
  pending: 'warning',
  stale: 'warning',
  unavailable: 'neutral',
};

export function ActivityStatsGrid({
  locale,
  items,
}: {
  locale: UiLocale;
  items: readonly SyntheticStudentActivitySummary[];
}) {
  const copy = getDashboardCommonCopy(locale);

  return (
    <div className="grid gap-4 md:grid-cols-3">
      {items.map((item) => {
        const { activityType, statistics } = item;
        const aggregate = statistics.aggregate;
        const scoreSeries = aggregate?.scoreSeries ?? [];
        const tone =
          activityType === 'conversation'
            ? 'conversation'
            : activityType === 'activity'
              ? 'ai-activity'
              : 'vocab-focus';
        return (
          <Card
            key={activityType}
            tone={tone}
            className="flex flex-col justify-between"
          >
            <CardHeader className="pb-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <CardTitle className="text-base">
                  {copy.activityLabels[activityType]}
                </CardTitle>
                <Badge variant={STATS_BADGE_VARIANT[statistics.status]}>
                  {copy.statisticsStatusLabels[statistics.status]}
                </Badge>
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              {aggregate ? (
                <>
                  <dl className="grid grid-cols-2 gap-2.5 text-sm">
                    <div
                      className={cn(
                        cardVariants({ variant: 'subtle' }),
                        'bg-card',
                        'px-3 py-2',
                      )}
                    >
                      <dt className="text-xs text-muted-foreground">
                        {copy.totalSessionsLabel}
                      </dt>
                      <dd className="mt-0.5 font-semibold tabular-nums text-foreground">
                        {aggregate.sourceSessionCount}
                      </dd>
                    </div>
                    <div
                      className={cn(
                        cardVariants({ variant: 'subtle' }),
                        'bg-card',
                        'px-3 py-2',
                      )}
                    >
                      <dt className="text-xs text-muted-foreground">
                        {copy.scoredSessionsLabel}
                      </dt>
                      <dd className="mt-0.5 font-semibold tabular-nums text-foreground">
                        {aggregate.scoredSessionCount}
                      </dd>
                    </div>
                  </dl>
                  {scoreSeries.length > 0 ? (
                    <div className="space-y-2">
                      {scoreSeries.map((series) => (
                        <div
                          key={`${series.activityType}|${series.comparisonKey}|${series.synthetic === true ? 'synthetic' : 'real'}`}
                          className={cn(
                            cardVariants({ variant: 'subtle' }),
                            'bg-card',
                            'space-y-1 px-3 py-2.5 text-xs',
                          )}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-medium text-muted-foreground">
                              {copy.averageSampleLabel}
                            </span>
                            <span className="text-sm font-bold tabular-nums text-foreground">
                              {series.averageScore ?? copy.noScoreRecorded}
                            </span>
                          </div>
                          {series.synthetic === true ? (
                            <Badge variant="neutral" size="sm">
                              {copy.syntheticSeriesLabel}
                            </Badge>
                          ) : null}
                          <p className="break-words text-muted-foreground">
                            {series.comparisonKey}
                          </p>
                          <p className="text-muted-foreground">
                            {copy.scoreScaleLabel}: {series.scoreScale.minimum}
                            {locale === 'id' ? ' s.d. ' : ' to '}
                            {series.scoreScale.maximum} (
                            {copy.eligibleCountLabel}: {series.eligibleCount})
                          </p>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p
                      className={cn(
                        cardVariants({ variant: 'subtle' }),
                        'bg-card',
                        'px-3 py-2 text-xs text-muted-foreground',
                      )}
                    >
                      {copy.noScoreRecorded}
                    </p>
                  )}
                </>
              ) : (
                <p
                  className={cn(
                    cardVariants({ variant: 'subtle' }),
                    'bg-card',
                    'px-3 py-2.5 text-xs leading-relaxed text-muted-foreground',
                  )}
                >
                  {copy.noScoreRecorded}
                </p>
              )}
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}

export function ActivityTypeBadge({
  locale,
  activityType,
  size,
  showIcon,
}: {
  locale: UiLocale;
  activityType: ActivityType;
  size?: BadgeProps['size'];
  showIcon?: boolean;
}) {
  const copy = getDashboardCommonCopy(locale);
  return (
    <ActivityBadge activityType={activityType} size={size} showIcon={showIcon}>
      {copy.activityLabels[activityType]}
    </ActivityBadge>
  );
}

export const ASSESSMENT_BADGE_VARIANT: Record<
  NonNullable<SessionSummary['status']['assessmentStatus']>,
  BadgeProps['variant']
> = {
  completed: 'success',
  withheld: 'warning',
  pending: 'warning',
  processing: 'warning',
  failed: 'destructive',
  not_applicable: 'neutral',
};

export function SessionOutcomeDisplay({
  locale,
  summary,
}: {
  locale: UiLocale;
  summary: SessionSummary;
}) {
  const copy = getDashboardCommonCopy(locale);
  const { interactionStatus, assessmentStatus } = summary.status;

  const interactionVariant: BadgeProps['variant'] =
    interactionStatus === 'finished'
      ? 'success'
      : interactionStatus === 'failed'
        ? 'destructive'
        : interactionStatus === 'cancelled' ||
            interactionStatus === 'interrupted'
          ? 'warning'
          : 'neutral';

  const assessmentVariant: BadgeProps['variant'] = assessmentStatus
    ? ASSESSMENT_BADGE_VARIANT[assessmentStatus]
    : 'neutral';

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Badge variant={interactionVariant}>
        {copy.interactionStatusLabels[interactionStatus]}
      </Badge>
      {assessmentStatus ? (
        <Badge variant={assessmentVariant}>
          {copy.assessmentStatusLabels[assessmentStatus]}
        </Badge>
      ) : null}
      <span className="text-sm font-semibold tabular-nums text-foreground">
        {summary.finalScore !== null
          ? `${summary.finalScore}`
          : copy.noScoreRecorded}
      </span>
    </div>
  );
}

export function DashboardStateView({
  state,
  loadingLabel,
  emptyTitle,
  emptyDescription,
  errorTitle,
  errorDescription,
  locale,
  onRetry,
}: {
  state: 'loading' | 'error' | 'empty';
  loadingLabel: string;
  emptyTitle: string;
  emptyDescription: string;
  errorTitle: string;
  errorDescription: string;
  locale: UiLocale;
  onRetry?: () => void;
}) {
  const uiCopy = getUiCopy(locale);

  if (state === 'loading') {
    return <LoadingState label={loadingLabel} />;
  }

  if (state === 'error') {
    return (
      <ErrorState
        title={errorTitle}
        description={errorDescription}
        action={
          onRetry ? (
            <Button type="button" variant="outline" onClick={onRetry}>
              {uiCopy.actions.retry}
            </Button>
          ) : undefined
        }
      />
    );
  }

  return <EmptyState title={emptyTitle} description={emptyDescription} />;
}
