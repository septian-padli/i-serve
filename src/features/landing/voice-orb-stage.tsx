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

export interface VoiceOrbStageProps {
  directorRef: React.RefObject<OrbDirectorState>;
  isPaused: boolean;
  reducedMotion: boolean;
  onWebGLStatusChange?: (status: 'ready' | 'fallback') => void;
}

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
      activateWebGL();
    };

    // Defer WebGL mount briefly after initial paint so hero H1 LCP commits first,
    // while activating immediately on scroll or pointer interaction.
    timerHandle = window.setTimeout(activateWebGL, 500);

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
        if (entry) {
          setIsVisible(entry.isIntersecting);
        }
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
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden select-none"
    >
      {/* Procedural CSS/SVG fallback orb: immediate first-paint visual & zero-WebGL fallback */}
      <div
        className={cn(
          'absolute right-[-16%] top-[10%] flex size-[14.5rem] items-center justify-center opacity-35 transition-opacity duration-700 sm:right-[3%] sm:top-[16%] sm:size-[23rem] sm:opacity-75 lg:right-[6%] lg:top-[18%] lg:size-[29rem] lg:opacity-100',
          webglReady && showCanvas && '!opacity-0',
        )}
      >
        <div
          className={cn(
            'landing-fallback-ring absolute inset-4',
            !reducedMotion && !isPaused && 'landing-fallback-ring-animated',
          )}
        />
        <div
          className={cn(
            'landing-fallback-ring absolute inset-10 opacity-70',
            !reducedMotion && !isPaused && 'landing-fallback-ring-animated',
          )}
          style={{ animationDirection: 'reverse', animationDuration: '20s' }}
        />
        <div
          className={cn(
            'landing-fallback-orb size-[68%]',
            !reducedMotion && !isPaused && 'landing-fallback-orb-animated',
          )}
        />
      </div>

      {/* Actual Three.js / React Three Fiber WebGL voice orb */}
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
