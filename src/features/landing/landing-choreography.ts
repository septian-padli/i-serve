import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

gsap.registerPlugin(ScrollTrigger);

export type Polarity = 'light' | 'dark';

export interface LandingChoreographyOptions {
  root: HTMLElement;
  reducedMotion: boolean;
  /** When true, install only static chapter/polarity observation. */
  paused: boolean;
  /** Play the one-time hero entrance; false after the first mount. */
  playIntro: boolean;
  setPolarity: (polarity: Polarity) => void;
  onActiveChapter?: (chapter: string) => void;
}

export interface LandingChoreography {
  refresh: () => void;
  destroy: () => void;
}

/**
 * Static chapter/polarity observation used for reduced motion and for the
 * user-pause state. No scroll-linked tween exists in this mode, so pausing can
 * never leave decorative motion running.
 */
function createStaticObservation({
  root,
  setPolarity,
  onActiveChapter,
}: Pick<
  LandingChoreographyOptions,
  'root' | 'setPolarity' | 'onActiveChapter'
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
      setPolarity(visibleDark.size > 0 ? 'dark' : 'light');
    },
    { threshold: 0.25 },
  );
  for (const section of darkSections) polarityObserver.observe(section);

  const sceneObserver = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const key = (entry.target as HTMLElement).dataset.scene ?? '';
        if (!key) continue;
        root.dataset.activeChapter = key;
        onActiveChapter?.(key);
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
  const {
    root,
    reducedMotion,
    paused,
    playIntro,
    setPolarity,
    onActiveChapter,
  } = options;

  if (reducedMotion || paused) {
    return createStaticObservation({ root, setPolarity, onActiveChapter });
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
  };

  const ctx = gsap.context(() => {
    // Chapter tracking and the light/night environment. Polarity is read from
    // geometry so instant jumps, reverse scrolling and refresh can never leave
    // the header out of sync.
    ScrollTrigger.create({
      trigger: root,
      start: 'top top',
      end: 'bottom bottom',
      onUpdate: syncEnvironment,
      onRefresh: syncEnvironment,
    });
    syncEnvironment();

    const scenes = root.querySelectorAll<HTMLElement>('[data-scene]');
    for (const section of scenes) {
      const key = section.dataset.scene ?? '';
      if (!key) continue;

      ScrollTrigger.create({
        trigger: section,
        start: 'top 62%',
        end: 'bottom 42%',
        onToggle: (self) => {
          if (self.isActive) {
            root.dataset.activeChapter = key;
            onActiveChapter?.(key);
          }
        },
        onRefresh: (self) => {
          if (self.isActive) {
            root.dataset.activeChapter = key;
            onActiveChapter?.(key);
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
