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

/** Extra pixel so a section scrolled exactly to the reading line counts as current. */
const CHAPTER_LINE_OFFSET = 1;

interface ChapterObserver {
  sync: () => void;
  destroy: () => void;
}

/**
 * Resolves the scene sitting directly under the sticky header. Scene tops are
 * measured instead of intersecting, so both the active chapter and the header
 * polarity change exactly when a section slides under the navbar and release
 * exactly when it leaves. The anchor scroll padding is part of the line so an
 * in-page jump lands on the section it linked to.
 */
function resolveActiveScene(
  root: HTMLElement,
  anchorLine: number,
): HTMLElement | null {
  const header = root.querySelector<HTMLElement>('.landing-header');
  const line =
    Math.max(header?.getBoundingClientRect().bottom ?? 0, anchorLine) +
    CHAPTER_LINE_OFFSET;

  let current: HTMLElement | null = null;
  for (const scene of root.querySelectorAll<HTMLElement>('[data-scene]')) {
    if (scene.getBoundingClientRect().top > line) continue;
    current = scene;
  }
  return current;
}

/**
 * Single-source chapter and header polarity tracking shared by every motion
 * mode. Scroll work is coalesced into one frame and only the scene under the
 * navbar decides the active link and the light/night header, so neither lags
 * behind or runs ahead of the section it describes.
 */
function createChapterObserver(
  root: HTMLElement,
  {
    setPolarity,
    onActiveChapter,
  }: Pick<LandingChoreographyOptions, 'setPolarity' | 'onActiveChapter'>,
): ChapterObserver {
  let lastScene: HTMLElement | null = null;
  let frame = 0;

  // Match `html { scroll-padding-top }` so anchor jumps mark the target section.
  const scrollPadding = Number.parseFloat(
    window.getComputedStyle(document.documentElement).scrollPaddingTop,
  );
  const anchorLine = Number.isFinite(scrollPadding) ? scrollPadding : 0;

  const sync = () => {
    const scene = resolveActiveScene(root, anchorLine);
    if (!scene || scene === lastScene) return;
    lastScene = scene;

    const chapter = scene.dataset.scene;
    if (chapter) {
      root.dataset.activeChapter = chapter;
      onActiveChapter?.(chapter);
    }
    setPolarity(scene.dataset.polarity === 'dark' ? 'dark' : 'light');
  };

  const schedule = () => {
    if (frame) return;
    frame = window.requestAnimationFrame(() => {
      frame = 0;
      sync();
    });
  };

  window.addEventListener('scroll', schedule, { passive: true });
  window.addEventListener('resize', schedule);
  sync();

  return {
    sync,
    destroy: () => {
      if (frame) window.cancelAnimationFrame(frame);
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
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

  const chapter = createChapterObserver(root, {
    setPolarity,
    onActiveChapter,
  });

  // Reduced motion and the user-pause state install only the static observer:
  // no scroll-linked tween can be left running.
  if (reducedMotion || paused) {
    return { refresh: chapter.sync, destroy: chapter.destroy };
  }

  let destroyed = false;
  const mm = gsap.matchMedia();

  const ctx = gsap.context(() => {
    // ---- Hero entrance (essential copy is already server-rendered) ----
    if (playIntro) {
      const intro = gsap.timeline({
        defaults: { ease: 'power3.out', clearProps: 'transform,opacity' },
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
        )
        .from(
          '[data-hero-accent]',
          {
            y: 16,
            scale: 0.94,
            opacity: 0,
            duration: 0.65,
            stagger: 0.12,
          },
          0.32,
        );
    }

    // ---- Cross-viewport section reveals (once, non-blocking) ----
    const revealNodes = root.querySelectorAll<HTMLElement>('[data-reveal]');
    for (const node of revealNodes) {
      const variant = node.dataset.reveal;
      const delay = Number(node.dataset.revealDelay ?? '0');
      gsap.from(node, {
        y: variant === 'slide' ? 12 : 24,
        x: variant === 'slide' ? -14 : 0,
        opacity: 0,
        duration: 0.7,
        delay: Number.isFinite(delay) ? delay : 0,
        ease: 'power3.out',
        clearProps: 'transform,opacity',
        scrollTrigger: {
          trigger: node,
          start: 'top 88%',
          once: true,
        },
      });
    }

    const revealGroups = root.querySelectorAll<HTMLElement>(
      '[data-reveal-group]',
    );
    for (const group of revealGroups) {
      const items = group.querySelectorAll<HTMLElement>('[data-reveal-item]');
      if (items.length === 0) continue;
      const stagger = Number(group.dataset.revealStagger ?? '0.09');
      gsap.from(items, {
        y: 22,
        opacity: 0,
        duration: 0.68,
        stagger: Number.isFinite(stagger) ? stagger : 0.09,
        ease: 'power3.out',
        clearProps: 'transform,opacity',
        scrollTrigger: {
          trigger: group,
          start: 'top 86%',
          once: true,
        },
      });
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
      chapter.sync();
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      chapter.destroy();
      mm.revert();
      ctx.revert();
    },
  };
}
