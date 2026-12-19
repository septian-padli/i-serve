import { cn } from '@/lib/ui/cn';
import * as React from 'react';
import { getUiCopy } from '@/lib/ui/i18n';
import type { UiLocale } from '@/lib/ui/types';
import { Badge, type BadgeProps } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  EmptyState,
  ErrorState,
  LoadingState,
} from '@/components/ui/state-feedback';
import {
  ACTIVITY_ICON,
  ActivityBadge,
} from '@/components/patterns/activity-badge';
import { MetricTile } from '@/components/patterns/stat-card';
import { SectionCard } from '@/components/patterns/section-card';
import { formatResultScore } from '@/components/patterns/result-detail-helpers';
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

const ACTIVITY_SURFACE_STYLE: Record<
  ActivityType,
  { ink: string; muted: string; divider: string }
> = {
  conversation: {
    ink: 'text-[var(--activity-conversation-ink)]',
    muted: 'text-[var(--activity-conversation-muted)]',
    divider: 'border-[var(--activity-conversation-line)]',
  },
  activity: {
    ink: 'text-[var(--activity-ai-ink)]',
    muted: 'text-[var(--activity-ai-muted)]',
    divider: 'border-[var(--activity-ai-line)]',
  },
  vocab_focus: {
    ink: 'text-[var(--activity-vocab-ink)]',
    muted: 'text-[var(--activity-vocab-muted)]',
    divider: 'border-[var(--activity-vocab-line)]',
  },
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
        const Icon = ACTIVITY_ICON[activityType];
        const surface = ACTIVITY_SURFACE_STYLE[activityType];
        const tone =
          activityType === 'conversation'
            ? 'conversation'
            : activityType === 'activity'
              ? 'ai-activity'
              : 'vocab-focus';
        return (
          <Card key={activityType} tone={tone} className="flex flex-col">
            <CardHeader className="pb-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2.5">
                  <span
                    aria-hidden="true"
                    className={cn(
                      'flex size-8 shrink-0 items-center justify-center rounded-lg border',
                      surface.divider,
                      surface.ink,
                    )}
                  >
                    <Icon className="size-4" />
                  </span>
                  <CardTitle className={cn('text-base', surface.ink)}>
                    {copy.activityLabels[activityType]}
                  </CardTitle>
                </div>
                {statistics.status !== 'ready' ? (
                  <Badge variant={STATS_BADGE_VARIANT[statistics.status]}>
                    {copy.statisticsStatusLabels[statistics.status]}
                  </Badge>
                ) : null}
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              {aggregate ? (
                <>
                  <dl className="grid grid-cols-2 gap-4">
                    <div className="min-w-0">
                      <dt className={cn('text-xs font-medium', surface.muted)}>
                        {copy.totalSessionsLabel}
                      </dt>
                      <dd
                        className={cn(
                          'mt-1 text-2xl font-semibold leading-none tabular-nums',
                          surface.ink,
                        )}
                      >
                        {aggregate.sourceSessionCount}
                      </dd>
                    </div>
                    <div className="min-w-0">
                      <dt className={cn('text-xs font-medium', surface.muted)}>
                        {copy.scoredSessionsLabel}
                      </dt>
                      <dd
                        className={cn(
                          'mt-1 text-2xl font-semibold leading-none tabular-nums',
                          surface.ink,
                        )}
                      >
                        {aggregate.scoredSessionCount}
                      </dd>
                    </div>
                  </dl>
                  <div className={cn('border-t pt-3', surface.divider)}>
                    {scoreSeries.length > 0 ? (
                      <div className="space-y-2.5">
                        {scoreSeries.map((series) => (
                          <div
                            key={`${series.activityType}|${series.comparisonKey}|${series.synthetic === true ? 'synthetic' : 'real'}`}
                            className="space-y-1 text-xs"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span
                                  className={cn('font-medium', surface.muted)}
                                >
                                  {copy.averageSampleLabel}
                                </span>
                                {series.synthetic === true ? (
                                  <Badge variant="neutral" size="sm">
                                    {copy.syntheticSeriesLabel}
                                  </Badge>
                                ) : null}
                              </div>
                              <span
                                className={cn(
                                  'text-base font-bold tabular-nums',
                                  surface.ink,
                                )}
                              >
                                {series.averageScore ?? copy.noScoreRecorded}
                              </span>
                            </div>
                            <p className={cn('tabular-nums', surface.muted)}>
                              {copy.scoreScaleLabel}:{' '}
                              {series.scoreScale.minimum}
                              {locale === 'id' ? ' s.d. ' : ' to '}
                              {series.scoreScale.maximum} ·{' '}
                              {copy.eligibleCountLabel}: {series.eligibleCount}
                            </p>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className={cn('text-xs', surface.muted)}>
                        {copy.noScoreRecorded}
                      </p>
                    )}
                  </div>
                </>
              ) : (
                <p className={cn('text-xs leading-relaxed', surface.muted)}>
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
          ? `${formatResultScore(summary.finalScore) ?? summary.finalScore}`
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

const SYNTHETIC_TITLE_PATTERN = /^\[SYNTHETIC\]\s*(.+)$/i;

/** Separates `[SYNTHETIC]` fixture prefix so UI views can render it as a discrete badge. */
export function splitSyntheticTitle(title: string): {
  isSynthetic: boolean;
  cleanTitle: string;
} {
  const match = title.match(SYNTHETIC_TITLE_PATTERN);
  if (!match) {
    return { isSynthetic: false, cleanTitle: title };
  }
  return { isSynthetic: true, cleanTitle: match[1].trim() };
}

export interface UnitProgressEntryInput {
  status: 'ready' | 'empty' | 'unavailable';
  completedActivities: number | null;
  totalActivities: number | null;
  percent: number | null;
}

export interface DerivedUnitProgressStatus {
  hasReadyProgress: boolean;
  unitTotal: number;
  unitCompleted: number;
  isUnitCompleted: boolean;
  isUnitInProgress: boolean;
  unitPercent: number;
}

/** Derives normalized progress flags and percentage for student unit cards and detail headers. */
export function deriveUnitProgressStatus(
  unitProgress: UnitProgressEntryInput | undefined,
): DerivedUnitProgressStatus {
  const hasReadyProgress =
    unitProgress?.status === 'ready' &&
    unitProgress.completedActivities !== null &&
    unitProgress.totalActivities !== null;
  const unitTotal = hasReadyProgress ? (unitProgress.totalActivities ?? 0) : 0;
  const unitCompleted = hasReadyProgress
    ? (unitProgress.completedActivities ?? 0)
    : 0;
  const isUnitCompleted =
    hasReadyProgress && unitTotal > 0 && unitCompleted >= unitTotal;
  const isUnitInProgress =
    hasReadyProgress &&
    unitTotal > 0 &&
    unitCompleted > 0 &&
    unitCompleted < unitTotal;
  const unitPercent = hasReadyProgress
    ? (unitProgress.percent ??
      (unitTotal > 0
        ? Math.min(100, Math.round((unitCompleted / unitTotal) * 100))
        : 0))
    : 0;

  return {
    hasReadyProgress,
    unitTotal,
    unitCompleted,
    isUnitCompleted,
    isUnitInProgress,
    unitPercent,
  };
}

/** Accessible horizontal progress bar shared across student dashboard and learning views. */
export function ProgressMeter({
  value,
  label,
  size = 'md',
}: {
  value: number;
  label: string;
  size?: 'sm' | 'md';
}) {
  const clamped = Math.max(0, Math.min(100, Math.round(value)));
  const isComplete = clamped >= 100;

  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={clamped}
      className={cn(
        'w-full overflow-hidden rounded-full bg-muted',
        size === 'sm' ? 'h-1.5' : 'h-2.5',
      )}
    >
      <div
        className={cn(
          'h-full rounded-full transition-[width] duration-300 ease-out motion-reduce:transition-none',
          isComplete ? 'bg-success' : 'bg-primary',
        )}
        style={{ width: `${clamped}%` }}
      />
    </div>
  );
}
