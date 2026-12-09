import * as React from 'react';
import { getUiCopy } from '@/lib/ui/i18n';
import type { UiLocale } from '@/lib/ui/types';
import { Alert } from '@/components/ui/alert';
import { Badge, type BadgeProps } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import {
  EmptyState,
  ErrorState,
  LoadingState,
} from '@/components/ui/state-feedback';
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

export function formatUtcTimestamp(
  isoTimestamp: string,
  locale: UiLocale,
): string {
  const date = new Date(isoTimestamp);
  if (Number.isNaN(date.getTime())) {
    return isoTimestamp;
  }
  const day = date.getUTCDate();
  const month = MONTH_NAMES[locale][date.getUTCMonth()];
  const year = date.getUTCFullYear();
  const hours = String(date.getUTCHours()).padStart(2, '0');
  const minutes = String(date.getUTCMinutes()).padStart(2, '0');
  if (locale === 'id') {
    return `${day} ${month} ${year}, ${hours}.${minutes} UTC`;
  }
  return `${month} ${day}, ${year}, ${hours}:${minutes} UTC`;
}

export function SyntheticSampleBanner({ locale }: { locale: UiLocale }) {
  const copy = getDashboardCommonCopy(locale);

  return (
    <Alert variant="warning" title={copy.sampleBannerTitle}>
      <p>{copy.sampleBannerBody}</p>
    </Alert>
  );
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
    <Card>
      <CardHeader className="pb-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="space-y-1">
            <CardTitle>{title}</CardTitle>
            <CardDescription>{description}</CardDescription>
          </div>
          <Badge variant="warning">{copy.sampleBadge}</Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {metrics.map((metric) => (
            <div
              key={metric.label}
              className="rounded-md border border-border bg-background p-3"
            >
              <dt className="text-xs font-medium text-muted-foreground">
                {metric.label}
              </dt>
              <dd className="mt-1 text-xl font-bold tabular-nums text-foreground">
                {metric.value}
              </dd>
            </div>
          ))}
        </dl>
        <p className="text-xs leading-relaxed text-muted-foreground">
          {copy.noCombinedScoreNote}
        </p>
      </CardContent>
    </Card>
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
        const primarySeries = aggregate?.scoreSeries[0] ?? null;

        return (
          <Card key={activityType} className="flex flex-col justify-between">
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
                    <div className="rounded-md border border-border bg-background px-3 py-2">
                      <dt className="text-xs text-muted-foreground">
                        {copy.totalSessionsLabel}
                      </dt>
                      <dd className="mt-0.5 font-semibold tabular-nums text-foreground">
                        {aggregate.sourceSessionCount}
                      </dd>
                    </div>
                    <div className="rounded-md border border-border bg-background px-3 py-2">
                      <dt className="text-xs text-muted-foreground">
                        {copy.scoredSessionsLabel}
                      </dt>
                      <dd className="mt-0.5 font-semibold tabular-nums text-foreground">
                        {aggregate.scoredSessionCount}
                      </dd>
                    </div>
                  </dl>
                  {primarySeries ? (
                    <div className="rounded-md border border-border bg-muted/50 px-3 py-2.5 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium text-muted-foreground">
                          {copy.averageSampleLabel}
                        </span>
                        <span className="text-sm font-bold tabular-nums text-foreground">
                          {primarySeries.averageScore ?? copy.noScoreRecorded}
                        </span>
                      </div>
                      <p className="mt-1 text-muted-foreground">
                        {copy.scoreScaleLabel}:{' '}
                        {primarySeries.scoreScale.minimum}
                        {locale === 'id' ? ' s.d. ' : ' to '}
                        {primarySeries.scoreScale.maximum} (
                        {copy.eligibleCountLabel}: {primarySeries.eligibleCount}
                        )
                      </p>
                    </div>
                  ) : (
                    <p className="rounded-md border border-border bg-muted/50 px-3 py-2 text-xs text-muted-foreground">
                      {copy.noScoreRecorded}
                    </p>
                  )}
                </>
              ) : (
                <p className="rounded-md border border-border bg-muted/50 px-3 py-2.5 text-xs leading-relaxed text-muted-foreground">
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
}: {
  locale: UiLocale;
  activityType: ActivityType;
}) {
  const copy = getDashboardCommonCopy(locale);
  const variant: BadgeProps['variant'] =
    activityType === 'conversation'
      ? 'default'
      : activityType === 'activity'
        ? 'secondary'
        : 'outline';

  return <Badge variant={variant}>{copy.activityLabels[activityType]}</Badge>;
}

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

  const assessmentVariant: BadgeProps['variant'] =
    assessmentStatus === 'completed'
      ? 'success'
      : assessmentStatus === 'withheld' || assessmentStatus === 'pending'
        ? 'warning'
        : assessmentStatus === 'failed'
          ? 'destructive'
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
