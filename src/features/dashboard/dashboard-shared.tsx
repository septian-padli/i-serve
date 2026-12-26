import { cn } from '@/lib/ui/cn';
import * as React from 'react';
import { getUiCopy } from '@/lib/ui/i18n';
import type { UiLocale } from '@/lib/ui/types';
import { Badge, type BadgeProps } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  EmptyState,
  ErrorState,
  LoadingState,
} from '@/components/ui/state-feedback';
import { ActivityBadge } from '@/components/patterns/activity-badge';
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
import { TIME_ZONE_LABELS, wallClock, type TimeZone } from '@/lib/time-zone';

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

function parseZonedParts(
  isoTimestamp: string,
  locale: UiLocale,
  timeZone: TimeZone,
): {
  day: number;
  month: string;
  year: number;
  hours: string;
  minutes: string;
} | null {
  const instant = new Date(isoTimestamp);
  if (Number.isNaN(instant.getTime())) {
    return null;
  }
  const date = wallClock(instant, timeZone);
  return {
    day: date.getUTCDate(),
    month: MONTH_NAMES[locale][date.getUTCMonth()],
    year: date.getUTCFullYear(),
    hours: String(date.getUTCHours()).padStart(2, '0'),
    minutes: String(date.getUTCMinutes()).padStart(2, '0'),
  };
}

export function formatZonedTimestamp(
  isoTimestamp: string,
  locale: UiLocale,
  timeZone: TimeZone,
): string {
  const parts = parseZonedParts(isoTimestamp, locale, timeZone);
  if (!parts) {
    return isoTimestamp;
  }
  const { day, month, year, hours, minutes } = parts;
  const zone = TIME_ZONE_LABELS[timeZone];
  if (locale === 'id') {
    return `${day} ${month} ${year}, ${hours}.${minutes} ${zone}`;
  }
  return `${month} ${day}, ${year}, ${hours}:${minutes} ${zone}`;
}

export function formatAttemptTimestamp(
  isoTimestamp: string,
  locale: UiLocale,
  timeZone: TimeZone,
): string {
  const parts = parseZonedParts(isoTimestamp, locale, timeZone);
  if (!parts) {
    return isoTimestamp;
  }
  const { day, month, year, hours, minutes } = parts;
  const zone = TIME_ZONE_LABELS[timeZone];
  if (locale === 'id') {
    return `${day} ${month} ${year} · ${hours}.${minutes} ${zone}`;
  }
  return `${month} ${day}, ${year} · ${hours}:${minutes} ${zone}`;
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

export const ACTIVITY_ILLUSTRATION: Record<
  ActivityType,
  { src: string; width: number; height: number }
> = {
  conversation: {
    src: '/assets/images/meet-the-guest.webp',
    width: 640,
    height: 640,
  },
  activity: {
    src: '/assets/images/catch-the-point.webp',
    width: 640,
    height: 640,
  },
  vocab_focus: {
    src: '/assets/images/language-boost.webp',
    width: 640,
    height: 640,
  },
};

const ACTIVITY_TILE_STYLE: Record<
  ActivityType,
  { gradient: string; border: string; accentText: string; badgeBg: string }
> = {
  conversation: {
    gradient:
      'bg-[radial-gradient(120%_90%_at_0%_0%,color-mix(in_srgb,var(--activity-conversation-soft)_78%,transparent)_0%,transparent_65%)]',
    border: 'border-[var(--activity-conversation-line)]/70',
    accentText: 'text-[var(--activity-conversation-ink)]',
    badgeBg: 'bg-[var(--activity-conversation-soft)]',
  },
  activity: {
    gradient:
      'bg-[radial-gradient(120%_90%_at_0%_0%,color-mix(in_srgb,var(--activity-ai-soft)_78%,transparent)_0%,transparent_65%)]',
    border: 'border-[var(--activity-ai-line)]/70',
    accentText: 'text-[var(--activity-ai-ink)]',
    badgeBg: 'bg-[var(--activity-ai-soft)]',
  },
  vocab_focus: {
    gradient:
      'bg-[radial-gradient(120%_90%_at_0%_0%,color-mix(in_srgb,var(--activity-vocab-soft)_78%,transparent)_0%,transparent_65%)]',
    border: 'border-[var(--activity-vocab-line)]/70',
    accentText: 'text-[var(--activity-vocab-ink)]',
    badgeBg: 'bg-[var(--activity-vocab-soft)]',
  },
};

export function ActivityStatsGrid({
  locale,
  items,
  hints,
}: {
  locale: UiLocale;
  items: readonly SyntheticStudentActivitySummary[];
  hints?: Readonly<Record<ActivityType, string>>;
}) {
  const copy = getDashboardCommonCopy(locale);

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {items.map((item) => {
        const { activityType, statistics } = item;
        const aggregate = statistics.aggregate;
        const scoreSeries = aggregate?.scoreSeries ?? [];
        const illustration = ACTIVITY_ILLUSTRATION[activityType];
        const style = ACTIVITY_TILE_STYLE[activityType];
        const spanClass =
          items.length === 3 && activityType === 'conversation'
            ? 'sm:col-span-2 lg:col-span-1'
            : undefined;

        return (
          <div
            key={activityType}
            className={cn(
              'relative flex flex-col justify-between gap-5 overflow-hidden rounded-[var(--radius-card)] border bg-card p-5 transition-[transform,box-shadow,border-color] duration-200 hover:-translate-y-0.5 hover:shadow-[var(--shadow-raised)]',
              style.border,
              style.gradient,
              spanClass,
            )}
          >
            <div className="space-y-3.5">
              <div className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3.5">
                  <span
                    aria-hidden="true"
                    className="flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-border/40 bg-white/95 p-1.5 shadow-[var(--shadow-surface)]"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={illustration.src}
                      alt=""
                      width={illustration.width}
                      height={illustration.height}
                      loading="lazy"
                      decoding="async"
                      draggable={false}
                      className="size-full object-contain"
                    />
                  </span>
                  <div className="min-w-0 space-y-0.5">
                    <h3
                      className={cn(
                        'text-base font-semibold leading-snug',
                        style.accentText,
                      )}
                    >
                      {copy.activityLabels[activityType]}
                    </h3>
                    {hints ? (
                      <p className="text-xs leading-snug text-muted-foreground">
                        {hints[activityType]}
                      </p>
                    ) : null}
                  </div>
                </div>
                {statistics.status !== 'ready' ? (
                  <Badge
                    variant={STATS_BADGE_VARIANT[statistics.status]}
                    size="sm"
                  >
                    {copy.statisticsStatusLabels[statistics.status]}
                  </Badge>
                ) : null}
              </div>

              {aggregate ? (
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs tabular-nums">
                  <span className="text-muted-foreground">
                    {copy.totalSessionsLabel}:{' '}
                    <strong className="font-semibold text-foreground">
                      {aggregate.sourceSessionCount}
                    </strong>
                  </span>
                  <span className="text-muted-foreground">
                    {copy.scoredSessionsLabel}:{' '}
                    <strong className="font-semibold text-foreground">
                      {aggregate.scoredSessionCount}
                    </strong>
                  </span>
                </div>
              ) : null}
            </div>

            <div className="border-t border-border/60 pt-3.5">
              {aggregate && scoreSeries.length > 0 ? (
                <div className="space-y-1.5">
                  {scoreSeries.map((series) => (
                    <div
                      key={`${series.activityType}|${series.comparisonKey}|${series.synthetic === true ? 'synthetic' : 'real'}`}
                      className="space-y-1"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-xs font-medium text-muted-foreground">
                            {copy.averageSampleLabel}
                          </span>
                          {series.synthetic === true ? (
                            <Badge variant="neutral" size="sm">
                              {copy.practiceSeriesLabel}
                            </Badge>
                          ) : null}
                        </div>
                        <span
                          className={cn(
                            'text-2xl font-bold leading-none tabular-nums',
                            style.accentText,
                          )}
                        >
                          {series.averageScore ?? copy.noScoreRecorded}
                        </span>
                      </div>
                      <p className="text-xs tabular-nums text-muted-foreground">
                        {copy.scoreScaleLabel}: {series.scoreScale.minimum}
                        {locale === 'id' ? ' s.d. ' : ' to '}
                        {series.scoreScale.maximum} · {copy.eligibleCountLabel}:{' '}
                        {series.eligibleCount}
                      </p>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-muted-foreground">
                  {copy.noScoreRecorded}
                </p>
              )}
            </div>
          </div>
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
/** Strips the internal `[SYNTHETIC]` marker from a display title. */
export function splitSyntheticTitle(title: string): string {
  const match = title.match(SYNTHETIC_TITLE_PATTERN);
  return match ? match[1].trim() : title;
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
  indicatorClassName,
}: {
  value: number;
  label: string;
  size?: 'sm' | 'md';
  indicatorClassName?: string;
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
          indicatorClassName,
        )}
        style={{ width: `${clamped}%` }}
      />
    </div>
  );
}
