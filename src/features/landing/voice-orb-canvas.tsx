'use client';

import * as React from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import {
  AdditiveBlending,
  BufferGeometry,
  Float32BufferAttribute,
  Group,
  MathUtils,
  Mesh,
  NormalBlending,
  ShaderMaterial,
  Vector2,
} from 'three';
import {
  VOICE_STATE_WEIGHTS,
  type OrbDirectorState,
  type QualityProfile,
} from './orb-director';
import {
  ORB_CORE_FRAGMENT_SHADER,
  ORB_CORE_VERTEX_SHADER,
  ORB_ECHO_FRAGMENT_SHADER,
  ORB_ECHO_VERTEX_SHADER,
  ORB_INNER_FRAGMENT_SHADER,
  ORB_INNER_VERTEX_SHADER,
  ORB_PARTICLE_FRAGMENT_SHADER,
  ORB_PARTICLE_VERTEX_SHADER,
} from './voice-orb-shaders';

interface VoiceOrbSceneProps {
  directorRef: React.RefObject<OrbDirectorState>;
  quality: QualityProfile;
  onReady: () => void;
}

/** Orbital shell distribution across three loose bands. */
function createParticleGeometry(count: number): BufferGeometry {
  const positions = new Float32Array(count * 3);
  const seeds = new Float32Array(count);
  const layers = new Float32Array(count);

  const goldenAngle = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < count; i += 1) {
    const t = (i + 0.5) / count;
    const y = 1 - 2 * t;
    const radiusAtY = Math.sqrt(Math.max(0, 1 - y * y));
    const theta = goldenAngle * i;

    const band = i % 3;
    const shell = 1.26 + band * 0.16 + ((i * 37) % 100) / 380;
    positions[i * 3] = Math.cos(theta) * radiusAtY * shell;
    positions[i * 3 + 1] = y * shell;
    positions[i * 3 + 2] = Math.sin(theta) * radiusAtY * shell;

    seeds[i] = ((i * 73) % 100) / 100;
    layers[i] = band / 2;
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('aSeed', new Float32BufferAttribute(seeds, 1));
  geometry.setAttribute('aLayer', new Float32BufferAttribute(layers, 1));
  return geometry;
}

function VoiceOrbRig({ directorRef, quality, onReady }: VoiceOrbSceneProps) {
  const groupRef = React.useRef<Group>(null);
  const coreMatRef = React.useRef<ShaderMaterial>(null);
  const innerMatRef = React.useRef<ShaderMaterial>(null);
  const echoMatRef = React.useRef<ShaderMaterial>(null);
  const particleMatRef = React.useRef<ShaderMaterial>(null);
  const innerMeshRef = React.useRef<Mesh>(null);
  const echoMeshRef = React.useRef<Mesh>(null);
  const echoWideMeshRef = React.useRef<Mesh>(null);
  const echoTraceMeshRef = React.useRef<Mesh>(null);
  const readySignaledRef = React.useRef(false);
  const clockRef = React.useRef(0);
  const clickRef = React.useRef({ age: 0, energy: 0 });
  const clickSerialRef = React.useRef(0);

  const particleGeometry = React.useMemo(
    () => createParticleGeometry(quality.particleCount),
    [quality.particleCount],
  );

  React.useEffect(() => {
    return () => {
      particleGeometry.dispose();
    };
  }, [particleGeometry]);

  const coreUniforms = React.useMemo(
    () => ({
      uTime: { value: 0 },
      uState: { value: [1, 0, 0, 0] as [number, number, number, number] },
      uTransition: { value: 0 },
      uDarkMix: { value: 0 },
      uFocusDim: { value: 1 },
      uPointer: { value: new Vector2(0, 0) },
      uPointerStrength: { value: 0 },
      uClickEnergy: { value: 0 },
      uClickPhase: { value: 0 },
    }),
    [],
  );

  const innerUniforms = React.useMemo(
    () => ({
      uTime: { value: 0 },
      uState: { value: [1, 0, 0, 0] as [number, number, number, number] },
      uDarkMix: { value: 0 },
      uFocusDim: { value: 1 },
    }),
    [],
  );

  const echoUniforms = React.useMemo(
    () => ({
      uTime: { value: 0 },
      uState: { value: [1, 0, 0, 0] as [number, number, number, number] },
      uTransition: { value: 0 },
      uDarkMix: { value: 0 },
      uFocusDim: { value: 1 },
      uClickEnergy: { value: 0 },
    }),
    [],
  );

  const particleUniforms = React.useMemo(
    () => ({
      uTime: { value: 0 },
      uPixelRatio: { value: 1 },
      uState: { value: [1, 0, 0, 0] as [number, number, number, number] },
      uTransition: { value: 0 },
      uDarkMix: { value: 0 },
      uFocusDim: { value: 1 },
      uPointer: { value: new Vector2(0, 0) },
      uPointerStrength: { value: 0 },
    }),
    [],
  );

  useFrame((rootState, delta) => {
    const state = directorRef.current;
    const coreMat = coreMatRef.current;
    const innerMat = innerMatRef.current;
    const echoMat = echoMatRef.current;
    const particleMat = particleMatRef.current;
    if (!state || !coreMat || !innerMat || !echoMat || !particleMat) return;

    if (!readySignaledRef.current) {
      readySignaledRef.current = true;
      onReady();
    }

    const clampedDelta = Math.min(delta, 0.05);
    if (!state.isPaused) {
      clockRef.current += clampedDelta;
    }
    const time = clockRef.current;

    const activeState = state.voiceState;
    const target = VOICE_STATE_WEIGHTS[activeState];
    const rate = Math.min(1, clampedDelta * 4.4);

    const cu = coreMat.uniforms;
    const weights = cu.uState?.value as number[];
    weights[0] = MathUtils.lerp(weights[0] ?? 1, target[0], rate);
    weights[1] = MathUtils.lerp(weights[1] ?? 0, target[1], rate);
    weights[2] = MathUtils.lerp(weights[2] ?? 0, target[2], rate);
    weights[3] = MathUtils.lerp(weights[3] ?? 0, target[3], rate);
    const transition = MathUtils.lerp(
      cu.uTransition?.value as number,
      target[4],
      rate,
    );
    const dark = MathUtils.lerp(
      cu.uDarkMix?.value as number,
      state.darkMix,
      Math.min(1, clampedDelta * 6),
    );

    const dim = MathUtils.lerp(
      cu.uFocusDim?.value as number,
      state.focusDim,
      Math.min(1, clampedDelta * 4.5),
    );

    // Container-local pointer and click effects. Values live in mutable refs
    // and uniforms, never React state, and freeze when rendering is paused.
    const click = clickRef.current;
    if (state.clickSerial !== clickSerialRef.current) {
      clickSerialRef.current = state.clickSerial;
      click.age = 0;
      click.energy = 1;
    }
    if (!state.isPaused) {
      click.age += clampedDelta;
      click.energy *= Math.exp(-clampedDelta * 2.4);
    }

    const pointerStrength = MathUtils.lerp(
      cu.uPointerStrength.value as number,
      state.isPaused ? 0 : state.pointerStrength,
      Math.min(1, clampedDelta * 5),
    );
    const pointer = cu.uPointer.value as Vector2;
    pointer.x = MathUtils.lerp(
      pointer.x,
      state.pointerX,
      Math.min(1, clampedDelta * 9),
    );
    pointer.y = MathUtils.lerp(
      pointer.y,
      state.pointerY,
      Math.min(1, clampedDelta * 9),
    );

    cu.uTime.value = time;
    cu.uTransition.value = transition;
    cu.uDarkMix.value = dark;
    cu.uFocusDim.value = dim;
    cu.uPointerStrength.value = pointerStrength;
    cu.uClickEnergy.value = click.energy;
    cu.uClickPhase.value = click.age;

    const iu = innerMat.uniforms;
    iu.uTime.value = time;
    iu.uState.value = weights;
    iu.uDarkMix.value = dark;
    iu.uFocusDim.value = dim;

    const eu = echoMat.uniforms;
    eu.uTime.value = time;
    eu.uState.value = weights;
    eu.uTransition.value = transition;
    eu.uDarkMix.value = dark;
    eu.uFocusDim.value = dim;
    eu.uClickEnergy.value = click.energy;

    const pu = particleMat.uniforms;
    pu.uTime.value = time;
    pu.uPixelRatio.value = Math.min(
      rootState.gl.getPixelRatio(),
      quality.maxDpr,
    );
    pu.uState.value = weights;
    pu.uTransition.value = transition;
    pu.uDarkMix.value = dark;
    pu.uFocusDim.value = dim;
    pu.uPointerStrength.value = pointerStrength;
    (pu.uPointer.value as Vector2).copy(pointer);

    if (groupRef.current) {
      // Stable framing: only a slow internal drift, never scroll or pointer
      // driven movement.
      groupRef.current.rotation.y = time * 0.06;
      groupRef.current.visible = dim > 0.02;
    }

    if (innerMeshRef.current) {
      innerMeshRef.current.rotation.y = -time * 0.22;
      innerMeshRef.current.rotation.z = time * 0.09;
    }
    if (echoMeshRef.current) {
      echoMeshRef.current.rotation.z = time * 0.06 + 0.4;
      echoMeshRef.current.rotation.x = 0.9 + Math.sin(time * 0.3) * 0.08;
    }
    if (echoWideMeshRef.current) {
      echoWideMeshRef.current.rotation.z = -time * 0.04 - 0.6;
      echoWideMeshRef.current.rotation.x = 1.35 + Math.cos(time * 0.24) * 0.1;
    }
    if (echoTraceMeshRef.current) {
      echoTraceMeshRef.current.rotation.z = time * 0.022 + 1.2;
      echoTraceMeshRef.current.rotation.x = 0.55 + Math.sin(time * 0.18) * 0.12;
    }
  });

  return (
    <group ref={groupRef}>
      <mesh renderOrder={0}>
        <sphereGeometry
          args={[1, quality.coreSegments, quality.coreSegments]}
        />
        <shaderMaterial
          ref={coreMatRef}
          vertexShader={ORB_CORE_VERTEX_SHADER}
          fragmentShader={ORB_CORE_FRAGMENT_SHADER}
          uniforms={coreUniforms}
          transparent
          depthWrite={false}
          blending={NormalBlending}
        />
      </mesh>

      {/* Nucleus: additive internal energy visible through the shell. */}
      <mesh ref={innerMeshRef} renderOrder={1}>
        <sphereGeometry args={[1, 32, 32]} />
        <shaderMaterial
          ref={innerMatRef}
          vertexShader={ORB_INNER_VERTEX_SHADER}
          fragmentShader={ORB_INNER_FRAGMENT_SHADER}
          uniforms={innerUniforms}
          transparent
          depthWrite={false}
          blending={AdditiveBlending}
        />
      </mesh>

      {/* Echo rings: structural, not a decorative neon halo. */}
      <mesh ref={echoMeshRef} renderOrder={-1} rotation={[0.9, 0.12, 0.4]}>
        <torusGeometry args={[1.42, 0.009, 8, quality.echoSegments]} />
        <shaderMaterial
          ref={echoMatRef}
          vertexShader={ORB_ECHO_VERTEX_SHADER}
          fragmentShader={ORB_ECHO_FRAGMENT_SHADER}
          uniforms={echoUniforms}
          transparent
          depthWrite={false}
          blending={AdditiveBlending}
        />
      </mesh>
      <mesh
        ref={echoWideMeshRef}
        renderOrder={-1}
        rotation={[1.35, -0.18, -0.6]}
      >
        <torusGeometry args={[1.78, 0.006, 8, quality.echoSegments]} />
        <shaderMaterial
          vertexShader={ORB_ECHO_VERTEX_SHADER}
          fragmentShader={ORB_ECHO_FRAGMENT_SHADER}
          uniforms={echoUniforms}
          transparent
          depthWrite={false}
          blending={AdditiveBlending}
        />
      </mesh>
      <mesh
        ref={echoTraceMeshRef}
        renderOrder={-1}
        rotation={[0.55, 0.22, 1.2]}
      >
        <torusGeometry args={[2.08, 0.0035, 8, quality.echoSegments]} />
        <shaderMaterial
          vertexShader={ORB_ECHO_VERTEX_SHADER}
          fragmentShader={ORB_ECHO_FRAGMENT_SHADER}
          uniforms={echoUniforms}
          transparent
          depthWrite={false}
          blending={AdditiveBlending}
        />
      </mesh>

      <points geometry={particleGeometry} renderOrder={2}>
        <shaderMaterial
          ref={particleMatRef}
          vertexShader={ORB_PARTICLE_VERTEX_SHADER}
          fragmentShader={ORB_PARTICLE_FRAGMENT_SHADER}
          uniforms={particleUniforms}
          transparent
          depthWrite={false}
          blending={AdditiveBlending}
        />
      </points>
    </group>
  );
}

const FRAME_INTERVAL_MS = 1000 / 30;

/**
 * Drives the demand frameloop at 30 fps regardless of the display refresh rate.
 * A decorative orb does not justify rendering at 60 or 120 fps.
 */
function FrameLimiter({ paused }: { paused: boolean }) {
  const invalidate = useThree((state) => state.invalidate);

  React.useEffect(() => {
    if (paused) return;
    let frame = 0;
    let last = 0;
    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      // 1 ms tolerance so vsync jitter does not drop a 60 Hz display to 20 fps.
      if (now - last < FRAME_INTERVAL_MS - 1) return;
      last = now;
      invalidate();
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [paused, invalidate]);

  return null;
}

export interface VoiceOrbCanvasProps {
  directorRef: React.RefObject<OrbDirectorState>;
  quality: QualityProfile;
  paused: boolean;
  onReady: () => void;
  onContextLost: () => void;
}

export default function VoiceOrbCanvas({
  directorRef,
  quality,
  paused,
  onReady,
  onContextLost,
}: VoiceOrbCanvasProps) {
  const cleanupRef = React.useRef<(() => void) | null>(null);

  React.useEffect(() => {
    return () => {
      cleanupRef.current?.();
    };
  }, []);

  return (
    <Canvas
      dpr={[1, quality.maxDpr]}
      frameloop="demand"
      camera={{ position: [0, 0, 4.35], fov: 40, near: 0.1, far: 30 }}
      gl={{
        alpha: true,
        antialias: false,
      }}
      onCreated={({ gl }) => {
        const canvas = gl.domElement;
        const handleLost = (event: Event) => {
          event.preventDefault();
          onContextLost();
        };
        canvas.addEventListener('webglcontextlost', handleLost, false);
        cleanupRef.current = () => {
          canvas.removeEventListener('webglcontextlost', handleLost, false);
        };
      }}
      style={{ pointerEvents: 'none' }}
    >
      <FrameLimiter paused={paused} />
      <VoiceOrbRig
        key={`${quality.particleCount}-${quality.coreSegments}`}
        directorRef={directorRef}
        quality={quality}
        onReady={onReady}
      />
    </Canvas>
  );
}
