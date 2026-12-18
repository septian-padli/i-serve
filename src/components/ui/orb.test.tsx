import { describe, expect, test } from 'bun:test';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  normalizeOrbAgentState,
  resolveOrbAutoVolumes,
  resolveOrbTargetVolumes,
} from './orb-state';

describe('ElevenLabs UI Orb', () => {
  test('ships local perlin noise texture and uses official ElevenLabs Three.js Orb', () => {
    expect(
      existsSync(
        resolve(process.cwd(), 'public/assets/images/perlin-noise.png'),
      ),
    ).toBe(true);

    const source = readFileSync(
      resolve(process.cwd(), 'src/components/ui/orb.tsx'),
      'utf8',
    );
    expect(source).toContain("from '@react-three/drei'");
    expect(source).toContain("from '@react-three/fiber'");
    expect(source).toContain("from 'three'");
    expect(source).toContain('/assets/images/perlin-noise.png');
    expect(source).toContain('shaderMaterial');
    expect(source).toContain('data-appearance="dark"');
    expect(source).toContain('OrbErrorBoundary');
  });

  test('is dynamically imported solely inside ConversationLiveView so other student routes stay clean', () => {
    const liveViewSource = readFileSync(
      resolve(process.cwd(), 'src/features/student/conversation-live-view.tsx'),
      'utf8',
    );
    expect(liveViewSource).toContain("import('@/components/ui/orb')");
    expect(liveViewSource).toContain('ssr: false');
  });

  test('normalizes idle, listening, talking, and thinking agent states safely', () => {
    expect(normalizeOrbAgentState()).toBe('idle');
    expect(normalizeOrbAgentState(null)).toBe('idle');
    expect(normalizeOrbAgentState('idle')).toBe('idle');
    expect(normalizeOrbAgentState('listening')).toBe('listening');
    expect(normalizeOrbAgentState('talking')).toBe('talking');
    expect(normalizeOrbAgentState('thinking')).toBe('thinking');
    expect(normalizeOrbAgentState('unknown' as never)).toBe('idle');

    const source = readFileSync(
      resolve(process.cwd(), 'src/components/ui/orb.tsx'),
      'utf8',
    );
    expect(source).toContain('normalizeOrbAgentState(agentState)');
    expect(source).toContain('data-orb-agent-state={normalizedState}');
  });

  test('resolves bounded auto and manual volumes with per-channel fallback', () => {
    for (const state of ['idle', 'listening', 'talking', 'thinking'] as const) {
      const v = resolveOrbAutoVolumes(state, 1.25);
      expect(v.input).toBeGreaterThanOrEqual(0);
      expect(v.input).toBeLessThanOrEqual(1);
      expect(v.output).toBeGreaterThanOrEqual(0);
      expect(v.output).toBeLessThanOrEqual(1);
    }

    const nanTime = resolveOrbAutoVolumes('talking', Number.NaN);
    expect(Number.isFinite(nanTime.input)).toBe(true);
    expect(Number.isFinite(nanTime.output)).toBe(true);

    // Manual mode clamps invalid or out-of-range numbers and respects explicit 0.
    const clamped = resolveOrbTargetVolumes({
      state: 'listening',
      timeSeconds: 1,
      volumeMode: 'manual',
      manualInput: 1.8,
      manualOutput: Number.NaN,
    });
    expect(clamped.input).toBe(1);
    expect(clamped.output).toBe(0);

    const muted = resolveOrbTargetVolumes({
      state: 'listening',
      timeSeconds: 1,
      volumeMode: 'manual',
      manualInput: 0,
      manualOutput: undefined,
    });
    expect(muted.input).toBe(0);
    expect(muted.output).toBe(0.45);

    // Undefined channels fall back to the state's auto animation curve.
    const talkingAutoFallback = resolveOrbTargetVolumes({
      state: 'talking',
      timeSeconds: 0.4,
      volumeMode: 'manual',
      manualInput: undefined,
      manualOutput: undefined,
    });
    expect(talkingAutoFallback).toEqual(resolveOrbAutoVolumes('talking', 0.4));
  });
});
