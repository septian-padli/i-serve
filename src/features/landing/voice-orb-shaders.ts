/**
 * Procedural GLSL for the i-serve landing Voice Orb.
 *
 * The orb is an organic energy field, not a glossy sphere: layered 3D simplex
 * noise warps the silhouette, an inner nucleus glows through a translucent
 * shell, echo rings leave the surface, and particles orbit in bands. All state
 * changes are uniform-driven so no geometry or material is rebuilt per frame.
 */

const NOISE = /* glsl */ `
  vec3 mod289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
  vec4 mod289(vec4 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
  vec4 permute(vec4 x) { return mod289(((x * 34.0) + 1.0) * x); }
  vec4 taylorInvSqrt(vec4 r) { return 1.79284291400159 - 0.85373472095314 * r; }

  float snoise(vec3 v) {
    const vec2 C = vec2(1.0 / 6.0, 1.0 / 3.0);
    const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);

    vec3 i = floor(v + dot(v, C.yyy));
    vec3 x0 = v - i + dot(i, C.xxx);

    vec3 g = step(x0.yzx, x0.xyz);
    vec3 l = 1.0 - g;
    vec3 i1 = min(g.xyz, l.zxy);
    vec3 i2 = max(g.xyz, l.zxy);

    vec3 x1 = x0 - i1 + C.xxx;
    vec3 x2 = x0 - i2 + C.yyy;
    vec3 x3 = x0 - D.yyy;

    i = mod289(i);
    vec4 p = permute(permute(permute(
      i.z + vec4(0.0, i1.z, i2.z, 1.0))
      + i.y + vec4(0.0, i1.y, i2.y, 1.0))
      + i.x + vec4(0.0, i1.x, i2.x, 1.0));

    float n_ = 0.142857142857;
    vec3 ns = n_ * D.wyz - D.xzx;

    vec4 j = p - 49.0 * floor(p * ns.z * ns.z);
    vec4 x_ = floor(j * ns.z);
    vec4 y_ = floor(j - 7.0 * x_);

    vec4 x = x_ * ns.x + ns.yyyy;
    vec4 y = y_ * ns.x + ns.yyyy;
    vec4 h = 1.0 - abs(x) - abs(y);

    vec4 b0 = vec4(x.xy, y.xy);
    vec4 b1 = vec4(x.zw, y.zw);
    vec4 s0 = floor(b0) * 2.0 + 1.0;
    vec4 s1 = floor(b1) * 2.0 + 1.0;
    vec4 sh = -step(h, vec4(0.0));

    vec4 a0 = b0.xzyw + s0.xzyw * sh.xxyy;
    vec4 a1 = b1.xzyw + s1.xzyw * sh.zzww;

    vec3 p0 = vec3(a0.xy, h.x);
    vec3 p1 = vec3(a0.zw, h.y);
    vec3 p2 = vec3(a1.xy, h.z);
    vec3 p3 = vec3(a1.zw, h.w);

    vec4 norm = taylorInvSqrt(vec4(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3)));
    p0 *= norm.x; p1 *= norm.y; p2 *= norm.z; p3 *= norm.w;

    vec4 m = max(0.6 - vec4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), 0.0);
    m = m * m;
    return 42.0 * dot(m * m, vec4(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3)));
  }

  float fbm(vec3 p) {
    return snoise(p) * 0.78 + snoise(p * 2.05 + 11.7) * 0.22;
  }
`;

export const ORB_CORE_VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  uniform vec4 uState;      // idle, listening, processing, speaking
  uniform float uTransition;
  uniform vec2 uPointer;    // container-local cursor, -1..1
  uniform float uPointerStrength;
  uniform float uClickEnergy;
  uniform float uClickPhase;

  varying vec3 vWorldNormal;
  varying vec3 vGeoNormal;
  varying vec3 vWorldPos;
  varying float vDisp;
  varying float vFlow;

  ${NOISE}

  float warpedField(vec3 dir, float t) {
    vec3 q = dir * 0.95 + vec3(0.0, t * 0.045, 0.0);
    q += 0.22 * vec3(
      snoise(q * 0.6 + t * 0.03),
      snoise(q * 0.6 + 7.2),
      snoise(q * 0.6 + 14.6)
    );
    return fbm(q * 0.85 + dir * 0.26);
  }

  float surfaceField(vec3 dir, float t, float idle, float listen, float process, float speak) {
    float base = warpedField(dir, t);

    float breath = sin(t * 0.32 + base * 2.2) * 0.5 + 0.5;

    // Listening: slow intake ripples that gather toward the surface.
    float ripple = sin(length(dir.xy) * 16.0 - t * 2.2 + base * 1.4);

    // Processing: warped interference lattice rotating around the axis.
    float spin = sin(atan(dir.z, dir.x) * 5.0 + t * 1.4 + base * 3.0)
      * cos(dir.y * 6.0 - t * 1.0);

    // Speaking: outward wave bands from the core equator.
    float bands = sin(length(dir.xy) * 19.0 - t * 3.4 + base * 2.0);

    return base * (idle * 0.62 + listen * 0.68 + process * 0.78 + speak * 0.9)
      + ripple * listen * 0.022
      + spin * process * 0.024
      + bands * speak * 0.028
      + breath * idle * 0.006
      + (snoise(dir * 9.0 + t * 0.25) * 0.5 + 0.5) * 0.014;
  }

  void main() {
    vec3 dir = normalize(position);
    float t = uTime;
    float idle = uState.x;
    float listen = uState.y;
    float process = uState.z;
    float speak = uState.w;

    float amp = 0.023
      + listen * 0.008
      + process * 0.012
      + speak * 0.018
      + uTransition * 0.014;

    float f0 = surfaceField(dir, t, idle, listen, process, speak);

    // One tangent sample tilts the shading enough to read as flowing energy
    // without the cost of a second derivative sample.
    vec3 tangent = normalize(cross(dir, vec3(0.0, 1.0, 0.0) + vec3(0.7, 0.0, 0.45)));
    float eps = 0.02;
    float ft = surfaceField(normalize(dir + tangent * eps), t, idle, listen, process, speak);
    vec3 n = normalize(dir - (ft - f0) / eps * tangent * (0.42 + speak * 0.24));

    vec3 displaced = dir * (1.0 + f0 * amp);

    // Cursor attraction: a shallow bulge on the hemisphere facing the local
    // pointer, plus one bounded click ripple. Both are small and damped.
    vec3 pointerDir = normalize(vec3(uPointer, 1.15));
    float pointerBulge =
      pow(max(dot(dir, pointerDir), 0.0), 2.2) * uPointerStrength;
    displaced *= 1.0 + pointerBulge * 0.07;

    float clickWave =
      sin(length(dir.xy) * 15.0 - uClickPhase * 11.0) * uClickEnergy;
    displaced *= 1.0 + clickWave * 0.03;

    // Breathing scale, distinct per state. Kept within roughly 2% of the
    // orb's normal visual size so it never reads as a size change.
    float scale = 1.0
      + idle * 0.007
      + listen * 0.004
      + speak * 0.016
      + process * 0.01
      + uTransition * 0.012;
    displaced *= scale;

    vec4 worldPosition = modelMatrix * vec4(displaced, 1.0);
    vWorldPos = worldPosition.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * n);
    vGeoNormal = normalize(mat3(modelMatrix) * dir);
    vDisp = f0;
    vFlow = snoise(dir * 3.2 + vec3(0.0, t * 0.22, 0.0)) * 0.5 + 0.5;

    gl_Position = projectionMatrix * viewMatrix * worldPosition;
  }
`;

export const ORB_CORE_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uDarkMix;
  uniform float uFocusDim;
  uniform vec4 uState;
  uniform vec2 uPointer;
  uniform float uPointerStrength;
  uniform float uClickEnergy;

  varying vec3 vWorldNormal;
  varying vec3 vGeoNormal;
  varying vec3 vWorldPos;
  varying float vDisp;
  varying float vFlow;

  void main() {
    vec3 viewDir = normalize(cameraPosition - vWorldPos);
    vec3 normal = normalize(vWorldNormal);
    float fresnel = pow(1.0 - max(dot(normal, viewDir), 0.0), 1.7);

    // The silhouette uses the undisplaced geometric normal so the luminous
    // edge stays clean while the surface itself keeps its organic shading.
    float geoFresnel = pow(
      1.0 - max(dot(normalize(vGeoNormal), viewDir), 0.0),
      1.7
    );

    vec3 deep = vec3(0.045, 0.012, 0.175);
    vec3 plum = vec3(0.380, 0.020, 0.520);
    vec3 fuchsia = vec3(1.000, 0.250, 0.950);
    vec3 cyan = vec3(0.250, 0.740, 1.000);
    vec3 warm = vec3(1.000, 0.620, 0.300);

    float vertical = clamp(normal.y * 0.5 + 0.5, 0.0, 1.0);
    vec3 surface = mix(deep, plum, vertical);

    // Slow colour weather across the membrane. Kept low-contrast so the orb
    // reads as light in motion rather than a textured solid.
    float aurora = sin(
      vWorldPos.y * 1.7
      + vWorldPos.x * 0.9
      + uTime * 0.18
      + vFlow * 1.1
    ) * 0.5 + 0.5;
    surface += fuchsia * smoothstep(0.35, 1.0, aurora) * 0.13;
    surface += cyan * smoothstep(0.55, 1.0, 1.0 - aurora) * 0.09;

    // Caustic glimpse of the interior, kept darker toward the core.
    surface += fuchsia * pow(smoothstep(0.52, 1.0, vFlow), 3.0) * 0.14;
    float vein = smoothstep(0.58, 1.0, sin(vDisp * 26.0 + vFlow * 6.0) * 0.5 + 0.5);
    surface += mix(fuchsia, cyan, 0.35) * vein * 0.13;

    // Slow marbled plume: enough internal texture to avoid a flat ball,
    // still low-contrast.
    float plume = sin(
      vWorldPos.y * 3.1
      - vWorldPos.x * 1.7
      + uTime * 0.22
      + vFlow * 4.0
    ) * 0.5 + 0.5;
    surface += mix(cyan, fuchsia, 0.62) * smoothstep(0.55, 1.0, plume) * 0.095;

    // Speaking injects warm spectral flecks near the crests only.
    surface += warm * uState.w * smoothstep(0.68, 1.0, vFlow) * 0.6;

    // Listening cools the rim; processing adds a cold interference shimmer.
    surface += cyan * uState.y * fresnel * 0.42;
    surface += vec3(0.14, 0.20, 0.42) * uState.z * smoothstep(0.5, 1.0, vFlow) * 0.36;

    // Deep translucent body: the centre recedes while the membrane edge
    // carries the light.
    surface *= mix(0.68, 1.0, smoothstep(0.05, 0.9, geoFresnel));

    // Internal light leans toward the cursor without moving the orb.
    vec3 pointerDir = normalize(vec3(uPointer, 0.95));
    float pointerLight = pow(max(dot(normal, pointerDir), 0.0), 2.6);
    surface += mix(cyan, fuchsia, 0.55) * pointerLight * uPointerStrength * 0.26;
    surface += warm * pointerLight * uPointerStrength * 0.08;

    // Short, bounded click bloom that follows the same edge geometry.
    surface += fuchsia * uClickEnergy * pow(geoFresnel, 2.0) * 0.35;

    // Luminous boundary - the object's strongest read is its edge.
    surface += cyan * pow(geoFresnel, 2.4) * 0.24;
    surface += mix(fuchsia, cyan, 0.35) * pow(geoFresnel, 1.35) * (1.02 + uState.w * 0.28);
    surface += mix(fuchsia, cyan, 0.3) * pow(geoFresnel, 4.5) * 0.72;

    // Never a plastic specular highlight; the membrane stays translucent.
    float alpha = mix(0.26, 0.94, pow(geoFresnel, 0.65)) * uFocusDim;
    alpha *= mix(0.9, 1.0, uDarkMix);

    gl_FragColor = vec4(surface, clamp(alpha, 0.0, 1.0));
  }
`;

export const ORB_INNER_VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  uniform vec4 uState;

  varying vec3 vNormalW;
  varying vec3 vPosW;
  varying float vFlow;

  void main() {
    vec3 dir = normalize(position);
    float turbulence = sin(dir.y * 4.2 + uTime * 0.28)
      * cos(dir.x * 3.6 - uTime * 0.18)
      * 0.5 + 0.5;
    float push = 1.0 + turbulence * 0.04 + uState.w * 0.025;

    vec3 displaced = dir * push * 0.72;
    vec4 worldPosition = modelMatrix * vec4(displaced, 1.0);

    vNormalW = normalize(mat3(modelMatrix) * dir);
    vPosW = worldPosition.xyz;
    vFlow = turbulence * 0.5 + 0.5;

    gl_Position = projectionMatrix * viewMatrix * worldPosition;
  }
`;

export const ORB_INNER_FRAGMENT_SHADER = /* glsl */ `
  uniform float uDarkMix;
  uniform float uFocusDim;
  uniform vec4 uState;

  varying vec3 vNormalW;
  varying vec3 vPosW;
  varying float vFlow;

  void main() {
    vec3 viewDir = normalize(cameraPosition - vPosW);
    float core = pow(max(dot(normalize(vNormalW), viewDir), 0.0), 1.4);

    vec3 warmCore = vec3(1.0, 0.78, 0.46);
    vec3 violetCore = vec3(0.85, 0.30, 0.95);
    vec3 icyCore = vec3(0.45, 0.82, 1.0);

    vec3 color = mix(violetCore, warmCore, smoothstep(0.35, 1.0, vFlow) * (0.4 + uState.w * 0.42));
    color = mix(color, icyCore, uState.y * (1.0 - vFlow) * 0.62);
    color += vec3(0.46, 0.18, 0.54) * pow(core, 3.0);
    color = mix(color, vec3(0.98, 0.86, 0.82), pow(core, 5.0) * 0.26);

    // Soft, edgeless core so the nucleus reads as depth rather than a second
    // sphere inside the membrane.
    float alpha = (0.06 + pow(core, 1.7) * 0.44 + uState.w * 0.08) * uFocusDim;
    alpha *= mix(0.85, 1.0, uDarkMix);

    gl_FragColor = vec4(color, clamp(alpha, 0.0, 1.0));
  }
`;

export const ORB_ECHO_VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  uniform vec4 uState;
  uniform float uTransition;

  varying float vAngle;
  varying float vEnergy;

  void main() {
    float angle = atan(position.y, position.x);
    vAngle = angle;

    float wave =
      sin(angle * 5.0 - uTime * 1.1) * 0.015 * uState.x +
      sin(angle * 7.0 + uTime * 1.9) * 0.024 * uState.y +
      sin(angle * 9.0 + uTime * 1.6) * 0.026 * uState.z +
      sin(angle * 11.0 - uTime * 2.6) * 0.036 * uState.w +
      sin(angle * 4.0 + uTime * 0.8) * 0.028 * uTransition;

    vec3 radial = normalize(vec3(position.xy, 0.0));
    vec3 displaced = position + radial * wave;
    displaced.z += sin(angle * 3.0 + uTime * 0.7) * (0.012 + 0.03 * uState.w);

    vEnergy = clamp(abs(wave) * 14.0, 0.0, 1.0);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(displaced, 1.0);
  }
`;

export const ORB_ECHO_FRAGMENT_SHADER = /* glsl */ `
  uniform float uDarkMix;
  uniform float uFocusDim;
  uniform vec4 uState;
  uniform float uClickEnergy;

  varying float vAngle;
  varying float vEnergy;

  void main() {
    vec3 fuchsia = vec3(0.92, 0.36, 0.99);
    vec3 cyan = vec3(0.42, 0.78, 1.0);
    vec3 warm = vec3(1.0, 0.68, 0.34);

    vec3 color = mix(fuchsia, cyan, 0.35 + 0.35 * sin(vAngle * 2.0 + 1.2));
    color = mix(color, warm, uState.w * vEnergy * 0.45);

    float alpha = (0.13 + uState.w * 0.06 + vEnergy * 0.16 + uClickEnergy * 0.12)
      * mix(0.7, 1.0, uDarkMix)
      * uFocusDim;

    gl_FragColor = vec4(color, clamp(alpha, 0.0, 0.7));
  }
`;

export const ORB_PARTICLE_VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uPixelRatio;
  uniform vec4 uState;
  uniform float uTransition;
  uniform vec2 uPointer;
  uniform float uPointerStrength;

  attribute float aSeed;
  attribute float aLayer;

  varying float vAlpha;
  varying float vTone;
  varying float vWarm;

  void main() {
    vec3 basePos = position;
    float radius = length(basePos);
    vec3 dir = normalize(basePos);

    float orbitSpeed = 0.06
      + uState.z * 0.22
      + uState.w * 0.11
      + uState.y * 0.08;
    float angle = uTime * orbitSpeed * (0.6 + aSeed * 0.8) + aLayer * 1.6;
    float c = cos(angle);
    float s = sin(angle);

    vec3 rotated = normalize(vec3(
      dir.x * c - dir.z * s,
      dir.y + sin(uTime * 0.4 + aSeed * 6.2831) * 0.03,
      dir.x * s + dir.z * c
    ));

    // Bands flatten during processing; listening draws particles inward.
    float flatten = 1.0 - uState.z * 0.28 * (aLayer - 0.5);
    rotated.y *= flatten;

    float stateRadius =
      1.0 * uState.x +
      (0.90 + 0.02 * sin(uTime * 1.4 + aSeed * 8.0)) * uState.y +
      (0.95 + 0.04 * sin(uTime * 2.0 + aLayer * 4.0)) * uState.z +
      (1.03 + 0.05 * sin(uTime * 2.2 + aSeed * 10.0)) * uState.w +
      1.05 * uTransition;

    float target = radius * stateRadius;
    vec3 offset = rotated * target;
    // Gentle GPU-side attraction toward the local cursor.
    offset.xy += uPointer * uPointerStrength * 0.2 * (1.0 - aLayer * 0.3);

    vec4 mvPosition = modelViewMatrix * vec4(offset, 1.0);
    gl_Position = projectionMatrix * mvPosition;

    float sizeBase = mix(6.0, 12.5, aSeed);
    float boost = 1.0 + uState.w * 0.35 + uState.y * 0.15;
    gl_PointSize = clamp(
      (sizeBase * boost * uPixelRatio) / max(-mvPosition.z, 1.3),
      1.0,
      11.0
    );

    vAlpha = (0.24 + 0.5 * (0.5 + 0.5 * sin(uTime * 1.1 + aSeed * 6.2831)))
      * (0.55 + uState.w * 0.35 + uState.z * 0.2);
    vTone = aSeed;
    vWarm = smoothstep(0.6, 1.0, aSeed) * uState.w;
  }
`;

export const ORB_PARTICLE_FRAGMENT_SHADER = /* glsl */ `
  uniform float uDarkMix;
  uniform float uFocusDim;

  varying float vAlpha;
  varying float vTone;
  varying float vWarm;

  void main() {
    float dist = length(gl_PointCoord - vec2(0.5));
    if (dist > 0.5) discard;

    float soft = smoothstep(0.5, 0.06, dist);
    vec3 plum = mix(vec3(0.55, 0.10, 0.62), vec3(0.95, 0.52, 1.0), uDarkMix);
    vec3 cyan = mix(vec3(0.14, 0.30, 0.62), vec3(0.55, 0.82, 1.0), uDarkMix);
    vec3 warm = vec3(1.0, 0.70, 0.36);

    vec3 color = mix(plum, cyan, vTone);
    color = mix(color, warm, vWarm);

    gl_FragColor = vec4(color, soft * vAlpha * uFocusDim);
  }
`;
