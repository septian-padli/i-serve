'use client';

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
  Volume2,
} from 'lucide-react';
import type {
  ActivityLimits,
  ActivitySession,
  QuestionSlot,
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
  m04Client,
} from '@/features/activity/api-client';
import {
  ConfirmDialog,
  ErrorState,
  LoadingState,
  PracticeFrame,
  SectionCard,
  type PracticeVoiceState,
} from '@/components/patterns';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { PracticeUnavailableState } from './practice-unavailable-state';
import { ActivityQuestionPanel } from './activity-question-panel';
import { activityHref } from './student-helpers';
import { getStudentUiCopy, type StudentUiCopy } from './student-copy';

type ActivityPhase =
  | 'ready'
  | 'active'
  | 'finishing'
  | 'assessment-pending'
  | 'completed'
  | 'cancelled';

const TERMINAL_INTERACTION_STATUSES = new Set([
  'finished',
  'failed',
  'cancelled',
]);
const RESUMABLE_INTERACTION_STATUSES = new Set([
  'created',
  'active',
  'interrupted',
]);
const STORAGE_KEY_PREFIX = 'iserve.student.activity.session';

function sessionStorageKey(unitSlug: string, scenarioSlug: string): string {
  return `${STORAGE_KEY_PREFIX}:${unitSlug}:${scenarioSlug}`;
}

function readStoredSlug(key: string): string | null {
  try {
    return globalThis.sessionStorage?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

function writeStoredSlug(key: string, slug: string | null): void {
  try {
    if (slug === null) globalThis.sessionStorage?.removeItem(key);
    else globalThis.sessionStorage?.setItem(key, slug);
  } catch {
    // Storage may be unavailable; the session still works within this page.
  }
}

function limitLabelLines(
  limits: ActivityLimits | null,
  copy: StudentUiCopy,
): string[] {
  if (!limits) return [];
  const lines: string[] = [];
  if (limits.replayLimit !== null) {
    lines.push(copy.activity.replayLimitLabel(limits.replayLimit));
  }
  if (limits.maxAnswerDurationMs !== null) {
    lines.push(
      copy.activity.maxDurationLabel(
        Math.round(limits.maxAnswerDurationMs / 1000),
      ),
    );
  }
  if (limits.maxAnswerSubmissions !== null) {
    lines.push(copy.activity.maxSubmissionsLabel(limits.maxAnswerSubmissions));
  }
  if (limits.showQuestionText === true) {
    lines.push(copy.activity.showQuestionTextLabel);
  }
  return lines;
}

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
  const storageKey = sessionStorageKey(unitSlug, scenarioSlug);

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
  const [previewUrl, setPreviewUrl] = React.useState<string | null>(null);
  const [isRecording, setIsRecording] = React.useState(false);
  const [isBusy, setIsBusy] = React.useState(false);
  const [resumeNotice, setResumeNotice] = React.useState(false);
  const [prerequisiteRequired, setPrerequisiteRequired] = React.useState(false);
  const [actionError, setActionError] = React.useState<string | null>(null);
  const [inlineError, setInlineError] = React.useState<string | null>(null);
  const [playbackError, setPlaybackError] = React.useState<string | null>(null);
  const [selectedBoolean, setSelectedBoolean] = React.useState<boolean | null>(
    null,
  );
  const [cancelDialogOpen, setCancelDialogOpen] = React.useState(false);

  const etagRef = React.useRef<string | null>(null);
  const recorderRef = React.useRef<BrowserAudioRecorder | null>(null);
  const recordedBlobRef = React.useRef<Blob | null>(null);
  const recordedDurationRef = React.useRef<number | null>(null);
  const previewUrlRef = React.useRef<string | null>(null);
  const audioRef = React.useRef<HTMLAudioElement | null>(null);
  const inFlightRef = React.useRef(false);
  const pollTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const pollRunRef = React.useRef(0);

  const clearPollTimer = React.useCallback(() => {
    pollRunRef.current += 1;
    if (pollTimerRef.current !== null) {
      clearTimeout(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }, []);

  const releasePreview = React.useCallback(() => {
    if (previewUrlRef.current !== null) {
      globalThis.URL?.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
      recordedBlobRef.current = null;
      recordedDurationRef.current = null;
      setPreviewUrl(null);
    }
  }, []);

  const stopRecorder = React.useCallback(() => {
    recorderRef.current?.cleanup();
    recorderRef.current = null;
    setIsRecording(false);
  }, []);

  React.useEffect(() => {
    if (initialUnit !== undefined && initialScenario !== undefined) return;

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
    let cancelled = false;
    const storedSlug = readStoredSlug(storageKey);
    if (!storedSlug) return;

    void (async () => {
      try {
        const { data, etag } = await m04Client.getActivitySession(storedSlug);
        if (cancelled) return;
        if (
          !RESUMABLE_INTERACTION_STATUSES.has(
            data.summary.status.interactionStatus,
          )
        ) {
          writeStoredSlug(storageKey, null);
          return;
        }
        etagRef.current = etag;
        setSessionData(data);
        setSessionStatus(data.summary.status);
        const position = data.progress.currentPosition ?? 1;
        setActiveSlot(position);
        setSelectedBoolean(
          data.progress.questions.find((slot) => slot.position === position)
            ?.acceptedValue ?? null,
        );
        setPhase('active');
        setResumeNotice(true);
      } catch {
        if (!cancelled) writeStoredSlug(storageKey, null);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [storageKey]);

  React.useEffect(() => {
    return () => {
      clearPollTimer();
      stopRecorder();
      if (previewUrlRef.current !== null) {
        globalThis.URL?.revokeObjectURL(previewUrlRef.current);
        previewUrlRef.current = null;
      }
    };
  }, [clearPollTimer, stopRecorder]);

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
              writeStoredSlug(storageKey, null);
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
    [clearPollTimer, storageKey],
  );

  if (loadState === 'loading') {
    return (
      <PracticeFrame
        title={copy.common.activityNames.activity}
        locale={locale}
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
      />
    );
  }

  const slots: QuestionSlot[] = sessionData?.progress.questions ?? [];
  const acceptedCount = sessionData?.progress.acceptedCount ?? 0;
  const activeSlotObj = slots.find((s) => s.position === activeSlot) ?? null;
  const isSlotPlayed = (activeSlotObj?.playedCount ?? 0) > 0;
  const isSlotAccepted = activeSlotObj?.accepted ?? false;
  const sessionSlug = sessionData?.summary.status.sessionSlug ?? null;
  const constraints = limitLabelLines(sessionData?.limits ?? null, copy);
  const conversationHref = localeHref(
    activityHref(publicUnit.slug, publicScenario.slug, 'conversation'),
    locale,
  );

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
    if (
      TERMINAL_INTERACTION_STATUSES.has(data.summary.status.interactionStatus)
    ) {
      writeStoredSlug(storageKey, null);
    }
  };

  const handleStart = async () => {
    if (inFlightRef.current) {
      setActionError(copy.activity.duplicateSubmitBody);
      return;
    }
    inFlightRef.current = true;
    clearPollTimer();
    setActionError(null);
    setInlineError(null);
    setPrerequisiteRequired(false);
    setResumeNotice(false);
    setAudioUrl(null);
    setPlaybackError(null);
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
      setSelectedBoolean(null);
      writeStoredSlug(storageKey, data.summary.status.sessionSlug);
      setPhase('active');
    } catch (err) {
      if (
        err instanceof ApiProblemError &&
        err.code === 'CONVERSATION_PREREQUISITE_REQUIRED'
      ) {
        setPrerequisiteRequired(true);
        setActionError(null);
      } else {
        setActionError(
          err instanceof Error ? err.message : copy.practice.stateErrorTitle,
        );
      }
    } finally {
      inFlightRef.current = false;
      setIsBusy(false);
    }
  };

  const handlePlayAudio = async () => {
    if (!sessionSlug || !etagRef.current) return;
    if (inFlightRef.current) {
      setActionError(copy.activity.duplicateSubmitBody);
      return;
    }
    inFlightRef.current = true;
    setActionError(null);
    setPlaybackError(null);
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
          setPlaybackError(copy.activity.playbackErrorBody);
        });
      }
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : copy.practice.stateErrorTitle,
      );
    } finally {
      inFlightRef.current = false;
      setIsBusy(false);
    }
  };

  const handlePlaybackError = () => {
    setPlaybackError(copy.activity.playbackErrorBody);
  };

  const handleRetryPlayback = () => {
    setPlaybackError(null);
    if (audioRef.current && audioUrl) {
      audioRef.current.src = audioUrl;
      void audioRef.current.play().catch(() => {
        setPlaybackError(copy.activity.playbackErrorBody);
      });
    } else {
      void handlePlayAudio();
    }
  };

  const submitAnswerForActiveSlot = async (
    submit: (slug: string, etag: string) => Promise<{ etag: string | null }>,
  ) => {
    if (!sessionSlug || !etagRef.current) return;
    if (inFlightRef.current) {
      setInlineError(copy.activity.duplicateSubmitBody);
      return;
    }
    inFlightRef.current = true;
    setActionError(null);
    setInlineError(null);
    setIsBusy(true);
    try {
      const { etag } = await submit(sessionSlug, etagRef.current);
      if (etag) etagRef.current = etag;
      await refreshSession(sessionSlug);
      releasePreview();
    } catch (err) {
      const message =
        err instanceof ApiProblemError && err.code === 'MEDIA_NOT_SUPPORTED'
          ? copy.activity.unsupportedFormatBody
          : copy.activity.uploadErrorBody;
      setInlineError(message);
      setActionError(err instanceof Error ? err.message : message);
    } finally {
      inFlightRef.current = false;
      setIsBusy(false);
    }
  };

  const handleSelectBoolean = (value: boolean) => {
    if (inFlightRef.current || isSlotAccepted) return;
    setSelectedBoolean(value);
  };

  const handleSubmitBoolean = () => {
    if (selectedBoolean === null || inFlightRef.current || isSlotAccepted)
      return;
    const value = selectedBoolean;
    void submitAnswerForActiveSlot((slug, etag) =>
      m04Client.submitBooleanAnswer(slug, activeSlot, etag, value),
    );
  };

  const handleStartRecording = async () => {
    if (inFlightRef.current || isSlotAccepted) return;
    setActionError(null);
    setInlineError(null);
    releasePreview();
    const recorder = new BrowserAudioRecorder();
    recorderRef.current = recorder;
    const res = await recorder.start();
    if (res.ok) {
      setIsRecording(true);
      return;
    }
    stopRecorder();
    setInlineError(`${copy.activity.micErrorBody} (${res.reason})`);
  };

  const handleStopRecording = async () => {
    setActionError(null);
    setInlineError(null);
    const recorder = recorderRef.current;
    setIsRecording(false);
    if (!recorder) return;
    const blob = await recorder.stop();
    recorderRef.current = null;
    recordedDurationRef.current = recorder.lastDurationMs;
    if (blob.size === 0) {
      setInlineError(copy.activity.emptyRecordingBody);
      return;
    }
    recordedBlobRef.current = blob;
    if (previewUrlRef.current !== null) {
      globalThis.URL?.revokeObjectURL(previewUrlRef.current);
    }
    const url = globalThis.URL?.createObjectURL(blob) ?? null;
    previewUrlRef.current = url;
    setPreviewUrl(url);
  };

  const handleRecordAgain = () => {
    releasePreview();
    setInlineError(null);
    void handleStartRecording();
  };

  const handleSubmitAudio = () => {
    const blob = recordedBlobRef.current;
    if (!blob || blob.size === 0) {
      setInlineError(copy.activity.emptyRecordingBody);
      return;
    }
    const durationMs = recordedDurationRef.current;
    void submitAnswerForActiveSlot((slug, etag) =>
      m04Client.submitAnswer(
        slug,
        activeSlot,
        etag,
        blob,
        undefined,
        durationMs,
      ),
    );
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
    setInlineError(null);
    stopRecorder();
    releasePreview();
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
    writeStoredSlug(storageKey, null);
    setPhase('cancelled');
  };

  const handleExit = () => {
    clearPollTimer();
    stopRecorder();
    router.push(localeHref(`/app/learning/${publicUnit.slug}`, locale));
  };

  const changeSlot = (position: number) => {
    setAudioUrl(null);
    setPlaybackError(null);
    setActionError(null);
    setInlineError(null);
    stopRecorder();
    releasePreview();
    setSelectedBoolean(
      slots.find((slot) => slot.position === position)?.acceptedValue ?? null,
    );
    setActiveSlot(position);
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
                  onClick={() => changeSlot(Math.max(1, activeSlot - 1))}
                >
                  <ChevronLeft className="size-4" aria-hidden="true" />
                  <span>{copy.activity.previousSlot}</span>
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={activeSlot >= 5 || isRecording}
                  onClick={() => changeSlot(Math.min(5, activeSlot + 1))}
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

      {prerequisiteRequired ? (
        <Alert variant="warning" title={copy.activity.prerequisiteTitle}>
          <p>{copy.activity.prerequisiteBody}</p>
          <Button asChild variant="outline" size="sm" className="mt-2">
            <Link href={conversationHref}>
              {copy.activity.prerequisiteAction}
            </Link>
          </Button>
        </Alert>
      ) : null}

      {resumeNotice && phase === 'active' ? (
        <Alert variant="info" title={copy.activity.resumeNoticeTitle}>
          <p>{copy.activity.resumeNoticeBody}</p>
        </Alert>
      ) : null}

      {phase === 'ready' ? (
        <div className="space-y-4">
          <SectionCard
            title={copy.activity.introTitle}
            description={scenarioSummary || undefined}
          >
            <div className="space-y-3">
              <p className="text-sm leading-relaxed text-muted-foreground">
                {copy.activity.introBody}
              </p>
              <p
                lang="en"
                className="rounded-lg border border-border bg-card p-3.5 text-sm font-medium text-foreground"
              >
                {copy.activity.referenceSentence}
              </p>
              <div>
                <p className="text-sm font-semibold text-foreground">
                  {copy.activity.structureTitle}
                </p>
                <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                  {copy.activity.structureBody}
                </p>
              </div>
              {constraints.length > 0 ? (
                <div>
                  <p className="text-sm font-semibold text-foreground">
                    {copy.activity.constraintsTitle}
                  </p>
                  <ul className="mt-1 space-y-1 text-sm leading-relaxed text-muted-foreground">
                    {constraints.map((line) => (
                      <li key={line}>{line}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </div>
          </SectionCard>
        </div>
      ) : null}

      {phase === 'active' && sessionData ? (
        <div className="space-y-4">
          <nav
            aria-label={copy.activity.progressLabel(acceptedCount)}
            className="rounded-xl bg-muted/60 p-2 sm:p-3"
          >
            <ol className="grid grid-cols-5 gap-1.5 sm:gap-2">
              {slots.map((slot) => {
                const answered = slot.accepted;
                const played = slot.playedCount > 0;
                const selected = activeSlot === slot.position;
                return (
                  <li key={slot.position} className="min-w-0">
                    <button
                      type="button"
                      aria-current={selected ? 'step' : undefined}
                      disabled={isRecording}
                      onClick={() => changeSlot(slot.position)}
                      className={cn(
                        'flex h-full min-h-16 w-full flex-col items-center justify-center gap-1 rounded-md border px-1 py-2 text-center transition-colors',
                        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
                        selected
                          ? 'border-primary bg-primary-subtle text-accent-foreground'
                          : answered
                            ? 'border-success/40 bg-success-subtle text-success-subtle-foreground'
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

          {constraints.length > 0 ? (
            <SectionCard title={copy.activity.constraintsTitle}>
              <ul className="space-y-1 text-sm leading-relaxed text-muted-foreground">
                {constraints.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </SectionCard>
          ) : null}

          {activeSlotObj ? (
            <ActivityQuestionPanel
              slot={activeSlotObj}
              activeSlot={activeSlot}
              copy={copy}
              locale={locale}
              isBusy={isBusy}
              isRecording={isRecording}
              audioUrl={audioUrl}
              previewUrl={previewUrl}
              selectedBoolean={selectedBoolean}
              playbackError={playbackError}
              inlineError={inlineError}
              onSelectBoolean={handleSelectBoolean}
              onSubmitBoolean={handleSubmitBoolean}
              onPlayAudio={() => void handlePlayAudio()}
              onPlaybackError={handlePlaybackError}
              onRetryPlayback={handleRetryPlayback}
              onStartRecording={() => void handleStartRecording()}
              onStopRecording={() => void handleStopRecording()}
              onRecordAgain={handleRecordAgain}
              onSubmitAudio={handleSubmitAudio}
              audioRef={audioRef}
            />
          ) : null}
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
