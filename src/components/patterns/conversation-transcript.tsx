'use client';

import * as React from 'react';
import {
  composeSegments,
  type CharacterAlignmentResponseModel,
  type TranscriptSegment,
  type TranscriptWord,
} from '@/hooks/use-transcript-viewer';
import {
  TranscriptViewerProvider,
  TranscriptViewerWords,
  type TranscriptViewerContextValue,
} from '@/components/ui/transcript-viewer';
import { cn } from '@/lib/ui/cn';

export interface ConversationTranscriptItem {
  id?: string;
  speaker: 'student' | 'guest';
  text: string;
  final: boolean;
  timestamp?: string;
  progressSeconds?: number;
  secondsPerChar?: number;
}

export interface ConversationTranscriptProps {
  items: readonly ConversationTranscriptItem[];
  speakerLabels: {
    student: string;
    guest: string;
  };
  emptyLabel: string;
  className?: string;
}

const DEFAULT_SECONDS_PER_CHAR = 0.042;

export function buildCharacterAlignment(
  text: string,
  secondsPerChar: number = DEFAULT_SECONDS_PER_CHAR,
): CharacterAlignmentResponseModel {
  const characters = Array.from(text);
  const safeStep =
    Number.isFinite(secondsPerChar) && secondsPerChar > 0
      ? secondsPerChar
      : DEFAULT_SECONDS_PER_CHAR;

  const characterStartTimesSeconds: number[] = [];
  const characterEndTimesSeconds: number[] = [];

  for (let i = 0; i < characters.length; i += 1) {
    const start = Number((i * safeStep).toFixed(4));
    const end = Number(((i + 1) * safeStep).toFixed(4));
    characterStartTimesSeconds.push(start);
    characterEndTimesSeconds.push(end);
  }

  return {
    characters,
    characterStartTimesSeconds,
    characterEndTimesSeconds,
  };
}

function resolveWordIndexAtTime(
  words: readonly TranscriptWord[],
  currentTime: number,
  duration: number,
): number {
  if (!words.length) return -1;
  if (duration > 0 && currentTime >= duration - 0.01) {
    return words.length;
  }

  for (let i = 0; i < words.length; i += 1) {
    const word = words[i];
    if (currentTime < word.startTime) {
      return i === 0 ? 0 : i - 1;
    }
    if (currentTime >= word.startTime && currentTime < word.endTime) {
      return i;
    }
  }

  return words.length - 1;
}

export function sliceTextAtProgress(
  text: string,
  progressSeconds: number,
  secondsPerChar: number = DEFAULT_SECONDS_PER_CHAR,
): string {
  const alignment = buildCharacterAlignment(text, secondsPerChar);
  const { words } = composeSegments(alignment, { hideAudioTags: true });
  const ends = alignment.characterEndTimesSeconds;
  const duration = ends.length > 0 ? ends[ends.length - 1]! : 0;
  const clampedTime = Math.max(0, Math.min(progressSeconds, duration));
  const resolvedIndex = resolveWordIndexAtTime(words, clampedTime, duration);
  if (resolvedIndex < 0) return '';
  const lastIncluded = Math.min(resolvedIndex, words.length - 1);
  return words
    .slice(0, lastIncluded + 1)
    .map((word) => word.text)
    .join(' ');
}

function createReadOnlyTranscriptContext(
  alignment: CharacterAlignmentResponseModel,
  currentTime: number,
): TranscriptViewerContextValue {
  const { segments, words } = composeSegments(alignment, {
    hideAudioTags: true,
  });
  const ends = alignment.characterEndTimesSeconds;
  const duration = ends.length > 0 ? ends[ends.length - 1]! : 0;
  const clampedTime = Math.max(0, Math.min(currentTime, duration));
  const resolvedIndex = resolveWordIndexAtTime(words, clampedTime, duration);
  const currentWord =
    resolvedIndex >= 0 && resolvedIndex < words.length
      ? words[resolvedIndex]!
      : null;
  const currentSegmentIndex = currentWord?.segmentIndex ?? -1;

  let spokenSegments: TranscriptSegment[];
  const unspokenSegments: TranscriptSegment[] = [];

  if (!segments.length) {
    spokenSegments = [];
  } else if (resolvedIndex >= words.length) {
    spokenSegments = segments;
  } else if (currentSegmentIndex === -1) {
    spokenSegments = [];
  } else {
    spokenSegments = segments.slice(0, currentSegmentIndex);
  }

  const noop = () => {};

  return {
    segments,
    words,
    spokenSegments,
    unspokenSegments,
    currentWord,
    currentSegmentIndex,
    currentWordIndex: currentWord ? currentWord.wordIndex : -1,
    seekToTime: noop,
    seekToWord: noop,
    audioRef: { current: null },
    isPlaying: Boolean(currentWord),
    isScrubbing: false,
    duration,
    currentTime: clampedTime,
    play: noop,
    pause: noop,
    startScrubbing: noop,
    endScrubbing: noop,
    audioProps: {
      controls: false,
      preload: 'metadata',
    },
  };
}

function LiveTranscriptTurn({
  item,
  speakerLabel,
}: {
  item: ConversationTranscriptItem;
  speakerLabel: string;
}) {
  const isStudent = item.speaker === 'student';

  const contextValue = React.useMemo(() => {
    const alignment = buildCharacterAlignment(item.text, item.secondsPerChar);
    const ends = alignment.characterEndTimesSeconds;
    const duration = ends.length > 0 ? ends[ends.length - 1]! : 0;

    let targetTime: number;
    if (item.final) {
      targetTime = duration;
    } else if (typeof item.progressSeconds === 'number') {
      targetTime = item.progressSeconds;
    } else {
      const { words } = composeSegments(alignment, { hideAudioTags: true });
      targetTime = words.length > 0 ? words[words.length - 1]!.startTime : 0;
    }

    return createReadOnlyTranscriptContext(alignment, targetTime);
  }, [item.final, item.progressSeconds, item.secondsPerChar, item.text]);

  return (
    <div
      data-speaker={item.speaker}
      data-final={String(item.final)}
      className="space-y-0.5"
    >
      <p className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">
        <span
          className={
            isStudent
              ? 'text-foreground'
              : 'text-[var(--activity-conversation-ink)]'
          }
        >
          {speakerLabel}
        </span>
        {item.timestamp ? (
          <span className="font-normal tabular-nums opacity-80">
            {item.timestamp}
          </span>
        ) : null}
      </p>

      <TranscriptViewerProvider value={contextValue}>
        <TranscriptViewerWords className="text-sm leading-relaxed sm:text-base" />
      </TranscriptViewerProvider>
    </div>
  );
}

/**
 * Plain-text live transcript view built on ElevenLabs UI `TranscriptViewer`
 * primitives without card containers or chrome. Scrolls internally within a
 * bounded viewport slice inside the outer `100dvh` stage.
 */
export function ConversationTranscript({
  items,
  speakerLabels,
  emptyLabel,
  className,
}: ConversationTranscriptProps) {
  const scrollContainerRef = React.useRef<HTMLDivElement | null>(null);
  const lastItem = items[items.length - 1];
  const scrollAnchor = lastItem
    ? `${items.length}:${lastItem.text.length}:${lastItem.progressSeconds ?? ''}:${String(lastItem.final)}`
    : '0';

  React.useEffect(() => {
    const container = scrollContainerRef.current;
    if (!container) return;
    container.scrollTop = container.scrollHeight;
  }, [scrollAnchor]);

  return (
    <div
      ref={scrollContainerRef}
      role="log"
      aria-live="polite"
      className={cn(
        'w-full max-w-xl max-h-[20dvh] overflow-y-auto px-2 text-left',
        className,
      )}
    >
      {items.length === 0 ? (
        <p className="text-center text-sm text-muted-foreground">
          {emptyLabel}
        </p>
      ) : (
        <div className="space-y-2.5">
          {items.map((item, index) => (
            <LiveTranscriptTurn
              key={item.id ?? `${item.speaker}-${index}`}
              item={item}
              speakerLabel={
                item.speaker === 'student'
                  ? speakerLabels.student
                  : speakerLabels.guest
              }
            />
          ))}
        </div>
      )}
    </div>
  );
}
