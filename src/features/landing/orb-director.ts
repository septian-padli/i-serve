export type OrbVoiceState =
  'idle' | 'listening' | 'processing' | 'speaking' | 'transition';

export interface QualityProfile {
  readonly maxDpr: number;
  readonly coreSegments: number;
  readonly particleCount: number;
  readonly echoSegments: number;
}

/**
 * Per-orb rendering state. One director instance owns one section-local orb;
 * nothing here tracks page scroll, viewport position or pointer input.
 */
export interface OrbDirectorState {
  /** Environment mix: 0 = light paper, 1 = night. Both orb sections are dark. */
  darkMix: number;
  /** Opacity/intensity factor for the orb visual. */
  focusDim: number;
  /** Voice state from the section's own controls, or idle. */
  voiceState: OrbVoiceState;
  /** Container-local pointer position (-1..1); zero for ambient orbs. */
  pointerX: number;
  pointerY: number;
  /** Damped pointer influence (0..1); zero when the cursor leaves. */
  pointerStrength: number;
  /** Increments on each click so the renderer can start a bounded ripple. */
  clickSerial: number;
  /** True when the user pauses motion, the orb is offscreen, or the tab hides. */
  isPaused: boolean;
}

export function createOrbDirector(
  overrides: Partial<OrbDirectorState> = {},
): OrbDirectorState {
  return {
    darkMix: 0,
    focusDim: 1,
    voiceState: 'idle',
    pointerX: 0,
    pointerY: 0,
    pointerStrength: 0,
    clickSerial: 0,
    isPaused: false,
    ...overrides,
  };
}

export interface DeviceHints {
  readonly hardwareConcurrency?: number;
  /** Approximate RAM in GB; Chromium only. */
  readonly deviceMemory?: number;
}

export function resolveQualityProfile(
  viewportWidth: number,
  device: DeviceHints = typeof navigator === 'undefined' ? {} : navigator,
): QualityProfile {
  // A wide screen says nothing about the hardware behind it. These hints do not
  // measure the GPU, but 4 cores or 4 GB and below gets the lightest profile.
  const lowEnd =
    (device.hardwareConcurrency || Infinity) <= 4 ||
    (device.deviceMemory || Infinity) <= 4;
  if (lowEnd || viewportWidth < 640) {
    return {
      maxDpr: 1.15,
      coreSegments: 36,
      particleCount: 140,
      echoSegments: 80,
    };
  }
  if (viewportWidth < 1024) {
    return {
      maxDpr: 1.3,
      coreSegments: 46,
      particleCount: 280,
      echoSegments: 110,
    };
  }
  return {
    maxDpr: 1.5,
    coreSegments: 80,
    particleCount: 520,
    echoSegments: 150,
  };
}

export const VOICE_STATE_WEIGHTS: Record<
  OrbVoiceState,
  readonly [number, number, number, number, number]
> = {
  idle: [1, 0, 0, 0, 0],
  listening: [0, 1, 0, 0, 0],
  processing: [0, 0, 1, 0, 0],
  speaking: [0, 0, 0, 1, 0],
  transition: [0, 0, 0, 0, 1],
};
