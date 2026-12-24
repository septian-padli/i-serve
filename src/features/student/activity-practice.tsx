'use client';

import { Heading, Text } from '@/components/ui/typography';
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
  Volume2,
} from 'lucide-react';
import type {
  ActivityLimits,
  ActivitySession,
  AnswerSubmission,
  QuestionSlot,
  ScenarioPublic,
  SessionStatus,
  UnitPublic,
} from '@/contracts/dto';
import { cn } from '@/lib/ui/cn';
import { localeHref } from '@/features/application/locale';
import { useProtectedSession } from '@/features/application/protected-dashboard';
import { splitSyntheticTitle } from '@/features/dashboard/dashboard-shared';
import {
  requestMicrophoneCheck,
  type MicReadinessStatus,
} from '@/features/conversation/mic-check';
import {
  ApiProblemError,
  makeIdempotencyKey,
} from '@/features/learning-content/api-client';
import {
  BrowserAudioRecorder,
  m04Client,
} from '@/features/activity/api-client';
import { SkipLink } from '@/components/layout/skip-link';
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
import { Sheet } from '@/components/ui/sheet';
import { toast } from 'sonner';
import { getUiCopy } from '@/lib/ui/i18n';
import { PracticeUnavailableState } from './practice-unavailable-state';
import { usePracticeContent } from './use-practice-content';
import { ActivityQuestionPanel } from './activity-question-panel';
import { activityHref } from './student-helpers';
import { getStudentUiCopy, type StudentUiCopy } from './student-copy';
import {
  isStoredRecordingOwnedBy,
  recordingScopeKey,
} from './activity-recording';
import { useQueryClient } from '@tanstack/react-query';
import { notifyStudentSessionMutation } from './student-cache';
import { subscribeAssessmentPolling } from '@/lib/query/assessment-polling';
import { isSignedReadUrlUsable } from '@/lib/media/signed-read-url';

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
type StoredSlotRecording = {
  blob: Blob;
  url: string | null;
  durationMs: number | null;
  signature: string;
  /** Owner of the recording: profile + attempt/session + question. */
  scope: string;
  position: number;
};
function sessionStorageKey(
  profileSlug: string,
  unitSlug: string,
  scenarioSlug: string,
): string {
  return `${STORAGE_KEY_PREFIX}:${profileSlug}:${unitSlug}:${scenarioSlug}`;
}
function creationStorageKey(
  profileSlug: string,
  unitSlug: string,
  scenarioSlug: string,
): string {
  return `${STORAGE_KEY_PREFIX}:creating:${profileSlug}:${unitSlug}:${scenarioSlug}`;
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
    // Storage may be unavailable; backend recovery still works.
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
        Number((limits.maxAnswerDurationMs / 1000).toFixed(3)),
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
  const { locale, profile } = useProtectedSession();
  const copy = getStudentUiCopy(locale);
  const queryClient = useQueryClient();
  const storageKey = sessionStorageKey(profile.slug, unitSlug, scenarioSlug);
  const pendingCreationKey = creationStorageKey(
    profile.slug,
    unitSlug,
    scenarioSlug,
  );

  const { publicUnit, publicScenario, loadState, retry } = usePracticeContent({
    unitSlug,
    scenarioSlug,
    initialUnit,
    initialScenario,
  });

  const [phase, setPhase] = React.useState<ActivityPhase>('ready');
  const [sessionData, setSessionData] = React.useState<ActivitySession | null>(
    null,
  );
  const [sessionStatus, setSessionStatus] =
    React.useState<SessionStatus | null>(null);
  const [activeSlot, setActiveSlot] = React.useState<number>(1);
  const [audioGrant, setAudioGrant] = React.useState<{
    id: number;
    url: string;
  } | null>(null);
  const audioGrantSeqRef = React.useRef(0);
  const audioUrl = audioGrant?.url ?? null;
  const [previewUrl, setPreviewUrl] = React.useState<string | null>(null);
  const [isRecording, setIsRecording] = React.useState(false);
  const [isStartingRecording, setIsStartingRecording] = React.useState(false);
  const [isStoppingRecording, setIsStoppingRecording] = React.useState(false);
  const [isBusy, setIsBusy] = React.useState(false);
  const [recoveryState, setRecoveryState] = React.useState<
    'checking' | 'done' | 'error'
  >('checking');
  const [recoveryNonce, setRecoveryNonce] = React.useState(0);
  const [prerequisiteRequired, setPrerequisiteRequired] = React.useState(false);
  const [actionError, setActionError] = React.useState<string | null>(null);
  const [inlineError, setInlineError] = React.useState<string | null>(null);
  const [eligibilityBlocked, setEligibilityBlocked] = React.useState(false);
  const [playbackError, setPlaybackError] = React.useState<string | null>(null);
  const [playbackErrorMode, setPlaybackErrorMode] = React.useState<
    'autoplay' | 'media' | null
  >(null);
  const [selectedBoolean, setSelectedBoolean] = React.useState<boolean | null>(
    null,
  );
  const [cancelDialogOpen, setCancelDialogOpen] = React.useState(false);
  const [infoSheetOpen, setInfoSheetOpen] = React.useState(false);
  const [micStatus, setMicStatus] = React.useState<MicReadinessStatus>('idle');
  const [recordingElapsedMs, setRecordingElapsedMs] = React.useState(0);
  const [recordingStream, setRecordingStream] =
    React.useState<MediaStream | null>(null);

  const etagRef = React.useRef<string | null>(null);
  const recorderRef = React.useRef<BrowserAudioRecorder | null>(null);
  const recordedBlobRef = React.useRef<Blob | null>(null);
  const recordedDurationRef = React.useRef<number | null>(null);
  const recordedSignatureRef = React.useRef<string | null>(null);
  const recordedPositionRef = React.useRef<number | null>(null);
  const previewUrlRef = React.useRef<string | null>(null);
  const slotRecordingsRef = React.useRef(
    new Map<number, StoredSlotRecording>(),
  );
  const sessionSlugRef = React.useRef<string | null>(null);
  const recordingScopeRef = React.useRef<string | null>(null);
  const sessionEpochRef = React.useRef(0);
  const audioRef = React.useRef<HTMLAudioElement | null>(null);
  const inFlightRef = React.useRef(false);
  const mountedRef = React.useRef(true);
  const recorderTransitionRef = React.useRef(false);
  const activeSlotRef = React.useRef(activeSlot);
  const recordingSeqRef = React.useRef(0);
  const pendingAnswerRef = React.useRef<{
    key: string;
    position: number;
    signature: string;
  } | null>(null);
  const recordLimitTimerRef = React.useRef<ReturnType<
    typeof setTimeout
  > | null>(null);
  const pendingAutoplayRef = React.useRef(false);
  const pollStopRef = React.useRef<(() => void) | null>(null);

  const clearPollTimer = React.useCallback(() => {
    pollStopRef.current?.();
    pollStopRef.current = null;
  }, []);

  const clearRecordLimitTimer = React.useCallback(() => {
    if (recordLimitTimerRef.current !== null) {
      clearTimeout(recordLimitTimerRef.current);
      recordLimitTimerRef.current = null;
    }
  }, []);

  const applySlotRecording = React.useCallback((position: number) => {
    const currentScope = recordingScopeRef.current;
    const candidate = slotRecordingsRef.current.get(position) ?? null;
    const stored =
      candidate && isStoredRecordingOwnedBy(candidate, currentScope, position)
        ? candidate
        : null;
    if (candidate && stored === null) {
      if (candidate.url !== null) {
        globalThis.URL?.revokeObjectURL(candidate.url);
      }
      slotRecordingsRef.current.delete(position);
    }
    const url = stored?.url ?? null;
    previewUrlRef.current = url;
    recordedBlobRef.current = stored?.blob ?? null;
    recordedDurationRef.current = stored?.durationMs ?? null;
    recordedSignatureRef.current = stored?.signature ?? null;
    recordedPositionRef.current = stored ? position : null;
    setPreviewUrl(url);
  }, []);

  const releaseAllPreviews = React.useCallback((syncState = true) => {
    sessionEpochRef.current += 1;
    for (const stored of slotRecordingsRef.current.values()) {
      if (stored.url !== null) globalThis.URL?.revokeObjectURL(stored.url);
    }
    slotRecordingsRef.current.clear();
    previewUrlRef.current = null;
    recordedBlobRef.current = null;
    recordedDurationRef.current = null;
    recordedSignatureRef.current = null;
    recordedPositionRef.current = null;
    if (syncState) setPreviewUrl(null);
  }, []);

  const stopRecorder = React.useCallback(() => {
    clearRecordLimitTimer();
    recorderRef.current?.cleanup();
    recorderRef.current = null;
    setIsRecording(false);
    setRecordingStream(null);
    setRecordingElapsedMs(0);
  }, [clearRecordLimitTimer]);

  const syncSessionIdentity = React.useCallback(
    (slug: string | null) => {
      const nextScope = slug ? recordingScopeKey(profile.slug, slug) : null;
      sessionSlugRef.current = slug;
      if (recordingScopeRef.current === nextScope) return;
      recordingScopeRef.current = nextScope;
      sessionEpochRef.current += 1;
      pendingAnswerRef.current = null;
      pendingAutoplayRef.current = false;
      recorderTransitionRef.current = false;
      stopRecorder();
      setIsStartingRecording(false);
      setIsStoppingRecording(false);
      releaseAllPreviews();
      setAudioGrant(null);
      setPlaybackError(null);
    },
    [profile.slug, releaseAllPreviews, stopRecorder],
  );
  const currentSessionSlug = sessionData?.summary.status.sessionSlug ?? null;
  React.useEffect(() => {
    syncSessionIdentity(currentSessionSlug);
  }, [currentSessionSlug, syncSessionIdentity]);

  React.useEffect(() => {
    if (!isRecording) return;
    const startedAt = Date.now();
    const id = setInterval(() => {
      setRecordingElapsedMs(Date.now() - startedAt);
    }, 100);
    return () => clearInterval(id);
  }, [isRecording]);

  React.useEffect(() => {
    let cancelled = false;
    const applyRestored = (
      data: ActivitySession,
      etag: string | null,
    ): boolean => {
      if (cancelled) return false;
      if (
        data.summary.unitSlug !== unitSlug ||
        data.summary.scenarioSlug !== scenarioSlug ||
        !RESUMABLE_INTERACTION_STATUSES.has(
          data.summary.status.interactionStatus,
        )
      ) {
        writeStoredValue(storageKey, null);
        return false;
      }
      etagRef.current = etag;
      syncSessionIdentity(data.summary.status.sessionSlug);
      setSessionData(data);
      setSessionStatus(data.summary.status);
      const position = data.progress.currentPosition ?? 1;
      setActiveSlot(position);
      setSelectedBoolean(
        data.progress.questions.find((slot) => slot.position === position)
          ?.acceptedValue ?? null,
      );
      writeStoredValue(storageKey, data.summary.status.sessionSlug);
      setPhase('active');
      toast.info(copy.activity.resumeNoticeTitle, {
        id: `activity-resume-${data.summary.status.sessionSlug}`,
        description: copy.activity.resumeNoticeBody,
      });
      setRecoveryState('done');
      return true;
    };

    const recover = async () => {
      setRecoveryState('checking');
      const storedSlug = readStoredValue(storageKey);
      if (storedSlug) {
        try {
          const { data, etag } = await m04Client.getActivitySession(storedSlug);
          if (cancelled) return;
          if (applyRestored(data, etag)) return;
        } catch (err) {
          if (cancelled) return;
          if (
            err instanceof ApiProblemError &&
            err.status >= 400 &&
            err.status < 500
          ) {
            writeStoredValue(storageKey, null);
            if (err.status === 401 || err.status === 403) {
              setRecoveryState('done');
              return;
            }
          } else {
            setRecoveryState('error');
            return;
          }
        }
      }
      try {
        const page = await m04Client.listOwnHistory({
          unitSlug,
          scenarioSlug,
          activityType: 'activity',
          limit: 100,
        });
        if (cancelled) return;
        const candidate = page.items.find(
          (item) =>
            item.unitSlug === unitSlug &&
            item.scenarioSlug === scenarioSlug &&
            RESUMABLE_INTERACTION_STATUSES.has(item.status.interactionStatus),
        );
        if (!candidate) {
          setRecoveryState('done');
          return;
        }
        const { data, etag } = await m04Client.getActivitySession(
          candidate.status.sessionSlug,
        );
        if (cancelled) return;
        if (!applyRestored(data, etag)) setRecoveryState('done');
      } catch (err) {
        if (cancelled) return;
        if (
          err instanceof ApiProblemError &&
          err.status >= 400 &&
          err.status < 500
        ) {
          setRecoveryState('done');
        } else {
          setRecoveryState('error');
        }
      }
    };
    void recover();
    return () => {
      cancelled = true;
    };
  }, [storageKey, unitSlug, scenarioSlug, recoveryNonce]);

  React.useEffect(() => {
    activeSlotRef.current = activeSlot;
  }, [activeSlot]);

  React.useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      clearPollTimer();
      clearRecordLimitTimer();
      recorderRef.current?.cleanup();
      recorderRef.current = null;
      releaseAllPreviews(false);
      recordedPositionRef.current = null;
    };
  }, [clearPollTimer, clearRecordLimitTimer, releaseAllPreviews]);

  const activePlayedCount =
    sessionData?.progress.questions.find(
      (entry) => entry.position === activeSlot,
    )?.playedCount ?? 0;

  React.useEffect(() => {
    if (!audioGrant) return;
    const element = audioRef.current;
    if (!element) return;
    if (element.getAttribute('src') !== audioGrant.url) {
      element.src = audioGrant.url;
    }
    if (pendingAutoplayRef.current) {
      pendingAutoplayRef.current = false;
      void element.play().catch(() => {
        setPlaybackErrorMode('autoplay');
        setPlaybackError(copy.activity.playbackErrorBody);
      });
    }
  }, [audioGrant, activePlayedCount, copy.activity.playbackErrorBody]);

  React.useEffect(() => {
    if (!actionError) return;
    toast.error(copy.practice.stateErrorTitle, {
      id: `activity-action-error-${actionError}`,
      description: actionError,
    });
  }, [actionError, copy.practice.stateErrorTitle]);

  React.useEffect(() => {
    if (!inlineError) return;
    toast.error(copy.practice.stateErrorTitle, {
      id: `activity-inline-error-${inlineError}`,
      description: inlineError,
    });
  }, [inlineError, copy.practice.stateErrorTitle]);

  React.useEffect(() => {
    if (!playbackError) return;
    toast.warning(copy.activity.playbackErrorTitle, {
      id: `activity-playback-error-${activeSlot}`,
      description: playbackError,
    });
  }, [playbackError, activeSlot, copy.activity.playbackErrorTitle]);

  const pollAssessmentUntilTerminal = React.useCallback(
    (slug: string, initialDelayMs = 1000) => {
      clearPollTimer();
      pollStopRef.current = subscribeAssessmentPolling({
        scope: { profileSlug: profile.slug, role: 'student' },
        sessionSlug: slug,
        initialDelayMs,
        fetchStatus: (signal) => m04Client.getSessionStatus(slug, { signal }),
        onStatus: (data, etag) => {
          if (etag) etagRef.current = etag;
          setSessionStatus(data);
        },
        onTerminal: (data) => {
          writeStoredValue(storageKey, null);
          notifyStudentSessionMutation(queryClient, profile.slug, slug);
          setPhase(
            data.interactionStatus === 'cancelled' ? 'cancelled' : 'completed',
          );
        },
      });
    },
    [clearPollTimer, storageKey, queryClient, profile.slug],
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
          onRetry={retry}
          locale={locale}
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
  if (eligibilityBlocked) {
    return (
      <PracticeUnavailableState
        title={publicScenario.title}
        unitSlug={unitSlug}
        hasPublishedUnit
        reason={copy.practice.insufficientQuestions}
        locale={locale}
        activityType="activity"
      />
    );
  }
  const slots: QuestionSlot[] = sessionData?.progress.questions ?? [];
  const acceptedCount = sessionData?.progress.acceptedCount ?? 0;
  const activeSlotObj = slots.find((s) => s.position === activeSlot) ?? null;
  const isSlotPlayed = (activeSlotObj?.playedCount ?? 0) > 0;
  const isSlotAccepted = activeSlotObj?.accepted ?? false;
  const allowResubmit =
    (sessionData?.limits.maxAnswerSubmissions ?? null) !== 1;
  const sessionSlug = currentSessionSlug;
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

  const refreshSession = async (slug: string): Promise<ActivitySession> => {
    const { data, etag } = await m04Client.getActivitySession(slug);
    if (
      !mountedRef.current ||
      (sessionSlugRef.current !== null && sessionSlugRef.current !== slug)
    ) {
      return data;
    }
    if (etag) etagRef.current = etag;
    setSessionData(data);
    setSessionStatus(data.summary.status);
    if (
      TERMINAL_INTERACTION_STATUSES.has(data.summary.status.interactionStatus)
    ) {
      writeStoredValue(storageKey, null);
      writeStoredValue(pendingCreationKey, null);
    }
    const slot = data.progress.questions.find(
      (entry) => entry.position === activeSlotRef.current,
    );
    if (slot?.accepted) setSelectedBoolean(slot.acceptedValue);
    return data;
  };

  const applyLocalSubmission = (
    position: number,
    submission: AnswerSubmission,
  ) => {
    setSessionData((previous) => {
      if (!previous) return previous;
      const questions = previous.progress.questions.map((slot) =>
        slot.position === position
          ? {
              ...slot,
              accepted: true,
              acceptedValue:
                submission.answerType === 'boolean'
                  ? submission.booleanValue
                  : null,
            }
          : slot,
      );
      return {
        ...previous,
        progress: {
          questions,
          acceptedCount: questions.filter((slot) => slot.accepted).length,
          currentPosition:
            questions.find((slot) => !slot.accepted)?.position ?? null,
        },
      };
    });
    if (
      submission.answerType === 'boolean' &&
      submission.booleanValue !== null
    ) {
      setSelectedBoolean(submission.booleanValue);
    }
  };

  const completeAcceptedAnswer = async (
    slug: string,
    position: number,
    submission: AnswerSubmission,
  ) => {
    if (
      !mountedRef.current ||
      sessionSlugRef.current !== slug ||
      activeSlotRef.current !== position
    ) {
      return;
    }
    pendingAnswerRef.current = null;
    const isBooleanAnswer =
      slots.find((slot) => slot.position === position)?.answerType ===
      'boolean';
    toast.success(copy.activity.answerRecordedBadge, {
      id: `activity-answer-${slug}-${position}`,
      description: isBooleanAnswer
        ? copy.activity.booleanAcceptedBody
        : copy.activity.audioAcceptedBody,
    });
    let updatedQuestions = slots.map((slot) =>
      slot.position === position
        ? {
            ...slot,
            accepted: true,
            acceptedValue:
              submission.answerType === 'boolean'
                ? submission.booleanValue
                : null,
          }
        : slot,
    );
    try {
      const fresh = await refreshSession(slug);
      if (sessionSlugRef.current !== slug) return;
      updatedQuestions = fresh.progress.questions;
    } catch {
      if (sessionSlugRef.current !== slug) return;
      applyLocalSubmission(position, submission);
    }
    if (
      !mountedRef.current ||
      sessionSlugRef.current !== slug ||
      activeSlotRef.current !== position
    ) {
      return;
    }
    const nextUnanswered =
      updatedQuestions.find(
        (slot) => slot.position > position && !slot.accepted,
      ) ?? updatedQuestions.find((slot) => !slot.accepted);
    if (nextUnanswered) {
      pendingAutoplayRef.current = false;
      setAudioGrant(null);
      setPlaybackError(null);
      setActionError(null);
      setInlineError(null);
      stopRecorder();
      applySlotRecording(nextUnanswered.position);
      setSelectedBoolean(nextUnanswered.acceptedValue ?? null);
      setActiveSlot(nextUnanswered.position);
    }
  };

  const handleStart = async () => {
    if (inFlightRef.current) {
      setActionError(copy.activity.duplicateSubmitBody);
      return;
    }
    if (recoveryState === 'checking') return;
    inFlightRef.current = true;
    clearPollTimer();
    setActionError(null);
    setInlineError(null);
    setPrerequisiteRequired(false);
    setEligibilityBlocked(false);
    setAudioGrant(null);
    setPlaybackError(null);
    setIsBusy(true);
    const creationKey =
      readStoredValue(pendingCreationKey) ?? makeIdempotencyKey('act');
    writeStoredValue(pendingCreationKey, creationKey);
    try {
      const { data, etag } = await m04Client.createActivitySession(
        { unitSlug, scenarioSlug },
        creationKey,
      );
      if (!mountedRef.current) return;
      etagRef.current = etag;
      syncSessionIdentity(data.summary.status.sessionSlug);
      setSessionData(data);
      setSessionStatus(data.summary.status);
      const position = data.progress.currentPosition ?? 1;
      setActiveSlot(position);
      setSelectedBoolean(
        data.progress.questions.find((slot) => slot.position === position)
          ?.acceptedValue ?? null,
      );
      writeStoredValue(pendingCreationKey, null);
      writeStoredValue(storageKey, data.summary.status.sessionSlug);
      setRecoveryState('done');
      setPhase('active');
    } catch (err) {
      if (
        err instanceof ApiProblemError &&
        err.code === 'CONVERSATION_PREREQUISITE_REQUIRED'
      ) {
        setPrerequisiteRequired(true);
        setActionError(null);
        toast.error(copy.activity.prerequisiteBody);
      } else if (
        err instanceof ApiProblemError &&
        err.code === 'READINESS_FAILED' &&
        err.issues.some((issue) =>
          [
            'INSUFFICIENT_QUESTION_CATEGORIES',
            'INSUFFICIENT_QUESTIONS',
            'CONTEXTUAL_ELIGIBILITY_INSUFFICIENT_CANDIDATES',
          ].includes(issue.code),
        )
      ) {
        setEligibilityBlocked(true);
        setActionError(null);
      } else {
        const message =
          err instanceof Error ? err.message : copy.practice.stateErrorTitle;
        setActionError(message);
      }
    } finally {
      inFlightRef.current = false;
      setIsBusy(false);
    }
  };

  const handlePlayAudio = async () => {
    if (!sessionSlug || !etagRef.current) return;
    if (inFlightRef.current) return;
    const position = activeSlotRef.current;
    const requestScope = recordingScopeRef.current;
    const isCurrentGrant = () =>
      mountedRef.current &&
      recordingScopeRef.current === requestScope &&
      sessionSlugRef.current === sessionSlug &&
      activeSlotRef.current === position;
    inFlightRef.current = true;
    setActionError(null);
    setPlaybackError(null);
    setIsBusy(true);
    try {
      const requestGrant = () =>
        m04Client.playQuestionAudio(sessionSlug, position, etagRef.current!);
      let response: Awaited<ReturnType<typeof requestGrant>>;
      try {
        response = await requestGrant();
      } catch (err) {
        if (!(err instanceof ApiProblemError) || err.status !== 412) throw err;
        try {
          const refreshed = await refreshSession(sessionSlug);
          if (!isCurrentGrant()) return;
          const slot = refreshed.progress.questions.find(
            (entry) => entry.position === position,
          );
          if (
            !etagRef.current ||
            !slot ||
            slot.accepted ||
            refreshed.summary.status.sessionSlug !== sessionSlug ||
            !RESUMABLE_INTERACTION_STATUSES.has(
              refreshed.summary.status.interactionStatus,
            )
          ) {
            setActionError(copy.activity.staleSessionBody);
            return;
          }
        } catch {
          if (isCurrentGrant()) {
            setActionError(copy.activity.staleSessionBody);
          }
          return;
        }
        if (!isCurrentGrant()) return;
        response = await requestGrant();
      }
      if (!isCurrentGrant()) return;
      const { data, etag } = response;
      if (etag) etagRef.current = etag;
      if (
        !isSignedReadUrlUsable({
          url: data.url,
          expiresAt: data.expiresAt,
        })
      ) {
        setAudioGrant(null);
        setPlaybackError(copy.activity.playbackErrorBody);
        return;
      }
      pendingAutoplayRef.current = true;
      audioGrantSeqRef.current += 1;
      setAudioGrant({ id: audioGrantSeqRef.current, url: data.url });
      try {
        await refreshSession(sessionSlug);
      } catch {
        // The signed URL is already valid for playback.
      }
    } catch (err) {
      if (!isCurrentGrant()) return;
      if (err instanceof ApiProblemError && err.status === 412) {
        try {
          await refreshSession(sessionSlug);
        } catch {
          // The localized stale-session message remains actionable offline.
        }
        if (isCurrentGrant()) setActionError(copy.activity.staleSessionBody);
      } else {
        setActionError(
          err instanceof Error ? err.message : copy.practice.stateErrorTitle,
        );
      }
    } finally {
      inFlightRef.current = false;
      if (mountedRef.current) setIsBusy(false);
    }
  };

  const handlePlaybackError = () => {
    setPlaybackErrorMode('media');
    setPlaybackError(copy.activity.playbackErrorBody);
  };
  const handleRetryPlayback = () => {
    const mode = playbackErrorMode;
    setPlaybackError(null);
    setPlaybackErrorMode(null);
    if (mode === 'autoplay') {
      // Retry the already-granted audio inside this user gesture; never spend
      // another playback grant just because autoplay was blocked.
      const element = audioRef.current;
      if (!element) return;
      void element.play().catch(() => {
        setPlaybackErrorMode('autoplay');
        setPlaybackError(copy.activity.playbackErrorBody);
      });
      return;
    }
    // Media failures need a fresh authorized grant so replay counting stays
    // authoritative on the server.
    void handlePlayAudio();
  };

  const submitAnswerForActiveSlot = async (options: {
    position: number;
    signature: string;
    keyPrefix: string;
    submit: (
      slug: string,
      etag: string,
      key: string,
    ) => Promise<{ data: AnswerSubmission; etag: string | null }>;
  }) => {
    const slug = sessionSlug;
    const etag = etagRef.current;
    if (!slug || !etag) return;
    if (!mountedRef.current || sessionSlugRef.current !== slug) {
      return;
    }
    if (inFlightRef.current) {
      setInlineError(copy.activity.duplicateSubmitBody);
      return;
    }
    const requestScope = recordingScopeRef.current;
    const isCurrent = () =>
      mountedRef.current &&
      sessionSlugRef.current === slug &&
      recordingScopeRef.current === requestScope;
    let pending = pendingAnswerRef.current;
    if (
      !pending ||
      pending.position !== options.position ||
      pending.signature !== options.signature
    ) {
      pending = {
        key: makeIdempotencyKey(options.keyPrefix),
        position: options.position,
        signature: options.signature,
      };
      pendingAnswerRef.current = pending;
    }
    const operationKey = pending.key;
    inFlightRef.current = true;
    setActionError(null);
    setInlineError(null);
    setIsBusy(true);
    try {
      let result: { data: AnswerSubmission; etag: string | null };
      try {
        result = await options.submit(slug, etag, operationKey);
        if (!isCurrent()) return;
      } catch (err) {
        const status = err instanceof ApiProblemError ? err.status : null;
        if (status === null || status >= 500 || status === 412) {
          try {
            const found = await m04Client.lookupAnswer(
              slug,
              options.position,
              operationKey,
            );
            if (!isCurrent()) return;
            await completeAcceptedAnswer(slug, options.position, found);
            return;
          } catch {
            // Not committed under this key, or network still unavailable.
          }
          if (!isCurrent()) return;
          if (status === 412) {
            pendingAnswerRef.current = null;
            try {
              await refreshSession(slug);
            } catch {
              // The caller sees the stale-session guidance below.
            }
            if (isCurrent()) setInlineError(copy.activity.staleSessionBody);
            return;
          }
          setInlineError(copy.activity.uploadErrorBody);
          setActionError(
            err instanceof Error ? err.message : copy.activity.uploadErrorBody,
          );
          return;
        }
        if (!isCurrent()) return;
        if (err instanceof ApiProblemError) {
          if (err.code === 'MEDIA_NOT_SUPPORTED') {
            pendingAnswerRef.current = null;
            setInlineError(copy.activity.unsupportedFormatBody);
            setActionError(err.message);
            return;
          }
          if (err.code === 'RETRY_NOT_ALLOWED') {
            pendingAnswerRef.current = null;
            setInlineError(copy.activity.retryNotAllowedBody);
            setActionError(err.message);
            return;
          }
          if (err.code === 'IDEMPOTENCY_CONFLICT') {
            pendingAnswerRef.current = null;
            try {
              await refreshSession(slug);
            } catch {
              // Guidance below still applies.
            }
            setInlineError(copy.activity.staleSessionBody);
            setActionError(err.message);
            return;
          }
          if (err.status === 422) {
            pendingAnswerRef.current = null;
            setInlineError(err.message || copy.activity.uploadErrorBody);
            setActionError(err.message);
            return;
          }
        }
        throw err;
      }
      if (!isCurrent()) return;
      if (result.etag) etagRef.current = result.etag;
      await completeAcceptedAnswer(slug, options.position, result.data);
    } catch (err) {
      if (!isCurrent()) return;
      setInlineError(copy.activity.uploadErrorBody);
      setActionError(
        err instanceof Error ? err.message : copy.activity.uploadErrorBody,
      );
    } finally {
      inFlightRef.current = false;
      if (mountedRef.current) setIsBusy(false);
    }
  };

  const handleSelectBoolean = (value: boolean) => {
    if (inFlightRef.current || (isSlotAccepted && !allowResubmit)) return;
    setSelectedBoolean(value);
  };

  const handleSubmitBoolean = () => {
    if (selectedBoolean === null || inFlightRef.current) return;
    if (isSlotAccepted && !allowResubmit) return;
    if (isSlotAccepted && selectedBoolean === activeSlotObj?.acceptedValue)
      return;
    const value = selectedBoolean;
    const position = activeSlot;
    void submitAnswerForActiveSlot({
      position,
      signature: `boolean:${value}`,
      keyPrefix: 'bool',
      submit: (slug, etag, key) =>
        m04Client.submitBooleanAnswer(slug, position, etag, value, key),
    });
  };

  const stopActiveRecording = async () => {
    const recorder = recorderRef.current;
    if (!recorder || recorderTransitionRef.current) return;
    const scopeAtStop = recordingScopeRef.current;
    const epochAtStop = sessionEpochRef.current;
    const slotPosition = recordedPositionRef.current;
    clearRecordLimitTimer();
    setActionError(null);
    setInlineError(null);
    setIsRecording(false);
    setRecordingStream(null);
    setRecordingElapsedMs(0);
    recorderTransitionRef.current = true;
    setIsStoppingRecording(true);
    try {
      const blob = await recorder.stop();
      const isStillCurrent =
        mountedRef.current &&
        scopeAtStop !== null &&
        recordingScopeRef.current === scopeAtStop &&
        sessionEpochRef.current === epochAtStop &&
        slotPosition !== null &&
        activeSlotRef.current === slotPosition;
      if (!mountedRef.current) return;
      if (blob.size === 0) {
        if (!isStillCurrent) return;
        const code = recorder.lastError;
        setInlineError(
          code === 'unsupported_recording_format' ||
            code === 'recording_too_large'
            ? copy.activity.unsupportedFormatBody
            : code === 'empty_recording' || code === 'no_active_recording'
              ? copy.activity.emptyRecordingBody
              : copy.activity.micErrorBody,
        );
        return;
      }
      if (!isStillCurrent || slotPosition === null || scopeAtStop === null) {
        return;
      }
      const durationMs = recorder.lastDurationMs;
      const signature = `audio:${++recordingSeqRef.current}`;
      const previous = slotRecordingsRef.current.get(slotPosition);
      if (previous?.url) globalThis.URL?.revokeObjectURL(previous.url);
      const url = globalThis.URL?.createObjectURL(blob) ?? null;
      slotRecordingsRef.current.set(slotPosition, {
        blob,
        url,
        durationMs,
        signature,
        scope: scopeAtStop,
        position: slotPosition,
      });
      recordedPositionRef.current = slotPosition;
      recordedDurationRef.current = durationMs;
      recordedSignatureRef.current = signature;
      recordedBlobRef.current = blob;
      previewUrlRef.current = url;
      setPreviewUrl(url);
    } finally {
      if (recorderRef.current === recorder || recorderRef.current === null) {
        if (recorderRef.current === recorder) recorderRef.current = null;
        recorderTransitionRef.current = false;
        if (mountedRef.current) {
          setIsStartingRecording(false);
          setIsStoppingRecording(false);
        }
      }
    }
  };

  const handleStartRecording = async () => {
    if (
      inFlightRef.current ||
      recorderTransitionRef.current ||
      isRecording ||
      (isSlotAccepted && !allowResubmit)
    ) {
      return;
    }
    setActionError(null);
    setInlineError(null);
    recorderTransitionRef.current = true;
    const positionAtStart = activeSlotRef.current;
    const scopeAtStart = recordingScopeRef.current;
    const epochAtStart = sessionEpochRef.current;
    setIsStartingRecording(true);
    const recorder = new BrowserAudioRecorder();
    recorderRef.current = recorder;
    try {
      const res = await recorder.start();
      const isStillCurrent =
        mountedRef.current &&
        scopeAtStart !== null &&
        recordingScopeRef.current === scopeAtStart &&
        sessionEpochRef.current === epochAtStart &&
        activeSlotRef.current === positionAtStart;
      if (!isStillCurrent || !res.ok) {
        recorder.cleanup();
        if (recorderRef.current === recorder) recorderRef.current = null;
        if (isStillCurrent && !res.ok) {
          setInlineError(`${copy.activity.micErrorBody} (${res.reason})`);
        }
        return;
      }
      recordedPositionRef.current = positionAtStart;
      setRecordingStream(recorder.activeStream);
      setRecordingElapsedMs(0);
      setIsRecording(true);
      const limitMs = sessionData?.limits.maxAnswerDurationMs ?? null;
      if (limitMs !== null) {
        recordLimitTimerRef.current = setTimeout(() => {
          void stopActiveRecording();
        }, limitMs);
      }
    } finally {
      if (recorderRef.current === recorder || recorderRef.current === null) {
        recorderTransitionRef.current = false;
        if (mountedRef.current) setIsStartingRecording(false);
      }
    }
  };

  const handleStopRecording = async () => {
    await stopActiveRecording();
  };

  const handleRecordAgain = () => {
    if (inFlightRef.current || recorderTransitionRef.current) return;
    setInlineError(null);
    void handleStartRecording();
  };

  const handleSubmitAudio = () => {
    if (
      inFlightRef.current ||
      recorderTransitionRef.current ||
      isRecording ||
      isStartingRecording ||
      (isSlotAccepted && !allowResubmit)
    ) {
      return;
    }
    const position = activeSlotRef.current;
    const scope = recordingScopeRef.current;
    const stored = slotRecordingsRef.current.get(position);
    const blob = recordedBlobRef.current;
    if (
      !stored ||
      !blob ||
      blob.size === 0 ||
      !isStoredRecordingOwnedBy(stored, scope, position) ||
      activeSlotRef.current !== position ||
      recordedPositionRef.current !== position ||
      stored.blob !== blob ||
      recordedSignatureRef.current !== stored.signature
    ) {
      setInlineError(copy.activity.emptyRecordingBody);
      return;
    }
    const { durationMs, signature } = stored;
    void submitAnswerForActiveSlot({
      position,
      signature,
      keyPrefix: 'ans',
      submit: (slug, etag, key) =>
        m04Client.submitAnswer(
          slug,
          position,
          etag,
          stored.blob,
          key,
          durationMs,
        ),
    });
  };

  const handleFinishAll = async () => {
    if (!sessionSlug || !etagRef.current || acceptedCount !== 5) return;
    if (inFlightRef.current || recorderTransitionRef.current) return;
    const finishSlug = sessionSlug;
    const finishScope = recordingScopeRef.current;
    const isCurrentFinish = () =>
      mountedRef.current &&
      sessionSlugRef.current === finishSlug &&
      recordingScopeRef.current === finishScope;
    setActionError(null);
    setPhase('finishing');
    try {
      const { data, etag } = await m04Client.finishSession(
        finishSlug,
        etagRef.current,
      );
      if (!isCurrentFinish()) return;
      if (etag) etagRef.current = etag;
      setSessionStatus(data);
      writeStoredValue(storageKey, null);
      notifyStudentSessionMutation(queryClient, profile.slug, finishSlug);
      pendingAnswerRef.current = null;
      stopRecorder();
      releaseAllPreviews();
      setPhase('assessment-pending');
      pollAssessmentUntilTerminal(finishSlug, data.pollAfterMs ?? 1000);
    } catch (err) {
      if (!isCurrentFinish()) return;
      setPhase('active');
      setActionError(
        err instanceof Error ? err.message : copy.practice.stateErrorTitle,
      );
    }
  };

  const handleCancelConfirm = async () => {
    const cancelSlug = sessionSlug;
    const cancelScope = recordingScopeRef.current;
    clearPollTimer();
    setCancelDialogOpen(false);
    setActionError(null);
    setInlineError(null);
    pendingAnswerRef.current = null;
    recorderTransitionRef.current = false;
    setIsStoppingRecording(false);
    stopRecorder();
    releaseAllPreviews();
    if (cancelSlug && etagRef.current) {
      try {
        const { data, etag } = await m04Client.cancelSession(
          cancelSlug,
          etagRef.current,
        );
        if (
          mountedRef.current &&
          sessionSlugRef.current === cancelSlug &&
          recordingScopeRef.current === cancelScope
        ) {
          if (etag) etagRef.current = etag;
          setSessionStatus(data);
          notifyStudentSessionMutation(queryClient, profile.slug, cancelSlug);
        }
      } catch {
        // Best-effort cancel.
      }
    }
    if (!mountedRef.current) return;
    writeStoredValue(storageKey, null);
    writeStoredValue(pendingCreationKey, null);
    setPhase('cancelled');
  };

  const handleExit = () => {
    clearPollTimer();
    pendingAnswerRef.current = null;
    recorderTransitionRef.current = false;
    setIsStoppingRecording(false);
    stopRecorder();
    releaseAllPreviews();
    router.push(localeHref(`/app/learning/${publicUnit.slug}`, locale));
  };

  const firstUnansweredPosition =
    slots.find((slot) => !slot.accepted)?.position ?? null;

  const isSlotReachable = (position: number) => {
    const slot = slots.find((entry) => entry.position === position);
    if (!slot) return false;
    if (slot.accepted) return true;
    return (
      firstUnansweredPosition !== null && position === firstUnansweredPosition
    );
  };

  const changeSlot = (position: number) => {
    if (
      inFlightRef.current ||
      recorderTransitionRef.current ||
      isRecording ||
      isStartingRecording
    ) {
      return;
    }
    if (!isSlotReachable(position)) return;
    pendingAutoplayRef.current = false;
    setAudioGrant(null);
    setPlaybackError(null);
    setActionError(null);
    setInlineError(null);
    stopRecorder();
    applySlotRecording(position);
    setSelectedBoolean(
      slots.find((slot) => slot.position === position)?.acceptedValue ?? null,
    );
    setActiveSlot(position);
  };

  const handleMicCheck = async () => {
    setMicStatus('checking');
    const result = await requestMicrophoneCheck();
    setMicStatus(result.status);
  };

  const scenarioSummary =
    publicScenario.context.brief ??
    publicScenario.summary ??
    publicScenario.context.setting ??
    '';
  const { isSynthetic, cleanTitle: cleanUnitTitle } = splitSyntheticTitle(
    publicUnit.title,
  );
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
  const structureItems = [copy.activity.structureBody, ...constraints];
  const uiCopy = getUiCopy(locale);
  const isSummaryPhase =
    phase === 'finishing' ||
    phase === 'assessment-pending' ||
    phase === 'completed' ||
    phase === 'cancelled';

  if (phase === 'active' && sessionData) {
    return (
      <div className="application-surface relative flex h-dvh w-full flex-col overflow-hidden bg-background text-foreground">
        <SkipLink label={uiCopy.actions.skipToContent} />

        {/* Compact Studio Header matching Meet the Guest */}
        <header className="shrink-0 border-b border-border/60 bg-card/85 px-3 py-2.5 pt-[max(0.625rem,env(safe-area-inset-top))] backdrop-blur-md sm:px-6">
          <div className="mx-auto flex w-full max-w-5xl flex-col gap-2">
            {/* Row 1: Title + badges on left, Exit on right */}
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
                <Badge
                  variant="ai-activity"
                  size="sm"
                  className="hidden shrink-0 sm:inline-flex"
                >
                  {copy.common.activityNames.activity}
                </Badge>
              </div>

              <Button
                type="button"
                variant="destructive"
                size="sm"
                aria-label={copy.practice.cancelSessionAction}
                onClick={() => setCancelDialogOpen(true)}
                className="w-11 shrink-0 gap-1.5 px-0 sm:w-auto sm:px-3"
              >
                <LogOut className="size-4" aria-hidden="true" />
                <span className="hidden sm:inline">
                  {copy.practice.cancelSessionAction}
                </span>
              </Button>
            </div>

            {/* Row 2: Slim Q1–Q5 Stepper + Info/Limits Sheet Trigger */}
            <div className="flex items-center justify-between gap-2">
              <nav
                aria-label={copy.activity.progressLabel(acceptedCount)}
                className="flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto px-1 py-1.5"
              >
                <span className="hidden shrink-0 rounded-full border border-border/70 bg-muted/70 px-2.5 py-1 text-xs font-semibold tabular-nums text-foreground md:inline-flex">
                  {copy.activity.progressLabel(acceptedCount)}
                </span>
                <ol className="flex items-center gap-1.5">
                  {slots.map((slot) => {
                    const answered = slot.accepted;
                    const played = slot.playedCount > 0;
                    const selected = activeSlot === slot.position;
                    const reachable = isSlotReachable(slot.position);
                    return (
                      <li key={slot.position} className="shrink-0">
                        <button
                          type="button"
                          aria-current={selected ? 'step' : undefined}
                          aria-label={`${copy.activity.slotHeading(slot.position)}: ${
                            answered
                              ? copy.activity.answerRecordedBadge
                              : played
                                ? copy.activity.audioPlayedBadge
                                : copy.activity.answerPendingBadge
                          }`}
                          disabled={
                            !reachable ||
                            isRecording ||
                            isBusy ||
                            isStartingRecording
                          }
                          onClick={() => changeSlot(slot.position)}
                          className={cn(
                            'inline-flex h-8 items-center gap-1 rounded-full border px-2.5 text-xs font-semibold tabular-nums transition-colors',
                            'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
                            'disabled:cursor-not-allowed disabled:opacity-60',
                            selected
                              ? 'border-[var(--activity-ai-ink)] bg-[var(--activity-ai-soft)] text-[var(--activity-ai-ink)]'
                              : answered
                                ? 'border-[var(--activity-ai-line)] bg-[var(--activity-ai-soft)]/45 text-[var(--activity-ai-ink)]'
                                : 'border-border bg-background/70 text-muted-foreground hover:bg-muted hover:text-foreground',
                          )}
                        >
                          {answered ? (
                            <Check
                              className="size-3 shrink-0"
                              aria-hidden="true"
                            />
                          ) : played ? (
                            <Volume2
                              className="size-3 shrink-0"
                              aria-hidden="true"
                            />
                          ) : null}
                          <span>Q{slot.position}</span>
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
                aria-label={copy.activity.constraintsTitle}
                onClick={() => setInfoSheetOpen(true)}
                className="w-11 shrink-0 gap-1.5 border-[var(--activity-ai-line)] bg-[var(--activity-ai-soft)]/40 px-0 text-[var(--activity-ai-ink)] hover:bg-[var(--activity-ai-soft)] sm:w-auto sm:px-3"
              >
                <Info className="size-4" aria-hidden="true" />
                <span className="hidden sm:inline">
                  {copy.activity.constraintsTitle}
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
            {activeSlotObj ? (
              <ActivityQuestionPanel
                slot={activeSlotObj}
                activeSlot={activeSlot}
                copy={copy}
                locale={locale}
                isBusy={isBusy || isStoppingRecording}
                isRecording={isRecording}
                isStartingRecording={isStartingRecording}
                allowResubmit={allowResubmit}
                audioUrl={audioUrl}
                audioGrantKey={
                  audioGrant
                    ? `${sessionSlug ?? ''}:${activeSlot}:${audioGrant.id}`
                    : null
                }
                previewUrl={previewUrl}
                replayLimit={sessionData.limits.replayLimit ?? null}
                maxAnswerDurationMs={
                  sessionData.limits.maxAnswerDurationMs ?? null
                }
                recordingElapsedMs={recordingElapsedMs}
                recordingStream={recordingStream}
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
        </main>

        {/* Floating Action Dock matching Meet the Guest */}
        <div className="shrink-0 px-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-2">
          <div
            role="group"
            aria-label={copy.activity.progressLabel(acceptedCount)}
            className="mx-auto grid w-full max-w-md grid-cols-2 items-center gap-2.5 rounded-[var(--radius-panel)] border border-border/70 bg-card/90 p-2.5 shadow-[var(--shadow-raised)] backdrop-blur-md sm:flex sm:w-fit sm:max-w-full sm:flex-wrap sm:justify-center sm:gap-3 sm:rounded-full sm:px-3 sm:py-2"
          >
            <Button
              type="button"
              variant="outline"
              size="xs"
              disabled={
                activeSlot <= 1 || isRecording || isBusy || isStartingRecording
              }
              onClick={() => changeSlot(Math.max(1, activeSlot - 1))}
              className={cn(
                'w-full sm:w-auto sm:px-3.5 sm:text-[0.82rem] sm:[&_svg]:size-4',
                !(isSlotAccepted && activeSlot < 5) &&
                  'col-span-2 sm:col-span-1',
              )}
            >
              <ChevronLeft className="size-4" aria-hidden="true" />
              <span className="sm:hidden">
                {uiCopy.patterns.pagination.previous}
              </span>
              <span className="hidden sm:inline">
                {copy.activity.previousSlot}
              </span>
            </Button>

            {isSlotAccepted && activeSlot < 5 ? (
              <Button
                type="button"
                variant="outline"
                size="xs"
                disabled={
                  !isSlotReachable(activeSlot + 1) ||
                  isRecording ||
                  isBusy ||
                  isStartingRecording
                }
                onClick={() => changeSlot(Math.min(5, activeSlot + 1))}
                className="w-full sm:w-auto sm:px-3.5 sm:text-[0.82rem] sm:[&_svg]:size-4"
              >
                <span className="sm:hidden">
                  {uiCopy.patterns.pagination.next}
                </span>
                <span className="hidden sm:inline">
                  {copy.activity.nextSlot}
                </span>
                <ChevronRight className="size-4" aria-hidden="true" />
              </Button>
            ) : null}

            {acceptedCount === 5 ? (
              <Button
                type="button"
                size="xs"
                tone="ai-activity"
                disabled={
                  isBusy ||
                  isRecording ||
                  isStartingRecording ||
                  isStoppingRecording
                }
                onClick={() => void handleFinishAll()}
                className="col-span-2 w-full sm:col-span-1 sm:w-auto sm:px-3.5 sm:text-[0.82rem] sm:[&_svg]:size-4"
              >
                <CheckCircle2 className="size-4" aria-hidden="true" />
                <span>{copy.activity.finishAllAction}</span>
              </Button>
            ) : null}

            <Button
              type="button"
              variant="destructive"
              size="xs"
              onClick={handleExit}
              className="col-span-2 w-full sm:col-span-1 sm:w-auto sm:px-3.5 sm:text-[0.82rem] sm:[&_svg]:size-4"
            >
              <PhoneOff className="size-4" aria-hidden="true" />
              <span className="sm:hidden">
                {copy.conversation.live.endCallCompact}
              </span>
              <span className="hidden sm:inline">
                {copy.practice.returnToUnit}
              </span>
            </Button>
          </div>
        </div>

        {/* Side Sheet for Scenario Context & Session Constraints */}
        <Sheet
          open={infoSheetOpen}
          onOpenChange={setInfoSheetOpen}
          side="right"
          title={copy.activity.constraintsTitle}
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
                {copy.activity.introTitle}
              </dt>
              <dd className="mt-2">
                <span
                  lang="en"
                  className="inline-flex items-center rounded-xl border border-[var(--activity-ai-line)] bg-[var(--activity-ai-soft)] px-3 py-2 text-xs font-semibold text-[var(--activity-ai-ink)]"
                >
                  {copy.activity.referenceSentence}
                </span>
              </dd>
            </div>

            {constraints.length > 0 ? (
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  {copy.activity.constraintsTitle}
                </dt>
                <dd className="mt-2">
                  <ul className="space-y-2">
                    {constraints.map((line) => (
                      <li
                        key={line}
                        className="flex items-center gap-2 rounded-lg border border-border/70 bg-muted/40 px-3 py-2 text-xs font-medium text-foreground"
                      >
                        <Clock
                          className="size-3.5 shrink-0 text-[var(--activity-ai-ink)]"
                          aria-hidden="true"
                        />
                        <span>{line}</span>
                      </li>
                    ))}
                  </ul>
                </dd>
              </div>
            ) : null}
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
    const isFullSubmission = acceptedCount >= 5;

    const summaryTitle = isCancelled
      ? copy.practice.sessionCancelledTitle
      : isFullSubmission
        ? copy.activity.completedAllTitle
        : copy.activity.completedEarlyTitle;

    const summaryBody = isCancelled
      ? copy.activity.cancelledBody
      : isCompleted && assessmentStatus
        ? copy.common.assessmentStatuses[assessmentStatus]
        : isFullSubmission
          ? copy.activity.completedAllBody
          : copy.activity.completedEarlyBody(acceptedCount);

    const slotStates = Array.from({ length: 5 }, (_, index) => {
      const slot = sessionData?.progress.questions.find(
        (item) => item.position === index + 1,
      );
      return slot ? slot.accepted : index < acceptedCount;
    });

    const timelineSteps = [
      {
        key: 'submitted',
        state: 'done' as const,
        title: copy.activity.summarySteps.submittedTitle,
        detail: copy.activity.summarySteps.submittedDetail(acceptedCount),
      },
      {
        key: 'evaluating',
        state: isCompleted ? ('done' as const) : ('active' as const),
        title: copy.activity.summarySteps.evaluatingTitle,
        detail: isCompleted
          ? assessmentStatus
            ? copy.common.assessmentStatuses[assessmentStatus]
            : copy.conversation.statusLabels.finished
          : copy.activity.summarySteps.evaluatingDetail,
      },
      {
        key: 'result',
        state: isCompleted ? ('done' as const) : ('upcoming' as const),
        title: copy.activity.summarySteps.resultTitle,
        detail: copy.activity.summarySteps.resultDetail,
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
                  : 'bg-[var(--activity-ai-soft)]/35',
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
                    {copy.common.activityNames.activity}
                  </span>
                  <span className="text-sm font-bold tabular-nums text-foreground">
                    {acceptedCount} / 5
                  </span>
                </div>

                <div
                  className="mt-2 grid grid-cols-5 gap-1.5"
                  role="img"
                  aria-label={`${acceptedCount} / 5`}
                >
                  {slotStates.map((accepted, index) => (
                    <span
                      key={index}
                      className={cn(
                        'h-1.5 rounded-full transition-colors',
                        accepted
                          ? isCancelled
                            ? 'bg-warning'
                            : 'bg-[var(--activity-ai-ink)]'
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
                                ? 'bg-[var(--activity-ai-line)]'
                                : 'bg-border/70',
                            )}
                          />
                        ) : null}

                        <span
                          aria-hidden="true"
                          className={cn(
                            'relative mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full border',
                            step.state === 'done' &&
                              'border-[var(--activity-ai-line)] bg-[var(--activity-ai-soft)] text-[var(--activity-ai-ink)]',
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
                  <Button asChild tone="ai-activity" className="w-full">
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
      title={copy.common.activityNames.activity}
      subtitle={cleanUnitTitle}
      activityType="activity"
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

      {phase === 'ready' ? (
        <>
          <SectionCard
            title={copy.conversation.contextTitle}
            description={copy.activity.introBody}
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
                  {copy.activity.introTitle}
                </dt>
                <dd className="mt-2">
                  <span
                    lang="en"
                    className="inline-flex items-center rounded-full border border-[var(--activity-ai-line)] bg-[var(--activity-ai-soft)] px-3.5 py-1.5 text-xs font-semibold text-[var(--activity-ai-ink)]"
                  >
                    {copy.activity.referenceSentence}
                  </span>
                </dd>
              </div>
            </dl>
          </SectionCard>

          <SectionCard
            title={copy.activity.structureTitle}
            description={
              constraints.length > 0
                ? copy.activity.constraintsTitle
                : undefined
            }
          >
            <ol className="space-y-2.5 text-sm text-foreground">
              {structureItems.map((line, index) => (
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
                    ? 'border-[var(--activity-ai-line)] bg-[var(--activity-ai-soft)] text-[var(--activity-ai-ink)]'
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
                        ? 'bg-[color:var(--activity-ai-ink)] text-[color:var(--activity-ai-soft)]'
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
                  tone="ai-activity"
                  className="w-full sm:w-auto"
                  disabled={isBusy || recoveryState !== 'done'}
                  onClick={() => void handleStart()}
                >
                  <Play className="size-4" aria-hidden="true" />
                  <span>{copy.activity.startAction}</span>
                </Button>
              </div>
            </div>
          </SectionCard>
        </>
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
