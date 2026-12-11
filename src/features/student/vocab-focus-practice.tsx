'use client';

import { cn } from '@/lib/ui/cn';
import { cardVariants } from '@/components/ui/card';
import { Heading } from '@/components/ui/typography';
import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Mic,
  PhoneOff,
  Play,
  Radio,
  Square,
  Volume2,
} from 'lucide-react';
import type {
  ScenarioPublic,
  SessionStatus,
  UnitPublic,
  VocabAttempt,
  VocabSession,
} from '@/contracts/dto';
import { localeHref } from '@/features/application/locale';
import { useProtectedSession } from '@/features/application/protected-dashboard';
import {
  ApiProblemError,
  m02Client,
} from '@/features/learning-content/api-client';
import {
  BrowserAudioRecorder,
  createSyntheticWavBlob,
  m05Client,
} from '@/features/vocab-focus/api-client';
import {
  ConfirmDialog,
  ErrorState,
  LoadingState,
  PracticeFrame,
  SectionCard,
  type PracticeVoiceState,
} from '@/components/patterns';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { PracticeUnavailableState } from './practice-unavailable-state';
import { getStudentUiCopy } from './student-copy';

type VocabPhase =
  | 'ready'
  | 'active'
  | 'finishing'
  | 'assessment-pending'
  | 'completed'
  | 'cancelled';

const TERMINAL_ITEM_STATUSES = new Set([
  'passed',
  'exhausted',
  'failed',
  'skipped',
]);

export function VocabFocusPractice({
  unitSlug,
  scenarioSlug,
  initialUnit,
  initialScenario,
}: {
  unitSlug: string;
  scenarioSlug: string;
  initialUnit?: UnitPublic | null;
  initialScenario?: ScenarioPublic | null;
}) {
  const router = useRouter();
  const { locale } = useProtectedSession();
  const copy = getStudentUiCopy(locale);
  const routePath = `/app/learning/${unitSlug}/${scenarioSlug}/vocab-focus`;

  const [publicUnit, setPublicUnit] = React.useState<UnitPublic | null>(
    initialUnit ?? null,
  );
  const [publicScenario, setPublicScenario] =
    React.useState<ScenarioPublic | null>(initialScenario ?? null);
  const [loadState, setLoadState] = React.useState<
    'loading' | 'ready' | 'not_found' | 'error'
  >(
    initialUnit !== undefined && initialScenario !== undefined
      ? initialUnit && initialScenario
        ? 'ready'
        : 'not_found'
      : 'loading',
  );
  const [reloadNonce, setReloadNonce] = React.useState(0);

  const [phase, setPhase] = React.useState<VocabPhase>('ready');
  const [sessionData, setSessionData] = React.useState<VocabSession | null>(
    null,
  );
  const [sessionStatus, setSessionStatus] =
    React.useState<SessionStatus | null>(null);
  const [activePosition, setActivePosition] = React.useState<number>(1);
  const [lastAttemptByPosition, setLastAttemptByPosition] = React.useState<
    Record<number, VocabAttempt>
  >({});
  const [audioUrl, setAudioUrl] = React.useState<string | null>(null);
  const [isRecording, setIsRecording] = React.useState(false);
  const [isBusy, setIsBusy] = React.useState(false);
  const [actionError, setActionError] = React.useState<string | null>(null);
  const [micNote, setMicNote] = React.useState<string | null>(null);
  const [cancelDialogOpen, setCancelDialogOpen] = React.useState(false);

  const etagRef = React.useRef<string | null>(null);
  const recorderRef = React.useRef<BrowserAudioRecorder | null>(null);
  const audioRef = React.useRef<HTMLAudioElement | null>(null);
  const pollTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const pollRunRef = React.useRef(0);

  const clearPollTimer = React.useCallback(() => {
    pollRunRef.current += 1;
    if (pollTimerRef.current !== null) {
      clearTimeout(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }, []);

  React.useEffect(() => {
    if (initialUnit !== undefined && initialScenario !== undefined) {
      return;
    }

    let cancelled = false;
    async function loadContent() {
      setLoadState('loading');
      try {
        const [unitData, scenarioData] = await Promise.all([
          m02Client.getPublicUnit(unitSlug),
          m02Client.getPublicScenario(unitSlug, scenarioSlug),
        ]);
        if (cancelled) return;
        setPublicUnit(unitData);
        setPublicScenario(scenarioData);
        setLoadState('ready');
      } catch (err) {
        if (cancelled) return;
        if (
          err instanceof ApiProblemError &&
          (err.status === 404 || err.status === 400)
        ) {
          setPublicUnit(null);
          setPublicScenario(null);
          setLoadState('not_found');
        } else {
          setLoadState('error');
        }
      }
    }

    void loadContent();
    return () => {
      cancelled = true;
    };
  }, [unitSlug, scenarioSlug, initialUnit, initialScenario, reloadNonce]);

  React.useEffect(() => {
    return () => {
      clearPollTimer();
      recorderRef.current?.cleanup();
    };
  }, [clearPollTimer]);

  if (loadState === 'loading') {
    return (
      <PracticeFrame
        title={copy.vocab.title}
        locale={locale}
        localeHrefBuilder={(next) => localeHref(routePath, next)}
        onExit={() =>
          router.push(localeHref(`/app/learning/${unitSlug}`, locale))
        }
        confirmExit={false}
        layout="centered"
        voiceState={{
          status: 'processing',
          label: copy.vocab.title,
          detail: copy.learning.loadingLabel,
        }}
      >
        <LoadingState label={copy.learning.loadingLabel} />
      </PracticeFrame>
    );
  }

  if (loadState === 'error') {
    return (
      <PracticeFrame
        title={copy.vocab.title}
        locale={locale}
        localeHrefBuilder={(next) => localeHref(routePath, next)}
        onExit={() =>
          router.push(localeHref(`/app/learning/${unitSlug}`, locale))
        }
        confirmExit={false}
        layout="centered"
        voiceState={{
          status: 'error',
          label: copy.learning.errorTitle,
          detail: copy.learning.errorDescription,
        }}
      >
        <ErrorState
          title={copy.learning.errorTitle}
          description={copy.learning.errorDescription}
          onRetry={() => setReloadNonce((n) => n + 1)}
        />
      </PracticeFrame>
    );
  }

  if (loadState === 'not_found' || !publicUnit || !publicScenario) {
    return (
      <PracticeUnavailableState
        title={copy.vocab.title}
        unitSlug={unitSlug}
        hasPublishedUnit={Boolean(publicUnit)}
        reason={copy.practice.unavailableScenario}
        locale={locale}
        localePath={routePath}
      />
    );
  }

  const availability = publicScenario.activities.find(
    (entry) => entry.activityType === 'vocab_focus',
  );
  if (!availability?.available) {
    return (
      <PracticeUnavailableState
        title={publicScenario.title}
        unitSlug={unitSlug}
        hasPublishedUnit
        reason={copy.practice.unavailableActivity}
        locale={locale}
        localePath={routePath}
      />
    );
  }

  const items = sessionData?.progress.items ?? [];
  const targetCount =
    sessionData?.progress.targetItemCount ?? Math.max(1, items.length);
  const currentItem =
    items.find((item) => item.position === activePosition) ?? items[0] ?? null;
  const resolvedCount = items.filter((item) =>
    TERMINAL_ITEM_STATUSES.has(item.status),
  ).length;
  const allResolved = items.length > 0 && resolvedCount === items.length;
  const currentAttempt = currentItem
    ? (lastAttemptByPosition[currentItem.position] ?? null)
    : null;
  const sessionSlug = sessionData?.summary.status.sessionSlug ?? null;

  const voiceState: PracticeVoiceState = (() => {
    switch (phase) {
      case 'ready':
        return {
          status: 'ready',
          label: copy.vocab.title,
          detail: copy.vocab.policyNoticeBody,
        };
      case 'active':
        return {
          status: isRecording
            ? 'listening'
            : currentItem && TERMINAL_ITEM_STATUSES.has(currentItem.status)
              ? 'finished'
              : currentItem?.status === 'in_progress'
                ? 'interrupted'
                : 'ready',
          label: currentItem
            ? copy.vocab.itemHeading(currentItem.position, items.length)
            : copy.vocab.title,
          detail: copy.vocab.attemptCounter(currentItem?.academicAttempts ?? 0),
        };
      case 'finishing':
      case 'assessment-pending':
        return {
          status: 'processing',
          label: copy.conversation.statusLabels.assessmentPending,
          detail: copy.conversation.pendingResultBody,
        };
      case 'completed':
        return {
          status: 'finished',
          label: copy.vocab.completedTitle,
          detail: copy.vocab.progressLabel(resolvedCount, targetCount),
        };
      case 'cancelled':
        return {
          status: 'error',
          label: copy.practice.sessionCancelledTitle,
          detail: copy.vocab.cancelledBody,
        };
    }
  })();

  const refreshSession = async (slug: string) => {
    const { data, etag } = await m05Client.getVocabSession(slug);
    if (etag) etagRef.current = etag;
    setSessionData(data);
    setSessionStatus(data.summary.status);
  };

  const handleStart = async () => {
    clearPollTimer();
    setActionError(null);
    setMicNote(null);
    setAudioUrl(null);
    setLastAttemptByPosition({});
    setIsBusy(true);
    try {
      const { data, etag } = await m05Client.createVocabSession({
        unitSlug,
        scenarioSlug,
      });
      etagRef.current = etag;
      setSessionData(data);
      setSessionStatus(data.summary.status);
      setActivePosition(data.progress.currentPosition ?? 1);
      setPhase('active');
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : copy.practice.stateErrorTitle,
      );
    } finally {
      setIsBusy(false);
    }
  };

  const handlePlayReferenceAudio = async () => {
    if (!sessionSlug || !etagRef.current || !currentItem) return;
    setActionError(null);
    setIsBusy(true);
    try {
      const { data, etag } = await m05Client.playReferenceAudio(
        sessionSlug,
        currentItem.position,
        etagRef.current,
      );
      if (etag) etagRef.current = etag;
      setAudioUrl(data.url);
      await refreshSession(sessionSlug);
      if (audioRef.current) {
        audioRef.current.src = data.url;
        void audioRef.current.play().catch(() => {
          // Autoplay may be blocked; user can use native audio controls.
        });
      }
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : copy.practice.stateErrorTitle,
      );
    } finally {
      setIsBusy(false);
    }
  };

  const submitBlobForCurrentItem = async (blob: Blob) => {
    if (!sessionSlug || !etagRef.current || !currentItem) return;
    setActionError(null);
    setIsBusy(true);
    try {
      const { data, etag } = await m05Client.submitVocabAttempt(
        sessionSlug,
        currentItem.position,
        etagRef.current,
        blob,
      );
      if (etag) etagRef.current = etag;
      setLastAttemptByPosition((prev) => ({
        ...prev,
        [currentItem.position]: data,
      }));
      await refreshSession(sessionSlug);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : copy.practice.stateErrorTitle,
      );
    } finally {
      setIsBusy(false);
    }
  };

  const handleStartRecording = async () => {
    setActionError(null);
    setMicNote(null);
    const recorder = new BrowserAudioRecorder();
    recorderRef.current = recorder;
    const started = await recorder.start();
    if (!started.ok) {
      setMicNote(
        locale === 'id'
          ? 'Mikrofon tidak tersedia di browser ini; Anda dapat menggunakan tombol bacaan sintetis.'
          : 'Microphone unavailable in this browser; use the simulated reading button to test upload and scoring.',
      );
      return;
    }
    setIsRecording(true);
  };

  const handleStopAndSubmitRecording = async () => {
    if (!recorderRef.current) return;
    setIsRecording(false);
    const blob = await recorderRef.current.stop();
    await submitBlobForCurrentItem(blob);
  };

  const handleSimulatedReading = async () => {
    setMicNote(
      locale === 'id'
        ? 'Mengirim audio bacaan sintetis untuk verifikasi penilaian pengucapan.'
        : 'Submitting synthetic reading audio for pronunciation assessment.',
    );
    await submitBlobForCurrentItem(createSyntheticWavBlob());
  };

  const pollAssessmentUntilTerminal = async (
    slug: string,
    initialDelayMs: number,
  ) => {
    const runId = ++pollRunRef.current;
    let delayMs = Math.max(500, initialDelayMs);

    while (pollRunRef.current === runId) {
      await new Promise<void>((resolve) => {
        pollTimerRef.current = setTimeout(resolve, delayMs);
      });
      if (pollRunRef.current !== runId) return;

      try {
        const { data, etag } = await m05Client.getSessionStatus(slug);
        if (pollRunRef.current !== runId) return;
        if (etag) etagRef.current = etag;
        setSessionStatus(data);

        const terminal =
          data.assessmentStatus !== null &&
          data.assessmentStatus !== 'pending' &&
          data.assessmentStatus !== 'processing';
        if (terminal) {
          setPhase('completed');
          return;
        }
        delayMs = Math.max(800, data.pollAfterMs ?? 1500);
      } catch (err) {
        if (pollRunRef.current !== runId) return;
        setActionError(
          err instanceof Error ? err.message : copy.practice.stateErrorTitle,
        );
        return;
      }
    }
  };

  const handleFinishSession = async () => {
    if (!sessionSlug || !etagRef.current) return;
    setActionError(null);
    setPhase('finishing');
    setIsBusy(true);
    try {
      const { data, etag } = await m05Client.finishSession(
        sessionSlug,
        etagRef.current,
      );
      if (etag) etagRef.current = etag;
      setSessionStatus(data);

      const terminal =
        data.assessmentStatus !== null &&
        data.assessmentStatus !== 'pending' &&
        data.assessmentStatus !== 'processing';

      if (terminal) {
        setPhase('completed');
      } else {
        setPhase('assessment-pending');
        void pollAssessmentUntilTerminal(sessionSlug, data.pollAfterMs ?? 1500);
      }
    } catch (err) {
      setPhase('active');
      setActionError(
        err instanceof Error ? err.message : copy.practice.stateErrorTitle,
      );
    } finally {
      setIsBusy(false);
    }
  };

  const handleCancelConfirm = async () => {
    setCancelDialogOpen(false);
    if (!sessionSlug || !etagRef.current) {
      setPhase('cancelled');
      return;
    }
    clearPollTimer();
    recorderRef.current?.cleanup();
    setIsRecording(false);
    setActionError(null);
    setIsBusy(true);
    try {
      const { data, etag } = await m05Client.cancelSession(
        sessionSlug,
        etagRef.current,
      );
      if (etag) etagRef.current = etag;
      setSessionStatus(data);
      setPhase('cancelled');
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : copy.practice.stateErrorTitle,
      );
    } finally {
      setIsBusy(false);
    }
  };

  const handleExit = () => {
    clearPollTimer();
    recorderRef.current?.cleanup();
    if (
      phase === 'active' &&
      sessionSlug &&
      etagRef.current &&
      sessionStatus &&
      !['finished', 'cancelled', 'failed'].includes(
        sessionStatus.interactionStatus,
      )
    ) {
      void m05Client
        .cancelSession(sessionSlug, etagRef.current)
        .catch(() => {});
    }
    router.push(localeHref(`/app/learning/${publicUnit.slug}`, locale));
  };

  const scenarioSummary =
    typeof publicScenario.context.brief === 'string'
      ? publicScenario.context.brief
      : (publicScenario.summary ?? '');

  return (
    <PracticeFrame
      title={copy.common.activityNames.vocab_focus}
      subtitle={publicUnit.title}
      progressLabel={copy.vocab.progressLabel(
        sessionData ? resolvedCount : 0,
        targetCount,
      )}
      locale={locale}
      localeHrefBuilder={(next) => localeHref(routePath, next)}
      onExit={handleExit}
      confirmExit={phase === 'active'}
      layout="centered"
      voiceState={voiceState}
      controls={
        <div className="flex flex-wrap items-center justify-between gap-3">
          {phase === 'ready' ? (
            <Button
              type="button"
              disabled={isBusy}
              onClick={() => void handleStart()}
            >
              <Play className="size-4" aria-hidden="true" />
              <span>{copy.vocab.startAction}</span>
            </Button>
          ) : null}

          {phase === 'active' ? (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={activePosition <= 1 || isRecording}
                  onClick={() => {
                    setAudioUrl(null);
                    setActivePosition((prev) => Math.max(1, prev - 1));
                  }}
                >
                  <ChevronLeft className="size-4" aria-hidden="true" />
                  <span>{copy.vocab.previousItemAction}</span>
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={activePosition >= items.length || isRecording}
                  onClick={() => {
                    setAudioUrl(null);
                    setActivePosition((prev) =>
                      Math.min(items.length, prev + 1),
                    );
                  }}
                >
                  <span>{copy.vocab.nextItemAction}</span>
                  <ChevronRight className="size-4" aria-hidden="true" />
                </Button>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                {allResolved ? (
                  <Button
                    type="button"
                    disabled={isBusy || isRecording}
                    onClick={() => void handleFinishSession()}
                  >
                    <CheckCircle2 className="size-4" aria-hidden="true" />
                    <span>{copy.vocab.finishAction}</span>
                  </Button>
                ) : null}
                <Button
                  type="button"
                  variant="outline"
                  className="text-destructive hover:bg-destructive-subtle hover:text-destructive-subtle-foreground"
                  onClick={() => setCancelDialogOpen(true)}
                >
                  <PhoneOff className="size-4" aria-hidden="true" />
                  <span>{copy.practice.cancelSessionAction}</span>
                </Button>
              </div>
            </>
          ) : null}

          {phase === 'assessment-pending' ||
          phase === 'completed' ||
          phase === 'cancelled' ? (
            <div className="flex flex-wrap items-center gap-2.5">
              {sessionSlug ? (
                <Button asChild>
                  <Link
                    href={localeHref(`/app/history/${sessionSlug}`, locale)}
                  >
                    <span>{copy.practice.viewSessionRecord}</span>
                  </Link>
                </Button>
              ) : null}
              <Button
                type="button"
                variant="outline"
                onClick={() => void handleStart()}
              >
                <span>{copy.practice.startNewAttempt}</span>
              </Button>
              <Button asChild variant="ghost">
                <Link
                  href={localeHref(`/app/learning/${publicUnit.slug}`, locale)}
                >
                  <span>{copy.practice.returnToUnit}</span>
                </Link>
              </Button>
            </div>
          ) : null}
        </div>
      }
    >
      <Heading
        as="h1"
        role="page"
        className="text-balance text-2xl font-bold tracking-tight sm:text-3xl"
      >
        {publicScenario.title}
      </Heading>

      {actionError ? (
        <Alert variant="destructive" title={copy.practice.stateErrorTitle}>
          <p>{actionError}</p>
        </Alert>
      ) : null}

      {micNote ? (
        <Alert
          variant="info"
          title={
            locale === 'id' ? 'Mode audio fallback' : 'Audio fallback mode'
          }
        >
          <p>{micNote}</p>
        </Alert>
      ) : null}

      {phase === 'ready' ? (
        <SectionCard
          title={copy.vocab.title}
          description={scenarioSummary || undefined}
        >
          <p className="text-sm text-muted-foreground">
            {copy.vocab.policyNoticeBody}
          </p>
        </SectionCard>
      ) : null}

      {phase === 'active' && currentItem ? (
        <SectionCard
          title={copy.vocab.itemHeading(currentItem.position, items.length)}
          badge={
            <Badge variant="secondary">
              {copy.vocab.textKindLabels[currentItem.textKind]}
            </Badge>
          }
          actions={
            <span className="rounded-md border border-border/70 bg-muted px-2 py-1 text-xs font-medium tabular-nums text-muted-foreground">
              {copy.vocab.attemptCounter(currentItem.academicAttempts)}
            </span>
          }
          footer={
            <div className="flex w-full flex-col gap-2 sm:flex-row sm:items-center sm:justify-end sm:gap-3">
              {currentItem.audioAvailable ? (
                <Button
                  type="button"
                  variant="outline"
                  disabled={isBusy || isRecording}
                  className="w-full sm:w-auto"
                  onClick={() => void handlePlayReferenceAudio()}
                >
                  <Volume2 className="size-4" aria-hidden="true" />
                  <span>
                    {locale === 'id'
                      ? 'Putar audio contoh'
                      : 'Play example audio'}
                  </span>
                </Button>
              ) : null}

              {isRecording ? (
                <Button
                  type="button"
                  variant="destructive"
                  disabled={isBusy}
                  className="w-full sm:w-auto"
                  onClick={() => void handleStopAndSubmitRecording()}
                >
                  <Square className="size-4" aria-hidden="true" />
                  <span>
                    {locale === 'id'
                      ? 'Hentikan & nilai bacaan'
                      : 'Stop & assess reading'}
                  </span>
                </Button>
              ) : (
                <Button
                  type="button"
                  disabled={
                    isBusy || TERMINAL_ITEM_STATUSES.has(currentItem.status)
                  }
                  className="w-full sm:w-auto"
                  onClick={() => void handleStartRecording()}
                >
                  <Mic className="size-4" aria-hidden="true" />
                  <span>
                    {locale === 'id' ? 'Rekam bacaan' : 'Record reading'}
                  </span>
                </Button>
              )}

              <Button
                type="button"
                variant="secondary"
                disabled={
                  isBusy ||
                  isRecording ||
                  TERMINAL_ITEM_STATUSES.has(currentItem.status)
                }
                className="w-full sm:w-auto"
                onClick={() => void handleSimulatedReading()}
              >
                <Radio className="size-4" aria-hidden="true" />
                <span>
                  {locale === 'id' ? 'Simulasikan bacaan' : 'Simulate reading'}
                </span>
              </Button>
            </div>
          }
        >
          <div className="space-y-5">
            <div className={cn(cardVariants({ variant: 'subtle' }), 'p-5')}>
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                {copy.vocab.referenceLabel}
              </p>
              <p
                lang="en"
                className="mt-2 max-w-[42ch] text-pretty break-words text-2xl font-bold leading-snug tracking-tight text-foreground sm:text-3xl"
              >
                {currentItem.referenceText}
              </p>
              {audioUrl ? (
                <audio
                  ref={audioRef}
                  controls
                  src={audioUrl}
                  className="mt-3 w-full"
                />
              ) : null}
            </div>

            {currentAttempt ? (
              <Alert
                variant={
                  currentAttempt.status === 'assessed' &&
                  currentAttempt.meetsThreshold
                    ? 'success'
                    : 'warning'
                }
                title={
                  currentAttempt.status === 'assessed' &&
                  currentAttempt.meetsThreshold
                    ? copy.vocab.passMarkerTitle
                    : copy.vocab.retryPromptTitle
                }
              >
                <div className="space-y-1 text-sm">
                  {currentAttempt.itemScore !== null ? (
                    <p className="font-medium tabular-nums">
                      {locale === 'id' ? 'Skor pengucapan' : 'Score'}:{' '}
                      {currentAttempt.itemScore}
                    </p>
                  ) : null}
                  <p>
                    {currentAttempt.feedback ??
                      (currentAttempt.meetsThreshold
                        ? copy.vocab.passMarkerBody
                        : copy.vocab.retryPromptBody)}
                  </p>
                </div>
              </Alert>
            ) : currentItem.status === 'in_progress' ? (
              <Alert variant="warning" title={copy.vocab.retryPromptTitle}>
                <p>{copy.vocab.retryPromptBody}</p>
              </Alert>
            ) : currentItem.status === 'passed' ? (
              <Alert variant="success" title={copy.vocab.passMarkerTitle}>
                <p>{copy.vocab.passMarkerBody}</p>
              </Alert>
            ) : null}
          </div>
        </SectionCard>
      ) : null}

      {phase === 'finishing' || phase === 'assessment-pending' ? (
        <Alert variant="info" title={copy.conversation.pendingResultTitle}>
          <p>{copy.conversation.pendingResultBody}</p>
        </Alert>
      ) : null}

      {phase === 'completed' ? (
        <Alert variant="success" title={copy.vocab.completedTitle}>
          <p>{copy.vocab.completedBody}</p>
        </Alert>
      ) : null}

      {phase === 'cancelled' ? (
        <Alert variant="warning" title={copy.practice.sessionCancelledTitle}>
          <p>{copy.vocab.cancelledBody}</p>
        </Alert>
      ) : null}

      <ConfirmDialog
        open={cancelDialogOpen}
        onOpenChange={setCancelDialogOpen}
        title={copy.practice.cancelConfirmTitle}
        description={copy.practice.cancelConfirmDescription}
        confirmLabel={copy.practice.cancelConfirmAction}
        cancelLabel={copy.practice.stayAction}
        variant="destructive"
        locale={locale}
        onConfirm={() => void handleCancelConfirm()}
      />
    </PracticeFrame>
  );
}
