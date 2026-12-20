'use client';

import * as React from 'react';
import { useAudioPlayerCoordinator } from './audio-player-provider';
import type { AudioPlayerStatus } from './audio-player.types';

let cachedVolumeSupport: boolean | null = null;

function subscribeNoop() {
  return () => {};
}

function getServerVolumeSupport(): boolean {
  return true;
}

/**
 * Feature-detects whether the browser allows programmatic HTMLMediaElement volume
 * adjustment (false on iOS/iPadOS Safari where hardware buttons control volume).
 */
export function supportsProgrammaticVolume(): boolean {
  if (typeof document === 'undefined') return true;
  if (cachedVolumeSupport !== null) return cachedVolumeSupport;
  try {
    const probe = document.createElement('audio');
    const initial = probe.volume;
    const target = initial === 0.5 ? 0.4 : 0.5;
    probe.volume = target;
    cachedVolumeSupport = Math.abs(probe.volume - target) < 0.05;
  } catch {
    cachedVolumeSupport = false;
  }
  return cachedVolumeSupport;
}

export function formatAudioTime(seconds: number | null | undefined): string {
  if (
    seconds === null ||
    seconds === undefined ||
    !Number.isFinite(seconds) ||
    seconds < 0
  ) {
    return '--:--';
  }
  if (seconds > 0 && seconds < 1) {
    return '0:01';
  }
  const totalSeconds = Math.floor(seconds);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const secs = totalSeconds % 60;
  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${minutes}:${String(secs).padStart(2, '0')}`;
}

export interface UseAudioPlayerOptions {
  src: string;
  disabled?: boolean;
  allowSeeking: boolean;
  allowPlaybackRate: boolean;
  allowReplayAfterEnded: boolean;
  playbackGrantKey?: string | number;
  playbackScope: string;
  forwardedRef?: React.Ref<HTMLAudioElement | null>;
  onPlay?: () => void;
  onPause?: () => void;
  onEnded?: () => void;
  onError?: (error: MediaError | null) => void;
}

export interface UseAudioPlayerResult {
  normalizedSrc: string;
  audioElementRef: React.RefObject<HTMLAudioElement | null>;
  progressBarRef: React.RefObject<HTMLDivElement | null>;
  setAudioElement: (node: HTMLAudioElement | null) => void;
  status: AudioPlayerStatus;
  duration: number | null;
  error: MediaError | null;
  hasEndedForGrant: boolean;
  isPlaybackBlocked: boolean;
  volumeSupported: boolean;
  requestTogglePlay: () => Promise<void>;
  requestRestart: () => Promise<void>;
  resolveErrorCode: () => number | null;
}

interface MediaLifecycleState {
  grantIdentity: string;
  status: AudioPlayerStatus;
  duration: number | null;
  error: MediaError | null;
  hasEndedForGrant: boolean;
}

function assignRef<T>(ref: React.Ref<T> | undefined, value: T) {
  if (!ref) return;
  if (typeof ref === 'function') {
    ref(value);
  } else {
    (ref as React.MutableRefObject<T>).current = value;
  }
}

export function useAudioPlayer({
  src,
  disabled = false,
  allowSeeking,
  allowPlaybackRate,
  allowReplayAfterEnded,
  playbackGrantKey,
  playbackScope,
  forwardedRef,
  onPlay,
  onPause,
  onEnded,
  onError,
}: UseAudioPlayerOptions): UseAudioPlayerResult {
  const playerId = React.useId();
  const coordinator = useAudioPlayerCoordinator();
  const normalizedSrc = src.trim();
  const grantIdentity = `${normalizedSrc}::${playbackGrantKey ?? ''}`;

  const audioElementRef = React.useRef<HTMLAudioElement | null>(null);
  const progressBarRef = React.useRef<HTMLDivElement | null>(null);

  const [mediaState, setMediaState] = React.useState<MediaLifecycleState>(
    () => ({
      grantIdentity,
      status: normalizedSrc ? 'idle' : 'error',
      duration: null,
      error: null,
      hasEndedForGrant: false,
    }),
  );

  const activeState: MediaLifecycleState =
    mediaState.grantIdentity === grantIdentity
      ? mediaState
      : {
          grantIdentity,
          status: normalizedSrc ? 'idle' : 'error',
          duration: null,
          error: null,
          hasEndedForGrant: false,
        };

  const volumeSupported = React.useSyncExternalStore(
    subscribeNoop,
    supportsProgrammaticVolume,
    getServerVolumeSupport,
  );

  const lastAllowedTimeRef = React.useRef(0);
  const hasEndedRef = React.useRef(false);
  const allowSeekingRef = React.useRef(allowSeeking);
  const allowPlaybackRateRef = React.useRef(allowPlaybackRate);
  const allowReplayRef = React.useRef(allowReplayAfterEnded);
  const disabledRef = React.useRef(disabled);
  const callbacksRef = React.useRef({ onPlay, onPause, onEnded, onError });

  React.useEffect(() => {
    allowSeekingRef.current = allowSeeking;
    allowPlaybackRateRef.current = allowPlaybackRate;
    allowReplayRef.current = allowReplayAfterEnded;
    disabledRef.current = disabled;
    callbacksRef.current = { onPlay, onPause, onEnded, onError };
  }, [
    allowSeeking,
    allowPlaybackRate,
    allowReplayAfterEnded,
    disabled,
    onPlay,
    onPause,
    onEnded,
    onError,
  ]);

  const syncReadOnlyProgress = React.useCallback(
    (element: HTMLAudioElement) => {
      const bar = progressBarRef.current;
      if (!bar) return;
      const total = element.duration;
      const ratio =
        Number.isFinite(total) && total > 0
          ? Math.min(1, Math.max(0, element.currentTime / total))
          : 0;
      bar.style.setProperty('--iserve-audio-progress', `${ratio * 100}%`);
    },
    [],
  );

  const setAudioElement = React.useCallback(
    (node: HTMLAudioElement | null) => {
      audioElementRef.current = node;
      assignRef(forwardedRef, node);
    },
    [forwardedRef],
  );

  // Reset mutable playback guards when source or grant key changes.
  // Never call element.pause() here so parent-triggered autoplay on new grant
  // executes unimpeded within the same commit.
  React.useEffect(() => {
    hasEndedRef.current = false;
    lastAllowedTimeRef.current = 0;
    const element = audioElementRef.current;
    if (element) {
      syncReadOnlyProgress(element);
    }
  }, [grantIdentity, syncReadOnlyProgress]);

  // Register with the single-active-playback coordinator and clean up on unmount.
  React.useEffect(() => {
    const unregister = coordinator.register({
      id: playerId,
      scope: playbackScope,
      pause: () => {
        const element = audioElementRef.current;
        if (element && !element.paused) {
          element.pause();
        }
      },
    });
    return () => {
      unregister();
    };
  }, [coordinator, playerId, playbackScope]);

  // Pause immediately when disabled becomes true.
  React.useEffect(() => {
    if (disabled) {
      const element = audioElementRef.current;
      if (element && !element.paused) {
        element.pause();
      }
    }
  }, [disabled]);

  // Release audio on unmount. Defer past React Strict Mode's simulated
  // unmount/remount so replay setup keeps the same media element alive.
  const mountedRef = React.useRef(false);
  React.useEffect(() => {
    mountedRef.current = true;
    const element = audioElementRef.current;
    return () => {
      mountedRef.current = false;
      queueMicrotask(() => {
        if (mountedRef.current || !element) return;
        if (!element.paused) element.pause();
        element.removeAttribute('src');
        try {
          element.load();
        } catch {
          // Detached or unsupported media elements need no reload.
        }
      });
    };
  }, []);

  // Enforce playback rate invariant when speed control is restricted.
  React.useEffect(() => {
    const element = audioElementRef.current;
    if (!element || allowPlaybackRate) return;
    if (element.playbackRate !== 1) element.playbackRate = 1;
    if (element.defaultPlaybackRate !== 1) element.defaultPlaybackRate = 1;
  }, [allowPlaybackRate, normalizedSrc]);

  React.useEffect(() => {
    const element = audioElementRef.current;
    if (!element) return;

    const readValidDuration = () => {
      const raw = element.duration;
      return Number.isFinite(raw) && raw > 0 ? raw : null;
    };

    const updateState = (
      updater: (prev: MediaLifecycleState) => Partial<MediaLifecycleState>,
    ) => {
      setMediaState((prev) => {
        const base: MediaLifecycleState =
          prev.grantIdentity === grantIdentity
            ? prev
            : {
                grantIdentity,
                status: normalizedSrc ? 'idle' : 'error',
                duration: null,
                error: null,
                hasEndedForGrant: false,
              };
        return { ...base, ...updater(base), grantIdentity };
      });
    };

    const handleLoadStart = () => {
      if (!normalizedSrc) return;
      // Browsers with preload="none" can emit loadstart without fetching bytes;
      // avoid showing a spinner until playback or network loading actually starts.
      if (
        element.preload === 'none' &&
        element.paused &&
        element.networkState !== 2
      ) {
        return;
      }
      updateState((prev) => ({
        error: null,
        status: prev.status === 'playing' ? 'playing' : 'loading',
      }));
    };

    const handleLoadedMetadata = () => {
      const nextDuration = readValidDuration();
      updateState((prev) => ({
        duration: nextDuration,
        status:
          prev.status === 'playing' || prev.status === 'buffering'
            ? prev.status
            : 'ready',
      }));
      syncReadOnlyProgress(element);
    };

    const handleDurationChange = () => {
      const nextDuration = readValidDuration();
      updateState(() => ({ duration: nextDuration }));
      syncReadOnlyProgress(element);
    };

    const handleCanPlay = () => {
      const nextDuration = readValidDuration();
      updateState((prev) => ({
        duration: nextDuration,
        status:
          prev.status === 'playing'
            ? 'playing'
            : prev.status === 'ended'
              ? 'ended'
              : 'ready',
      }));
    };

    const handleWaiting = () => {
      if (!element.paused) {
        updateState(() => ({ status: 'buffering' }));
      }
    };

    const handlePlay = () => {
      if (
        disabledRef.current ||
        (!allowReplayRef.current && hasEndedRef.current)
      ) {
        element.pause();
        return;
      }
      if (!allowPlaybackRateRef.current && element.playbackRate !== 1) {
        element.playbackRate = 1;
      }
      coordinator.notifyPlay(playerId, playbackScope);
      updateState(() => ({ error: null, status: 'playing' }));
      callbacksRef.current.onPlay?.();
    };

    const handlePlaying = () => {
      if (
        disabledRef.current ||
        (!allowReplayRef.current && hasEndedRef.current)
      ) {
        element.pause();
        return;
      }
      updateState(() => ({ status: 'playing' }));
    };

    const handlePause = () => {
      if (element.ended) return;
      updateState((prev) => ({
        status:
          prev.status === 'error' || prev.status === 'ended'
            ? prev.status
            : 'paused',
      }));
      callbacksRef.current.onPause?.();
    };

    const handleEnded = () => {
      hasEndedRef.current = true;
      lastAllowedTimeRef.current = Number.isFinite(element.duration)
        ? element.duration
        : element.currentTime;
      updateState(() => ({ hasEndedForGrant: true, status: 'ended' }));
      syncReadOnlyProgress(element);
      callbacksRef.current.onEnded?.();
    };

    const handleTimeUpdate = () => {
      if (!element.seeking) {
        lastAllowedTimeRef.current = element.currentTime;
      }
      syncReadOnlyProgress(element);
    };

    const handleSeeking = () => {
      if (!allowSeekingRef.current) {
        // Snap back if a keyboard shortcut, script, or browser UI attempted a seek.
        if (Math.abs(element.currentTime - lastAllowedTimeRef.current) > 0.25) {
          element.currentTime = lastAllowedTimeRef.current;
        }
      }
    };

    const handleRateChange = () => {
      if (!allowPlaybackRateRef.current && element.playbackRate !== 1) {
        element.playbackRate = 1;
        element.defaultPlaybackRate = 1;
      }
    };

    const handleError = () => {
      const mediaError = element.error ?? null;
      updateState(() => ({ error: mediaError, status: 'error' }));
      callbacksRef.current.onError?.(mediaError);
    };

    element.addEventListener('loadstart', handleLoadStart);
    element.addEventListener('loadedmetadata', handleLoadedMetadata);
    element.addEventListener('durationchange', handleDurationChange);
    element.addEventListener('canplay', handleCanPlay);
    element.addEventListener('waiting', handleWaiting);
    element.addEventListener('play', handlePlay);
    element.addEventListener('playing', handlePlaying);
    element.addEventListener('pause', handlePause);
    element.addEventListener('ended', handleEnded);
    element.addEventListener('timeupdate', handleTimeUpdate);
    element.addEventListener('seeking', handleSeeking);
    element.addEventListener('ratechange', handleRateChange);
    element.addEventListener('error', handleError);

    return () => {
      element.removeEventListener('loadstart', handleLoadStart);
      element.removeEventListener('loadedmetadata', handleLoadedMetadata);
      element.removeEventListener('durationchange', handleDurationChange);
      element.removeEventListener('canplay', handleCanPlay);
      element.removeEventListener('waiting', handleWaiting);
      element.removeEventListener('play', handlePlay);
      element.removeEventListener('playing', handlePlaying);
      element.removeEventListener('pause', handlePause);
      element.removeEventListener('ended', handleEnded);
      element.removeEventListener('timeupdate', handleTimeUpdate);
      element.removeEventListener('seeking', handleSeeking);
      element.removeEventListener('ratechange', handleRateChange);
      element.removeEventListener('error', handleError);
    };
  }, [
    coordinator,
    grantIdentity,
    normalizedSrc,
    playbackScope,
    playerId,
    syncReadOnlyProgress,
  ]);

  const isPlaybackBlocked =
    disabled ||
    !normalizedSrc ||
    (!allowReplayAfterEnded && activeState.hasEndedForGrant);

  const requestTogglePlay = React.useCallback(async () => {
    const element = audioElementRef.current;
    if (!element || isPlaybackBlocked) return;
    if (!element.paused) {
      element.pause();
      return;
    }
    try {
      await element.play();
    } catch {
      if (element.error) {
        setMediaState((prev) => ({
          ...prev,
          grantIdentity,
          error: element.error,
          status: 'error',
        }));
      } else {
        setMediaState((prev) => ({
          ...prev,
          grantIdentity,
          status: prev.status === 'ended' ? 'ended' : 'paused',
        }));
      }
    }
  }, [grantIdentity, isPlaybackBlocked]);

  const requestRestart = React.useCallback(async () => {
    const element = audioElementRef.current;
    if (
      !element ||
      disabled ||
      !normalizedSrc ||
      !allowSeeking ||
      !allowReplayAfterEnded
    ) {
      return;
    }
    element.currentTime = 0;
    lastAllowedTimeRef.current = 0;
    syncReadOnlyProgress(element);
    try {
      await element.play();
    } catch {
      setMediaState((prev) => ({
        ...prev,
        grantIdentity,
        status: 'paused',
      }));
    }
  }, [
    allowReplayAfterEnded,
    allowSeeking,
    disabled,
    grantIdentity,
    normalizedSrc,
    syncReadOnlyProgress,
  ]);

  const resolveErrorCode = React.useCallback(
    () => activeState.error?.code ?? null,
    [activeState.error],
  );

  return {
    normalizedSrc,
    audioElementRef,
    progressBarRef,
    setAudioElement,
    status: activeState.status,
    duration: activeState.duration,
    error: activeState.error,
    hasEndedForGrant: activeState.hasEndedForGrant,
    isPlaybackBlocked,
    volumeSupported,
    requestTogglePlay,
    requestRestart,
    resolveErrorCode,
  };
}
