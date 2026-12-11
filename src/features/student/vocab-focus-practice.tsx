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
  RotateCcw,
} from 'lucide-react';
import { localeHref } from '@/features/application/locale';
import { useProtectedSession } from '@/features/application/protected-dashboard';
import { usePrototype } from '@/features/prototype';
import {
  ConfirmDialog,
  PracticeFrame,
  SectionCard,
  type PracticeVoiceState,
} from '@/components/patterns';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { PracticeUnavailableState } from './practice-unavailable-state';
import { getStudentUiCopy } from './student-copy';
import {
  findPublishedScenarioInUnit,
  findPublishedUnit,
  getActivityAvailability,
} from './student-helpers';

type VocabPhase = 'ready' | 'active' | 'completed' | 'cancelled';
type ItemPreviewState = 'none' | 'retry_needed' | 'marked_complete';

export function VocabFocusPractice({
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
    ? getActivityAvailability(resolved.scenario, 'vocab_focus')
    : undefined;

  const [phase, setPhase] = React.useState<VocabPhase>('ready');
  const [itemIndex, setItemIndex] = React.useState(0);
  const [attemptCounts, setAttemptCounts] = React.useState<
    Record<string, number>
  >({});
  const [itemStates, setItemStates] = React.useState<
    Record<string, ItemPreviewState>
  >({});
  const [sessionSlug, setSessionSlug] = React.useState<string | null>(null);
  const [actionError, setActionError] = React.useState<string | null>(null);
  const [cancelDialogOpen, setCancelDialogOpen] = React.useState(false);

  const routePath = `/app/learning/${unitSlug}/${scenarioSlug}/vocab-focus`;

  if (!resolved) {
    return (
      <PracticeUnavailableState
        title={copy.vocab.title}
        unitSlug={unitSlug}
        hasPublishedUnit={Boolean(publishedUnit)}
        reason={copy.practice.unavailableScenario}
        locale={locale}
        localePath={routePath}
      />
    );
  }

  if (
    !availability?.available ||
    resolved.scenario.vocabReferences.length === 0
  ) {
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
  const items = scenario.vocabReferences;
  const currentItem = items[itemIndex] ?? items[0];
  const completedCount = items.filter(
    (item) => itemStates[item.key] === 'marked_complete',
  ).length;
  const currentState: ItemPreviewState = currentItem
    ? (itemStates[currentItem.key] ?? 'none')
    : 'none';
  const currentAttempts = currentItem
    ? (attemptCounts[currentItem.key] ?? 0)
    : 0;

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
          status:
            currentState === 'marked_complete'
              ? 'finished'
              : currentState === 'retry_needed'
                ? 'interrupted'
                : 'ready',
          label: copy.vocab.itemHeading(itemIndex + 1, items.length),
          detail: copy.vocab.attemptCounter(currentAttempts),
        };
      case 'completed':
        return {
          status: 'processing',
          label: copy.vocab.completedTitle,
          detail: copy.vocab.progressLabel(completedCount, items.length),
        };
      case 'cancelled':
        return {
          status: 'error',
          label: copy.practice.sessionCancelledTitle,
          detail: copy.vocab.cancelledBody,
        };
    }
  })();

  const handleStart = () => {
    setActionError(null);
    const result = actions.startPractice({
      scenarioSlug: scenario.slug,
      activityType: 'vocab_focus',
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
    setItemIndex(0);
    setAttemptCounts({});
    setItemStates({});
    setPhase('active');
  };

  const simulateReading = (outcome: 'retry_needed' | 'marked_complete') => {
    if (!currentItem) return;
    setAttemptCounts((prev) => ({
      ...prev,
      [currentItem.key]: (prev[currentItem.key] ?? 0) + 1,
    }));
    setItemStates((prev) => ({
      ...prev,
      [currentItem.key]: outcome,
    }));
  };

  const handleFinish = () => {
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
    setPhase('completed');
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
      title={copy.common.activityNames.vocab_focus}
      subtitle={unit.title}
      progressLabel={copy.vocab.progressLabel(completedCount, items.length)}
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
              <span>{copy.vocab.startAction}</span>
            </Button>
          ) : null}

          {phase === 'active' ? (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={itemIndex <= 0}
                  onClick={() => setItemIndex((prev) => Math.max(0, prev - 1))}
                >
                  <ChevronLeft className="size-4" aria-hidden="true" />
                  <span>{copy.vocab.previousItemAction}</span>
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={itemIndex >= items.length - 1}
                  onClick={() =>
                    setItemIndex((prev) => Math.min(items.length - 1, prev + 1))
                  }
                >
                  <span>{copy.vocab.nextItemAction}</span>
                  <ChevronRight className="size-4" aria-hidden="true" />
                </Button>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <Button type="button" onClick={handleFinish}>
                  <CheckCircle2 className="size-4" aria-hidden="true" />
                  <span>{copy.vocab.finishAction}</span>
                </Button>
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

          {phase === 'completed' || phase === 'cancelled' ? (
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
        <SectionCard title={copy.vocab.title} description={scenario.context}>
          <p className="text-sm text-muted-foreground">
            {copy.vocab.progressLabel(0, items.length)}
          </p>
        </SectionCard>
      ) : null}

      {phase === 'active' && currentItem ? (
        <SectionCard
          title={copy.vocab.itemHeading(itemIndex + 1, items.length)}
          badge={
            <Badge variant="secondary">
              {copy.vocab.textKindLabels[currentItem.textKind]}
            </Badge>
          }
          actions={
            <span className="rounded-md border border-border/70 bg-muted px-2 py-1 text-xs font-medium tabular-nums text-muted-foreground">
              {copy.vocab.attemptCounter(currentAttempts)}
            </span>
          }
          footer={
            <div className="flex w-full flex-col gap-2 sm:flex-row sm:items-center sm:justify-end sm:gap-3">
              <Button
                type="button"
                variant={
                  currentState === 'retry_needed' ? 'outline' : 'default'
                }
                className="w-full sm:w-auto"
                onClick={() => simulateReading('marked_complete')}
              >
                <Mic className="size-4" aria-hidden="true" />
                <span>{copy.vocab.simulatePassAction}</span>
              </Button>
              <Button
                type="button"
                variant={
                  currentState === 'retry_needed' ? 'default' : 'outline'
                }
                className="w-full sm:w-auto"
                onClick={() => simulateReading('retry_needed')}
              >
                <RotateCcw className="size-4" aria-hidden="true" />
                <span>{copy.vocab.simulateRetryAction}</span>
              </Button>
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
                {currentItem.text}
              </p>
            </div>

            {currentState === 'retry_needed' ? (
              <Alert variant="warning" title={copy.vocab.retryPromptTitle}>
                <p>{copy.vocab.retryPromptBody}</p>
              </Alert>
            ) : null}

            {currentState === 'marked_complete' ? (
              <Alert variant="success" title={copy.vocab.passMarkerTitle}>
                <p>{copy.vocab.passMarkerBody}</p>
              </Alert>
            ) : null}
          </div>
        </SectionCard>
      ) : null}

      {phase === 'completed' ? (
        <Alert variant="info" title={copy.vocab.completedTitle}>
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
        onConfirm={handleCancelConfirm}
      />
    </PracticeFrame>
  );
}
