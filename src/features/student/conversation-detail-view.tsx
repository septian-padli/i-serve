'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { AlertCircle, CheckCircle2, Mic, MicOff, Play } from 'lucide-react';
import type { ScenarioPublic, UnitPublic } from '@/contracts/dto';
import { localeHref } from '@/features/application/locale';
import { useProtectedSession } from '@/features/application/protected-dashboard';
import { splitSyntheticTitle } from '@/features/dashboard/dashboard-shared';
import {
  ApiProblemError,
  m02Client,
} from '@/features/learning-content/api-client';
import {
  requestMicrophoneCheck,
  type MicReadinessStatus,
} from '@/features/conversation/mic-check';
import { setConversationLaunchConfig } from '@/features/conversation/replay-handoff';
import { cn } from '@/lib/ui/cn';
import {
  ErrorState,
  LoadingState,
  PracticeFrame,
  SectionCard,
} from '@/components/patterns';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { SegmentedSwitch } from '@/components/ui/segmented-switch';
import { Heading, Text } from '@/components/ui/typography';
import { PracticeUnavailableState } from './practice-unavailable-state';
import { getStudentUiCopy } from './student-copy';

export function ConversationDetailView({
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

  const [micStatus, setMicStatus] = React.useState<MicReadinessStatus>('idle');
  const [initiator, setInitiator] = React.useState<'student' | 'ai'>('student');
  const [mode, setMode] = React.useState<'mock' | 'replay'>('mock');
  const [replayFile, setReplayFile] = React.useState<File | null>(null);
  const [actionError, setActionError] = React.useState<string | null>(null);
  const isReplay = enableReplay && mode === 'replay';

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

  const handleMicCheck = async () => {
    setMicStatus('checking');
    const result = await requestMicrophoneCheck();
    setMicStatus(result.status);
  };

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

  const handleStart = () => {
    if (isReplay && !replayFile) {
      setActionError(copy.conversation.replay.missingFile);
      return;
    }

    setActionError(null);
    setConversationLaunchConfig(unitSlug, scenarioSlug, {
      mode: isReplay ? 'replay' : 'mock',
      initiator,
      replayFile: isReplay ? replayFile : null,
    });
    router.push(
      localeHref(
        `/app/learning/${unitSlug}/${scenarioSlug}/conversation/live`,
        locale,
      ),
    );
  };

  return (
    <PracticeFrame
      title={copy.common.activityNames.conversation}
      subtitle={cleanUnitTitle}
      activityType="conversation"
      locale={locale}
      onExit={() =>
        router.push(localeHref(`/app/learning/${publicUnit.slug}`, locale))
      }
      layout="centered"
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
    >
      <SectionCard
        title={copy.conversation.contextTitle}
        description={copy.conversation.detail.subtitle}
      >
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
        </dl>
      </SectionCard>

      <SectionCard
        title={copy.unitDetail.objectivesTitle}
        description={copy.conversation.detail.objectivesSubtitle}
      >
        {objectives.length > 0 ? (
          <ol className="space-y-2.5 text-sm text-foreground">
            {objectives.map((objective, index) => (
              <li
                key={objective.key}
                className="flex items-start gap-2.5 text-pretty leading-relaxed"
              >
                <span
                  aria-hidden="true"
                  className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full border border-border bg-muted/70 text-[11px] font-semibold tabular-nums text-muted-foreground"
                >
                  {index + 1}
                </span>
                <span className="min-w-0 flex-1">{objective.text}</span>
              </li>
            ))}
          </ol>
        ) : (
          <Text role="supporting">{copy.unitDetail.noObjectives}</Text>
        )}
      </SectionCard>

      <SectionCard
        title={copy.conversation.detail.micCheckTitle}
        description={copy.conversation.policyNoteBody}
      >
        <div className="space-y-5">
          {actionError ? (
            <Alert variant="destructive" title={copy.practice.stateErrorTitle}>
              <p>{actionError}</p>
            </Alert>
          ) : null}

          <div
            role="status"
            aria-live="polite"
            className={cn(
              'flex flex-col gap-3 rounded-xl border px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between',
              micStatus === 'ready'
                ? 'border-[var(--activity-conversation-line)] bg-[var(--activity-conversation-soft)] text-[var(--activity-conversation-ink)]'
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
                    ? 'bg-[color:var(--activity-conversation-ink)] text-[color:var(--activity-conversation-soft)]'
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

          {enableReplay ? (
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
          ) : null}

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
              onClick={handleStart}
            >
              <Play className="size-4" aria-hidden="true" />
              <span>{copy.conversation.startAction}</span>
            </Button>
          </div>
        </div>
      </SectionCard>
    </PracticeFrame>
  );
}
