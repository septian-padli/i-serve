'use client';

import * as React from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  History,
  Layers,
} from 'lucide-react';
import type { SessionSummary, UnitPublic } from '@/contracts/dto';
import { cn } from '@/lib/ui/cn';
import { getUiCopy } from '@/lib/ui/i18n';
import {
  EmptyState,
  ErrorState,
  LoadingState,
  PageHeader,
  RichTextContent,
  SectionHeader,
} from '@/components/patterns';
import { formatResultScore } from '@/components/patterns/result-detail-helpers';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  type CardProps,
} from '@/components/ui/card';
import { localeHref } from '@/features/application/locale';
import { useProtectedSession } from '@/features/application/protected-dashboard';
import {
  ApiProblemError,
  m02Client,
} from '@/features/learning-content/api-client';
import { useQueryClient } from '@tanstack/react-query';
import { useAuthorizedQuery } from '@/lib/query/scoped-queries';
import { keys } from '@/lib/query/keys';
import { consumeIntentPrefetch } from '@/lib/query/intent-prefetch';
import { useIntentPrefetch } from '@/lib/query/use-intent-prefetch';
import {
  ProgressMeter,
  deriveUnitProgressStatus,
  splitSyntheticTitle,
} from '@/features/dashboard/dashboard-shared';
import type { ActivityType } from '@/features/dashboard/types';
import { activityIdentityKey } from '@/features/dashboard/semantics';
import { getStudentUiCopy } from './student-copy';
import { unitAccessRequest } from './unit-cache';
import { activityHref } from './student-helpers';
import {
  loadStudentLearningProjection,
  unavailableStudentProgress,
  type StudentLearningActivityProjection,
  type StudentLearningProjection,
} from './student-data';

const ACTIVITY_ORDER: readonly ActivityType[] = [
  'conversation',
  'activity',
  'vocab_focus',
];

const ACTIVITY_CARD_TONE: Record<
  ActivityType,
  NonNullable<CardProps['tone']>
> = {
  conversation: 'conversation',
  activity: 'ai-activity',
  vocab_focus: 'vocab-focus',
};

const ACTIVITY_ILLUSTRATION: Record<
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
export type UnitDetailProjectionState = 'loading' | 'ready' | 'error';
export type UnitDetailLatestAttemptState =
  'loading' | 'unavailable' | 'incomplete' | 'present' | 'empty';
export function resolveUnitDetailLatestAttemptState(input: {
  projectionState: UnitDetailProjectionState;
  truncated: boolean;
  hasLatestAttempt: boolean;
}): UnitDetailLatestAttemptState {
  if (input.projectionState === 'loading') return 'loading';
  if (input.projectionState === 'error') return 'unavailable';
  if (input.hasLatestAttempt) return 'present';
  if (input.truncated) return 'incomplete';
  return 'empty';
}

export interface UnitDetailLatestAttemptDisplay {
  badgeVariant: 'success' | 'warning' | 'destructive' | 'neutral';
  badgeLabel: string;
  hint: string | null;
}

/**
 * Collapses session + assessment state into one student-facing outcome badge on
 * the unit activity card while preserving independent pending/withheld/failed
 * semantics (never fabricating a numeric score).
 */
export function resolveUnitDetailLatestAttemptDisplay(
  attempt: SessionSummary,
  copy: Pick<
    ReturnType<typeof getStudentUiCopy>['unitDetail'],
    'latestAttemptStatuses' | 'latestAttemptHints'
  >,
): UnitDetailLatestAttemptDisplay {
  const { interactionStatus, assessmentStatus } = attempt.status;

  if (interactionStatus === 'finished') {
    if (assessmentStatus === 'completed') {
      return {
        badgeVariant: 'success',
        badgeLabel:
          attempt.finalScore !== null
            ? copy.latestAttemptStatuses.scored(
                formatResultScore(attempt.finalScore) ?? attempt.finalScore,
              )
            : copy.latestAttemptStatuses.assessed,
        hint: null,
      };
    }
    if (assessmentStatus === 'pending') {
      return {
        badgeVariant: 'warning',
        badgeLabel: copy.latestAttemptStatuses.pending,
        hint: copy.latestAttemptHints.pending,
      };
    }
    if (assessmentStatus === 'processing') {
      return {
        badgeVariant: 'warning',
        badgeLabel: copy.latestAttemptStatuses.processing,
        hint: copy.latestAttemptHints.pending,
      };
    }
    if (assessmentStatus === 'withheld') {
      return {
        badgeVariant: 'warning',
        badgeLabel: copy.latestAttemptStatuses.withheld,
        hint: copy.latestAttemptHints.withheld,
      };
    }
    if (assessmentStatus === 'failed') {
      return {
        badgeVariant: 'destructive',
        badgeLabel: copy.latestAttemptStatuses.assessmentFailed,
        hint: copy.latestAttemptHints.assessmentFailed,
      };
    }
    return {
      badgeVariant: 'success',
      badgeLabel: copy.latestAttemptStatuses.finishedNotApplicable,
      hint: null,
    };
  }

  switch (interactionStatus) {
    case 'failed':
      return {
        badgeVariant: 'destructive',
        badgeLabel: copy.latestAttemptStatuses.failed,
        hint: null,
      };
    case 'cancelled':
      return {
        badgeVariant: 'warning',
        badgeLabel: copy.latestAttemptStatuses.cancelled,
        hint: null,
      };
    case 'interrupted':
      return {
        badgeVariant: 'warning',
        badgeLabel: copy.latestAttemptStatuses.interrupted,
        hint: null,
      };
    case 'created':
    case 'active':
      return {
        badgeVariant: 'neutral',
        badgeLabel: copy.latestAttemptStatuses.inProgress,
        hint: null,
      };
  }
}
type ScenarioPracticeLinkProps = Omit<
  React.ComponentPropsWithoutRef<typeof Link>,
  'href'
> & {
  readonly href: string;
  readonly unitSlug: string;
  readonly scenarioSlug: string;
};
const ScenarioPracticeLink = React.forwardRef<
  HTMLAnchorElement,
  ScenarioPracticeLinkProps
>(function ScenarioPracticeLink(
  { href, unitSlug, scenarioSlug, onClick, ...linkProps },
  ref,
) {
  const { profile } = useProtectedSession();
  const queryKey = React.useMemo(
    () => keys.publicScenario(profile.slug, unitSlug, scenarioSlug),
    [profile.slug, unitSlug, scenarioSlug],
  );
  const fetcher = React.useCallback(
    ({ signal }: { signal: AbortSignal }) =>
      m02Client.getPublicScenario(unitSlug, scenarioSlug, { signal }),
    [unitSlug, scenarioSlug],
  );
  const intent = useIntentPrefetch({
    queryKey,
    fetcher,
    ttl: 'publishedContent',
    enabled: profile.role === 'student',
  });
  return (
    <Link
      ref={ref}
      href={href}
      {...linkProps}
      {...intent}
      onClick={(event) => {
        intent.onClick();
        onClick?.(event);
      }}
    />
  );
});

type UnitDetailUnitStatus = 'loading' | 'ready' | 'not_found' | 'error';
export function UnitDetailView({
  unitSlug,
  initialUnit,
  initialProjection,
}: {
  unitSlug: string;
  initialUnit?: UnitPublic | null;
  initialProjection?: StudentLearningProjection;
}) {
  const queryClient = useQueryClient();
  const { profile, locale } = useProtectedSession();
  const copy = getStudentUiCopy(locale);
  const unitQueryKey = React.useMemo(
    () => keys.publicUnit(profile.slug, unitSlug),
    [profile.slug, unitSlug],
  );
  const unitFetcher = React.useCallback(
    ({ signal }: { signal: AbortSignal }) => {
      const prefetched = consumeIntentPrefetch<UnitPublic>(
        queryClient,
        unitQueryKey,
        signal,
      );
      return prefetched ?? m02Client.getPublicUnit(unitSlug, { signal });
    },
    [queryClient, unitQueryKey, unitSlug],
  );
  const scenariosHeadingId = React.useId();
  const objectivesPanelId = React.useId();
  const materialsPanelId = React.useId();
  const [objectivesOpen, setObjectivesOpen] = React.useState(true);
  const [materialsOpen, setMaterialsOpen] = React.useState(true);
  const unitQuery = useAuthorizedQuery<UnitPublic>({
    profileSlug: profile.slug,
    role: 'student',
    queryKey: unitQueryKey,
    fetch: unitFetcher,
    access: unitAccessRequest(unitSlug),
    validateBeforeFetch: true,
    ttl: 'publishedContent',
    enabled: profile.role === 'student',
  });
  const projectionQuery = useAuthorizedQuery<StudentLearningProjection>({
    profileSlug: profile.slug,
    role: 'student',
    queryKey: keys.studentDashboardProjection(profile.slug, [unitSlug]),
    fetch: ({ signal }) =>
      loadStudentLearningProjection([unitSlug], { signal }),
    access: {},
    ttl: 'personalProjection',
    enabled: profile.role === 'student',
  });
  // SSR fixture props may fill server markup, but client revisits must pass
  // fresh authorization before any restricted unit payload is displayed.
  const allowInitial = typeof window === 'undefined';
  const initialUnitDisplay = allowInitial ? initialUnit : undefined;
  const initialProjectionDisplay = allowInitial ? initialProjection : undefined;
  const publicUnit: UnitPublic | null =
    unitQuery.status === 'error'
      ? null
      : (unitQuery.data ?? initialUnitDisplay ?? null);
  const status: UnitDetailUnitStatus =
    unitQuery.status === 'error'
      ? unitQuery.error instanceof ApiProblemError &&
        (unitQuery.error.status === 404 || unitQuery.error.status === 400)
        ? 'not_found'
        : 'error'
      : unitQuery.status === 'ready'
        ? publicUnit
          ? 'ready'
          : 'not_found'
        : publicUnit
          ? 'ready'
          : initialUnit === null && allowInitial
            ? 'not_found'
            : 'loading';
  const projectionData =
    projectionQuery.status === 'error'
      ? null
      : (projectionQuery.data ?? initialProjectionDisplay ?? null);
  const projectionState: 'loading' | 'ready' | 'error' =
    projectionQuery.status === 'error'
      ? 'error'
      : projectionQuery.status === 'ready'
        ? 'ready'
        : projectionData
          ? 'ready'
          : 'loading';
  const unitRefreshError =
    unitQuery.status === 'ready' ? unitQuery.refreshError : null;
  const projectionRefreshError =
    projectionQuery.status === 'ready' ? projectionQuery.refreshError : null;

  const unitAttemptSummary =
    projectionState === 'ready'
      ? (projectionData?.unitAttemptSummaries[unitSlug] ?? null)
      : null;
  const progressEntry = projectionData?.progressByUnit[unitSlug];
  const unitProgress =
    progressEntry && projectionState === 'ready'
      ? {
          status: progressEntry.status,
          completedActivities: progressEntry.completedActivities,
          totalActivities: progressEntry.totalActivities,
          percent: progressEntry.percent,
          byUnit: {},
        }
      : unavailableStudentProgress();
  const latestAttempts = new Map<string, StudentLearningActivityProjection>();
  for (const activity of projectionData?.activities ?? []) {
    if (activity.unitSlug !== unitSlug) continue;
    latestAttempts.set(
      activityIdentityKey(
        activity.unitSlug,
        activity.scenarioSlug,
        activity.activityType,
      ),
      activity,
    );
  }

  if (status === 'loading') {
    return (
      <div className="space-y-6">
        <LoadingState label={copy.nav.learning} />
      </div>
    );
  }

  if (status === 'error') {
    return (
      <div className="space-y-6">
        <ErrorState
          title={copy.learning.errorTitle}
          description={copy.learning.errorDescription}
          onRetry={() => void unitQuery.refetch()}
          locale={locale}
        />
      </div>
    );
  }

  if (status === 'not_found' || !publicUnit) {
    return (
      <div className="space-y-6">
        <PageHeader
          title={copy.unitDetail.notFoundTitle}
          breadcrumbs={[
            { label: copy.nav.home, href: localeHref('/app', locale) },
            {
              label: copy.nav.learning,
              href: localeHref('/app/learning', locale),
            },
            { label: copy.common.notFoundTitle },
          ]}
          backLink={{
            label: copy.common.backToLearning,
            href: localeHref('/app/learning', locale),
          }}
        />
        <EmptyState
          title={copy.unitDetail.notFoundTitle}
          description={copy.unitDetail.notFoundDescription}
          action={
            <Button asChild size="sm">
              <Link href={localeHref('/app/learning', locale)}>
                {copy.common.backToLearning}
              </Link>
            </Button>
          }
        />
      </div>
    );
  }

  const { isSynthetic, cleanTitle } = splitSyntheticTitle(publicUnit.title);
  const {
    hasReadyProgress,
    unitTotal,
    unitCompleted,
    isUnitCompleted,
    isUnitInProgress,
    unitPercent,
  } = deriveUnitProgressStatus(unitProgress);

  const unitStatusBadges =
    isSynthetic || isUnitCompleted || isUnitInProgress ? (
      <div
        className={cn(
          'flex flex-wrap items-center gap-1.5',
          !isUnitCompleted && !isUnitInProgress && 'hidden lg:flex',
        )}
      >
        {isSynthetic ? (
          <Badge variant="neutral" size="sm" className="hidden lg:inline-flex">
            {copy.learning.syntheticBadgeLabel}
          </Badge>
        ) : null}
        {isUnitCompleted ? (
          <Badge variant="success" size="sm">
            <CheckCircle2 aria-hidden="true" />
            {copy.learning.unitCompletedLabel}
          </Badge>
        ) : isUnitInProgress ? (
          <Badge variant="default" size="sm">
            {copy.learning.unitInProgressLabel}
          </Badge>
        ) : null}
      </div>
    ) : undefined;

  return (
    <div className="space-y-6">
      <PageHeader
        title={cleanTitle}
        description={publicUnit.summary ?? undefined}
        status={unitStatusBadges}
        breadcrumbs={[
          { label: copy.nav.home, href: localeHref('/app', locale) },
          {
            label: copy.nav.learning,
            href: localeHref('/app/learning', locale),
          },
          { label: cleanTitle },
        ]}
        backLink={{
          label: copy.common.backToLearning,
          href: localeHref('/app/learning', locale),
        }}
      />

      <div className="space-y-2.5">
        <div className="flex flex-col gap-2 lg:flex-row lg:items-end lg:justify-between">
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs text-muted-foreground lg:justify-start">
            <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
              <Layers
                className="size-3.5 shrink-0 text-muted-foreground"
                aria-hidden="true"
              />
              <span>
                {copy.learning.unitScenariosCount(publicUnit.scenarios.length)}
              </span>
            </span>
            <span aria-hidden="true" className="hidden lg:inline">
              ·
            </span>
            <span className="hidden items-center gap-1.5 lg:inline-flex">
              <History className="size-3.5 shrink-0" aria-hidden="true" />
              <span>
                {projectionState === 'loading'
                  ? copy.unitDetail.progressLoading
                  : projectionState === 'ready' && unitAttemptSummary
                    ? copy.learning.attemptsSummary(
                        unitAttemptSummary.sessionCount,
                        unitAttemptSummary.scoredCount,
                      )
                    : copy.unitDetail.progressUnavailable}
              </span>
            </span>
            {projectionState === 'ready' &&
            unitAttemptSummary &&
            unitAttemptSummary.sessionCount > 0 ? (
              <>
                <span aria-hidden="true" className="hidden lg:inline">
                  ·
                </span>
                <Link
                  href={localeHref('/app/history', locale)}
                  className="font-medium text-secondary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                >
                  {copy.unitDetail.viewHistoryAction}
                </Link>
              </>
            ) : null}
          </div>

          <div className="text-xs text-muted-foreground lg:text-right">
            {projectionState === 'loading' ? (
              <span>{copy.unitDetail.progressLoading}</span>
            ) : hasReadyProgress ? (
              <div className="flex items-baseline justify-between gap-x-2 gap-y-0.5 lg:justify-end">
                <span className="lg:hidden">
                  {copy.learning.unitProgressLabel(unitCompleted, unitTotal)}
                </span>
                <span className="hidden lg:inline">
                  {copy.unitDetail.progressSummary(unitCompleted, unitTotal)}
                </span>
                <span className="text-sm font-semibold tabular-nums text-foreground">
                  <span className="lg:hidden">{unitPercent}%</span>
                  <span className="hidden lg:inline">({unitPercent}%)</span>
                </span>
              </div>
            ) : unitProgress.status === 'empty' ? (
              <span>{copy.unitDetail.progressEmpty}</span>
            ) : (
              <span>{copy.unitDetail.progressUnavailable}</span>
            )}
          </div>
        </div>

        {projectionState === 'ready' && hasReadyProgress ? (
          <ProgressMeter
            value={unitPercent}
            label={copy.unitDetail.progressTitle}
            size="md"
          />
        ) : null}
      </div>
      {projectionState === 'error' ? (
        <p role="alert" className="text-xs leading-relaxed text-destructive">
          {copy.unitDetail.historyLoadError}
        </p>
      ) : null}
      {unitRefreshError || projectionRefreshError ? (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-md)] border border-border bg-muted/40 px-3.5 py-2.5 text-xs leading-relaxed text-muted-foreground"
        >
          <span>
            {unitRefreshError
              ? copy.learning.errorDescription
              : copy.unitDetail.historyLoadError}
          </span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              if (unitRefreshError) unitQuery.refetch();
              if (projectionRefreshError) projectionQuery.refetch();
            }}
          >
            {getUiCopy(locale).actions.retry}
          </Button>
        </div>
      ) : null}
      {projectionState === 'ready' && projectionData?.truncated ? (
        <p
          role="status"
          className="text-xs leading-relaxed text-muted-foreground"
        >
          {copy.unitDetail.historyTruncatedNotice}
        </p>
      ) : null}

      <Card
        role="region"
        aria-label={copy.unitDetail.guideTitle}
        className="overflow-clip"
      >
        <CardContent className="grid grid-cols-1 gap-6 pt-4 sm:pt-5 lg:grid-cols-[minmax(0,19rem)_minmax(0,1fr)] lg:gap-8">
          <div className="min-w-0">
            <div className="space-y-2 lg:sticky lg:top-20 lg:max-h-[calc(100dvh-6rem)] lg:overflow-y-auto lg:pr-1">
              <h2 className="text-base font-semibold tracking-tight text-foreground">
                <button
                  type="button"
                  aria-expanded={objectivesOpen}
                  aria-controls={objectivesPanelId}
                  onClick={() => setObjectivesOpen((open) => !open)}
                  className="group flex min-h-11 w-full cursor-pointer items-center justify-between gap-2 rounded-[var(--radius-md)] text-left transition-colors hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                >
                  <span>{copy.unitDetail.objectivesTitle}</span>
                  <span className="flex shrink-0 items-center gap-2">
                    <span className="text-xs font-normal text-muted-foreground tabular-nums">
                      {copy.learning.objectivesCount(
                        publicUnit.objectives.length,
                      )}
                    </span>
                    <ChevronDown
                      aria-hidden="true"
                      className={cn(
                        'size-4 text-muted-foreground transition-transform duration-200 group-hover:text-foreground',
                        objectivesOpen && 'rotate-180',
                      )}
                    />
                  </span>
                </button>
              </h2>
              <div id={objectivesPanelId} hidden={!objectivesOpen}>
                {publicUnit.objectives.length > 0 ? (
                  <ul className="space-y-2 text-sm leading-relaxed text-foreground">
                    {publicUnit.objectives.map((objective) => (
                      <li key={objective.key} className="flex gap-2.5">
                        <span
                          aria-hidden="true"
                          className="mt-[0.6em] size-1.5 shrink-0 rounded-full bg-primary"
                        />
                        <span className="min-w-0">{objective.text}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-muted-foreground">
                    {copy.unitDetail.noObjectives}
                  </p>
                )}
              </div>
            </div>
          </div>

          <div className="min-w-0 space-y-2 border-t border-border/80 pt-4 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-8">
            <h2 className="text-base font-semibold tracking-tight text-foreground">
              <button
                type="button"
                aria-expanded={materialsOpen}
                aria-controls={materialsPanelId}
                onClick={() => setMaterialsOpen((open) => !open)}
                className="group flex min-h-11 w-full cursor-pointer items-center justify-between gap-2 rounded-[var(--radius-md)] text-left transition-colors hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                <span>{copy.unitDetail.materialsTitle}</span>
                <ChevronDown
                  aria-hidden="true"
                  className={cn(
                    'size-4 shrink-0 text-muted-foreground transition-transform duration-200 group-hover:text-foreground',
                    materialsOpen && 'rotate-180',
                  )}
                />
              </button>
            </h2>
            <div
              id={materialsPanelId}
              hidden={!materialsOpen}
              className="space-y-3"
            >
              <p className="text-xs leading-relaxed text-muted-foreground">
                {copy.unitDetail.materialsDescription}
              </p>
              <div className="min-w-0 max-w-prose">
                <RichTextContent
                  document={publicUnit.materials}
                  resolveAssetUrl={(assetId) =>
                    `/api/v1/assets/${assetId}/mock-content`
                  }
                  baseHeadingLevel={3}
                  locale={locale}
                />
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      <section aria-labelledby={scenariosHeadingId} className="space-y-4">
        <SectionHeader
          id={scenariosHeadingId}
          title={copy.unitDetail.scenariosTitle}
          description={copy.unitDetail.scenariosDescription}
          divider
          badge={
            <Badge variant="neutral">
              <span className="tabular-nums">
                {publicUnit.scenarios.length}
              </span>
            </Badge>
          }
        />

        {publicUnit.scenarios.length === 0 ? (
          <EmptyState
            title={copy.unitDetail.noScenariosTitle}
            description={copy.unitDetail.noScenariosDescription}
            action={
              <Button asChild variant="outline" size="sm">
                <Link href={localeHref('/app/learning', locale)}>
                  {copy.common.backToLearning}
                </Link>
              </Button>
            }
          />
        ) : (
          <div className="space-y-5">
            {publicUnit.scenarios.map((scenario) => {
              const availableActivities = ACTIVITY_ORDER.filter(
                (activityType) =>
                  Boolean(
                    scenario.activities.find(
                      (activity) => activity.activityType === activityType,
                    )?.available,
                  ),
              );

              const gridColumnsClass =
                availableActivities.length === 1
                  ? 'max-w-md grid-cols-1'
                  : availableActivities.length === 2
                    ? 'grid-cols-1 md:grid-cols-2'
                    : 'grid-cols-1 md:grid-cols-2 lg:grid-cols-3';

              return (
                <Card key={scenario.slug} className="overflow-hidden">
                  <CardHeader className="pb-4">
                    <CardTitle className="text-xl leading-snug tracking-tight">
                      {scenario.title}
                    </CardTitle>
                    {scenario.summary ? (
                      <CardDescription className="max-w-prose text-sm sm:text-base">
                        {scenario.summary}
                      </CardDescription>
                    ) : null}
                  </CardHeader>

                  <CardContent className="space-y-5">
                    <div className="space-y-3">
                      <h4 className="text-xs font-semibold uppercase tracking-[0.06em] text-muted-foreground">
                        {copy.unitDetail.practiceHeading}
                      </h4>

                      {availableActivities.length === 0 ? (
                        <p className="rounded-lg border border-dashed border-border px-4 py-3 text-sm text-muted-foreground">
                          {copy.unitDetail.noAvailableModes}
                        </p>
                      ) : (
                        <div className={cn('grid gap-3.5', gridColumnsClass)}>
                          {availableActivities.map((activityType) => {
                            const href = localeHref(
                              activityHref(
                                publicUnit.slug,
                                scenario.slug,
                                activityType,
                              ),
                              locale,
                            );
                            const illustration =
                              ACTIVITY_ILLUSTRATION[activityType];
                            const spanClass =
                              availableActivities.length === 3 &&
                              activityType === 'conversation'
                                ? 'md:col-span-2 lg:col-span-1'
                                : undefined;
                            const latestProjection = latestAttempts.get(
                              activityIdentityKey(
                                publicUnit.slug,
                                scenario.slug,
                                activityType,
                              ),
                            );
                            const latestAttempt =
                              latestProjection?.latestAttempt ?? null;
                            const latestAttemptState =
                              resolveUnitDetailLatestAttemptState({
                                projectionState,
                                truncated: projectionData?.truncated ?? false,
                                hasLatestAttempt: latestAttempt !== null,
                              });
                            const latestAttemptDisplay =
                              latestAttemptState === 'present' && latestAttempt
                                ? resolveUnitDetailLatestAttemptDisplay(
                                    latestAttempt,
                                    copy.unitDetail,
                                  )
                                : null;

                            return (
                              <Card
                                key={activityType}
                                variant="subtle"
                                tone={ACTIVITY_CARD_TONE[activityType]}
                                className={cn(
                                  'group flex min-w-0 flex-col justify-between gap-4 p-4 transition-[box-shadow,transform] duration-150 hover:-translate-y-0.5 hover:shadow-[var(--shadow-raised)] sm:p-5',
                                  spanClass,
                                )}
                              >
                                <div className="space-y-3">
                                  <div className="flex items-center gap-3">
                                    <span
                                      aria-hidden="true"
                                      className="flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-border/50 bg-white/95 p-1.5 shadow-[var(--shadow-surface)] sm:size-12"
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
                                    <h5 className="min-w-0 text-base font-semibold leading-snug text-foreground sm:text-[1.0625rem]">
                                      {copy.common.activityNames[activityType]}
                                    </h5>
                                  </div>
                                  <div className="space-y-2">
                                    <p className="text-xs leading-relaxed text-muted-foreground sm:text-sm">
                                      {
                                        copy.unitDetail.activityHints[
                                          activityType
                                        ]
                                      }
                                    </p>
                                    <div className="space-y-1.5 text-xs text-muted-foreground">
                                      <div className="flex flex-wrap items-center gap-1.5">
                                        <span className="font-medium">
                                          {copy.unitDetail.latestAttemptLabel}:
                                        </span>
                                        {latestAttemptDisplay &&
                                        latestAttempt ? (
                                          <Badge
                                            variant={
                                              latestAttemptDisplay.badgeVariant
                                            }
                                            size="sm"
                                            className="tabular-nums"
                                          >
                                            {latestAttemptDisplay.badgeLabel}
                                          </Badge>
                                        ) : (
                                          <span>
                                            {latestAttemptState === 'loading'
                                              ? copy.unitDetail
                                                  .latestAttemptLoading
                                              : latestAttemptState ===
                                                  'unavailable'
                                                ? copy.unitDetail
                                                    .latestAttemptUnavailable
                                                : latestAttemptState ===
                                                    'incomplete'
                                                  ? copy.unitDetail
                                                      .latestAttemptIncomplete
                                                  : copy.unitDetail
                                                      .noAttemptsYet}
                                          </span>
                                        )}
                                      </div>
                                      {latestAttempt && latestAttemptDisplay ? (
                                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 leading-relaxed">
                                          {latestAttemptDisplay.hint ? (
                                            <span>
                                              {latestAttemptDisplay.hint}
                                            </span>
                                          ) : null}
                                          <Link
                                            href={localeHref(
                                              `/app/history/${latestAttempt.status.sessionSlug}`,
                                              locale,
                                            )}
                                            className="font-medium text-foreground/90 underline decoration-muted-foreground/60 underline-offset-4 hover:text-foreground hover:decoration-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                                          >
                                            {
                                              copy.unitDetail
                                                .viewLatestResultAction
                                            }
                                          </Link>
                                        </div>
                                      ) : null}
                                    </div>
                                  </div>
                                </div>

                                <Button
                                  asChild
                                  size="sm"
                                  tone={ACTIVITY_CARD_TONE[activityType]}
                                  className="mt-auto w-full justify-between"
                                >
                                  <ScenarioPracticeLink
                                    href={href}
                                    unitSlug={publicUnit.slug}
                                    scenarioSlug={scenario.slug}
                                  >
                                    <span>
                                      {
                                        copy.unitDetail.startActivity[
                                          activityType
                                        ]
                                      }
                                    </span>
                                    <ArrowRight
                                      className="size-4 transition-transform duration-150 group-hover:translate-x-0.5"
                                      aria-hidden="true"
                                    />
                                  </ScenarioPracticeLink>
                                </Button>
                              </Card>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </section>

      <p className="pt-1 text-xs leading-relaxed text-muted-foreground">
        {copy.common.noCombinedScore}
      </p>
    </div>
  );
}
