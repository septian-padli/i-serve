'use client';

import * as React from 'react';
import dynamic from 'next/dynamic';
import { cn } from '@/lib/ui/cn';
import {
  createOrbDirector,
  resolveQualityProfile,
  type OrbVoiceState,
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

export interface SectionOrbProps {
  /** Identifies the owning landing chapter for tests and diagnostics. */
  section: 'enter' | 'closing';
  voiceState?: OrbVoiceState;
  isPaused: boolean;
  reducedMotion: boolean;
}

/**
 * Section-local Voice Orb.
 *
 * The orb lives inside its own chapter container, scrolls with the document
 * and never repositions itself. The procedural CSS orb paints immediately and
 * remains the designed fallback when WebGL is missing, the context is lost, or
 * reduced motion is requested. WebGL initializes only when the local stage
 * approaches the viewport and pauses whenever the stage is offscreen.
 */
export function SectionOrb({
  section,
  voiceState = 'idle',
  isPaused,
  reducedMotion,
}: SectionOrbProps) {
  const containerRef = React.useRef<HTMLDivElement>(null);
  const directorRef = React.useRef(
    createOrbDirector({ darkMix: 1, voiceState }),
  );
  const [isVisible, setIsVisible] = React.useState(false);
  const [isHiddenTab, setIsHiddenTab] = React.useState(false);
  const [mountWebGL, setMountWebGL] = React.useState(false);
  const [webglReady, setWebglReady] = React.useState(false);
  const [contextLost, setContextLost] = React.useState(false);
  const [quality, setQuality] = React.useState<QualityProfile>(() =>
    resolveQualityProfile(1280),
  );

  React.useEffect(() => {
    directorRef.current.voiceState = voiceState;
  }, [voiceState]);

  React.useEffect(() => {
    const node = containerRef.current;
    if (!node) return;

    // Initialize the WebGL chunk shortly before the stage is on screen, and
    // track genuine local visibility for the render loop.
    const activate = () => {
      setQuality(resolveQualityProfile(window.innerWidth));
      setMountWebGL(!reducedMotion && canCreateWebGLContext());
    };

    if (typeof IntersectionObserver === 'undefined') {
      const timer = window.setTimeout(() => {
        setIsVisible(true);
        activate();
      }, 0);
      return () => window.clearTimeout(timer);
    }

    const nearObserver = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) activate();
      },
      { rootMargin: '400px 0px' },
    );
    const visibilityObserver = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry) setIsVisible(entry.isIntersecting);
      },
      { threshold: 0.01 },
    );
    nearObserver.observe(node);
    visibilityObserver.observe(node);

    return () => {
      nearObserver.disconnect();
      visibilityObserver.disconnect();
    };
  }, [reducedMotion]);

  React.useEffect(() => {
    const handleResize = () => {
      setQuality(resolveQualityProfile(window.innerWidth));
    };
    window.addEventListener('resize', handleResize, { passive: true });
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  React.useEffect(() => {
    const handleVisibility = () => setIsHiddenTab(document.hidden);
    handleVisibility();
    document.addEventListener('visibilitychange', handleVisibility);
    return () =>
      document.removeEventListener('visibilitychange', handleVisibility);
  }, []);

  const effectivePaused =
    isPaused || reducedMotion || !isVisible || isHiddenTab;

  React.useEffect(() => {
    directorRef.current.isPaused = effectivePaused;
  }, [effectivePaused]);

  const showCanvas = mountWebGL && !reducedMotion && !contextLost;
  const webglActive = showCanvas && webglReady;

  return (
    <div
      ref={containerRef}
      aria-hidden="true"
      data-orb-section={section}
      data-orb-voice-state={voiceState}
      data-orb-webgl={webglActive ? 'ready' : 'fallback'}
      data-orb-paused={effectivePaused ? 'true' : 'false'}
      className="landing-orb"
    >
      <div
        className={cn(
          'landing-fallback',
          webglActive ? 'opacity-0' : 'opacity-90',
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
            'landing-orb__canvas transition-opacity duration-700',
            webglReady ? 'opacity-100' : 'opacity-0',
          )}
        >
          <WebGLErrorBoundary
            onError={() => {
              setContextLost(true);
              setWebglReady(false);
            }}
          >
            <DynamicVoiceOrbCanvas
              directorRef={directorRef}
              quality={quality}
              paused={effectivePaused}
              onReady={() => setWebglReady(true)}
              onContextLost={() => {
                setContextLost(true);
                setWebglReady(false);
              }}
            />
          </WebGLErrorBoundary>
        </div>
      ) : null}
    </div>
  );
}
