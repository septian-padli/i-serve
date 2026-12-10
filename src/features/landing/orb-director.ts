export type OrbVoiceState =
  'idle' | 'listening' | 'processing' | 'speaking' | 'transition';

export interface QualityProfile {
  readonly isMobile: boolean;
  readonly maxDpr: number;
  readonly coreSegments: number;
  readonly particleCount: number;
  readonly echoSegments: number;
}

export interface OrbDirectorState {
  /** Normalized full-page scroll progress (0..1) updated by ScrollTrigger. */
  scrollProgress: number;
  /** Active narrative scene index (0..7) mapped from scroll position. */
  sceneIndex: number;
  /** Smooth 0 (light paper) to 1 (night) environment mix. */
  darkMix: number;
  /** Target spatial anchor X in camera space. */
  targetX: number;
  /** Target spatial anchor Y in camera space. */
  targetY: number;
  /** Target scale multiplier driven by scroll narrative. */
  targetScale: number;
  /** Target camera Z depth for zoom-in / pull-back moments. */
  targetCameraZ: number;
  /** Opacity/intensity factor (1.0 = focal centerpiece, 0.2 = ambient). */
  focusDim: number;
  /** Current voice state from either scroll chapter or interactive preview. */
  voiceState: OrbVoiceState;
  /** Explicit override from the landing's interactive state controls. */
  overrideVoiceState: OrbVoiceState | null;
  /** Normalized pointer offset (-1..1). */
  pointerX: number;
  pointerY: number;
  /** True when the user pauses nonessential motion or the tab is hidden. */
  isPaused: boolean;
}

export function createOrbDirector(): OrbDirectorState {
  return {
    scrollProgress: 0,
    sceneIndex: 0,
    darkMix: 0,
    targetX: 1.9,
    targetY: 0.12,
    targetScale: 0.86,
    targetCameraZ: 5.4,
    focusDim: 1,
    voiceState: 'idle',
    overrideVoiceState: null,
    pointerX: 0,
    pointerY: 0,
    isPaused: false,
  };
}

export function resolveQualityProfile(viewportWidth: number): QualityProfile {
  if (viewportWidth < 640) {
    return {
      isMobile: true,
      maxDpr: 1.15,
      coreSegments: 36,
      particleCount: 140,
      echoSegments: 80,
    };
  }
  if (viewportWidth < 1024) {
    return {
      isMobile: false,
      maxDpr: 1.3,
      coreSegments: 46,
      particleCount: 280,
      echoSegments: 110,
    };
  }
  return {
    isMobile: false,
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
