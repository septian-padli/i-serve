'use client';

import * as React from 'react';
import { CheckCircle2, Mic, Square, Volume2 } from 'lucide-react';
import { cardVariants } from '@/components/ui/card';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { AudioPlayer, SectionCard, StatusBadge } from '@/components/patterns';
import type { QuestionSlot } from '@/contracts/dto';
import type { UiLocale } from '@/lib/ui/types';
import { cn } from '@/lib/ui/cn';
import type { StudentUiCopy } from './student-copy';

export interface ActivityQuestionPanelProps {
  slot: QuestionSlot;
  activeSlot: number;
  copy: StudentUiCopy;
  locale: UiLocale;
  isBusy: boolean;
  isRecording: boolean;
  isStartingRecording: boolean;
  allowResubmit: boolean;
  audioUrl: string | null;
  previewUrl: string | null;
  replayLimit?: number | null;
  selectedBoolean: boolean | null;
  playbackError: string | null;
  inlineError: string | null;
  onSelectBoolean: (value: boolean) => void;
  onSubmitBoolean: () => void;
  onPlayAudio: () => void;
  onPlaybackError: () => void;
  onRetryPlayback: () => void;
  onStartRecording: () => void;
  onStopRecording: () => void;
  onRecordAgain: () => void;
  onSubmitAudio: () => void;
  audioRef: React.RefObject<HTMLAudioElement | null>;
}

export function ActivityQuestionPanel({
  slot,
  activeSlot,
  copy,
  locale,
  isBusy,
  isRecording,
  isStartingRecording,
  allowResubmit,
  audioUrl,
  previewUrl,
  replayLimit = null,
  selectedBoolean,
  playbackError,
  inlineError,
  onSelectBoolean,
  onSubmitBoolean,
  onPlayAudio,
  onPlaybackError,
  onRetryPlayback,
  onStartRecording,
  onStopRecording,
  onRecordAgain,
  onSubmitAudio,
  audioRef,
}: ActivityQuestionPanelProps) {
  const activity = copy.activity;
  const isBoolean = slot.answerType === 'boolean';
  const accepted = slot.accepted;
  const categoryLabel = slot.questionType
    ? activity.questionCategoryLabels[slot.questionType]
    : activity.unclassifiedCategoryLabel;
  const showQuestionText = slot.questionText !== null;
  const canEditAnswer = !accepted || allowResubmit;
  const controlsBusy = isBusy || isStartingRecording;

  return (
    <SectionCard
      title={activity.slotHeading(activeSlot)}
      badge={
        <StatusBadge
          status={accepted ? 'completed' : 'pending'}
          label={
            accepted
              ? activity.answerRecordedBadge
              : activity.answerPendingBadge
          }
          locale={locale}
        />
      }
      footer={
        <div className="flex w-full flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-end sm:gap-3">
          <Button
            type="button"
            variant="outline"
            disabled={controlsBusy || isRecording}
            className="w-full sm:w-auto"
            onClick={onPlayAudio}
          >
            <Volume2 className="size-4" aria-hidden="true" />
            <span>
              {slot.playedCount > 0
                ? activity.replayAudioAction
                : activity.playAudioAction}
            </span>
          </Button>

          {isBoolean ? (
            <Button
              type="button"
              disabled={
                controlsBusy ||
                !canEditAnswer ||
                selectedBoolean === null ||
                (accepted && selectedBoolean === slot.acceptedValue)
              }
              className="w-full sm:w-auto"
              onClick={onSubmitBoolean}
            >
              <CheckCircle2 className="size-4" aria-hidden="true" />
              <span>{activity.booleanSubmitAction}</span>
            </Button>
          ) : (
            <>
              {isRecording ? (
                <Button
                  type="button"
                  variant="destructive"
                  disabled={controlsBusy}
                  className="w-full sm:w-auto"
                  onClick={onStopRecording}
                >
                  <Square className="size-4" aria-hidden="true" />
                  <span>{activity.stopRecordingAction}</span>
                </Button>
              ) : previewUrl !== null || accepted ? (
                <Button
                  type="button"
                  variant={previewUrl !== null ? 'secondary' : 'outline'}
                  disabled={controlsBusy || !canEditAnswer}
                  className="w-full sm:w-auto"
                  onClick={onRecordAgain}
                >
                  <Mic className="size-4" aria-hidden="true" />
                  <span>{activity.recordAgainAction}</span>
                </Button>
              ) : (
                <Button
                  type="button"
                  variant="outline"
                  disabled={controlsBusy || !canEditAnswer}
                  className="w-full sm:w-auto"
                  onClick={onStartRecording}
                >
                  <Mic className="size-4" aria-hidden="true" />
                  <span>{activity.startRecordingAction}</span>
                </Button>
              )}

              <Button
                type="button"
                disabled={
                  controlsBusy ||
                  isRecording ||
                  !canEditAnswer ||
                  previewUrl === null
                }
                className="w-full sm:w-auto"
                onClick={onSubmitAudio}
              >
                <span>{activity.submitAudioAction}</span>
              </Button>
            </>
          )}
        </div>
      }
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="outline">{categoryLabel}</Badge>
          <Badge variant="outline">
            {activity.answerTypeLabels[slot.answerType]}
          </Badge>
          <span className="text-xs font-medium text-muted-foreground">
            {activity.playedCountLabel(slot.playedCount)}
          </span>
        </div>

        {showQuestionText ? (
          <p
            lang="en"
            className="rounded-lg border border-border bg-card p-3.5 text-sm font-medium text-foreground"
          >
            {slot.questionText}
          </p>
        ) : null}

        {accepted ? (
          <Alert variant="success" title={activity.answerRecordedBadge}>
            <p>
              {isBoolean
                ? activity.booleanAcceptedBody
                : activity.audioAcceptedBody}
            </p>
          </Alert>
        ) : null}

        {inlineError ? (
          <Alert variant="destructive" title={copy.practice.stateErrorTitle}>
            <p>{inlineError}</p>
          </Alert>
        ) : null}

        {isBoolean ? (
          <fieldset
            disabled={controlsBusy || !canEditAnswer}
            className={cn(cardVariants({ variant: 'subtle' }), 'p-4')}
          >
            <legend className="px-1 text-sm font-semibold text-foreground">
              {activity.booleanChoiceLabel}
            </legend>
            <div className="mt-3 flex flex-wrap gap-2.5">
              {([true, false] as const).map((value) => (
                <Button
                  key={String(value)}
                  type="button"
                  variant={selectedBoolean === value ? 'default' : 'outline'}
                  aria-pressed={selectedBoolean === value}
                  disabled={controlsBusy || !canEditAnswer}
                  onClick={() => onSelectBoolean(value)}
                >
                  <span>
                    {value ? activity.trueLabel : activity.falseLabel}
                  </span>
                </Button>
              ))}
            </div>
          </fieldset>
        ) : null}

        <div className={cn(cardVariants({ variant: 'subtle' }), 'p-4')}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-semibold text-foreground">
              {activity.audioPromptTitle}
            </p>
            <StatusBadge
              status={slot.playedCount > 0 ? 'ready' : 'pending'}
              label={
                slot.playedCount > 0
                  ? activity.audioPlayedBadge
                  : activity.audioNotPlayedBadge
              }
              locale={locale}
            />
          </div>
          <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
            {activity.audioPromptDescription}
          </p>
          {audioUrl ? (
            <AudioPlayer
              src={audioUrl}
              type="standard"
              label={activity.audioPromptTitle}
              showLabel={false}
              locale={locale}
              audioRef={audioRef}
              allowSeeking={replayLimit === null}
              allowPlaybackRate={false}
              allowVolumeControl
              allowReplayAfterEnded={false}
              playbackGrantKey={slot.playedCount}
              playbackScope="student-practice"
              className="mt-3"
              onError={onPlaybackError}
            />
          ) : null}
          {playbackError ? (
            <Alert variant="warning" title={activity.playbackErrorTitle}>
              <p>{activity.playbackErrorBody}</p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="mt-2"
                onClick={onRetryPlayback}
              >
                <span>{activity.playbackRetryAction}</span>
              </Button>
            </Alert>
          ) : null}
        </div>

        {previewUrl !== null ? (
          <div className="space-y-2">
            <p className="text-sm font-semibold text-foreground">
              {activity.recordedPreviewLabel}
            </p>
            <AudioPlayer
              src={previewUrl}
              type="standard"
              label={activity.recordedPreviewLabel}
              showLabel={false}
              locale={locale}
              allowSeeking
              allowPlaybackRate={false}
              allowVolumeControl
              playbackScope="student-practice"
            />
          </div>
        ) : null}
      </div>
    </SectionCard>
  );
}
