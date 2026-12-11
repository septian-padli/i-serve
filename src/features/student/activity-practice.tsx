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
  Volume2,
} from 'lucide-react';
import { cn } from '@/lib/ui/cn';
import { localeHref } from '@/features/application/locale';
import { useProtectedSession } from '@/features/application/protected-dashboard';
import { usePrototype } from '@/features/prototype';
import {
  ConfirmDialog,
  PracticeFrame,
  SectionCard,
  StatusBadge,
  type PracticeVoiceState,
} from '@/components/patterns';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { PracticeUnavailableState } from './practice-unavailable-state';
import { getStudentUiCopy } from './student-copy';
import {
  findPublishedScenarioInUnit,
  findPublishedUnit,
  getActivityAvailability,
} from './student-helpers';

type ActivityPhase =
  'ready' | 'active' | 'completed-all' | 'completed-early' | 'cancelled';

export function ActivityPractice({
  unitSlug,
  scenarioSlug,
}: {
  unitSlug: string;
  scenarioSlug: string;
}) {
  const router = useRouter();
  const { locale } = useProtectedSession();
  const copy = getStudentUiCopy(locale);
  const { state, actions } = usePrototype();

  const publishedUnit = findPublishedUnit(state.units, unitSlug);
  const resolved = findPublishedScenarioInUnit(
    state.units,
    state.scenarios,
    unitSlug,
    scenarioSlug,
  );
  const availability = resolved
    ? getActivityAvailability(resolved.scenario, 'activity')
    : undefined;

  const eligibleQuestionCount = React.useMemo(() => {
    if (!resolved) return 0;
    const seen = new Set<string>();
    for (const q of resolved.scenario.questions) {
      if (q.eligible && !seen.has(q.key)) {
        seen.add(q.key);
        if (seen.size === 5) break;
      }
    }
    return seen.size;
  }, [resolved]);

  const [phase, setPhase] = React.useState<ActivityPhase>('ready');
  const [activeSlot, setActiveSlot] = React.useState<number>(1);
  const [sessionSlug, setSessionSlug] = React.useState<string | null>(null);
  const [answeredCountOnFinish, setAnsweredCountOnFinish] = React.useState(0);
  const [actionError, setActionError] = React.useState<string | null>(null);
  const [finishEarlyDialogOpen, setFinishEarlyDialogOpen] =
    React.useState(false);
  const [cancelDialogOpen, setCancelDialogOpen] = React.useState(false);

  const routePath = `/app/learning/${unitSlug}/${scenarioSlug}/activity`;

  if (!resolved) {
    return (
      <PracticeUnavailableState
        title={copy.activity.title}
        unitSlug={unitSlug}
        hasPublishedUnit={Boolean(publishedUnit)}
        reason={copy.practice.unavailableScenario}
        locale={locale}
        localePath={routePath}
      />
    );
  }

  if (!availability?.available) {
    return (
      <PracticeUnavailableState
        title={resolved.scenario.title}
        unitSlug={unitSlug}
        hasPublishedUnit
        reason={
          availability?.unavailableReason ?? copy.practice.unavailableActivity
        }
        locale={locale}
        localePath={routePath}
      />
    );
  }

  if (eligibleQuestionCount !== 5) {
    return (
      <PracticeUnavailableState
        title={resolved.scenario.title}
        unitSlug={unitSlug}
        hasPublishedUnit
        reason={copy.practice.insufficientQuestions}
        locale={locale}
        localePath={routePath}
      />
    );
  }

  const { unit, scenario } = resolved;
  const activePractice =
    state.practice &&
    state.practice.activityType === 'activity' &&
    state.practice.scenarioSlug === scenario.slug &&
    state.practice.sessionSlug === sessionSlug
      ? state.practice
      : null;

  const playedPositions = activePractice?.playedPositions ?? [];
  const acceptedPositions = activePractice?.acceptedPositions ?? [];
  const acceptedCount =
    phase === 'active' ? acceptedPositions.length : answeredCountOnFinish;

  const isSlotPlayed = playedPositions.includes(activeSlot);
  const isSlotAccepted = acceptedPositions.includes(activeSlot);
  const currentQuestionKey =
    activePractice?.questionKeys[activeSlot - 1] ?? null;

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
          status: isSlotAccepted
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
      case 'completed-all':
      case 'completed-early':
        return {
          status: 'finished',
          label: copy.practice.sessionCompletedTitle,
          detail: copy.activity.progressLabel(answeredCountOnFinish),
        };
      case 'cancelled':
        return {
          status: 'error',
          label: copy.practice.sessionCancelledTitle,
          detail: copy.activity.cancelledBody,
        };
    }
  })();

  const handleStart = () => {
    setActionError(null);
    const result = actions.startPractice({
      scenarioSlug: scenario.slug,
      activityType: 'activity',
    });
    if (!result.ok || !result.sessionSlug || result.questionCount !== 5) {
      setActionError(
        result.reason
          ? copy.common.actionErrors[result.reason]
          : copy.practice.insufficientQuestions,
      );
      return;
    }
    setSessionSlug(result.sessionSlug);
    setActiveSlot(1);
    setAnsweredCountOnFinish(0);
    setPhase('active');
  };

  const handlePlayAudio = () => {
    setActionError(null);
    const result = actions.recordQuestionPlayed(activeSlot);
    if (!result.ok) {
      setActionError(
        result.reason
          ? copy.common.actionErrors[result.reason]
          : copy.practice.stateErrorTitle,
      );
    }
  };

  const handleSubmitAnswer = () => {
    setActionError(null);
    const result = actions.submitQuestion(activeSlot);
    if (!result.ok) {
      setActionError(
        result.reason
          ? copy.common.actionErrors[result.reason]
          : copy.practice.stateErrorTitle,
      );
    }
  };

  const handleFinishAll = () => {
    if (acceptedPositions.length !== 5) return;
    setActionError(null);
    const count = acceptedPositions.length;
    const result = actions.finishPractice();
    if (!result.ok) {
      setActionError(
        result.reason
          ? copy.common.actionErrors[result.reason]
          : copy.practice.stateErrorTitle,
      );
      return;
    }
    setAnsweredCountOnFinish(count);
    setPhase('completed-all');
  };

  const handleFinishEarlyConfirm = () => {
    setActionError(null);
    const count = acceptedPositions.length;
    const result = actions.finishPractice();
    setFinishEarlyDialogOpen(false);
    if (!result.ok) {
      setActionError(
        result.reason
          ? copy.common.actionErrors[result.reason]
          : copy.practice.stateErrorTitle,
      );
      return;
    }
    setAnsweredCountOnFinish(count);
    setPhase('completed-early');
  };

  const handleCancelConfirm = () => {
    setActionError(null);
    if (state.practice?.sessionSlug === sessionSlug) {
      const result = actions.cancelPractice();
      if (!result.ok) {
        setActionError(
          result.reason
            ? copy.common.actionErrors[result.reason]
            : copy.practice.stateErrorTitle,
        );
        setCancelDialogOpen(false);
        return;
      }
    }
    setCancelDialogOpen(false);
    setPhase('cancelled');
  };

  const handleExit = () => {
    if (phase === 'active' && state.practice?.sessionSlug === sessionSlug) {
      actions.cancelPractice();
    }
    router.push(localeHref(`/app/learning/${unit.slug}`, locale));
  };

  return (
    <PracticeFrame
      title={copy.common.activityNames.activity}
      subtitle={unit.title}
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
            <Button type="button" onClick={handleStart}>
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
                  disabled={activeSlot <= 1}
                  onClick={() => setActiveSlot((prev) => Math.max(1, prev - 1))}
                >
                  <ChevronLeft className="size-4" aria-hidden="true" />
                  <span>{copy.activity.previousSlot}</span>
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={activeSlot >= 5}
                  onClick={() => setActiveSlot((prev) => Math.min(5, prev + 1))}
                >
                  <span>{copy.activity.nextSlot}</span>
                  <ChevronRight className="size-4" aria-hidden="true" />
                </Button>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                {acceptedPositions.length === 5 ? (
                  <Button type="button" onClick={handleFinishAll}>
                    <CheckCircle2 className="size-4" aria-hidden="true" />
                    <span>{copy.activity.finishAllAction}</span>
                  </Button>
                ) : (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setFinishEarlyDialogOpen(true)}
                  >
                    <span>{copy.activity.finishEarlyAction}</span>
                  </Button>
                )}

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

          {phase === 'completed-all' ||
          phase === 'completed-early' ||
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
              <Button type="button" variant="outline" onClick={handleStart}>
                <span>{copy.practice.startNewAttempt}</span>
              </Button>
              <Button asChild variant="ghost">
                <Link href={localeHref(`/app/learning/${unit.slug}`, locale)}>
                  <span>{copy.practice.returnToUnit}</span>
                </Link>
              </Button>
            </div>
          ) : null}
        </div>
      }
    >
      <Heading as="h1" role="page" className="text-2xl font-bold tracking-tight sm:text-3xl">
        {scenario.title}
      </Heading>

      {actionError ? (
        <Alert variant="destructive" title={copy.practice.stateErrorTitle}>
          <p>{actionError}</p>
        </Alert>
      ) : null}

      {phase === 'ready' ? (
        <SectionCard title={copy.activity.title} description={scenario.context}>
          <p className="text-sm leading-relaxed text-muted-foreground">
            {copy.activity.audioPromptDescription}
          </p>
        </SectionCard>
      ) : null}

      {phase === 'active' && activePractice ? (
        <div className="space-y-4">
          <nav
            aria-label={copy.activity.progressLabel(acceptedCount)}
            className="rounded-xl bg-muted/60 p-2 sm:p-3"
          >
            <ol className="grid grid-cols-5 gap-1.5 sm:gap-2">
              {[1, 2, 3, 4, 5].map((position) => {
                const answered = acceptedPositions.includes(position);
                const played = playedPositions.includes(position);
                const selected = activeSlot === position;
                return (
                  <li key={position} className="min-w-0">
                    <button
                      type="button"
                      aria-current={selected ? 'step' : undefined}
                      onClick={() => setActiveSlot(position)}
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
                        <span className="tabular-nums">Q{position}</span>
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
              <div className="flex w-full flex-col gap-2 sm:flex-row sm:items-center sm:justify-end sm:gap-3">
                <Button
                  type="button"
                  variant="outline"
                  className="w-full sm:w-auto"
                  onClick={handlePlayAudio}
                >
                  <Volume2 className="size-4" aria-hidden="true" />
                  <span>
                    {isSlotPlayed
                      ? copy.activity.replayAudioAction
                      : copy.activity.playAudioAction}
                  </span>
                </Button>

                <Button
                  type="button"
                  className="w-full sm:w-auto"
                  disabled={isSlotAccepted}
                  onClick={handleSubmitAnswer}
                >
                  <Mic className="size-4" aria-hidden="true" />
                  <span>
                    {isSlotAccepted
                      ? copy.activity.answerRecordedBadge
                      : copy.activity.submitAnswerAction}
                  </span>
                </Button>
              </div>
            }
          >
            <div className="space-y-4">
              {currentQuestionKey ? (
                <p className="text-xs font-medium text-muted-foreground">
                  {copy.activity.slotIdentifierLabel}:{' '}
                  <code className="rounded bg-muted px-1.5 py-0.5 text-foreground">
                    {currentQuestionKey}
                  </code>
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
              </div>
            </div>
          </SectionCard>
        </div>
      ) : null}

      {phase === 'completed-all' ? (
        <Alert variant="success" title={copy.activity.completedAllTitle}>
          <p>{copy.activity.completedAllBody}</p>
        </Alert>
      ) : null}

      {phase === 'completed-early' ? (
        <Alert variant="warning" title={copy.activity.completedEarlyTitle}>
          <p>{copy.activity.completedEarlyBody(answeredCountOnFinish)}</p>
        </Alert>
      ) : null}

      {phase === 'cancelled' ? (
        <Alert variant="warning" title={copy.practice.sessionCancelledTitle}>
          <p>{copy.activity.cancelledBody}</p>
        </Alert>
      ) : null}

      <ConfirmDialog
        open={finishEarlyDialogOpen}
        onOpenChange={setFinishEarlyDialogOpen}
        title={copy.activity.finishEarlyConfirmTitle}
        description={copy.activity.finishEarlyConfirmDescription(
          acceptedPositions.length,
        )}
        confirmLabel={copy.activity.finishEarlyConfirmAction}
        cancelLabel={copy.practice.stayAction}
        variant="default"
        locale={locale}
        onConfirm={handleFinishEarlyConfirm}
      />

      <ConfirmDialog
        open={cancelDialogOpen}
        onOpenChange={setCancelDialogOpen}
        title={copy.practice.cancelConfirmTitle}
        description={copy.practice.cancelConfirmDescription}
        confirmLabel={copy.practice.cancelConfirmAction}
        cancelLabel={copy.practice.stayAction}
        variant="destructive"
        locale={locale}
        onConfirm={handleCancelConfirm}
      />
    </PracticeFrame>
  );
}
