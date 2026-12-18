'use client';

export type MicReadinessStatus =
  'idle' | 'checking' | 'ready' | 'prompt' | 'denied' | 'unsupported';

export interface MicReadinessResult {
  status: MicReadinessStatus;
  reason?: string;
}

function hasMediaCaptureSupport(): boolean {
  const hasGetUserMedia =
    typeof navigator !== 'undefined' &&
    typeof navigator.mediaDevices?.getUserMedia === 'function';
  const hasAudioContext =
    typeof AudioContext !== 'undefined' ||
    (typeof window !== 'undefined' && 'AudioContext' in window);
  return hasGetUserMedia && hasAudioContext;
}

export async function queryMicrophonePermission(): Promise<MicReadinessResult> {
  if (!hasMediaCaptureSupport()) {
    return {
      status: 'unsupported',
      reason:
        'Browser microphone capture is not supported in this environment.',
    };
  }

  if (typeof navigator.permissions?.query !== 'function') {
    return { status: 'prompt' };
  }

  try {
    const permission = await navigator.permissions.query({
      name: 'microphone' as PermissionName,
    });
    if (permission.state === 'granted') {
      return { status: 'ready' };
    }
    if (permission.state === 'denied') {
      return {
        status: 'denied',
        reason: 'Microphone permission has been blocked in browser settings.',
      };
    }
    return { status: 'prompt' };
  } catch {
    return { status: 'prompt' };
  }
}

export async function requestMicrophoneCheck(): Promise<MicReadinessResult> {
  if (!hasMediaCaptureSupport()) {
    return {
      status: 'unsupported',
      reason:
        'Browser microphone capture is not supported in this environment.',
    };
  }

  let stream: MediaStream | null = null;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    return { status: 'ready' };
  } catch (err) {
    const errorName = err instanceof Error ? err.name : '';
    const reason =
      err instanceof Error && err.message
        ? err.message
        : 'Microphone permission was denied or unavailable.';
    if (
      errorName === 'NotAllowedError' ||
      errorName === 'PermissionDeniedError'
    ) {
      return { status: 'denied', reason };
    }
    if (errorName === 'NotFoundError' || errorName === 'NotSupportedError') {
      return { status: 'unsupported', reason };
    }
    return { status: 'denied', reason };
  } finally {
    if (stream) {
      for (const track of stream.getTracks()) {
        track.stop();
      }
    }
  }
}
