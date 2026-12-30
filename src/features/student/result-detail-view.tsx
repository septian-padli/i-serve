'use client';

import * as React from 'react';
import Link from 'next/link';
import {
  CalendarClock,
  ChevronDown,
  Clock,
  MessageSquareQuote,
} from 'lucide-react';
import type { ResultDetail } from '@/contracts/dto';
import { localeHref } from '@/features/application/locale';
import { useProtectedSession } from '@/features/application/protected-dashboard';
import { splitSyntheticTitle } from '@/features/dashboard/dashboard-shared';
import { ApiProblemError, m03Client } from '@/features/conversation/api-client';
import { cn } from '@/lib/ui/cn';
import {
  EmptyState,
  ErrorState,
  LoadingState,
  PageHeader,
  StatusBadge,
  type StatusBadgeKind,
} from '@/components/patterns';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { ActivityBadge } from '@/components/patterns/activity-badge';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import {
  ACTIVITY_VISUAL_THEME,
  CollapsibleResultSection,
  RubricRadarChart,
  ScoreRadialRing,
} from '@/components/patterns/result-detail-visuals';
import {
  analyzeRubricHighlights,
  describeWithheldReason,
  formatResultScore,
  formatSessionDuration,
  resolveRubricScaleMax,
  resolveScoreBandTheme,
  summarizeSpeechMetrics,
} from '@/components/patterns/result-detail-helpers';
import { getStudentUiCopy } from './student-copy';
import {
  activityHref,
  assessmentStatusBadgeKind,
  formatStudentDateTime,
  interactionStatusBadgeKind,
} from './student-helpers';
import { useQueryClient } from '@tanstack/react-query';
import { fetchAccessSnapshot } from '@/lib/query/access-client';
import { useAccessValidationContext } from '@/lib/query/access-validation-context';
import {
  SESSION_INVALIDATED_EVENT,
  isSessionInvalidatingFailure,
} from '@/lib/query/cache-security';
import { subscribeAssessmentPolling } from '@/lib/query/assessment-polling';
import { resolveResultRefreshAction } from './result-refresh-policy';
import { notifyStudentSessionMutation } from './student-cache';
import {
  clearResultSummary,
  isFinalizedResultCacheable,
  readValidatedResultSummary,
  resultSummaryAccessRequest,
  writeValidatedResultSummary,
  type SafeFinalizedResultSummary,
} from './result-summary-cache';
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

export function ResultDetailView({
  sessionSlug,
  initialDetail,
}: {
  sessionSlug: string;
  initialDetail?: ResultDetail | null;
}) {
  const timeZone = useTimeZone();
  const { locale, profile } = useProtectedSession();
  const copy = getStudentUiCopy(locale);
  const queryClient = useQueryClient();

  const allowInitial = typeof window === 'undefined';
  const [renderedSlug, setRenderedSlug] = React.useState(sessionSlug);
  const [detail, setDetail] = React.useState<ResultDetail | null>(
    allowInitial ? (initialDetail ?? null) : null,
  );
  const [loadState, setLoadState] = React.useState<
    'loading' | 'ready' | 'not_found' | 'error'
  >(
    !allowInitial
      ? 'loading'
      : initialDetail === undefined
        ? 'loading'
        : initialDetail === null
          ? 'not_found'
          : 'ready',
  );
  const [cachedSummary, setCachedSummary] =
    React.useState<SafeFinalizedResultSummary | null>(null);
  const [showAllSpeech, setShowAllSpeech] = React.useState(false);
  const [reloadNonce, setReloadNonce] = React.useState(0);
  const accessContext = useAccessValidationContext(reloadNonce);
  const loadGenerationRef = React.useRef(0);
  const pollStopRef = React.useRef<(() => void) | null>(null);
  const terminalAbortRef = React.useRef<AbortController | null>(null);

  const cancelActiveWork = React.useCallback(() => {
    loadGenerationRef.current += 1;
    pollStopRef.current?.();
    pollStopRef.current = null;
    terminalAbortRef.current?.abort();
    terminalAbortRef.current = null;
  }, []);

  // Synchronous state reset on the session slug boundary prevents a stale
  // detail from rendering while session B loads and invalidates delayed A work.
  if (renderedSlug !== sessionSlug) {
    setRenderedSlug(sessionSlug);
    setLoadState(
      allowInitial
        ? initialDetail === undefined
          ? 'loading'
          : initialDetail === null
            ? 'not_found'
            : 'ready'
        : 'loading',
    );
    setDetail(allowInitial ? (initialDetail ?? null) : null);
    setCachedSummary(null);
  }

  React.useLayoutEffect(
    () => cancelActiveWork,
    [sessionSlug, cancelActiveWork],
  );

  // Keep only an allowlisted finalized summary in the shared cache; every
  // other terminal (or non-terminal) shape clears any earlier copy.
  React.useEffect(() => {
    if (!detail) return;
    if (!isFinalizedResultCacheable(detail)) {
      clearResultSummary(queryClient, profile.slug, sessionSlug);
      return;
    }
    let cancelled = false;
    const request = resultSummaryAccessRequest(sessionSlug);
    void fetchAccessSnapshot(request, { context: accessContext })
      .then((snapshot) => {
        if (cancelled) return;
        writeValidatedResultSummary(
          queryClient,
          profile.slug,
          sessionSlug,
          detail,
          snapshot,
          Date.now(),
        );
      })
      .catch(() => {
        // Offline: keep nothing new; a revisit revalidates before display.
      });
    return () => {
      cancelled = true;
    };
  }, [detail, queryClient, profile.slug, sessionSlug, accessContext]);

  React.useEffect(() => {
    const generation = loadGenerationRef.current;
    const isCurrent = () =>
      !cancelled && generation === loadGenerationRef.current;
    let cancelled = false;
    const terminalAbort = new AbortController();
    terminalAbortRef.current = terminalAbort;
    const onInvalidated = () => terminalAbort.abort();
    if (typeof window !== 'undefined') {
      window.addEventListener(SESSION_INVALIDATED_EVENT, onInvalidated);
    }

    const stopPolling = () => {
      pollStopRef.current?.();
      pollStopRef.current = null;
    };

    async function refreshTerminalResult() {
      if (!isCurrent()) return;
      try {
        const updated = await m03Client.getResult(sessionSlug, {
          signal: terminalAbort.signal,
        });
        if (isCurrent()) setDetail(updated);
      } catch {
        // Keep the last validated result when the terminal refresh fails.
      }
    }

    async function load() {
      // A supplied initialDetail is a render placeholder, never authority:
      // the same fresh access gate runs before anything is kept on screen.
      setLoadState((prev) => (prev === 'ready' ? 'ready' : 'loading'));
      try {
        const request = resultSummaryAccessRequest(sessionSlug);
        const snapshot = await fetchAccessSnapshot(request, {
          context: accessContext,
        });
        if (!isCurrent()) return;
        if (
          snapshot.scope.profileSlug !== profile.slug ||
          snapshot.scope.role !== 'student'
        ) {
          clearResultSummary(queryClient, profile.slug, sessionSlug);
          setDetail(null);
          setLoadState('error');
          void queryClient.cancelQueries();
          queryClient.clear();
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent(SESSION_INVALIDATED_EVENT));
          }
          return;
        }
        const access = snapshot.results.find(
          (entry) => entry.sessionSlug === sessionSlug,
        );
        if (access?.available !== true) {
          clearResultSummary(queryClient, profile.slug, sessionSlug);
          setCachedSummary(null);
          setDetail(null);
          setLoadState('not_found');
          return;
        }
        setCachedSummary(
          readValidatedResultSummary(
            queryClient,
            profile.slug,
            sessionSlug,
            snapshot,
            Date.now(),
          ),
        );
        const loadAbort = new AbortController();
        terminalAbortRef.current = loadAbort;
        const onLoadInvalidated = () => loadAbort.abort();
        if (typeof window !== 'undefined') {
          window.addEventListener(SESSION_INVALIDATED_EVENT, onLoadInvalidated);
        }
        let fetched;
        try {
          fetched = await m03Client.getResult(sessionSlug, {
            signal: loadAbort.signal,
          });
        } finally {
          if (typeof window !== 'undefined') {
            window.removeEventListener(
              SESSION_INVALIDATED_EVENT,
              onLoadInvalidated,
            );
          }
        }
        if (!isCurrent()) return;
        if (terminalAbortRef.current === loadAbort) {
          terminalAbortRef.current = terminalAbort;
        }
        setDetail(fetched);
        setLoadState('ready');

        // The polling controller stops itself on terminal status and
        // pollAfterMs: null. Only the initial pending detail subscribes.
        const refreshAction = resolveResultRefreshAction({
          detail: fetched,
          loadState: 'ready',
        });
        const isPending =
          refreshAction.kind === 'poll' &&
          fetched.session.status.interactionStatus === 'finished' &&
          (fetched.session.status.assessmentStatus === null ||
            fetched.session.status.assessmentStatus === 'pending' ||
            fetched.session.status.assessmentStatus === 'processing' ||
            fetched.session.status.feedbackStatus === 'pending' ||
            fetched.session.status.feedbackStatus === 'processing');
        if (isPending && refreshAction.kind === 'poll' && isCurrent()) {
          stopPolling();
          const unsubscribe = subscribeAssessmentPolling({
            scope: { profileSlug: profile.slug, role: 'student' },
            sessionSlug,
            initialDelayMs: refreshAction.initialDelayMs,
            fetchStatus: (signal) =>
              m03Client.getSessionStatus(sessionSlug, { signal }),
            onTerminal: () => {
              if (!isCurrent()) return;
              stopPolling();
              notifyStudentSessionMutation(
                queryClient,
                profile.slug,
                sessionSlug,
              );
              void refreshTerminalResult();
            },
          });
          pollStopRef.current = unsubscribe;
          if (!isCurrent()) unsubscribe();
        } else {
          stopPolling();
        }
      } catch (err) {
        if (!isCurrent()) return;
        if (isSessionInvalidatingFailure(err)) {
          clearResultSummary(queryClient, profile.slug, sessionSlug);
          setDetail(null);
          setLoadState('error');
          void queryClient.cancelQueries();
          queryClient.clear();
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent(SESSION_INVALIDATED_EVENT));
          }
        } else if (
          err instanceof ApiProblemError &&
          (err.status === 404 || err.status === 400)
        ) {
          clearResultSummary(queryClient, profile.slug, sessionSlug);
          setDetail(null);
          setLoadState('not_found');
        } else {
          setDetail(null);
          setLoadState('error');
        }
      }
    }

    void load();
    return () => {
      cancelled = true;
      stopPolling();
      terminalAbort.abort();
      if (terminalAbortRef.current === terminalAbort) {
        terminalAbortRef.current = null;
      }
      if (typeof window !== 'undefined') {
        window.removeEventListener(SESSION_INVALIDATED_EVENT, onInvalidated);
      }
    };
  }, [
    sessionSlug,
    reloadNonce,
    initialDetail,
    profile.slug,
    queryClient,
    accessContext,
  ]);

  if (loadState === 'loading') {
    return (
      <div className="space-y-6">
        <PageHeader
          title={
            cachedSummary?.sessionSlug === sessionSlug
              ? cachedSummary.scenarioTitle
              : copy.resultDetail.titleFallback
          }
          breadcrumbs={[
            { label: copy.nav.home, href: localeHref('/app', locale) },
            {
              label: copy.nav.history,
              href: localeHref('/app/history', locale),
            },
            { label: sessionSlug },
          ]}
          backLink={{
            label: copy.common.backToHistory,
            href: localeHref('/app/history', locale),
          }}
        />
        <LoadingState label={copy.learning.loadingLabel} />
        <p role="status" aria-live="polite" className="sr-only">
          {copy.learning.loadingLabel}
        </p>
      </div>
    );
  }

  if (loadState === 'error') {
    return (
      <div className="space-y-6">
        <PageHeader
          title={copy.resultDetail.titleFallback}
          breadcrumbs={[
            { label: copy.nav.home, href: localeHref('/app', locale) },
            {
              label: copy.nav.history,
              href: localeHref('/app/history', locale),
            },
            { label: sessionSlug },
          ]}
          backLink={{
            label: copy.common.backToHistory,
            href: localeHref('/app/history', locale),
          }}
        />
        <ErrorState
          title={copy.learning.errorTitle}
          description={copy.learning.errorDescription}
          onRetry={() => setReloadNonce((n) => n + 1)}
          locale={locale}
        />
      </div>
    );
  }

  if (loadState === 'not_found' || !detail) {
    return (
      <div className="space-y-6">
        <PageHeader
          title={copy.resultDetail.notFoundTitle}
          breadcrumbs={[
            { label: copy.nav.home, href: localeHref('/app', locale) },
            {
              label: copy.nav.history,
              href: localeHref('/app/history', locale),
            },
            { label: copy.common.notFoundTitle },
          ]}
          backLink={{
            label: copy.common.backToHistory,
            href: localeHref('/app/history', locale),
          }}
        />
        <EmptyState
          title={copy.resultDetail.notFoundTitle}
          description={copy.resultDetail.notFoundDescription}
          action={
            <Button asChild size="sm">
              <Link href={localeHref('/app/history', locale)}>
                {copy.common.backToHistory}
              </Link>
            </Button>
          }
        />
      </div>
    );
  }

  const summary = detail.session;
  const assessment = detail.assessment;

  const assessmentStatus =
    assessment?.status ?? summary.status.assessmentStatus;
  const scoreValue =
    assessmentStatus === 'completed'
      ? (assessment?.finalScore ?? summary.finalScore)
      : null;
  const isNumericZero =
    scoreValue !== null && scoreValue.trim() !== '' && Number(scoreValue) === 0;

  const isCancelled = summary.status.interactionStatus === 'cancelled';
  const isNotApplicable = assessmentStatus === 'not_applicable';
  const isFailed =
    assessmentStatus === 'failed' ||
    summary.status.interactionStatus === 'failed';
  const isWithheld = assessmentStatus === 'withheld';
  const hasComprehensionResults = detail.activityQuestions.some(
    (slot) => slot.comprehensionResult !== null,
  );
  const isPendingAssessment =
    assessmentStatus === 'pending' || assessmentStatus === 'processing';
  const isUnfinished =
    !isCancelled &&
    !isNotApplicable &&
    !isFailed &&
    !isWithheld &&
    !isPendingAssessment &&
    (summary.status.interactionStatus === 'created' ||
      summary.status.interactionStatus === 'active' ||
      summary.status.interactionStatus === 'interrupted');

  const hasSecondaryMetrics = Boolean(
    scoreValue !== null || assessment?.weightedMean || assessment?.cefrLevel,
  );
  const hasAssessmentDetails =
    assessmentStatus === 'completed' ||
    assessmentStatus === 'withheld' ||
    Boolean(assessment?.feedback) ||
    Boolean(assessment && assessment.dimensions.length > 0);
  const practiceHref = localeHref(
    activityHref(
      summary.unitSlug,
      summary.scenarioSlug,
      summary.status.activityType,
    ),
    locale,
  );
  const cleanUnitTitle = splitSyntheticTitle(summary.unitTitle);
  const activityTheme = ACTIVITY_VISUAL_THEME[summary.status.activityType];
  const formattedScore = formatResultScore(scoreValue);
  const numericScore =
    scoreValue !== null &&
    scoreValue.trim() !== '' &&
    Number.isFinite(Number(scoreValue))
      ? Number(scoreValue)
      : null;
  const formattedMean = formatResultScore(assessment?.weightedMean ?? null);
  const durationText = formatSessionDuration(
    summary.status.startedAt,
    summary.status.endedAt,
    locale,
  );
  const rubricDimensions = assessment?.dimensions ?? [];
  const rubricScaleMax = resolveRubricScaleMax(rubricDimensions, assessment);
  const rubricHighlights = analyzeRubricHighlights(rubricDimensions);
  const speechSummary = summarizeSpeechMetrics(detail.speechMetrics);
  const visibleSpeechSegments = showAllSpeech
    ? detail.speechMetrics
    : detail.speechMetrics.slice(0, 5);
  const unitHref = localeHref(`/app/learning/${summary.unitSlug}`, locale);
  const useInteractionStatus = isCancelled || isUnfinished || !assessmentStatus;
  const sessionStatusLabel = useInteractionStatus
    ? copy.resultDetail.interactionLabel
    : copy.resultDetail.assessmentLabel;
  const sessionStatusBadge = useInteractionStatus ? (
    <StatusBadge
      status={interactionStatusBadgeKind(summary.status.interactionStatus)}
      label={copy.common.interactionStatuses[summary.status.interactionStatus]}
      locale={locale}
    />
  ) : (
    <StatusBadge
      status={assessmentStatusBadgeKind(assessmentStatus)}
      label={copy.common.assessmentStatuses[assessmentStatus]}
      locale={locale}
    />
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title={splitSyntheticTitle(summary.scenarioTitle)}
        description={
          <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
            <Link
              href={unitHref}
              title={copy.resultDetail.openUnitAction}
              className="font-medium text-foreground/85 underline-offset-4 transition-colors hover:text-foreground hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              {cleanUnitTitle}
            </Link>
            <span aria-hidden="true">·</span>
            <span>
              {copy.common.activityNames[summary.status.activityType]}
            </span>
          </span>
        }
        breadcrumbs={[
          { label: copy.nav.home, href: localeHref('/app', locale) },
          { label: copy.nav.history, href: localeHref('/app/history', locale) },
          { label: copy.resultDetail.contextTitle },
        ]}
        backLink={{
          label: copy.common.backToHistory,
          href: localeHref('/app/history', locale),
        }}
      />

      <div className="grid gap-4 lg:grid-cols-3 lg:items-start lg:gap-6">
        <div className="space-y-4 lg:col-span-2 lg:space-y-6">
          <CollapsibleResultSection
            title={copy.resultDetail.assessmentTitle}
            defaultMobileOpen
            cardStyle={activityTheme.heroGlowStyle}
            badge={
              <ActivityBadge activityType={summary.status.activityType}>
                {copy.common.activityNames[summary.status.activityType]}
              </ActivityBadge>
            }
          >
            <div className="space-y-5">
              {isCancelled ? (
                <Alert
                  variant="warning"
                  title={copy.resultDetail.assessmentLabel}
                >
                  <p>{copy.resultDetail.cancelledNotice}</p>
                </Alert>
              ) : null}
              {isNotApplicable ? (
                <Alert
                  variant="warning"
                  title={copy.resultDetail.assessmentLabel}
                >
                  <p>{copy.resultDetail.notApplicableNotice}</p>
                </Alert>
              ) : null}

              {isFailed ? (
                <Alert
                  variant="destructive"
                  title={copy.resultDetail.assessmentLabel}
                >
                  <p>{copy.resultDetail.failedNotice}</p>
                  <p>{copy.resultDetail.failedNextStep}</p>
                </Alert>
              ) : null}

              {isWithheld
                ? (() => {
                    const withheldInfo = describeWithheldReason(
                      {
                        activityType: summary.status.activityType,
                        endReason: summary.status.endReason,
                        hasComprehensionResults,
                        dimensions: rubricDimensions,
                        speechMetrics: detail.speechMetrics,
                        vocabItems: detail.vocabItems,
                      },
                      locale,
                    );
                    return (
                      <Alert variant="warning" title={withheldInfo.title}>
                        <p className="font-medium">{withheldInfo.summary}</p>
                        <p className="mt-1 text-muted-foreground">
                          {withheldInfo.detail}
                        </p>
                        <p className="mt-1.5 text-xs text-muted-foreground">
                          {hasComprehensionResults
                            ? copy.resultDetail.mixedAnswerNotice
                            : copy.resultDetail.withheldNotice}
                        </p>
                      </Alert>
                    );
                  })()
                : null}

              {isPendingAssessment ? (
                <Alert variant="info" title={copy.resultDetail.assessmentLabel}>
                  <p>{copy.resultDetail.pendingNotice}</p>
                </Alert>
              ) : null}

              {isUnfinished ? (
                <Alert variant="info" title={copy.resultDetail.assessmentLabel}>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <p className="min-w-0 flex-1">
                      {summary.status.interactionStatus === 'active'
                        ? copy.resultDetail.inProgressNotice
                        : copy.resultDetail.createdNotice}
                    </p>
                    <Button asChild variant="outline" size="sm">
                      <Link href={practiceHref}>
                        {copy.resultDetail.continuePracticeAction}
                      </Link>
                    </Button>
                  </div>
                </Alert>
              ) : null}

              {hasSecondaryMetrics ? (
                <div className="space-y-3">
                  <div className="flex flex-col items-center gap-5 rounded-[var(--radius-card)] border border-border/80 bg-card/65 p-4 sm:flex-row sm:items-center sm:gap-6 sm:p-5">
                    <ScoreRadialRing
                      scoreText={formattedScore}
                      numericScore={numericScore}
                      scaleSuffix={copy.resultDetail.scoreScaleSuffix}
                      label={copy.resultDetail.scoreLabel}
                      accentColor={activityTheme.accentColor}
                      emptyLabel={copy.common.noScore}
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

                  {isNumericZero ? (
                    <p className="text-xs leading-relaxed text-muted-foreground">
                      {copy.resultDetail.zeroScoreNote}
                    </p>
                  ) : null}
                  {assessmentStatus === 'completed' &&
                  hasComprehensionResults ? (
                    <p className="text-xs leading-relaxed text-muted-foreground">
                      {copy.resultDetail.comprehensionSeparateNote}
                    </p>
                  ) : null}
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="flex flex-col items-center justify-center rounded-[var(--radius-card)] border border-border/80 bg-card/65 p-4 sm:flex-row sm:justify-start sm:gap-6">
                    <ScoreRadialRing
                      scoreText={null}
                      numericScore={null}
                      scaleSuffix={copy.resultDetail.scoreScaleSuffix}
                      label={copy.resultDetail.scoreLabel}
                      accentColor={activityTheme.accentColor}
                      emptyLabel={copy.common.noScore}
                    />
                    {!hasAssessmentDetails ? (
                      <p className="mt-3 max-w-prose text-center text-xs leading-relaxed text-muted-foreground sm:mt-0 sm:text-left">
                        {copy.resultDetail.assessmentUnavailableHint}
                      </p>
                    ) : null}
                  </div>
                </div>
              )}

              {hasAssessmentDetails ? (
                <div
                  className="rounded-[var(--radius-card)] border border-border/80 border-l-2 bg-muted/30 p-4"
                  style={{ borderLeftColor: activityTheme.accentColor }}
                >
                  <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    <MessageSquareQuote
                      className={cn('size-3.5', activityTheme.inkTextClass)}
                      aria-hidden="true"
                    />
                    <span>{copy.resultDetail.feedbackTitle}</span>
                  </div>
                  {assessment?.feedback ? (
                    <p className="mt-2 max-w-prose break-words text-sm leading-relaxed text-foreground">
                      {assessment.feedback}
                    </p>
                  ) : (
                    <p className="mt-2 max-w-prose text-sm leading-relaxed text-muted-foreground">
                      {copy.resultDetail.feedbackUnavailable}
                    </p>
                  )}
                </div>
              ) : null}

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
                    {formatStudentDateTime(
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
                                ? copy.common.assessmentStatuses.not_applicable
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
                          : dimension.evidenceStatus === 'not_applicable'
                            ? copy.common.assessmentStatuses.not_applicable
                            : copy.resultDetail.unresolvedMetric;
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

          {detail.speechMetrics.length > 0 ? (
            <CollapsibleResultSection
              title={copy.resultDetail.speechEvidenceTitle}
              summaryHint={detail.speechMetrics.length}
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
                    {visibleSpeechSegments.map((speech, idx) => (
                      <li
                        key={`${speech.source.kind}-${idx}`}
                        className="rounded-lg border border-border/80 bg-card/60 px-3.5 py-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-semibold tabular-nums text-foreground">
                              {copy.resultDetail.speechSegmentLabel(idx + 1)}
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

                  {detail.speechMetrics.length > 5 ? (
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
                              detail.speechMetrics.length,
                            )}
                      </Button>
                    </div>
                  ) : null}
                </div>
              </div>
            </CollapsibleResultSection>
          ) : null}

          {detail.activityQuestions.length > 0 ? (
            <CollapsibleResultSection
              title={copy.resultDetail.questionsTitle}
              summaryHint={detail.activityQuestions.length}
            >
              <ol className="divide-y divide-border">
                {detail.activityQuestions.map((slot) => (
                  <li
                    key={slot.position}
                    className="flex flex-col gap-3 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between sm:gap-6"
                  >
                    <div className="min-w-0 space-y-1">
                      <p className="text-xs font-medium text-muted-foreground">
                        {copy.resultDetail.questionSlotLabel(slot.position)}
                      </p>
                      <p className="break-words text-sm font-medium text-foreground">
                        {slot.questionText ??
                          copy.resultDetail.questionTextHidden}
                      </p>
                    </div>
                    <StatusBadge
                      status={
                        slot.comprehensionResult === 'incorrect'
                          ? 'failed'
                          : slot.acceptedSubmissionNo !== null
                            ? 'completed'
                            : 'pending'
                      }
                      label={
                        slot.comprehensionResult
                          ? copy.resultDetail.comprehensionLabels[
                              slot.comprehensionResult
                            ]
                          : slot.acceptedSubmissionNo !== null
                            ? copy.resultDetail.submissionAccepted
                            : copy.common.assessmentStatuses.pending
                      }
                      locale={locale}
                      className="self-start sm:self-center"
                    />
                  </li>
                ))}
              </ol>
            </CollapsibleResultSection>
          ) : null}

          {detail.vocabItems.length > 0 ? (
            <CollapsibleResultSection
              title={copy.resultDetail.vocabTitle}
              summaryHint={detail.vocabItems.length}
            >
              <ol className="divide-y divide-border">
                {detail.vocabItems.map((item) => (
                  <li
                    key={item.position}
                    className="flex flex-col gap-3 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between sm:gap-6"
                  >
                    <div className="flex min-w-0 flex-wrap items-center gap-2">
                      <Badge variant="secondary">
                        {copy.vocab.textKindLabels[item.textKind]}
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

        <aside className="space-y-4 lg:col-span-1">
          <CollapsibleResultSection title={copy.resultDetail.contextTitle}>
            <dl className="space-y-3.5 text-sm">
              <div className="min-w-0 space-y-1">
                <dt className="text-xs font-medium text-muted-foreground">
                  {sessionStatusLabel}
                </dt>
                <dd>{sessionStatusBadge}</dd>
              </div>
              <div className="min-w-0 space-y-1 border-t border-border pt-3">
                <dt className="text-xs font-medium text-muted-foreground">
                  {copy.resultDetail.activityLabel}
                </dt>
                <dd>
                  <ActivityBadge activityType={summary.status.activityType}>
                    {copy.common.activityNames[summary.status.activityType]}
                  </ActivityBadge>
                </dd>
              </div>
              <div className="min-w-0 space-y-1 border-t border-border pt-3">
                <dt className="text-xs font-medium text-muted-foreground">
                  {copy.resultDetail.endReasonLabel}
                </dt>
                <dd className="break-words font-medium text-foreground">
                  {summary.status.endReason
                    ? copy.common.endReasons[summary.status.endReason]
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
                  {summary.status.startedAt
                    ? formatStudentDateTime(
                        summary.status.startedAt,
                        locale,
                        timeZone,
                      )
                    : '-'}
                </dd>
              </div>
              <div className="min-w-0 space-y-1 border-t border-border pt-3">
                <dt className="text-xs font-medium text-muted-foreground">
                  {copy.resultDetail.endedAtLabel}
                </dt>
                <dd className="break-words text-xs font-medium tabular-nums text-foreground">
                  {summary.status.endedAt
                    ? formatStudentDateTime(
                        summary.status.endedAt,
                        locale,
                        timeZone,
                      )
                    : '-'}
                </dd>
              </div>
            </dl>
          </CollapsibleResultSection>

          <Button asChild variant="outline" className="w-full text-foreground">
            <Link href={practiceHref}>
              {isUnfinished
                ? copy.resultDetail.continuePracticeAction
                : copy.conversation.summary.practiceAgainAction}
            </Link>
          </Button>

          <details className="group rounded-xl border border-border bg-card/70 px-4 py-3 text-xs">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-2 font-medium text-muted-foreground transition-colors hover:text-foreground">
              <span>{copy.resultDetail.versionsTitle}</span>
              <span className="flex items-center gap-2">
                <span className="font-mono text-[11px] text-muted-foreground/80">
                  v{detail.versions.unitVersion} · v
                  {detail.versions.configurationVersion}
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
                    v{detail.versions.unitVersion}
                  </dd>
                </div>
                <div className="min-w-0 space-y-0.5">
                  <dt className="text-[11px] text-muted-foreground">
                    {copy.resultDetail.scenarioVersionLabel}
                  </dt>
                  <dd className="font-semibold tabular-nums text-foreground">
                    v{detail.versions.scenarioVersion}
                  </dd>
                </div>
                <div className="min-w-0 space-y-0.5">
                  <dt className="text-[11px] text-muted-foreground">
                    {copy.resultDetail.configVersionLabel}
                  </dt>
                  <dd className="font-semibold tabular-nums text-foreground">
                    v{detail.versions.configurationVersion}
                  </dd>
                </div>
              </div>
              {detail.provenance ? (
                <div className="space-y-0.5 border-t border-border pt-2.5">
                  <dt className="text-[11px] text-muted-foreground">
                    {copy.resultDetail.provenanceLabel}
                  </dt>
                  <dd className="break-words text-[11px] leading-relaxed text-muted-foreground">
                    {splitSyntheticTitle(detail.provenance.rubricLabel)} (v
                    {detail.provenance.rubricVersion}, AI v
                    {detail.provenance.aiConfigurationVersion})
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
