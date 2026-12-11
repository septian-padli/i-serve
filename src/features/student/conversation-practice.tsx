'use client';

import { cn } from '@/lib/ui/cn';
import { cardVariants } from '@/components/ui/card';
import { Heading } from '@/components/ui/typography';
import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Mic, MicOff, PauseCircle, PhoneOff, Play, Radio } from 'lucide-react';
import type {
  ScenarioPublic,
  SessionStatus,
  UnitPublic,
} from '@/contracts/dto';
import { localeHref } from '@/features/application/locale';
import { useProtectedSession } from '@/features/application/protected-dashboard';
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

export function ConversationPractice({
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
  const routePath = `/app/learning/${unitSlug}/${scenarioSlug}/conversation`;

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

  const clientRef = React.useRef<ConversationRealtimeClient | null>(null);
  const etagRef = React.useRef<string | null>(null);
  const sessionSlugRef = React.useRef<string | null>(null);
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
      clientRef.current?.close();
      clientRef.current = null;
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
        title={copy.common.activityNames.conversation}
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
        title={copy.conversation.title}
        unitSlug={unitSlug}
        hasPublishedUnit={Boolean(publicUnit)}
        reason={copy.practice.unavailableScenario}
        locale={locale}
        localePath={routePath}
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
        localePath={routePath}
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
          detail: copy.conversation.statusDetails.listening,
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
          detail: copy.conversation.statusDetails.cancelled,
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
    const client = clientRef.current;
    if (!client) return;
    client.interrupt();
    setPhase('interrupted');
  };

  const handleFinish = async () => {
    clearPollTimer();
    setActionError(null);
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
    if (isActive && clientRef.current?.isOpen) {
      clientRef.current.cancel();
    }
    clientRef.current?.close();
    clientRef.current = null;
    router.push(localeHref(`/app/learning/${publicUnit.slug}`, locale));
  };

  const handleResetToReady = () => {
    clearPollTimer();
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
          <dd className="mt-1.5 text-foreground">
            {publicScenario.context.studentRole ??
              copy.conversation.studentRoleFallback}
          </dd>
        </div>

        {objectives.length > 0 ? (
          <div>
            <dt className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              {copy.unitDetail.objectivesTitle}
            </dt>
            <dd className="mt-1.5">
              <ul className="space-y-2 text-foreground">
                {objectives.map((objective) => {
                  const prog = objectiveProgress.find(
                    (item) => item.key === objective.key,
                  );
                  return (
                    <li
                      key={objective.key}
                      className="flex items-start justify-between gap-2 text-pretty leading-relaxed"
                    >
                      <span>{objective.text}</span>
                      {prog ? (
                        <Badge
                          variant={
                            prog.status === 'met' ? 'default' : 'outline'
                          }
                          className="shrink-0"
                        >
                          {prog.status}
                        </Badge>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            </dd>
          </div>
        ) : null}
      </dl>
    </SectionCard>
  );

  return (
    <PracticeFrame
      title={copy.common.activityNames.conversation}
      subtitle={publicUnit.title}
      locale={locale}
      localeHrefBuilder={(next) => localeHref(routePath, next)}
      onExit={handleExit}
      confirmExit={isActive}
      layout="split"
      contextTitle={copy.conversation.contextTitle}
      contextPanel={contextPanel}
      voiceState={voiceState}
      controls={
        <div
          role="group"
          aria-label={voiceState.label}
          className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center"
        >
          {phase === 'ready' ? (
            <Button
              type="button"
              size="lg"
              className="w-full sm:w-auto"
              onClick={() => void handleStart()}
            >
              <Play className="size-4" aria-hidden="true" />
              <span>{copy.conversation.startAction}</span>
            </Button>
          ) : null}

          {phase === 'listening' || phase === 'interrupted' ? (
            <>
              <div className="flex flex-1 flex-wrap items-center gap-2.5">
                {micActive ? (
                  <Button
                    type="button"
                    size="lg"
                    variant={micMuted ? 'secondary' : 'default'}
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
                  className="w-full sm:w-auto"
                  onClick={handleBargeIn}
                >
                  <PauseCircle className="size-4" aria-hidden="true" />
                  <span>{copy.conversation.bargeInAction}</span>
                </Button>
                <Button
                  type="button"
                  variant="secondary"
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

          {phase === 'assessment-pending' ||
          phase === 'completed' ||
          phase === 'cancelled' ||
          phase === 'error' ? (
            <div className="flex flex-wrap items-center gap-2.5">
              {sessionSlug ? (
                <Button asChild size="lg" className="w-full sm:w-auto">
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

      <Heading
        as="h1"
        role="page"
        className="max-w-[24ch] text-balance text-2xl font-bold leading-tight tracking-tight sm:text-3xl"
      >
        {publicScenario.title}
      </Heading>

      <SectionCard
        title={copy.conversation.title}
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
          {sessionSlug ? (
            <p className="text-xs text-muted-foreground">
              {copy.conversation.initiatorLabel}:{' '}
              <span className="font-medium text-foreground">
                {initiator === 'ai'
                  ? copy.conversation.initiatorGuest
                  : copy.conversation.initiatorStudent}
              </span>
            </p>
          ) : phase === 'ready' ? (
            <fieldset
              className={cn(cardVariants({ variant: 'subtle' }), 'p-4')}
            >
              <legend className="px-1 text-sm font-medium text-foreground">
                {copy.conversation.initiatorLabel}
              </legend>
              <div className="mt-2 flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant={initiator === 'student' ? 'default' : 'outline'}
                  aria-pressed={initiator === 'student'}
                  onClick={() => setInitiator('student')}
                >
                  {copy.conversation.initiatorStudent}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={initiator === 'ai' ? 'default' : 'outline'}
                  aria-pressed={initiator === 'ai'}
                  onClick={() => setInitiator('ai')}
                >
                  {copy.conversation.initiatorGuest}
                </Button>
              </div>
            </fieldset>
          ) : null}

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

          {phase === 'assessment-pending' || phase === 'finishing' ? (
            <Alert variant="info" title={copy.conversation.pendingResultTitle}>
              <p>{copy.conversation.pendingResultBody}</p>
            </Alert>
          ) : null}

          {phase === 'completed' ? (
            <Alert variant="info" title={copy.practice.sessionCompletedTitle}>
              <p>
                {sessionStatus?.assessmentStatus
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
              <p>{copy.conversation.cancelledResultBody}</p>
            </Alert>
          ) : null}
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
