'use client';

import * as React from 'react';
import {
  CheckCircle2,
  Clock,
  Mic,
  Play,
  RotateCcw,
  Square,
  Volume2,
} from 'lucide-react';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Heading } from '@/components/ui/typography';
import { LiveWaveform } from '@/components/ui/waveform';
import { AudioPlayer } from '@/components/patterns';
import { ProgressMeter } from '@/features/dashboard/dashboard-shared';
import type { VocabAttempt, VocabSlot } from '@/contracts/dto';
import type { UiLocale } from '@/lib/ui/types';
import { cn } from '@/lib/ui/cn';
import type { StudentUiCopy } from './student-copy';

function formatTimer(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export interface VocabItemPanelProps {
  item: VocabSlot;
  totalItems: number;
  currentAttempt: VocabAttempt | null;
  copy: StudentUiCopy;
  locale: UiLocale;
  isBusy: boolean;
  isRecording: boolean;
  isItemTerminal: boolean;
  audioUrl: string | null;
  previewUrl: string | null;
  replayLimit: number | null;
  playbackExhausted: boolean;
  recordingElapsedMs: number;
  recordingStream: MediaStream | null;
  onPlayReferenceAudio: () => void;
  onStartRecording: () => void;
  onStopRecording: () => void;
  onRecordAgain: () => void;
  onSubmitRecording: () => void;
  audioRef: React.RefObject<HTMLAudioElement | null>;
}

function renderFeedbackAlert(
  item: VocabSlot,
  currentAttempt: VocabAttempt | null,
  vocab: StudentUiCopy['vocab'],
) {
  const scoreLine =
    currentAttempt?.status === 'assessed' &&
    currentAttempt.itemScore !== null ? (
      <p className="mt-1 text-xs font-medium tabular-nums text-foreground">
        {vocab.scoreLabel}: {currentAttempt.itemScore}
      </p>
    ) : null;

  if (currentAttempt?.status === 'technical_failed') {
    return (
      <Alert variant="warning" title={vocab.technicalFailureTitle}>
        <p>{currentAttempt.feedback ?? vocab.technicalFailureBody}</p>
      </Alert>
    );
  }

  if (currentAttempt?.status === 'insufficient') {
    return (
      <Alert variant="warning" title={vocab.insufficientTitle}>
        <p>{currentAttempt.feedback ?? vocab.insufficientBody}</p>
      </Alert>
    );
  }

  if (currentAttempt?.status === 'assessed' && currentAttempt.meetsThreshold) {
    return null;
  }

  if (currentAttempt?.status === 'assessed' && item.status === 'exhausted') {
    return (
      <Alert variant="warning" title={vocab.exhaustedTitle}>
        <p>{currentAttempt.feedback ?? vocab.exhaustedBody}</p>
        {scoreLine}
      </Alert>
    );
  }

  if (currentAttempt?.status === 'assessed') {
    return (
      <Alert variant="warning" title={vocab.retryAvailableTitle}>
        <p>{currentAttempt.feedback ?? vocab.retryAvailableBody}</p>
        {scoreLine}
      </Alert>
    );
  }

  if (item.status === 'in_progress') {
    return (
      <Alert variant="warning" title={vocab.retryPromptTitle}>
        <p>{vocab.retryPromptBody}</p>
      </Alert>
    );
  }

  if (item.status === 'passed') {
    return null;
  }

  if (item.status === 'exhausted') {
    return (
      <Alert variant="warning" title={vocab.exhaustedTitle}>
        <p>{vocab.exhaustedBody}</p>
      </Alert>
    );
  }

  return null;
}

export function VocabItemPanel({
  item,
  totalItems,
  currentAttempt,
  copy,
  locale,
  isBusy,
  isRecording,
  isItemTerminal,
  audioUrl,
  previewUrl,
  replayLimit,
  playbackExhausted,
  recordingElapsedMs,
  recordingStream,
  onPlayReferenceAudio,
  onStartRecording,
  onStopRecording,
  onRecordAgain,
  onSubmitRecording,
  audioRef,
}: VocabItemPanelProps) {
  const vocab = copy.vocab;
  const heading = vocab.itemHeading(item.position, totalItems);
  const progressPercent = Math.min(
    100,
    Math.max(0, (item.position / Math.max(1, totalItems)) * 100),
  );
  const feedbackAlert = renderFeedbackAlert(item, currentAttempt, vocab);

  return (
    <section
      aria-label={heading}
      className="mx-auto flex w-full max-w-2xl flex-col gap-4 rounded-[var(--radius-panel)] border border-border/80 bg-card/95 p-4 shadow-[var(--shadow-raised)] backdrop-blur-sm sm:gap-5 sm:p-6"
    >
      {/* Item Header & Progress */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <Heading
              as="h2"
              role="subsection"
              className="text-sm font-semibold tabular-nums text-foreground"
            >
              {heading}
            </Heading>
            <Badge variant="vocab-focus" size="sm">
              {vocab.textKindLabels[item.textKind]}
            </Badge>
          </div>
          <span className="inline-flex items-center rounded-full border border-[var(--activity-vocab-line)] bg-[var(--activity-vocab-soft)]/50 px-2.5 py-0.5 text-xs font-medium tabular-nums text-[var(--activity-vocab-ink)]">
            {vocab.attemptCounter(item.academicAttempts)}
          </span>
        </div>
        <ProgressMeter
          value={progressPercent}
          label={heading}
          size="sm"
          indicatorClassName="bg-[var(--activity-vocab-ink)]"
        />
      </div>

      {/* Reference Text Hero Stage */}
      <div className="rounded-[var(--radius-card)] border border-border/70 bg-muted/20 p-4 sm:p-5">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          {vocab.referenceLabel}
        </p>
        <p
          lang="en"
          className="mt-2 max-w-[42ch] text-pretty break-words text-2xl font-bold leading-snug tracking-tight text-foreground sm:text-3xl"
        >
          {item.referenceText}
        </p>

        {item.audioAvailable ? (
          <div className="mt-4 border-t border-border/50 pt-4">
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-semibold text-foreground">
                {vocab.audioPlayAction}
              </p>
              <span className="text-xs font-medium tabular-nums text-muted-foreground">
                {vocab.audioPlayedCount(item.playedCount)}
                {replayLimit !== null ? ` / ${replayLimit + 1}` : ''}
              </span>
            </div>

            {audioUrl ? (
              <AudioPlayer
                src={audioUrl}
                type="standard"
                visual="waveform"
                waveformColor="var(--activity-vocab-ink)"
                label={vocab.audioPlayAction}
                showLabel={false}
                locale={locale}
                audioRef={audioRef}
                allowSeeking={replayLimit === null}
                allowPlaybackRate={false}
                allowVolumeControl
                allowReplayAfterEnded={false}
                playbackGrantKey={item.playedCount}
                playbackScope="student-practice"
                className="mt-3 border-0 bg-transparent p-0 shadow-none"
              />
            ) : (
              <div className="mt-3 flex flex-col gap-3">
                <LiveWaveform
                  mode="static"
                  active={false}
                  height={64}
                  barWidth={4}
                  barGap={3.5}
                  barColor="var(--activity-vocab-ink)"
                  className="w-full"
                />
                <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
                  <span className="text-xs font-medium tabular-nums text-muted-foreground">
                    0:00 / --:--
                  </span>
                  <Button
                    type="button"
                    tone="vocab-focus"
                    size="icon"
                    disabled={isBusy || isRecording || playbackExhausted}
                    onClick={onPlayReferenceAudio}
                    aria-label={vocab.audioPlayAction}
                    title={vocab.audioPlayAction}
                    className="size-11"
                  >
                    <Play
                      className="size-5 translate-x-[0.5px] fill-current"
                      aria-hidden="true"
                    />
                    <span className="sr-only">{vocab.audioPlayAction}</span>
                  </Button>
                  <div className="flex items-center justify-end text-[var(--activity-vocab-ink)]/70">
                    <Volume2 className="size-4" aria-hidden="true" />
                  </div>
                </div>
              </div>
            )}

            {playbackExhausted && !audioUrl ? (
              <p className="mt-2.5 text-xs font-medium text-warning">
                {vocab.audioLimitReached}
              </p>
            ) : null}
          </div>
        ) : null}
      </div>

      {/* Recording & Preview Studio Card */}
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
                className="size-4 text-[var(--activity-vocab-ink)]"
                aria-hidden="true"
              />
            )}
            <p className="text-sm font-semibold text-foreground">
              {isRecording
                ? vocab.recordingLabel
                : previewUrl !== null
                  ? vocab.previewLabel
                  : vocab.recordAction}
            </p>
          </div>

          {isRecording ? (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-destructive/30 bg-background/80 px-2.5 py-0.5 text-xs font-semibold tabular-nums text-destructive">
              <Clock className="size-3" aria-hidden="true" />
              <span>{formatTimer(recordingElapsedMs / 1000)}</span>
            </span>
          ) : null}
        </div>

        {previewUrl !== null && !isRecording ? (
          <AudioPlayer
            src={previewUrl}
            type="standard"
            visual="waveform"
            waveformColor="var(--activity-vocab-ink)"
            label={vocab.previewLabel}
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
                isRecording ? 'var(--destructive)' : 'var(--activity-vocab-ink)'
              }
            />
          </div>
        )}
      </div>

      {/* Academic Feedback Alert */}
      {feedbackAlert}

      {/* Primary Action Footer */}
      <div className="flex flex-col gap-2 border-t border-border/60 pt-4 sm:flex-row sm:items-center sm:justify-end sm:gap-2.5">
        {isRecording ? (
          <Button
            type="button"
            size="sm"
            variant="destructive"
            disabled={isBusy}
            onClick={onStopRecording}
            className="w-full sm:w-auto"
          >
            <Square className="size-4" aria-hidden="true" />
            <span>{vocab.stopRecordingAction}</span>
          </Button>
        ) : previewUrl !== null ? (
          <>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={isBusy}
              onClick={onRecordAgain}
              className="w-full sm:w-auto"
            >
              <RotateCcw className="size-4" aria-hidden="true" />
              <span>{vocab.recordAgainAction}</span>
            </Button>
            <Button
              type="button"
              size="sm"
              tone="vocab-focus"
              loading={isBusy}
              disabled={isBusy}
              onClick={onSubmitRecording}
              className="w-full sm:w-auto"
            >
              <CheckCircle2 className="size-4" aria-hidden="true" />
              <span>{vocab.submitRecordingAction}</span>
            </Button>
          </>
        ) : (
          <Button
            type="button"
            size="sm"
            tone="vocab-focus"
            disabled={isBusy || isItemTerminal}
            onClick={onStartRecording}
            className="w-full sm:w-auto"
          >
            <Mic className="size-4" aria-hidden="true" />
            <span>{vocab.recordAction}</span>
          </Button>
        )}
      </div>
    </section>
  );
}
