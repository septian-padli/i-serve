'use client';

import * as React from 'react';
import Link from 'next/link';
import { ArrowRight, CheckCircle2, History, Layers } from 'lucide-react';
import type { UnitPublic } from '@/contracts/dto';
import { cn } from '@/lib/ui/cn';
import {
  EmptyState,
  ErrorState,
  LoadingState,
  PageHeader,
  RichTextContent,
  SectionHeader,
} from '@/components/patterns';
import { ACTIVITY_ICON } from '@/components/patterns/activity-badge';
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
import {
  ProgressMeter,
  deriveUnitProgressStatus,
  splitSyntheticTitle,
} from '@/features/dashboard/dashboard-shared';
import type { ActivityType } from '@/features/dashboard/types';
import { activityIdentityKey } from '@/features/dashboard/semantics';
import { getStudentUiCopy } from './student-copy';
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

const ACTIVITY_ICON_INK: Record<ActivityType, string> = {
  conversation: 'text-[var(--activity-conversation-ink)]',
  activity: 'text-[var(--activity-ai-ink)]',
  vocab_focus: 'text-[var(--activity-vocab-ink)]',
};
export type UnitDetailProjectionState = 'loading' | 'ready' | 'error';
export interface UnitDetailProjectionSnapshot {
  unitSlug: string;
  reloadNonce: number;
  state: UnitDetailProjectionState;
  data: StudentLearningProjection | null;
}
export function resolveUnitDetailProjection(
  snapshot: UnitDetailProjectionSnapshot,
  unitSlug: string,
  reloadNonce: number,
): {
  state: UnitDetailProjectionState;
  data: StudentLearningProjection | null;
} {
  if (snapshot.unitSlug !== unitSlug || snapshot.reloadNonce !== reloadNonce) {
    return { state: 'loading', data: null };
  }
  return { state: snapshot.state, data: snapshot.data };
}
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
type UnitDetailUnitStatus = 'loading' | 'ready' | 'not_found' | 'error';
interface UnitDetailUnitSnapshot {
  unitSlug: string;
  reloadNonce: number;
  status: UnitDetailUnitStatus;
  unit: UnitPublic | null;
}

export function UnitDetailView({
  unitSlug,
  initialUnit,
}: {
  unitSlug: string;
  initialUnit?: UnitPublic | null;
}) {
  const { locale } = useProtectedSession();
  const copy = getStudentUiCopy(locale);
  const scenariosHeadingId = React.useId();
  const [reloadNonce, setReloadNonce] = React.useState(0);

  const initialStatus: UnitDetailUnitStatus =
    initialUnit === undefined
      ? 'loading'
      : initialUnit === null
        ? 'not_found'
        : 'ready';
  const [unitSnapshot, setUnitSnapshot] =
    React.useState<UnitDetailUnitSnapshot>({
      unitSlug,
      reloadNonce: 0,
      status: initialStatus,
      unit: initialUnit ?? null,
    });
  const unitSnapshotFresh =
    unitSnapshot.unitSlug === unitSlug &&
    unitSnapshot.reloadNonce === reloadNonce;
  const publicUnit = unitSnapshotFresh
    ? unitSnapshot.unit
    : reloadNonce > 0
      ? null
      : (initialUnit ?? null);
  const status: UnitDetailUnitStatus = unitSnapshotFresh
    ? unitSnapshot.status
    : reloadNonce > 0
      ? 'loading'
      : initialStatus;

  const [projectionSnapshot, setProjectionSnapshot] =
    React.useState<UnitDetailProjectionSnapshot>({
      unitSlug,
      reloadNonce: 0,
      state: 'loading',
      data: null,
    });
  const { state: projectionState, data: projectionData } =
    resolveUnitDetailProjection(projectionSnapshot, unitSlug, reloadNonce);

  React.useEffect(() => {
    let cancelled = false;
    async function loadProjection() {
      try {
        const data = await loadStudentLearningProjection([unitSlug]);
        if (cancelled) return;
        setProjectionSnapshot({
          unitSlug,
          reloadNonce,
          state: 'ready',
          data,
        });
      } catch {
        if (cancelled) return;
        setProjectionSnapshot({
          unitSlug,
          reloadNonce,
          state: 'error',
          data: null,
        });
      }
    }
    void loadProjection();
    return () => {
      cancelled = true;
    };
  }, [reloadNonce, unitSlug]);

  React.useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const fetched = await m02Client.getPublicUnit(unitSlug);
        if (cancelled) return;
        setUnitSnapshot({
          unitSlug,
          reloadNonce,
          status: 'ready',
          unit: fetched,
        });
      } catch (err) {
        if (cancelled) return;
        if (
          err instanceof ApiProblemError &&
          (err.status === 404 || err.status === 400)
        ) {
          setUnitSnapshot({
            unitSlug,
            reloadNonce,
            status: 'not_found',
            unit: null,
          });
        } else {
          setUnitSnapshot({
            unitSlug,
            reloadNonce,
            status: 'error',
            unit: null,
          });
        }
      }
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, [unitSlug, reloadNonce, initialUnit]);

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
          onRetry={() => setReloadNonce((n) => n + 1)}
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
      <div className="flex flex-wrap items-center gap-1.5">
        {isSynthetic ? (
          <Badge variant="neutral" size="sm">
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
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
              <Layers
                className="size-3.5 shrink-0 text-muted-foreground"
                aria-hidden="true"
              />
              <span>
                {copy.learning.unitScenariosCount(publicUnit.scenarios.length)}
              </span>
            </span>
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1.5">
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
                <span aria-hidden="true">·</span>
                <Link
                  href={localeHref('/app/history', locale)}
                  className="font-medium text-secondary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                >
                  {copy.unitDetail.viewHistoryAction}
                </Link>
              </>
            ) : null}
          </div>

          <div className="text-xs text-muted-foreground sm:text-right">
            {projectionState === 'loading' ? (
              <span>{copy.unitDetail.progressLoading}</span>
            ) : hasReadyProgress ? (
              <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 sm:justify-end">
                <span>
                  {copy.unitDetail.progressSummary(unitCompleted, unitTotal)}
                </span>
                <span className="text-sm font-semibold tabular-nums text-foreground">
                  ({unitPercent}%)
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

        <p className="text-xs leading-relaxed text-muted-foreground">
          {copy.common.noCombinedScore}
        </p>
      </div>
      {projectionState === 'error' ? (
        <p role="alert" className="text-xs leading-relaxed text-destructive">
          {copy.unitDetail.historyLoadError}
        </p>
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
        className="overflow-hidden"
      >
        <CardContent className="grid gap-6 pt-5 sm:pt-6 lg:grid-cols-[minmax(0,19rem)_minmax(0,1fr)] lg:gap-8">
          <div className="space-y-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-base font-semibold tracking-tight text-foreground">
                {copy.unitDetail.objectivesTitle}
              </h2>
              <span className="text-xs text-muted-foreground tabular-nums">
                {copy.learning.objectivesCount(publicUnit.objectives.length)}
              </span>
            </div>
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

          <div className="space-y-3 border-t border-border/80 pt-5 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-8">
            <div className="space-y-1">
              <h2 className="text-base font-semibold tracking-tight text-foreground">
                {copy.unitDetail.materialsTitle}
              </h2>
              <p className="text-xs leading-relaxed text-muted-foreground">
                {copy.unitDetail.materialsDescription}
              </p>
            </div>
            <div className="max-w-prose">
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
                    : 'grid-cols-1 md:grid-cols-3';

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
                            const Icon = ACTIVITY_ICON[activityType];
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

                            return (
                              <Card
                                key={activityType}
                                variant="subtle"
                                tone={ACTIVITY_CARD_TONE[activityType]}
                                className="group flex min-w-0 flex-col justify-between gap-4 p-4 transition-[box-shadow,transform] duration-150 hover:-translate-y-0.5 hover:shadow-[var(--shadow-raised)] sm:p-5"
                              >
                                <div className="flex items-start gap-3">
                                  <span
                                    aria-hidden="true"
                                    className={cn(
                                      'flex size-10 shrink-0 items-center justify-center rounded-xl border border-border/60 bg-card/90',
                                      ACTIVITY_ICON_INK[activityType],
                                    )}
                                  >
                                    <Icon className="size-4" />
                                  </span>
                                  <div className="min-w-0 space-y-1">
                                    <h5 className="text-base font-semibold leading-snug text-foreground">
                                      {copy.common.activityNames[activityType]}
                                    </h5>
                                    <p className="text-xs leading-relaxed text-muted-foreground">
                                      {
                                        copy.unitDetail.activityHints[
                                          activityType
                                        ]
                                      }
                                    </p>
                                    <div className="flex flex-wrap items-center gap-1.5 pt-1 text-xs text-muted-foreground">
                                      <span className="font-medium">
                                        {copy.unitDetail.latestAttemptLabel}:
                                      </span>
                                      {latestAttemptState === 'present' &&
                                      latestAttempt ? (
                                        <>
                                          {latestProjection?.completed &&
                                          latestAttempt.status
                                            .interactionStatus !==
                                            'finished' ? (
                                            <Badge variant="success" size="sm">
                                              {
                                                copy.common.interactionStatuses
                                                  .finished
                                              }
                                            </Badge>
                                          ) : null}
                                          <Badge
                                            variant={
                                              latestAttempt.status
                                                .interactionStatus ===
                                              'finished'
                                                ? 'success'
                                                : latestAttempt.status
                                                      .interactionStatus ===
                                                    'failed'
                                                  ? 'destructive'
                                                  : latestAttempt.status
                                                        .interactionStatus ===
                                                        'cancelled' ||
                                                      latestAttempt.status
                                                        .interactionStatus ===
                                                        'interrupted'
                                                    ? 'warning'
                                                    : 'neutral'
                                            }
                                            size="sm"
                                          >
                                            {
                                              copy.common.interactionStatuses[
                                                latestAttempt.status
                                                  .interactionStatus
                                              ]
                                            }
                                          </Badge>
                                          {latestAttempt.status
                                            .assessmentStatus ? (
                                            <Badge
                                              variant={
                                                latestAttempt.status
                                                  .assessmentStatus ===
                                                'completed'
                                                  ? 'success'
                                                  : latestAttempt.status
                                                        .assessmentStatus ===
                                                      'failed'
                                                    ? 'destructive'
                                                    : latestAttempt.status
                                                          .assessmentStatus ===
                                                          'withheld' ||
                                                        latestAttempt.status
                                                          .assessmentStatus ===
                                                          'pending' ||
                                                        latestAttempt.status
                                                          .assessmentStatus ===
                                                          'processing'
                                                      ? 'warning'
                                                      : 'neutral'
                                              }
                                              size="sm"
                                            >
                                              {
                                                copy.common.assessmentStatuses[
                                                  latestAttempt.status
                                                    .assessmentStatus
                                                ]
                                              }
                                            </Badge>
                                          ) : null}
                                          {latestAttempt.finalScore !== null ? (
                                            <span className="font-semibold tabular-nums text-foreground">
                                              {latestAttempt.finalScore}
                                            </span>
                                          ) : null}
                                        </>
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
                                                : copy.unitDetail.noAttemptsYet}
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                </div>

                                <Button
                                  asChild
                                  size="sm"
                                  className="mt-auto w-full justify-between"
                                >
                                  <Link href={href}>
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
                                  </Link>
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
    </div>
  );
}
