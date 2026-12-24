import type * as React from 'react';
import type { UiLocale } from '@/lib/ui/types';

export type AudioPlayerType = 'compact' | 'standard' | 'large';

export type AudioPlayerStatus =
  | 'idle'
  | 'loading'
  | 'ready'
  | 'playing'
  | 'paused'
  | 'buffering'
  | 'ended'
  | 'error';

export interface AudioPlayerProps {
  /** Audio source URL (persistent asset, signed route, or caller-owned Blob URL). */
  src: string;
  /** Visual presentation variant. Does not alter learning rules or authorization. */
  type?: AudioPlayerType;
  /** Optional progress track presentation. Defaults to `'bar'`. */
  visual?: 'bar' | 'waveform';
  /** Optional CSS color used for waveform bars when `visual="waveform"`. */
  waveformColor?: string;
  className?: string;
  /** Optional accessible/visible label describing the audio item. */
  label?: string;
  /**
   * Controls whether `label` is rendered visibly inside the player header.
   * Defaults to true for standard/large when `label` is provided, false for compact.
   * Set false when a parent heading already renders the visible label.
   */
  showLabel?: boolean;
  /** UI language for labels, tooltips, and error states. */
  locale?: UiLocale;
  /** Disables all playback interaction and pauses active playback. */
  disabled?: boolean;
  /** Native HTML5 audio preload hint (defaults to 'none' for compact, 'metadata' otherwise). */
  preload?: 'none' | 'metadata' | 'auto';

  /** Enables timeline scrubbing/seeking. Set false to enforce listening restrictions. */
  allowSeeking?: boolean;
  /** Enables playback rate cycling. Defaults to false for compact/standard, true for large. */
  allowPlaybackRate?: boolean;
  /** Enables mute/volume controls where supported by the browser. */
  allowVolumeControl?: boolean;
  /**
   * Controls whether playback may restart from the player after reaching `ended`.
   * Set false for server-gated replay-limited prompts so replays require a fresh grant.
   */
  allowReplayAfterEnded?: boolean;
  /**
   * Opaque grant token (e.g. `slot.playedCount`) used to unlock a restricted player
   * when a new server playback grant is issued even if the URL string repeats.
   */
  playbackGrantKey?: string | number;
  /**
   * Scope key for single-active-playback coordination. Players sharing the same scope
   * pause competing instances when playback starts.
   */
  playbackScope?: string;
  /** Optional ref forwarded to the underlying `<audio>` element. */
  audioRef?: React.Ref<HTMLAudioElement | null>;

  onPlay?: () => void;
  onPause?: () => void;
  onEnded?: () => void;
  onError?: (error: MediaError | null) => void;
}
