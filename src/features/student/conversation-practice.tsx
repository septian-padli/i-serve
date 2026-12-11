'use client';

import { cn } from '@/lib/ui/cn';
import { cardVariants } from '@/components/ui/card';
import { Heading } from '@/components/ui/typography';
import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Mic, PauseCircle, PhoneOff, Play, Volume2 } from 'lucide-react';
import { localeHref } from '@/features/application/locale';
import { useProtectedSession } from '@/features/application/protected-dashboard';
import { usePrototype } from '@/features/prototype';
import {
  ConfirmDialog,
  DemoNotice,
  MetricGrid,
  PracticeFrame,
  SectionCard,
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

type ConversationPhase =
  | 'ready'
  | 'listening'
  | 'guest-speaking'
  | 'interrupted'
  | 'assessment-pending'
  | 'cancelled';

export function ConversationPractice({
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
    ? getActivityAvailability(resolved.scenario, 'conversation')
    : undefined;

  const [phase, setPhase] = React.useState<ConversationPhase>('ready');
  const [initiator, setInitiator] = React.useState<'student' | 'ai'>('student');
  const [turns, setTurns] = React.useState(0);
  const [interruptions, setInterruptions] = React.useState(0);
  const [sessionSlug, setSessionSlug] = React.useState<string | null>(null);
  const [actionError, setActionError] = React.useState<string | null>(null);
  const [cancelDialogOpen, setCancelDialogOpen] = React.useState(false);

  const timerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const clearPendingTimer = React.useCallback(() => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  React.useEffect(() => () => clearPendingTimer(), [clearPendingTimer]);

  const routePath = `/app/learning/${unitSlug}/${scenarioSlug}/conversation`;

  if (!resolved) {
    return (
      <PracticeUnavailableState
        title={copy.conversation.title}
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

  const { unit, scenario } = resolved;
  const isActive =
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
      case 'assessment-pending':
        return {
          status: 'processing',
          label: copy.conversation.statusLabels.assessmentPending,
          detail: copy.conversation.statusDetails.assessmentPending,
        };
      case 'cancelled':
        return {
          status: 'error',
          label: copy.conversation.statusLabels.cancelled,
          detail: copy.conversation.statusDetails.cancelled,
        };
    }
  })();

  const handleStart = () => {
    clearPendingTimer();
    setActionError(null);
    const result = actions.startPractice({
      scenarioSlug: scenario.slug,
      activityType: 'conversation',
    });
    if (!result.ok || !result.sessionSlug) {
      setActionError(
        result.reason
          ? copy.common.actionErrors[result.reason]
          : copy.practice.stateErrorTitle,
      );
      return;
    }
    setSessionSlug(result.sessionSlug);
    setTurns(0);
    setInterruptions(0);
    setPhase(initiator === 'ai' ? 'guest-speaking' : 'listening');
  };

  const handleStudentTurn = () => {
    clearPendingTimer();
    setActionError(null);
    setTurns((prev) => prev + 1);
    setPhase('guest-speaking');
  };

  const handleGuestTurn = () => {
    clearPendingTimer();
    setActionError(null);
    setPhase('guest-speaking');
  };

  const handleBargeIn = () => {
    clearPendingTimer();
    setActionError(null);
    setInterruptions((prev) => prev + 1);
    setPhase('interrupted');
  };

  const handleCompleteGuestTurn = () => {
    clearPendingTimer();
    setTurns((prev) => prev + 1);
    setPhase('listening');
  };

  const handleFinish = () => {
    clearPendingTimer();
    setActionError(null);
    const result = actions.finishPractice();
    if (!result.ok) {
      setActionError(
        result.reason
          ? copy.common.actionErrors[result.reason]
          : copy.practice.stateErrorTitle,
      );
      return;
    }
    setPhase('assessment-pending');
  };

  const handleCancelConfirm = () => {
    clearPendingTimer();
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
    clearPendingTimer();
    if (isActive && state.practice?.sessionSlug === sessionSlug) {
      actions.cancelPractice();
    }
    router.push(localeHref(`/app/learning/${unit.slug}`, locale));
  };

  const handleResetToReady = () => {
    clearPendingTimer();
    setActionError(null);
    setSessionSlug(null);
    setTurns(0);
    setInterruptions(0);
    setPhase('ready');
  };

  const contextPanel = (
    <SectionCard title={copy.conversation.contextTitle}>
      <dl className="space-y-5 text-sm">
        <div>
          <dt className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            {copy.conversation.contextSummaryLabel}
          </dt>
          <dd className="mt-1.5 max-w-prose text-pretty leading-relaxed text-foreground">
            {scenario.context}
          </dd>
        </div>

        <div>
          <dt className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            {copy.conversation.studentRoleLabel}
          </dt>
          <dd className="mt-1.5 text-foreground">
            {copy.conversation.studentRoleFallback}
          </dd>
        </div>

        {unit.objectives.length > 0 ? (
          <div>
            <dt className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              {copy.unitDetail.objectivesTitle}
            </dt>
            <dd className="mt-1.5">
              <ul className="list-disc space-y-1.5 pl-5 text-foreground marker:text-muted-foreground">
                {unit.objectives.map((objective) => (
                  <li
                    key={objective.key}
                    className="text-pretty leading-relaxed"
                  >
                    {objective.text}
                  </li>
                ))}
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
      subtitle={unit.title}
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
              onClick={handleStart}
            >
              <Play className="size-4" aria-hidden="true" />
              <span>{copy.conversation.startAction}</span>
            </Button>
          ) : null}

          {phase === 'listening' ? (
            <>
              <div className="flex flex-1 flex-wrap items-center gap-2.5">
                <Button
                  type="button"
                  size="lg"
                  className="w-full sm:w-auto"
                  onClick={handleStudentTurn}
                >
                  <Mic className="size-4" aria-hidden="true" />
                  <span>{copy.conversation.simulateStudentTurn}</span>
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  onClick={handleGuestTurn}
                >
                  <Volume2 className="size-4" aria-hidden="true" />
                  <span>{copy.conversation.simulateGuestTurn}</span>
                </Button>
              </div>
              <div className="flex flex-wrap items-center gap-2.5 sm:ml-auto">
                <Button type="button" variant="outline" onClick={handleFinish}>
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
                  onClick={handleCompleteGuestTurn}
                >
                  <span>{copy.conversation.completeGuestTurnAction}</span>
                </Button>
              </div>
              <div className="flex flex-wrap items-center gap-2.5 sm:ml-auto">
                <Button type="button" variant="outline" onClick={handleFinish}>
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

          {phase === 'interrupted' ? (
            <>
              <div className="flex flex-1 flex-wrap items-center gap-2.5">
                <Button
                  type="button"
                  size="lg"
                  className="w-full sm:w-auto"
                  onClick={() => setPhase('listening')}
                >
                  <Mic className="size-4" aria-hidden="true" />
                  <span>{copy.conversation.resumeListeningAction}</span>
                </Button>
              </div>
              <div className="flex flex-wrap items-center gap-2.5 sm:ml-auto">
                <Button type="button" variant="outline" onClick={handleFinish}>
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

          {phase === 'assessment-pending' || phase === 'cancelled' ? (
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
                <Link href={localeHref(`/app/learning/${unit.slug}`, locale)}>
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

      <Heading as="h1" role="page" className="max-w-[24ch] text-2xl font-bold leading-tight tracking-tight sm:text-3xl">
        {scenario.title}
      </Heading>

      <SectionCard
        title={copy.conversation.title}
        description={copy.conversation.policyNoteBody}
      >
        <div className="space-y-5">
          <DemoNotice variant="simulation" locale={locale} />

          {phase === 'ready' ? (
            <fieldset className={cn(cardVariants({ variant: 'subtle' }), 'p-4')}>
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

          {phase === 'assessment-pending' ? (
            <Alert variant="info" title={copy.conversation.pendingResultTitle}>
              <p>{copy.conversation.pendingResultBody}</p>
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
        onConfirm={handleCancelConfirm}
      />
    </PracticeFrame>
  );
}
