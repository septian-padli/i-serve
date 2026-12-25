'use client';

import * as React from 'react';
import {
  Loader2,
  Pause,
  Play,
  RotateCcw,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  MediaControlBar,
  MediaMuteButton,
  MediaPlayButton,
  MediaPlaybackRateButton,
  MediaTimeDisplay,
  MediaTimeRange,
  MediaVolumeRange,
} from 'media-chrome/react';
import { addTranslation, setLanguage } from 'media-chrome/utils/i18n';
import type { TranslateDictionary } from 'media-chrome/lang/en';
import { cn } from '@/lib/ui/cn';
import { getUiCopy } from '@/lib/ui/i18n';
import type { UiLocale } from '@/lib/ui/types';
import type { AudioPlayerStatus, AudioPlayerType } from './audio-player.types';
import { LiveWaveform } from '@/components/ui/waveform';
import { formatAudioTime } from './use-audio-player';

const MEDIA_CHROME_ID_TRANSLATIONS: Partial<TranslateDictionary> = {
  Audio: 'Audio',
  Mute: 'Bisukan',
  Unmute: 'Bunyikan',
  Play: 'Putar',
  Pause: 'Jeda',
  'Playback rate': 'Kecepatan putar',
  'Playback rate {playbackRate}': 'Kecepatan putar {playbackRate}x',
  'Seek backward': 'Mundur',
  'Seek forward': 'Maju',
  'audio player': 'pemutar audio',
  volume: 'volume',
  seek: 'geser posisi',
  'current playback rate': 'kecepatan putar saat ini',
  'playback time': 'waktu pemutaran',
  'media loading': 'memuat audio',
  play: 'putar',
  pause: 'jeda',
  mute: 'bisukan',
  unmute: 'bunyikan',
  'Network Error': 'Kesalahan Jaringan',
  'Decode Error': 'Kesalahan Dekode',
  'Source Not Supported': 'Sumber Tidak Didukung',
  'Encryption Error': 'Kesalahan Enkripsi',
  'A network error caused the media download to fail.':
    'Kesalahan jaringan menyebabkan pengunduhan audio gagal.',
  'A media error caused playback to be aborted. The media could be corrupt or your browser does not support this format.':
    'Kesalahan media menghentikan pemutaran. Berkas mungkin rusak atau format tidak didukung.',
  'An unsupported error occurred. The server or network failed, or your browser does not support this format.':
    'Terjadi kesalahan yang tidak didukung atau jaringan gagal.',
  hour: 'jam',
  hours: 'jam',
  minute: 'menit',
  minutes: 'menit',
  second: 'detik',
  seconds: 'detik',
  '{time} remaining': '{time} tersisa',
  '{currentTime} of {totalTime}': '{currentTime} dari {totalTime}',
  'video not loaded, unknown time.':
    'audio belum dimuat, durasi belum diketahui.',
};

let translationsRegistered = false;

export function ensureMediaChromeLocale(locale: UiLocale): void {
  if (!translationsRegistered) {
    addTranslation('id', MEDIA_CHROME_ID_TRANSLATIONS);
    translationsRegistered = true;
  }
  if (typeof window !== 'undefined') {
    setLanguage(locale);
  }
}

const PLAYBACK_RATES = [0.75, 1, 1.25, 1.5];

export interface AudioPlayerControlsProps {
  variant: AudioPlayerType;
  visual?: 'bar' | 'waveform';
  waveformColor?: string;
  audioElement?: HTMLAudioElement | null;
  locale: UiLocale;
  status: AudioPlayerStatus;
  duration: number | null;
  disabled: boolean;
  isPlaybackBlocked: boolean;
  hasEndedForGrant: boolean;
  allowSeeking: boolean;
  allowPlaybackRate: boolean;
  allowVolumeControl: boolean;
  allowReplayAfterEnded: boolean;
  volumeSupported: boolean;
  progressBarRef: React.RefObject<HTMLDivElement | null>;
  onRestart: () => void;
  useCustomElements: boolean;
  onFallbackTogglePlay: () => void;
}

function PlayPauseButtonContent({
  status,
  iconSizeClass,
}: {
  status: AudioPlayerStatus;
  iconSizeClass: string;
}) {
  const isBusy = status === 'loading' || status === 'buffering';
  return (
    <>
      <span
        slot="play"
        className="inline-flex items-center justify-center"
        aria-hidden="true"
      >
        {isBusy ? (
          <Loader2
            className={cn(
              iconSizeClass,
              'animate-spin motion-reduce:animate-none',
            )}
          />
        ) : (
          <Play
            className={cn(iconSizeClass, 'translate-x-[0.5px] fill-current')}
          />
        )}
      </span>
      <span
        slot="pause"
        className="inline-flex items-center justify-center"
        aria-hidden="true"
      >
        {isBusy ? (
          <Loader2
            className={cn(
              iconSizeClass,
              'animate-spin motion-reduce:animate-none',
            )}
          />
        ) : (
          <Pause className={cn(iconSizeClass, 'fill-current')} />
        )}
      </span>
    </>
  );
}

export function AudioPlayerControls({
  variant,
  visual = 'bar',
  waveformColor,
  audioElement = null,
  locale,
  status,
  duration,
  disabled,
  isPlaybackBlocked,
  hasEndedForGrant,
  allowSeeking,
  allowPlaybackRate,
  allowVolumeControl,
  allowReplayAfterEnded,
  volumeSupported,
  progressBarRef,
  onRestart,
  useCustomElements,
  onFallbackTogglePlay,
}: AudioPlayerControlsProps) {
  const copy = getUiCopy(locale).patterns.audioPlayer;
  const isCompact = variant === 'compact';
  const isLarge = variant === 'large';

  const playAriaLabel =
    isPlaybackBlocked && hasEndedForGrant && !allowReplayAfterEnded
      ? copy.replayDisabled
      : status === 'playing'
        ? copy.pause
        : copy.play;

  const playButtonSize = isCompact
    ? 'size-9 sm:size-8'
    : isLarge
      ? 'size-11'
      : 'size-11 sm:size-10';
  const iconSizeClass = isCompact ? 'size-3.5' : isLarge ? 'size-5' : 'size-4';
  const formattedDuration = formatAudioTime(duration);

  const timeBlock = (
    <div
      className={cn(
        'inline-flex shrink-0 items-center gap-1 text-xs font-medium tabular-nums text-muted-foreground select-none',
        isCompact && 'min-w-[4.75rem] justify-end',
      )}
    >
      {useCustomElements ? (
        <MediaTimeDisplay noToggle className="iserve-audio-time-display" />
      ) : (
        <span>0:00</span>
      )}
      <span aria-hidden="true">{copy.timeSeparator}</span>
      <span
        aria-label={duration === null ? copy.unknownDuration : undefined}
        title={duration === null ? copy.unknownDuration : undefined}
      >
        {formattedDuration}
      </span>
    </div>
  );

  const baseProgressElement =
    allowSeeking && !disabled && useCustomElements ? (
      <MediaTimeRange
        aria-label={copy.seek}
        className={cn(
          'iserve-audio-time-range',
          visual === 'waveform' && 'iserve-audio-time-range--overlay',
        )}
      />
    ) : (
      <div
        ref={progressBarRef}
        role="progressbar"
        aria-label={allowSeeking ? copy.seek : copy.seekDisabled}
        aria-valuemin={0}
        aria-valuemax={duration ?? 0}
        data-disabled={!allowSeeking || disabled ? 'true' : undefined}
        title={!allowSeeking ? copy.seekDisabled : undefined}
        className={cn(
          'iserve-audio-readonly-track',
          visual === 'waveform'
            ? 'iserve-audio-readonly-track--sr-only'
            : 'flex-1',
        )}
      >
        <div className="iserve-audio-readonly-fill" />
      </div>
    );

  const progressElement =
    visual === 'waveform' ? (
      <div className="relative flex min-w-0 w-full flex-1 items-center">
        <LiveWaveform
          mode="static"
          active={status === 'playing'}
          audioElement={audioElement}
          height={isCompact ? 32 : isLarge ? 76 : 72}
          barWidth={4}
          barGap={3.5}
          barColor={waveformColor ?? 'var(--activity-ai-ink)'}
          className="min-w-0 w-full flex-1"
        />
        {baseProgressElement}
      </div>
    ) : (
      baseProgressElement
    );

  if (!useCustomElements) {
    return (
      <div className="flex w-full min-w-0 items-center gap-2.5">
        <button
          type="button"
          disabled={isPlaybackBlocked}
          aria-label={playAriaLabel}
          title={playAriaLabel}
          onClick={onFallbackTogglePlay}
          className={cn(
            'iserve-audio-play-btn focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
            playButtonSize,
          )}
        >
          {status === 'playing' ? (
            <Pause
              className={cn(iconSizeClass, 'fill-current')}
              aria-hidden="true"
            />
          ) : (
            <Play
              className={cn(iconSizeClass, 'translate-x-[0.5px] fill-current')}
              aria-hidden="true"
            />
          )}
        </button>
        {progressElement}
        {timeBlock}
      </div>
    );
  }

  if (visual === 'waveform' && !isCompact) {
    return (
      <div
        className="iserve-audio-waveform-shell"
        style={
          waveformColor
            ? ({
                '--media-range-bar-color': waveformColor,
                '--media-range-thumb-background': waveformColor,
              } as React.CSSProperties)
            : undefined
        }
      >
        <div className="flex w-full min-w-0 items-center">
          {progressElement}
        </div>

        <MediaControlBar className="iserve-audio-control-bar--waveform">
          <div className="flex items-center justify-start">{timeBlock}</div>

          <div className="flex items-center justify-center">
            <MediaPlayButton
              aria-label={playAriaLabel}
              title={playAriaLabel}
              noTooltip
              disabled={isPlaybackBlocked || undefined}
              className="iserve-audio-play-btn size-11"
              style={
                waveformColor
                  ? {
                      backgroundColor: waveformColor,
                      color: 'var(--background)',
                    }
                  : undefined
              }
            >
              <PlayPauseButtonContent status={status} iconSizeClass="size-5" />
            </MediaPlayButton>
          </div>

          <div className="flex items-center justify-end">
            {allowVolumeControl ? (
              <div className="flex shrink-0 items-center gap-1">
                <MediaMuteButton
                  aria-label={copy.mute}
                  title={copy.mute}
                  noTooltip
                  disabled={disabled || undefined}
                  className="iserve-audio-icon-btn iserve-audio-mute-btn size-10"
                >
                  <span slot="high" className="inline-flex" aria-hidden="true">
                    <Volume2 className="size-4" />
                  </span>
                  <span
                    slot="medium"
                    className="inline-flex"
                    aria-hidden="true"
                  >
                    <Volume2 className="size-4" />
                  </span>
                  <span slot="low" className="inline-flex" aria-hidden="true">
                    <Volume2 className="size-4" />
                  </span>
                  <span slot="off" className="inline-flex" aria-hidden="true">
                    <VolumeX className="size-4" />
                  </span>
                </MediaMuteButton>
                {volumeSupported ? (
                  <MediaVolumeRange
                    aria-label={copy.volume}
                    aria-disabled={disabled || undefined}
                    tabIndex={disabled ? -1 : undefined}
                    className={cn(
                      'iserve-audio-volume-range hidden sm:inline-flex',
                      disabled && 'pointer-events-none opacity-45',
                    )}
                  />
                ) : null}
              </div>
            ) : null}
          </div>
        </MediaControlBar>
      </div>
    );
  }

  if (isLarge) {
    return (
      <div className="flex w-full min-w-0 flex-col gap-3">
        <div className="flex w-full min-w-0 flex-col gap-1.5">
          <div className="flex w-full min-w-0 items-center py-0.5">
            {progressElement}
          </div>
          <div className="flex items-center justify-between gap-2 text-xs font-medium tabular-nums text-muted-foreground">
            <MediaTimeDisplay noToggle className="iserve-audio-time-display" />
            <span
              aria-label={duration === null ? copy.unknownDuration : undefined}
            >
              {formattedDuration}
            </span>
          </div>
        </div>

        <MediaControlBar className="iserve-audio-control-bar flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <MediaPlayButton
              aria-label={playAriaLabel}
              title={playAriaLabel}
              noTooltip
              disabled={isPlaybackBlocked || undefined}
              className={cn('iserve-audio-play-btn', playButtonSize)}
            >
              <PlayPauseButtonContent
                status={status}
                iconSizeClass={iconSizeClass}
              />
            </MediaPlayButton>

            {allowSeeking && allowReplayAfterEnded ? (
              <button
                type="button"
                disabled={disabled}
                aria-label={copy.replay}
                title={copy.replay}
                onClick={onRestart}
                className="iserve-audio-icon-btn size-11 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                <RotateCcw className="size-4" aria-hidden="true" />
              </button>
            ) : null}
          </div>

          <div className="flex items-center gap-1.5">
            {allowPlaybackRate ? (
              <MediaPlaybackRateButton
                aria-label={copy.playbackRate}
                title={copy.playbackRate}
                noTooltip
                rates={PLAYBACK_RATES}
                disabled={disabled || undefined}
                className="iserve-audio-rate-btn"
              />
            ) : null}

            {allowVolumeControl ? (
              <div className="flex items-center gap-1.5">
                <MediaMuteButton
                  aria-label={copy.mute}
                  title={copy.mute}
                  noTooltip
                  disabled={disabled || undefined}
                  className="iserve-audio-icon-btn iserve-audio-mute-btn size-11"
                >
                  <span slot="high" className="inline-flex" aria-hidden="true">
                    <Volume2 className="size-4" />
                  </span>
                  <span
                    slot="medium"
                    className="inline-flex"
                    aria-hidden="true"
                  >
                    <Volume2 className="size-4" />
                  </span>
                  <span slot="low" className="inline-flex" aria-hidden="true">
                    <Volume2 className="size-4" />
                  </span>
                  <span slot="off" className="inline-flex" aria-hidden="true">
                    <VolumeX className="size-4" />
                  </span>
                </MediaMuteButton>
                {volumeSupported ? (
                  <MediaVolumeRange
                    aria-label={copy.volume}
                    aria-disabled={disabled || undefined}
                    tabIndex={disabled ? -1 : undefined}
                    className={cn(
                      'iserve-audio-volume-range hidden sm:inline-flex',
                      disabled && 'pointer-events-none opacity-45',
                    )}
                  />
                ) : null}
              </div>
            ) : null}
          </div>
        </MediaControlBar>
      </div>
    );
  }

  return (
    <MediaControlBar
      className={cn(
        'iserve-audio-control-bar items-center',
        isCompact
          ? 'flex-nowrap gap-2'
          : 'flex-wrap gap-2 sm:flex-nowrap sm:gap-2.5',
      )}
    >
      <MediaPlayButton
        aria-label={playAriaLabel}
        title={playAriaLabel}
        noTooltip
        disabled={isPlaybackBlocked || undefined}
        className={cn('iserve-audio-play-btn', playButtonSize)}
      >
        <PlayPauseButtonContent status={status} iconSizeClass={iconSizeClass} />
      </MediaPlayButton>

      {progressElement}

      {timeBlock}

      {!isCompact && allowPlaybackRate ? (
        <MediaPlaybackRateButton
          aria-label={copy.playbackRate}
          title={copy.playbackRate}
          noTooltip
          rates={PLAYBACK_RATES}
          disabled={disabled || undefined}
          className="iserve-audio-rate-btn"
        />
      ) : null}

      {!isCompact && allowVolumeControl ? (
        <div className="flex shrink-0 items-center gap-1">
          <MediaMuteButton
            aria-label={copy.mute}
            title={copy.mute}
            noTooltip
            disabled={disabled || undefined}
            className="iserve-audio-icon-btn iserve-audio-mute-btn size-10"
          >
            <span slot="high" className="inline-flex" aria-hidden="true">
              <Volume2 className="size-4" />
            </span>
            <span slot="medium" className="inline-flex" aria-hidden="true">
              <Volume2 className="size-4" />
            </span>
            <span slot="low" className="inline-flex" aria-hidden="true">
              <Volume2 className="size-4" />
            </span>
            <span slot="off" className="inline-flex" aria-hidden="true">
              <VolumeX className="size-4" />
            </span>
          </MediaMuteButton>
          {volumeSupported ? (
            <MediaVolumeRange
              aria-label={copy.volume}
              aria-disabled={disabled || undefined}
              tabIndex={disabled ? -1 : undefined}
              className={cn(
                'iserve-audio-volume-range hidden md:inline-flex',
                disabled && 'pointer-events-none opacity-45',
              )}
            />
          ) : null}
        </div>
      ) : null}
    </MediaControlBar>
  );
}
