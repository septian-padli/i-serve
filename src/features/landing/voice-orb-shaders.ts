/**
 * Custom GLSL shaders for the procedural i-serve AI Voice Orb.
 * Sculpted harmonic surface displacement, Fresnel rim luminescence, and spectral
 * color depth driven uniformly without per-frame allocations.
 */

export const ORB_CORE_VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uDarkMix;
  uniform float uIdleWeight;
  uniform float uListenWeight;
  uniform float uProcessWeight;
  uniform float uSpeakWeight;
  uniform float uTransitionWeight;
  uniform vec2 uPointer;

  varying vec3 vNormal;
  varying float vDisplacement;
  varying float vFresnel;
  varying float vRibbon;

  float acousticHarmonic(vec3 p, float t) {
    float n1 = sin(p.x * 2.8 + t * 1.1) * cos(p.y * 2.6 - t * 0.85) * sin(p.z * 3.0 + t * 0.7);
    float n2 = sin(p.y * 4.8 - t * 1.65) * cos(p.z * 4.4 + t * 1.3);
    return n1 * 0.65 + n2 * 0.35;
  }

  void main() {
    vec3 dir = normalize(position);

    // Refined, sleek harmonic displacements (avoids bulbous silhouettes)
    float idleWave = acousticHarmonic(dir, uTime * 0.55) * 0.026;
    float listenWave = sin(dir.y * 7.0 - uTime * 3.0) * 0.036 + acousticHarmonic(dir * 1.2, uTime * 1.1) * 0.032;
    float processWave = sin(atan(dir.z, dir.x) * 4.0 + uTime * 3.2) * cos(dir.y * 4.5 - uTime * 1.9) * 0.048;
    float speakWave = acousticHarmonic(dir * 1.45, uTime * 2.0) * 0.072 + sin(length(dir.xy) * 9.0 - uTime * 4.4) * 0.032;
    float transitionWave = sin(dir.x * 3.8 + uTime * 1.4) * sin(dir.z * 3.8 - uTime * 1.2) * 0.055;

    float disp =
      idleWave * uIdleWeight +
      listenWave * uListenWeight +
      processWave * uProcessWeight +
      speakWave * uSpeakWeight +
      transitionWave * uTransitionWeight;

    float pointerInfluence = dot(dir.xy, uPointer) * 0.03;
    vec3 displaced = position + normal * (disp + pointerInfluence);

    vec4 worldPosition = modelMatrix * vec4(displaced, 1.0);
    vec3 worldNormal = normalize(mat3(modelMatrix) * normal);
    vec3 viewDir = normalize(cameraPosition - worldPosition.xyz);

    vNormal = worldNormal;
    vDisplacement = disp;
    vFresnel = pow(1.0 - max(dot(worldNormal, viewDir), 0.0), 2.6);
    vRibbon = 0.5 + 0.5 * sin(dir.y * 5.2 + dir.x * 3.4 - uTime * 1.35 + disp * 14.0);

    gl_Position = projectionMatrix * viewMatrix * worldPosition;
  }
`;

export const ORB_CORE_FRAGMENT_SHADER = /* glsl */ `
  uniform float uDarkMix;
  uniform float uFocusDim;
  uniform float uIdleWeight;
  uniform float uListenWeight;
  uniform float uProcessWeight;
  uniform float uSpeakWeight;
  uniform float uTransitionWeight;

  varying vec3 vNormal;
  varying float vDisplacement;
  varying float vFresnel;
  varying float vRibbon;

  void main() {
    // Recognizable i-serve plum/fuchsia + deep indigo + spectral champagne accents
    vec3 porcelain = vec3(0.96, 0.94, 0.99);
    vec3 obsidian = vec3(0.06, 0.04, 0.14);
    vec3 plumDeep = vec3(0.45, 0.08, 0.56);
    vec3 fuchsiaRim = vec3(0.86, 0.38, 0.96);
    vec3 indigoDeep = vec3(0.12, 0.22, 0.62);
    vec3 skyListen = vec3(0.38, 0.68, 0.99);
    vec3 warmChampagne = vec3(0.96, 0.72, 0.36);

    float waveBand = smoothstep(-0.045, 0.065, vDisplacement);
    float verticalGrad = smoothstep(-1.0, 1.0, vNormal.y);

    // Light environment: luminous alabaster pearl with plum & indigo depth
    vec3 lightBody = mix(indigoDeep, plumDeep, verticalGrad * 0.75 + 0.15);
    lightBody = mix(porcelain, lightBody, 0.35 + vFresnel * 0.65);

    // Dark environment: deep velvet obsidian core with sculptural acoustic ribbons
    vec3 darkBody = mix(obsidian, indigoDeep, verticalGrad * 0.55 + 0.1);
    darkBody = mix(darkBody, plumDeep, vRibbon * 0.45);

    vec3 surface = mix(lightBody, darkBody, uDarkMix);

    vec3 stateRim =
      fuchsiaRim * uIdleWeight +
      skyListen * uListenWeight +
      mix(indigoDeep, fuchsiaRim, 0.65) * uProcessWeight +
      mix(fuchsiaRim, warmChampagne, waveBand * 0.55) * uSpeakWeight +
      mix(plumDeep, skyListen, 0.45) * uTransitionWeight;

    // Luminous meridian ribbon + crisp Fresnel edge glow
    surface = mix(surface, stateRim, vRibbon * (0.22 + uSpeakWeight * 0.28 + uListenWeight * 0.22));
    surface += stateRim * vFresnel * (0.62 + uDarkMix * 0.55);

    // Clean upper-left studio specular key light
    vec3 keyLight = normalize(vec3(-0.45, 0.72, 0.68));
    float spec = pow(max(dot(normalize(vNormal), keyLight), 0.0), 26.0);
    surface += vec3(1.0, 0.97, 1.0) * spec * mix(0.42, 0.24, uDarkMix);

    float baseAlpha = mix(0.84, 0.95, vFresnel + waveBand * 0.2);
    gl_FragColor = vec4(surface, clamp(baseAlpha * uFocusDim, 0.0, 1.0));
  }
`;

export const ORB_HALO_VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uListenWeight;
  uniform float uProcessWeight;
  uniform float uSpeakWeight;
  uniform float uTransitionWeight;

  varying float vAngle;
  varying float vEnergy;

  void main() {
    float angle = atan(position.y, position.x);
    vAngle = angle;

    float ringWave =
      sin(angle * 6.0 - uTime * 2.2) * 0.025 * uListenWeight +
      sin(angle * 10.0 + uTime * 3.8) * 0.032 * uProcessWeight +
      (sin(angle * 8.0 + uTime * 3.4) + cos(angle * 12.0 - uTime * 2.4)) * 0.038 * uSpeakWeight +
      sin(angle * 4.0 + uTime * 1.4) * 0.04 * uTransitionWeight;

    vec3 radial = normalize(vec3(position.xy, 0.0));
    vec3 displaced = position + radial * ringWave;
    displaced.z += sin(angle * 3.0 + uTime * 1.4) * (0.025 + 0.05 * uSpeakWeight);

    vEnergy = abs(ringWave) * 10.0;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(displaced, 1.0);
  }
`;

export const ORB_HALO_FRAGMENT_SHADER = /* glsl */ `
  uniform float uDarkMix;
  uniform float uFocusDim;
  uniform float uListenWeight;
  uniform float uSpeakWeight;

  varying float vAngle;
  varying float vEnergy;

  void main() {
    vec3 plum = vec3(0.75, 0.22, 0.85);
    vec3 sky = vec3(0.45, 0.72, 0.99);
    vec3 amber = vec3(0.96, 0.72, 0.36);

    vec3 color = mix(plum, sky, uListenWeight * 0.7 + 0.25 * (0.5 + 0.5 * sin(vAngle * 2.0)));
    color = mix(color, amber, clamp(uSpeakWeight * vEnergy * 0.65, 0.0, 0.55));

    float alpha = (mix(0.28, 0.55, uDarkMix) + clamp(vEnergy * 0.25, 0.0, 0.3)) * uFocusDim;
    gl_FragColor = vec4(color, clamp(alpha, 0.0, 0.85));
  }
`;

export const ORB_PARTICLE_VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uPixelRatio;
  uniform float uDarkMix;
  uniform float uIdleWeight;
  uniform float uListenWeight;
  uniform float uProcessWeight;
  uniform float uSpeakWeight;
  uniform float uTransitionWeight;
  uniform vec2 uPointer;

  attribute float aSeed;
  attribute float aLayer;

  varying float vAlpha;
  varying float vTone;

  void main() {
    vec3 basePos = position;
    float radius = length(basePos);
    vec3 dir = normalize(basePos);

    float swirlSpeed = 0.14 + uProcessWeight * 0.48 + uSpeakWeight * 0.26 + uTransitionWeight * 0.22;
    float angle = uTime * swirlSpeed * (0.65 + aSeed * 0.7) + aLayer * 1.2;
    float c = cos(angle);
    float s = sin(angle);
    vec3 rotated = vec3(
      dir.x * c - dir.z * s,
      dir.y + sin(uTime * 0.85 + aSeed * 6.2831) * 0.06,
      dir.x * s + dir.z * c
    );
    rotated = normalize(rotated);

    float targetRadius = radius * (
      1.0 * uIdleWeight +
      (0.92 + 0.06 * sin(uTime * 2.4 + aSeed * 8.0)) * uListenWeight +
      (0.84 + 0.08 * sin(uTime * 3.4 + aLayer * 4.0)) * uProcessWeight +
      (1.04 + 0.12 * sin(uTime * 3.8 + aSeed * 10.0)) * uSpeakWeight +
      1.14 * uTransitionWeight
    );

    vec3 worldOffset = rotated * targetRadius;
    worldOffset.xy += uPointer * (0.08 * (1.0 - aLayer * 0.4));

    vec4 mvPosition = modelViewMatrix * vec4(worldOffset, 1.0);
    gl_Position = projectionMatrix * mvPosition;

    float sizeBase = mix(12.0, 18.0, aSeed);
    float speakBoost = 1.0 + uSpeakWeight * 0.28;
    gl_PointSize = clamp((sizeBase * speakBoost * uPixelRatio) / max(-mvPosition.z, 1.2), 1.5, 13.0);

    vAlpha = mix(0.28, 0.72, uDarkMix) * (0.45 + 0.55 * sin(uTime * 1.4 + aSeed * 6.2831) * 0.5 + 0.5);
    vTone = aSeed;
  }
`;

export const ORB_PARTICLE_FRAGMENT_SHADER = /* glsl */ `
  uniform float uDarkMix;
  uniform float uFocusDim;
  uniform float uListenWeight;
  uniform float uSpeakWeight;

  varying float vAlpha;
  varying float vTone;

  void main() {
    float dist = length(gl_PointCoord - vec2(0.5));
    if (dist > 0.5) discard;
    float soft = smoothstep(0.5, 0.08, dist);

    vec3 plum = mix(vec3(0.64, 0.11, 0.69), vec3(0.91, 0.49, 0.98), uDarkMix);
    vec3 indigo = mix(vec3(0.12, 0.23, 0.54), vec3(0.55, 0.77, 0.99), uDarkMix);
    vec3 amber = vec3(0.96, 0.70, 0.32);

    vec3 color = mix(plum, indigo, vTone);
    color = mix(color, amber, uSpeakWeight * 0.32 * smoothstep(0.65, 1.0, vTone));
    color = mix(color, indigo, uListenWeight * 0.35);

    gl_FragColor = vec4(color, soft * vAlpha * uFocusDim);
  }
`;
