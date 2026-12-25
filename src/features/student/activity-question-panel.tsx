'use client';

import * as React from 'react';
import {
  Check,
  CheckCircle2,
  Clock,
  Mic,
  Play,
  RotateCcw,
  Square,
  Volume2,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { LiveWaveform } from '@/components/ui/waveform';
import { AudioPlayer } from '@/components/patterns';
import { ProgressMeter } from '@/features/dashboard/dashboard-shared';
import type { QuestionSlot } from '@/contracts/dto';
import { getUiCopy } from '@/lib/ui/i18n';
import type { UiLocale } from '@/lib/ui/types';
import { cn } from '@/lib/ui/cn';
import type { StudentUiCopy } from './student-copy';

function formatTimer(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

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
  audioGrantKey?: string | null;
  previewUrl: string | null;
  replayLimit?: number | null;
  maxAnswerDurationMs?: number | null;
  recordingElapsedMs?: number;
  recordingStream?: MediaStream | null;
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
  audioGrantKey = null,
  previewUrl,
  replayLimit = null,
  maxAnswerDurationMs = null,
  recordingElapsedMs = 0,
  recordingStream = null,
  selectedBoolean,
  playbackError,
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
  const audioCopy = getUiCopy(locale).patterns.audioPlayer;
  const isBoolean = slot.answerType === 'boolean';
  const accepted = slot.accepted;
  const progressPercent = Math.min(100, Math.max(0, (activeSlot / 5) * 100));
  const showQuestionText = slot.questionText !== null;
  const canEditAnswer = !accepted || allowResubmit;
  const controlsBusy = isBusy || isStartingRecording;

  const allowedPlays = replayLimit !== null ? replayLimit + 1 : null;
  const replayReached =
    allowedPlays !== null && slot.playedCount >= allowedPlays;
  const playbackIdentity = `${slot.position}:${slot.playedCount}:${audioGrantKey ?? ''}:${audioUrl ?? ''}`;
  const [endedPlaybackIdentity, setEndedPlaybackIdentity] = React.useState<
    string | null
  >(null);
  const audioEnded = endedPlaybackIdentity === playbackIdentity;
  const durationLimitSec =
    maxAnswerDurationMs !== null ? maxAnswerDurationMs / 1000 : null;
  const elapsedSec = recordingElapsedMs / 1000;
  const recordProgress =
    durationLimitSec && durationLimitSec > 0
      ? Math.min(100, Math.max(0, (elapsedSec / durationLimitSec) * 100))
      : 0;
  const remainingSec =
    durationLimitSec !== null
      ? Math.max(0, Math.ceil(durationLimitSec - elapsedSec))
      : null;

  const submitBooleanDisabled =
    controlsBusy ||
    !canEditAnswer ||
    selectedBoolean === null ||
    (accepted && selectedBoolean === slot.acceptedValue);

  const submitAudioDisabled =
    controlsBusy || isRecording || !canEditAnswer || previewUrl === null;

  return (
    <section
      aria-label={activity.slotHeading(activeSlot)}
      className="mx-auto flex w-full max-w-2xl flex-col gap-4 rounded-[var(--radius-panel)] border border-border/80 bg-card/95 p-4 shadow-[var(--shadow-raised)] backdrop-blur-sm sm:gap-5 sm:p-6"
    >
      {/* Question Header & Progress */}
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <p className="text-sm font-semibold tabular-nums text-foreground">
            {activity.slotHeading(activeSlot)}
          </p>
          <span className="text-xs font-medium tabular-nums text-muted-foreground">
            {Math.round(progressPercent)}%
          </span>
        </div>
        <ProgressMeter
          value={progressPercent}
          label={activity.slotHeading(activeSlot)}
          size="sm"
          indicatorClassName="bg-[var(--activity-ai-ink)]"
        />
      </div>

      {/* Prompt Audio Stage: full-width waveform on top, timestamp / play / volume below */}
      <div className="rounded-[var(--radius-card)] border border-border/70 bg-muted/20 p-4 sm:p-5">
        <div className="flex items-center justify-between gap-2">
          <p className="text-sm font-semibold text-foreground">
            {activity.audioPromptTitle}
          </p>
          <span className="text-xs font-medium tabular-nums text-muted-foreground">
            {allowedPlays !== null
              ? `${activity.playedCountLabel(slot.playedCount)} / ${allowedPlays}`
              : activity.playedCountLabel(slot.playedCount)}
          </span>
        </div>

        {audioUrl ? (
          <AudioPlayer
            src={audioUrl}
            type="standard"
            visual="waveform"
            waveformColor="var(--activity-ai-ink)"
            label={activity.audioPromptTitle}
            showLabel={false}
            locale={locale}
            audioRef={audioRef}
            allowSeeking={replayLimit === null}
            allowPlaybackRate={false}
            allowVolumeControl
            allowReplayAfterEnded={false}
            playbackGrantKey={audioGrantKey ?? slot.playedCount}
            playbackScope="student-practice"
            className="mt-4 border-0 bg-transparent p-0 shadow-none"
            onEnded={() => setEndedPlaybackIdentity(playbackIdentity)}
            onError={onPlaybackError}
          />
        ) : (
          <div className="mt-4 flex flex-col gap-3">
            <LiveWaveform
              mode="static"
              active={false}
              height={72}
              barWidth={4}
              barGap={3.5}
              barColor="var(--activity-ai-ink)"
              className="w-full"
            />
            <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
              <span className="text-xs font-medium tabular-nums text-muted-foreground">
                0:00 / --:--
              </span>
              <Button
                type="button"
                tone="ai-activity"
                size="icon"
                disabled={controlsBusy || isRecording || replayReached}
                onClick={onPlayAudio}
                aria-label={
                  slot.playedCount > 0
                    ? activity.replayAudioAction
                    : activity.playAudioAction
                }
                title={
                  slot.playedCount > 0
                    ? activity.replayAudioAction
                    : activity.playAudioAction
                }
                className="size-11"
              >
                <Play
                  className="size-5 translate-x-[0.5px] fill-current"
                  aria-hidden="true"
                />
                <span className="sr-only">
                  {slot.playedCount > 0
                    ? activity.replayAudioAction
                    : activity.playAudioAction}
                </span>
              </Button>
              <div className="flex items-center justify-end text-[var(--activity-ai-ink)]/70">
                <Volume2 className="size-4" aria-hidden="true" />
              </div>
            </div>
          </div>
        )}

        {audioUrl && audioEnded && !replayReached ? (
          <div className="mt-3 flex justify-end">
            <Button
              type="button"
              size="xs"
              variant="outline"
              disabled={controlsBusy || isRecording}
              onClick={onPlayAudio}
              className="sm:px-3.5 sm:text-[0.82rem] sm:[&_svg]:size-4"
            >
              <RotateCcw className="size-4" aria-hidden="true" />
              <span>{activity.replayAudioAction}</span>
            </Button>
          </div>
        ) : null}

        {playbackError ? (
          <div
            role="alert"
            className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-control-soft)] border border-destructive/40 bg-destructive/5 px-3 py-2 text-xs text-destructive"
          >
            <span>{playbackError}</span>
            <Button
              type="button"
              size="xs"
              variant="outline"
              disabled={controlsBusy}
              onClick={onRetryPlayback}
            >
              {activity.playbackRetryAction}
            </Button>
          </div>
        ) : null}
        <p className="mt-3 text-xs leading-relaxed text-muted-foreground sm:text-sm">
          {replayReached && (audioEnded || !audioUrl)
            ? audioCopy.replayDisabled
            : activity.audioPromptDescription}
        </p>
      </div>

      {/* Optional English Reference Text */}
      {showQuestionText ? (
        <p
          lang="en"
          className="rounded-xl border border-border/70 bg-muted/35 px-4 py-3 text-sm font-medium leading-relaxed text-foreground sm:text-base"
        >
          {slot.questionText}
        </p>
      ) : null}

      {/* Answer Input Area */}
      {isBoolean ? (
        <fieldset
          disabled={controlsBusy || !canEditAnswer}
          className="space-y-2.5"
        >
          <legend className="text-sm font-semibold text-foreground">
            {activity.booleanChoiceLabel}
          </legend>
          <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
            {([false, true] as const).map((value) => {
              const selected = selectedBoolean === value;
              return (
                <button
                  key={String(value)}
                  type="button"
                  aria-pressed={selected}
                  disabled={controlsBusy || !canEditAnswer}
                  onClick={() => onSelectBoolean(value)}
                  className={cn(
                    'group flex min-h-14 w-full items-center justify-between gap-2 rounded-full border px-3 py-3 text-left transition-all sm:min-h-16 sm:gap-3 sm:px-4 sm:py-3.5',
                    'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
                    'disabled:cursor-not-allowed disabled:opacity-60',
                    value
                      ? selected
                        ? 'border-success bg-success text-success-foreground shadow-[var(--shadow-surface)]'
                        : 'border-border bg-muted/20 text-foreground hover:border-success hover:bg-success-subtle/30'
                      : selected
                        ? 'border-destructive bg-destructive text-destructive-foreground shadow-[var(--shadow-surface)]'
                        : 'border-border bg-muted/20 text-foreground hover:border-destructive hover:bg-destructive-subtle/30',
                  )}
                >
                  <span className="flex items-center gap-2 sm:gap-3">
                    <span
                      aria-hidden="true"
                      className={cn(
                        'flex size-8 shrink-0 items-center justify-center rounded-full transition-colors sm:size-9',
                        value
                          ? selected
                            ? 'bg-success-foreground text-success'
                            : 'bg-success-subtle text-success'
                          : selected
                            ? 'bg-destructive-foreground text-destructive'
                            : 'bg-destructive-subtle text-destructive',
                      )}
                    >
                      {value ? (
                        <Check className="size-4" />
                      ) : (
                        <X className="size-4" />
                      )}
                    </span>
                    <span className="text-sm font-semibold sm:text-base">
                      {value ? activity.trueLabel : activity.falseLabel}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </fieldset>
      ) : (
        <div
          className={cn(
            'rounded-[var(--radius-card)] border p-4 transition-colors sm:p-5',
            isRecording
              ? 'border-destructive/50 bg-destructive-subtle/25'
              : 'border-border/80 bg-muted/25',
          )}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              {isRecording ? (
                <span
                  aria-hidden="true"
                  className="size-2.5 animate-pulse rounded-full bg-destructive"
                />
              ) : (
                <Mic
                  className="size-4 text-[var(--activity-ai-ink)]"
                  aria-hidden="true"
                />
              )}
              <p className="text-sm font-semibold text-foreground">
                {previewUrl !== null
                  ? activity.recordedPreviewLabel
                  : activity.startRecordingAction}
              </p>
            </div>

            {isRecording ? (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-destructive/30 bg-background/80 px-2.5 py-0.5 text-xs font-semibold tabular-nums text-destructive">
                <Clock className="size-3" aria-hidden="true" />
                <span>
                  {formatTimer(elapsedSec)}
                  {durationLimitSec !== null
                    ? ` / ${formatTimer(durationLimitSec)}`
                    : ''}
                </span>
              </span>
            ) : remainingSec !== null && previewUrl === null ? (
              <span className="text-xs font-medium tabular-nums text-muted-foreground">
                {formatTimer(durationLimitSec ?? 0)}
              </span>
            ) : null}
          </div>

          {previewUrl !== null && !isRecording ? (
            <AudioPlayer
              src={previewUrl}
              type="standard"
              visual="waveform"
              waveformColor="var(--activity-ai-ink)"
              label={activity.recordedPreviewLabel}
              showLabel={false}
              locale={locale}
              allowSeeking
              allowPlaybackRate={false}
              allowVolumeControl
              playbackScope="student-practice"
              className="mt-3 border-border/60 bg-background/70 shadow-none"
            />
          ) : (
            <div className="mt-3 rounded-[var(--radius-card)] border border-border/60 bg-background/70 px-3 py-2.5">
              <LiveWaveform
                mode="static"
                active={isRecording}
                stream={recordingStream}
                height={56}
                barWidth={3.5}
                barGap={3}
                barColor={
                  isRecording ? 'var(--destructive)' : 'var(--activity-ai-ink)'
                }
              />
            </div>
          )}

          {/* Countdown progress bar while recording */}
          {isRecording && durationLimitSec !== null ? (
            <div className="mt-2.5 space-y-1">
              <div
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={Math.round(durationLimitSec)}
                aria-valuenow={Math.min(
                  Math.round(durationLimitSec),
                  Math.round(elapsedSec),
                )}
                className="h-1.5 w-full overflow-hidden rounded-full bg-muted"
              >
                <div
                  className={cn(
                    'h-full rounded-full transition-[width] duration-150',
                    recordProgress >= 85
                      ? 'bg-destructive'
                      : 'bg-[var(--activity-ai-ink)]',
                  )}
                  style={{ width: `${recordProgress}%` }}
                />
              </div>
              {remainingSec !== null ? (
                <p className="text-right text-[11px] font-medium tabular-nums text-muted-foreground">
                  {formatTimer(remainingSec)}
                </p>
              ) : null}
            </div>
          ) : null}
        </div>
      )}

      {/* Primary Action Footer */}
      <div className="flex flex-col gap-2.5 border-t border-border/60 pt-4 sm:flex-row sm:flex-wrap sm:items-center sm:justify-end">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-2.5">
          {isBoolean ? (
            <Button
              type="button"
              size="xs"
              tone="ai-activity"
              disabled={submitBooleanDisabled}
              className="w-full sm:w-auto sm:px-3.5 sm:text-[0.82rem] sm:[&_svg]:size-4"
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
                  size="xs"
                  variant="destructive"
                  disabled={controlsBusy}
                  className="w-full sm:w-auto sm:px-3.5 sm:text-[0.82rem] sm:[&_svg]:size-4"
                  onClick={onStopRecording}
                >
                  <Square className="size-4" aria-hidden="true" />
                  <span>{activity.stopRecordingAction}</span>
                </Button>
              ) : previewUrl !== null || accepted ? (
                <Button
                  type="button"
                  size="xs"
                  variant="outline"
                  disabled={controlsBusy || !canEditAnswer}
                  className="w-full sm:w-auto sm:px-3.5 sm:text-[0.82rem] sm:[&_svg]:size-4"
                  onClick={onRecordAgain}
                >
                  <RotateCcw className="size-4" aria-hidden="true" />
                  <span>{activity.recordAgainAction}</span>
                </Button>
              ) : (
                <Button
                  type="button"
                  size="xs"
                  variant="outline"
                  disabled={controlsBusy || !canEditAnswer}
                  className="w-full sm:w-auto sm:px-3.5 sm:text-[0.82rem] sm:[&_svg]:size-4"
                  onClick={onStartRecording}
                >
                  <Mic className="size-4" aria-hidden="true" />
                  <span>{activity.startRecordingAction}</span>
                </Button>
              )}

              <Button
                type="button"
                size="xs"
                tone="ai-activity"
                disabled={submitAudioDisabled}
                className="w-full sm:w-auto sm:px-3.5 sm:text-[0.82rem] sm:[&_svg]:size-4"
                onClick={onSubmitAudio}
              >
                <CheckCircle2 className="size-4" aria-hidden="true" />
                <span>{activity.submitAudioAction}</span>
              </Button>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
