'use client';

import * as React from 'react';
import dynamic from 'next/dynamic';
import { cn } from '@/lib/ui/cn';
import {
  resolveQualityProfile,
  type OrbDirectorState,
  type QualityProfile,
} from './orb-director';

const DynamicVoiceOrbCanvas = dynamic(() => import('./voice-orb-canvas'), {
  ssr: false,
});

interface WebGLErrorBoundaryProps {
  onError: () => void;
  children: React.ReactNode;
}

class WebGLErrorBoundary extends React.Component<
  WebGLErrorBoundaryProps,
  { hasError: boolean }
> {
  state = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch() {
    this.props.onError();
  }

  render() {
    if (this.state.hasError) {
      return null;
    }
    return this.props.children;
  }
}

function canCreateWebGLContext(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const canvas = document.createElement('canvas');
    const gl =
      canvas.getContext('webgl2', { failIfMajorPerformanceCaveat: false }) ??
      canvas.getContext('webgl', { failIfMajorPerformanceCaveat: false });
    return Boolean(gl);
  } catch {
    return false;
  }
}

export type OrbWebGLStatus = 'pending' | 'ready' | 'fallback';

export interface VoiceOrbStageProps {
  directorRef: React.RefObject<OrbDirectorState>;
  isPaused: boolean;
  reducedMotion: boolean;
  onWebGLStatusChange?: (status: OrbWebGLStatus) => void;
}

/**
 * Single persistent WebGL stage for the whole landing page.
 *
 * - The procedural CSS orb paints immediately and remains as the designed
 *   fallback when WebGL is missing, the context is lost, or reduced motion is
 *   requested.
 * - WebGL is deferred past the hero LCP, mounts once, and pauses when the tab
 *   is hidden or the stage is offscreen.
 */
export function VoiceOrbStage({
  directorRef,
  isPaused,
  reducedMotion,
  onWebGLStatusChange,
}: VoiceOrbStageProps) {
  const containerRef = React.useRef<HTMLDivElement>(null);
  const [mountWebGL, setMountWebGL] = React.useState(false);
  const [webglReady, setWebglReady] = React.useState(false);
  const [contextLost, setContextLost] = React.useState(false);
  const [isVisible, setIsVisible] = React.useState(true);
  const [isHiddenTab, setIsHiddenTab] = React.useState(false);
  const [quality, setQuality] = React.useState<QualityProfile>(() =>
    resolveQualityProfile(1280),
  );

  React.useEffect(() => {
    let cancelled = false;
    let timerHandle: number | null = null;
    let idleHandle: number | null = null;
    const supportsIdle = typeof window.requestIdleCallback === 'function';

    const activateWebGL = () => {
      if (cancelled) return;
      setQuality(resolveQualityProfile(window.innerWidth));
      if (reducedMotion || !canCreateWebGLContext()) {
        setMountWebGL(false);
        onWebGLStatusChange?.('fallback');
      } else {
        setMountWebGL(true);
      }
    };

    const triggerEarly = () => {
      if (timerHandle !== null) {
        window.clearTimeout(timerHandle);
        timerHandle = null;
      }
      if (idleHandle !== null) {
        window.cancelIdleCallback(idleHandle);
        idleHandle = null;
      }
      activateWebGL();
    };

    // Defer the WebGL chunk and its first compile past first paint so hero text
    // commits as LCP. Activate on the first scroll/pointer interaction, or at
    // the first genuinely idle moment.
    timerHandle = window.setTimeout(() => {
      if (supportsIdle) {
        idleHandle = window.requestIdleCallback(activateWebGL, {
          timeout: 2200,
        });
      } else {
        activateWebGL();
      }
    }, 900);

    window.addEventListener('scroll', triggerEarly, {
      once: true,
      passive: true,
    });
    window.addEventListener('pointerdown', triggerEarly, {
      once: true,
      passive: true,
    });

    const handleResize = () => {
      setQuality(resolveQualityProfile(window.innerWidth));
    };

    const handleVisibility = () => {
      setIsHiddenTab(document.hidden);
    };

    window.addEventListener('resize', handleResize, { passive: true });
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      cancelled = true;
      if (timerHandle !== null) {
        window.clearTimeout(timerHandle);
      }
      if (idleHandle !== null) {
        window.cancelIdleCallback(idleHandle);
      }
      window.removeEventListener('scroll', triggerEarly);
      window.removeEventListener('pointerdown', triggerEarly);
      window.removeEventListener('resize', handleResize);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [onWebGLStatusChange, reducedMotion]);

  React.useEffect(() => {
    const node = containerRef.current;
    if (!node || typeof IntersectionObserver === 'undefined') return;

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry) setIsVisible(entry.isIntersecting);
      },
      { threshold: 0.01 },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const effectivePaused =
    isPaused || reducedMotion || !isVisible || isHiddenTab;

  React.useEffect(() => {
    if (directorRef.current) {
      directorRef.current.isPaused = effectivePaused;
    }
  }, [directorRef, effectivePaused]);

  const showCanvas = mountWebGL && !reducedMotion && !contextLost;

  return (
    <div
      ref={containerRef}
      aria-hidden="true"
      data-orb-webgl={webglReady && showCanvas ? 'ready' : 'fallback'}
      className={cn(
        'landing-orb-stage',
        isPaused && 'landing-orb-stage--paused',
      )}
    >
      <div
        className={cn(
          'landing-fallback',
          'right-[-18%] top-[-6%] size-[9rem] sm:right-[-4%] sm:top-[6%] sm:size-[13rem] lg:right-[10%] lg:top-[5%] lg:size-[16rem]',
          webglReady && showCanvas
            ? 'opacity-0'
            : 'opacity-35 sm:opacity-55 lg:opacity-80',
        )}
      >
        <span className="landing-fallback__ring inset-0" />
        <span className="landing-fallback__ring landing-fallback__ring--reverse inset-[12%]" />
        <span className="landing-fallback__body">
          <span className="landing-fallback__vein" />
        </span>
      </div>

      {showCanvas ? (
        <div
          className={cn(
            'absolute inset-0 transition-opacity duration-700',
            webglReady ? 'opacity-100' : 'opacity-0',
          )}
        >
          <WebGLErrorBoundary
            onError={() => {
              setContextLost(true);
              setWebglReady(false);
              onWebGLStatusChange?.('fallback');
            }}
          >
            <DynamicVoiceOrbCanvas
              directorRef={directorRef}
              quality={quality}
              paused={effectivePaused}
              onReady={() => {
                setWebglReady(true);
                onWebGLStatusChange?.('ready');
              }}
              onContextLost={() => {
                setContextLost(true);
                setWebglReady(false);
                onWebGLStatusChange?.('fallback');
              }}
            />
          </WebGLErrorBoundary>
        </div>
      ) : null}
    </div>
  );
}
