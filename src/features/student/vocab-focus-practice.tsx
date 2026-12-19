'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  History,
  Info,
  LogOut,
  Mic,
  MicOff,
  PhoneOff,
  Play,
  RotateCcw,
} from 'lucide-react';
import { toast } from 'sonner';
import type {
  ScenarioPublic,
  SessionStatus,
  UnitPublic,
  VocabAttempt,
  VocabSession,
} from '@/contracts/dto';
import { cn } from '@/lib/ui/cn';
import { getUiCopy } from '@/lib/ui/i18n';
import { localeHref } from '@/features/application/locale';
import { useProtectedSession } from '@/features/application/protected-dashboard';
import {
  requestMicrophoneCheck,
  type MicReadinessStatus,
} from '@/features/conversation/mic-check';
import { splitSyntheticTitle } from '@/features/dashboard/dashboard-shared';
import {
  ApiProblemError,
  m02Client,
  makeIdempotencyKey,
} from '@/features/learning-content/api-client';
import {
  BrowserAudioRecorder,
  m05Client,
} from '@/features/vocab-focus/api-client';
import { SkipLink } from '@/components/layout/skip-link';
import {
  ActivityBadge,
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
import { Sheet } from '@/components/ui/sheet';
import { Heading, Text } from '@/components/ui/typography';
import { PracticeUnavailableState } from './practice-unavailable-state';
import { getStudentUiCopy } from './student-copy';
import { VocabItemPanel } from './vocab-item-panel';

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
  const uiCopy = getUiCopy(locale);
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
  const [sessionStatus, setSessionStatus] =
    React.useState<SessionStatus | null>(null);
  const [activePosition, setActivePosition] = React.useState<number>(1);
  const [lastAttemptByPosition, setLastAttemptByPosition] = React.useState<
    Record<number, VocabAttempt>
  >({});
  const [audioUrl, setAudioUrl] = React.useState<string | null>(null);
  const [isRecording, setIsRecording] = React.useState(false);
  const [recordingElapsedMs, setRecordingElapsedMs] = React.useState(0);
  const [recordingStream, setRecordingStream] =
    React.useState<MediaStream | null>(null);
  const [isBusy, setIsBusy] = React.useState(false);
  const [actionError, setActionError] = React.useState<string | null>(null);
  const [micNote, setMicNote] = React.useState<string | null>(null);
  const [micStatus, setMicStatus] = React.useState<MicReadinessStatus>('idle');
  const [cancelDialogOpen, setCancelDialogOpen] = React.useState(false);
  const [infoSheetOpen, setInfoSheetOpen] = React.useState(false);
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
    setRecordingStream(null);
    setRecordingElapsedMs(0);
    pendingAnswerRef.current = null;
    if (previewUrlRef.current !== null) {
      globalThis.URL?.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
    setPreviewUrl(null);
  }, []);

  React.useEffect(() => {
    if (!isRecording) return;
    const startedAt = Date.now();
    const timer = setInterval(() => {
      setRecordingElapsedMs(Date.now() - startedAt);
    }, 100);
    return () => clearInterval(timer);
  }, [isRecording]);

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
    if (!actionError) return;
    toast.error(copy.practice.stateErrorTitle, {
      id: `vocab-action-error-${actionError}`,
      description: actionError,
    });
  }, [actionError, copy.practice.stateErrorTitle]);

  React.useEffect(() => {
    if (!micNote) return;
    toast.warning(
      locale === 'id' ? 'Rekaman mikrofon' : 'Microphone recording',
      {
        id: `vocab-mic-note-${micNote}`,
        description: micNote,
      },
    );
  }, [micNote, locale]);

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
      setSessionStatus(data.summary.status);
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
        toast.info(copy.activity.resumeNoticeTitle, {
          id: `vocab-resume-${data.summary.status.sessionSlug}`,
          description: copy.activity.resumeNoticeBody,
        });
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
        title={copy.common.activityNames.vocab_focus}
        activityType="vocab_focus"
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
        title={copy.common.activityNames.vocab_focus}
        activityType="vocab_focus"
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
        title={copy.vocab.title}
        unitSlug={unitSlug}
        hasPublishedUnit={Boolean(publicUnit)}
        reason={copy.practice.unavailableScenario}
        locale={locale}
        activityType="vocab_focus"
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
        activityType="vocab_focus"
      />
    );
  }

  const items = sessionData?.progress.items ?? [];
  const targetCount =
    sessionData?.progress.targetItemCount ?? Math.max(1, items.length);
  const currentItem =
    items.find((item) => item.position === activePosition) ?? items[0] ?? null;
  const isCurrentItemTerminal =
    currentItem !== null && TERMINAL_ITEM_STATUSES.has(currentItem.status);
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

  const { isSynthetic, cleanTitle: cleanUnitTitle } = splitSyntheticTitle(
    publicUnit.title,
  );
  const scenarioSummary =
    publicScenario.context.brief ??
    publicScenario.summary ??
    publicScenario.context.setting ??
    '';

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
            : isCurrentItemTerminal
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
    const latest = new Map<number, VocabAttempt>();
    for (const attempt of data.attempts) {
      const previous = latest.get(attempt.position);
      if (!previous || attempt.submissionNo > previous.submissionNo) {
        latest.set(attempt.position, attempt);
      }
    }
    setLastAttemptByPosition(Object.fromEntries(latest));
  };

  const handleMicCheck = async () => {
    setMicStatus('checking');
    const result = await requestMicrophoneCheck();
    setMicStatus(result.status);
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
      setSessionStatus(data.summary.status);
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
      if (data.status === 'assessed' && data.meetsThreshold) {
        const detail = data.feedback ?? copy.vocab.passMarkerBody;
        const scoreSuffix =
          data.itemScore !== null
            ? ` (${copy.vocab.scoreLabel}: ${data.itemScore})`
            : '';
        toast.success(copy.vocab.passMarkerTitle, {
          id: `vocab-pass-${sessionSlug}-${currentItem.position}-${data.submissionNo}`,
          description: `${detail}${scoreSuffix}`,
        });
      }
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
    if (isBusy || isRecording || !currentItem || isCurrentItemTerminal) {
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
    setRecordingStream(recorder.activeStream);
    setRecordingElapsedMs(0);
    setIsRecording(true);
  };

  const handleStopRecording = async () => {
    const recorder = recorderRef.current;
    if (!recorder) return;
    setIsRecording(false);
    setRecordingStream(null);
    setRecordingElapsedMs(0);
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
        writeStoredValue(storageKey, null);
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
      const { data, etag } = await m05Client.cancelSession(
        sessionSlug,
        etagRef.current,
      );
      if (etag) etagRef.current = etag;
      setSessionStatus(data);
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
    if (phase === 'active') {
      toast.info(copy.vocab.sessionSavedTitle, {
        id: `vocab-saved-${sessionSlug ?? scenarioSlug}`,
        description: copy.vocab.sessionSavedBody,
      });
    }
    router.push(localeHref(`/app/learning/${publicUnit.slug}`, locale));
  };

  const isPositionReachable = (position: number) => {
    const item = items.find((entry) => entry.position === position);
    if (!item) return false;
    if (TERMINAL_ITEM_STATUSES.has(item.status)) return true;
    if (position === activePosition) return true;
    const prev = items.find((entry) => entry.position === position - 1);
    return !prev || TERMINAL_ITEM_STATUSES.has(prev.status);
  };

  const changePosition = (position: number) => {
    if (isBusy || isRecording || position === activePosition) return;
    if (!isPositionReachable(position)) return;
    releaseRecording();
    setAudioUrl(null);
    setActionError(null);
    setMicNote(null);
    setActivePosition(position);
  };

  const micMessage =
    micStatus === 'checking'
      ? copy.conversation.detail.micChecking
      : micStatus === 'ready'
        ? copy.conversation.detail.micReady
        : micStatus === 'denied'
          ? copy.conversation.detail.micDenied
          : micStatus === 'unsupported'
            ? copy.conversation.detail.micUnsupported
            : copy.conversation.detail.micPrompt;
  const MicIcon =
    micStatus === 'ready'
      ? CheckCircle2
      : micStatus === 'denied'
        ? MicOff
        : micStatus === 'unsupported'
          ? AlertCircle
          : Mic;

  const isSummaryPhase =
    phase === 'finishing' ||
    phase === 'assessment-pending' ||
    phase === 'completed' ||
    phase === 'cancelled';

  if (phase === 'active' && sessionData && currentItem) {
    const canGoNext =
      activePosition < items.length && !isRecording && isCurrentItemTerminal;

    return (
      <div className="application-surface relative flex h-dvh w-full flex-col overflow-hidden bg-background text-foreground">
        <SkipLink label={uiCopy.actions.skipToContent} />

        {/* Compact Studio Header matching Meet the Guest & Catch the Point */}
        <header className="shrink-0 border-b border-border/60 bg-card/85 px-3 py-2.5 pt-[max(0.625rem,env(safe-area-inset-top))] backdrop-blur-md sm:px-6">
          <div className="mx-auto flex w-full max-w-5xl flex-col gap-2">
            <div className="flex items-center justify-between gap-3">
              <div className="flex min-w-0 flex-1 items-center gap-2">
                <Heading
                  as="h1"
                  role="subsection"
                  className="min-w-0 truncate text-base font-semibold leading-snug tracking-tight sm:text-lg"
                >
                  {publicScenario.title}
                </Heading>
                {isSynthetic ? (
                  <Badge
                    variant="outline"
                    size="sm"
                    className="hidden shrink-0 sm:inline-flex"
                  >
                    {copy.learning.syntheticBadgeLabel}
                  </Badge>
                ) : null}
                <ActivityBadge
                  activityType="vocab_focus"
                  size="sm"
                  className="hidden shrink-0 sm:inline-flex"
                >
                  {copy.common.activityNames.vocab_focus}
                </ActivityBadge>
              </div>

              <Button
                type="button"
                variant="outline"
                size="sm"
                aria-label={copy.vocab.exitLabel}
                onClick={handleExit}
                className="w-11 shrink-0 gap-1.5 px-0 sm:w-auto sm:px-3"
              >
                <LogOut className="size-4" aria-hidden="true" />
                <span className="hidden sm:inline">{copy.vocab.exitLabel}</span>
              </Button>
            </div>

            <div className="flex items-center justify-between gap-2">
              <nav
                aria-label={copy.vocab.progressLabel(resolvedCount, targetCount)}
                className="flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto px-1 py-1.5"
              >
                <span className="hidden shrink-0 rounded-full border border-border/70 bg-muted/70 px-2.5 py-1 text-xs font-semibold tabular-nums text-foreground md:inline-flex">
                  {copy.vocab.progressLabel(resolvedCount, targetCount)}
                </span>
                <ol className="flex items-center gap-1.5">
                  {items.map((item) => {
                    const selected = activePosition === item.position;
                    const reachable = isPositionReachable(item.position);
                    const statusLabel = copy.vocab.itemStatusLabels[item.status];
                    return (
                      <li key={item.position} className="shrink-0">
                        <button
                          type="button"
                          aria-current={selected ? 'step' : undefined}
                          aria-label={`${copy.vocab.itemHeading(item.position, items.length)}: ${statusLabel}`}
                          disabled={!reachable || isRecording || isBusy}
                          onClick={() => changePosition(item.position)}
                          className={cn(
                            'inline-flex h-8 items-center gap-1 rounded-full border px-2.5 text-xs font-semibold tabular-nums transition-colors',
                            'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
                            'disabled:cursor-not-allowed disabled:opacity-60',
                            selected
                              ? 'border-[var(--activity-vocab-ink)] bg-[var(--activity-vocab-soft)] text-[var(--activity-vocab-ink)]'
                              : item.status === 'passed'
                                ? 'border-success/35 bg-success-subtle text-success-subtle-foreground'
                                : item.status === 'exhausted' ||
                                    item.status === 'failed'
                                  ? 'border-warning/35 bg-warning-subtle text-warning-subtle-foreground'
                                  : item.status === 'in_progress'
                                    ? 'border-[var(--activity-vocab-line)] bg-[var(--activity-vocab-soft)]/45 text-[var(--activity-vocab-ink)]'
                                    : 'border-border bg-background/70 text-muted-foreground hover:bg-muted hover:text-foreground',
                          )}
                        >
                          {item.status === 'passed' ? (
                            <Check
                              className="size-3 shrink-0"
                              aria-hidden="true"
                            />
                          ) : item.status === 'exhausted' ||
                            item.status === 'failed' ? (
                            <AlertCircle
                              className="size-3 shrink-0"
                              aria-hidden="true"
                            />
                          ) : item.status === 'in_progress' ? (
                            <RotateCcw
                              className="size-3 shrink-0"
                              aria-hidden="true"
                            />
                          ) : null}
                          <span>{item.position}</span>
                        </button>
                      </li>
                    );
                  })}
                </ol>
              </nav>

              <Button
                type="button"
                variant="outline"
                size="sm"
                aria-label={copy.vocab.rulesSheetTitle}
                onClick={() => setInfoSheetOpen(true)}
                className="w-11 shrink-0 gap-1.5 border-[var(--activity-vocab-line)] bg-[var(--activity-vocab-soft)]/40 px-0 text-[var(--activity-vocab-ink)] hover:bg-[var(--activity-vocab-soft)] sm:w-auto sm:px-3"
              >
                <Info className="size-4" aria-hidden="true" />
                <span className="hidden sm:inline">
                  {copy.vocab.rulesSheetTitle}
                </span>
              </Button>
            </div>
          </div>
        </header>

        {/* Main Focus Stage */}
        <main
          id="main-content"
          tabIndex={-1}
          className="relative min-h-0 flex-1 overflow-y-auto px-3 py-4 outline-none sm:px-6 sm:py-6"
        >
          <div className="mx-auto flex w-full max-w-2xl flex-col gap-3">
            <VocabItemPanel
              item={currentItem}
              totalItems={items.length}
              currentAttempt={currentAttempt}
              copy={copy}
              locale={locale}
              isBusy={isBusy}
              isRecording={isRecording}
              isItemTerminal={isCurrentItemTerminal}
              audioUrl={audioUrl}
              previewUrl={previewUrl}
              replayLimit={replayLimit}
              playbackExhausted={playbackExhausted}
              recordingElapsedMs={recordingElapsedMs}
              recordingStream={recordingStream}
              onPlayReferenceAudio={() => void handlePlayReferenceAudio()}
              onStartRecording={() => void handleStartRecording()}
              onStopRecording={() => void handleStopRecording()}
              onRecordAgain={handleRecordAgain}
              onSubmitRecording={() => void submitRecordedAnswer()}
              audioRef={audioRef}
            />
          </div>
        </main>

        {/* Floating Action Dock matching Meet the Guest & Catch the Point */}
        <div className="shrink-0 px-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-2">
          <div
            role="group"
            aria-label={copy.vocab.progressLabel(resolvedCount, targetCount)}
            className="mx-auto grid w-full max-w-md grid-cols-2 items-center gap-2.5 rounded-[var(--radius-panel)] border border-border/70 bg-card/90 p-2.5 shadow-[var(--shadow-raised)] backdrop-blur-md sm:flex sm:w-fit sm:max-w-full sm:flex-wrap sm:justify-center sm:gap-3 sm:rounded-full sm:px-3 sm:py-2"
          >
            <Button
              type="button"
              variant="outline"
              size="xs"
              disabled={activePosition <= 1 || isRecording || isBusy}
              onClick={() => changePosition(Math.max(1, activePosition - 1))}
              className={cn(
                'w-full sm:w-auto sm:px-3.5 sm:text-[0.82rem] sm:[&_svg]:size-4',
                !canGoNext && 'col-span-2 sm:col-span-1',
              )}
            >
              <ChevronLeft className="size-4" aria-hidden="true" />
              <span className="sm:hidden">
                {uiCopy.patterns.pagination.previous}
              </span>
              <span className="hidden sm:inline">
                {copy.vocab.previousItemAction}
              </span>
            </Button>

            {canGoNext ? (
              <Button
                type="button"
                variant="outline"
                size="xs"
                disabled={isBusy}
                onClick={() =>
                  changePosition(Math.min(items.length, activePosition + 1))
                }
                className="w-full sm:w-auto sm:px-3.5 sm:text-[0.82rem] sm:[&_svg]:size-4"
              >
                <span className="sm:hidden">
                  {uiCopy.patterns.pagination.next}
                </span>
                <span className="hidden sm:inline">
                  {copy.vocab.nextItemAction}
                </span>
                <ChevronRight className="size-4" aria-hidden="true" />
              </Button>
            ) : null}

            {allResolved ? (
              <Button
                type="button"
                size="xs"
                tone="vocab-focus"
                disabled={isBusy || isRecording}
                onClick={() => void handleFinishSession()}
                className="col-span-2 w-full sm:col-span-1 sm:w-auto sm:px-3.5 sm:text-[0.82rem] sm:[&_svg]:size-4"
              >
                <CheckCircle2 className="size-4" aria-hidden="true" />
                <span>{copy.vocab.finishAction}</span>
              </Button>
            ) : null}

            <Button
              type="button"
              variant="destructive"
              size="xs"
              onClick={() => setCancelDialogOpen(true)}
              className="col-span-2 w-full sm:col-span-1 sm:w-auto sm:px-3.5 sm:text-[0.82rem] sm:[&_svg]:size-4"
            >
              <PhoneOff className="size-4" aria-hidden="true" />
              <span className="sm:hidden">
                {copy.vocab.cancelCompactLabel}
              </span>
              <span className="hidden sm:inline">
                {copy.practice.cancelSessionAction}
              </span>
            </Button>
          </div>
        </div>

        {/* Side Sheet for Scenario Context & Rules */}
        <Sheet
          open={infoSheetOpen}
          onOpenChange={setInfoSheetOpen}
          side="right"
          title={copy.vocab.rulesSheetTitle}
          description={cleanUnitTitle}
          closeLabel={uiCopy.actions.close}
          className="w-[min(23rem,90vw)]"
        >
          <dl className="space-y-5 text-sm">
            {isSynthetic ? (
              <div>
                <Badge variant="outline">
                  {copy.learning.syntheticBadgeLabel}
                </Badge>
              </div>
            ) : null}

            {scenarioSummary ? (
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  {copy.conversation.contextSummaryLabel}
                </dt>
                <dd className="mt-1.5 text-pretty leading-relaxed text-foreground">
                  {scenarioSummary}
                </dd>
              </div>
            ) : null}

            <div>
              <dt className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                {copy.vocab.structureTitle}
              </dt>
              <dd className="mt-2">
                <ol className="space-y-2">
                  {copy.vocab.structureItems.map((line, index) => (
                    <li
                      key={line}
                      className="flex items-start gap-2.5 text-pretty leading-relaxed text-foreground"
                    >
                      <span
                        aria-hidden="true"
                        className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full border border-[var(--activity-vocab-line)] bg-[var(--activity-vocab-soft)] text-[11px] font-semibold tabular-nums text-[var(--activity-vocab-ink)]"
                      >
                        {index + 1}
                      </span>
                      <span className="min-w-0 flex-1 text-xs leading-relaxed">
                        {line}
                      </span>
                    </li>
                  ))}
                </ol>
              </dd>
            </div>

            <div>
              <dt className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                {copy.vocab.policyNoticeTitle}
              </dt>
              <dd className="mt-2">
                <div className="flex items-center gap-2 rounded-lg border border-border/70 bg-muted/40 px-3 py-2 text-xs font-medium text-foreground">
                  <Clock
                    className="size-3.5 shrink-0 text-[var(--activity-vocab-ink)]"
                    aria-hidden="true"
                  />
                  <span>
                    {replayLimit !== null
                      ? copy.vocab.rulesReplayLimit(replayLimit + 1)
                      : copy.vocab.rulesNoReplayLimit}
                  </span>
                </div>
              </dd>
            </div>
          </dl>
        </Sheet>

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
      </div>
    );
  }

  if (isSummaryPhase) {
    const isCancelled = phase === 'cancelled';
    const isCompleted = phase === 'completed';
    const assessmentStatus = sessionStatus?.assessmentStatus ?? null;
    const totalCount = items.length > 0 ? items.length : targetCount;
    const isFullSubmission = totalCount > 0 && resolvedCount >= totalCount;

    const summaryTitle = isCancelled
      ? copy.practice.sessionCancelledTitle
      : copy.vocab.completedTitle;

    const summaryBody = isCancelled
      ? copy.vocab.cancelledBody
      : isCompleted && assessmentStatus
        ? copy.common.assessmentStatuses[assessmentStatus]
        : isFullSubmission
          ? copy.vocab.completedAllBody
          : copy.vocab.completedEarlyBody(resolvedCount, totalCount);

    const segmentItems = Array.from({ length: totalCount }, (_, index) => {
      const slot = items.find((item) => item.position === index + 1);
      return slot?.status ?? (index < resolvedCount ? 'passed' : 'pending');
    });

    const timelineSteps = [
      {
        key: 'submitted',
        state: 'done' as const,
        title: copy.vocab.summarySteps.submittedTitle,
        detail: copy.vocab.summarySteps.submittedDetail(
          resolvedCount,
          totalCount,
        ),
      },
      {
        key: 'evaluating',
        state: isCompleted ? ('done' as const) : ('active' as const),
        title: copy.vocab.summarySteps.evaluatingTitle,
        detail: isCompleted
          ? assessmentStatus
            ? copy.common.assessmentStatuses[assessmentStatus]
            : copy.conversation.statusLabels.finished
          : copy.vocab.summarySteps.evaluatingDetail,
      },
      {
        key: 'result',
        state: isCompleted ? ('done' as const) : ('upcoming' as const),
        title: copy.vocab.summarySteps.resultTitle,
        detail: copy.vocab.summarySteps.resultDetail,
      },
    ];

    return (
      <div className="application-surface relative flex h-dvh max-h-screen w-full flex-col overflow-hidden bg-background text-foreground">
        <SkipLink label={uiCopy.actions.skipToContent} />
        <main
          id="main-content"
          tabIndex={-1}
          className="flex min-h-0 flex-1 items-center justify-center px-4 py-3 outline-none sm:py-4"
        >
          <div className="max-h-full w-full max-w-md overflow-hidden rounded-[var(--radius-panel)] border border-border bg-card shadow-[var(--shadow-raised)]">
            <div
              className={cn(
                'flex flex-col items-center border-b border-border/60 px-5 py-4 text-center sm:px-6 sm:py-5',
                isCancelled
                  ? 'bg-warning-subtle/35'
                  : 'bg-[var(--activity-vocab-soft)]/35',
              )}
            >
              <Heading
                as="h1"
                role="section"
                className="text-balance text-xl font-bold tracking-tight sm:text-2xl"
              >
                {summaryTitle}
              </Heading>
              <Text role="supporting" className="mt-1.5 max-w-sm">
                {summaryBody}
              </Text>
            </div>

            <div className="space-y-3 p-4 sm:p-5">
              <div className="rounded-[var(--radius-card)] border border-border/70 bg-muted/35 p-3.5">
                <div className="min-w-0">
                  <p className="text-xs font-medium text-muted-foreground">
                    {cleanUnitTitle}
                  </p>
                  <p className="mt-0.5 text-sm font-semibold leading-snug text-foreground">
                    {publicScenario.title}
                  </p>
                </div>

                <div className="my-2.5 h-px bg-border/60" />

                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-muted-foreground">
                    {copy.common.activityNames.vocab_focus}
                  </span>
                  <span className="text-sm font-bold tabular-nums text-foreground">
                    {resolvedCount} / {totalCount}
                  </span>
                </div>

                <div
                  className="mt-2 grid gap-1.5"
                  style={{
                    gridTemplateColumns: `repeat(${Math.max(1, totalCount)}, minmax(0, 1fr))`,
                  }}
                  role="img"
                  aria-label={`${resolvedCount} / ${totalCount}`}
                >
                  {segmentItems.map((status, index) => (
                    <span
                      key={index}
                      className={cn(
                        'h-1.5 rounded-full transition-colors',
                        status === 'passed'
                          ? isCancelled
                            ? 'bg-warning'
                            : 'bg-success'
                          : status === 'exhausted'
                            ? 'bg-warning'
                            : status === 'failed'
                              ? 'bg-destructive'
                              : status === 'skipped'
                                ? 'bg-[var(--activity-vocab-ink)]'
                                : 'bg-border/70',
                      )}
                    />
                  ))}
                </div>
              </div>

              {!isCancelled ? (
                <ol className="space-y-2.5 rounded-[var(--radius-card)] border border-border/70 bg-background/40 p-3.5">
                  {timelineSteps.map((step, index) => {
                    const isLast = index === timelineSteps.length - 1;
                    return (
                      <li
                        key={step.key}
                        className="relative flex items-start gap-3"
                      >
                        {!isLast ? (
                          <span
                            aria-hidden="true"
                            className={cn(
                              'absolute bottom-[-10px] left-[11px] top-6 w-px',
                              step.state === 'done'
                                ? 'bg-[var(--activity-vocab-line)]'
                                : 'bg-border/70',
                            )}
                          />
                        ) : null}

                        <span
                          aria-hidden="true"
                          className={cn(
                            'relative mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full border',
                            step.state === 'done' &&
                              'border-[var(--activity-vocab-line)] bg-[var(--activity-vocab-soft)] text-[var(--activity-vocab-ink)]',
                            step.state === 'active' &&
                              'border-warning/40 bg-warning-subtle text-warning',
                            step.state === 'upcoming' &&
                              'border-border bg-muted/50 text-muted-foreground',
                          )}
                        >
                          {step.state === 'done' ? (
                            <Check className="size-3.5" />
                          ) : step.state === 'active' ? (
                            <Clock className="size-3.5" />
                          ) : (
                            <span className="size-1.5 rounded-full bg-current" />
                          )}
                        </span>

                        <div className="min-w-0">
                          <p
                            className={cn(
                              'text-xs font-semibold leading-tight',
                              step.state === 'upcoming'
                                ? 'text-muted-foreground'
                                : 'text-foreground',
                            )}
                          >
                            {step.title}
                          </p>
                          <p className="mt-0.5 text-xs leading-snug text-muted-foreground">
                            {step.detail}
                          </p>
                        </div>
                      </li>
                    );
                  })}
                </ol>
              ) : null}

              <div className="flex flex-col gap-2 pt-1">
                {sessionSlug ? (
                  <Button asChild tone="vocab-focus" className="w-full">
                    <Link
                      href={localeHref(`/app/history/${sessionSlug}`, locale)}
                    >
                      <History className="size-4" aria-hidden="true" />
                      <span>{copy.practice.viewSessionRecord}</span>
                    </Link>
                  </Button>
                ) : null}

                <div className="flex flex-col gap-2 sm:grid sm:grid-cols-2">
                  <Button
                    type="button"
                    variant="outline"
                    className="w-full"
                    disabled={isBusy}
                    onClick={() => void handleStart()}
                  >
                    <RotateCcw className="size-4" aria-hidden="true" />
                    <span>{copy.practice.startNewAttempt}</span>
                  </Button>

                  <Button asChild variant="ghost" className="w-full">
                    <Link
                      href={localeHref(
                        `/app/learning/${publicUnit.slug}`,
                        locale,
                      )}
                    >
                      <span>{copy.practice.returnToUnit}</span>
                    </Link>
                  </Button>
                </div>
              </div>
            </div>
          </div>
        </main>
      </div>
    );
  }

  return (
    <PracticeFrame
      title={copy.common.activityNames.vocab_focus}
      subtitle={cleanUnitTitle}
      activityType="vocab_focus"
      progressLabel={undefined}
      locale={locale}
      onExit={handleExit}
      confirmExit={false}
      layout="centered"
      voiceState={voiceState}
      headerSlot={
        <div className="mx-auto flex w-full max-w-2xl flex-wrap items-center gap-2.5">
          <Heading
            as="h1"
            role="page"
            className="max-w-4xl text-balance text-2xl font-bold leading-tight tracking-tight sm:text-3xl"
          >
            {publicScenario.title}
          </Heading>
          {isSynthetic ? (
            <Badge variant="outline">{copy.learning.syntheticBadgeLabel}</Badge>
          ) : null}
        </div>
      }
      controls={undefined}
    >
      {recoveryState === 'checking' ? (
        <Alert variant="info" title={copy.activity.recoveryCheckingLabel}>
          <p>{copy.activity.recoveryCheckingLabel}</p>
        </Alert>
      ) : null}

      {recoveryState === 'error' ? (
        <Alert variant="destructive" title={copy.activity.recoveryErrorTitle}>
          <p>{copy.activity.recoveryErrorBody}</p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="mt-2"
            onClick={() => setRecoveryNonce((nonce) => nonce + 1)}
          >
            <span>{copy.activity.recoveryRetryAction}</span>
          </Button>
        </Alert>
      ) : null}

      <SectionCard
        title={copy.conversation.contextTitle}
        description={copy.vocab.policyNoticeBody}
      >
        <dl className="space-y-5 text-sm">
          {scenarioSummary ? (
            <div>
              <dt className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                {copy.conversation.contextSummaryLabel}
              </dt>
              <dd className="mt-1.5 max-w-prose text-pretty leading-relaxed text-foreground">
                {scenarioSummary}
              </dd>
            </div>
          ) : null}

          <div>
            <dt className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              {copy.vocab.title}
            </dt>
            <dd className="mt-2">
              <ActivityBadge activityType="vocab_focus">
                {copy.common.activityNames.vocab_focus}
              </ActivityBadge>
            </dd>
          </div>
        </dl>
      </SectionCard>

      <SectionCard
        title={copy.vocab.structureTitle}
        description={copy.vocab.policyNoticeTitle}
      >
        <ol className="space-y-2.5 text-sm text-foreground">
          {copy.vocab.structureItems.map((line, index) => (
            <li
              key={line}
              className="flex items-start gap-2.5 text-pretty leading-relaxed"
            >
              <span
                aria-hidden="true"
                className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full border border-border bg-muted/70 text-[11px] font-semibold tabular-nums text-muted-foreground"
              >
                {index + 1}
              </span>
              <span className="min-w-0 flex-1">{line}</span>
            </li>
          ))}
        </ol>
      </SectionCard>

      <SectionCard
        title={copy.conversation.detail.micCheckTitle}
        description={copy.conversation.policyNoteBody}
      >
        <div className="space-y-5">
          <div
            role="status"
            aria-live="polite"
            className={cn(
              'flex flex-col gap-3 rounded-xl border px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between',
              micStatus === 'ready'
                ? 'border-[var(--activity-vocab-line)] bg-[var(--activity-vocab-soft)] text-[var(--activity-vocab-ink)]'
                : micStatus === 'denied' || micStatus === 'unsupported'
                  ? 'border-warning/40 bg-warning-subtle text-foreground'
                  : 'border-border/70 bg-muted/40 text-foreground',
            )}
          >
            <div className="flex min-w-0 items-start gap-3">
              <span
                className={cn(
                  'flex size-9 shrink-0 items-center justify-center rounded-full',
                  micStatus === 'ready'
                    ? 'bg-[color:var(--activity-vocab-ink)] text-[color:var(--activity-vocab-soft)]'
                    : 'bg-background text-foreground',
                )}
              >
                <MicIcon className="size-4" aria-hidden="true" />
              </span>
              <p className="min-w-0 self-center text-sm leading-relaxed">
                {micMessage}
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              loading={micStatus === 'checking'}
              loadingLabel={copy.conversation.detail.micChecking}
              onClick={() => void handleMicCheck()}
              className="shrink-0 self-start sm:self-center"
            >
              <Mic className="size-4" aria-hidden="true" />
              <span>{copy.conversation.detail.micCheckAction}</span>
            </Button>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-3 border-t border-border/60 pt-4">
            <Button
              type="button"
              size="lg"
              tone="vocab-focus"
              className="w-full sm:w-auto"
              loading={isBusy}
              disabled={isBusy || recoveryState !== 'done'}
              onClick={() => void handleStart()}
            >
              <Play className="size-4" aria-hidden="true" />
              <span>{copy.vocab.startAction}</span>
            </Button>
          </div>
        </div>
      </SectionCard>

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
