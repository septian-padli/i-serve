'use client';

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
    <div className="space-y-4">
      <SectionCard title={copy.conversation.contextTitle} headingLevel="h2">
        <div className="space-y-4 text-sm">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              {copy.conversation.contextSummaryLabel}
            </p>
            <p className="mt-1 leading-relaxed text-foreground">
              {scenario.context}
            </p>
          </div>

          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              {copy.conversation.studentRoleLabel}
            </p>
            <p className="mt-1 text-foreground">
              {copy.conversation.studentRoleFallback}
            </p>
          </div>

          {unit.objectives.length > 0 ? (
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                {copy.unitDetail.objectivesTitle}
              </p>
              <ul className="mt-1.5 list-disc space-y-1 pl-5 text-foreground">
                {unit.objectives.map((objective) => (
                  <li key={objective.key}>{objective.text}</li>
                ))}
              </ul>
            </div>
          ) : null}

          <DemoNotice
            variant="academic-open"
            locale={locale}
            title={copy.conversation.policyNoteTitle}
            description={copy.conversation.policyNoteBody}
          />
        </div>
      </SectionCard>
    </div>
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
      simulationNoticeTitle={copy.practice.simulationNoticeTitle}
      simulationNoticeBody={copy.practice.simulationNoticeBody}
      controls={
        <div className="flex flex-wrap items-center justify-between gap-3">
          {phase === 'ready' ? (
            <Button type="button" onClick={handleStart}>
              <Play className="size-4" aria-hidden="true" />
              <span>{copy.conversation.startAction}</span>
            </Button>
          ) : null}

          {phase === 'listening' ? (
            <div className="flex flex-wrap items-center gap-2.5">
              <Button type="button" onClick={handleStudentTurn}>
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
          ) : null}

          {phase === 'guest-speaking' ? (
            <div className="flex flex-wrap items-center gap-2.5">
              <Button type="button" onClick={handleBargeIn}>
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
          ) : null}

          {phase === 'interrupted' ? (
            <div className="flex flex-wrap items-center gap-2.5">
              <Button type="button" onClick={() => setPhase('listening')}>
                <Mic className="size-4" aria-hidden="true" />
                <span>{copy.conversation.resumeListeningAction}</span>
              </Button>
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
          ) : null}

          {phase === 'assessment-pending' || phase === 'cancelled' ? (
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

      <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
        {scenario.title}
      </h1>

      <SectionCard
        title={copy.conversation.title}
        badge={<StatusBadge status="simulation" locale={locale} />}
      >
        <div className="space-y-5">
          {phase === 'ready' ? (
            <div className="space-y-3 rounded-lg border border-border bg-muted/40 p-4">
              <p className="text-sm font-medium text-foreground">
                {copy.conversation.initiatorLabel}
              </p>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant={initiator === 'student' ? 'default' : 'outline'}
                  onClick={() => setInitiator('student')}
                >
                  {copy.conversation.initiatorStudent}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={initiator === 'ai' ? 'default' : 'outline'}
                  onClick={() => setInitiator('ai')}
                >
                  {copy.conversation.initiatorGuest}
                </Button>
              </div>
            </div>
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
