'use client';

import * as React from 'react';
import Link from 'next/link';
import { ArrowRight, CheckCircle2, Info, Layers, Target } from 'lucide-react';
import { cn } from '@/lib/ui/cn';
import { getUiCopy } from '@/lib/ui/i18n';
import type { UiLocale } from '@/lib/ui/types';
import { localeHref } from '@/features/application/locale';
import { useBanners } from '@/features/banners/use-banners';
import {
  buildStudentDashboardData,
  loadStudentDashboardData,
} from '@/features/student/student-data';
import { useAuthorizedQuery } from '@/lib/query/scoped-queries';
import { keys } from '@/lib/query/keys';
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
import { Heading } from '@/components/ui/typography';
import {
  ACTIVITY_ILLUSTRATION,
  ASSESSMENT_BADGE_VARIANT,
  ActivityStatsGrid,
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
  type StudentLearningUnitView,
  type StudentProgressSummary,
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

const PROGRESS_RING_RADIUS = 44;
const PROGRESS_RING_CIRCUMFERENCE = 2 * Math.PI * PROGRESS_RING_RADIUS;

function UnitProgressRing({
  percent,
  completed,
  total,
  label,
  isCompleted,
}: {
  percent: number;
  completed: number;
  total: number;
  label: string;
  isCompleted: boolean;
}) {
  const clamped = Math.max(0, Math.min(100, percent));
  const offset = PROGRESS_RING_CIRCUMFERENCE * (1 - clamped / 100);

  return (
    <div
      role="progressbar"
      aria-valuenow={clamped}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={label}
      className="relative flex size-28 shrink-0 items-center justify-center sm:size-32"
    >
      <svg
        viewBox="0 0 108 108"
        aria-hidden="true"
        className="size-full -rotate-90"
      >
        <circle
          cx="54"
          cy="54"
          r={PROGRESS_RING_RADIUS}
          fill="none"
          strokeWidth="8"
          className="stroke-border/70"
        />
        <circle
          cx="54"
          cy="54"
          r={PROGRESS_RING_RADIUS}
          fill="none"
          strokeWidth="8"
          strokeLinecap="round"
          strokeDasharray={PROGRESS_RING_CIRCUMFERENCE}
          strokeDashoffset={offset}
          className={cn(
            'transition-[stroke-dashoffset] duration-300',
            isCompleted ? 'stroke-success' : 'stroke-primary',
          )}
        />
      </svg>
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="text-2xl font-bold leading-none tabular-nums text-foreground">
          {clamped}%
        </span>
        <span className="mt-1 text-[0.6875rem] font-medium tabular-nums text-muted-foreground">
          {completed}/{total}
        </span>
      </div>
    </div>
  );
}

function SpotlightUnitPanel({
  unit,
  unitProgress,
  copy,
  canOpenLearning,
}: {
  unit: StudentLearningUnitView;
  unitProgress?: StudentProgressSummary['byUnit'][string];
  copy: StudentDashboardCopy;
  canOpenLearning: boolean;
}) {
  const { isSynthetic, cleanTitle } = splitSyntheticTitle(unit.unitTitle);
  const {
    hasReadyProgress,
    unitTotal,
    unitCompleted,
    isUnitCompleted,
    isUnitInProgress,
    unitPercent,
  } = deriveUnitProgressStatus(unitProgress);

  return (
    <div
      className={cn(
        'group relative overflow-hidden rounded-[var(--radius-panel)] border bg-card p-5 shadow-[var(--shadow-raised)] transition-[border-color,box-shadow] duration-200 hover:border-primary/40 sm:p-6 md:p-8',
        isUnitCompleted
          ? 'border-success/35 bg-[radial-gradient(90%_120%_at_100%_0%,color-mix(in_srgb,var(--success-subtle)_65%,transparent)_0%,transparent_65%)]'
          : 'border-primary/25 bg-[radial-gradient(90%_120%_at_100%_0%,color-mix(in_srgb,var(--activity-conversation-soft)_72%,transparent)_0%,color-mix(in_srgb,var(--primary-subtle)_35%,transparent)_35%,transparent_72%)]',
      )}
    >
      <div className="relative flex flex-col gap-5 md:flex-row md:items-center md:justify-between md:gap-10">
        <div className="min-w-0 flex-1 space-y-3.5 sm:space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            {isUnitCompleted ? (
              <Badge variant="success" size="sm">
                <CheckCircle2 aria-hidden="true" />
                {copy.student.unitCompletedLabel}
              </Badge>
            ) : isUnitInProgress ? (
              <Badge variant="default" size="sm">
                {copy.student.unitInProgressLabel}
              </Badge>
            ) : (
              <Badge variant="default" size="sm">
                {copy.student.nextFocusLabel}
              </Badge>
            )}
            {isSynthetic ? (
              <Badge variant="neutral" size="sm">
                {copy.student.syntheticBadgeLabel}
              </Badge>
            ) : null}
          </div>

          <div className="space-y-1.5 sm:space-y-2">
            <Heading
              as="h3"
              role="section"
              className="text-[1.45rem] leading-tight sm:text-2xl md:text-[1.85rem]"
            >
              {canOpenLearning ? (
                <Link
                  href={unit.href}
                  className="transition-colors duration-150 hover:text-primary focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                >
                  {cleanTitle}
                </Link>
              ) : (
                cleanTitle
              )}
            </Heading>
            {unit.unitSummary ? (
              <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground sm:text-[0.95rem]">
                {unit.unitSummary}
              </p>
            ) : null}
          </div>

          {unit.enabledActivities.length > 0 ? (
            <ul className="flex flex-wrap items-center gap-x-3.5 gap-y-2 pt-0.5 sm:gap-2.5">
              {unit.enabledActivities.map((activityType) => {
                const illustration = ACTIVITY_ILLUSTRATION[activityType];
                return (
                  <li
                    key={activityType}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-foreground/90 sm:gap-2 sm:rounded-full sm:border sm:border-border/60 sm:bg-background/60 sm:py-1 sm:pl-1 sm:pr-3"
                  >
                    <span
                      aria-hidden="true"
                      className="flex size-5 shrink-0 items-center justify-center overflow-hidden rounded-full bg-white/95 p-0.5 sm:size-6"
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
                    <span className="whitespace-nowrap">
                      {copy.common.activityLabels[activityType]}
                    </span>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-xs font-medium text-muted-foreground">
              {copy.student.noPublishedScenariosInUnit}
            </p>
          )}

          {unitProgress ? (
            <div className="space-y-1.5 pt-1 md:hidden">
              {hasReadyProgress ? (
                <>
                  <div className="flex items-baseline justify-between gap-2 text-xs">
                    <span className="text-muted-foreground">
                      {copy.student.unitProgressSummary(
                        unitCompleted,
                        unitTotal,
                      )}
                    </span>
                    <span
                      className={cn(
                        'font-bold tabular-nums',
                        isUnitCompleted ? 'text-success' : 'text-primary',
                      )}
                    >
                      {unitPercent}%
                    </span>
                  </div>
                  <ProgressMeter
                    value={unitPercent}
                    label={`${cleanTitle} - ${copy.student.progressTitle}`}
                    size="sm"
                  />
                </>
              ) : (
                <p className="text-xs text-muted-foreground">
                  {unitProgress.status === 'empty'
                    ? copy.student.progressNoActivities
                    : copy.student.progressUnavailable}
                </p>
              )}
            </div>
          ) : null}

          <div className="flex flex-col gap-3 pt-1 md:flex-row md:flex-wrap md:items-center md:gap-x-5 md:gap-y-3 md:pt-2">
            {canOpenLearning ? (
              <Button
                asChild
                size="default"
                variant={isUnitCompleted ? 'outline' : 'default'}
                className="w-full md:w-auto"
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
                    className="size-4 transition-transform duration-150 group-hover:translate-x-0.5"
                    aria-hidden="true"
                  />
                </Link>
              </Button>
            ) : null}

            <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-xs text-muted-foreground md:justify-start">
              <span className="inline-flex items-center gap-1.5">
                <Layers className="size-3.5" aria-hidden="true" />
                <span>
                  {copy.student.publishedScenariosCount(unit.scenarioCount)}
                </span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Target className="size-3.5" aria-hidden="true" />
                <span>
                  {copy.student.objectivesCount(unit.objectivesCount)}
                </span>
              </span>
            </div>
          </div>
        </div>

        {unitProgress ? (
          <div className="hidden md:flex md:flex-col md:items-center md:gap-2 md:text-center">
            {hasReadyProgress ? (
              <>
                <UnitProgressRing
                  percent={unitPercent}
                  completed={unitCompleted}
                  total={unitTotal}
                  label={`${cleanTitle} - ${copy.student.progressTitle}`}
                  isCompleted={isUnitCompleted}
                />
                <p className="max-w-[9rem] text-xs font-medium text-muted-foreground">
                  {copy.student.unitProgressSummary(unitCompleted, unitTotal)}
                </p>
              </>
            ) : (
              <p className="text-xs text-muted-foreground">
                {unitProgress.status === 'empty'
                  ? copy.student.progressNoActivities
                  : copy.student.progressUnavailable}
              </p>
            )}
          </div>
        ) : null}
      </div>
    </div>
  );
}

function OtherUnitRow({
  unit,
  unitProgress,
  copy,
  canOpenLearning,
}: {
  unit: StudentLearningUnitView;
  unitProgress?: StudentProgressSummary['byUnit'][string];
  copy: StudentDashboardCopy;
  canOpenLearning: boolean;
}) {
  const { isSynthetic, cleanTitle } = splitSyntheticTitle(unit.unitTitle);
  const {
    hasReadyProgress,
    unitTotal,
    unitCompleted,
    isUnitCompleted,
    isUnitInProgress,
    unitPercent,
  } = deriveUnitProgressStatus(unitProgress);

  return (
    <li className="group py-4 transition-colors duration-150">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <h4 className="text-base font-semibold leading-snug text-foreground">
              {canOpenLearning ? (
                <Link
                  href={unit.href}
                  className="transition-colors duration-150 hover:text-primary focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                >
                  {cleanTitle}
                </Link>
              ) : (
                cleanTitle
              )}
            </h4>
            {isSynthetic ? (
              <Badge variant="neutral" size="sm">
                {copy.student.syntheticBadgeLabel}
              </Badge>
            ) : null}
            {isUnitCompleted ? (
              <Badge variant="success" size="sm">
                <CheckCircle2 aria-hidden="true" />
                {copy.student.unitCompletedLabel}
              </Badge>
            ) : isUnitInProgress ? (
              <Badge variant="neutral" size="sm">
                {copy.student.unitInProgressLabel}
              </Badge>
            ) : null}
          </div>

          {unit.unitSummary ? (
            <p className="line-clamp-2 max-w-2xl text-xs leading-relaxed text-muted-foreground sm:text-sm">
              {unit.unitSummary}
            </p>
          ) : null}

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-0.5 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              <Layers className="size-3.5" aria-hidden="true" />
              <span>
                {copy.student.publishedScenariosCount(unit.scenarioCount)}
              </span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Target className="size-3.5" aria-hidden="true" />
              <span>{copy.student.objectivesCount(unit.objectivesCount)}</span>
            </span>
          </div>
        </div>

        <div className="flex flex-col gap-3 sm:w-64 sm:shrink-0 sm:items-end">
          {unitProgress ? (
            hasReadyProgress ? (
              <div className="w-full space-y-1">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="text-muted-foreground">
                    {copy.student.unitProgressSummary(unitCompleted, unitTotal)}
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

          {canOpenLearning ? (
            <Button asChild size="sm" variant="outline" className="w-fit">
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
        </div>
      </div>
    </li>
  );
}

function SessionCompositionSummary({
  summary,
  copy,
}: {
  summary: StudentDashboardData['attemptSummary'];
  copy: StudentDashboardCopy;
}) {
  const total = summary?.sessionCount ?? 0;
  const scored = summary?.scoredCount ?? 0;
  const pending = summary?.pendingCount ?? 0;
  const withheld = summary?.withheldCount ?? 0;
  const failed = summary?.failedOrCancelledCount ?? 0;
  const withoutScore = summary?.withoutScoreCount ?? 0;

  const breakdownSum = pending + withheld + failed;
  const canSplitBreakdown =
    total > 0 &&
    scored + withoutScore === total &&
    breakdownSum <= withoutScore;
  const otherWithoutScore = canSplitBreakdown
    ? Math.max(0, withoutScore - breakdownSum)
    : 0;

  const segments =
    total <= 0
      ? []
      : canSplitBreakdown
        ? [
            {
              key: 'scored',
              label: copy.common.scoredSessionsLabel,
              count: scored,
              barClass: 'bg-success',
              dotClass: 'bg-success',
            },
            {
              key: 'pending',
              label: copy.common.pendingSessionsLabel,
              count: pending,
              barClass: 'bg-info',
              dotClass: 'bg-info',
            },
            {
              key: 'withheld',
              label: copy.common.withheldSessionsLabel,
              count: withheld,
              barClass: 'bg-warning',
              dotClass: 'bg-warning',
            },
            {
              key: 'failed',
              label: copy.common.failedOrCancelledLabel,
              count: failed,
              barClass: 'bg-destructive',
              dotClass: 'bg-destructive',
            },
            {
              key: 'other',
              label: copy.common.nonScoredSessionsLabel,
              count: otherWithoutScore,
              barClass: 'bg-muted-foreground/35',
              dotClass: 'bg-muted-foreground/45',
            },
          ].filter((segment) => segment.count > 0)
        : [
            {
              key: 'scored',
              label: copy.common.scoredSessionsLabel,
              count: scored,
              barClass: 'bg-success',
              dotClass: 'bg-success',
            },
            {
              key: 'withoutScore',
              label: copy.common.nonScoredSessionsLabel,
              count: withoutScore,
              barClass: 'bg-muted-foreground/35',
              dotClass: 'bg-muted-foreground/45',
            },
          ].filter((segment) => segment.count > 0);

  const legendItems = [
    {
      key: 'scored',
      label: copy.common.scoredSessionsLabel,
      count: summary ? String(scored) : '-',
      dotClass: 'bg-success',
    },
    {
      key: 'pending',
      label: copy.common.pendingSessionsLabel,
      count: summary ? String(pending) : '-',
      dotClass: 'bg-info',
    },
    ...(withheld > 0
      ? [
          {
            key: 'withheld',
            label: copy.common.withheldSessionsLabel,
            count: String(withheld),
            dotClass: 'bg-warning',
          },
        ]
      : []),
    ...(failed > 0
      ? [
          {
            key: 'failed',
            label: copy.common.failedOrCancelledLabel,
            count: String(failed),
            dotClass: 'bg-destructive',
          },
        ]
      : []),
    ...(otherWithoutScore > 0 || !canSplitBreakdown
      ? [
          {
            key: 'withoutScore',
            label: copy.common.nonScoredSessionsLabel,
            count: summary
              ? String(canSplitBreakdown ? otherWithoutScore : withoutScore)
              : '-',
            dotClass: 'bg-muted-foreground/45',
          },
        ]
      : []),
  ];

  return (
    <div aria-label={copy.student.overallTitle} className="space-y-3.5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <div className="flex items-baseline gap-2 tabular-nums">
          <span className="text-2xl font-bold leading-none tracking-tight text-foreground">
            {summary ? String(total) : '-'}
          </span>
          <span className="text-xs font-medium text-muted-foreground sm:text-sm">
            {copy.common.totalSessionsLabel}
          </span>
        </div>
        {summary ? (
          <p className="text-xs tabular-nums text-muted-foreground">
            {copy.common.nonScoredSessionsLabel}:{' '}
            <span className="font-semibold text-foreground">
              {withoutScore}
            </span>
          </p>
        ) : null}
      </div>

      {segments.length > 0 ? (
        <div
          aria-hidden="true"
          className="flex h-2.5 w-full gap-0.5 overflow-hidden rounded-full bg-muted/60"
        >
          {segments.map((segment) => (
            <span
              key={segment.key}
              title={`${segment.label}: ${segment.count}`}
              className={cn(
                'h-full transition-[width] duration-300',
                segment.barClass,
              )}
              style={{ width: `${(segment.count / total) * 100}%` }}
            />
          ))}
        </div>
      ) : (
        <div
          aria-hidden="true"
          className="h-2.5 w-full rounded-full bg-muted/60"
        />
      )}

      <dl className="grid grid-cols-2 gap-x-6 gap-y-2 text-xs tabular-nums sm:flex sm:flex-wrap sm:items-center sm:gap-x-6">
        {legendItems.map((item) => (
          <div
            key={item.key}
            className="flex items-center justify-between gap-2 sm:justify-start"
          >
            <dt className="flex min-w-0 items-center gap-2 text-muted-foreground">
              <span
                aria-hidden="true"
                className={cn('size-2 shrink-0 rounded-full', item.dotClass)}
              />
              <span className="truncate">{item.label}</span>
            </dt>
            <dd className="shrink-0 font-semibold text-foreground">
              {item.count}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function RecentAttemptRow({
  routeSlug,
  summary,
  locale,
  copy,
  canOpenHistory,
  isLast,
}: {
  routeSlug: string;
  summary: SessionSummary;
  locale: UiLocale;
  copy: StudentDashboardCopy;
  canOpenHistory: boolean;
  isLast: boolean;
}) {
  const { activityType, interactionStatus, assessmentStatus, createdAt } =
    summary.status;
  const Icon = ACTIVITY_ICON[activityType];
  const interactionStyle = INTERACTION_INDICATOR[interactionStatus];
  const hasScore = summary.finalScore !== null;

  return (
    <li className="group relative flex gap-4 pb-5 last:pb-0">
      <div className="relative flex flex-col items-center">
        <span
          aria-hidden="true"
          className={cn(
            'relative z-10 flex size-10 shrink-0 items-center justify-center rounded-xl shadow-[var(--shadow-surface)]',
            ACTIVITY_TINT_CLASS[activityType],
          )}
        >
          <Icon className="size-4" />
        </span>
        {!isLast ? (
          <span aria-hidden="true" className="mt-2 w-px flex-1 bg-border/70" />
        ) : null}
      </div>

      <div className="min-w-0 flex-1 rounded-[var(--radius-card)] px-3 py-2 -mt-1.5 transition-colors duration-150 group-hover:bg-card/85">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
              <span className="font-medium text-foreground/85">
                {copy.common.activityLabels[activityType]}
              </span>
              <span aria-hidden="true">·</span>
              <span className="truncate">{summary.unitTitle}</span>
              <span aria-hidden="true">·</span>
              <time
                dateTime={createdAt}
                title={formatUtcTimestamp(createdAt, locale)}
                className="whitespace-nowrap"
              >
                {formatAttemptTimestamp(createdAt, locale)}
              </time>
            </div>

            <h3 className="text-sm font-semibold leading-snug text-foreground sm:text-base">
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

          <div className="flex flex-wrap items-center justify-between gap-3 sm:shrink-0 sm:justify-end sm:gap-4">
            <div className="flex flex-wrap items-center gap-2.5">
              {assessmentStatus ? (
                <Badge
                  variant={ASSESSMENT_BADGE_VARIANT[assessmentStatus]}
                  size="sm"
                >
                  {copy.common.assessmentStatusLabels[assessmentStatus]}
                </Badge>
              ) : null}

              {hasScore ? (
                <div className="inline-flex items-baseline gap-1.5 rounded-full border border-border/70 bg-background/70 px-3 py-1">
                  <span className="text-[0.6875rem] font-medium text-muted-foreground">
                    {copy.student.scoreLabel}
                  </span>
                  <span className="text-sm font-bold leading-none tabular-nums text-foreground">
                    {formatResultScore(summary.finalScore) ??
                      summary.finalScore}
                  </span>
                </div>
              ) : (
                <span className="text-xs leading-tight text-muted-foreground">
                  {copy.common.noScoreRecorded}
                </span>
              )}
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
      </div>
    </li>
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
  const actor = profile ?? identity;
  const resolvedIdentity = actor ? toUiIdentity(actor) : null;
  const availableSet = React.useMemo(
    () => new Set(availableRoutes),
    [availableRoutes],
  );
  const profileSlug = profile && 'slug' in profile ? profile.slug : undefined;
  const liveDashboard = useAuthorizedQuery<StudentDashboardData>({
    profileSlug: profileSlug ?? 'anonymous',
    role: 'student',
    queryKey: profileSlug
      ? keys.studentDashboard(profileSlug)
      : keys.studentDashboard('anonymous'),
    fetch: ({ signal }) => loadStudentDashboardData({ locale, signal }),
    access: {},
    ttl: 'personalProjection',
    enabled:
      data === undefined &&
      profileSlug !== undefined &&
      profile?.role === 'student',
  });
  const queryFailed = liveDashboard.status === 'error';
  const liveData = React.useMemo<StudentDashboardData | null>(() => {
    if (queryFailed) {
      return buildStudentDashboardData({
        locale,
        units: null,
        sessions: null,
        activityStatistics: [],
        states: {
          learning: 'error',
          history: 'error',
          statistics: 'error',
        },
      });
    }
    return liveDashboard.data ?? null;
  }, [queryFailed, liveDashboard.data, locale]);
  const resolvedData = data !== undefined ? data : liveData;
  const retry = React.useCallback(() => {
    if (onRetry) {
      onRetry();
      return;
    }
    liveDashboard.refetch();
  }, [onRetry, liveDashboard]);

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
  const progress = resolvedData?.progress;
  const learningUnits = React.useMemo(
    () => resolvedData?.learningUnits ?? [],
    [resolvedData?.learningUnits],
  );
  const primaryUnitSlug = React.useMemo(() => {
    let bestSlug: string | null = null;
    let bestPercent = -1;
    for (const unit of learningUnits) {
      const status = deriveUnitProgressStatus(progress?.byUnit[unit.unitSlug]);
      if (status.isUnitCompleted) continue;
      if (status.isUnitInProgress && status.unitPercent > bestPercent) {
        bestSlug = unit.unitSlug;
        bestPercent = status.unitPercent;
      }
    }
    if (bestSlug) return bestSlug;
    const firstIncomplete = learningUnits.find(
      (unit) =>
        !deriveUnitProgressStatus(progress?.byUnit[unit.unitSlug])
          .isUnitCompleted,
    );
    return firstIncomplete?.unitSlug ?? null;
  }, [learningUnits, progress?.byUnit]);

  const primaryUnit = React.useMemo(() => {
    if (learningUnits.length === 0) return null;
    if (primaryUnitSlug) {
      return (
        learningUnits.find((unit) => unit.unitSlug === primaryUnitSlug) ??
        learningUnits[0]
      );
    }
    return learningUnits[0];
  }, [learningUnits, primaryUnitSlug]);
  const otherUnits = React.useMemo(() => {
    if (!primaryUnit) return [];
    return learningUnits.filter(
      (unit) => unit.unitSlug !== primaryUnit.unitSlug,
    );
  }, [learningUnits, primaryUnit]);

  const canOpenLearning = availableSet.has('/app/learning');
  const canOpenHistory = availableSet.has('/app/history');
  const uiCopy = getUiCopy(locale);
  const dashboardRefreshFailed =
    liveDashboard.status === 'ready' && liveDashboard.refreshError !== null;
  const backgroundRefreshFailed =
    dashboardRefreshFailed || banners.refreshFailed;
  const retryBackgroundRefresh = () => {
    if (dashboardRefreshFailed) retry();
    if (banners.refreshFailed) banners.retry();
  };
  const welcomeTitle = resolvedIdentity
    ? `${copy.student.welcomePrefix} ${resolvedIdentity.displayName}`
    : copy.student.pageTitle;
  const continueHeadingId = React.useId();
  const studioHeadingId = React.useId();
  const recentHeadingId = React.useId();
  const resolvedRecentRows = recentRows;

  return (
    <div className={cn('space-y-10', className)}>
      <PageHeader
        title={welcomeTitle}
        description={copy.student.welcomeSubtitle}
      />

      {effectiveState === 'ready' && backgroundRefreshFailed ? (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-md)] border border-border bg-muted/40 px-3.5 py-2.5 text-xs leading-relaxed text-muted-foreground"
        >
          <span>{copy.student.errorDescription}</span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={retryBackgroundRefresh}
          >
            {uiCopy.actions.retry}
          </Button>
        </div>
      ) : null}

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
          <section aria-labelledby={continueHeadingId} className="space-y-6">
            <SectionHeader
              id={continueHeadingId}
              title={copy.student.continueTitle}
              description={copy.student.continueDescription}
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
            <div className="space-y-2">
              <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-xs sm:text-sm">
                <div className="flex min-w-0 items-center gap-1.5 text-muted-foreground">
                  <span className="font-medium text-foreground">
                    {progress?.status === 'ready' &&
                    progress.completedActivities !== null &&
                    progress.totalActivities !== null
                      ? copy.student.progressSummary(
                          progress.completedActivities,
                          progress.totalActivities,
                        )
                      : progress?.status === 'empty'
                        ? copy.student.progressNoActivities
                        : copy.student.progressUnavailable}
                  </span>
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
                {progress?.status === 'ready' && progress.percent !== null ? (
                  <span className="text-sm font-bold tabular-nums text-primary">
                    {progress.percent}%
                  </span>
                ) : null}
              </div>
              {progress?.status === 'ready' && progress.percent !== null ? (
                <ProgressMeter
                  value={progress.percent}
                  label={copy.student.progressTitle}
                  size="sm"
                />
              ) : null}
              {progress?.status === 'unavailable' ? (
                <p className="text-xs leading-relaxed text-muted-foreground">
                  {copy.student.progressPartialDescription}
                </p>
              ) : null}
            </div>
            {learningState === 'error' ? (
              <ErrorState
                title={copy.student.learningErrorTitle}
                description={copy.student.learningErrorDescription}
                onRetry={retry}
                locale={locale}
              />
            ) : learningState === 'loading' ? (
              <Skeleton className="h-56 w-full rounded-[var(--radius-panel)]" />
            ) : !primaryUnit ? (
              <EmptyState
                title={copy.student.noPublishedUnits}
                description={copy.student.freeSelectionNote}
              />
            ) : (
              <div className="space-y-6">
                <SpotlightUnitPanel
                  unit={primaryUnit}
                  unitProgress={progress?.byUnit[primaryUnit.unitSlug]}
                  copy={copy}
                  canOpenLearning={canOpenLearning}
                />

                {otherUnits.length > 0 ? (
                  <div className="space-y-2.5">
                    <h3 className="text-xs font-semibold uppercase tracking-[0.08em] text-muted-foreground">
                      {copy.student.otherUnitsTitle}
                    </h3>
                    <ul className="divide-y divide-border/60 border-y border-border/60">
                      {otherUnits.map((unit) => (
                        <OtherUnitRow
                          key={unit.unitSlug}
                          unit={unit}
                          unitProgress={progress?.byUnit[unit.unitSlug]}
                          copy={copy}
                          canOpenLearning={canOpenLearning}
                        />
                      ))}
                    </ul>
                  </div>
                ) : null}
              </div>
            )}
          </section>

          <section aria-labelledby={studioHeadingId} className="space-y-5">
            <SectionHeader
              id={studioHeadingId}
              title={copy.student.studioModesTitle}
              description={copy.student.studioModesDescription}
            />
            {statisticsState === 'loading' ? (
              <Skeleton className="h-44 w-full" />
            ) : (
              <>
                {statisticsState === 'error' ? (
                  <ErrorState
                    title={copy.student.statisticsErrorTitle}
                    description={copy.student.statisticsErrorDescription}
                    onRetry={retry}
                    locale={locale}
                  />
                ) : null}
                <ActivityStatsGrid
                  locale={locale}
                  items={resolvedData?.activityStatistics ?? []}
                  hints={copy.student.activityShortHints}
                />
              </>
            )}

            <div className="space-y-4 border-t border-border/60 pt-5">
              {historyState === 'error' ? (
                <ErrorState
                  title={copy.student.historyErrorTitle}
                  description={copy.student.historyErrorDescription}
                  onRetry={retry}
                  locale={locale}
                />
              ) : historyState === 'loading' ? (
                <Skeleton className="h-16 w-full" />
              ) : (
                <SessionCompositionSummary
                  summary={overallSummary}
                  copy={copy}
                />
              )}
              <p className="text-xs leading-relaxed text-muted-foreground/85">
                {copy.common.noCombinedScoreNote}
              </p>
            </div>
          </section>

          <section aria-labelledby={recentHeadingId} className="space-y-5">
            <SectionHeader
              id={recentHeadingId}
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
                locale={locale}
              />
            ) : historyState === 'loading' ? (
              <Skeleton className="h-32 w-full" />
            ) : resolvedRecentRows.length === 0 ? (
              <EmptyState
                title={copy.student.emptyRecentTitle}
                description={copy.student.emptyRecentDescription}
                action={
                  canOpenLearning ? (
                    <Button asChild variant="secondary" size="sm">
                      <Link href={localeHref('/app/learning', locale)}>
                        {copy.student.browseLearningAction}
                      </Link>
                    </Button>
                  ) : undefined
                }
              />
            ) : (
              <div className="space-y-4">
                <ol className="pt-1">
                  {resolvedRecentRows.map(({ routeSlug, summary }, index) => (
                    <RecentAttemptRow
                      key={routeSlug}
                      routeSlug={routeSlug}
                      summary={summary}
                      locale={locale}
                      copy={copy}
                      canOpenHistory={canOpenHistory}
                      isLast={index === resolvedRecentRows.length - 1}
                    />
                  ))}
                </ol>
                {recentLimited && canOpenHistory ? (
                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/60 pt-3.5 text-xs text-muted-foreground">
                    <p className="leading-relaxed">
                      {copy.student.recentMoreHistoryPrompt(
                        recentTotal - resolvedRecentRows.length,
                      )}
                    </p>
                    <Link
                      href={localeHref('/app/history', locale)}
                      className="inline-flex items-center gap-1.5 font-medium text-foreground underline-offset-4 transition-colors hover:text-primary hover:underline"
                    >
                      <span>{copy.student.viewHistoryAction}</span>
                      <ArrowRight className="size-3.5" aria-hidden="true" />
                    </Link>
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
