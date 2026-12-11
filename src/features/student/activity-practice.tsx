'use client';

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
  ActivitySession,
  ScenarioPublic,
  SessionStatus,
  UnitPublic,
} from '@/contracts/dto';
import { cn } from '@/lib/ui/cn';
import { localeHref } from '@/features/application/locale';
import { useProtectedSession } from '@/features/application/protected-dashboard';
import {
  ApiProblemError,
  m02Client,
} from '@/features/learning-content/api-client';
import {
  BrowserAudioRecorder,
  createSyntheticWavBlob,
  m04Client,
} from '@/features/activity/api-client';
import {
  ConfirmDialog,
  ErrorState,
  LoadingState,
  PracticeFrame,
  SectionCard,
  StatusBadge,
  type PracticeVoiceState,
} from '@/components/patterns';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { PracticeUnavailableState } from './practice-unavailable-state';
import { getStudentUiCopy } from './student-copy';

type ActivityPhase =
  | 'ready'
  | 'active'
  | 'finishing'
  | 'assessment-pending'
  | 'completed'
  | 'cancelled';

export function ActivityPractice({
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
  const routePath = `/app/learning/${unitSlug}/${scenarioSlug}/activity`;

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

  const [phase, setPhase] = React.useState<ActivityPhase>('ready');
  const [sessionData, setSessionData] = React.useState<ActivitySession | null>(
    null,
  );
  const [sessionStatus, setSessionStatus] =
    React.useState<SessionStatus | null>(null);
  const [activeSlot, setActiveSlot] = React.useState<number>(1);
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
  }, [unitSlug, scenarioSlug, reloadNonce, initialUnit, initialScenario]);

  React.useEffect(() => {
    return () => {
      clearPollTimer();
      recorderRef.current?.cleanup();
      recorderRef.current = null;
    };
  }, [clearPollTimer]);

  const pollAssessmentUntilTerminal = React.useCallback(
    (slug: string, initialDelayMs = 1000) => {
      clearPollTimer();
      const runId = pollRunRef.current;

      void (async () => {
        let delayMs = initialDelayMs;
        while (pollRunRef.current === runId) {
          await new Promise<void>((resolve) => {
            pollTimerRef.current = setTimeout(resolve, delayMs);
          });
          if (pollRunRef.current !== runId) return;

          try {
            const { data, etag } = await m04Client.getSessionStatus(slug);
            if (pollRunRef.current !== runId) return;
            if (etag) etagRef.current = etag;
            setSessionStatus(data);

            if (
              data.assessmentStatus === 'completed' ||
              data.assessmentStatus === 'withheld' ||
              data.assessmentStatus === 'failed' ||
              data.interactionStatus === 'failed' ||
              data.interactionStatus === 'cancelled'
            ) {
              setPhase(
                data.interactionStatus === 'cancelled'
                  ? 'cancelled'
                  : 'completed',
              );
              return;
            }

            delayMs = data.pollAfterMs ?? 1500;
          } catch {
            delayMs = 2000;
          }
        }
      })();
    },
    [clearPollTimer],
  );

  if (loadState === 'loading') {
    return (
      <PracticeFrame
        title={copy.common.activityNames.activity}
        locale={locale}
        localeHrefBuilder={(next) => localeHref(routePath, next)}
        onExit={() =>
          router.push(localeHref(`/app/learning/${unitSlug}`, locale))
        }
      >
        <LoadingState label={copy.learning.loadingLabel} />
      </PracticeFrame>
    );
  }

  if (loadState === 'error') {
    return (
      <PracticeFrame
        title={copy.common.activityNames.activity}
        locale={locale}
        localeHrefBuilder={(next) => localeHref(routePath, next)}
        onExit={() =>
          router.push(localeHref(`/app/learning/${unitSlug}`, locale))
        }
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
        title={copy.activity.title}
        unitSlug={unitSlug}
        hasPublishedUnit={Boolean(publicUnit)}
        reason={copy.practice.unavailableScenario}
        locale={locale}
        localePath={routePath}
      />
    );
  }

  const availability = publicScenario.activities.find(
    (entry) => entry.activityType === 'activity',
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

  const slots = sessionData?.progress.questions ?? [];
  const acceptedCount = sessionData?.progress.acceptedCount ?? 0;
  const activeSlotObj = slots.find((s) => s.position === activeSlot) ?? null;
  const isSlotPlayed = (activeSlotObj?.playedCount ?? 0) > 0;
  const isSlotAccepted = activeSlotObj?.accepted ?? false;
  const sessionSlug = sessionData?.summary.status.sessionSlug ?? null;

  const voiceState: PracticeVoiceState = (() => {
    switch (phase) {
      case 'ready':
        return {
          status: 'ready',
          label: copy.activity.title,
          detail: copy.activity.policyNoticeBody,
        };
      case 'active':
        return {
          status: isRecording
            ? 'listening'
            : isSlotAccepted
              ? 'ready'
              : isSlotPlayed
                ? 'listening'
                : 'ready',
          label: copy.activity.slotHeading(activeSlot),
          detail: isSlotAccepted
            ? copy.activity.answerRecordedBadge
            : isSlotPlayed
              ? copy.activity.answerPendingBadge
              : copy.activity.audioNotPlayedBadge,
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
          label: copy.practice.sessionCompletedTitle,
          detail: copy.activity.progressLabel(acceptedCount),
        };
      case 'cancelled':
        return {
          status: 'error',
          label: copy.practice.sessionCancelledTitle,
          detail: copy.activity.cancelledBody,
        };
    }
  })();

  const refreshSession = async (slug: string) => {
    const { data, etag } = await m04Client.getActivitySession(slug);
    if (etag) etagRef.current = etag;
    setSessionData(data);
    setSessionStatus(data.summary.status);
  };

  const handleStart = async () => {
    clearPollTimer();
    setActionError(null);
    setMicNote(null);
    setAudioUrl(null);
    setIsBusy(true);
    try {
      const { data, etag } = await m04Client.createActivitySession({
        unitSlug,
        scenarioSlug,
      });
      etagRef.current = etag;
      setSessionData(data);
      setSessionStatus(data.summary.status);
      setActiveSlot(data.progress.currentPosition ?? 1);
      setPhase('active');
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : copy.practice.stateErrorTitle,
      );
    } finally {
      setIsBusy(false);
    }
  };

  const handlePlayAudio = async () => {
    if (!sessionSlug || !etagRef.current) return;
    setActionError(null);
    setIsBusy(true);
    try {
      const { data, etag } = await m04Client.playQuestionAudio(
        sessionSlug,
        activeSlot,
        etagRef.current,
      );
      if (etag) etagRef.current = etag;
      setAudioUrl(data.url);
      await refreshSession(sessionSlug);
      if (audioRef.current) {
        audioRef.current.src = data.url;
        void audioRef.current.play().catch(() => {
          // Autoplay may be blocked in headless browsers; user can press native play control.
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

  const submitBlobForActiveSlot = async (blob: Blob) => {
    if (!sessionSlug || !etagRef.current) return;
    setIsBusy(true);
    try {
      const { etag } = await m04Client.submitAnswer(
        sessionSlug,
        activeSlot,
        etagRef.current,
        blob,
      );
      if (etag) etagRef.current = etag;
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
    const res = await recorder.start();
    if (res.ok) {
      setIsRecording(true);
      return;
    }
    setMicNote(
      locale === 'id'
        ? `Mikrofon tidak aktif (${res.reason}). Gunakan tombol simulasi jawaban di bawah.`
        : `Microphone unavailable (${res.reason}). Use the simulated response button below.`,
    );
  };

  const handleStopAndSubmitRecording = async () => {
    setActionError(null);
    const recorder = recorderRef.current;
    setIsRecording(false);
    if (!recorder) return;
    const blob = await recorder.stop();
    await submitBlobForActiveSlot(blob);
  };

  const handleSimulatedAnswer = async () => {
    setActionError(null);
    const blob = createSyntheticWavBlob();
    await submitBlobForActiveSlot(blob);
  };

  const handleFinishAll = async () => {
    if (!sessionSlug || !etagRef.current || acceptedCount !== 5) return;
    setActionError(null);
    setPhase('finishing');
    try {
      const { data, etag } = await m04Client.finishSession(
        sessionSlug,
        etagRef.current,
      );
      if (etag) etagRef.current = etag;
      setSessionStatus(data);
      setPhase('assessment-pending');
      pollAssessmentUntilTerminal(sessionSlug, data.pollAfterMs ?? 1000);
    } catch (err) {
      setPhase('active');
      setActionError(
        err instanceof Error ? err.message : copy.practice.stateErrorTitle,
      );
    }
  };

  const handleCancelConfirm = async () => {
    clearPollTimer();
    setCancelDialogOpen(false);
    setActionError(null);
    recorderRef.current?.cleanup();
    setIsRecording(false);
    if (sessionSlug && etagRef.current) {
      try {
        const { data, etag } = await m04Client.cancelSession(
          sessionSlug,
          etagRef.current,
        );
        if (etag) etagRef.current = etag;
        setSessionStatus(data);
      } catch {
        // Best-effort cancel.
      }
    }
    setPhase('cancelled');
  };

  const handleExit = () => {
    clearPollTimer();
    recorderRef.current?.cleanup();
    router.push(localeHref(`/app/learning/${publicUnit.slug}`, locale));
  };

  const scenarioSummary =
    publicScenario.context.brief ??
    publicScenario.summary ??
    publicScenario.context.setting ??
    '';

  return (
    <PracticeFrame
      title={copy.common.activityNames.activity}
      subtitle={publicUnit.title}
      progressLabel={copy.activity.progressLabel(acceptedCount)}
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
              <span>{copy.activity.startAction}</span>
            </Button>
          ) : null}

          {phase === 'active' ? (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={activeSlot <= 1 || isRecording}
                  onClick={() => {
                    setAudioUrl(null);
                    setActiveSlot((prev) => Math.max(1, prev - 1));
                  }}
                >
                  <ChevronLeft className="size-4" aria-hidden="true" />
                  <span>{copy.activity.previousSlot}</span>
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={activeSlot >= 5 || isRecording}
                  onClick={() => {
                    setAudioUrl(null);
                    setActiveSlot((prev) => Math.min(5, prev + 1));
                  }}
                >
                  <span>{copy.activity.nextSlot}</span>
                  <ChevronRight className="size-4" aria-hidden="true" />
                </Button>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                {acceptedCount === 5 ? (
                  <Button
                    type="button"
                    disabled={isBusy || isRecording}
                    onClick={() => void handleFinishAll()}
                  >
                    <CheckCircle2 className="size-4" aria-hidden="true" />
                    <span>{copy.activity.finishAllAction}</span>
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
          title={copy.activity.title}
          description={scenarioSummary || undefined}
        >
          <p className="text-sm leading-relaxed text-muted-foreground">
            {copy.activity.audioPromptDescription}
          </p>
        </SectionCard>
      ) : null}

      {phase === 'active' && sessionData ? (
        <div className="space-y-4">
          <nav
            aria-label={copy.activity.progressLabel(acceptedCount)}
            className="rounded-xl bg-muted/60 p-2 sm:p-3"
          >
            <ol className="grid grid-cols-5 gap-1.5 sm:gap-2">
              {sessionData.progress.questions.map((slot) => {
                const answered = slot.accepted;
                const played = slot.playedCount > 0;
                const selected = activeSlot === slot.position;
                return (
                  <li key={slot.position} className="min-w-0">
                    <button
                      type="button"
                      aria-current={selected ? 'step' : undefined}
                      disabled={isRecording}
                      onClick={() => {
                        setAudioUrl(null);
                        setActiveSlot(slot.position);
                      }}
                      className={cn(
                        'flex h-full min-h-16 w-full flex-col items-center justify-center gap-1 rounded-md border px-1 py-2 text-center transition-colors',
                        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
                        selected
                          ? 'border-primary bg-primary-subtle text-accent-foreground'
                          : answered
                            ? 'border-green-200 bg-success-subtle text-success-subtle-foreground'
                            : 'border-border bg-card text-foreground hover:bg-muted',
                      )}
                    >
                      <span className="flex items-center gap-1 text-xs font-semibold">
                        {answered ? (
                          <CheckCircle2
                            className="size-3.5 shrink-0"
                            aria-hidden="true"
                          />
                        ) : played ? (
                          <Volume2
                            className="size-3.5 shrink-0"
                            aria-hidden="true"
                          />
                        ) : (
                          <Mic
                            className="size-3.5 shrink-0"
                            aria-hidden="true"
                          />
                        )}
                        <span className="tabular-nums">Q{slot.position}</span>
                      </span>
                      <span className="text-xs font-medium leading-tight">
                        {answered
                          ? copy.activity.answerRecordedBadge
                          : played
                            ? copy.activity.audioPlayedBadge
                            : copy.activity.answerPendingBadge}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ol>
          </nav>

          <SectionCard
            title={copy.activity.slotHeading(activeSlot)}
            badge={
              <StatusBadge
                status={isSlotAccepted ? 'completed' : 'pending'}
                label={
                  isSlotAccepted
                    ? copy.activity.answerRecordedBadge
                    : copy.activity.answerPendingBadge
                }
                locale={locale}
              />
            }
            footer={
              <div className="flex w-full flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-end sm:gap-3">
                <Button
                  type="button"
                  variant="outline"
                  disabled={isBusy || isRecording}
                  className="w-full sm:w-auto"
                  onClick={() => void handlePlayAudio()}
                >
                  <Volume2 className="size-4" aria-hidden="true" />
                  <span>
                    {isSlotPlayed
                      ? copy.activity.replayAudioAction
                      : copy.activity.playAudioAction}
                  </span>
                </Button>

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
                        ? 'Hentikan & kirim jawaban'
                        : 'Stop & submit answer'}
                    </span>
                  </Button>
                ) : (
                  <Button
                    type="button"
                    disabled={isBusy}
                    className="w-full sm:w-auto"
                    onClick={() => void handleStartRecording()}
                  >
                    <Mic className="size-4" aria-hidden="true" />
                    <span>{copy.activity.submitAnswerAction}</span>
                  </Button>
                )}

                <Button
                  type="button"
                  variant="secondary"
                  disabled={isBusy || isRecording}
                  className="w-full sm:w-auto"
                  onClick={() => void handleSimulatedAnswer()}
                >
                  <Radio className="size-4" aria-hidden="true" />
                  <span>
                    {locale === 'id'
                      ? 'Simulasikan jawaban suara'
                      : 'Simulate spoken answer'}
                  </span>
                </Button>
              </div>
            }
          >
            <div className="space-y-4">
              {activeSlotObj?.questionText ? (
                <p
                  lang="en"
                  className="rounded-lg border border-border bg-card p-3.5 text-sm font-medium text-foreground"
                >
                  {activeSlotObj.questionText}
                </p>
              ) : null}

              <div className={cn(cardVariants({ variant: 'subtle' }), 'p-4')}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-foreground">
                    {copy.activity.audioPromptTitle}
                  </p>
                  <StatusBadge
                    status={isSlotPlayed ? 'ready' : 'pending'}
                    label={
                      isSlotPlayed
                        ? copy.activity.audioPlayedBadge
                        : copy.activity.audioNotPlayedBadge
                    }
                    locale={locale}
                  />
                </div>
                <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                  {copy.activity.audioPromptDescription}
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
            </div>
          </SectionCard>
        </div>
      ) : null}

      {phase === 'finishing' || phase === 'assessment-pending' ? (
        <Alert variant="info" title={copy.conversation.pendingResultTitle}>
          <p>{copy.conversation.pendingResultBody}</p>
        </Alert>
      ) : null}

      {phase === 'completed' ? (
        <Alert variant="success" title={copy.activity.completedAllTitle}>
          <p>
            {sessionStatus?.assessmentStatus
              ? copy.common.assessmentStatuses[sessionStatus.assessmentStatus]
              : copy.activity.completedAllBody}
          </p>
        </Alert>
      ) : null}

      {phase === 'cancelled' ? (
        <Alert variant="warning" title={copy.practice.sessionCancelledTitle}>
          <p>{copy.activity.cancelledBody}</p>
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
