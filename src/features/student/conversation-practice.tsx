'use client';

import { cn } from '@/lib/ui/cn';
import { Heading } from '@/components/ui/typography';
import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Check,
  MessageSquare,
  Mic,
  MicOff,
  PauseCircle,
  PhoneOff,
  Play,
  Radio,
  Volume2,
} from 'lucide-react';
import type {
  ScenarioPublic,
  SessionStatus,
  UnitPublic,
} from '@/contracts/dto';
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
  ConfirmDialog,
  ErrorState,
  LoadingState,
  MetricGrid,
  PracticeFrame,
  SectionCard,
  StatusBadge,
  type PracticeVoiceState,
} from '@/components/patterns';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { SegmentedSwitch } from '@/components/ui/segmented-switch';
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

const STAGE_WAVE_BARS = [
  { heightClass: 'h-3', delayMs: '0ms' },
  { heightClass: 'h-5', delayMs: '120ms' },
  { heightClass: 'h-7', delayMs: '240ms' },
  { heightClass: 'h-4', delayMs: '80ms' },
  { heightClass: 'h-6', delayMs: '200ms' },
  { heightClass: 'h-5', delayMs: '140ms' },
  { heightClass: 'h-3', delayMs: '60ms' },
] as const;

export function ConversationPractice({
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

  const [phase, setPhase] = React.useState<ConversationPhase>('ready');
  const [initiator, setInitiator] = React.useState<'student' | 'ai'>('student');
  const [turns, setTurns] = React.useState(0);
  const [interruptions, setInterruptions] = React.useState(0);
  const [objectiveProgress, setObjectiveProgress] = React.useState<
    ObjectiveProgressItem[]
  >([]);
  const [sessionSlug, setSessionSlug] = React.useState<string | null>(null);
  const [sessionStatus, setSessionStatus] =
    React.useState<SessionStatus | null>(null);
  const [actionError, setActionError] = React.useState<string | null>(null);
  const [micWarning, setMicWarning] = React.useState<string | null>(null);
  const [micActive, setMicActive] = React.useState(false);
  const [micMuted, setMicMuted] = React.useState(false);
  const [cancelDialogOpen, setCancelDialogOpen] = React.useState(false);
  const [mode, setMode] = React.useState<'mock' | 'replay'>('mock');
  const [replayFile, setReplayFile] = React.useState<File | null>(null);
  const isReplay = enableReplay && mode === 'replay';

  const clientRef = React.useRef<ConversationRealtimeClient | null>(null);
  const etagRef = React.useRef<string | null>(null);
  const sessionSlugRef = React.useRef<string | null>(null);
  const pollTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const pollRunRef = React.useRef(0);
  const replayRef = React.useRef<HTMLAudioElement | null>(null);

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

  React.useEffect(() => {
    return () => {
      clearPollTimer();
      stopReplay();
      clientRef.current?.close();
      clientRef.current = null;
    };
  }, [clearPollTimer, stopReplay]);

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
        title={copy.common.activityNames.conversation}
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
        title={copy.common.activityNames.conversation}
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
        title={copy.conversation.title}
        unitSlug={unitSlug}
        hasPublishedUnit={Boolean(publicUnit)}
        reason={copy.practice.unavailableScenario}
        locale={locale}
      />
    );
  }

  const availability = publicScenario.activities.find(
    (entry) => entry.activityType === 'conversation',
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

  const isActive =
    phase === 'connecting' ||
    phase === 'listening' ||
    phase === 'guest-speaking' ||
    phase === 'interrupted';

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

  const playReplay = async (countStudentTurn: boolean) => {
    if (!replayFile) return;

    stopReplay();
    const audio = new Audio(URL.createObjectURL(replayFile));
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
  };

  const handleStart = async () => {
    clearPollTimer();
    setActionError(null);
    setMicWarning(null);
    if (isReplay) {
      if (!replayFile) {
        setActionError(copy.conversation.replay.missingFile);
        return;
      }

      setPhase('listening');
      if (initiator === 'ai') await playReplay(false);
      return;
    }

    setPhase('connecting');

    try {
      const created = await m03Client.createSession({
        unitSlug,
        scenarioSlug,
        activityType: 'conversation',
      });

      const createdSlug = created.data.summary.status.sessionSlug;
      sessionSlugRef.current = createdSlug;
      etagRef.current = created.etag;
      setSessionSlug(createdSlug);
      setSessionStatus(created.data.summary.status);
      setInitiator(created.data.progress.initiator);
      setTurns(created.data.progress.studentTurnCount);
      setInterruptions(created.data.progress.interruptionCount);
      setObjectiveProgress(created.data.progress.objectiveProgress ?? []);

      const ticket = await m03Client.issueTicket(createdSlug);

      const client = new ConversationRealtimeClient({
        onReady: async () => {
          setPhase(
            created.data.progress.initiator === 'ai'
              ? 'guest-speaking'
              : 'listening',
          );
          const micResult = await client.startMicrophone();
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
            setPhase('assessment-pending');
          } else if (reason === 'cancelled') {
            setPhase('cancelled');
          }
        },
        onPlaybackIdle: () => {
          setPhase((prev) => (prev === 'guest-speaking' ? 'listening' : prev));
        },
        onObjectiveProgress: (objectives) => {
          setObjectiveProgress(objectives);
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
              prev === 'cancelled'
                ? prev
                : 'listening',
            );
          }
        },
      });

      clientRef.current = client;
      client.connect(ticket);
    } catch (err) {
      setPhase('ready');
      setActionError(
        err instanceof Error ? err.message : copy.practice.stateErrorTitle,
      );
    }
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
    setActionError(null);
    if (isReplay) {
      stopReplay();
      setPhase('completed');
      return;
    }

    const slug = sessionSlugRef.current;
    if (!slug) return;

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
    setActionError(null);
    setCancelDialogOpen(false);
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

  const handleExit = () => {
    clearPollTimer();
    stopReplay();
    if (isActive && clientRef.current?.isOpen) {
      clientRef.current.cancel();
    }
    clientRef.current?.close();
    clientRef.current = null;
    router.push(localeHref(`/app/learning/${publicUnit.slug}`, locale));
  };

  const handleResetToReady = () => {
    clearPollTimer();
    stopReplay();
    clientRef.current?.close();
    clientRef.current = null;
    etagRef.current = null;
    sessionSlugRef.current = null;
    setActionError(null);
    setMicWarning(null);
    setMicActive(false);
    setMicMuted(false);
    setSessionSlug(null);
    setSessionStatus(null);
    setTurns(0);
    setInterruptions(0);
    setObjectiveProgress([]);
    setPhase('ready');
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
  const { isSynthetic, cleanTitle: cleanUnitTitle } = splitSyntheticTitle(
    publicUnit.title,
  );
  const isWaveformActive =
    phase === 'connecting' ||
    phase === 'listening' ||
    phase === 'guest-speaking';
  const StageIcon =
    phase === 'guest-speaking'
      ? Volume2
      : phase === 'listening'
        ? Mic
        : phase === 'interrupted'
          ? PauseCircle
          : MessageSquare;

  const contextPanel = (
    <SectionCard title={copy.conversation.contextTitle}>
      <dl className="space-y-5 text-sm">
        {contextSummary ? (
          <div>
            <dt className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              {copy.conversation.contextSummaryLabel}
            </dt>
            <dd className="mt-1.5 max-w-prose text-pretty leading-relaxed text-foreground">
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
                      ) : null}
                    </li>
                  );
                })}
              </ol>
            </dd>
          </div>
        ) : null}
      </dl>
    </SectionCard>
  );

  return (
    <PracticeFrame
      title={copy.common.activityNames.conversation}
      subtitle={cleanUnitTitle}
      activityType="conversation"
      locale={locale}
      onExit={handleExit}
      confirmExit={isActive}
      layout="split"
      headerSlot={
        <div className="flex flex-wrap items-center gap-2.5">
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
          {isReplay && phase !== 'ready' ? (
            <Badge variant="outline">{copy.conversation.replay.label}</Badge>
          ) : null}
        </div>
      }
      contextTitle={copy.conversation.contextTitle}
      contextPanel={contextPanel}
      voiceState={voiceState}
      controls={
        phase === 'ready' ? undefined : (
          <div
            role="group"
            aria-label={voiceState.label}
            className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center"
          >
            {phase === 'listening' || phase === 'interrupted' ? (
              <>
                <div className="flex flex-1 flex-wrap items-center gap-2.5">
                  {micActive ? (
                    <Button
                      type="button"
                      size="lg"
                      variant={micMuted ? 'secondary' : 'default'}
                      tone={micMuted ? 'none' : 'conversation'}
                      onClick={handleToggleMute}
                    >
                      {micMuted ? (
                        <MicOff className="size-4" aria-hidden="true" />
                      ) : (
                        <Mic className="size-4" aria-hidden="true" />
                      )}
                      <span>
                        {micMuted
                          ? locale === 'id'
                            ? 'Nyalakan mikrofon'
                            : 'Unmute microphone'
                          : locale === 'id'
                            ? 'Bisukan mikrofon'
                            : 'Mute microphone'}
                      </span>
                    </Button>
                  ) : null}

                  <Button
                    type="button"
                    size="lg"
                    variant={micActive ? 'outline' : 'default'}
                    tone={micActive ? 'none' : 'conversation'}
                    className="w-full sm:w-auto"
                    onClick={handleSimulatedSpeechTurn}
                  >
                    <Radio className="size-4" aria-hidden="true" />
                    <span>{copy.conversation.simulateStudentTurn}</span>
                  </Button>
                </div>
                <div className="flex flex-wrap items-center gap-2.5 sm:ml-auto">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => void handleFinish()}
                  >
                    <span>{copy.conversation.finishAction}</span>
                  </Button>
                  <Button
                    type="button"
                    variant="destructive"
                    onClick={() => setCancelDialogOpen(true)}
                  >
                    <PhoneOff className="size-4" aria-hidden="true" />
                    <span>{copy.practice.cancelSessionAction}</span>
                  </Button>
                </div>
              </>
            ) : null}

            {phase === 'guest-speaking' ? (
              <>
                <div className="flex flex-1 flex-wrap items-center gap-2.5">
                  <Button
                    type="button"
                    size="lg"
                    tone="conversation"
                    className="w-full sm:w-auto"
                    onClick={handleBargeIn}
                  >
                    <PauseCircle className="size-4" aria-hidden="true" />
                    <span>{copy.conversation.bargeInAction}</span>
                  </Button>
                  {!isReplay ? (
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={handleSimulatedSpeechTurn}
                    >
                      <Radio className="size-4" aria-hidden="true" />
                      <span>{copy.conversation.simulateStudentTurn}</span>
                    </Button>
                  ) : null}
                </div>
                <div className="flex flex-wrap items-center gap-2.5 sm:ml-auto">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => void handleFinish()}
                  >
                    <span>{copy.conversation.finishAction}</span>
                  </Button>
                  <Button
                    type="button"
                    variant="destructive"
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
            phase === 'cancelled' ||
            phase === 'error' ? (
              <div className="flex flex-wrap items-center gap-2.5">
                {sessionSlug ? (
                  <Button
                    asChild
                    size="lg"
                    tone="conversation"
                    className="w-full sm:w-auto"
                  >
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
                  onClick={handleResetToReady}
                >
                  <span>{copy.practice.startNewAttempt}</span>
                </Button>
                <Button asChild variant="ghost">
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
            ) : null}
          </div>
        )
      }
    >
      {actionError ? (
        <Alert variant="destructive" title={copy.practice.stateErrorTitle}>
          <p>{actionError}</p>
        </Alert>
      ) : null}

      {micWarning ? (
        <Alert
          variant="info"
          title={
            locale === 'id' ? 'Mode audio fallback' : 'Audio fallback mode'
          }
        >
          <p>{micWarning}</p>
        </Alert>
      ) : null}

      <SectionCard
        title={copy.conversation.stageTitle}
        description={copy.conversation.policyNoteBody}
        badge={
          sessionStatus ? (
            <StatusBadge
              status={
                sessionStatus.interactionStatus === 'active'
                  ? 'in_progress'
                  : sessionStatus.interactionStatus === 'finished'
                    ? 'finished'
                    : sessionStatus.interactionStatus === 'cancelled'
                      ? 'unavailable'
                      : 'ready'
              }
              label={
                copy.common.interactionStatuses[sessionStatus.interactionStatus]
              }
              locale={locale}
            />
          ) : undefined
        }
      >
        <div className="space-y-5">
          {enableReplay && phase === 'ready' ? (
            <SegmentedSwitch
              ariaLabel={copy.conversation.replay.modeLabel}
              fullWidthOnMobile
              options={[
                { value: 'mock', label: 'Mock' },
                { value: 'replay', label: copy.conversation.replay.label },
              ]}
              value={mode}
              onValueChange={(nextMode) => {
                setMode(nextMode);
                setActionError(null);
                if (nextMode === 'mock') setReplayFile(null);
              }}
            />
          ) : null}
          {isReplay ? (
            <div hidden={phase !== 'ready'}>
              <label className="block space-y-2 text-sm font-medium">
                <span>{copy.conversation.replay.fileLabel}</span>
                <Input
                  type="file"
                  accept=".wav,audio/wav,audio/x-wav"
                  onChange={(event) => {
                    const file = event.currentTarget.files?.[0];
                    if (file && (!/\.wav$/i.test(file.name) || !file.size)) {
                      event.currentTarget.value = '';
                      setReplayFile(null);
                      setActionError(copy.conversation.replay.playbackError);
                      return;
                    }

                    setReplayFile(file ?? null);
                    setActionError(null);
                  }}
                />
              </label>
            </div>
          ) : null}
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[var(--activity-conversation-line)] bg-[var(--activity-conversation-soft)] px-4 py-3.5">
            <div className="flex min-w-0 flex-1 items-center gap-3">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-[color:var(--activity-conversation-ink)] text-[color:var(--activity-conversation-soft)]">
                <StageIcon className="size-5" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-[var(--activity-conversation-ink)]">
                  {voiceState.label}
                </p>
                <p className="mt-0.5 text-xs leading-relaxed text-[var(--activity-conversation-ink)]/80">
                  {phase === 'ready'
                    ? copy.conversation.stageReadyHint
                    : (voiceState.detail ?? copy.conversation.policyNoteBody)}
                </p>
              </div>
            </div>

            <div
              aria-hidden="true"
              className="flex h-8 shrink-0 items-center gap-1"
            >
              {STAGE_WAVE_BARS.map((bar, index) => (
                <span
                  key={index}
                  style={
                    isWaveformActive
                      ? { animationDelay: bar.delayMs }
                      : undefined
                  }
                  className={cn(
                    'w-1 rounded-full bg-[color:var(--activity-conversation-ink)] transition-opacity',
                    bar.heightClass,
                    isWaveformActive
                      ? 'animate-pulse opacity-90'
                      : 'opacity-45',
                  )}
                />
              ))}
            </div>
          </div>

          {phase === 'ready' ? (
            <>
              <fieldset className="space-y-2.5">
                <legend className="text-sm font-medium text-foreground">
                  {copy.conversation.initiatorLabel}
                </legend>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {[
                    {
                      value: 'student' as const,
                      title: copy.conversation.initiatorStudentShort,
                      detail: copy.conversation.initiatorStudent,
                      selectedClass:
                        'border-[var(--activity-ai-line)] bg-[var(--activity-ai)] text-[var(--activity-ai-ink)] ring-2 ring-[var(--activity-ai-line)] shadow-[var(--shadow-surface)]',
                      unselectedClass:
                        'border-[var(--activity-ai-line)]/60 bg-[var(--activity-ai-soft)]/75 text-[var(--activity-ai-ink)] opacity-85 hover:opacity-100 hover:bg-[var(--activity-ai-soft)]',
                      detailClass: 'text-[var(--activity-ai-ink)]/85',
                      dotBorderSelectedClass:
                        'border-[color:var(--activity-ai-ink)] bg-[color:var(--activity-ai-ink)]',
                      dotBorderUnselectedClass:
                        'border-[var(--activity-ai-line)] bg-transparent',
                      dotInnerClass: 'bg-[color:var(--activity-ai-soft)]',
                    },
                    {
                      value: 'ai' as const,
                      title: copy.conversation.initiatorGuestShort,
                      detail: copy.conversation.initiatorGuest,
                      selectedClass:
                        'border-[var(--activity-vocab-line)] bg-[var(--activity-vocab)] text-[var(--activity-vocab-ink)] ring-2 ring-[var(--activity-vocab-line)] shadow-[var(--shadow-surface)]',
                      unselectedClass:
                        'border-[var(--activity-vocab-line)]/60 bg-[var(--activity-vocab-soft)]/75 text-[var(--activity-vocab-ink)] opacity-85 hover:opacity-100 hover:bg-[var(--activity-vocab-soft)]',
                      detailClass: 'text-[var(--activity-vocab-ink)]/85',
                      dotBorderSelectedClass:
                        'border-[color:var(--activity-vocab-ink)] bg-[color:var(--activity-vocab-ink)]',
                      dotBorderUnselectedClass:
                        'border-[var(--activity-vocab-line)] bg-transparent',
                      dotInnerClass: 'bg-[color:var(--activity-vocab-soft)]',
                    },
                  ].map((option) => {
                    const isSelected = initiator === option.value;
                    return (
                      <button
                        key={option.value}
                        type="button"
                        aria-pressed={isSelected}
                        onClick={() => setInitiator(option.value)}
                        className={cn(
                          'flex min-h-11 w-full cursor-pointer items-start justify-between gap-3 rounded-lg border p-3.5 text-left transition-[background-color,border-color,opacity,box-shadow] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background',
                          isSelected
                            ? option.selectedClass
                            : option.unselectedClass,
                        )}
                      >
                        <span className="min-w-0">
                          <span className="block text-sm font-semibold">
                            {option.title}
                          </span>
                          <span
                            className={cn(
                              'mt-1 block text-xs leading-relaxed',
                              option.detailClass,
                            )}
                          >
                            {option.detail}
                          </span>
                        </span>
                        <span
                          aria-hidden="true"
                          className={cn(
                            'mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border',
                            isSelected
                              ? option.dotBorderSelectedClass
                              : option.dotBorderUnselectedClass,
                          )}
                        >
                          {isSelected ? (
                            <span
                              className={cn(
                                'size-1.5 rounded-full',
                                option.dotInnerClass,
                              )}
                            />
                          ) : null}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </fieldset>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/60 pt-4">
                <Button
                  type="button"
                  size="lg"
                  tone="conversation"
                  className="w-full sm:w-auto"
                  onClick={() => void handleStart()}
                >
                  <Play className="size-4" aria-hidden="true" />
                  <span>{copy.conversation.startAction}</span>
                </Button>
              </div>
            </>
          ) : (
            <>
              <p className="text-xs text-muted-foreground">
                {copy.conversation.initiatorLabel}:{' '}
                <span className="font-medium text-foreground">
                  {initiator === 'ai'
                    ? copy.conversation.initiatorGuest
                    : copy.conversation.initiatorStudent}
                </span>
              </p>

              <MetricGrid
                columns={2}
                items={[
                  {
                    label: copy.conversation.turnsLabel,
                    value: turns,
                    tone: phase === 'listening' ? 'primary' : 'default',
                  },
                  {
                    label: copy.conversation.interruptionsLabel,
                    value: interruptions,
                    tone: phase === 'interrupted' ? 'secondary' : 'default',
                  },
                ]}
              />
            </>
          )}

          {phase === 'assessment-pending' || phase === 'finishing' ? (
            <Alert variant="info" title={copy.conversation.pendingResultTitle}>
              <p>{copy.conversation.pendingResultBody}</p>
            </Alert>
          ) : null}

          {phase === 'completed' ? (
            <Alert
              variant="info"
              title={
                isReplay
                  ? copy.conversation.replay.finishedTitle
                  : copy.practice.sessionCompletedTitle
              }
            >
              <p>
                {isReplay
                  ? copy.conversation.replay.complete
                  : sessionStatus?.assessmentStatus
                    ? copy.common.assessmentStatuses[
                        sessionStatus.assessmentStatus
                      ]
                    : copy.conversation.pendingResultBody}
              </p>
            </Alert>
          ) : null}

          {phase === 'cancelled' ? (
            <Alert
              variant="warning"
              title={copy.practice.sessionCancelledTitle}
            >
              <p>
                {isReplay
                  ? copy.conversation.replay.complete
                  : copy.conversation.cancelledResultBody}
              </p>
            </Alert>
          ) : null}
        </div>
      </SectionCard>

      <ConfirmDialog
        open={cancelDialogOpen}
        onOpenChange={setCancelDialogOpen}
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
        onConfirm={() => void handleCancelConfirm()}
      />
    </PracticeFrame>
  );
}
