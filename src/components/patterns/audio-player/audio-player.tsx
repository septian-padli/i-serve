'use client';

import './audio-player.styles.css';
import * as React from 'react';
import { AlertCircle } from 'lucide-react';
import { MediaController } from 'media-chrome/react';
import { cn } from '@/lib/ui/cn';
import { DEFAULT_UI_LOCALE, getUiCopy, isUiLocale } from '@/lib/ui/i18n';
import type { UiLocale } from '@/lib/ui/types';
import {
  AudioPlayerControls,
  ensureMediaChromeLocale,
} from './audio-player-controls';
import type { AudioPlayerProps, AudioPlayerStatus } from './audio-player.types';
import { useAudioPlayer } from './use-audio-player';

function resolveClientLocale(explicitLocale?: UiLocale): UiLocale {
  if (explicitLocale) return explicitLocale;
  if (typeof document !== 'undefined') {
    const htmlLang = document.documentElement.lang?.slice(0, 2);
    if (isUiLocale(htmlLang)) return htmlLang;
  }
  return DEFAULT_UI_LOCALE;
}

function getErrorMessage(
  copy: ReturnType<typeof getUiCopy>['patterns']['audioPlayer'],
  error: MediaError | null,
  hasSource: boolean,
): string {
  if (!hasSource) return copy.errorUnavailable;
  switch (error?.code) {
    case 2:
      return copy.errorNetwork;
    case 3:
      return copy.errorDecode;
    case 4:
      return copy.errorUnsupported;
    default:
      return copy.errorGeneric;
  }
}

function resolveStatusText(
  copy: ReturnType<typeof getUiCopy>['patterns']['audioPlayer'],
  status: AudioPlayerStatus,
  hasEndedForGrant: boolean,
  allowReplayAfterEnded: boolean,
): string | null {
  if (status === 'loading') return copy.loading;
  if (status === 'buffering') return copy.buffering;
  if (status === 'ended' && !allowReplayAfterEnded && hasEndedForGrant) {
    return copy.replayDisabled;
  }
  return null;
}

function subscribeNoop() {
  return () => {};
}

function getClientCustomElementsSupport(): boolean {
  return (
    typeof window === 'undefined' ||
    typeof window.customElements !== 'undefined'
  );
}

function getServerCustomElementsSupport(): boolean {
  return true;
}

/**
 * Shared accessible audio player powered by Media Chrome and native HTML5 Audio.
 * Supports `compact`, `standard`, and `large` visual variants while preserving
 * learning restrictions, single-active playback coordination, and i-serve themes.
 */
export function AudioPlayer({
  src,
  type = 'standard',
  visual = 'bar',
  waveformColor,
  className,
  label,
  showLabel,
  locale: explicitLocale,
  disabled = false,
  preload,
  allowSeeking = true,
  allowPlaybackRate,
  allowVolumeControl,
  allowReplayAfterEnded = true,
  playbackGrantKey,
  playbackScope = 'default',
  audioRef,
  onPlay,
  onPause,
  onEnded,
  onError,
}: AudioPlayerProps) {
  const locale = resolveClientLocale(explicitLocale);
  ensureMediaChromeLocale(locale);

  React.useEffect(() => {
    ensureMediaChromeLocale(locale);
  }, [locale]);

  const useCustomElements = React.useSyncExternalStore(
    subscribeNoop,
    getClientCustomElementsSupport,
    getServerCustomElementsSupport,
  );

  const copy = getUiCopy(locale).patterns.audioPlayer;
  const resolvedPreload = preload ?? (type === 'compact' ? 'none' : 'metadata');
  const resolvedPlaybackRate = allowPlaybackRate ?? type === 'large';
  const resolvedVolumeControl = allowVolumeControl ?? type !== 'compact';

  const {
    normalizedSrc,
    progressBarRef,
    setAudioElement,
    status,
    duration,
    error,
    hasEndedForGrant,
    isPlaybackBlocked,
    volumeSupported,
    requestTogglePlay,
    requestRestart,
  } = useAudioPlayer({
    src,
    disabled,
    allowSeeking,
    allowPlaybackRate: resolvedPlaybackRate,
    allowReplayAfterEnded,
    playbackGrantKey,
    playbackScope,
    forwardedRef: audioRef,
    onPlay,
    onPause,
    onEnded,
    onError,
  });

  const isCompact = type === 'compact';
  const isLarge = type === 'large';
  const controllerRef = React.useRef<HTMLElement | null>(null);
  const accessibleLabel = label || copy.defaultLabel;
  const displayLabel = !isCompact && Boolean(label) && (showLabel ?? true);
  const statusNote = resolveStatusText(
    copy,
    status,
    hasEndedForGrant,
    allowReplayAfterEnded,
  );

  React.useEffect(() => {
    const controller = controllerRef.current;
    if (!controller) return;
    controller.setAttribute('audio', '');
    controller.setAttribute('role', 'group');
    controller.setAttribute('aria-label', accessibleLabel);
  }, [accessibleLabel, locale, useCustomElements]);
  const disableMediaHotkeys =
    disabled ||
    !allowSeeking ||
    !resolvedPlaybackRate ||
    !allowReplayAfterEnded ||
    isPlaybackBlocked;

  const containerClasses = cn(
    'iserve-audio-player border border-border bg-card text-card-foreground shadow-[var(--shadow-surface)]',
    isCompact
      ? 'rounded-[var(--radius-input)] px-2.5 py-1.5'
      : isLarge
        ? 'rounded-[var(--radius-card)] p-4'
        : 'rounded-[var(--radius-card)] px-3 py-2.5',
    disabled && 'opacity-65',
    className,
  );

  const [audioElementNode, setAudioElementNode] =
    React.useState<HTMLAudioElement | null>(null);
  const handleAudioRef = React.useCallback(
    (node: HTMLAudioElement | null) => {
      setAudioElement(node);
      setAudioElementNode(node);
    },
    [setAudioElement],
  );

  const audioElement = (
    <audio
      ref={handleAudioRef}
      slot={useCustomElements ? 'media' : undefined}
      src={normalizedSrc || undefined}
      preload={resolvedPreload}
      playsInline
      controlsList="nodownload noplaybackrate"
    />
  );

  return (
    <div
      role="region"
      aria-label={accessibleLabel}
      data-audio-player-type={type}
      data-audio-player-status={status}
      className={containerClasses}
      onClick={(event) => event.stopPropagation()}
      onKeyDown={(event) => {
        if (
          event.key === ' ' ||
          event.key === 'Enter' ||
          event.key === 'ArrowLeft' ||
          event.key === 'ArrowRight'
        ) {
          event.stopPropagation();
        }
      }}
    >
      {!isCompact && (displayLabel || statusNote) ? (
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          {displayLabel ? (
            <span className="min-w-0 truncate text-xs font-semibold text-foreground">
              {label}
            </span>
          ) : (
            <span />
          )}
          {statusNote ? (
            <span
              aria-live="polite"
              className="text-xs font-medium text-muted-foreground"
            >
              {statusNote}
            </span>
          ) : null}
        </div>
      ) : null}

      {useCustomElements ? (
        <MediaController
          ref={controllerRef as React.Ref<never>}
          audio
          lang={locale}
          noHotkeys={disableMediaHotkeys || undefined}
          data-variant={type}
          className="iserve-audio-controller"
        >
          {audioElement}
          <AudioPlayerControls
            variant={type}
            visual={visual}
            waveformColor={waveformColor}
            audioElement={audioElementNode}
            locale={locale}
            status={status}
            duration={duration}
            disabled={disabled}
            isPlaybackBlocked={isPlaybackBlocked}
            hasEndedForGrant={hasEndedForGrant}
            allowSeeking={allowSeeking}
            allowPlaybackRate={resolvedPlaybackRate}
            allowVolumeControl={resolvedVolumeControl}
            allowReplayAfterEnded={allowReplayAfterEnded}
            volumeSupported={volumeSupported}
            progressBarRef={progressBarRef}
            onRestart={() => void requestRestart()}
            useCustomElements
            onFallbackTogglePlay={() => void requestTogglePlay()}
          />
        </MediaController>
      ) : (
        <>
          {audioElement}
          <AudioPlayerControls
            variant={type}
            visual={visual}
            waveformColor={waveformColor}
            audioElement={audioElementNode}
            locale={locale}
            status={status}
            duration={duration}
            disabled={disabled}
            isPlaybackBlocked={isPlaybackBlocked}
            hasEndedForGrant={hasEndedForGrant}
            allowSeeking={allowSeeking}
            allowPlaybackRate={resolvedPlaybackRate}
            allowVolumeControl={resolvedVolumeControl}
            allowReplayAfterEnded={allowReplayAfterEnded}
            volumeSupported={volumeSupported}
            progressBarRef={progressBarRef}
            onRestart={() => void requestRestart()}
            useCustomElements={false}
            onFallbackTogglePlay={() => void requestTogglePlay()}
          />
        </>
      )}

      {status === 'error' ? (
        <p
          role="alert"
          className="mt-2 flex items-center gap-1.5 rounded-[var(--radius-sm)] bg-destructive-subtle px-2.5 py-1.5 text-xs font-medium text-destructive-subtle-foreground"
        >
          <AlertCircle className="size-3.5 shrink-0" aria-hidden="true" />
          <span>{getErrorMessage(copy, error, Boolean(normalizedSrc))}</span>
        </p>
      ) : null}
    </div>
  );
}
