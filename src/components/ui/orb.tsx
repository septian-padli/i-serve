'use client';

import * as React from 'react';
import { useEffect, useMemo, useRef } from 'react';
import { useTexture } from '@react-three/drei';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';

import {
  normalizeOrbAgentState,
  resolveOrbTargetVolumes,
  type AgentState,
  type NormalizedOrbAgentState,
} from './orb-state';

export {
  clampOrbVolume,
  normalizeOrbAgentState,
  resolveOrbAutoVolumes,
  resolveOrbTargetVolumes,
  type AgentState,
  type NormalizedOrbAgentState,
} from './orb-state';

function readOptionalVolume(
  getter?: () => number | undefined,
): number | undefined {
  if (!getter) return undefined;
  try {
    const value = getter();
    return typeof value === 'number' ? value : undefined;
  } catch {
    return undefined;
  }
}

export type OrbProps = {
  colors?: [string, string];
  colorsRef?: React.RefObject<[string, string]>;
  resizeDebounce?: number;
  seed?: number;
  agentState?: AgentState;
  volumeMode?: 'auto' | 'manual';
  manualInput?: number;
  manualOutput?: number;
  inputVolumeRef?: React.RefObject<number>;
  outputVolumeRef?: React.RefObject<number>;
  getInputVolume?: () => number | undefined;
  getOutputVolume?: () => number | undefined;
  inverted?: boolean;
  className?: string;
};

function detectDarkAppearance(): boolean {
  if (typeof document === 'undefined') return false;
  return (
    document.documentElement.classList.contains('dark') ||
    Boolean(document.querySelector('[data-appearance="dark"]'))
  );
}

class OrbErrorBoundary extends React.Component<
  { fallback: React.ReactNode; children: React.ReactNode },
  { hasError: boolean }
> {
  state = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return this.props.fallback;
    }
    return this.props.children;
  }
}

export function Orb({
  colors = ['#CADCFC', '#A0B9D1'],
  colorsRef,
  resizeDebounce = 100,
  seed,
  agentState = 'idle',
  volumeMode = 'auto',
  manualInput,
  manualOutput,
  inputVolumeRef,
  outputVolumeRef,
  getInputVolume,
  getOutputVolume,
  inverted,
  className,
}: OrbProps) {
  const normalizedState = normalizeOrbAgentState(agentState);
  const fallback = (
    <div
      aria-hidden="true"
      className="size-full rounded-full opacity-80"
      style={{
        background: `radial-gradient(circle at 38% 35%, ${colors[0]} 0%, ${colors[1]} 58%, transparent 100%)`,
      }}
    />
  );

  return (
    <div
      aria-hidden="true"
      className={className ?? 'relative h-full w-full'}
      data-orb-agent-state={normalizedState}
      data-orb-appearance={inverted ? 'dark' : 'light'}
    >
      <OrbErrorBoundary fallback={fallback}>
        <React.Suspense fallback={fallback}>
          <Canvas
            resize={{ debounce: resizeDebounce }}
            gl={{
              alpha: true,
              antialias: true,
              premultipliedAlpha: true,
            }}
          >
            <Scene
              colors={colors}
              colorsRef={colorsRef}
              seed={seed}
              agentState={normalizedState}
              volumeMode={volumeMode}
              manualInput={manualInput}
              manualOutput={manualOutput}
              inputVolumeRef={inputVolumeRef}
              outputVolumeRef={outputVolumeRef}
              getInputVolume={getInputVolume}
              getOutputVolume={getOutputVolume}
              inverted={inverted}
            />
          </Canvas>
        </React.Suspense>
      </OrbErrorBoundary>
    </div>
  );
}

function Scene({
  colors,
  colorsRef,
  seed,
  agentState,
  volumeMode,
  manualInput,
  manualOutput,
  inputVolumeRef,
  outputVolumeRef,
  getInputVolume,
  getOutputVolume,
  inverted,
}: {
  colors: [string, string];
  colorsRef?: React.RefObject<[string, string]>;
  seed?: number;
  agentState: NormalizedOrbAgentState;
  volumeMode: 'auto' | 'manual';
  manualInput?: number;
  manualOutput?: number;
  inputVolumeRef?: React.RefObject<number>;
  outputVolumeRef?: React.RefObject<number>;
  getInputVolume?: () => number | undefined;
  getOutputVolume?: () => number | undefined;
  inverted?: boolean;
}) {
  const { gl } = useThree();
  const matRef = useRef<THREE.ShaderMaterial>(null);
  const targetColor1Ref = useRef(new THREE.Color(colors[0]));
  const targetColor2Ref = useRef(new THREE.Color(colors[1]));
  const invertedRef = useRef<boolean>(inverted ?? detectDarkAppearance());
  const animSpeedRef = useRef(0.1);
  const loadedPerlinTexture = useTexture('/assets/images/perlin-noise.png');

  const perlinNoiseTexture = useMemo(() => {
    const cloned = loadedPerlinTexture.clone();
    cloned.wrapS = THREE.RepeatWrapping;
    cloned.wrapT = THREE.RepeatWrapping;
    cloned.needsUpdate = true;
    return cloned;
  }, [loadedPerlinTexture]);

  useEffect(() => {
    return () => {
      perlinNoiseTexture.dispose();
    };
  }, [perlinNoiseTexture]);

  const agentRef = useRef<NormalizedOrbAgentState>(agentState);
  const modeRef = useRef<'auto' | 'manual'>(volumeMode);
  const manualInputRef = useRef(manualInput);
  const manualOutputRef = useRef(manualOutput);
  const getInputVolumeRef = useRef(getInputVolume);
  const getOutputVolumeRef = useRef(getOutputVolume);
  const curInRef = useRef(0);
  const curOutRef = useRef(0);

  useEffect(() => {
    agentRef.current = agentState;
  }, [agentState]);

  useEffect(() => {
    modeRef.current = volumeMode;
  }, [volumeMode]);

  useEffect(() => {
    manualInputRef.current = manualInput;
  }, [manualInput]);

  useEffect(() => {
    manualOutputRef.current = manualOutput;
  }, [manualOutput]);

  useEffect(() => {
    getInputVolumeRef.current = getInputVolume;
  }, [getInputVolume]);

  useEffect(() => {
    getOutputVolumeRef.current = getOutputVolume;
  }, [getOutputVolume]);

  const random = useMemo(() => splitmix32(seed ?? 42), [seed]);
  const offsets = useMemo(
    () =>
      new Float32Array(Array.from({ length: 7 }, () => random() * Math.PI * 2)),
    [random],
  );

  const primaryColor = colors[0];
  const secondaryColor = colors[1];
  useEffect(() => {
    targetColor1Ref.current.set(primaryColor);
    targetColor2Ref.current.set(secondaryColor);
  }, [primaryColor, secondaryColor]);

  useEffect(() => {
    const apply = () => {
      invertedRef.current = inverted ?? detectDarkAppearance();
    };

    apply();

    if (inverted !== undefined) {
      return;
    }

    const observer = new MutationObserver(apply);
    observer.observe(document.documentElement, {
      attributes: true,
      subtree: true,
      attributeFilter: ['class', 'data-appearance'],
    });
    return () => observer.disconnect();
  }, [inverted]);

  const uniforms = useMemo(
    () => ({
      uColor1: new THREE.Uniform(new THREE.Color('#CADCFC')),
      uColor2: new THREE.Uniform(new THREE.Color('#A0B9D1')),
      uOffsets: { value: offsets },
      uPerlinTexture: new THREE.Uniform(perlinNoiseTexture),
      uTime: new THREE.Uniform(0),
      uAnimation: new THREE.Uniform(0.1),
      uInverted: new THREE.Uniform(0),
      uInputVolume: new THREE.Uniform(0),
      uOutputVolume: new THREE.Uniform(0),
      uOpacity: new THREE.Uniform(0),
    }),
    [perlinNoiseTexture, offsets],
  );

  useFrame((_, delta: number) => {
    const mat = matRef.current;
    if (!mat) return;
    const dt = Number.isFinite(delta) ? Math.min(Math.max(delta, 0), 0.1) : 0;
    const live = colorsRef?.current;
    if (live) {
      if (live[0]) targetColor1Ref.current.set(live[0]);
      if (live[1]) targetColor2Ref.current.set(live[1]);
    }
    const u = mat.uniforms;
    u.uTime.value += dt * 0.5;
    u.uInverted.value = invertedRef.current ? 1 : 0;

    if (u.uOpacity.value < 1) {
      u.uOpacity.value = Math.min(1, u.uOpacity.value + dt * 2);
    }

    const resolved = resolveOrbTargetVolumes({
      state: agentRef.current,
      timeSeconds: u.uTime.value,
      volumeMode: modeRef.current,
      manualInput:
        manualInputRef.current ??
        inputVolumeRef?.current ??
        readOptionalVolume(getInputVolumeRef.current),
      manualOutput:
        manualOutputRef.current ??
        outputVolumeRef?.current ??
        readOptionalVolume(getOutputVolumeRef.current),
    });

    curInRef.current += (resolved.input - curInRef.current) * 0.2;
    curOutRef.current += (resolved.output - curOutRef.current) * 0.2;

    const activeEnergy = Math.max(
      curOutRef.current,
      curInRef.current * 0.85,
      agentRef.current === 'listening' ? 0.32 : 0,
    );
    const targetSpeed = 0.1 + (1 - Math.pow(activeEnergy - 1, 2)) * 0.9;
    animSpeedRef.current += (targetSpeed - animSpeedRef.current) * 0.12;

    u.uAnimation.value += dt * animSpeedRef.current;
    u.uInputVolume.value = curInRef.current;
    u.uOutputVolume.value = curOutRef.current;
    u.uColor1.value.lerp(targetColor1Ref.current, 0.08);
    u.uColor2.value.lerp(targetColor2Ref.current, 0.08);
  });

  useEffect(() => {
    const canvas = gl.domElement;
    const onContextLost = (event: Event) => {
      event.preventDefault();
      setTimeout(() => {
        gl.forceContextRestore();
      }, 1);
    };
    canvas.addEventListener('webglcontextlost', onContextLost, false);
    return () =>
      canvas.removeEventListener('webglcontextlost', onContextLost, false);
  }, [gl]);

  return (
    <mesh>
      <circleGeometry args={[3.5, 64]} />
      <shaderMaterial
        ref={matRef}
        uniforms={uniforms}
        fragmentShader={fragmentShader}
        vertexShader={vertexShader}
        transparent={true}
      />
    </mesh>
  );
}

function splitmix32(a: number) {
  return function () {
    a |= 0;
    a = (a + 0x9e3779b9) | 0;
    let t = a ^ (a >>> 16);
    t = Math.imul(t, 0x21f0aaad);
    t = t ^ (t >>> 15);
    t = Math.imul(t, 0x735a2d97);
    return ((t = t ^ (t >>> 15)) >>> 0) / 4294967296;
  };
}

const vertexShader = /* glsl */ `
uniform float uTime;
uniform sampler2D uPerlinTexture;
varying vec2 vUv;

void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const fragmentShader = /* glsl */ `
uniform float uTime;
uniform float uAnimation;
uniform float uInverted;
uniform float uOffsets[7];
uniform vec3 uColor1;
uniform vec3 uColor2;
uniform float uInputVolume;
uniform float uOutputVolume;
uniform float uOpacity;
uniform sampler2D uPerlinTexture;
varying vec2 vUv;

const float PI = 3.14159265358979323846;

// Draw a single oval with soft edges and calculate its gradient color
bool drawOval(vec2 polarUv, vec2 polarCenter, float a, float b, bool reverseGradient, float softness, out vec4 color) {
    vec2 p = polarUv - polarCenter;
    float oval = (p.x * p.x) / (a * a) + (p.y * p.y) / (b * b);

    float edge = smoothstep(1.0, 1.0 - softness, oval);

    if (edge > 0.0) {
        float gradient = reverseGradient ? (1.0 - (p.x / a + 1.0) / 2.0) : ((p.x / a + 1.0) / 2.0);
        // Flatten gradient toward middle value for more uniform appearance
        gradient = mix(0.5, gradient, 0.1);
        color = vec4(vec3(gradient), 0.85 * edge);
        return true;
    }
    return false;
}

// Map grayscale value to a 4-color ramp (color1, color2, color3, color4)
vec3 colorRamp(float grayscale, vec3 color1, vec3 color2, vec3 color3, vec3 color4) {
    if (grayscale < 0.33) {
        return mix(color1, color2, grayscale * 3.0);
    } else if (grayscale < 0.66) {
        return mix(color2, color3, (grayscale - 0.33) * 3.0);
    } else {
        return mix(color3, color4, (grayscale - 0.66) * 3.0);
    }
}

vec2 hash2(vec2 p) {
    return fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))) * 43758.5453);
}

// 2D noise for the ring
float noise2D(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);

    vec2 u = f * f * (3.0 - 2.0 * f);
    float n = mix(
        mix(dot(hash2(i + vec2(0.0, 0.0)), f - vec2(0.0, 0.0)),
            dot(hash2(i + vec2(1.0, 0.0)), f - vec2(1.0, 0.0)), u.x),
        mix(dot(hash2(i + vec2(0.0, 1.0)), f - vec2(0.0, 1.0)),
            dot(hash2(i + vec2(1.0, 1.0)), f - vec2(1.0, 1.0)), u.x),
        u.y
    );

    return 0.5 + 0.5 * n;
}

float sharpRing(vec3 decomposed, float time) {
    float ringStart = 1.0;
    float ringWidth = 0.3;
    float noiseScale = 5.0;

    float noise = mix(
        noise2D(vec2(decomposed.x, time) * noiseScale),
        noise2D(vec2(decomposed.y, time) * noiseScale),
        decomposed.z
    );

    noise = (noise - 0.5) * 2.5;

    return ringStart + noise * ringWidth * 1.5;
}

float smoothRing(vec3 decomposed, float time) {
    float ringStart = 0.9;
    float ringWidth = 0.2;
    float noiseScale = 6.0;

    float noise = mix(
        noise2D(vec2(decomposed.x, time) * noiseScale),
        noise2D(vec2(decomposed.y, time) * noiseScale),
        decomposed.z
    );

    noise = (noise - 0.5) * 5.0;

    return ringStart + noise * ringWidth;
}

float flow(vec3 decomposed, float time) {
    return mix(
        texture(uPerlinTexture, vec2(time, decomposed.x / 2.0)).r,
        texture(uPerlinTexture, vec2(time, decomposed.y / 2.0)).r,
        decomposed.z
    );
}

void main() {
    // Normalize vUv to be centered around (0.0, 0.0)
    vec2 uv = vUv * 2.0 - 1.0;

    // Convert uv to polar coordinates
    float radius = length(uv);
    float theta = atan(uv.y, uv.x);
    if (theta < 0.0) theta += 2.0 * PI; // Normalize theta to [0, 2*PI]

    // Decomposed angle is used for sampling noise textures without seams:
    vec3 decomposed = vec3(
        theta / (2.0 * PI),
        mod(theta / (2.0 * PI) + 0.5, 1.0) + 1.0,
        abs(theta / PI - 1.0)
    );

    // Add noise to the angle for a flow-like distortion (reduced for flatter look)
    float noise = flow(decomposed, radius * 0.03 - uAnimation * 0.2) - 0.5;
    theta += noise * mix(0.08, 0.25, uOutputVolume);

    // Initialize the base color to white
    vec4 color = vec4(1.0, 1.0, 1.0, 1.0);

    // Original parameters for the ovals in polar coordinates
    float originalCenters[7] = float[7](0.0, 0.5 * PI, 1.0 * PI, 1.5 * PI, 2.0 * PI, 2.5 * PI, 3.0 * PI);

    // Parameters for the animated centers in polar coordinates
    float centers[7];
    for (int i = 0; i < 7; i++) {
        centers[i] = originalCenters[i] + 0.5 * sin(uTime / 20.0 + uOffsets[i]);
    }

    float a, b;
    vec4 ovalColor;

    // Check if the pixel is inside any of the ovals
    for (int i = 0; i < 7; i++) {
        float noise = texture(uPerlinTexture, vec2(mod(centers[i] + uTime * 0.05, 1.0), 0.5)).r;
        a = 0.5 + noise * 0.3;
        b = noise * mix(3.5, 2.5, uInputVolume);
        bool reverseGradient = (i % 2 == 1);

        float distTheta = min(
            abs(theta - centers[i]),
            min(
                abs(theta + 2.0 * PI - centers[i]),
                abs(theta - 2.0 * PI - centers[i])
            )
        );
        float distRadius = radius;

        float softness = 0.6;

        if (drawOval(vec2(distTheta, distRadius), vec2(0.0, 0.0), a, b, reverseGradient, softness, ovalColor)) {
            color.rgb = mix(color.rgb, ovalColor.rgb, ovalColor.a);
            color.a = max(color.a, ovalColor.a);
        }
    }

    // Calculate both noisy rings
    float ringRadius1 = sharpRing(decomposed, uTime * 0.1);
    float ringRadius2 = smoothRing(decomposed, uTime * 0.1);

    // Adjust rings based on input volume (reduced for flatter appearance)
    float inputRadius1 = radius + uInputVolume * 0.2;
    float inputRadius2 = radius + uInputVolume * 0.15;
    float opacity1 = mix(0.2, 0.6, uInputVolume);
    float opacity2 = mix(0.15, 0.45, uInputVolume);

    // Blend both rings
    float ringAlpha1 = (inputRadius2 >= ringRadius1) ? opacity1 : 0.0;
    float ringAlpha2 = smoothstep(ringRadius2 - 0.05, ringRadius2 + 0.05, inputRadius1) * opacity2;

    float totalRingAlpha = max(ringAlpha1, ringAlpha2);

    // Apply screen blend mode for combined rings
    vec3 ringColor = vec3(1.0);
    color.rgb = 1.0 - (1.0 - color.rgb) * (1.0 - ringColor * totalRingAlpha);

    // Define colours to ramp against greyscale
    vec3 color1 = vec3(0.0, 0.0, 0.0);
    vec3 color2 = uColor1;
    vec3 color3 = uColor2;
    vec3 color4 = vec3(1.0, 1.0, 1.0);

    // Convert grayscale color to the color ramp
    float luminance = mix(color.r, 1.0 - color.r, uInverted);
    color.rgb = colorRamp(luminance, color1, color2, color3, color4);

    // Apply fade-in opacity
    color.a *= uOpacity;

    gl_FragColor = color;
}
`;
