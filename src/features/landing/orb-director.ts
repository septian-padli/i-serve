export type OrbVoiceState =
  'idle' | 'listening' | 'processing' | 'speaking' | 'transition';

export interface QualityProfile {
  readonly isMobile: boolean;
  readonly maxDpr: number;
  readonly sphereSegments: number;
  readonly particleCount: number;
  readonly haloSegments: number;
}

export interface OrbDirectorState {
  /** Normalized full-page scroll progress (0..1) updated by ScrollTrigger. */
  scrollProgress: number;
  /** Active scene index (0..7) mapped from scroll position. */
  sceneIndex: number;
  /** Smooth 0 (light) to 1 (dark) environment polarity mix. */
  darkMix: number;
  /** Target spatial anchor X in camera space. */
  targetX: number;
  /** Target spatial anchor Y in camera space. */
  targetY: number;
  /** Target scale multiplier driven by scroll narrative. */
  targetScale: number;
  /** Target camera Z depth for zoom-in / pull-back moments. */
  targetCameraZ: number;
  /** Opacity/intensity factor (1.0 = focal centerpiece, 0.35 = ambient). */
  focusDim: number;
  /** Current voice state from either scroll chapter or interactive preview. */
  voiceState: OrbVoiceState;
  /** Optional explicit override from Scene 03 interactive controls. */
  overrideVoiceState: OrbVoiceState | null;
  /** Normalized pointer offset (-1..1). */
  pointerX: number;
  pointerY: number;
  /** True when user pauses persistent nonessential motion or tab is hidden. */
  isPaused: boolean;
}

export function createOrbDirector(): OrbDirectorState {
  return {
    scrollProgress: 0,
    sceneIndex: 0,
    darkMix: 0,
    targetX: 1.95,
    targetY: 0.05,
    targetScale: 0.9,
    targetCameraZ: 5.5,
    focusDim: 1.0,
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
      maxDpr: 1.2,
      sphereSegments: 28,
      particleCount: 160,
      haloSegments: 48,
    };
  }
  if (viewportWidth < 1024) {
    return {
      isMobile: false,
      maxDpr: 1.35,
      sphereSegments: 36,
      particleCount: 300,
      haloSegments: 64,
    };
  }
  return {
    isMobile: false,
    maxDpr: 1.5,
    sphereSegments: 44,
    particleCount: 440,
    haloSegments: 80,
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
