'use client';

import * as React from 'react';

import { SectionOrb } from '../section-orb';
import '../orb.css';

const MOTION_QUERY = '(prefers-reduced-motion: reduce)';

function subscribe(onChange: () => void): () => void {
  const query = window.matchMedia(MOTION_QUERY);
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
}

function getSnapshot(): boolean {
  return window.matchMedia(MOTION_QUERY).matches;
}

function getServerSnapshot(): boolean {
  return false;
}

/**
 * Decorative finale orb. It keeps the historical section-local WebGL orb and
 * its speaking visual, with no voice-state controls, no recording semantics
 * and no page-level interaction. The procedural fallback paints immediately
 * and remains when WebGL is unavailable or reduced motion is requested.
 */
export function VoiceOrbScene() {
  const reducedMotion = React.useSyncExternalStore(
    subscribe,
    getSnapshot,
    getServerSnapshot,
  );

  return (
    <div
      aria-hidden="true"
      className="landing-orb-scene"
      data-orb-voice="speaking"
    >
      <span className="landing-orb-scene__halo" />
      <span className="landing-orb-scene__orbit landing-orb-scene__orbit--outer" />
      <span className="landing-orb-scene__orbit landing-orb-scene__orbit--inner" />
      <SectionOrb
        section="closing"
        voiceState="speaking"
        isPaused={false}
        reducedMotion={reducedMotion}
        interactive
      />
    </div>
  );
}
