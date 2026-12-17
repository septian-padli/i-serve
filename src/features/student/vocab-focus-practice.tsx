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
  Square,
  Volume2,
} from 'lucide-react';
import type {
  ScenarioPublic,
  UnitPublic,
  VocabAttempt,
  VocabSession,
} from '@/contracts/dto';
import { localeHref } from '@/features/application/locale';
import { useProtectedSession } from '@/features/application/protected-dashboard';
import {
  ApiProblemError,
  m02Client,
  makeIdempotencyKey,
} from '@/features/learning-content/api-client';
import {
  BrowserAudioRecorder,
  m05Client,
} from '@/features/vocab-focus/api-client';
import {
  AudioPlayer,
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
const RESUMABLE_INTERACTION_STATUSES = new Set([
  'created',
  'active',
  'interrupted',
]);
const STORAGE_KEY_PREFIX = 'iserve.student.vocab.session';
function sessionStorageKey(unitSlug: string, scenarioSlug: string): string {
  return `${STORAGE_KEY_PREFIX}:${unitSlug}:${scenarioSlug}`;
}
function creationStorageKey(unitSlug: string, scenarioSlug: string): string {
  return `${STORAGE_KEY_PREFIX}:creating:${unitSlug}:${scenarioSlug}`;
}
function readStoredValue(key: string): string | null {
  try {
    return globalThis.sessionStorage?.getItem(key) ?? null;
  } catch {
    return null;
  }
}
function writeStoredValue(key: string, value: string | null): void {
  try {
    if (value === null) globalThis.sessionStorage?.removeItem(key);
    else globalThis.sessionStorage?.setItem(key, value);
  } catch {
    // Backend recovery remains available when browser storage is unavailable.
  }
}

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

  const storageKey = sessionStorageKey(unitSlug, scenarioSlug);
  const pendingCreationKey = creationStorageKey(unitSlug, scenarioSlug);
  const [phase, setPhase] = React.useState<VocabPhase>('ready');
  const [sessionData, setSessionData] = React.useState<VocabSession | null>(
    null,
  );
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
  const [previewUrl, setPreviewUrl] = React.useState<string | null>(null);
  const [recoveryState, setRecoveryState] = React.useState<
    'checking' | 'done' | 'error'
  >('checking');
  const [recoveryNonce, setRecoveryNonce] = React.useState(0);

  const etagRef = React.useRef<string | null>(null);
  const recorderRef = React.useRef<BrowserAudioRecorder | null>(null);
  const audioRef = React.useRef<HTMLAudioElement | null>(null);
  const previewUrlRef = React.useRef<string | null>(null);
  const pendingAnswerRef = React.useRef<{
    position: number;
    key: string;
    blob: Blob;
  } | null>(null);
  const pollTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const pollRunRef = React.useRef(0);

  const clearPollTimer = React.useCallback(() => {
    pollRunRef.current += 1;
    if (pollTimerRef.current !== null) {
      clearTimeout(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }, []);

  const releaseRecording = React.useCallback(() => {
    recorderRef.current?.cleanup();
    recorderRef.current = null;
    setIsRecording(false);
    pendingAnswerRef.current = null;
    if (previewUrlRef.current !== null) {
      globalThis.URL?.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
    setPreviewUrl(null);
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
      recorderRef.current = null;
      pendingAnswerRef.current = null;
      if (previewUrlRef.current !== null) {
        globalThis.URL?.revokeObjectURL(previewUrlRef.current);
        previewUrlRef.current = null;
      }
    };
  }, [clearPollTimer]);

  React.useEffect(() => {
    if (loadState !== 'ready') return;
    let cancelled = false;

    const applyRestored = (
      data: VocabSession,
      etag: string | null,
    ): boolean => {
      if (
        data.activityType !== 'vocab_focus' ||
        data.summary.unitSlug !== unitSlug ||
        data.summary.scenarioSlug !== scenarioSlug
      ) {
        writeStoredValue(storageKey, null);
        return false;
      }
      const status = data.summary.status.interactionStatus;
      etagRef.current = etag;
      setSessionData(data);
      if (RESUMABLE_INTERACTION_STATUSES.has(status)) {
        setActivePosition(data.progress.currentPosition ?? 1);
        const latest = new Map<number, VocabAttempt>();
        for (const attempt of data.attempts) {
          const previous = latest.get(attempt.position);
          if (!previous || attempt.submissionNo > previous.submissionNo) {
            latest.set(attempt.position, attempt);
          }
        }
        setLastAttemptByPosition(Object.fromEntries(latest));
        writeStoredValue(storageKey, data.summary.status.sessionSlug);
        setPhase('active');
      } else if (status === 'finished') {
        writeStoredValue(storageKey, null);
        setPhase('completed');
      } else {
        writeStoredValue(storageKey, null);
        setPhase('cancelled');
      }
      return true;
    };

    const recover = async () => {
      setRecoveryState('checking');
      const storedSlug = readStoredValue(storageKey);
      if (storedSlug) {
        try {
          const { data, etag } = await m05Client.getVocabSession(storedSlug);
          if (cancelled) return;
          if (applyRestored(data, etag)) {
            setRecoveryState('done');
            return;
          }
        } catch (err) {
          if (cancelled) return;
          if (
            err instanceof ApiProblemError &&
            (err.status === 400 ||
              err.status === 404 ||
              err.status === 410 ||
              err.status === 403)
          ) {
            writeStoredValue(storageKey, null);
          } else {
            setRecoveryState('error');
            setActionError(copy.activity.recoveryErrorBody);
            return;
          }
        }
      }

      try {
        const history = await m05Client.listOwnHistory({
          unitSlug,
          scenarioSlug,
          activityType: 'vocab_focus',
          limit: 20,
        });
        if (cancelled) return;
        const candidate = history.items.find(
          (item) =>
            item.unitSlug === unitSlug &&
            item.scenarioSlug === scenarioSlug &&
            RESUMABLE_INTERACTION_STATUSES.has(item.status.interactionStatus),
        );
        if (candidate) {
          const { data, etag } = await m05Client.getVocabSession(
            candidate.status.sessionSlug,
          );
          if (cancelled) return;
          if (applyRestored(data, etag)) {
            setRecoveryState('done');
            return;
          }
        }
        if (!cancelled) setRecoveryState('done');
      } catch {
        if (!cancelled) {
          setRecoveryState('error');
          setActionError(copy.activity.recoveryErrorBody);
        }
      }
    };

    void recover();
    return () => {
      cancelled = true;
    };
  }, [copy, loadState, recoveryNonce, scenarioSlug, storageKey, unitSlug]);

  if (loadState === 'loading') {
    return (
      <PracticeFrame
        title={copy.vocab.title}
        locale={locale}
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
  const sessionAttempt = currentItem
    ? (sessionData?.attempts.reduce<VocabAttempt | null>((latest, attempt) => {
        if (attempt.position !== currentItem.position) return latest;
        return !latest || attempt.submissionNo > latest.submissionNo
          ? attempt
          : latest;
      }, null) ?? null)
    : null;
  const currentAttempt = currentItem
    ? (lastAttemptByPosition[currentItem.position] ?? sessionAttempt)
    : null;
  const sessionSlug = sessionData?.summary.status.sessionSlug ?? null;
  const replayLimit = sessionData?.progress.audioReplayLimit ?? null;
  const playbackExhausted =
    currentItem !== null &&
    replayLimit !== null &&
    currentItem.playedCount >= replayLimit + 1;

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
    const latest = new Map<number, VocabAttempt>();
    for (const attempt of data.attempts) {
      const previous = latest.get(attempt.position);
      if (!previous || attempt.submissionNo > previous.submissionNo) {
        latest.set(attempt.position, attempt);
      }
    }
    setLastAttemptByPosition(Object.fromEntries(latest));
  };

  const handleStart = async () => {
    if (recoveryState !== 'done') return;
    clearPollTimer();
    setActionError(null);
    setMicNote(null);
    setAudioUrl(null);
    setLastAttemptByPosition({});
    releaseRecording();
    setIsBusy(true);
    const creationKey =
      readStoredValue(pendingCreationKey) ?? makeIdempotencyKey('voc-create');
    writeStoredValue(pendingCreationKey, creationKey);
    try {
      const { data, etag } = await m05Client.createVocabSession(
        {
          unitSlug,
          scenarioSlug,
        },
        creationKey,
      );
      etagRef.current = etag;
      setSessionData(data);
      setActivePosition(data.progress.currentPosition ?? 1);
      writeStoredValue(storageKey, data.summary.status.sessionSlug);
      writeStoredValue(pendingCreationKey, null);
      setPhase('active');
    } catch (err) {
      if (
        err instanceof ApiProblemError &&
        err.status >= 400 &&
        err.status < 500
      ) {
        writeStoredValue(pendingCreationKey, null);
      }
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
        if (audioRef.current.getAttribute('src') !== data.url) {
          audioRef.current.src = data.url;
        }
        void audioRef.current.play().catch(() => {
          // Autoplay may be blocked; user can use AudioPlayer controls.
        });
      }
    } catch (err) {
      if (err instanceof ApiProblemError && err.code === 'RETRY_NOT_ALLOWED') {
        await refreshSession(sessionSlug).catch(() => {});
        setActionError(copy.vocab.audioLimitReached);
      } else {
        setActionError(
          err instanceof Error ? err.message : copy.practice.stateErrorTitle,
        );
      }
    } finally {
      setIsBusy(false);
    }
  };

  const submitRecordedAnswer = async () => {
    const pending = pendingAnswerRef.current;
    if (
      !sessionSlug ||
      !etagRef.current ||
      !currentItem ||
      !pending ||
      pending.position !== currentItem.position
    ) {
      return;
    }
    setActionError(null);
    setIsBusy(true);
    try {
      const { data, etag } = await m05Client.submitVocabAttempt(
        sessionSlug,
        currentItem.position,
        etagRef.current,
        pending.blob,
        pending.key,
      );
      if (etag) etagRef.current = etag;
      setLastAttemptByPosition((prev) => ({
        ...prev,
        [currentItem.position]: data,
      }));
      releaseRecording();
      await refreshSession(sessionSlug);
    } catch (err) {
      if (
        err instanceof ApiProblemError &&
        err.code === 'IDEMPOTENCY_CONFLICT'
      ) {
        pendingAnswerRef.current = {
          ...pending,
          key: makeIdempotencyKey('vat'),
        };
        await refreshSession(sessionSlug).catch(() => {});
        setActionError(
          locale === 'id'
            ? 'Permintaan sebelumnya berbeda. Rekaman tetap tersedia; kirim ulang sebagai percobaan baru.'
            : 'The previous request differed. Your recording is still available; submit it again as a new attempt.',
        );
      } else if (err instanceof ApiProblemError && err.status === 412) {
        await refreshSession(sessionSlug).catch(() => {});
        setActionError(copy.activity.staleSessionBody);
      } else if (
        err instanceof ApiProblemError &&
        err.code === 'RETRY_NOT_ALLOWED'
      ) {
        await refreshSession(sessionSlug).catch(() => {});
        setActionError(err.message || copy.activity.retryNotAllowedBody);
      } else {
        setActionError(
          err instanceof Error ? err.message : copy.practice.stateErrorTitle,
        );
      }
    } finally {
      setIsBusy(false);
    }
  };

  const handleStartRecording = async () => {
    if (
      isBusy ||
      isRecording ||
      !currentItem ||
      TERMINAL_ITEM_STATUSES.has(currentItem.status)
    ) {
      return;
    }
    setActionError(null);
    setMicNote(null);
    releaseRecording();
    const recorder = new BrowserAudioRecorder();
    recorderRef.current = recorder;
    const started = await recorder.start();
    if (!started.ok) {
      recorderRef.current = null;
      setMicNote(copy.vocab.recordingUnavailable);
      return;
    }
    setIsRecording(true);
  };

  const handleStopRecording = async () => {
    const recorder = recorderRef.current;
    if (!recorder) return;
    setIsRecording(false);
    try {
      const blob = await recorder.stop();
      if (recorder.lastError || blob.size <= 0) {
        releaseRecording();
        setMicNote(
          recorder.lastError
            ? copy.vocab.recordingFailed
            : copy.vocab.recordingEmpty,
        );
        return;
      }
      if (!currentItem) return;
      const objectUrl = globalThis.URL?.createObjectURL(blob) ?? null;
      if (objectUrl === null) {
        releaseRecording();
        setMicNote(copy.vocab.recordingFailed);
        return;
      }
      previewUrlRef.current = objectUrl;
      setPreviewUrl(objectUrl);
      pendingAnswerRef.current = {
        position: currentItem.position,
        key: makeIdempotencyKey('vat'),
        blob,
      };
    } catch {
      releaseRecording();
      setMicNote(copy.vocab.recordingFailed);
    }
  };

  const handleRecordAgain = () => {
    releaseRecording();
    void handleStartRecording();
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
    releaseRecording();
    setActionError(null);
    setIsBusy(true);
    try {
      const { etag } = await m05Client.cancelSession(
        sessionSlug,
        etagRef.current,
      );
      if (etag) etagRef.current = etag;
      writeStoredValue(storageKey, null);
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
    releaseRecording();
    // Preserve the authoritative session so the student can resume it.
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
      onExit={handleExit}
      confirmExit={phase === 'active'}
      layout="centered"
      voiceState={voiceState}
      controls={
        <div className="flex flex-wrap items-center justify-between gap-3">
          {phase === 'ready' ? (
            recoveryState === 'error' ? (
              <Button
                type="button"
                variant="outline"
                disabled={isBusy}
                onClick={() => setRecoveryNonce((value) => value + 1)}
              >
                <span>{copy.activity.recoveryRetryAction}</span>
              </Button>
            ) : (
              <Button
                type="button"
                disabled={isBusy || recoveryState !== 'done'}
                onClick={() => void handleStart()}
              >
                <Play className="size-4" aria-hidden="true" />
                <span>{copy.vocab.startAction}</span>
              </Button>
            )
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
                    releaseRecording();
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
                  disabled={
                    activePosition >= items.length ||
                    isRecording ||
                    !currentItem ||
                    !TERMINAL_ITEM_STATUSES.has(currentItem.status)
                  }
                  onClick={() => {
                    releaseRecording();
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

      {recoveryState === 'error' ? (
        <Alert variant="warning" title={copy.activity.recoveryErrorTitle}>
          <p>{copy.activity.recoveryErrorBody}</p>
        </Alert>
      ) : null}

      {micNote ? (
        <Alert
          variant="warning"
          title={locale === 'id' ? 'Rekaman mikrofon' : 'Microphone recording'}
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
            <div className="flex w-full flex-col gap-3">
              <div className="flex flex-wrap items-center gap-2.5">
                {currentItem.audioAvailable ? (
                  <Button
                    type="button"
                    variant="outline"
                    disabled={isBusy || isRecording || playbackExhausted}
                    className="w-full sm:w-auto"
                    onClick={() => void handlePlayReferenceAudio()}
                  >
                    <Volume2 className="size-4" aria-hidden="true" />
                    <span>{copy.vocab.audioPlayAction}</span>
                  </Button>
                ) : null}
                <span className="text-xs text-muted-foreground">
                  {copy.vocab.audioPlayedCount(currentItem.playedCount)}
                  {replayLimit !== null ? ` / ${replayLimit + 1}` : ''}
                </span>
                {playbackExhausted ? (
                  <span className="text-xs font-medium text-warning">
                    {copy.vocab.audioLimitReached}
                  </span>
                ) : null}

                {isRecording ? (
                  <Button
                    type="button"
                    variant="destructive"
                    disabled={isBusy}
                    className="w-full sm:w-auto"
                    onClick={() => void handleStopRecording()}
                  >
                    <Square className="size-4" aria-hidden="true" />
                    <span>{copy.vocab.stopRecordingAction}</span>
                  </Button>
                ) : previewUrl ? (
                  <>
                    <Button
                      type="button"
                      disabled={isBusy}
                      className="w-full sm:w-auto"
                      onClick={() => void submitRecordedAnswer()}
                    >
                      <CheckCircle2 className="size-4" aria-hidden="true" />
                      <span>{copy.vocab.submitRecordingAction}</span>
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      disabled={isBusy}
                      className="w-full sm:w-auto"
                      onClick={handleRecordAgain}
                    >
                      <Mic className="size-4" aria-hidden="true" />
                      <span>{copy.vocab.recordAgainAction}</span>
                    </Button>
                  </>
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
                    <span>{copy.vocab.recordAction}</span>
                  </Button>
                )}
              </div>

              {previewUrl ? (
                <div className="space-y-2">
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    {copy.vocab.previewLabel}
                  </p>
                  <AudioPlayer
                    src={previewUrl}
                    type="standard"
                    label={copy.vocab.previewLabel}
                    showLabel={false}
                    locale={locale}
                    allowSeeking
                    allowPlaybackRate={false}
                    allowVolumeControl
                    playbackScope="student-practice"
                  />
                </div>
              ) : null}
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
                <AudioPlayer
                  src={audioUrl}
                  type="standard"
                  label={copy.vocab.referenceLabel}
                  showLabel={false}
                  locale={locale}
                  audioRef={audioRef}
                  allowSeeking={replayLimit === null}
                  allowPlaybackRate={false}
                  allowVolumeControl
                  allowReplayAfterEnded={false}
                  playbackGrantKey={currentItem.playedCount}
                  playbackScope="student-practice"
                  className="mt-3"
                />
              ) : null}
            </div>

            {currentAttempt?.status === 'technical_failed' ? (
              <Alert variant="warning" title={copy.vocab.technicalFailureTitle}>
                <p>
                  {currentAttempt.feedback ?? copy.vocab.technicalFailureBody}
                </p>
              </Alert>
            ) : currentAttempt?.status === 'insufficient' ? (
              <Alert variant="warning" title={copy.vocab.insufficientTitle}>
                <p>{currentAttempt.feedback ?? copy.vocab.insufficientBody}</p>
              </Alert>
            ) : currentAttempt?.status === 'assessed' &&
              currentAttempt.meetsThreshold ? (
              <Alert variant="success" title={copy.vocab.passMarkerTitle}>
                <div className="space-y-1 text-sm">
                  {currentAttempt.itemScore !== null ? (
                    <p className="font-medium tabular-nums">
                      {locale === 'id' ? 'Skor pengucapan' : 'Score'}:{' '}
                      {currentAttempt.itemScore}
                    </p>
                  ) : null}
                  <p>{currentAttempt.feedback ?? copy.vocab.passMarkerBody}</p>
                </div>
              </Alert>
            ) : currentAttempt?.status === 'assessed' ? (
              currentItem.status === 'exhausted' ? (
                <Alert variant="warning" title={copy.vocab.exhaustedTitle}>
                  <div className="space-y-1 text-sm">
                    {currentAttempt.itemScore !== null ? (
                      <p className="font-medium tabular-nums">
                        {locale === 'id' ? 'Skor pengucapan' : 'Score'}:{' '}
                        {currentAttempt.itemScore}
                      </p>
                    ) : null}
                    <p>{currentAttempt.feedback ?? copy.vocab.exhaustedBody}</p>
                  </div>
                </Alert>
              ) : (
                <Alert variant="warning" title={copy.vocab.retryAvailableTitle}>
                  <div className="space-y-1 text-sm">
                    {currentAttempt.itemScore !== null ? (
                      <p className="font-medium tabular-nums">
                        {locale === 'id' ? 'Skor pengucapan' : 'Score'}:{' '}
                        {currentAttempt.itemScore}
                      </p>
                    ) : null}
                    <p>
                      {currentAttempt.feedback ?? copy.vocab.retryAvailableBody}
                    </p>
                  </div>
                </Alert>
              )
            ) : currentItem.status === 'in_progress' ? (
              <Alert variant="warning" title={copy.vocab.retryPromptTitle}>
                <p>{copy.vocab.retryPromptBody}</p>
              </Alert>
            ) : currentItem.status === 'passed' ? (
              <Alert variant="success" title={copy.vocab.passMarkerTitle}>
                <p>{copy.vocab.passMarkerBody}</p>
              </Alert>
            ) : currentItem.status === 'exhausted' ? (
              <Alert variant="warning" title={copy.vocab.exhaustedTitle}>
                <p>{copy.vocab.exhaustedBody}</p>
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
