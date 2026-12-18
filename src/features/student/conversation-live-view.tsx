'use client';

import * as React from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Captions,
  Check,
  CheckCircle2,
  Clock,
  ListChecks,
  LogOut,
  Mic,
  MicOff,
  PauseCircle,
  PhoneOff,
  Play,
  Radio,
  RotateCcw,
} from 'lucide-react';
import type {
  ScenarioPublic,
  SessionStatus,
  UnitPublic,
} from '@/contracts/dto';
import { cn } from '@/lib/ui/cn';
import { getUiCopy } from '@/lib/ui/i18n';
import { localeHref } from '@/features/application/locale';
import { useProtectedSession } from '@/features/application/protected-dashboard';
import { splitSyntheticTitle } from '@/features/dashboard/dashboard-shared';
import {
  ApiProblemError,
  m02Client,
} from '@/features/learning-content/api-client';
import { m03Client } from '@/features/conversation/api-client';
import {
  ConversationRealtimeClient,
  type ObjectiveProgressItem,
} from '@/features/conversation/realtime-client';
import {
  consumeConversationLaunchConfig,
  type ConversationLaunchConfig,
} from '@/features/conversation/replay-handoff';
import { SkipLink } from '@/components/layout/skip-link';
import {
  ConfirmDialog,
  ConversationTranscript,
  ErrorState,
  LoadingState,
  StatusBadge,
  type PracticeVoiceState,
} from '@/components/patterns';
import type { AgentState as ElevenLabsOrbState } from '@/components/ui/orb';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Sheet } from '@/components/ui/sheet';
import { Heading, Text } from '@/components/ui/typography';
import { PracticeUnavailableState } from './practice-unavailable-state';
import { getStudentUiCopy } from './student-copy';

type ConversationPhase =
  | 'ready'
  | 'connecting'
  | 'listening'
  | 'guest-speaking'
  | 'interrupted'
  | 'finishing'
  | 'assessment-pending'
  | 'completed'
  | 'cancelled'
  | 'error';

interface CaptionLine {
  speaker: 'student' | 'guest';
  text: string;
  final: boolean;
}

function formatDuration(totalSeconds: number): string {
  const safeSeconds = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safeSeconds / 60);
  const secs = safeSeconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

const DynamicElevenLabsOrb = dynamic(
  () => import('@/components/ui/orb').then((mod) => mod.Orb),
  {
    ssr: false,
    loading: () => (
      <div
        aria-hidden="true"
        className="size-full rounded-full bg-[radial-gradient(circle_at_38%_35%,var(--activity-conversation-line)_0%,var(--activity-conversation-soft)_60%,transparent_100%)] opacity-80"
      />
    ),
  },
);

const ORB_PALETTE_BY_APPEARANCE: Record<'light' | 'dark', [string, string]> = {
  light: ['#a800b7', '#c4b5fd'],
  dark: ['#a800b7', '#a9bcff'],
};

function mapPhaseToOrbState(phase: ConversationPhase): ElevenLabsOrbState {
  switch (phase) {
    case 'ready':
    case 'completed':
    case 'cancelled':
    case 'error':
      return null;
    case 'connecting':
    case 'finishing':
    case 'assessment-pending':
      return 'thinking';
    case 'listening':
    case 'interrupted':
      return 'listening';
    case 'guest-speaking':
      return 'talking';
  }
}

function appendCaptionLine(
  prev: CaptionLine[],
  payload: { speaker: 'student' | 'guest'; text: string; final: boolean },
): CaptionLine[] {
  const trimmed = payload.text.trim();
  if (!trimmed) return prev;
  const last = prev[prev.length - 1];
  if (last && last.speaker === payload.speaker && !last.final) {
    return [
      ...prev.slice(0, -1),
      { speaker: payload.speaker, text: trimmed, final: payload.final },
    ].slice(-20);
  }
  return [
    ...prev,
    { speaker: payload.speaker, text: trimmed, final: payload.final },
  ].slice(-20);
}

export function ConversationLiveView({
  unitSlug,
  scenarioSlug,
  initialUnit,
  initialScenario,
  enableReplay = false,
}: {
  unitSlug: string;
  scenarioSlug: string;
  initialUnit?: UnitPublic | null;
  initialScenario?: ScenarioPublic | null;
  enableReplay?: boolean;
}) {
  const router = useRouter();
  const { locale, appearance } = useProtectedSession();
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

  const [phase, setPhase] = React.useState<ConversationPhase>('ready');
  const [initiator, setInitiator] = React.useState<'student' | 'ai'>('student');
  const [turns, setTurns] = React.useState(0);
  const [interruptions, setInterruptions] = React.useState(0);
  const [elapsedSeconds, setElapsedSeconds] = React.useState(0);
  const [objectiveProgress, setObjectiveProgress] = React.useState<
    ObjectiveProgressItem[]
  >([]);
  const [sessionSlug, setSessionSlug] = React.useState<string | null>(null);
  const [sessionStatus, setSessionStatus] =
    React.useState<SessionStatus | null>(null);
  const [sessionScore, setSessionScore] = React.useState<string | null>(null);
  const [actionError, setActionError] = React.useState<string | null>(null);
  const [micWarning, setMicWarning] = React.useState<string | null>(null);
  const [micActive, setMicActive] = React.useState(false);
  const [micMuted, setMicMuted] = React.useState(false);

  const [captionsEnabled, setCaptionsEnabled] = React.useState(false);
  const [captionLines, setCaptionLines] = React.useState<CaptionLine[]>([]);
  const [objectivesOpen, setObjectivesOpen] = React.useState(false);
  const [endCallDialogOpen, setEndCallDialogOpen] = React.useState(false);
  const [exitDialogOpen, setExitDialogOpen] = React.useState(false);

  const [mode, setMode] = React.useState<'mock' | 'replay'>('mock');
  const [replayFile, setReplayFile] = React.useState<File | null>(null);
  const isReplay = enableReplay && mode === 'replay';

  const clientRef = React.useRef<ConversationRealtimeClient | null>(null);
  const etagRef = React.useRef<string | null>(null);
  const sessionSlugRef = React.useRef<string | null>(null);
  const pollTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const pollRunRef = React.useRef(0);
  const replayRef = React.useRef<HTMLAudioElement | null>(null);
  const replayFileRef = React.useRef<File | null>(null);
  React.useEffect(() => {
    replayFileRef.current = replayFile;
  }, [replayFile]);
  const launchConfigRef = React.useRef<
    ConversationLaunchConfig | null | undefined
  >(undefined);

  const conversationDetailHref = localeHref(
    `/app/learning/${unitSlug}/${scenarioSlug}/conversation`,
    locale,
  );
  const unitHref = localeHref(`/app/learning/${unitSlug}`, locale);

  const stopReplay = React.useCallback(() => {
    const audio = replayRef.current;
    if (!audio) return;
    replayRef.current = null;
    audio.pause();
    URL.revokeObjectURL(audio.src);
  }, []);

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
            const { data, etag } = await m03Client.getSessionStatus(slug);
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
              try {
                const fullSession = await m03Client.getSession(slug);
                if (pollRunRef.current !== runId) return;
                if (fullSession.etag) etagRef.current = fullSession.etag;
                setSessionScore(fullSession.data.summary.finalScore);
                setTurns(fullSession.data.progress.studentTurnCount);
                setInterruptions(fullSession.data.progress.interruptionCount);
                if (fullSession.data.progress.objectiveProgress) {
                  setObjectiveProgress(
                    fullSession.data.progress.objectiveProgress,
                  );
                }
              } catch {
                // Keep latest status and local counters if summary fetch fails.
              }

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

  const playReplay = React.useCallback(
    async (countStudentTurn: boolean, fileOverride?: File | null) => {
      const targetFile =
        fileOverride !== undefined ? fileOverride : replayFileRef.current;
      if (!targetFile) return;

      stopReplay();
      const audio = new Audio(URL.createObjectURL(targetFile));
      replayRef.current = audio;

      const failPlayback = () => {
        if (replayRef.current !== audio) return;
        stopReplay();
        setActionError(copy.conversation.replay.playbackError);
        setPhase('error');
      };

      audio.onerror = failPlayback;
      audio.onended = () => {
        if (replayRef.current !== audio) return;
        stopReplay();
        setPhase('listening');
      };

      try {
        await audio.play();
        if (replayRef.current !== audio) return;
        if (countStudentTurn) setTurns((prev) => prev + 1);
        setPhase('guest-speaking');
      } catch {
        failPlayback();
      }
    },
    [copy.conversation.replay.playbackError, stopReplay],
  );

  const startLiveSession = React.useCallback(
    async (options?: { isCancelled?: () => boolean }) => {
      clearPollTimer();
      setActionError(null);
      setMicWarning(null);
      setCaptionLines([]);
      setElapsedSeconds(0);
      setSessionScore(null);
      setPhase('connecting');

      try {
        const created = await m03Client.createSession({
          unitSlug,
          scenarioSlug,
          activityType: 'conversation',
        });
        if (options?.isCancelled?.()) return;

        const createdSlug = created.data.summary.status.sessionSlug;
        sessionSlugRef.current = createdSlug;
        etagRef.current = created.etag;
        setSessionSlug(createdSlug);
        setSessionStatus(created.data.summary.status);
        setSessionScore(created.data.summary.finalScore);
        setInitiator(created.data.progress.initiator);
        setTurns(created.data.progress.studentTurnCount);
        setInterruptions(created.data.progress.interruptionCount);
        setObjectiveProgress(created.data.progress.objectiveProgress ?? []);

        const ticket = await m03Client.issueTicket(createdSlug);
        if (options?.isCancelled?.()) return;

        const client = new ConversationRealtimeClient({
          onReady: async () => {
            if (clientRef.current !== client || options?.isCancelled?.()) {
              return;
            }
            setPhase(
              created.data.progress.initiator === 'ai'
                ? 'guest-speaking'
                : 'listening',
            );
            const micResult = await client.startMicrophone();
            if (clientRef.current !== client || options?.isCancelled?.()) {
              return;
            }
            if (micResult.ok) {
              setMicActive(true);
              setMicMuted(false);
            } else {
              setMicActive(false);
              setMicWarning(
                locale === 'id'
                  ? `Mikrofon tidak aktif (${micResult.reason}). Gunakan tombol simulasi suara di bawah.`
                  : `Microphone unavailable (${micResult.reason}). Use the simulated speech button below.`,
              );
            }
          },
          onState: (status) => {
            setSessionStatus(status);
          },
          onPlaybackStart: () => {
            setPhase('guest-speaking');
          },
          onPlaybackStop: (_gen, reason) => {
            if (reason === 'interrupt') {
              setInterruptions((prev) => prev + 1);
              setPhase('interrupted');
            } else if (reason === 'finished') {
              setCaptionLines([]);
              setPhase('assessment-pending');
            } else if (reason === 'cancelled') {
              setCaptionLines([]);
              setPhase('cancelled');
            }
          },
          onPlaybackIdle: () => {
            setPhase((prev) =>
              prev === 'guest-speaking' ? 'listening' : prev,
            );
          },
          onObjectiveProgress: (objectives) => {
            setObjectiveProgress(objectives);
          },
          onTranscriptDelta: (payload) => {
            setCaptionLines((prev) => appendCaptionLine(prev, payload));
          },
          onError: (err) => {
            setActionError(`${err.code}: ${err.message}`);
            if (!err.retryable) {
              setPhase('error');
            }
          },
          onTerminal: (status) => {
            setSessionStatus(status);
            setMicActive(false);
            setCaptionLines([]);
            if (status.interactionStatus === 'cancelled') {
              setPhase('cancelled');
              return;
            }
            if (status.interactionStatus === 'failed') {
              setPhase('error');
              return;
            }
            setPhase('assessment-pending');
            pollAssessmentUntilTerminal(
              status.sessionSlug,
              status.pollAfterMs ?? 1000,
            );
          },
          onClose: (ev) => {
            setMicActive(false);
            if (ev.code !== 1000 && ev.code !== 1001) {
              setPhase((prev) =>
                prev === 'assessment-pending' ||
                prev === 'completed' ||
                prev === 'cancelled' ||
                prev === 'error'
                  ? prev
                  : 'listening',
              );
            }
          },
        });

        clientRef.current = client;
        client.connect(ticket);
      } catch (err) {
        if (options?.isCancelled?.()) return;
        setPhase('ready');
        setActionError(
          err instanceof Error ? err.message : copy.practice.stateErrorTitle,
        );
      }
    },
    [
      clearPollTimer,
      copy.practice.stateErrorTitle,
      locale,
      pollAssessmentUntilTerminal,
      scenarioSlug,
      unitSlug,
    ],
  );

  const availability = publicScenario?.activities.find(
    (entry) => entry.activityType === 'conversation',
  );
  const isAvailable = Boolean(availability?.available);

  const startLiveSessionRef = React.useRef(startLiveSession);
  const playReplayRef = React.useRef(playReplay);
  React.useEffect(() => {
    startLiveSessionRef.current = startLiveSession;
    playReplayRef.current = playReplay;
  }, [playReplay, startLiveSession]);

  React.useEffect(() => {
    if (loadState !== 'ready' || !isAvailable) return;

    let cancelled = false;
    if (launchConfigRef.current === undefined) {
      launchConfigRef.current = consumeConversationLaunchConfig(
        unitSlug,
        scenarioSlug,
      );
    }
    const config = launchConfigRef.current;
    const resolvedMode: 'mock' | 'replay' =
      enableReplay && config?.mode === 'replay' ? 'replay' : 'mock';
    const resolvedInitiator: 'student' | 'ai' = config?.initiator ?? 'student';
    const resolvedReplayFile =
      resolvedMode === 'replay' ? (config?.replayFile ?? null) : null;

    setMode(resolvedMode);
    setInitiator(resolvedInitiator);
    setReplayFile(resolvedReplayFile);

    if (resolvedMode === 'replay') {
      if (resolvedReplayFile) {
        setElapsedSeconds(0);
        setPhase('listening');
        if (resolvedInitiator === 'ai') {
          void playReplayRef.current(false, resolvedReplayFile);
        }
      } else {
        setPhase('ready');
      }
    } else {
      void startLiveSessionRef.current({ isCancelled: () => cancelled });
    }

    return () => {
      cancelled = true;
      clearPollTimer();
      stopReplay();
      clientRef.current?.close();
      clientRef.current = null;
      setCaptionLines([]);
    };
  }, [
    clearPollTimer,
    enableReplay,
    isAvailable,
    loadState,
    scenarioSlug,
    stopReplay,
    unitSlug,
  ]);

  const isSessionTimingActive =
    phase === 'listening' ||
    phase === 'guest-speaking' ||
    phase === 'interrupted';

  React.useEffect(() => {
    if (!isSessionTimingActive) return;
    const timer = setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [isSessionTimingActive]);

  const isActive =
    phase === 'connecting' ||
    phase === 'listening' ||
    phase === 'guest-speaking' ||
    phase === 'interrupted';

  React.useEffect(() => {
    if (!isActive || typeof window === 'undefined') return;
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, [isActive]);

  if (loadState === 'loading') {
    return (
      <div className="application-surface relative flex h-dvh w-full flex-col overflow-hidden bg-background text-foreground">
        <SkipLink label={uiCopy.actions.skipToContent} />
        <main
          id="main-content"
          tabIndex={-1}
          className="relative flex min-h-0 flex-1 flex-col items-center justify-center overflow-hidden px-4 outline-none"
        >
          <div className="w-full max-w-md">
            <LoadingState label={copy.learning.loadingLabel} />
          </div>
        </main>
      </div>
    );
  }

  if (loadState === 'error') {
    return (
      <div className="application-surface relative flex h-dvh w-full flex-col overflow-hidden bg-background text-foreground">
        <SkipLink label={uiCopy.actions.skipToContent} />
        <main
          id="main-content"
          tabIndex={-1}
          className="relative flex min-h-0 flex-1 flex-col items-center justify-center overflow-hidden px-4 outline-none"
        >
          <div className="w-full max-w-md space-y-3">
            <ErrorState
              title={copy.learning.errorTitle}
              description={copy.learning.errorDescription}
              onRetry={() => setReloadNonce((n) => n + 1)}
            />
            <div className="flex justify-center">
              <Button asChild variant="ghost" size="sm">
                <Link href={conversationDetailHref}>
                  {copy.conversation.live.exitLabel}
                </Link>
              </Button>
            </div>
          </div>
        </main>
      </div>
    );
  }

  if (loadState === 'not_found' || !publicUnit || !publicScenario) {
    return (
      <PracticeUnavailableState
        title={copy.conversation.title}
        unitSlug={unitSlug}
        hasPublishedUnit={Boolean(publicUnit)}
        reason={copy.practice.unavailableScenario}
        locale={locale}
      />
    );
  }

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

  const voiceState: PracticeVoiceState = (() => {
    switch (phase) {
      case 'ready':
        return {
          status: 'ready',
          label: copy.conversation.statusLabels.ready,
          detail: copy.conversation.statusDetails.ready,
        };
      case 'connecting':
        return {
          status: 'processing',
          label:
            locale === 'id'
              ? 'Menghubungkan sesi suara'
              : 'Connecting voice session',
          detail:
            locale === 'id'
              ? 'Membuat sesi dan membuka koneksi realtime...'
              : 'Creating session and opening realtime gateway...',
        };
      case 'listening':
        return {
          status: 'listening',
          label: copy.conversation.statusLabels.listening,
          detail: isReplay
            ? copy.conversation.replay.listening
            : copy.conversation.statusDetails.listening,
        };
      case 'guest-speaking':
        return {
          status: 'speaking',
          label: copy.conversation.statusLabels.guestSpeaking,
          detail: copy.conversation.statusDetails.guestSpeaking,
        };
      case 'interrupted':
        return {
          status: 'interrupted',
          label: copy.conversation.statusLabels.interrupted,
          detail: copy.conversation.statusDetails.interrupted,
        };
      case 'finishing':
      case 'assessment-pending':
        return {
          status: 'processing',
          label: copy.conversation.statusLabels.assessmentPending,
          detail: copy.conversation.statusDetails.assessmentPending,
        };
      case 'completed':
        return {
          status: 'finished',
          label: copy.conversation.statusLabels.finished,
          detail: copy.conversation.statusDetails.finished,
        };
      case 'cancelled':
        return {
          status: 'error',
          label: copy.conversation.statusLabels.cancelled,
          detail: isReplay
            ? copy.conversation.replay.complete
            : copy.conversation.statusDetails.cancelled,
        };
      case 'error':
        return {
          status: 'error',
          label: copy.practice.stateErrorTitle,
          detail: actionError ?? undefined,
        };
    }
  })();

  const handleStart = async () => {
    clearPollTimer();
    setActionError(null);
    setMicWarning(null);
    setCaptionLines([]);
    setElapsedSeconds(0);

    if (isReplay) {
      if (!replayFile) {
        setActionError(copy.conversation.replay.missingFile);
        return;
      }

      setPhase('listening');
      if (initiator === 'ai') await playReplay(false, replayFile);
      return;
    }

    await startLiveSession();
  };

  const handleSimulatedSpeechTurn = () => {
    setActionError(null);
    if (isReplay) {
      void playReplay(true);
      return;
    }

    const client = clientRef.current;
    if (!client || !client.isOpen) return;
    client.sendSimulatedSpeechTurn(2);
    setTurns((prev) => prev + 1);
    setPhase('guest-speaking');
  };

  const handleToggleMute = () => {
    const client = clientRef.current;
    if (!client) return;
    const next = !micMuted;
    client.setMicMuted(next);
    setMicMuted(next);
  };

  const handleBargeIn = () => {
    setActionError(null);
    if (isReplay) {
      stopReplay();
      setInterruptions((prev) => prev + 1);
      setPhase('interrupted');
      return;
    }

    const client = clientRef.current;
    if (!client) return;
    client.interrupt();
    setPhase('interrupted');
  };

  const handleFinish = async () => {
    clearPollTimer();
    setEndCallDialogOpen(false);
    setActionError(null);
    setCaptionLines([]);

    if (isReplay) {
      stopReplay();
      setPhase('completed');
      return;
    }

    const slug = sessionSlugRef.current;
    if (!slug) {
      clientRef.current?.close();
      clientRef.current = null;
      setPhase('cancelled');
      return;
    }

    const client = clientRef.current;
    if (client && client.isOpen) {
      setPhase('finishing');
      client.finish();
      return;
    }

    try {
      setPhase('finishing');
      const latest = await m03Client.getSession(slug);
      const etag = latest.etag ?? etagRef.current;
      if (!etag) {
        throw new Error('Missing session ETag');
      }
      const { data, etag: nextEtag } = await m03Client.finishSession(
        slug,
        etag,
      );
      etagRef.current = nextEtag;
      setSessionStatus(data);
      setPhase('assessment-pending');
      pollAssessmentUntilTerminal(slug, data.pollAfterMs ?? 1000);
    } catch (err) {
      setPhase('error');
      setActionError(
        err instanceof Error ? err.message : copy.practice.stateErrorTitle,
      );
    }
  };

  const handleCancelConfirm = async () => {
    clearPollTimer();
    setEndCallDialogOpen(false);
    setActionError(null);
    setCaptionLines([]);

    if (isReplay) {
      stopReplay();
      setPhase('cancelled');
      return;
    }

    const slug = sessionSlugRef.current;
    const client = clientRef.current;
    if (client && client.isOpen) {
      client.cancel();
      setPhase('cancelled');
      return;
    }
    if (slug) {
      try {
        const latest = await m03Client.getSession(slug);
        if (latest.etag) {
          const { data } = await m03Client.cancelSession(slug, latest.etag);
          setSessionStatus(data);
        }
      } catch {
        // Best-effort cancel if already closed.
      }
    }
    setPhase('cancelled');
  };

  const handleExitRequest = () => {
    if (isActive) {
      setExitDialogOpen(true);
      return;
    }
    clearPollTimer();
    stopReplay();
    clientRef.current?.close();
    clientRef.current = null;
    router.push(conversationDetailHref);
  };

  const handleConfirmExit = () => {
    setExitDialogOpen(false);
    clearPollTimer();
    stopReplay();
    if (isActive && clientRef.current?.isOpen) {
      clientRef.current.cancel();
    }
    clientRef.current?.close();
    clientRef.current = null;
    setCaptionLines([]);
    router.push(conversationDetailHref);
  };

  const contextSummary =
    publicScenario.context.brief ??
    publicScenario.summary ??
    publicScenario.context.setting ??
    '';
  const objectives =
    publicScenario.objectives.length > 0
      ? publicScenario.objectives
      : publicUnit.objectives;
  const { isSynthetic } = splitSyntheticTitle(publicUnit.title);
  const metCount = objectives.filter(
    (obj) =>
      objectiveProgress.find((item) => item.key === obj.key)?.status === 'met',
  ).length;

  const isLiveStagePhase =
    phase === 'ready' ||
    phase === 'connecting' ||
    phase === 'listening' ||
    phase === 'guest-speaking' ||
    phase === 'interrupted';

  const parsedScore =
    sessionScore !== null && sessionScore.trim() !== ''
      ? Number(sessionScore)
      : null;
  const hasFinalScore =
    !isReplay &&
    sessionStatus?.assessmentStatus === 'completed' &&
    parsedScore !== null &&
    Number.isFinite(parsedScore);

  const summaryTitle =
    phase === 'finishing' || phase === 'assessment-pending'
      ? copy.conversation.pendingResultTitle
      : phase === 'cancelled'
        ? copy.conversation.summary.cancelledTitle
        : phase === 'error'
          ? copy.practice.stateErrorTitle
          : isReplay
            ? copy.conversation.replay.finishedTitle
            : copy.conversation.summary.title;

  const summarySubtitle =
    phase === 'finishing' || phase === 'assessment-pending'
      ? copy.conversation.pendingResultBody
      : phase === 'cancelled'
        ? isReplay
          ? copy.conversation.replay.complete
          : copy.conversation.summary.subtitleCancelled
        : phase === 'error'
          ? (actionError ?? copy.learning.errorDescription)
          : isReplay
            ? copy.conversation.replay.complete
            : sessionStatus?.assessmentStatus === 'completed'
              ? copy.conversation.summary.subtitleReady
              : sessionStatus?.assessmentStatus
                ? copy.common.assessmentStatuses[sessionStatus.assessmentStatus]
                : copy.conversation.summary.subtitleReady;

  const orbAgentState = mapPhaseToOrbState(phase);
  const orbColors = ORB_PALETTE_BY_APPEARANCE[appearance];
  const orbVolumeMode: 'auto' | 'manual' =
    phase === 'guest-speaking' ||
    (phase === 'listening' && micActive && !micMuted) ||
    phase === 'interrupted'
      ? 'manual'
      : 'auto';

  return (
    <div className="application-surface relative flex h-dvh w-full flex-col overflow-hidden bg-background text-foreground">
      <SkipLink label={uiCopy.actions.skipToContent} />

      {isLiveStagePhase ? (
        <header className="shrink-0 border-b border-border/60 bg-card/85 px-3 py-2.5 pt-[max(0.625rem,env(safe-area-inset-top))] backdrop-blur-md sm:px-6">
          <div className="mx-auto flex w-full max-w-5xl flex-col gap-2">
            {/* Row 1: Scenario title on the left, Exit button on the right */}
            <div className="flex items-center justify-between gap-3">
              <div className="flex min-w-0 flex-1 items-center gap-2">
                <Heading
                  as="h1"
                  role="subsection"
                  className="min-w-0 truncate text-base font-semibold leading-snug tracking-tight sm:text-lg"
                >
                  {publicScenario.title}
                </Heading>

                {isReplay ? (
                  <Badge
                    variant="outline"
                    size="sm"
                    className="hidden shrink-0 sm:inline-flex"
                  >
                    {copy.conversation.replay.label}
                  </Badge>
                ) : (
                  <Badge
                    variant="conversation"
                    size="sm"
                    className="hidden shrink-0 sm:inline-flex"
                  >
                    {copy.common.simulationBadge}
                  </Badge>
                )}
              </div>

              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleExitRequest}
                className="shrink-0 gap-1.5 px-3"
              >
                <LogOut className="size-4" aria-hidden="true" />
                <span>{copy.conversation.live.exitLabel}</span>
              </Button>
            </div>

            {/* Row 2: Elapsed time, Task/Objectives trigger, and Transcript toggle */}
            <div className="flex items-center justify-between gap-2">
              <span
                aria-label={copy.conversation.summary.durationLabel}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-border/70 bg-muted/70 px-2.5 py-1 text-xs font-semibold tabular-nums text-foreground"
              >
                <Clock
                  className="size-3.5 text-muted-foreground"
                  aria-hidden="true"
                />
                <span>{formatDuration(elapsedSeconds)}</span>
              </span>

              <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  aria-label={copy.conversation.live.objectivesButton(
                    metCount,
                    objectives.length,
                  )}
                  onClick={() => setObjectivesOpen(true)}
                  className="shrink-0 gap-1.5 border-[var(--activity-conversation-line)] bg-[var(--activity-conversation-soft)] px-3 text-[var(--activity-conversation-ink)] hover:bg-[var(--activity-conversation-soft)]/80"
                >
                  <ListChecks className="size-4" aria-hidden="true" />
                  <span className="tabular-nums">
                    {copy.conversation.live.objectivesButton(
                      metCount,
                      objectives.length,
                    )}
                  </span>
                </Button>

                <Button
                  type="button"
                  variant={captionsEnabled ? 'secondary' : 'outline'}
                  size="sm"
                  aria-pressed={captionsEnabled}
                  aria-label={copy.conversation.live.captionsToggleLabel}
                  onClick={() => setCaptionsEnabled((prev) => !prev)}
                  className="shrink-0 gap-1.5 px-3"
                >
                  <Captions className="size-4" aria-hidden="true" />
                  <span>{copy.conversation.live.transcriptLabel}</span>
                </Button>
              </div>
            </div>
          </div>
        </header>
      ) : null}

      <main
        id="main-content"
        tabIndex={-1}
        className="relative flex min-h-0 flex-1 flex-col justify-between overflow-hidden outline-none"
      >
        {isLiveStagePhase ? (
          <>
            <div className="flex min-h-0 flex-1 flex-col items-center justify-center px-4 text-center">
              <div
                aria-hidden="true"
                data-orb-appearance={appearance}
                data-orb-agent-state={orbAgentState ?? 'idle'}
                className={cn(
                  'relative shrink-0',
                  isReplay && phase === 'ready' && !replayFile
                    ? 'size-[clamp(7.5rem,22vmin,11rem)]'
                    : captionsEnabled && phase !== 'ready'
                      ? 'size-[clamp(8.5rem,24vmin,14.5rem)]'
                      : 'size-[clamp(11rem,33vmin,18.5rem)]',
                )}
              >
                <DynamicElevenLabsOrb
                  agentState={orbAgentState}
                  colors={orbColors}
                  inverted={appearance === 'dark'}
                  volumeMode={orbVolumeMode}
                  getInputVolume={() => {
                    if (phase === 'interrupted' || micMuted) return 0;
                    const liveIn = clientRef.current?.getInputVolume() ?? 0;
                    return phase === 'listening' && micActive
                      ? Math.max(0.08, liveIn)
                      : 0;
                  }}
                  getOutputVolume={() => {
                    if (phase !== 'guest-speaking') return 0;
                    const liveOut = clientRef.current?.getOutputVolume() ?? 0;
                    return Math.max(0.24, liveOut);
                  }}
                  className="size-full"
                />
              </div>

              <p
                aria-live="polite"
                className="mt-4 max-w-md truncate text-base font-semibold tracking-tight text-foreground sm:text-lg"
              >
                {voiceState.label}
              </p>

              {micMuted && isActive ? (
                <Badge variant="warning" size="sm" className="mt-2">
                  <MicOff className="size-3" aria-hidden="true" />
                  <span>{copy.conversation.live.mutedBadge}</span>
                </Badge>
              ) : null}

              {actionError ? (
                <p
                  role="alert"
                  className="mt-2 max-w-md rounded-lg border border-destructive/30 bg-destructive-subtle px-3 py-1.5 text-xs text-destructive-subtle-foreground"
                >
                  {actionError}
                </p>
              ) : null}

              {micWarning && !actionError ? (
                <p className="mt-2 max-w-md rounded-lg border border-border/70 bg-muted/75 px-3 py-1.5 text-xs text-muted-foreground">
                  {micWarning}
                </p>
              ) : null}

              {phase === 'ready' ? (
                isReplay && !replayFile ? (
                  <div className="mt-4 w-full max-w-md rounded-[var(--radius-card)] border border-border bg-card p-4 text-left shadow-[var(--shadow-surface)]">
                    <label className="block space-y-2 text-sm font-medium text-foreground">
                      <span>{copy.conversation.replay.fileLabel}</span>
                      <Input
                        type="file"
                        accept=".wav,audio/wav,audio/x-wav"
                        onChange={(event) => {
                          const file = event.currentTarget.files?.[0];
                          if (
                            file &&
                            (!/\.wav$/i.test(file.name) || !file.size)
                          ) {
                            event.currentTarget.value = '';
                            setReplayFile(null);
                            setActionError(
                              copy.conversation.replay.playbackError,
                            );
                            return;
                          }
                          setReplayFile(file ?? null);
                          setActionError(null);
                        }}
                      />
                    </label>
                    <div className="mt-3 flex justify-end">
                      <Button
                        type="button"
                        size="default"
                        tone="conversation"
                        onClick={() => void handleStart()}
                      >
                        <Play className="size-4" aria-hidden="true" />
                        <span>{copy.conversation.startAction}</span>
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div className="mt-4 flex flex-col items-center gap-2">
                    <Text role="caption">
                      {copy.conversation.live.connectAudioTitle}
                    </Text>
                    <Button
                      type="button"
                      size="lg"
                      tone="conversation"
                      onClick={() => void handleStart()}
                    >
                      <Play className="size-4" aria-hidden="true" />
                      <span>{copy.conversation.live.connectAudioAction}</span>
                    </Button>
                  </div>
                )
              ) : null}

              {captionsEnabled && phase !== 'ready' ? (
                <ConversationTranscript
                  items={captionLines}
                  speakerLabels={{
                    student: copy.conversation.live.speakerYou,
                    guest: copy.conversation.live.speakerGuest,
                  }}
                  ephemeralNote={copy.conversation.live.captionsEphemeralNote}
                  emptyLabel={copy.conversation.live.captionsWaiting}
                  className="mt-3"
                />
              ) : null}
            </div>

            {isActive ? (
              <div className="shrink-0 px-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-2">
                <div
                  role="group"
                  aria-label={voiceState.label}
                  className="mx-auto flex w-fit max-w-full flex-wrap items-center justify-center gap-2.5 rounded-full border border-border/70 bg-card/90 px-3 py-2 shadow-[var(--shadow-raised)] backdrop-blur-md sm:gap-3"
                >
                  {micActive &&
                  (phase === 'listening' || phase === 'interrupted') ? (
                    <Button
                      type="button"
                      size="lg"
                      variant={micMuted ? 'secondary' : 'outline'}
                      aria-pressed={micMuted}
                      onClick={handleToggleMute}
                    >
                      {micMuted ? (
                        <MicOff className="size-4" aria-hidden="true" />
                      ) : (
                        <Mic className="size-4" aria-hidden="true" />
                      )}
                      <span>
                        {micMuted
                          ? copy.conversation.live.unmuteMic
                          : copy.conversation.live.muteMic}
                      </span>
                    </Button>
                  ) : null}

                  {phase === 'guest-speaking' ? (
                    <Button
                      type="button"
                      size="lg"
                      tone="conversation"
                      onClick={handleBargeIn}
                    >
                      <PauseCircle className="size-4" aria-hidden="true" />
                      <span className="sm:hidden">
                        {copy.conversation.live.bargeInCompact}
                      </span>
                      <span className="hidden sm:inline">
                        {copy.conversation.bargeInAction}
                      </span>
                    </Button>
                  ) : null}

                  {(!micActive || isReplay) &&
                  (phase === 'listening' ||
                    phase === 'interrupted' ||
                    (phase === 'guest-speaking' && !isReplay)) ? (
                    <Button
                      type="button"
                      size="lg"
                      variant={
                        phase === 'guest-speaking' || micActive
                          ? 'outline'
                          : 'default'
                      }
                      tone={
                        phase === 'guest-speaking' || micActive
                          ? 'none'
                          : 'conversation'
                      }
                      onClick={handleSimulatedSpeechTurn}
                    >
                      <Radio className="size-4" aria-hidden="true" />
                      <span>{copy.conversation.simulateStudentTurn}</span>
                    </Button>
                  ) : null}

                  <Button
                    type="button"
                    size="lg"
                    variant="destructive"
                    onClick={() => setEndCallDialogOpen(true)}
                  >
                    <PhoneOff className="size-4" aria-hidden="true" />
                    <span className="sm:hidden">
                      {copy.conversation.live.endCallCompact}
                    </span>
                    <span className="hidden sm:inline">
                      {copy.conversation.live.endCallAction}
                    </span>
                  </Button>
                </div>
              </div>
            ) : null}
          </>
        ) : (
          <div className="flex min-h-0 flex-1 items-center justify-center px-4 py-4">
            <div className="max-h-full w-full max-w-lg overflow-y-auto rounded-[var(--radius-panel)] border border-border bg-card p-5 shadow-[var(--shadow-raised)] sm:p-6">
              <div className="flex flex-col items-center text-center">
                {phase === 'finishing' || phase === 'assessment-pending' ? (
                  <div
                    aria-hidden="true"
                    data-orb-appearance={appearance}
                    data-orb-agent-state="thinking"
                    className="size-24 shrink-0 sm:size-28"
                  >
                    <DynamicElevenLabsOrb
                      agentState="thinking"
                      colors={orbColors}
                      inverted={appearance === 'dark'}
                      volumeMode="auto"
                      className="size-full"
                    />
                  </div>
                ) : (
                  <div className="mb-2 flex items-center justify-center gap-2">
                    {phase === 'cancelled' ? (
                      <StatusBadge
                        status="cancelled"
                        label={copy.common.interactionStatuses.cancelled}
                        locale={locale}
                      />
                    ) : phase === 'error' ? (
                      <StatusBadge
                        status="error"
                        label={copy.practice.stateErrorTitle}
                        locale={locale}
                      />
                    ) : isReplay ? (
                      <StatusBadge
                        status="finished"
                        label={copy.conversation.replay.finishedTitle}
                        locale={locale}
                      />
                    ) : sessionStatus?.assessmentStatus === 'completed' ? (
                      <StatusBadge
                        status="completed"
                        label={copy.common.assessmentStatuses.completed}
                        locale={locale}
                      />
                    ) : sessionStatus?.assessmentStatus === 'withheld' ? (
                      <StatusBadge
                        status="withheld"
                        label={copy.common.assessmentStatuses.withheld}
                        locale={locale}
                      />
                    ) : sessionStatus?.assessmentStatus === 'failed' ||
                      sessionStatus?.interactionStatus === 'failed' ? (
                      <StatusBadge
                        status="failed"
                        label={copy.common.assessmentStatuses.failed}
                        locale={locale}
                      />
                    ) : (
                      <StatusBadge
                        status="finished"
                        label={copy.common.interactionStatuses.finished}
                        locale={locale}
                      />
                    )}
                  </div>
                )}

                <Heading
                  as="h1"
                  role="section"
                  className="mt-2 text-balance text-xl font-bold tracking-tight sm:text-2xl"
                >
                  {summaryTitle}
                </Heading>

                <Text role="supporting" className="mt-1.5 max-w-md">
                  {summarySubtitle}
                </Text>

                {hasFinalScore ? (
                  <div className="mt-4 inline-flex items-center gap-2 rounded-full border border-[var(--activity-conversation-line)] bg-[var(--activity-conversation-soft)] px-4 py-1.5 text-sm font-semibold tabular-nums text-[var(--activity-conversation-ink)]">
                    <CheckCircle2 className="size-4" aria-hidden="true" />
                    <span>
                      {copy.conversation.summary.assessmentLabel}:{' '}
                      {copy.conversation.summary.scoreValue(parsedScore)}
                    </span>
                  </div>
                ) : null}
              </div>

              <div className="mt-5 grid grid-cols-3 gap-2 rounded-[var(--radius-card)] border border-border/70 bg-muted/40 p-3 text-center">
                <div>
                  <p className="text-[11px] font-medium text-muted-foreground">
                    {copy.conversation.summary.durationLabel}
                  </p>
                  <p className="mt-0.5 text-sm font-semibold tabular-nums text-foreground">
                    {formatDuration(elapsedSeconds)}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] font-medium text-muted-foreground">
                    {copy.conversation.turnsLabel}
                  </p>
                  <p className="mt-0.5 text-sm font-semibold tabular-nums text-foreground">
                    {turns}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] font-medium text-muted-foreground">
                    {copy.conversation.interruptionsLabel}
                  </p>
                  <p className="mt-0.5 text-sm font-semibold tabular-nums text-foreground">
                    {interruptions}
                  </p>
                </div>
              </div>

              {objectives.length > 0 ? (
                <div className="mt-4 space-y-2">
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    {copy.conversation.summary.objectivesLabel}
                  </p>
                  {objectiveProgress.length === 0 ? (
                    <p className="text-xs leading-relaxed text-muted-foreground">
                      {copy.conversation.summary.noObjectivesRecorded}
                    </p>
                  ) : null}
                  <ol className="space-y-1.5 text-xs sm:text-sm">
                    {objectives.map((objective, index) => {
                      const prog = objectiveProgress.find(
                        (item) => item.key === objective.key,
                      );
                      const isMet = prog?.status === 'met';
                      return (
                        <li
                          key={objective.key}
                          className="flex items-start gap-2 text-foreground"
                        >
                          <span
                            aria-hidden="true"
                            className={cn(
                              'mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border text-[10px] font-semibold tabular-nums',
                              isMet
                                ? 'border-[var(--activity-conversation-line)] bg-[var(--activity-conversation-soft)] text-[var(--activity-conversation-ink)]'
                                : 'border-border bg-muted/70 text-muted-foreground',
                            )}
                          >
                            {isMet ? <Check className="size-2.5" /> : index + 1}
                          </span>
                          <span className="min-w-0 flex-1">
                            {objective.text}
                          </span>
                          {prog ? (
                            <Badge
                              variant={isMet ? 'conversation' : 'outline'}
                              size="sm"
                              className="shrink-0"
                            >
                              {
                                copy.conversation.objectiveProgressLabels[
                                  prog.status
                                ]
                              }
                            </Badge>
                          ) : null}
                        </li>
                      );
                    })}
                  </ol>
                </div>
              ) : null}

              <div className="mt-6 flex flex-col gap-2.5 border-t border-border/60 pt-4 sm:flex-row sm:flex-wrap sm:items-center sm:justify-center">
                {sessionSlug && !isReplay ? (
                  <Button
                    asChild
                    size="lg"
                    tone="conversation"
                    className="w-full sm:w-auto"
                  >
                    <Link
                      href={localeHref(`/app/history/${sessionSlug}`, locale)}
                    >
                      <span>{copy.conversation.summary.viewHistoryCta}</span>
                    </Link>
                  </Button>
                ) : null}

                {phase === 'error' ? (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => void handleStart()}
                  >
                    <RotateCcw className="size-4" aria-hidden="true" />
                    <span>{uiCopy.actions.retry}</span>
                  </Button>
                ) : null}

                <Button asChild variant="outline" className="w-full sm:w-auto">
                  <Link href={conversationDetailHref}>
                    <span>{copy.conversation.summary.practiceAgainAction}</span>
                  </Link>
                </Button>

                <Button asChild variant="ghost" className="w-full sm:w-auto">
                  <Link href={unitHref}>
                    <span>{copy.conversation.summary.backToUnitAction}</span>
                  </Link>
                </Button>
              </div>
            </div>
          </div>
        )}
      </main>

      <Sheet
        open={objectivesOpen}
        onOpenChange={setObjectivesOpen}
        side="right"
        title={copy.conversation.live.objectivesSheetTitle}
        description={copy.conversation.live.objectivesSheetDescription}
        closeLabel={uiCopy.actions.close}
      >
        <dl className="space-y-5 text-sm">
          {isSynthetic ? (
            <div>
              <Badge variant="outline">
                {copy.learning.syntheticBadgeLabel}
              </Badge>
            </div>
          ) : null}

          {contextSummary ? (
            <div>
              <dt className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                {copy.conversation.contextSummaryLabel}
              </dt>
              <dd className="mt-1.5 text-pretty leading-relaxed text-foreground">
                {contextSummary}
              </dd>
            </div>
          ) : null}

          <div>
            <dt className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              {copy.conversation.studentRoleLabel}
            </dt>
            <dd className="mt-2">
              <span className="inline-flex items-center rounded-full border border-[var(--activity-conversation-line)] bg-[var(--activity-conversation-soft)] px-3 py-1 text-xs font-semibold text-[var(--activity-conversation-ink)]">
                {publicScenario.context.studentRole ??
                  copy.conversation.studentRoleFallback}
              </span>
            </dd>
          </div>

          {objectives.length > 0 ? (
            <div>
              <dt className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                {copy.unitDetail.objectivesTitle}
              </dt>
              <dd className="mt-2">
                <ol className="space-y-2.5 text-foreground">
                  {objectives.map((objective, index) => {
                    const prog = objectiveProgress.find(
                      (item) => item.key === objective.key,
                    );
                    const isMet = prog?.status === 'met';
                    return (
                      <li
                        key={objective.key}
                        className="flex items-start gap-2.5 text-pretty leading-relaxed"
                      >
                        <span
                          aria-hidden="true"
                          className={cn(
                            'mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full border text-[11px] font-semibold tabular-nums',
                            isMet
                              ? 'border-[var(--activity-conversation-line)] bg-[var(--activity-conversation-soft)] text-[var(--activity-conversation-ink)]'
                              : 'border-border bg-muted/70 text-muted-foreground',
                          )}
                        >
                          {isMet ? <Check className="size-3" /> : index + 1}
                        </span>
                        <span className="min-w-0 flex-1">{objective.text}</span>
                        {prog ? (
                          <Badge
                            variant={isMet ? 'conversation' : 'outline'}
                            className="shrink-0"
                          >
                            {
                              copy.conversation.objectiveProgressLabels[
                                prog.status
                              ]
                            }
                          </Badge>
                        ) : (
                          <Clock
                            className="mt-0.5 size-3.5 shrink-0 text-muted-foreground"
                            aria-hidden="true"
                          />
                        )}
                      </li>
                    );
                  })}
                </ol>
              </dd>
            </div>
          ) : null}
        </dl>
      </Sheet>

      <Dialog
        open={endCallDialogOpen}
        onOpenChange={setEndCallDialogOpen}
        title={copy.conversation.live.endCallDialogTitle}
        description={copy.conversation.live.endCallDialogDescription}
        closeLabel={uiCopy.actions.close}
        footer={
          <>
            <Button
              type="button"
              variant="outline"
              onClick={() => setEndCallDialogOpen(false)}
            >
              {copy.conversation.live.endCallContinueAction}
            </Button>
            <Button
              type="button"
              variant="ghost"
              className="text-destructive hover:bg-destructive-subtle hover:text-destructive-subtle-foreground"
              onClick={() => void handleCancelConfirm()}
            >
              {copy.conversation.live.endCallCancelAction}
            </Button>
            <Button
              type="button"
              tone="conversation"
              onClick={() => void handleFinish()}
            >
              {copy.conversation.live.endCallFinishAction}
            </Button>
          </>
        }
      />

      <ConfirmDialog
        open={exitDialogOpen}
        onOpenChange={setExitDialogOpen}
        title={copy.practice.cancelConfirmTitle}
        description={
          isReplay
            ? copy.conversation.replay.cancelDescription
            : copy.practice.cancelConfirmDescription
        }
        confirmLabel={copy.practice.cancelConfirmAction}
        cancelLabel={copy.practice.stayAction}
        variant="destructive"
        locale={locale}
        onConfirm={handleConfirmExit}
      />
    </div>
  );
}
