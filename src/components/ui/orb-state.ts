export type AgentState = null | 'idle' | 'thinking' | 'listening' | 'talking';

export type NormalizedOrbAgentState =
  'idle' | 'thinking' | 'listening' | 'talking';

export function clampOrbVolume(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.min(1, Math.max(0, n));
}

/** Normalizes optional or legacy null agent states into a concrete state name. */
export function normalizeOrbAgentState(
  agentState?: AgentState,
): NormalizedOrbAgentState {
  if (
    agentState === 'thinking' ||
    agentState === 'listening' ||
    agentState === 'talking'
  ) {
    return agentState;
  }
  return 'idle';
}

/** Computes procedural fallback input/output volumes for each orb state. */
export function resolveOrbAutoVolumes(
  state: NormalizedOrbAgentState,
  timeSeconds: number,
): { input: number; output: number } {
  const t = Number.isFinite(timeSeconds) ? timeSeconds * 2 : 0;
  if (state === 'idle') {
    return { input: 0, output: 0.3 };
  }
  if (state === 'listening') {
    return {
      input: clampOrbVolume(0.55 + Math.sin(t * 3.2) * 0.35),
      output: 0.45,
    };
  }
  if (state === 'talking') {
    return {
      input: clampOrbVolume(0.65 + Math.sin(t * 4.8) * 0.22),
      output: clampOrbVolume(0.75 + Math.sin(t * 3.6) * 0.22),
    };
  }
  const base = 0.38 + 0.07 * Math.sin(t * 0.7);
  const wander = 0.05 * Math.sin(t * 2.1) * Math.sin(t * 0.37 + 1.2);
  return {
    input: clampOrbVolume(base + wander),
    output: clampOrbVolume(0.48 + 0.12 * Math.sin(t * 1.05 + 0.6)),
  };
}

/** Resolves clamped target volumes, falling back per-channel to auto when undefined. */
export function resolveOrbTargetVolumes(options: {
  state: NormalizedOrbAgentState;
  timeSeconds: number;
  volumeMode: 'auto' | 'manual';
  manualInput?: number;
  manualOutput?: number;
}): { input: number; output: number } {
  const auto = resolveOrbAutoVolumes(options.state, options.timeSeconds);
  if (options.volumeMode !== 'manual') {
    return auto;
  }
  return {
    input:
      options.manualInput !== undefined
        ? clampOrbVolume(options.manualInput)
        : auto.input,
    output:
      options.manualOutput !== undefined
        ? clampOrbVolume(options.manualOutput)
        : auto.output,
  };
}
