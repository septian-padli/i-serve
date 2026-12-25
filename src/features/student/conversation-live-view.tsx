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
import { usePracticeContent } from './use-practice-content';
import { useQueryClient } from '@tanstack/react-query';
import { notifyStudentSessionMutation } from './student-cache';
import { subscribeAssessmentPolling } from '@/lib/query/assessment-polling';
import { ApiProblemError, m03Client } from '@/features/conversation/api-client';
import { createReconnectController } from '@/features/conversation/reconnect';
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
  ActivityBadge,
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
import { ConversationObjectivesStatus } from './conversation-objectives-status';
import { captureLeaveDestination } from './conversation-leave-guard';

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

function ConversationDialogSessionSummary({
  elapsedSeconds,
  turns,
  turnsLabel,
  objectivesLabel,
  metCount,
  objectivesTotal,
}: {
  elapsedSeconds: number;
  turns: number;
  turnsLabel: string;
  objectivesLabel: string;
  metCount: number;
  objectivesTotal: number;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-control-soft)] border border-border/80 bg-muted/40 px-3.5 py-2.5 text-xs text-muted-foreground">
      <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
        <Clock className="size-3.5 text-muted-foreground" aria-hidden="true" />
        {formatDuration(elapsedSeconds)}
      </span>
      <span>
        {turnsLabel}:{' '}
        <strong className="font-semibold text-foreground">{turns}</strong>
      </span>
      {objectivesTotal > 0 ? (
        <span>
          {objectivesLabel}:{' '}
          <strong className="font-semibold text-foreground">
            {metCount}/{objectivesTotal}
          </strong>
        </span>
      ) : null}
    </div>
  );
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
const CONVERSATION_SOFT_BUTTON_CLASS =
  'border-[var(--activity-conversation-line)] bg-[var(--activity-conversation-soft)]/40 text-[var(--activity-conversation-ink)] hover:bg-[var(--activity-conversation-soft)]';

function mapPhaseToOrbState(phase: ConversationPhase): ElevenLabsOrbState {
  switch (phase) {
    case 'ready':
    case 'completed':
    case 'cancelled':
    case 'error':
      return 'idle';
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

function shapeOrbVoiceVolume(rawVolume: number, floor: number): number {
  if (!Number.isFinite(rawVolume) || rawVolume <= 0) return floor;
  const boosted = Math.pow(rawVolume * 3.2, 0.85);
  return Math.min(1, Math.max(floor, floor + boosted * (1 - floor)));
}

/**
 * Whether a close without a prior terminal event should be reconnected. Policy
 * (superseded, revoked, rejected) and format closes would only fail again.
 */
export function shouldReconnect(code: number, reason: string): boolean {
  if (code === 1003) return false;
  return code !== 1008 || reason === 'Hello handshake timeout';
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
  enableTranscript = false,
  enableSimulatedTurn = false,
}: {
  unitSlug: string;
  scenarioSlug: string;
  initialUnit?: UnitPublic | null;
  initialScenario?: ScenarioPublic | null;
  enableReplay?: boolean;
  /** Server emits `transcript_delta` only when enabled. */
  enableTranscript?: boolean;
  /** Only the mock live provider accepts simulated speech turns. */
  enableSimulatedTurn?: boolean;
}) {
  const router = useRouter();
  const { locale, appearance, profile } = useProtectedSession();
  const queryClient = useQueryClient();
  const uiCopy = getUiCopy(locale);
  const copy = getStudentUiCopy(locale);

  const { publicUnit, publicScenario, loadState, retry } = usePracticeContent({
    unitSlug,
    scenarioSlug,
    initialUnit,
    initialScenario,
  });
  // Keep the validated content already shown for this mounted live view while
  // access revalidation is pending, so a foreground return does not unmount
  // the conversation or replace the active session.
  const contentKey = `${unitSlug}/${scenarioSlug}`;
  const [retainedContent, setRetainedContent] = React.useState<{
    key: string;
    unit: UnitPublic;
    scenario: ScenarioPublic;
  } | null>(null);
  if (
    publicUnit &&
    publicScenario &&
    (retainedContent?.key !== contentKey ||
      retainedContent.unit !== publicUnit ||
      retainedContent.scenario !== publicScenario)
  ) {
    setRetainedContent({
      key: contentKey,
      unit: publicUnit,
      scenario: publicScenario,
    });
  }
  const retainedForCurrent =
    retainedContent?.key === contentKey && loadState !== 'not_found'
      ? retainedContent
      : null;
  const activeUnit = publicUnit ?? retainedForCurrent?.unit ?? null;
  const activeScenario = publicScenario ?? retainedForCurrent?.scenario ?? null;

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
  const [micFailed, setMicFailed] = React.useState(false);
  const [connection, setConnection] = React.useState<
    'ok' | 'reconnecting' | 'lost'
  >('ok');
  const [micActive, setMicActive] = React.useState(false);
  const [micMuted, setMicMuted] = React.useState(false);

  const [captionsEnabled, setCaptionsEnabled] = React.useState(false);
  const [captionLines, setCaptionLines] = React.useState<CaptionLine[]>([]);
  const [objectivesOpen, setObjectivesOpen] = React.useState(false);
  const [endCallDialogOpen, setEndCallDialogOpen] = React.useState(false);
  const [exitDialogOpen, setExitDialogOpen] = React.useState(false);
  const [leaveDialogKind, setLeaveDialogKind] = React.useState<
    'reload' | 'navigate' | null
  >(null);

  const [mode, setMode] = React.useState<'mock' | 'replay'>('mock');
  const [replayFile, setReplayFile] = React.useState<File | null>(null);
  const isReplay = enableReplay && mode === 'replay';

  const clientRef = React.useRef<ConversationRealtimeClient | null>(null);
  const etagRef = React.useRef<string | null>(null);
  const sessionSlugRef = React.useRef<string | null>(null);
  const pollStopRef = React.useRef<(() => void) | null>(null);
  const replayRef = React.useRef<HTMLAudioElement | null>(null);
  const replayFileRef = React.useRef<File | null>(null);
  const continueCallRef = React.useRef<HTMLButtonElement>(null);
  const stayInCallRef = React.useRef<HTMLButtonElement>(null);
  const leaveDialogCancelRef = React.useRef<HTMLButtonElement>(null);
  const allowUnloadRef = React.useRef(false);
  const pendingLeaveHrefRef = React.useRef<string | null>(null);
  const reconnectRef = React.useRef<ReturnType<
    typeof createReconnectController
  > | null>(null);
  React.useEffect(() => {
    replayFileRef.current = replayFile;
  }, [replayFile]);
  React.useEffect(() => {
    if (endCallDialogOpen) {
      continueCallRef.current?.focus();
    }
  }, [endCallDialogOpen]);
  React.useEffect(() => {
    if (exitDialogOpen) {
      stayInCallRef.current?.focus();
    }
  }, [exitDialogOpen]);
  React.useEffect(() => {
    if (leaveDialogKind) {
      leaveDialogCancelRef.current?.focus();
    }
  }, [leaveDialogKind]);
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
    pollStopRef.current?.();
    pollStopRef.current = null;
  }, []);

  const pollAssessmentUntilTerminal = React.useCallback(
    (slug: string, initialDelayMs = 1000) => {
      clearPollTimer();
      let active = true;
      const unsubscribe = subscribeAssessmentPolling({
        scope: { profileSlug: profile.slug, role: 'student' },
        sessionSlug: slug,
        initialDelayMs,
        fetchStatus: (signal) => m03Client.getSessionStatus(slug, { signal }),
        onStatus: (data, etag) => {
          if (!active) return;
          if (etag) etagRef.current = etag;
          setSessionStatus(data);
        },
        onTerminal: (data) => {
          if (!active) return;
          if (data.interactionStatus === 'cancelled') {
            setPhase('cancelled');
            notifyStudentSessionMutation(queryClient, profile.slug, slug);
            return;
          }
          setPhase('completed');
          notifyStudentSessionMutation(queryClient, profile.slug, slug);
          void (async () => {
            try {
              const fullSession = await m03Client.getSession(slug);
              if (!active) return;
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
          })();
        },
      });
      pollStopRef.current = () => {
        active = false;
        unsubscribe();
      };
    },
    [clearPollTimer, queryClient, profile.slug],
  );

  const stopReconnect = React.useCallback(() => {
    reconnectRef.current?.stop();
    reconnectRef.current = null;
    setConnection('ok');
  }, []);

  const showTerminalStatus = React.useCallback(
    (status: SessionStatus) => {
      stopReconnect();
      setSessionStatus(status);
      setMicActive(false);
      setMicFailed(false);
      setCaptionLines([]);
      notifyStudentSessionMutation(
        queryClient,
        profile.slug,
        status.sessionSlug,
      );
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
    [pollAssessmentUntilTerminal, queryClient, profile.slug, stopReconnect],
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
      stopReconnect();
      setActionError(null);
      setMicFailed(false);
      setMicMuted(false);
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

        const isStale = () =>
          clientRef.current !== client || Boolean(options?.isCancelled?.());
        const client: ConversationRealtimeClient =
          new ConversationRealtimeClient({
            onReady: async (payload) => {
              if (isStale()) return;
              reconnectRef.current?.connected();
              setConnection('ok');
              setActionError(null);
              // A resumed session gets no new greeting from the server.
              setPhase(
                !payload.resumed && created.data.progress.initiator === 'ai'
                  ? 'guest-speaking'
                  : 'listening',
              );
              const micResult = await client.startMicrophone();
              if (isStale()) return;
              setMicActive(micResult.ok);
              setMicFailed(!micResult.ok);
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
              if (err.code === 'MICROPHONE_UNAVAILABLE') {
                setMicActive(false);
                setMicFailed(true);
              }
              if (!err.retryable) {
                stopReconnect();
                setPhase('error');
              }
            },
            onTerminal: showTerminalStatus,
            onClose: (ev) => {
              if (isStale()) return;
              setMicActive(false);
              // Null once terminal, fatal or user-ended.
              if (!reconnectRef.current) return;
              if (!shouldReconnect(ev.code, ev.reason)) {
                stopReconnect();
                setPhase('error');
                return;
              }
              setConnection('reconnecting');
              // Playback callbacks do not fire for a dropped socket.
              setPhase((prev) => (prev === 'connecting' ? prev : 'listening'));
              reconnectRef.current.connectionLost();
            },
          });

        // Drops a ticket that arrives after a newer attempt has started.
        let attemptSeq = 0;
        const controller = createReconnectController({
          attempt: async () => {
            const seq = attemptSeq;
            const isSuperseded = () =>
              seq !== attemptSeq ||
              reconnectRef.current !== controller ||
              isStale();
            try {
              const nextTicket = await m03Client.issueTicket(createdSlug);
              if (isSuperseded()) return;
              client.connect(nextTicket);
            } catch (err) {
              if (isSuperseded()) return;
              const rejected =
                err instanceof ApiProblemError &&
                err.status >= 400 &&
                err.status < 500 &&
                err.status !== 408 &&
                err.status !== 429;
              if (!rejected) throw err;
              // The server will never issue another ticket for this session.
              stopReconnect();
              client.close();
              try {
                const { data } = await m03Client.getSessionStatus(createdSlug);
                if (isStale()) return;
                if (
                  ['finished', 'cancelled', 'failed'].includes(
                    data.interactionStatus,
                  )
                ) {
                  showTerminalStatus(data);
                  return;
                }
              } catch {
                // Fall through to the ticket rejection.
              }
              setActionError(err.message);
              setPhase('error');
            }
          },
          onAttempt: () => {
            attemptSeq += 1;
            setConnection('reconnecting');
          },
          onGiveUp: () => {
            client.close();
            setConnection('lost');
          },
        });

        clientRef.current = client;
        reconnectRef.current = controller;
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
      scenarioSlug,
      showTerminalStatus,
      stopReconnect,
      unitSlug,
    ],
  );

  const availability = activeScenario?.activities.find(
    (entry) => entry.activityType === 'conversation',
  );
  const isAvailable = Boolean(availability?.available);
  // Access revalidation can report loading while cached content is still
  // present. Treat that as ready so a foreground return does not unmount the
  // live view and replace the active session.
  const contentReady = Boolean(activeUnit && activeScenario);

  const startLiveSessionRef = React.useRef(startLiveSession);
  const playReplayRef = React.useRef(playReplay);
  React.useEffect(() => {
    startLiveSessionRef.current = startLiveSession;
    playReplayRef.current = playReplay;
  }, [playReplay, startLiveSession]);

  React.useEffect(() => {
    if (!contentReady || !isAvailable) return;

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
          queueMicrotask(() => {
            if (!cancelled) {
              void playReplayRef.current(false, resolvedReplayFile);
            }
          });
        }
      } else {
        setPhase('ready');
      }
    } else {
      // Defer until after React Strict Mode's synchronous setup/cleanup replay
      // so it cannot create a duplicate server session.
      queueMicrotask(() => {
        if (!cancelled) {
          void startLiveSessionRef.current({ isCancelled: () => cancelled });
        }
      });
    }
    return () => {
      cancelled = true;
      clearPollTimer();
      stopReconnect();
      stopReplay();
      clientRef.current?.close();
      clientRef.current = null;
      setCaptionLines([]);
    };
  }, [
    clearPollTimer,
    enableReplay,
    isAvailable,
    contentReady,
    scenarioSlug,
    stopReconnect,
    stopReplay,
    unitSlug,
  ]);

  const isSessionTimingActive =
    connection === 'ok' &&
    (phase === 'listening' ||
      phase === 'guest-speaking' ||
      phase === 'interrupted');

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
    if (!isActive || isReplay || typeof window === 'undefined') return;
    allowUnloadRef.current = false;
    const conversationHref = window.location.href;
    const currentHistoryState = window.history.state as Record<
      string,
      unknown
    > | null;
    const guardState = {
      ...(currentHistoryState ?? {}),
      __conversationLeaveGuard: true,
    };
    if (!currentHistoryState?.__conversationLeaveGuard) {
      window.history.pushState(guardState, '', conversationHref);
    }
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      if (allowUnloadRef.current) return;
      event.preventDefault();
      event.returnValue = '';
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      const key = event.key.toLowerCase();
      const isReloadShortcut =
        event.key === 'F5' || ((event.metaKey || event.ctrlKey) && key === 'r');
      if (!isReloadShortcut) return;
      event.preventDefault();
      pendingLeaveHrefRef.current = null;
      setLeaveDialogKind('reload');
    };
    const handlePopState = () => {
      if (allowUnloadRef.current) return;
      const destinationHref = captureLeaveDestination(
        window.history,
        window.location.href,
        guardState,
        conversationHref,
      );
      if (destinationHref === null) return;
      pendingLeaveHrefRef.current = destinationHref;
      setLeaveDialogKind('navigate');
    };
    const handleDocumentClick = (event: MouseEvent) => {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      ) {
        return;
      }
      const anchor =
        event.target instanceof Element
          ? event.target.closest('a[href]')
          : null;
      if (!(anchor instanceof HTMLAnchorElement)) return;
      if (anchor.target && anchor.target !== '_self') return;
      if (anchor.hasAttribute('download')) return;
      const target = new URL(anchor.href, window.location.href);
      if (
        (target.protocol !== 'http:' && target.protocol !== 'https:') ||
        target.href === window.location.href
      ) {
        return;
      }
      event.preventDefault();
      pendingLeaveHrefRef.current = target.href;
      setLeaveDialogKind('navigate');
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('popstate', handlePopState);
    document.addEventListener('click', handleDocumentClick, true);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('popstate', handlePopState);
      document.removeEventListener('click', handleDocumentClick, true);
    };
  }, [isActive, isReplay]);

  if (loadState === 'loading' && !contentReady) {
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

  if (loadState === 'error' && !contentReady) {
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
              onRetry={retry}
              locale={locale}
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

  if (loadState === 'not_found' || !activeUnit || !activeScenario) {
    return (
      <PracticeUnavailableState
        title={copy.conversation.title}
        unitSlug={unitSlug}
        hasPublishedUnit={Boolean(activeUnit)}
        reason={copy.practice.unavailableScenario}
        locale={locale}
      />
    );
  }

  if (!availability?.available) {
    return (
      <PracticeUnavailableState
        title={activeScenario.title}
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
    setMicFailed(false);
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

  const handleRetryMicrophone = async () => {
    const client = clientRef.current;
    if (!client?.isOpen) return;
    setActionError(null);
    const result = await client.startMicrophone();
    if (clientRef.current !== client) return;
    setMicActive(result.ok);
    setMicFailed(!result.ok);
  };

  const handleRetryConnection = () => {
    setConnection('reconnecting');
    reconnectRef.current?.retry();
  };

  const cancelSessionOverRest = async (slug: string) => {
    try {
      const latest = await m03Client.getSession(slug);
      if (latest.etag) {
        const { data } = await m03Client.cancelSession(slug, latest.etag);
        setSessionStatus(data);
        notifyStudentSessionMutation(queryClient, profile.slug, slug);
      }
    } catch {
      // Best-effort cancel if already closed.
    }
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
    stopReconnect();
    client?.close();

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
      notifyStudentSessionMutation(queryClient, profile.slug, slug);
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
    stopReconnect();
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
    client?.close();
    if (slug) await cancelSessionOverRest(slug);
    setPhase('cancelled');
  };

  const handleExitRequest = () => {
    if (isActive) {
      setExitDialogOpen(true);
      return;
    }
    clearPollTimer();
    stopReconnect();
    stopReplay();
    clientRef.current?.close();
    clientRef.current = null;
    router.push(conversationDetailHref);
  };

  const handleConfirmExit = () => {
    setExitDialogOpen(false);
    clearPollTimer();
    stopReconnect();
    stopReplay();
    if (isActive && clientRef.current?.isOpen) {
      clientRef.current.cancel();
    } else if (isActive && !isReplay && sessionSlugRef.current) {
      void cancelSessionOverRest(sessionSlugRef.current);
    }
    clientRef.current?.close();
    clientRef.current = null;
    setCaptionLines([]);
    allowUnloadRef.current = true;
    try {
      router.replace(conversationDetailHref);
    } catch (err) {
      allowUnloadRef.current = false;
      setActionError(
        err instanceof Error ? err.message : copy.practice.stateErrorTitle,
      );
    }
  };
  const closeLeaveDialog = () => {
    pendingLeaveHrefRef.current = null;
    setLeaveDialogKind(null);
  };

  const handleConfirmLeave = () => {
    const kind = leaveDialogKind;
    const pendingHref = pendingLeaveHrefRef.current;
    pendingLeaveHrefRef.current = null;
    setLeaveDialogKind(null);
    if (kind === 'reload') {
      allowUnloadRef.current = true;
      window.location.reload();
      return;
    }
    if (pendingHref) {
      const target = new URL(pendingHref, window.location.href);
      allowUnloadRef.current = true;
      if (target.origin === window.location.origin) {
        try {
          router.replace(`${target.pathname}${target.search}${target.hash}`);
        } catch (err) {
          allowUnloadRef.current = false;
          setActionError(
            err instanceof Error ? err.message : copy.practice.stateErrorTitle,
          );
        }
      } else {
        window.location.replace(target.href);
      }
      return;
    }
    allowUnloadRef.current = true;
    try {
      router.replace(conversationDetailHref);
    } catch (err) {
      allowUnloadRef.current = false;
      setActionError(
        err instanceof Error ? err.message : copy.practice.stateErrorTitle,
      );
    }
  };

  const contextSummary =
    activeScenario.context.brief ??
    activeScenario.summary ??
    activeScenario.context.setting ??
    '';
  const objectives =
    activeScenario.objectives.length > 0
      ? activeScenario.objectives
      : activeUnit.objectives;
  const metCount = objectives.filter(
    (obj) =>
      objectiveProgress.find((item) => item.key === obj.key)?.status === 'met',
  ).length;
  // C09: listed public objectives exclude the internal closing requirement.
  // Do not imply full session completion while the live stage is still active.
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

  const allListedObjectivesMet =
    objectives.length > 0 && metCount === objectives.length;
  const awaitingClosing =
    phase === 'listening' ||
    phase === 'guest-speaking' ||
    phase === 'interrupted';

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

  const isDisconnected = connection !== 'ok';
  const statusLabel =
    connection === 'reconnecting'
      ? copy.conversation.live.reconnecting
      : connection === 'lost'
        ? copy.conversation.live.connectionLost
        : voiceState.label;
  const orbAgentState =
    connection === 'reconnecting'
      ? 'thinking'
      : connection === 'lost'
        ? 'idle'
        : mapPhaseToOrbState(phase);
  const canSimulate = enableSimulatedTurn || isReplay;
  const orbColors = ORB_PALETTE_BY_APPEARANCE[appearance];
  const orbVolumeMode: 'auto' | 'manual' =
    !isDisconnected &&
    (phase === 'guest-speaking' ||
      phase === 'listening' ||
      phase === 'interrupted')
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
                  {activeScenario.title}
                </Heading>

                <ActivityBadge
                  activityType="conversation"
                  size="sm"
                  className="hidden shrink-0 sm:inline-flex"
                >
                  {copy.common.activityNames.conversation}
                </ActivityBadge>
                {isReplay ? (
                  <Badge
                    variant="outline"
                    size="sm"
                    className="hidden shrink-0 sm:inline-flex"
                  >
                    {copy.conversation.replay.label}
                  </Badge>
                ) : (
                  <StatusBadge
                    status="simulation"
                    locale={locale}
                    className="hidden shrink-0 sm:inline-flex"
                  />
                )}
              </div>

              <Button
                type="button"
                variant="destructive"
                size="sm"
                aria-label={copy.conversation.live.exitLabel}
                onClick={handleExitRequest}
                className="w-11 shrink-0 gap-1.5 px-0 sm:w-auto sm:px-3"
              >
                <LogOut className="size-4" aria-hidden="true" />
                <span className="hidden sm:inline">
                  {copy.conversation.live.exitLabel}
                </span>
              </Button>
            </div>

            {/* Row 2: Elapsed time, Transcript toggle, and Task/Objectives trigger */}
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
                {enableTranscript ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    aria-pressed={captionsEnabled}
                    aria-label={`${copy.conversation.live.captionsToggleLabel}: ${captionsEnabled ? copy.conversation.live.captionsOn : copy.conversation.live.captionsOff}`}
                    onClick={() => setCaptionsEnabled((prev) => !prev)}
                    className={cn(
                      'min-h-11 w-11 shrink-0 gap-1.5 px-0 sm:w-auto sm:px-3',
                      captionsEnabled && CONVERSATION_SOFT_BUTTON_CLASS,
                    )}
                  >
                    <Captions className="size-4" aria-hidden="true" />
                    <span className="hidden sm:inline">
                      {copy.conversation.live.transcriptLabel}
                    </span>
                  </Button>
                ) : null}

                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  aria-label={`${copy.conversation.live.objectivesButton(
                    metCount,
                    objectives.length,
                  )}, ${copy.conversation.live.objectivesListedLabel}`}
                  onClick={() => setObjectivesOpen(true)}
                  className={cn(
                    'min-h-11 w-11 shrink-0 gap-1.5 px-0 sm:w-auto sm:px-3',
                    CONVERSATION_SOFT_BUTTON_CLASS,
                  )}
                >
                  <ListChecks className="size-4" aria-hidden="true" />
                  <span className="hidden tabular-nums sm:inline">
                    {copy.conversation.live.objectivesButton(
                      metCount,
                      objectives.length,
                    )}
                  </span>
                </Button>
              </div>
            </div>
            <ConversationObjectivesStatus
              locale={locale}
              awaitingClosing={awaitingClosing}
              allListedObjectivesMet={allListedObjectivesMet}
            />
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
                    if (phase !== 'listening' && phase !== 'interrupted') {
                      return undefined;
                    }
                    if (micMuted) return 0;
                    if (!micActive || !clientRef.current) return undefined;
                    return shapeOrbVoiceVolume(
                      clientRef.current.getInputVolume(),
                      0.12,
                    );
                  }}
                  getOutputVolume={() => {
                    if (phase !== 'guest-speaking') return undefined;
                    if (
                      isReplay ||
                      !clientRef.current?.hasActivePlaybackAudio()
                    ) {
                      return undefined;
                    }
                    return shapeOrbVoiceVolume(
                      clientRef.current.getOutputVolume(),
                      0.24,
                    );
                  }}
                  className="size-full"
                />
              </div>

              <p
                aria-live="polite"
                className="mt-4 max-w-md truncate text-base font-semibold tracking-tight text-foreground sm:text-lg"
              >
                {statusLabel}
              </p>

              {micMuted && isActive ? (
                <Badge variant="warning" size="sm" className="mt-2">
                  <MicOff className="size-3" aria-hidden="true" />
                  <span>{copy.conversation.live.mutedBadge}</span>
                </Badge>
              ) : null}

              {actionError && !isDisconnected ? (
                <p
                  role="alert"
                  className="mt-2 max-w-md rounded-lg border border-destructive/30 bg-destructive-subtle px-3 py-1.5 text-xs text-destructive-subtle-foreground"
                >
                  {actionError}
                </p>
              ) : null}

              {micFailed && isActive && !isDisconnected ? (
                <div className="mt-2 flex max-w-md flex-col items-center gap-2 rounded-lg border border-border/70 bg-muted/75 px-3 py-2 text-xs text-muted-foreground">
                  <p>{copy.conversation.live.micUnavailableGuidance}</p>
                  <Button
                    type="button"
                    size="xs"
                    variant="outline"
                    onClick={() => void handleRetryMicrophone()}
                  >
                    <RotateCcw className="size-4" aria-hidden="true" />
                    <span>{uiCopy.actions.retry}</span>
                  </Button>
                </div>
              ) : null}

              {connection === 'lost' && isActive ? (
                <div className="mt-3 flex flex-wrap justify-center gap-2">
                  <Button
                    type="button"
                    tone="conversation"
                    onClick={handleRetryConnection}
                  >
                    <RotateCcw className="size-4" aria-hidden="true" />
                    <span>{uiCopy.actions.retry}</span>
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={handleExitRequest}
                  >
                    <LogOut className="size-4" aria-hidden="true" />
                    <span>{copy.conversation.live.exitLabel}</span>
                  </Button>
                </div>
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
                        size="lg"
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
                  emptyLabel={copy.conversation.live.captionsWaiting}
                  className="mt-4"
                />
              ) : null}
            </div>

            {isActive ? (
              <div className="shrink-0 px-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-2">
                <div
                  role="group"
                  aria-label={statusLabel}
                  className="mx-auto grid w-full max-w-md grid-cols-2 items-center gap-2.5 rounded-[var(--radius-card)] border border-border/70 bg-card/90 p-2.5 shadow-[var(--shadow-raised)] backdrop-blur-md sm:flex sm:w-fit sm:max-w-full sm:flex-wrap sm:justify-center sm:gap-3 sm:rounded-full sm:px-3 sm:py-2"
                >
                  {micActive &&
                  (phase === 'listening' || phase === 'interrupted') ? (
                    <Button
                      type="button"
                      size="xs"
                      variant={micMuted ? 'secondary' : 'outline'}
                      aria-pressed={micMuted}
                      disabled={isDisconnected}
                      onClick={handleToggleMute}
                      className={cn(
                        'w-full sm:w-auto sm:px-3.5 sm:text-[0.82rem] sm:[&_svg]:size-4',
                        !canSimulate && 'col-span-2 sm:col-span-1',
                      )}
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
                      variant="secondary-outline"
                      size="xs"
                      disabled={isDisconnected}
                      onClick={handleBargeIn}
                      className={cn(
                        'w-full sm:w-auto sm:px-3.5 sm:text-[0.82rem] sm:[&_svg]:size-4',
                        !canSimulate && 'col-span-2 sm:col-span-1',
                      )}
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

                  {canSimulate &&
                  (phase === 'listening' ||
                    phase === 'interrupted' ||
                    (phase === 'guest-speaking' && !isReplay)) ? (
                    <Button
                      type="button"
                      size="xs"
                      variant={
                        phase === 'guest-speaking' || micActive
                          ? 'outline'
                          : 'secondary'
                      }
                      disabled={isDisconnected}
                      onClick={handleSimulatedSpeechTurn}
                      className={cn(
                        'w-full sm:w-auto sm:px-3.5 sm:text-[0.82rem] sm:[&_svg]:size-4',
                        !(
                          (micActive &&
                            (phase === 'listening' ||
                              phase === 'interrupted')) ||
                          phase === 'guest-speaking'
                        ) && 'col-span-2 sm:col-span-1',
                      )}
                    >
                      <Radio className="size-4" aria-hidden="true" />
                      <span className="sm:hidden">
                        {copy.conversation.live.simulateTurnCompact}
                      </span>
                      <span className="hidden sm:inline">
                        {copy.conversation.simulateStudentTurn}
                      </span>
                    </Button>
                  ) : null}

                  <Button
                    type="button"
                    size="xs"
                    variant="destructive"
                    disabled={isDisconnected || phase === 'connecting'}
                    onClick={() => setEndCallDialogOpen(true)}
                    className="col-span-2 w-full sm:col-span-1 sm:w-auto sm:px-3.5 sm:text-[0.82rem] sm:[&_svg]:size-4"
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
            <div className="max-h-full w-full max-w-lg overflow-y-auto rounded-[var(--radius-panel)] border border-border bg-card shadow-[var(--shadow-raised)]">
              <div
                className={cn(
                  'flex flex-col items-center border-b border-border/60 px-5 py-4 text-center sm:px-6 sm:py-5',
                  phase === 'cancelled'
                    ? 'bg-warning-subtle/35'
                    : phase === 'error'
                      ? 'bg-destructive-subtle/25'
                      : 'bg-[var(--activity-conversation-soft)]/35',
                )}
              >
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

              <div className="px-5 pb-5 sm:px-6 sm:pb-6">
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
                              {isMet ? (
                                <Check className="size-2.5" />
                              ) : (
                                index + 1
                              )}
                            </span>
                            <div className="flex min-w-0 flex-1 flex-col gap-1.5 sm:flex-row sm:items-start sm:justify-between sm:gap-2">
                              <span className="min-w-0 flex-1">
                                {objective.text}
                              </span>
                              {prog ? (
                                <Badge
                                  variant={isMet ? 'conversation' : 'outline'}
                                  size="sm"
                                  className="w-fit shrink-0"
                                >
                                  {
                                    copy.conversation.objectiveProgressLabels[
                                      prog.status
                                    ]
                                  }
                                </Badge>
                              ) : null}
                            </div>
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
                      tone="conversation"
                      size="lg"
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

                  <Button
                    asChild
                    variant="outline"
                    className="w-full sm:w-auto"
                  >
                    <Link href={conversationDetailHref}>
                      <span>
                        {copy.conversation.summary.practiceAgainAction}
                      </span>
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
        locale={locale}
        className="w-[min(23rem,90vw)]"
      >
        <dl className="space-y-5 text-sm">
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
                {activeScenario.context.studentRole ??
                  copy.conversation.studentRoleFallback}
              </span>
            </dd>
          </div>

          {objectives.length > 0 ? (
            <div>
              <dt className="flex items-center justify-between gap-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                <span>{copy.unitDetail.objectivesTitle}</span>
                <span className="tabular-nums text-foreground/80">
                  {metCount}/{objectives.length}
                </span>
              </dt>
              <dd className="mt-2.5">
                <ol className="space-y-2.5 text-foreground">
                  {objectives.map((objective, index) => {
                    const prog = objectiveProgress.find(
                      (item) => item.key === objective.key,
                    );
                    const isMet = prog?.status === 'met';
                    return (
                      <li
                        key={objective.key}
                        className={cn(
                          'flex items-start gap-2.5 rounded-[var(--radius-control-soft)] border p-3 text-pretty leading-relaxed transition-colors',
                          isMet
                            ? 'border-[var(--activity-conversation-line)] bg-[var(--activity-conversation-soft)]/50'
                            : 'border-border/80 bg-muted/35',
                        )}
                      >
                        <span
                          aria-hidden="true"
                          className={cn(
                            'mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full border text-[11px] font-semibold tabular-nums',
                            isMet
                              ? 'border-[var(--activity-conversation-line)] bg-[var(--activity-conversation-soft)] text-[var(--activity-conversation-ink)]'
                              : 'border-border bg-card text-muted-foreground',
                          )}
                        >
                          {isMet ? <Check className="size-3" /> : index + 1}
                        </span>
                        <div className="min-w-0 flex-1 space-y-2">
                          <p className="text-sm leading-relaxed text-foreground">
                            {objective.text}
                          </p>
                          <div>
                            {prog ? (
                              <Badge
                                variant={isMet ? 'conversation' : 'outline'}
                                size="sm"
                              >
                                {
                                  copy.conversation.objectiveProgressLabels[
                                    prog.status
                                  ]
                                }
                              </Badge>
                            ) : (
                              <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                                <Clock
                                  className="size-3.5 shrink-0"
                                  aria-hidden="true"
                                />
                                <span>
                                  {
                                    copy.conversation.objectiveProgressLabels
                                      .pending
                                  }
                                </span>
                              </span>
                            )}
                          </div>
                        </div>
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
        locale={locale}
        maxWidthClassName="max-w-md"
        footer={
          <Button
            ref={continueCallRef}
            type="button"
            variant="outline"
            className="w-full sm:w-auto"
            onClick={() => setEndCallDialogOpen(false)}
          >
            {copy.conversation.live.endCallContinueAction}
          </Button>
        }
      >
        <div className="space-y-3">
          <ConversationDialogSessionSummary
            elapsedSeconds={elapsedSeconds}
            turns={turns}
            turnsLabel={copy.conversation.turnsLabel}
            objectivesLabel={copy.conversation.live.objectivesSheetTitle}
            metCount={metCount}
            objectivesTotal={objectives.length}
          />

          <div className="flex flex-col gap-2.5">
            <Button
              type="button"
              tone="conversation"
              size="lg"
              disabled={isDisconnected}
              onClick={() => void handleFinish()}
              className="w-full"
            >
              <CheckCircle2 className="size-4" aria-hidden="true" />
              <span>{copy.conversation.live.endCallFinishAction}</span>
            </Button>

            <Button
              type="button"
              variant="destructive"
              size="lg"
              disabled={isDisconnected}
              onClick={() => void handleCancelConfirm()}
              className="w-full"
            >
              <PhoneOff className="size-4" aria-hidden="true" />
              <span>{copy.conversation.live.endCallCancelAction}</span>
            </Button>
          </div>
        </div>
      </Dialog>

      <Dialog
        open={exitDialogOpen}
        locale={locale}
        onOpenChange={setExitDialogOpen}
        title={copy.practice.cancelConfirmTitle}
        description={
          isReplay
            ? copy.conversation.replay.cancelDescription
            : copy.conversation.live.exitDialogDescription
        }
        closeLabel={uiCopy.actions.close}
        maxWidthClassName="max-w-md"
        footer={
          <Button
            ref={stayInCallRef}
            type="button"
            variant="outline"
            className="w-full sm:w-auto"
            onClick={() => setExitDialogOpen(false)}
          >
            {copy.practice.stayAction}
          </Button>
        }
      >
        <div className="space-y-3">
          <ConversationDialogSessionSummary
            elapsedSeconds={elapsedSeconds}
            turns={turns}
            turnsLabel={copy.conversation.turnsLabel}
            objectivesLabel={copy.conversation.live.objectivesSheetTitle}
            metCount={metCount}
            objectivesTotal={objectives.length}
          />

          <Button
            type="button"
            variant="destructive"
            size="lg"
            onClick={handleConfirmExit}
            className="w-full"
          >
            <LogOut className="size-4" aria-hidden="true" />
            <span>{copy.practice.cancelConfirmAction}</span>
          </Button>
        </div>
      </Dialog>
      <Dialog
        open={leaveDialogKind !== null}
        locale={locale}
        onOpenChange={(open) => {
          if (!open) closeLeaveDialog();
        }}
        title={
          leaveDialogKind === 'reload'
            ? copy.conversation.live.reloadDialogTitle
            : copy.conversation.live.leaveDialogTitle
        }
        description={
          leaveDialogKind === 'reload'
            ? copy.conversation.live.reloadDialogDescription
            : copy.conversation.live.leaveDialogDescription
        }
        closeLabel={uiCopy.actions.close}
        maxWidthClassName="max-w-md"
        footer={
          <Button
            ref={leaveDialogCancelRef}
            type="button"
            variant="outline"
            className="w-full sm:w-auto"
            onClick={closeLeaveDialog}
          >
            {uiCopy.patterns.confirmDialog.cancel}
          </Button>
        }
      >
        <Button
          type="button"
          variant="destructive"
          size="lg"
          onClick={handleConfirmLeave}
          className="w-full"
        >
          {leaveDialogKind === 'reload' ? (
            <RotateCcw className="size-4" aria-hidden="true" />
          ) : (
            <LogOut className="size-4" aria-hidden="true" />
          )}
          <span>
            {leaveDialogKind === 'reload'
              ? copy.conversation.live.reloadDialogConfirm
              : copy.conversation.live.leaveDialogConfirm}
          </span>
        </Button>
      </Dialog>
    </div>
  );
}
