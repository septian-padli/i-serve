'use client';

import * as React from 'react';
import Link from 'next/link';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import {
  ArrowDown,
  ArrowRight,
  Check,
  Pause,
  Play,
  ShieldCheck,
} from 'lucide-react';
import { cn } from '@/lib/ui/cn';
import { getUiCopy } from '@/lib/ui/i18n';
import type { UiLocale } from '@/lib/ui/types';
import { BrandMark } from '@/components/layout/brand-mark';
import { LanguageSwitcher } from '@/components/layout/language-switcher';
import { SkipLink } from '@/components/layout/skip-link';
import { Button } from '@/components/ui/button';
import { getLandingCopy } from './landing-copy';
import { createOrbDirector, type OrbVoiceState } from './orb-director';
import {
  ActivitySequencePreview,
  ConversationPreview,
  VocabFocusPreview,
} from './scene-previews';
import { VoiceOrbStage } from './voice-orb-stage';
import './landing.css';

export interface LandingExperienceProps {
  locale: UiLocale;
  loginHref: string;
  registerHref: string;
  enHref: string;
  idHref: string;
  className?: string;
}

type ThemePolarity = 'light' | 'dark';

const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

function subscribeReducedMotion(onStoreChange: () => void): () => void {
  const media = window.matchMedia(REDUCED_MOTION_QUERY);
  media.addEventListener('change', onStoreChange);
  return () => media.removeEventListener('change', onStoreChange);
}

function getReducedMotionSnapshot(): boolean {
  return window.matchMedia(REDUCED_MOTION_QUERY).matches;
}

function getReducedMotionServerSnapshot(): boolean {
  return false;
}

export function LandingExperience({
  locale,
  loginHref,
  registerHref,
  enHref,
  idHref,
  className,
}: LandingExperienceProps) {
  const copy = getLandingCopy(locale);
  const uiCopy = getUiCopy(locale);

  const rootRef = React.useRef<HTMLDivElement>(null);
  const directorRef = React.useRef(createOrbDirector());

  const [themePolarity, setThemePolarity] =
    React.useState<ThemePolarity>('light');
  const reducedMotion = React.useSyncExternalStore(
    subscribeReducedMotion,
    getReducedMotionSnapshot,
    getReducedMotionServerSnapshot,
  );
  const [isUserPaused, setIsUserPaused] = React.useState(false);
  const [enterOrbIndex, setEnterOrbIndex] = React.useState(0);
  const [conversationState, setConversationState] =
    React.useState<Exclude<OrbVoiceState, 'transition'>>('speaking');

  // Passive pointer tracking for fine pointers only
  React.useEffect(() => {
    if (reducedMotion || isUserPaused) return;
    if (!window.matchMedia('(pointer: fine)').matches) return;

    const handlePointerMove = (event: PointerEvent) => {
      const nx = (event.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
      const ny = -((event.clientY / Math.max(1, window.innerHeight)) * 2 - 1);
      directorRef.current.pointerX = Math.max(-1, Math.min(1, nx));
      directorRef.current.pointerY = Math.max(-1, Math.min(1, ny));
    };

    window.addEventListener('pointermove', handlePointerMove, {
      passive: true,
    });
    return () => window.removeEventListener('pointermove', handlePointerMove);
  }, [isUserPaused, reducedMotion]);

  const handleSelectConversationState = React.useCallback(
    (nextState: Exclude<OrbVoiceState, 'transition'>) => {
      setConversationState(nextState);
      directorRef.current.overrideVoiceState = nextState;
    },
    [],
  );

  const activeEnterOrbState =
    copy.scene02.orbStates[enterOrbIndex] ?? copy.scene02.orbStates[0];

  const handlePulseEnterOrb = React.useCallback(() => {
    const nextIndex = (enterOrbIndex + 1) % copy.scene02.orbStates.length;
    const nextState = copy.scene02.orbStates[nextIndex];
    setEnterOrbIndex(nextIndex);
    if (nextState) {
      directorRef.current.overrideVoiceState = nextState.id;
      directorRef.current.targetScale = 0.98;
    }
  }, [copy.scene02.orbStates, enterOrbIndex]);

  const handleEnterOrbHover = React.useCallback((hovering: boolean) => {
    const nextScale = hovering ? 0.9 : 0.82;
    directorRef.current.targetScale = nextScale;
    if (hovering && !directorRef.current.overrideVoiceState) {
      directorRef.current.voiceState = 'listening';
    }
  }, []);

  // GSAP + ScrollTrigger narrative choreography
  React.useEffect(() => {
    const root = rootRef.current;
    if (!root) return;

    gsap.registerPlugin(ScrollTrigger);

    // Preserve light/dark polarity transitions under reduced-motion without scroll pinning or motion
    if (reducedMotion) {
      const darkSections = Array.from(
        root.querySelectorAll<HTMLElement>('[data-polarity="dark"]'),
      );
      if (
        darkSections.length === 0 ||
        typeof IntersectionObserver === 'undefined'
      ) {
        return;
      }

      const visibleDark = new Set<Element>();
      const observer = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (entry.isIntersecting) visibleDark.add(entry.target);
            else visibleDark.delete(entry.target);
          }
          const hasDark = visibleDark.size > 0;
          setThemePolarity(hasDark ? 'dark' : 'light');
          directorRef.current.darkMix = hasDark ? 1 : 0;
        },
        { threshold: 0.25 },
      );

      for (const section of darkSections) observer.observe(section);
      return () => observer.disconnect();
    }

    const ctx = gsap.context(() => {
      const director = directorRef.current;

      ScrollTrigger.create({
        trigger: root,
        start: 'top top',
        end: 'bottom bottom',
        onUpdate: (self) => {
          director.scrollProgress = self.progress;
        },
      });

      const applyOrbPose = (
        sceneIndex: number,
        voiceState: OrbVoiceState,
        x: number,
        y: number,
        scale: number,
        cameraZ: number,
        focusDim: number,
        clearOverride = true,
      ) => {
        director.sceneIndex = sceneIndex;
        director.voiceState = voiceState;
        director.targetX = x;
        director.targetY = y;
        director.targetScale = scale;
        director.targetCameraZ = cameraZ;
        director.focusDim = focusDim;
        if (clearOverride) {
          director.overrideVoiceState = null;
        }
      };

      // Single contiguous polarity band (Scenes 02..05 = dark; above/below = light).
      // Owns themePolarity & darkMix exclusively so slow upward/downward scrolling
      // never leaves dark mode stuck or raced by scrubbed orb timelines.
      const syncBandPolarity = (isDark: boolean) => {
        director.darkMix = isDark ? 1 : 0;
        setThemePolarity(isDark ? 'dark' : 'light');
      };

      ScrollTrigger.create({
        trigger: '[data-scene="enter"]',
        endTrigger: '[data-scene="vocab"]',
        start: 'top 65%',
        end: 'bottom 45%',
        onEnter: () => syncBandPolarity(true),
        onEnterBack: () => syncBandPolarity(true),
        onLeave: () => syncBandPolarity(false),
        onLeaveBack: () => syncBandPolarity(false),
        onRefresh: (self) => syncBandPolarity(self.isActive),
      });

      // Scene 01 — Arrival (Light)
      ScrollTrigger.create({
        trigger: '[data-scene="arrival"]',
        start: 'top center',
        end: 'bottom 65%',
        onEnter: () => applyOrbPose(0, 'idle', 1.95, 0.05, 0.9, 5.5, 1.0),
        onEnterBack: () => applyOrbPose(0, 'idle', 1.95, 0.05, 0.9, 5.5, 1.0),
      });

      // Scene 02 — Enter the Experience (centered, unobstructed orb stage)
      ScrollTrigger.create({
        trigger: '[data-scene="enter"]',
        start: 'top 65%',
        end: 'bottom 35%',
        onEnter: () => applyOrbPose(1, 'listening', 0, 0.02, 0.8, 5.45, 1.0),
        onEnterBack: () =>
          applyOrbPose(1, 'listening', 0, 0.02, 0.82, 5.4, 1.0, false),
        onLeaveBack: () => applyOrbPose(0, 'idle', 1.95, 0.05, 0.9, 5.5, 1.0),
      });

      const mm = gsap.matchMedia();

      mm.add('(min-width: 1024px)', () => {
        const enterEl = root.querySelector<HTMLElement>('[data-scene="enter"]');
        if (!enterEl) return;

        ScrollTrigger.create({
          trigger: enterEl,
          start: 'top top',
          end: 'bottom bottom',
          scrub: 0.65,
          onUpdate: (self) => {
            if (!self.isActive) return;
            const p = self.progress;
            director.sceneIndex = 1;
            if (!director.overrideVoiceState) {
              director.voiceState = p > 0.4 ? 'listening' : 'transition';
            }
            director.targetX = 0;
            director.targetY = gsap.utils.interpolate(0.03, 0.01, p);
            director.targetScale = gsap.utils.interpolate(0.78, 0.86, p);
            director.targetCameraZ = gsap.utils.interpolate(5.5, 5.25, p);
            director.focusDim = 1.0;
          },
        });
      });

      // Scene 03 — AI Conversation (Dark, subtle ambient orb in periphery so controls stay sharp)
      ScrollTrigger.create({
        trigger: '[data-scene="conversation"]',
        start: 'top 62%',
        end: 'bottom 40%',
        onEnter: () =>
          applyOrbPose(2, 'speaking', 2.45, -0.35, 0.76, 5.8, 0.38, false),
        onEnterBack: () =>
          applyOrbPose(2, 'speaking', 2.45, -0.35, 0.76, 5.8, 0.38, false),
      });

      // Scene 04 — AI Activity (Dark, subtle ambient orb left-bottom)
      ScrollTrigger.create({
        trigger: '[data-scene="activity"]',
        start: 'top 62%',
        end: 'bottom 40%',
        onEnter: () =>
          applyOrbPose(3, 'processing', -2.4, -0.4, 0.74, 5.9, 0.34),
        onEnterBack: () =>
          applyOrbPose(3, 'processing', -2.4, -0.4, 0.74, 5.9, 0.34),
      });

      // Scene 05 — Vocab Focus (Dark, subtle ambient orb upper-right)
      ScrollTrigger.create({
        trigger: '[data-scene="vocab"]',
        start: 'top 62%',
        end: 'bottom 45%',
        onEnter: () => applyOrbPose(4, 'speaking', 2.45, 0.42, 0.72, 5.9, 0.34),
        onEnterBack: () =>
          applyOrbPose(4, 'speaking', 2.45, 0.42, 0.72, 5.9, 0.34),
      });

      // Scene 06 — Learning Journey (Dark -> Light transition, unobtrusive periphery)
      ScrollTrigger.create({
        trigger: '[data-scene="journey"]',
        start: 'top 68%',
        end: 'bottom 40%',
        onEnter: () =>
          applyOrbPose(5, 'transition', 2.5, 0.55, 0.62, 6.3, 0.28),
        onEnterBack: () =>
          applyOrbPose(5, 'transition', 2.5, 0.55, 0.62, 6.3, 0.28),
      });

      // Scene 07 — Students and Lecturers (Light, gentle top-margin presence)
      ScrollTrigger.create({
        trigger: '[data-scene="roles"]',
        start: 'top 65%',
        end: 'bottom 40%',
        onEnter: () => applyOrbPose(6, 'idle', 2.6, 0.65, 0.56, 6.5, 0.24),
        onEnterBack: () => applyOrbPose(6, 'idle', 2.6, 0.65, 0.56, 6.5, 0.24),
      });

      // Scene 08 — Closing (Light, balanced return right)
      ScrollTrigger.create({
        trigger: '[data-scene="closing"]',
        start: 'top 65%',
        end: 'bottom bottom',
        onEnter: () => applyOrbPose(7, 'idle', 2.0, 0.06, 0.82, 5.6, 0.88),
        onEnterBack: () => applyOrbPose(7, 'idle', 2.0, 0.06, 0.82, 5.6, 0.88),
      });

      const parallaxNodes =
        root.querySelectorAll<HTMLElement>('[data-parallax]');
      for (const node of parallaxNodes) {
        const shift = Number(node.dataset.parallax ?? '20');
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
              scrub: 0.5,
            },
          },
        );
      }

      const revealNodes = root.querySelectorAll<HTMLElement>('[data-reveal]');
      for (const node of revealNodes) {
        gsap.fromTo(
          node,
          { y: 20, opacity: 0.9 },
          {
            y: 0,
            opacity: 1,
            duration: 0.65,
            ease: 'power3.out',
            scrollTrigger: {
              trigger: node,
              start: 'top 86%',
              once: true,
            },
          },
        );
      }

      ScrollTrigger.refresh();
    }, root);

    return () => {
      ctx.revert();
    };
  }, [locale, reducedMotion]);

  return (
    <div
      ref={rootRef}
      lang={locale}
      data-theme-polarity={themePolarity}
      data-motion-paused={isUserPaused || reducedMotion ? 'true' : 'false'}
      className={cn('landing-root flex flex-col', className)}
    >
      <SkipLink label={copy.nav.skipToContent} />

      {/* Persistent procedural Three.js Voice Orb + CSS fallback */}
      <VoiceOrbStage
        directorRef={directorRef}
        isPaused={isUserPaused}
        reducedMotion={reducedMotion}
      />

      {/* Adaptive Sticky Navigation */}
      <header className="landing-header sticky top-0 z-30 border-b backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-4 py-2 sm:gap-3 sm:px-6 sm:py-2.5 lg:px-8">
          <div className="flex items-center gap-6">
            <BrandMark
              href={locale === 'id' ? '/?locale=id' : '/'}
              codename={uiCopy.brand.codename}
              subtitle={uiCopy.brand.moduleName}
              className="[&>span:last-child>span:last-child]:hidden sm:[&>span:last-child>span:last-child]:block"
            />
            <nav
              aria-label={copy.nav.scenesJumpLabel}
              className="hidden items-center gap-5 md:flex"
            >
              <a
                href="#scene-conversation"
                className="text-sm font-medium text-[var(--landing-muted)] transition-colors hover:text-[var(--landing-fg)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ring)]"
              >
                {copy.nav.sceneLinks.conversation}
              </a>
              <a
                href="#scene-journey"
                className="text-sm font-medium text-[var(--landing-muted)] transition-colors hover:text-[var(--landing-fg)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ring)]"
              >
                {copy.nav.sceneLinks.journey}
              </a>
              <a
                href="#scene-roles"
                className="text-sm font-medium text-[var(--landing-muted)] transition-colors hover:text-[var(--landing-fg)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ring)]"
              >
                {copy.nav.sceneLinks.roles}
              </a>
            </nav>
          </div>

          <nav
            aria-label={copy.nav.primaryNavLabel}
            className="flex flex-1 flex-wrap items-center justify-end gap-1.5 sm:flex-initial sm:gap-2.5"
          >
            {!reducedMotion ? (
              <button
                type="button"
                aria-pressed={isUserPaused}
                aria-label={
                  isUserPaused ? copy.nav.resumeMotion : copy.nav.pauseMotion
                }
                title={
                  isUserPaused ? copy.nav.resumeMotion : copy.nav.pauseMotion
                }
                onClick={() => setIsUserPaused((prev) => !prev)}
                className="landing-surface-card inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center gap-1.5 rounded-md border px-2.5 text-xs font-medium hover:border-[var(--landing-border-strong)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ring)] sm:min-h-9 sm:px-3"
              >
                {isUserPaused ? (
                  <Play className="size-3.5" aria-hidden="true" />
                ) : (
                  <Pause className="size-3.5" aria-hidden="true" />
                )}
                <span className="hidden lg:inline">
                  {isUserPaused ? copy.nav.resumeMotion : copy.nav.pauseMotion}
                </span>
              </button>
            ) : null}

            <LanguageSwitcher
              locale={locale}
              localeHrefBuilder={(next) => (next === 'id' ? idHref : enHref)}
            />

            <Button asChild variant="outline" size="sm">
              <Link href={loginHref}>{uiCopy.actions.signIn}</Link>
            </Button>
            <Button asChild variant="default" size="sm">
              <Link href={registerHref}>{uiCopy.actions.register}</Link>
            </Button>
          </nav>
        </div>
      </header>

      <main
        id="main-content"
        tabIndex={-1}
        className="relative z-10 outline-none"
      >
        {/* Scene 01 — Arrival (Light) */}
        <section
          id="scene-arrival"
          data-scene="arrival"
          data-polarity="light"
          aria-labelledby="landing-hero-title"
          className="mx-auto flex min-h-[calc(100dvh-5.5rem)] max-w-7xl flex-col justify-between px-4 pb-12 pt-10 sm:px-6 sm:pb-16 sm:pt-18 lg:px-8 lg:pt-24"
        >
          <div className="grid gap-10 lg:grid-cols-[minmax(0,1.08fr)_minmax(0,0.92fr)] lg:items-center">
            <div className="flex min-w-0 max-w-xl flex-col gap-6 rounded-2xl bg-[var(--landing-bg)]/84 p-3 backdrop-blur-[2px] sm:p-4 lg:bg-transparent lg:p-0 lg:backdrop-blur-none">
              <h1
                id="landing-hero-title"
                className="landing-display text-[var(--landing-fg)]"
              >
                {copy.scene01.title}
              </h1>
              <p className="landing-prose text-lg leading-relaxed text-[var(--landing-muted)] sm:text-xl lg:text-2xl">
                {copy.scene01.lead}
              </p>
              <div className="flex flex-wrap items-center gap-3 pt-2">
                <Button asChild size="lg">
                  <Link href={registerHref}>
                    {copy.scene01.primaryCta}
                    <ArrowRight aria-hidden="true" />
                  </Link>
                </Button>
                <Button asChild variant="outline" size="lg">
                  <Link href={loginHref}>{copy.scene01.secondaryCta}</Link>
                </Button>
              </div>
              <div className="flex flex-col gap-2 pt-3 text-sm leading-relaxed text-[var(--landing-muted)]">
                <p>{copy.scene01.bilingualNote}</p>
                <p className="font-medium text-[var(--landing-fg)]/85">
                  {copy.scene01.availabilityNote}
                </p>
              </div>
            </div>
            {/* Spatial stage reserve on desktop so hero composition stays balanced */}
            <div aria-hidden="true" className="hidden min-h-[26rem] lg:block" />
          </div>

          <div className="mt-10 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--landing-border)] pt-5 text-xs font-medium text-[var(--landing-muted)]">
            <a
              href="#scene-enter"
              className="inline-flex items-center gap-2 rounded-sm py-1 transition-colors hover:text-[var(--landing-fg)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ring)]"
            >
              <ArrowDown className="size-3.5" aria-hidden="true" />
              <span>{copy.scene01.scrollCue}</span>
            </a>
            <span translate="no">
              Beyond the Menu · English for Hospitality
            </span>
          </div>
        </section>

        {/* Scene 02 — Enter the Experience (Borderless centerpiece orb + interactive voice pulse) */}
        <section
          id="scene-enter"
          data-scene="enter"
          data-polarity="dark"
          aria-labelledby="scene-enter-title"
          className="relative border-y border-[var(--landing-border)] px-4 sm:px-6 motion-safe:lg:min-h-[145dvh] lg:px-8"
        >
          <div className="mx-auto flex w-full max-w-5xl flex-col items-center justify-between gap-6 py-14 text-center motion-safe:lg:sticky motion-safe:lg:top-[4.5rem] lg:min-h-[calc(100dvh-4.5rem)] lg:py-10">
            <h2
              id="scene-enter-title"
              data-reveal
              className="landing-scene-heading max-w-3xl text-[var(--landing-fg)]"
            >
              {copy.scene02.title}
            </h2>

            {/* Open, borderless centerpiece stage where the 3D Voice Orb stays unobstructed */}
            <div className="relative flex size-[15.5rem] shrink-0 items-center justify-center sm:size-[19rem] lg:size-[21.5rem]">
              <button
                type="button"
                aria-label={`${copy.scene02.orbActionLabel} (${activeEnterOrbState.label})`}
                onClick={handlePulseEnterOrb}
                onPointerEnter={() => handleEnterOrbHover(true)}
                onPointerLeave={() => handleEnterOrbHover(false)}
                className="relative flex size-full cursor-pointer items-center justify-center rounded-full bg-transparent focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--ring)]"
              />
            </div>

            <div className="flex max-w-xl flex-col items-center gap-4">
              <div
                aria-live="polite"
                className="inline-flex items-center gap-2.5 rounded-full border border-[var(--landing-border)] bg-[var(--landing-bg)]/75 px-4 py-1.5 text-xs font-medium text-[var(--landing-muted)]"
              >
                <span
                  aria-hidden="true"
                  className="size-2 rounded-full bg-[var(--landing-accent)]"
                />
                <span className="font-semibold text-[var(--landing-fg)]">
                  {activeEnterOrbState.label}
                </span>
                <span aria-hidden="true">·</span>
                <span>{copy.scene02.orbCue}</span>
              </div>

              <p
                data-parallax="12"
                className="landing-prose text-base leading-relaxed text-[var(--landing-muted)] sm:text-lg"
              >
                {copy.scene02.body}
              </p>
            </div>
          </div>
        </section>

        {/* Scene 03 — AI Conversation (Dark) */}
        <section
          id="scene-conversation"
          data-scene="conversation"
          data-polarity="dark"
          aria-labelledby="scene-conversation-title"
          className="mx-auto max-w-7xl px-4 py-24 sm:px-6 sm:py-32 lg:px-8"
        >
          <div data-reveal className="mb-12 flex max-w-3xl flex-col gap-4">
            <h2
              id="scene-conversation-title"
              className="landing-scene-heading text-[var(--landing-fg)]"
            >
              {copy.scene03.title}
            </h2>
            <p className="landing-prose text-base leading-relaxed text-[var(--landing-muted)] sm:text-lg">
              {copy.scene03.description}
            </p>
          </div>

          <ConversationPreview
            copy={copy.scene03}
            activeState={conversationState}
            onSelectState={handleSelectConversationState}
            motionPaused={isUserPaused || reducedMotion}
          />
        </section>

        {/* Scene 04 — AI Activity (Dark) */}
        <section
          id="scene-activity"
          data-scene="activity"
          data-polarity="dark"
          aria-labelledby="scene-activity-title"
          className="mx-auto max-w-7xl border-t border-[var(--landing-border)] px-4 py-24 sm:px-6 sm:py-32 lg:px-8"
        >
          <div className="grid gap-12 lg:grid-cols-[minmax(0,0.42fr)_minmax(0,0.58fr)] lg:items-start">
            <div
              data-reveal
              className="flex flex-col gap-4 lg:sticky lg:top-24"
            >
              <h2
                id="scene-activity-title"
                className="landing-scene-heading text-[var(--landing-fg)]"
              >
                {copy.scene04.title}
              </h2>
              <p className="landing-prose text-base leading-relaxed text-[var(--landing-muted)] sm:text-lg">
                {copy.scene04.description}
              </p>
            </div>

            <div data-parallax="16">
              <ActivitySequencePreview copy={copy.scene04} />
            </div>
          </div>
        </section>

        {/* Scene 05 — Vocab Focus (Dark) */}
        <section
          id="scene-vocab"
          data-scene="vocab"
          data-polarity="dark"
          aria-labelledby="scene-vocab-title"
          className="mx-auto max-w-7xl border-t border-[var(--landing-border)] px-4 py-24 sm:px-6 sm:py-32 lg:px-8"
        >
          <div data-reveal className="mb-12 flex max-w-3xl flex-col gap-4">
            <h2
              id="scene-vocab-title"
              className="landing-scene-heading text-[var(--landing-fg)]"
            >
              {copy.scene05.title}
            </h2>
            <p className="landing-prose text-base leading-relaxed text-[var(--landing-muted)] sm:text-lg">
              {copy.scene05.description}
            </p>
          </div>

          <VocabFocusPreview copy={copy.scene05} />
        </section>

        {/* Scene 06 — Learning Journey (Dark -> Light transition) */}
        <section
          id="scene-journey"
          data-scene="journey"
          data-polarity="light"
          aria-labelledby="scene-journey-title"
          className="border-t border-[var(--landing-border)] px-4 py-24 sm:px-6 sm:py-32 lg:px-8"
        >
          <div className="mx-auto max-w-7xl">
            <div data-reveal className="mb-14 flex max-w-3xl flex-col gap-4">
              <h2
                id="scene-journey-title"
                className="landing-scene-heading text-[var(--landing-fg)]"
              >
                {copy.scene06.title}
              </h2>
              <p className="landing-prose text-base leading-relaxed text-[var(--landing-muted)] sm:text-lg">
                {copy.scene06.description}
              </p>
            </div>

            <ol className="grid gap-8 border-t border-[var(--landing-border)] pt-10 md:grid-cols-3 md:gap-10">
              {copy.scene06.steps.map((item, idx) => (
                <li
                  key={item.step}
                  data-parallax={idx === 1 ? '12' : undefined}
                  className="relative flex flex-col gap-3 rounded-2xl bg-[var(--landing-bg)]/88 p-2"
                >
                  <span className="landing-tabular text-xs font-semibold text-[var(--landing-accent)]">
                    {item.step}
                  </span>
                  <h3 className="text-xl font-semibold tracking-tight text-[var(--landing-fg)]">
                    {item.title}
                  </h3>
                  <p className="text-sm leading-relaxed text-[var(--landing-muted)] sm:text-base">
                    {item.detail}
                  </p>
                  <p className="mt-auto border-t border-[var(--landing-border)] pt-3 text-xs font-medium text-[var(--landing-secondary)]">
                    {item.example}
                  </p>
                </li>
              ))}
            </ol>

            <p className="mt-10 max-w-2xl text-sm leading-relaxed text-[var(--landing-muted)]">
              {copy.scene06.freedomNote}
            </p>
          </div>
        </section>

        {/* Scene 07 — Students and Lecturers (Light) */}
        <section
          id="scene-roles"
          data-scene="roles"
          data-polarity="light"
          aria-labelledby="scene-roles-title"
          className="mx-auto max-w-7xl border-t border-[var(--landing-border)] px-4 py-24 sm:px-6 sm:py-32 lg:px-8"
        >
          <div data-reveal className="mb-14 flex max-w-3xl flex-col gap-4">
            <h2
              id="scene-roles-title"
              className="landing-scene-heading text-[var(--landing-fg)]"
            >
              {copy.scene07.title}
            </h2>
            <p className="landing-prose text-base leading-relaxed text-[var(--landing-muted)] sm:text-lg">
              {copy.scene07.description}
            </p>
            <p className="text-xs font-medium text-[var(--landing-muted)] sm:text-sm">
              {copy.scene07.roleSeparationNote}
            </p>
          </div>

          <div className="grid gap-10 md:grid-cols-2 md:gap-12">
            <article className="landing-surface-card flex flex-col gap-6 rounded-2xl border p-7 sm:p-9">
              <div className="flex items-center justify-between gap-3">
                <h3 className="text-2xl font-semibold tracking-tight text-[var(--landing-fg)]">
                  {copy.scene07.student.title}
                </h3>
                <span className="rounded-full bg-[var(--landing-accent-tint)] px-3 py-1 text-xs font-semibold text-[var(--landing-accent)]">
                  {copy.scene07.student.badge}
                </span>
              </div>
              <p className="text-sm leading-relaxed text-[var(--landing-muted)] sm:text-base">
                {copy.scene07.student.description}
              </p>
              <ul className="flex flex-col gap-3 text-sm text-[var(--landing-fg)]">
                {copy.scene07.student.points.map((point) => (
                  <li key={point} className="flex items-start gap-2.5">
                    <Check
                      className="mt-0.5 size-4 shrink-0 text-[var(--landing-accent)]"
                      aria-hidden="true"
                    />
                    <span className="leading-relaxed">{point}</span>
                  </li>
                ))}
              </ul>
              <div className="mt-auto pt-4">
                <Button asChild size="lg" className="w-full sm:w-auto">
                  <Link href={registerHref}>
                    {copy.scene07.student.ctaLabel}
                  </Link>
                </Button>
              </div>
            </article>

            <article className="landing-surface-card flex flex-col gap-6 rounded-2xl border p-7 sm:p-9">
              <div className="flex items-center justify-between gap-3">
                <h3 className="text-2xl font-semibold tracking-tight text-[var(--landing-fg)]">
                  {copy.scene07.lecturer.title}
                </h3>
                <span className="rounded-full bg-[var(--landing-secondary-tint)] px-3 py-1 text-xs font-semibold text-[var(--landing-secondary)]">
                  {copy.scene07.lecturer.badge}
                </span>
              </div>
              <p className="text-sm leading-relaxed text-[var(--landing-muted)] sm:text-base">
                {copy.scene07.lecturer.description}
              </p>
              <ul className="flex flex-col gap-3 text-sm text-[var(--landing-fg)]">
                {copy.scene07.lecturer.points.map((point) => (
                  <li key={point} className="flex items-start gap-2.5">
                    <Check
                      className="mt-0.5 size-4 shrink-0 text-[var(--landing-secondary)]"
                      aria-hidden="true"
                    />
                    <span className="leading-relaxed">{point}</span>
                  </li>
                ))}
              </ul>
              <div className="mt-auto pt-4">
                <Button
                  asChild
                  variant="outline"
                  size="lg"
                  className="w-full sm:w-auto"
                >
                  <Link href={loginHref}>{copy.scene07.lecturer.ctaLabel}</Link>
                </Button>
              </div>
            </article>
          </div>
        </section>

        {/* Scene 08 — Closing (Light) */}
        <section
          id="scene-closing"
          data-scene="closing"
          data-polarity="light"
          aria-labelledby="scene-closing-title"
          className="mx-auto max-w-7xl border-t border-[var(--landing-border)] px-4 pb-20 pt-24 sm:px-6 sm:pb-24 sm:pt-32 lg:px-8"
        >
          <div className="grid gap-12 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)] lg:items-end">
            <div
              data-reveal
              className="flex flex-col gap-6 rounded-2xl bg-[var(--landing-bg)]/84 p-3 backdrop-blur-[2px] sm:p-4 lg:bg-transparent lg:p-0 lg:backdrop-blur-none"
            >
              <h2
                id="scene-closing-title"
                className="landing-display text-[var(--landing-fg)]"
              >
                {copy.scene08.title}
              </h2>
              <p className="landing-prose text-base leading-relaxed text-[var(--landing-muted)] sm:text-xl">
                {copy.scene08.lead}
              </p>
              <div className="flex flex-wrap items-center gap-3 pt-2">
                <Button asChild size="lg">
                  <Link href={registerHref}>
                    {copy.scene08.primaryCta}
                    <ArrowRight aria-hidden="true" />
                  </Link>
                </Button>
                <Button asChild variant="outline" size="lg">
                  <Link href={loginHref}>{copy.scene08.secondaryCta}</Link>
                </Button>
              </div>
            </div>

            <div className="landing-surface-card flex flex-col gap-5 rounded-2xl border p-6 sm:p-8">
              <div className="flex flex-col gap-1.5">
                <h3 className="text-sm font-semibold text-[var(--landing-fg)]">
                  {copy.scene08.scopeTitle}
                </h3>
                <p className="text-xs leading-relaxed text-[var(--landing-muted)] sm:text-sm">
                  {copy.scene08.scopeBody}
                </p>
              </div>

              <div className="flex items-start gap-3 border-t border-[var(--landing-border)] pt-4">
                <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-md bg-[var(--landing-secondary-tint)] text-[var(--landing-secondary)]">
                  <ShieldCheck className="size-4" aria-hidden="true" />
                </span>
                <div className="flex flex-col gap-1">
                  <h3 className="text-sm font-semibold text-[var(--landing-fg)]">
                    {copy.scene08.privacyTitle}
                  </h3>
                  <p className="text-xs leading-relaxed text-[var(--landing-muted)] sm:text-sm">
                    {copy.scene08.privacyBody}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="landing-surface-card relative z-10 border-t">
        <div className="mx-auto flex max-w-7xl flex-col gap-2 px-4 py-6 text-xs text-[var(--landing-muted)] sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
          <p className="font-semibold text-[var(--landing-fg)]">
            {uiCopy.brand.codename} ({uiCopy.brand.moduleName})
          </p>
          <p>{copy.scene08.footerNote}</p>
        </div>
      </footer>
    </div>
  );
}
