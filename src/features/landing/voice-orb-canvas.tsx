'use client';

import * as React from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import {
  AdditiveBlending,
  BufferGeometry,
  Float32BufferAttribute,
  Group,
  MathUtils,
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
  ORB_HALO_FRAGMENT_SHADER,
  ORB_HALO_VERTEX_SHADER,
  ORB_PARTICLE_FRAGMENT_SHADER,
  ORB_PARTICLE_VERTEX_SHADER,
} from './voice-orb-shaders';

interface VoiceOrbSceneProps {
  directorRef: React.RefObject<OrbDirectorState>;
  quality: QualityProfile;
  onReady: () => void;
}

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

    const shell = 1.34 + ((i * 37) % 100) / 145;
    positions[i * 3] = Math.cos(theta) * radiusAtY * shell;
    positions[i * 3 + 1] = y * shell;
    positions[i * 3 + 2] = Math.sin(theta) * radiusAtY * shell;

    seeds[i] = ((i * 73) % 100) / 100;
    layers[i] = (i % 3) / 2;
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
  const haloMatRef = React.useRef<ShaderMaterial>(null);
  const particleMatRef = React.useRef<ShaderMaterial>(null);
  const readySignaledRef = React.useRef(false);
  const clockRef = React.useRef(0);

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
      uDarkMix: { value: 0 },
      uFocusDim: { value: 1 },
      uIdleWeight: { value: 1 },
      uListenWeight: { value: 0 },
      uProcessWeight: { value: 0 },
      uSpeakWeight: { value: 0 },
      uTransitionWeight: { value: 0 },
      uPointer: { value: new Vector2(0, 0) },
    }),
    [],
  );

  const haloUniforms = React.useMemo(
    () => ({
      uTime: { value: 0 },
      uDarkMix: { value: 0 },
      uFocusDim: { value: 1 },
      uListenWeight: { value: 0 },
      uProcessWeight: { value: 0 },
      uSpeakWeight: { value: 0 },
      uTransitionWeight: { value: 0 },
    }),
    [],
  );

  const particleUniforms = React.useMemo(
    () => ({
      uTime: { value: 0 },
      uPixelRatio: { value: 1 },
      uDarkMix: { value: 0 },
      uFocusDim: { value: 1 },
      uIdleWeight: { value: 1 },
      uListenWeight: { value: 0 },
      uProcessWeight: { value: 0 },
      uSpeakWeight: { value: 0 },
      uTransitionWeight: { value: 0 },
      uPointer: { value: new Vector2(0, 0) },
    }),
    [],
  );

  useFrame((rootState, delta) => {
    const state = directorRef.current;
    const coreMat = coreMatRef.current;
    const haloMat = haloMatRef.current;
    const particleMat = particleMatRef.current;
    if (!state || !coreMat || !haloMat || !particleMat) return;

    if (!readySignaledRef.current) {
      readySignaledRef.current = true;
      onReady();
    }

    const clampedDelta = Math.min(delta, 0.05);
    if (!state.isPaused) {
      clockRef.current += clampedDelta;
    }

    const time = clockRef.current;
    const activeState = state.overrideVoiceState ?? state.voiceState;
    const targetWeights = VOICE_STATE_WEIGHTS[activeState];
    const blendRate = Math.min(1, clampedDelta * 5.2);

    const cu = coreMat.uniforms;
    const hu = haloMat.uniforms;
    const pu = particleMat.uniforms;

    const nextDark = MathUtils.lerp(
      cu.uDarkMix.value as number,
      state.darkMix,
      Math.min(1, clampedDelta * 7.0),
    );
    const width = rootState.size.width;
    const isCenterScene = state.sceneIndex === 1;
    const mobileDim = width < 768 ? (isCenterScene ? 0.92 : 0.36) : 1.0;
    const nextDim = MathUtils.lerp(
      cu.uFocusDim.value as number,
      state.focusDim * mobileDim,
      Math.min(1, clampedDelta * 5.0),
    );

    const w0 = MathUtils.lerp(
      cu.uIdleWeight.value as number,
      targetWeights[0],
      blendRate,
    );
    const w1 = MathUtils.lerp(
      cu.uListenWeight.value as number,
      targetWeights[1],
      blendRate,
    );
    const w2 = MathUtils.lerp(
      cu.uProcessWeight.value as number,
      targetWeights[2],
      blendRate,
    );
    const w3 = MathUtils.lerp(
      cu.uSpeakWeight.value as number,
      targetWeights[3],
      blendRate,
    );
    const w4 = MathUtils.lerp(
      cu.uTransitionWeight.value as number,
      targetWeights[4],
      blendRate,
    );

    cu.uTime.value = time;
    cu.uDarkMix.value = nextDark;
    cu.uFocusDim.value = nextDim;
    cu.uIdleWeight.value = w0;
    cu.uListenWeight.value = w1;
    cu.uProcessWeight.value = w2;
    cu.uSpeakWeight.value = w3;
    cu.uTransitionWeight.value = w4;
    const pointerVec = cu.uPointer.value as Vector2;
    pointerVec.x = MathUtils.lerp(pointerVec.x, state.pointerX, blendRate);
    pointerVec.y = MathUtils.lerp(pointerVec.y, state.pointerY, blendRate);

    hu.uTime.value = time;
    hu.uDarkMix.value = nextDark;
    hu.uFocusDim.value = nextDim;
    hu.uListenWeight.value = w1;
    hu.uProcessWeight.value = w2;
    hu.uSpeakWeight.value = w3;
    hu.uTransitionWeight.value = w4;

    pu.uTime.value = time;
    pu.uPixelRatio.value = Math.min(
      rootState.gl.getPixelRatio(),
      quality.maxDpr,
    );
    pu.uDarkMix.value = nextDark;
    pu.uFocusDim.value = nextDim;
    pu.uIdleWeight.value = w0;
    pu.uListenWeight.value = w1;
    pu.uProcessWeight.value = w2;
    pu.uSpeakWeight.value = w3;
    pu.uTransitionWeight.value = w4;
    const pPointer = pu.uPointer.value as Vector2;
    pPointer.copy(pointerVec);

    const aspectScale = width < 768 ? 0.34 : width < 1180 ? 0.72 : 1;
    const mobileYOffset = width < 768 ? (isCenterScene ? 0.08 : 1.05) : 0;
    const desiredX = state.targetX * aspectScale;
    const desiredY =
      width < 768 ? state.targetY * 0.35 + mobileYOffset : state.targetY;
    const desiredScale =
      state.targetScale *
      (width < 768 ? (isCenterScene ? 0.6 : 0.56) : width < 1180 ? 0.84 : 1);

    if (groupRef.current) {
      groupRef.current.position.x = MathUtils.lerp(
        groupRef.current.position.x,
        desiredX,
        Math.min(1, clampedDelta * 4.5),
      );
      groupRef.current.position.y = MathUtils.lerp(
        groupRef.current.position.y,
        desiredY,
        Math.min(1, clampedDelta * 4.5),
      );
      const s = MathUtils.lerp(
        groupRef.current.scale.x,
        desiredScale,
        Math.min(1, clampedDelta * 4.5),
      );
      groupRef.current.scale.setScalar(s);
      groupRef.current.rotation.y =
        time * 0.12 + pointerVec.x * 0.24 + state.scrollProgress * 1.4;
      groupRef.current.rotation.x = pointerVec.y * -0.18;
    }

    rootState.camera.position.z = MathUtils.lerp(
      rootState.camera.position.z,
      state.targetCameraZ,
      Math.min(1, clampedDelta * 4.0),
    );
  });

  return (
    <group ref={groupRef} position={[1.95, 0.05, 0]}>
      <mesh>
        <sphereGeometry
          args={[1.02, quality.sphereSegments, quality.sphereSegments]}
        />
        <shaderMaterial
          ref={coreMatRef}
          vertexShader={ORB_CORE_VERTEX_SHADER}
          fragmentShader={ORB_CORE_FRAGMENT_SHADER}
          uniforms={coreUniforms}
          transparent
          depthWrite
          blending={NormalBlending}
        />
      </mesh>
      <mesh rotation={[0.42, -0.25, 0.15]}>
        <torusGeometry args={[1.42, 0.014, 10, quality.haloSegments]} />
        <shaderMaterial
          ref={haloMatRef}
          vertexShader={ORB_HALO_VERTEX_SHADER}
          fragmentShader={ORB_HALO_FRAGMENT_SHADER}
          uniforms={haloUniforms}
          transparent
          depthWrite={false}
          blending={AdditiveBlending}
        />
      </mesh>
      <points geometry={particleGeometry}>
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
      frameloop={paused ? 'demand' : 'always'}
      camera={{ position: [0, 0, 5.5], fov: 42, near: 0.1, far: 30 }}
      gl={{
        alpha: true,
        antialias: false,
        powerPreference: 'high-performance',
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
      <VoiceOrbRig
        key={quality.particleCount}
        directorRef={directorRef}
        quality={quality}
        onReady={onReady}
      />
    </Canvas>
  );
}
