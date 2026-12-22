'use client';

import * as React from 'react';
import { cn } from '@/lib/ui/cn';

const DEFAULT_STATIC_BARS = [
  0.22, 0.38, 0.62, 0.45, 0.78, 0.56, 0.34, 0.68, 0.9, 0.72, 0.48, 0.84, 0.64,
  0.36, 0.58, 0.92, 0.76, 0.42, 0.66, 0.52, 0.8, 0.96, 0.6, 0.38, 0.74, 0.5,
  0.86, 0.64, 0.4, 0.7, 0.88, 0.54, 0.32, 0.62, 0.46, 0.78, 0.58, 0.3, 0.5,
  0.26,
];

function resolveCanvasColor(
  el: HTMLElement | null,
  color?: string,
  fallback = '#10b981',
): string {
  if (!color) {
    if (!el) return fallback;
    return getComputedStyle(el).color || fallback;
  }
  const trimmed = color.trim();
  if (trimmed.startsWith('var(') && el) {
    const varName = trimmed.slice(4, -1).split(',')[0]?.trim();
    if (varName) {
      const resolved = getComputedStyle(el).getPropertyValue(varName).trim();
      if (resolved) return resolved;
    }
  }
  return trimmed;
}

function drawRoundedBar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
) {
  const safeRadius = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(x, y, width, height, safeRadius);
  } else {
    ctx.rect(x, y, width, height);
  }
  ctx.fill();
}

export interface WaveformProps extends React.HTMLAttributes<HTMLDivElement> {
  data?: number[];
  barWidth?: number;
  barGap?: number;
  barRadius?: number;
  barColor?: string;
  height?: number;
  fadeEdges?: boolean;
  progress?: number;
  onSeek?: (ratio: number) => void;
  interactive?: boolean;
}

/**
 * Static or progress-aware waveform bar renderer modeled after ElevenLabs UI.
 * Supports optional click/keyboard seeking when `interactive` is true.
 */
export function Waveform({
  data = DEFAULT_STATIC_BARS,
  barWidth = 4,
  barGap = 3,
  barRadius = 999,
  barColor,
  height = 56,
  fadeEdges = true,
  progress = 0,
  onSeek,
  interactive = false,
  className,
  ...props
}: WaveformProps) {
  const containerRef = React.useRef<HTMLDivElement | null>(null);
  const canvasRef = React.useRef<HTMLCanvasElement | null>(null);
  const clampedProgress = Math.max(0, Math.min(1, progress));

  React.useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    const render = () => {
      const rect = container.getBoundingClientRect();
      const width = Math.max(
        1,
        Math.round(container.clientWidth || rect.width),
      );
      const dpr = window.devicePixelRatio || 1;
      const targetW = Math.round(width * dpr);
      const targetH = Math.round(height * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }
      canvas.style.width = '100%';
      canvas.style.height = '100%';

      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, width, height);

      const step = barWidth + barGap;
      const barCount = Math.max(8, Math.floor(width / step));
      const startX = (width - (barCount * step - barGap)) / 2;
      const activeColor = resolveCanvasColor(container, barColor);
      const centerY = height / 2;
      const minBarHeight = Math.max(4, height * 0.14);

      for (let i = 0; i < barCount; i++) {
        const sampleIndex = Math.floor((i / barCount) * data.length);
        const sample = Math.max(
          0.12,
          Math.min(
            1,
            data[sampleIndex] ??
              DEFAULT_STATIC_BARS[i % DEFAULT_STATIC_BARS.length] ??
              0.3,
          ),
        );
        const barHeight = Math.max(minBarHeight, sample * (height * 0.86));
        const x = startX + i * step;
        const y = centerY - barHeight / 2;
        const ratio = i / Math.max(1, barCount - 1);

        let alpha = ratio <= clampedProgress && clampedProgress > 0 ? 1 : 0.28;
        if (fadeEdges) {
          const edge = Math.min(ratio, 1 - ratio);
          if (edge < 0.08) alpha *= Math.max(0.25, edge / 0.08);
        }

        ctx.globalAlpha = alpha;
        ctx.fillStyle = activeColor;
        drawRoundedBar(ctx, x, y, barWidth, barHeight, barRadius);
      }
      ctx.globalAlpha = 1;
    };

    render();
    const observer =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(render) : null;
    observer?.observe(container);
    return () => observer?.disconnect();
  }, [
    barColor,
    barGap,
    barRadius,
    barWidth,
    clampedProgress,
    data,
    fadeEdges,
    height,
  ]);

  const handlePointer = (event: React.MouseEvent<HTMLDivElement>) => {
    if (!interactive || !onSeek) return;
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = Math.max(
      0,
      Math.min(1, (event.clientX - rect.left) / rect.width),
    );
    onSeek(ratio);
  };

  return (
    <div
      ref={containerRef}
      data-slot="waveform"
      onClick={interactive ? handlePointer : undefined}
      style={{ height }}
      className={cn(
        'relative w-full select-none overflow-hidden',
        interactive && 'cursor-pointer',
        className,
      )}
      {...props}
    >
      <canvas ref={canvasRef} aria-hidden="true" className="block size-full" />
    </div>
  );
}

export interface ScrollingWaveformProps extends React.HTMLAttributes<HTMLDivElement> {
  active?: boolean;
  speed?: number;
  barWidth?: number;
  barGap?: number;
  barRadius?: number;
  barColor?: string;
  height?: number;
  fadeEdges?: boolean;
}

/**
 * Animated scrolling waveform for active question audio playback and ambient states.
 * Respects `prefers-reduced-motion`.
 */
export function ScrollingWaveform({
  active = false,
  speed = 1,
  barWidth = 4,
  barGap = 3,
  barRadius = 999,
  barColor,
  height = 56,
  fadeEdges = true,
  className,
  ...props
}: ScrollingWaveformProps) {
  const containerRef = React.useRef<HTMLDivElement | null>(null);
  const canvasRef = React.useRef<HTMLCanvasElement | null>(null);
  const phaseRef = React.useRef(0);

  React.useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    let rafId: number | null = null;
    let lastTime = performance.now();

    const drawFrame = (now: number) => {
      const dt = Math.min(0.05, Math.max(0, (now - lastTime) / 1000));
      lastTime = now;
      if (active && !prefersReducedMotion) {
        phaseRef.current += dt * speed * 3.4;
      }

      const rect = container.getBoundingClientRect();
      const width = Math.max(
        1,
        Math.round(container.clientWidth || rect.width),
      );
      const dpr = window.devicePixelRatio || 1;
      const targetW = Math.round(width * dpr);
      const targetH = Math.round(height * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }
      canvas.style.width = '100%';
      canvas.style.height = '100%';

      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      const step = barWidth + barGap;
      const barCount = Math.max(8, Math.floor(width / step));
      const startX = (width - (barCount * step - barGap)) / 2;
      const activeColor = resolveCanvasColor(container, barColor);
      const centerY = height / 2;
      const phase = phaseRef.current;

      for (let i = 0; i < barCount; i++) {
        const ratio = i / Math.max(1, barCount - 1);
        const seed = DEFAULT_STATIC_BARS[i % DEFAULT_STATIC_BARS.length] ?? 0.4;
        const wave = active
          ? 0.25 +
            0.35 * Math.abs(Math.sin(phase + i * 0.42)) +
            0.35 * Math.abs(Math.cos(phase * 0.65 - i * 0.27))
          : 0.14 + seed * 0.24;
        const barHeight = Math.max(4, Math.min(1, wave) * (height * 0.86));
        const x = startX + i * step;
        const y = centerY - barHeight / 2;

        let alpha = active ? 0.92 : 0.34;
        if (fadeEdges) {
          const edge = Math.min(ratio, 1 - ratio);
          if (edge < 0.12) alpha *= Math.max(0.18, edge / 0.12);
        }

        ctx.globalAlpha = alpha;
        ctx.fillStyle = activeColor;
        drawRoundedBar(ctx, x, y, barWidth, barHeight, barRadius);
      }
      ctx.globalAlpha = 1;

      if (active && !prefersReducedMotion) {
        rafId = requestAnimationFrame(drawFrame);
      }
    };

    drawFrame(performance.now());
    const observer =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => drawFrame(performance.now()))
        : null;
    observer?.observe(container);

    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      observer?.disconnect();
    };
  }, [active, barColor, barGap, barRadius, barWidth, fadeEdges, height, speed]);

  return (
    <div
      ref={containerRef}
      data-slot="scrolling-waveform"
      data-active={active ? 'true' : 'false'}
      style={{ height }}
      className={cn('relative w-full select-none overflow-hidden', className)}
      {...props}
    >
      <canvas ref={canvasRef} aria-hidden="true" className="block size-full" />
    </div>
  );
}

interface MediaElementAnalyserEntry {
  audioContext: AudioContext;
  source: MediaElementAudioSourceNode;
  analyser: AnalyserNode;
  dataArray: Uint8Array<ArrayBuffer>;
}

const mediaElementAnalyserCache = new WeakMap<
  HTMLAudioElement,
  MediaElementAnalyserEntry
>();

function canSafelyAnalyzeAudioElement(el: HTMLAudioElement): boolean {
  const src = el.currentSrc || el.getAttribute('src') || '';
  if (!src) return false;
  if (src.startsWith('blob:') || src.startsWith('data:')) return true;
  if (el.crossOrigin) return true;
  try {
    const resolved = new URL(src, window.location.href);
    return resolved.origin === window.location.origin;
  } catch {
    return false;
  }
}

function getOrCreateMediaElementAnalyser(
  el: HTMLAudioElement,
): MediaElementAnalyserEntry | null {
  if (typeof AudioContext === 'undefined') return null;
  const cached = mediaElementAnalyserCache.get(el);
  if (cached) return cached;
  if (!canSafelyAnalyzeAudioElement(el)) return null;

  try {
    const audioContext = new AudioContext();
    const analyser = audioContext.createAnalyser();
    analyser.fftSize = 256;
    analyser.smoothingTimeConstant = 0.78;
    const source = audioContext.createMediaElementSource(el);
    source.connect(analyser);
    analyser.connect(audioContext.destination);
    const dataArray = new Uint8Array(
      new ArrayBuffer(analyser.frequencyBinCount),
    );
    const entry: MediaElementAnalyserEntry = {
      audioContext,
      source,
      analyser,
      dataArray,
    };
    mediaElementAnalyserCache.set(el, entry);
    return entry;
  } catch {
    return null;
  }
}

export interface LiveWaveformProps extends React.HTMLAttributes<HTMLDivElement> {
  active?: boolean;
  mode?: 'scrolling' | 'static';
  stream?: MediaStream | null;
  audioElement?: HTMLAudioElement | null;
  barWidth?: number;
  barGap?: number;
  barRadius?: number;
  barColor?: string;
  height?: number;
  fadeEdges?: boolean;
  sensitivity?: number;
}

/**
 * ElevenLabs-style real-time waveform powered by Web Audio AnalyserNode.
 * Reacts strictly to real microphone (`stream`) or media playback (`audioElement`)
 * signal; stays flat when idle, silent, or when Web Audio analysis is unavailable
 * (e.g. cross-origin audio without CORS).
 */
export function LiveWaveform({
  active = false,
  mode = 'static',
  stream = null,
  audioElement = null,
  barWidth = 4,
  barGap = 3,
  barRadius = 999,
  barColor,
  height = 64,
  fadeEdges = true,
  sensitivity = 1.6,
  className,
  ...props
}: LiveWaveformProps) {
  const containerRef = React.useRef<HTMLDivElement | null>(null);
  const canvasRef = React.useRef<HTMLCanvasElement | null>(null);
  const historyRef = React.useRef<number[]>([]);
  const staticLevelsRef = React.useRef<number[]>([]);

  React.useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    let ownsAudioContext = false;
    let audioContext: AudioContext | null = null;
    let analyser: AnalyserNode | null = null;
    let streamSource: MediaStreamAudioSourceNode | null = null;
    let dataArray: Uint8Array<ArrayBuffer> | null = null;

    if (active && stream && typeof AudioContext !== 'undefined') {
      try {
        audioContext = new AudioContext();
        ownsAudioContext = true;
        analyser = audioContext.createAnalyser();
        analyser.fftSize = 256;
        analyser.smoothingTimeConstant = 0.78;
        streamSource = audioContext.createMediaStreamSource(stream);
        streamSource.connect(analyser);
        dataArray = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
      } catch {
        audioContext = null;
        ownsAudioContext = false;
        analyser = null;
        streamSource = null;
        dataArray = null;
      }
    } else if (active && audioElement) {
      const entry = getOrCreateMediaElementAnalyser(audioElement);
      if (entry) {
        audioContext = entry.audioContext;
        analyser = entry.analyser;
        dataArray = entry.dataArray;
        if (audioContext.state === 'suspended') {
          void audioContext.resume().catch(() => {});
        }
      }
    }

    let rafId: number | null = null;

    const draw = () => {
      const rect = container.getBoundingClientRect();
      const width = Math.max(
        1,
        Math.round(container.clientWidth || rect.width),
      );
      const dpr = window.devicePixelRatio || 1;
      const targetW = Math.round(width * dpr);
      const targetH = Math.round(height * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }
      canvas.style.width = '100%';
      canvas.style.height = '100%';

      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      const step = barWidth + barGap;
      const barCount = Math.max(12, Math.floor(width / step));
      const startX = (width - (barCount * step - barGap)) / 2;
      const activeColor = resolveCanvasColor(container, barColor);
      const centerY = height / 2;
      const flatBarHeight = 3;

      let hasLiveSignal = false;

      if (active && analyser && dataArray) {
        analyser.getByteFrequencyData(dataArray);
        hasLiveSignal = true;
      }

      if (mode === 'static') {
        const levels = staticLevelsRef.current;
        if (levels.length !== barCount) {
          levels.length = barCount;
          levels.fill(0);
        }

        const halfCount = Math.ceil(barCount / 2);
        // Focus on the speech/voice frequency range (~first 60% of FFT bins).
        const usableBins =
          hasLiveSignal && dataArray
            ? Math.max(1, Math.floor(dataArray.length * 0.6))
            : 1;

        let anyNonZero = false;
        for (let i = 0; i < barCount; i++) {
          let target = 0;
          if (hasLiveSignal && dataArray) {
            const distFromCenter = Math.abs(i - (barCount - 1) / 2);
            const normalizedDist = distFromCenter / Math.max(1, halfCount);
            const binStart = Math.floor(normalizedDist * usableBins);
            const binEnd = Math.min(
              usableBins,
              Math.max(
                binStart + 1,
                Math.floor(
                  ((distFromCenter + 1) / Math.max(1, halfCount)) * usableBins,
                ),
              ),
            );
            let sum = 0;
            for (let b = binStart; b < binEnd; b++) {
              sum += dataArray[b] ?? 0;
            }
            const raw = sum / Math.max(1, binEnd - binStart) / 255;
            // Subtle noise gate so faint room floor stays flat.
            const gated = raw < 0.035 ? 0 : (raw - 0.035) / 0.965;
            target = Math.min(1, gated * sensitivity);
          }

          const current = levels[i] ?? 0;
          const smoothing = target > current ? 0.42 : 0.18;
          const next = current + (target - current) * smoothing;
          levels[i] = next < 0.004 ? 0 : next;
          if (levels[i]! > 0) anyNonZero = true;
        }

        for (let i = 0; i < barCount; i++) {
          const ratio = i / Math.max(1, barCount - 1);
          const value = levels[i] ?? 0;
          const barHeight = Math.max(flatBarHeight, value * (height * 0.88));
          const x = startX + i * step;
          const y = centerY - barHeight / 2;

          let alpha = value > 0.02 ? 0.45 + value * 0.5 : 0.3;
          if (fadeEdges) {
            const edge = Math.min(ratio, 1 - ratio);
            if (edge < 0.1) alpha *= Math.max(0.2, edge / 0.1);
          }

          ctx.globalAlpha = alpha;
          ctx.fillStyle = activeColor;
          drawRoundedBar(ctx, x, y, barWidth, barHeight, barRadius);
        }
        ctx.globalAlpha = 1;

        if (!prefersReducedMotion && (active || anyNonZero)) {
          rafId = requestAnimationFrame(draw);
        }
        return;
      }

      // Scrolling mode: real signal history only, flat when inactive/silent.
      if (hasLiveSignal && dataArray) {
        let sum = 0;
        for (let i = 0; i < dataArray.length; i++) sum += dataArray[i] ?? 0;
        const raw = sum / Math.max(1, dataArray.length) / 255;
        const gated =
          raw < 0.03
            ? 0
            : Math.min(1, ((raw - 0.03) / 0.97) * sensitivity * 1.4);
        historyRef.current.push(gated);
        if (historyRef.current.length > barCount) {
          historyRef.current = historyRef.current.slice(-barCount);
        }
      } else {
        historyRef.current = [];
      }

      const history = historyRef.current;

      for (let i = 0; i < barCount; i++) {
        const ratio = i / Math.max(1, barCount - 1);
        const histIdx = i - (barCount - history.length);
        const value =
          hasLiveSignal && histIdx >= 0 ? (history[histIdx] ?? 0) : 0;
        const barHeight = Math.max(flatBarHeight, value * (height * 0.88));
        const x = startX + i * step;
        const y = centerY - barHeight / 2;

        let alpha = value > 0.02 ? 0.45 + value * 0.5 : 0.3;
        if (fadeEdges) {
          const edge = Math.min(ratio, 1 - ratio);
          if (edge < 0.1) alpha *= Math.max(0.2, edge / 0.1);
        }

        ctx.globalAlpha = alpha;
        ctx.fillStyle = activeColor;
        drawRoundedBar(ctx, x, y, barWidth, barHeight, barRadius);
      }
      ctx.globalAlpha = 1;

      if (active && !prefersReducedMotion && hasLiveSignal) {
        rafId = requestAnimationFrame(draw);
      }
    };

    draw();
    const observer =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(draw) : null;
    observer?.observe(container);

    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      observer?.disconnect();
      streamSource?.disconnect();
      if (ownsAudioContext && audioContext && audioContext.state !== 'closed') {
        void audioContext.close().catch(() => {});
      }
    };
  }, [
    active,
    audioElement,
    barColor,
    barGap,
    barRadius,
    barWidth,
    fadeEdges,
    height,
    mode,
    sensitivity,
    stream,
  ]);

  return (
    <div
      ref={containerRef}
      data-slot="live-waveform"
      data-mode={mode}
      data-active={active ? 'true' : 'false'}
      style={{ height }}
      className={cn('relative w-full select-none overflow-hidden', className)}
      {...props}
    >
      <canvas ref={canvasRef} aria-hidden="true" className="block size-full" />
    </div>
  );
}
