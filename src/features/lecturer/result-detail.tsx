'use client';

import * as React from 'react';
import Link from 'next/link';
import {
  CalendarClock,
  ChevronDown,
  Clock,
  MessageSquareQuote,
} from 'lucide-react';
import type {
  AssessmentStatus,
  LecturerResultDetail as LecturerResultDetailDto,
} from '@/contracts/dto';
import { localeHref } from '@/features/application/locale';
import { useProtectedSession } from '@/features/application/protected-dashboard';
import { splitSyntheticTitle } from '@/features/dashboard/dashboard-shared';
import { ApiProblemError, m06Client } from '@/features/results/api-client';
import {
  SESSION_INVALIDATED_EVENT,
  isSessionInvalidatingFailure,
} from '@/lib/query/cache-security';
import { cn } from '@/lib/ui/cn';
import {
  ActivityBadge,
  ErrorState,
  LoadingState,
  PageHeader,
  StatusBadge,
  type StatusBadgeKind,
} from '@/components/patterns';
import {
  formatLocalDateTime,
  analyzeRubricHighlights,
  describeWithheldReason,
  formatResultScore,
  formatSessionDuration,
  resolveRubricScaleMax,
  resolveScoreBandTheme,
  summarizeSpeechMetrics,
} from '@/components/patterns/result-detail-helpers';
import {
  ACTIVITY_VISUAL_THEME,
  CollapsibleResultSection,
  RubricRadarChart,
  ScoreRadialRing,
} from '@/components/patterns/result-detail-visuals';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { getLecturerCopy } from './copy';
import { LecturerXlsxExportMenu } from './xlsx-export-menu';
import { useTimeZone } from '@/lib/ui/time-zone-context';

type VocabStatus =
  'pending' | 'in_progress' | 'passed' | 'exhausted' | 'failed' | 'skipped';

const VOCAB_STATUS_BADGE_KIND: Record<VocabStatus, StatusBadgeKind> = {
  pending: 'pending',
  in_progress: 'in_progress',
  passed: 'completed',
  exhausted: 'withheld',
  failed: 'failed',
  skipped: 'unavailable',
};

function assessmentStatusKind(status: AssessmentStatus | null) {
  switch (status) {
    case 'completed':
      return 'completed' as const;
    case 'withheld':
      return 'withheld' as const;
    case 'failed':
      return 'failed' as const;
    case 'pending':
      return 'pending' as const;
    case 'processing':
      return 'processing' as const;
    case null:
    case 'not_applicable':
    default:
      return 'unavailable' as const;
  }
}

type ResultDetailLoadState = 'loading' | 'ready' | 'not_found' | 'error';

interface FreshResultDetailState {
  readonly detail: LecturerResultDetailDto | null;
  readonly loadState: ResultDetailLoadState;
  readonly refreshError: Error | null;
  readonly retry: () => void;
}

/**
 * Sensitive result detail is fetched fresh on every mount and kept in local
 * state only. The full DTO (scores, feedback, evidence, provenance) must never
 * enter the shared QueryClient cache; only this component's render tree sees it.
 * A previously rendered detail stays visible if a later refresh fails, but a
 * cold start never renders unvalidated cached data.
 */
export function useFreshLecturerResultDetail({
  sessionSlug,
  initialDetail = null,
}: {
  sessionSlug: string;
  initialDetail?: LecturerResultDetailDto | null;
}): FreshResultDetailState {
  const allowInitial = typeof window === 'undefined';
  const [loaded, setLoaded] = React.useState<{
    readonly sessionSlug: string;
    readonly detail: LecturerResultDetailDto | null;
    readonly loadState: ResultDetailLoadState;
    readonly refreshError: Error | null;
  }>(() => ({
    sessionSlug,
    detail: allowInitial ? initialDetail : null,
    loadState: allowInitial && initialDetail ? 'ready' : 'loading',
    refreshError: null,
  }));
  const [attempt, setAttempt] = React.useState(0);

  React.useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;
    m06Client
      .getLecturerResult(sessionSlug, { signal: controller.signal })
      .then((next) => {
        if (cancelled) return;
        setLoaded({
          sessionSlug,
          detail: next,
          loadState: 'ready',
          refreshError: null,
        });
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        if (isSessionInvalidatingFailure(error)) {
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent(SESSION_INVALIDATED_EVENT));
          }
          setLoaded({
            sessionSlug,
            detail: null,
            loadState: 'error',
            refreshError:
              error instanceof Error
                ? error
                : new Error('Unable to load result detail'),
          });
          return;
        }
        if (
          error instanceof ApiProblemError &&
          (error.status === 404 || error.status === 400)
        ) {
          setLoaded({
            sessionSlug,
            detail: null,
            loadState: 'not_found',
            refreshError: null,
          });
          return;
        }
        // Restricted sensitive detail is fail-closed on validation failure,
        // offline or network error: never keep an older payload visible.
        setLoaded({
          sessionSlug,
          detail: null,
          loadState: 'error',
          refreshError:
            error instanceof Error
              ? error
              : new Error('Unable to load result detail'),
        });
      });
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [sessionSlug, attempt]);

  const retry = React.useCallback(() => {
    setLoaded((prev) =>
      prev.sessionSlug === sessionSlug && prev.loadState === 'error'
        ? { ...prev, loadState: 'loading', refreshError: null }
        : prev.sessionSlug === sessionSlug
          ? { ...prev, refreshError: null }
          : prev,
    );
    setAttempt((value) => value + 1);
  }, [sessionSlug]);

  // A route change to another session never renders the previous session's
  // detail: until this session has its own response, only server-rendered
  // initialDetail (if any) is trusted.
  if (loaded.sessionSlug !== sessionSlug) {
    return {
      detail: allowInitial ? initialDetail : null,
      loadState: allowInitial && initialDetail ? 'ready' : 'loading',
      refreshError: null,
      retry,
    };
  }
  return {
    detail: loaded.detail,
    loadState: loaded.loadState,
    refreshError: loaded.refreshError,
    retry,
  };
}

export function ResultDetail({
  sessionSlug,
  initialDetail = null,
}: {
  sessionSlug: string;
  initialDetail?: LecturerResultDetailDto | null;
}) {
  const timeZone = useTimeZone();
  const { locale } = useProtectedSession();
  const copy = getLecturerCopy(locale);
  const [showAllSpeech, setShowAllSpeech] = React.useState(false);
  const { detail, loadState, refreshError, retry } =
    useFreshLecturerResultDetail({ sessionSlug, initialDetail });

  if (loadState === 'loading') {
    return (
      <LoadingState
        label={
          locale === 'id'
            ? 'Memuat detail hasil...'
            : 'Loading result detail...'
        }
      />
    );
  }

  if (loadState === 'error') {
    return (
      <div className="space-y-6">
        <ErrorState
          title={copy.common.errorPrefix}
          description={copy.resultDetail.notFoundDescription}
          onRetry={retry}
          locale={locale}
        />
      </div>
    );
  }

  if (loadState === 'not_found' || !detail) {
    return (
      <div className="space-y-6">
        <ErrorState
          title={copy.resultDetail.notFoundTitle}
          description={copy.resultDetail.notFoundDescription}
          action={
            <Button asChild variant="outline">
              <Link href={localeHref('/admin/results', locale)}>
                {copy.nav.backToResults}
              </Link>
            </Button>
          }
        />
      </div>
    );
  }

  const { studentSlug, studentName, result } = detail;
  const { session, assessment, versions, provenance } = result;
  const status = session.status;
  const assessmentStatus = assessment?.status ?? status.assessmentStatus;
  const feedbackStatus = assessment?.feedbackStatus ?? status.feedbackStatus;
  const finalScore = assessment?.finalScore ?? session.finalScore;

  const cleanUnitTitle = splitSyntheticTitle(session.unitTitle);
  const activityTheme = ACTIVITY_VISUAL_THEME[status.activityType];
  const formattedScore = formatResultScore(finalScore);
  const numericScore =
    finalScore !== null &&
    finalScore.trim() !== '' &&
    Number.isFinite(Number(finalScore))
      ? Number(finalScore)
      : null;
  const formattedMean = formatResultScore(assessment?.weightedMean ?? null);
  const rubricDimensions = assessment?.dimensions ?? [];
  const rubricScaleMax = resolveRubricScaleMax(rubricDimensions, assessment);
  const rubricHighlights = analyzeRubricHighlights(rubricDimensions);
  const durationText = formatSessionDuration(
    status.startedAt,
    status.endedAt,
    locale,
  );
  const speechSummary = summarizeSpeechMetrics(result.speechMetrics);
  const visibleSpeechSegments = showAllSpeech
    ? result.speechMetrics
    : result.speechMetrics.slice(0, 5);
  const hasAssessmentDetails =
    assessmentStatus === 'completed' ||
    assessmentStatus === 'withheld' ||
    Boolean(assessment?.feedback) ||
    rubricDimensions.length > 0;

  return (
    <div className="space-y-6">
      <PageHeader
        title={splitSyntheticTitle(session.scenarioTitle)}
        description={
          <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
            <Link
              href={localeHref(`/admin/learning/${session.unitSlug}`, locale)}
              className="font-medium text-foreground/85 underline-offset-4 transition-colors hover:text-foreground hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              {cleanUnitTitle}
            </Link>
            <span aria-hidden="true">·</span>
            <span>{copy.resultDetail.activityNames[status.activityType]}</span>
          </span>
        }
        backLink={{
          label: copy.nav.backToResults,
          href: localeHref('/admin/results', locale),
        }}
        breadcrumbs={[
          { label: copy.nav.dashboard, href: localeHref('/admin', locale) },
          {
            label: copy.nav.results,
            href: localeHref('/admin/results', locale),
          },
          { label: status.sessionSlug },
        ]}
        breadcrumbLabel={copy.nav.workspaceNavLabel}
        actions={
          <LecturerXlsxExportMenu
            request={{ scope: 'detail', sessionSlug: status.sessionSlug }}
            triggerLabel={copy.xlsxExport.downloadReportLabel}
            copy={copy.xlsxExport}
          />
        }
      />

      {refreshError ? (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-md)] border border-border bg-card px-4 py-3 text-sm text-muted-foreground"
        >
          <span>
            {locale === 'id'
              ? 'Gagal memperbarui detail hasil. Data terakhir tetap ditampilkan.'
              : 'Unable to refresh result detail. Showing the last loaded data.'}
          </span>
          <Button type="button" variant="outline" size="sm" onClick={retry}>
            {locale === 'id' ? 'Coba lagi' : 'Try again'}
          </Button>
        </div>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-3 lg:items-start lg:gap-6">
        <div className="min-w-0 space-y-4 lg:col-span-2 lg:space-y-6">
          <CollapsibleResultSection
            title={copy.resultDetail.assessmentCardTitle}
            defaultMobileOpen
            cardStyle={activityTheme.heroGlowStyle}
            badge={
              <ActivityBadge activityType={status.activityType}>
                {copy.resultDetail.activityNames[status.activityType]}
              </ActivityBadge>
            }
          >
            <div className="space-y-5">
              <div className="space-y-3">
                <div className="flex flex-col items-center gap-5 rounded-[var(--radius-card)] border border-border/80 bg-card/65 p-4 sm:flex-row sm:items-center sm:gap-6 sm:p-5">
                  <ScoreRadialRing
                    scoreText={formattedScore}
                    numericScore={numericScore}
                    scaleSuffix={copy.resultDetail.scoreScaleSuffix}
                    label={copy.resultDetail.scoreLabel}
                    accentColor={activityTheme.accentColor}
                    emptyLabel={copy.common.noScoreRecorded}
                  />

                  <div className="grid w-full flex-1 grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="rounded-[var(--radius-card)] border border-border/80 bg-background/50 p-3.5">
                      <p className="text-xs font-medium text-muted-foreground">
                        {copy.resultDetail.meanLabel}
                      </p>
                      <p className="mt-1.5 text-2xl font-bold tracking-tight tabular-nums text-foreground">
                        {formattedMean ?? copy.resultDetail.unresolvedMetric}
                        {formattedMean && assessment?.cefrLevel ? (
                          <span className="ml-1 text-xs font-medium text-muted-foreground">
                            / {rubricScaleMax}
                          </span>
                        ) : null}
                      </p>
                    </div>

                    <div className="rounded-[var(--radius-card)] border border-border/80 bg-background/50 p-3.5">
                      <p className="text-xs font-medium text-muted-foreground">
                        {copy.resultDetail.cefrLabel}
                      </p>
                      <div className="mt-1.5 flex items-center gap-2">
                        {assessment?.cefrLevel ? (
                          <span
                            className={cn(
                              'inline-flex items-center rounded-full px-3 py-0.5 text-lg font-bold tracking-tight',
                              activityTheme.softBgClass,
                              activityTheme.inkTextClass,
                            )}
                          >
                            {assessment.cefrLevel}
                          </span>
                        ) : (
                          <span className="text-sm font-medium text-muted-foreground">
                            {copy.resultDetail.unresolvedMetric}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                {finalScore === null ? (
                  assessment?.status === 'withheld' ? (
                    (() => {
                      const withheldInfo = describeWithheldReason(
                        {
                          activityType: result.session.status.activityType,
                          endReason: result.session.status.endReason,
                          hasComprehensionResults:
                            result.activityQuestions.some(
                              (item) => item.comprehensionResult !== null,
                            ),
                          dimensions: rubricDimensions,
                          speechMetrics: result.speechMetrics,
                          vocabItems: result.vocabItems,
                        },
                        locale,
                      );
                      return (
                        <div className="space-y-1 text-xs leading-relaxed">
                          <p className="font-medium text-foreground">
                            {withheldInfo.title}: {withheldInfo.summary}
                          </p>
                          <p className="text-muted-foreground">
                            {withheldInfo.detail}
                          </p>
                        </div>
                      );
                    })()
                  ) : (
                    <p className="text-xs leading-relaxed text-muted-foreground">
                      {result.activityQuestions.some(
                        (item) => item.comprehensionResult !== null,
                      )
                        ? copy.resultDetail.mixedAnswerNotice
                        : copy.resultDetail.scoreClearedNote}
                    </p>
                  )
                ) : result.activityQuestions.some(
                    (item) => item.comprehensionResult !== null,
                  ) ? (
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    {copy.resultDetail.comprehensionSeparateNote}
                  </p>
                ) : null}
              </div>

              <div
                className="rounded-[var(--radius-card)] border border-border/80 border-l-2 bg-muted/30 p-4"
                style={{ borderLeftColor: activityTheme.accentColor }}
              >
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  <MessageSquareQuote
                    className={cn('size-3.5', activityTheme.inkTextClass)}
                    aria-hidden="true"
                  />
                  <span>{copy.resultDetail.feedbackLabel}</span>
                </div>
                <p
                  className={cn(
                    'mt-2 max-w-prose break-words text-sm leading-relaxed',
                    assessment?.feedback
                      ? 'text-foreground'
                      : 'text-muted-foreground',
                  )}
                >
                  {assessment?.feedback ?? copy.resultDetail.noFeedback}
                </p>
              </div>

              {assessment?.assessedAt ? (
                <p className="flex items-center gap-1.5 border-t border-border pt-3 text-xs text-muted-foreground">
                  <CalendarClock
                    className="size-3.5 shrink-0"
                    aria-hidden="true"
                  />
                  <span className="font-medium text-foreground">
                    {copy.resultDetail.assessedAtLabel}:
                  </span>
                  <time dateTime={assessment.assessedAt}>
                    {formatLocalDateTime(
                      assessment.assessedAt,
                      locale,
                      timeZone,
                    )}
                  </time>
                </p>
              ) : null}
            </div>
          </CollapsibleResultSection>

          {hasAssessmentDetails ? (
            <CollapsibleResultSection
              title={copy.resultDetail.dimensionsTitle}
              summaryHint={
                rubricDimensions.length > 0
                  ? rubricDimensions.length
                  : undefined
              }
            >
              {rubricDimensions.length > 0 ? (
                <div
                  className={cn(
                    'grid gap-6',
                    rubricDimensions.length >= 3 &&
                      'md:grid-cols-12 md:items-start',
                  )}
                >
                  {rubricDimensions.length >= 3 ? (
                    <div className="md:col-span-5">
                      <RubricRadarChart
                        scaleMax={rubricScaleMax}
                        overallScorePercent={numericScore}
                        accentColor={activityTheme.accentColor}
                        ariaLabel={copy.resultDetail.radarChartLabel}
                        data={rubricDimensions.map((dimension) => {
                          const numeric =
                            dimension.evidenceStatus === 'rated' &&
                            dimension.rating !== null &&
                            Number.isFinite(Number(dimension.rating))
                              ? Number(dimension.rating)
                              : null;
                          const displayValue =
                            numeric !== null
                              ? `${formatResultScore(dimension.rating) ?? dimension.rating}/${rubricScaleMax}`
                              : dimension.evidenceStatus === 'not_applicable'
                                ? copy.common.noScoreRecorded
                                : '-';
                          return {
                            key: dimension.criterionKey,
                            label: dimension.label,
                            value: numeric,
                            displayValue,
                            isStrongest:
                              rubricHighlights.strongestKey ===
                              dimension.criterionKey,
                          };
                        })}
                      />
                    </div>
                  ) : null}

                  <ul
                    className={cn(
                      'divide-y divide-border',
                      rubricDimensions.length >= 3 && 'md:col-span-7',
                    )}
                  >
                    {rubricDimensions.map((dimension) => {
                      const numeric =
                        dimension.evidenceStatus === 'rated' &&
                        dimension.rating !== null &&
                        Number.isFinite(Number(dimension.rating))
                          ? Number(dimension.rating)
                          : null;
                      const formattedRating =
                        numeric !== null
                          ? (formatResultScore(dimension.rating) ??
                            dimension.rating)
                          : null;
                      const pct =
                        numeric !== null && rubricScaleMax > 0
                          ? Math.max(
                              0,
                              Math.min(100, (numeric / rubricScaleMax) * 100),
                            )
                          : 0;
                      const barColor =
                        numeric !== null
                          ? (resolveScoreBandTheme(pct)?.color ??
                            activityTheme.accentColor)
                          : activityTheme.accentColor;
                      const dimensionValue =
                        formattedRating !== null
                          ? `${formattedRating} / ${rubricScaleMax}`
                          : dimension.evidenceStatus.toUpperCase();
                      const isStrongest =
                        rubricHighlights.strongestKey ===
                        dimension.criterionKey;
                      const isFocus =
                        rubricHighlights.focusKey === dimension.criterionKey;

                      return (
                        <li
                          key={dimension.criterionKey}
                          className="space-y-2 py-3 first:pt-0 last:pb-0"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                              <p className="break-words text-sm font-medium text-foreground">
                                {dimension.label}
                              </p>
                              {isStrongest ? (
                                <Badge variant="secondary" size="sm">
                                  {copy.resultDetail.strongestCriterion}
                                </Badge>
                              ) : isFocus ? (
                                <Badge variant="outline" size="sm">
                                  {copy.resultDetail.focusCriterion}
                                </Badge>
                              ) : null}
                            </div>
                            <span className="shrink-0 text-sm font-semibold tabular-nums text-foreground">
                              {dimensionValue}
                            </span>
                          </div>

                          {numeric !== null ? (
                            <Progress
                              value={pct}
                              aria-label={`${dimension.label}: ${dimensionValue}`}
                              className="h-1.5 bg-muted"
                              indicatorStyle={{
                                backgroundColor: barColor,
                              }}
                            />
                          ) : null}

                          {dimension.feedback ? (
                            <p className="max-w-prose break-words text-xs leading-relaxed text-muted-foreground">
                              {dimension.feedback}
                            </p>
                          ) : null}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ) : (
                <p className="max-w-prose text-sm leading-relaxed text-muted-foreground">
                  {copy.resultDetail.dimensionsEmpty}
                </p>
              )}
            </CollapsibleResultSection>
          ) : null}

          {result.speechMetrics.length > 0 ? (
            <CollapsibleResultSection
              title={copy.resultDetail.speechEvidenceTitle}
              summaryHint={result.speechMetrics.length}
              alwaysCollapsible
            >
              <div className="space-y-5">
                {speechSummary.scoredSegments > 0 ? (
                  <div className="space-y-3 rounded-[var(--radius-card)] border border-border/80 bg-muted/25 p-4">
                    <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      {copy.resultDetail.speechAverageTitle}
                    </p>
                    <div
                      className={cn(
                        'grid gap-3 sm:grid-cols-2',
                        speechSummary.prosody !== null
                          ? 'lg:grid-cols-5'
                          : 'lg:grid-cols-4',
                      )}
                    >
                      {[
                        {
                          label: copy.resultDetail.accuracyLabel,
                          value: speechSummary.accuracy,
                        },
                        {
                          label: copy.resultDetail.fluencyLabel,
                          value: speechSummary.fluency,
                        },
                        {
                          label: copy.resultDetail.completenessLabel,
                          value: speechSummary.completeness,
                        },
                        {
                          label: copy.resultDetail.pronunciationLabel,
                          value: speechSummary.pronunciation,
                        },
                        ...(speechSummary.prosody !== null
                          ? [
                              {
                                label: copy.resultDetail.prosodyLabel,
                                value: speechSummary.prosody,
                              },
                            ]
                          : []),
                      ].map((metric) => {
                        const metricBarColor =
                          resolveScoreBandTheme(metric.value)?.color ??
                          activityTheme.accentColor;
                        return (
                          <div
                            key={metric.label}
                            className="space-y-2 rounded-lg border border-border/70 bg-card/75 p-3"
                          >
                            <div className="flex items-baseline justify-between gap-2">
                              <span className="text-xs text-muted-foreground">
                                {metric.label}
                              </span>
                              <span className="text-sm font-bold tabular-nums text-foreground">
                                {metric.value ?? '-'}
                              </span>
                            </div>
                            <Progress
                              value={metric.value ?? 0}
                              className="h-1.5 bg-muted"
                              indicatorStyle={{
                                backgroundColor: metricBarColor,
                              }}
                            />
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ) : null}

                <div className="space-y-2.5">
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    {copy.resultDetail.speechSegmentsTitle}
                  </p>
                  <ul className="space-y-2.5">
                    {visibleSpeechSegments.map((speech, index) => (
                      <li
                        key={`${speech.source.kind}-${index}`}
                        className="rounded-lg border border-border/80 bg-card/60 px-3.5 py-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-semibold tabular-nums text-foreground">
                              {copy.resultDetail.speechSegmentLabel(index + 1)}
                            </span>
                            <Badge variant="outline" size="sm">
                              {copy.resultDetail.speechStatusLabels[
                                speech.status
                              ] ?? speech.status}
                            </Badge>
                          </div>
                          <span className="text-xs text-muted-foreground">
                            {speech.locale}
                          </span>
                        </div>
                        {speech.metrics ? (
                          <div className="mt-2.5 grid grid-cols-2 gap-x-4 gap-y-1.5 border-t border-border/60 pt-2.5 text-xs sm:grid-cols-4">
                            <div>
                              <span className="text-muted-foreground">
                                {copy.resultDetail.accuracyLabel}:{' '}
                              </span>
                              <span className="font-semibold tabular-nums text-foreground">
                                {speech.metrics.accuracyScore ?? '-'}
                              </span>
                            </div>
                            <div>
                              <span className="text-muted-foreground">
                                {copy.resultDetail.fluencyLabel}:{' '}
                              </span>
                              <span className="font-semibold tabular-nums text-foreground">
                                {speech.metrics.fluencyScore ?? '-'}
                              </span>
                            </div>
                            <div>
                              <span className="text-muted-foreground">
                                {copy.resultDetail.completenessLabel}:{' '}
                              </span>
                              <span className="font-semibold tabular-nums text-foreground">
                                {speech.metrics.completenessScore ?? '-'}
                              </span>
                            </div>
                            <div>
                              <span className="text-muted-foreground">
                                {copy.resultDetail.pronunciationLabel}:{' '}
                              </span>
                              <span className="font-semibold tabular-nums text-foreground">
                                {speech.metrics.pronunciationScore ?? '-'}
                              </span>
                            </div>
                          </div>
                        ) : null}
                      </li>
                    ))}
                  </ul>

                  {result.speechMetrics.length > 5 ? (
                    <div className="pt-1">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setShowAllSpeech((prev) => !prev)}
                      >
                        {showAllSpeech
                          ? copy.resultDetail.showFewerSegments
                          : copy.resultDetail.showAllSegments(
                              result.speechMetrics.length,
                            )}
                      </Button>
                    </div>
                  ) : null}
                </div>
              </div>
            </CollapsibleResultSection>
          ) : null}

          {result.activityQuestions.length > 0 ? (
            <CollapsibleResultSection
              title={copy.resultDetail.questionsTitle}
              summaryHint={result.activityQuestions.length}
            >
              <ol className="divide-y divide-border">
                {result.activityQuestions.map((item) => (
                  <li
                    key={item.position}
                    className="flex flex-col gap-3 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between sm:gap-6"
                  >
                    <div className="min-w-0 space-y-1">
                      <p className="text-xs font-medium text-muted-foreground">
                        {copy.resultDetail.questionSlotLabel(item.position)}
                      </p>
                      <p className="break-words text-sm font-medium text-foreground">
                        {item.questionText ??
                          copy.resultDetail.questionTextHidden}
                      </p>
                    </div>
                    <StatusBadge
                      status={
                        item.comprehensionResult === 'incorrect'
                          ? 'failed'
                          : item.acceptedSubmissionNo !== null
                            ? 'completed'
                            : 'pending'
                      }
                      label={
                        item.comprehensionResult
                          ? copy.resultDetail.comprehensionLabels[
                              item.comprehensionResult
                            ]
                          : item.acceptedSubmissionNo !== null
                            ? copy.resultDetail.submissionAccepted
                            : undefined
                      }
                      locale={locale}
                      className="self-start sm:self-center"
                    />
                  </li>
                ))}
              </ol>
            </CollapsibleResultSection>
          ) : null}

          {result.vocabItems.length > 0 ? (
            <CollapsibleResultSection
              title={copy.resultDetail.vocabTitle}
              summaryHint={result.vocabItems.length}
            >
              <ol className="divide-y divide-border">
                {result.vocabItems.map((item) => (
                  <li
                    key={item.position}
                    className="flex flex-col gap-3 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between sm:gap-6"
                  >
                    <div className="flex min-w-0 flex-wrap items-center gap-2">
                      <Badge variant="secondary">
                        {copy.resultDetail.vocabTextKindLabels[item.textKind]}
                      </Badge>
                      <span
                        lang="en"
                        className="break-words font-semibold text-foreground"
                      >
                        {item.referenceText}
                      </span>
                    </div>
                    <StatusBadge
                      status={VOCAB_STATUS_BADGE_KIND[item.status]}
                      label={copy.resultDetail.vocabStatusLabels[item.status]}
                      locale={locale}
                      className="self-start sm:self-center"
                    />
                  </li>
                ))}
              </ol>
            </CollapsibleResultSection>
          ) : null}
        </div>

        <aside className="min-w-0 space-y-4 lg:col-span-1">
          <CollapsibleResultSection title={copy.resultDetail.studentCardTitle}>
            <dl className="space-y-3 text-sm">
              <div className="min-w-0 space-y-0.5">
                <dt className="text-xs font-medium text-muted-foreground">
                  {copy.users.columns.name}
                </dt>
                <dd className="break-words font-semibold leading-snug text-foreground">
                  {studentName}
                </dd>
              </div>
              <div className="min-w-0 space-y-0.5 border-t border-border pt-3">
                <dt className="text-xs font-medium text-muted-foreground">
                  Slug
                </dt>
                <dd className="break-all font-mono text-xs leading-relaxed text-muted-foreground">
                  {studentSlug}
                </dd>
              </div>
            </dl>
          </CollapsibleResultSection>

          <Button asChild variant="outline" className="w-full text-foreground">
            <Link href={localeHref(`/admin/users/${studentSlug}`, locale)}>
              {copy.resultDetail.inspectStudentAction}
            </Link>
          </Button>

          <CollapsibleResultSection
            title={copy.resultDetail.sessionOverviewTitle}
          >
            <dl className="space-y-3.5 text-sm">
              <div className="min-w-0 space-y-1">
                <dt className="text-xs font-medium text-muted-foreground">
                  {copy.resultDetail.activityLabel}
                </dt>
                <dd>
                  <ActivityBadge activityType={status.activityType}>
                    {copy.resultDetail.activityNames[status.activityType]}
                  </ActivityBadge>
                </dd>
              </div>

              <div className="min-w-0 space-y-1 border-t border-border pt-3">
                <dt className="text-xs font-medium text-muted-foreground">
                  {copy.resultDetail.interactionLabel}
                </dt>
                <dd>
                  <StatusBadge
                    status={
                      status.interactionStatus === 'created'
                        ? 'pending'
                        : status.interactionStatus
                    }
                    label={
                      status.interactionStatus === 'created'
                        ? locale === 'id'
                          ? 'Dibuat'
                          : 'Created'
                        : undefined
                    }
                    locale={locale}
                  />
                </dd>
              </div>

              <div className="min-w-0 space-y-1 border-t border-border pt-3">
                <dt className="text-xs font-medium text-muted-foreground">
                  {copy.resultDetail.assessmentLabel}
                </dt>
                <dd>
                  <StatusBadge
                    status={assessmentStatusKind(assessmentStatus)}
                    label={
                      assessmentStatus === 'not_applicable'
                        ? copy.common.noScoreRecorded
                        : undefined
                    }
                    locale={locale}
                  />
                </dd>
              </div>

              <div className="min-w-0 space-y-1 border-t border-border pt-3">
                <dt className="text-xs font-medium text-muted-foreground">
                  {copy.resultDetail.feedbackStatusLabel}
                </dt>
                <dd>
                  <StatusBadge
                    status={
                      feedbackStatus === null ||
                      feedbackStatus === 'not_applicable'
                        ? 'unavailable'
                        : feedbackStatus
                    }
                    locale={locale}
                  />
                </dd>
              </div>

              <div className="min-w-0 space-y-1 border-t border-border pt-3">
                <dt className="text-xs font-medium text-muted-foreground">
                  {copy.resultDetail.endReasonLabel}
                </dt>
                <dd className="break-words font-medium text-foreground">
                  {status.endReason
                    ? (copy.resultDetail.endReasons[status.endReason] ??
                      status.endReason)
                    : copy.resultDetail.endReasonPending}
                </dd>
              </div>

              {durationText ? (
                <div className="min-w-0 space-y-1 border-t border-border pt-3">
                  <dt className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                    <Clock className="size-3.5" aria-hidden="true" />
                    <span>{copy.resultDetail.durationLabel}</span>
                  </dt>
                  <dd className="text-sm font-semibold tabular-nums text-foreground">
                    {durationText}
                  </dd>
                </div>
              ) : null}

              <div className="min-w-0 space-y-1 border-t border-border pt-3">
                <dt className="text-xs font-medium text-muted-foreground">
                  {copy.resultDetail.startedAtLabel}
                </dt>
                <dd className="break-words text-xs font-medium tabular-nums text-foreground">
                  {status.startedAt
                    ? formatLocalDateTime(status.startedAt, locale, timeZone)
                    : copy.common.notSet}
                </dd>
              </div>

              <div className="min-w-0 space-y-1 border-t border-border pt-3">
                <dt className="text-xs font-medium text-muted-foreground">
                  {copy.resultDetail.endedAtLabel}
                </dt>
                <dd className="break-words text-xs font-medium tabular-nums text-foreground">
                  {status.endedAt
                    ? formatLocalDateTime(status.endedAt, locale, timeZone)
                    : copy.common.notSet}
                </dd>
              </div>
            </dl>
          </CollapsibleResultSection>

          <details className="group rounded-xl border border-border bg-card/70 px-4 py-3 text-xs">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-2 font-medium text-muted-foreground transition-colors hover:text-foreground">
              <span>{copy.resultDetail.versionsTitle}</span>
              <span className="flex items-center gap-2">
                <span className="font-mono text-[11px] text-muted-foreground/80">
                  v{versions.unitVersion} · v{versions.configurationVersion}
                </span>
                <ChevronDown
                  className="size-4 shrink-0 transition-transform duration-150 group-open:rotate-180"
                  aria-hidden="true"
                />
              </span>
            </summary>

            <dl className="mt-3 space-y-3 border-t border-border pt-3">
              <div className="grid grid-cols-3 gap-2">
                <div className="min-w-0 space-y-0.5">
                  <dt className="text-[11px] text-muted-foreground">
                    {copy.resultDetail.unitVersionLabel}
                  </dt>
                  <dd className="font-semibold tabular-nums text-foreground">
                    v{versions.unitVersion}
                  </dd>
                </div>
                <div className="min-w-0 space-y-0.5">
                  <dt className="text-[11px] text-muted-foreground">
                    {copy.resultDetail.scenarioVersionLabel}
                  </dt>
                  <dd className="font-semibold tabular-nums text-foreground">
                    v{versions.scenarioVersion}
                  </dd>
                </div>
                <div className="min-w-0 space-y-0.5">
                  <dt className="text-[11px] text-muted-foreground">
                    {copy.resultDetail.configVersionLabel}
                  </dt>
                  <dd className="font-semibold tabular-nums text-foreground">
                    v{versions.configurationVersion}
                  </dd>
                </div>
              </div>

              {provenance ? (
                <div className="space-y-0.5 border-t border-border pt-2.5">
                  <dt className="text-[11px] text-muted-foreground">
                    {copy.resultDetail.provenanceLabel}
                  </dt>
                  <dd className="break-words text-[11px] leading-relaxed text-muted-foreground">
                    {splitSyntheticTitle(provenance.rubricLabel)} (v
                    {provenance.rubricVersion}, AI v
                    {provenance.aiConfigurationVersion})
                  </dd>
                </div>
              ) : null}
            </dl>
          </details>
        </aside>
      </div>
    </div>
  );
}
