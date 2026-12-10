import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import type { OrbDirectorState, OrbVoiceState } from './orb-director';

gsap.registerPlugin(ScrollTrigger);

export type Polarity = 'light' | 'dark';

export interface LandingChoreographyOptions {
  root: HTMLElement;
  director: OrbDirectorState;
  reducedMotion: boolean;
  /** When true, install only static chapter/polarity observation. */
  paused: boolean;
  /** Play the one-time hero entrance; false after the first mount. */
  playIntro: boolean;
  setPolarity: (polarity: Polarity) => void;
}

export interface LandingChoreography {
  refresh: () => void;
  destroy: () => void;
}

interface OrbPose {
  sceneIndex: number;
  voiceState: OrbVoiceState;
  x: number;
  y: number;
  scale: number;
  cameraZ: number;
  focusDim: number;
  /** When set, the orb centres on this element instead of the preset x/y. */
  anchor?: string;
}

const SCENE_POSES: Record<string, OrbPose> = {
  arrival: {
    sceneIndex: 0,
    voiceState: 'idle',
    x: 0.72,
    y: 1.34,
    scale: 0.48,
    cameraZ: 5.5,
    focusDim: 1,
  },
  enter: {
    sceneIndex: 1,
    voiceState: 'listening',
    x: 1.02,
    y: 0.02,
    scale: 0.9,
    cameraZ: 5.2,
    focusDim: 1,
    anchor: 'enter',
  },
  conversation: {
    sceneIndex: 2,
    voiceState: 'speaking',
    x: 2.4,
    y: -0.1,
    scale: 0.34,
    cameraZ: 6.4,
    focusDim: 0,
  },
  activity: {
    sceneIndex: 3,
    voiceState: 'processing',
    x: -1.95,
    y: -0.28,
    scale: 0.46,
    cameraZ: 6.2,
    focusDim: 0,
  },
  vocab: {
    sceneIndex: 4,
    voiceState: 'idle',
    x: 2,
    y: 0.38,
    scale: 0.4,
    cameraZ: 6.4,
    focusDim: 0,
  },
  journey: {
    sceneIndex: 5,
    voiceState: 'transition',
    x: 2.2,
    y: 0.48,
    scale: 0.36,
    cameraZ: 6.6,
    focusDim: 0,
  },
  roles: {
    sceneIndex: 6,
    voiceState: 'idle',
    x: 2.25,
    y: 0.5,
    scale: 0.34,
    cameraZ: 6.6,
    focusDim: 0,
  },
  closing: {
    sceneIndex: 7,
    voiceState: 'speaking',
    x: 1.7,
    y: 0.72,
    scale: 0.56,
    cameraZ: 5.7,
    focusDim: 0.72,
    anchor: 'closing',
  },
};

const CAMERA_FOV_RAD = (40 * Math.PI) / 180;

/** Convert a designed DOM anchor centre into the orb's camera-space position. */
function anchorWorldPosition(
  root: HTMLElement,
  anchor: string,
  cameraZ: number,
) {
  const elements = root.querySelectorAll<HTMLElement>(
    `[data-orb-anchor="${anchor}"]`,
  );
  let rect: DOMRect | null = null;
  for (const element of elements) {
    const candidate = element.getBoundingClientRect();
    if (candidate.width > 2 && candidate.height > 2) {
      rect = candidate;
      break;
    }
  }
  if (!rect) return null;

  const viewportWidth = window.innerWidth;
  const viewportHeight = window.innerHeight;
  const centerX = rect.left + rect.width / 2;
  const centerY = rect.top + rect.height / 2;
  const ndcX = (centerX / viewportWidth) * 2 - 1;
  const ndcY = -((centerY / viewportHeight) * 2 - 1);
  const halfHeight = Math.tan(CAMERA_FOV_RAD / 2) * cameraZ;
  const halfWidth = halfHeight * (viewportWidth / viewportHeight);
  return { x: ndcX * halfWidth, y: ndcY * halfHeight };
}

function applyPose(
  director: OrbDirectorState,
  pose: OrbPose,
  root: HTMLElement,
) {
  const anchored = pose.anchor
    ? anchorWorldPosition(root, pose.anchor, pose.cameraZ)
    : null;
  director.sceneIndex = pose.sceneIndex;
  director.voiceState = pose.voiceState;
  director.targetX = anchored ? anchored.x : pose.x;
  director.targetY = anchored ? anchored.y : pose.y;
  director.targetScale = pose.scale;
  director.targetCameraZ = pose.cameraZ;
  director.focusDim = pose.focusDim;
}

/**
 * Static chapter/polarity observation used for reduced motion and for the
 * user-pause state. No scroll-linked tween exists in this mode, so pausing can
 * never leave decorative motion running.
 */
function createStaticObservation({
  root,
  director,
  setPolarity,
}: Pick<
  LandingChoreographyOptions,
  'root' | 'director' | 'setPolarity'
>): LandingChoreography {
  if (typeof IntersectionObserver === 'undefined') {
    return { refresh: () => {}, destroy: () => {} };
  }

  const darkSections = Array.from(
    root.querySelectorAll<HTMLElement>('[data-polarity="dark"]'),
  );
  const scenes = root.querySelectorAll<HTMLElement>('[data-scene]');

  const visibleDark = new Set<Element>();
  const polarityObserver = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) visibleDark.add(entry.target);
        else visibleDark.delete(entry.target);
      }
      const dark = visibleDark.size > 0;
      setPolarity(dark ? 'dark' : 'light');
      director.darkMix = dark ? 1 : 0;
    },
    { threshold: 0.25 },
  );
  for (const section of darkSections) polarityObserver.observe(section);

  const sceneObserver = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const key = (entry.target as HTMLElement).dataset.scene ?? '';
        const pose = SCENE_POSES[key];
        if (!pose) continue;
        applyPose(director, pose, root);
        director.overrideVoiceState = null;
        root.dataset.activeChapter = key;
      }
    },
    { threshold: 0.3 },
  );
  for (const section of scenes) sceneObserver.observe(section);

  return {
    refresh: () => {},
    destroy: () => {
      polarityObserver.disconnect();
      sceneObserver.disconnect();
    },
  };
}

export function createLandingChoreography(
  options: LandingChoreographyOptions,
): LandingChoreography {
  const { root, director, reducedMotion, paused, playIntro, setPolarity } =
    options;

  if (reducedMotion || paused) {
    return createStaticObservation({ root, director, setPolarity });
  }

  let destroyed = false;
  const mm = gsap.matchMedia();
  const darkSections = Array.from(
    root.querySelectorAll<HTMLElement>('[data-polarity="dark"]'),
  );
  let lastDark: boolean | null = null;

  const syncEnvironment = () => {
    const viewport = window.innerHeight;
    const dark = darkSections.some((section) => {
      const rect = section.getBoundingClientRect();
      return rect.top < viewport * 0.62 && rect.bottom > viewport * 0.42;
    });
    if (dark === lastDark) return;
    lastDark = dark;
    setPolarity(dark ? 'dark' : 'light');
    director.darkMix = dark ? 1 : 0;
  };

  const ctx = gsap.context(() => {
    // One master progress signal for orb rotation continuity and the
    // light/night environment. Polarity is read from geometry so instant jumps,
    // reverse scrolling and refresh can never leave the header out of sync.
    ScrollTrigger.create({
      trigger: root,
      start: 'top top',
      end: 'bottom bottom',
      onUpdate: (self) => {
        director.scrollProgress = self.progress;
        syncEnvironment();
      },
      onRefresh: syncEnvironment,
    });
    syncEnvironment();

    // Orb pose per narrative chapter.
    const scenes = root.querySelectorAll<HTMLElement>('[data-scene]');
    for (const section of scenes) {
      const key = section.dataset.scene ?? '';
      const pose = SCENE_POSES[key];
      if (!pose) continue;

      ScrollTrigger.create({
        trigger: section,
        start: 'top 62%',
        end: 'bottom 42%',
        onToggle: (self) => {
          if (self.isActive) {
            applyPose(director, pose, root);
            director.overrideVoiceState = null;
            root.dataset.activeChapter = key;
          }
        },
        onRefresh: (self) => {
          if (self.isActive) {
            applyPose(director, pose, root);
            director.overrideVoiceState = null;
            root.dataset.activeChapter = key;
          }
        },
      });
    }

    // ---- Hero entrance (essential copy is already server-rendered) ----
    if (playIntro) {
      const intro = gsap.timeline({
        defaults: { ease: 'power3.out' },
        delay: 0.08,
      });
      intro
        .from('[data-hero-line]', {
          yPercent: 55,
          opacity: 0,
          duration: 0.95,
          stagger: 0.1,
        })
        .from(
          '[data-hero-reveal]',
          { y: 18, opacity: 0, duration: 0.7, stagger: 0.07 },
          0.16,
        );
    }

    // ---- Desktop-only scroll set pieces ----
    mm.add('(min-width: 1024px)', () => {
      const parallaxNodes =
        root.querySelectorAll<HTMLElement>('[data-parallax]');
      for (const node of parallaxNodes) {
        const shift = Number(node.dataset.parallax ?? '18');
        gsap.fromTo(
          node,
          { y: shift },
          {
            y: -shift,
            ease: 'none',
            scrollTrigger: {
              trigger: node,
              start: 'top bottom',
              end: 'bottom top',
              scrub: 0.6,
            },
          },
        );
      }

      // Scroll-scrubbed pass choreography. Deliberately unpinned: the chapter
      // stays one viewport and native scrolling is never trapped.
      const enter = root.querySelector<HTMLElement>('[data-scene="enter"]');
      if (enter) {
        const words = enter.querySelectorAll<HTMLElement>('[data-enter-word]');
        const timeline = gsap.timeline({
          scrollTrigger: {
            trigger: enter,
            start: 'top 78%',
            end: 'bottom 30%',
            scrub: 0.8,
          },
        });
        timeline
          .to(words, {
            xPercent: (index) => (index === 1 ? -6 : 4),
            opacity: (index) => (index === 2 ? 0.55 : 1),
            stagger: 0.08,
            ease: 'none',
          })
          .to(
            enter.querySelector('[data-enter-meta]'),
            { opacity: 0.35, y: -18, ease: 'none' },
            0.2,
          );
      }
    });
  }, root);

  return {
    refresh() {
      ScrollTrigger.refresh();
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      mm.revert();
      ctx.revert();
    },
  };
}
