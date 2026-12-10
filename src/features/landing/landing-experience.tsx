'use client';

import * as React from 'react';
import Link from 'next/link';
import { Menu, Pause, Play, X } from 'lucide-react';
import { cn } from '@/lib/ui/cn';
import { getUiCopy } from '@/lib/ui/i18n';
import type { UiLocale } from '@/lib/ui/types';
import { BrandMark } from '@/components/layout/brand-mark';
import { LanguageSwitcher } from '@/components/layout/language-switcher';
import { SkipLink } from '@/components/layout/skip-link';
import { ResponsiveNav } from '@/components/patterns/responsive-nav';
import { getLandingCopy } from './landing-copy';
import type { OrbVoiceState } from './orb-director';
import {
  createLandingChoreography,
  type Polarity,
} from './landing-choreography';
import {
  ActivitySection,
  ClosingSection,
  ConversationSection,
  EnterSection,
  HeroSection,
  JourneySection,
  LandingFooter,
  RolesSection,
  VocabSection,
} from './landing-sections';
import './landing.css';

export interface LandingExperienceProps {
  locale: UiLocale;
  loginHref: string;
  registerHref: string;
  enHref: string;
  idHref: string;
  className?: string;
}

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
  const menuRef = React.useRef<HTMLDetailsElement>(null);
  const introPlayedRef = React.useRef(false);

  const reducedMotion = React.useSyncExternalStore(
    subscribeReducedMotion,
    getReducedMotionSnapshot,
    getReducedMotionServerSnapshot,
  );

  const [themePolarity, setThemePolarity] = React.useState<Polarity>('light');
  const [activeScene, setActiveScene] = React.useState('arrival');
  const scenePathname = `/#scene-${
    activeScene === 'activity' || activeScene === 'vocab'
      ? 'conversation'
      : activeScene
  }`;
  const [isUserPaused, setIsUserPaused] = React.useState(false);
  const [enterOrbState, setEnterOrbState] =
    React.useState<Exclude<OrbVoiceState, 'transition'>>('listening');
  const [conversationState, setConversationState] =
    React.useState<Exclude<OrbVoiceState, 'transition'>>('speaking');

  // Scroll choreography. Rebuilt on locale change so measured positions and
  // font metrics stay correct, and fully reverted on unmount.
  React.useEffect(() => {
    const root = rootRef.current;
    if (!root) return;

    const controller = createLandingChoreography({
      root,
      reducedMotion,
      paused: isUserPaused,
      playIntro: !introPlayedRef.current && !isUserPaused,
      setPolarity: setThemePolarity,
      onActiveChapter: setActiveScene,
    });
    introPlayedRef.current = true;

    let cancelled = false;
    const refreshAfterFonts = () => {
      if (cancelled) return;
      controller.refresh();
      if (document.fonts?.ready) {
        void document.fonts.ready.then(() => {
          if (!cancelled) controller.refresh();
        });
      }
    };
    // A pinned section inserts a spacer during the first refresh, so a second
    // measurement is required before later chapter triggers are trusted.
    const timers = [
      window.setTimeout(refreshAfterFonts, 150),
      window.setTimeout(() => {
        if (!cancelled) controller.refresh();
      }, 650),
      window.setTimeout(() => {
        if (!cancelled) controller.refresh();
      }, 1400),
    ];

    return () => {
      cancelled = true;
      for (const timer of timers) window.clearTimeout(timer);
      controller.destroy();
    };
  }, [locale, reducedMotion, isUserPaused]);

  const handleSelectEnterOrb = React.useCallback(
    (nextState: Exclude<OrbVoiceState, 'transition'>) => {
      setEnterOrbState(nextState);
    },
    [],
  );

  const handleSelectConversationState = React.useCallback(
    (nextState: Exclude<OrbVoiceState, 'transition'>) => {
      setConversationState(nextState);
    },
    [],
  );

  const closeMenu = React.useCallback(() => {
    menuRef.current?.removeAttribute('open');
  }, []);

  const handleMenuKeyDown = (
    event: React.KeyboardEvent<HTMLDetailsElement>,
  ) => {
    if (event.key === 'Escape') {
      closeMenu();
      const summary = menuRef.current?.querySelector('summary');
      summary?.focus();
    }
  };

  // Shared horizontal nav (same component as the Student shell), themed by the
  // landing-scoped token aliases on `.landing-root`.
  const sceneNavItems = React.useMemo(
    () => [
      {
        id: 'scene_conversation',
        label: copy.nav.sceneLinks.practice,
        href: '#scene-conversation',
        icon: 'mic' as const,
        matchExact: true,
      },
      {
        id: 'scene_journey',
        label: copy.nav.sceneLinks.journey,
        href: '#scene-journey',
        icon: 'route' as const,
        matchExact: true,
      },
      {
        id: 'scene_roles',
        label: copy.nav.sceneLinks.roles,
        href: '#scene-roles',
        icon: 'users' as const,
        matchExact: true,
      },
    ],
    [copy],
  );

  return (
    <div
      ref={rootRef}
      lang={locale}
      data-theme-polarity={themePolarity}
      data-motion-paused={isUserPaused || reducedMotion ? 'true' : 'false'}
      className={cn('landing-root flex flex-col', className)}
    >
      <SkipLink label={copy.nav.skipToContent} />

      <header className="landing-header">
        <div className="landing-wrap landing-wrap--wide flex h-[4.25rem] items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-7">
            <BrandMark
              href={locale === 'id' ? '/?locale=id' : '/'}
              codename={uiCopy.brand.codename}
              subtitle={uiCopy.brand.moduleName}
              className="text-[var(--ink)]"
            />
            <ResponsiveNav
              variant="horizontal"
              items={sceneNavItems}
              pathname={scenePathname}
              locale={locale}
              ariaLabel={copy.nav.pageSectionsLabel}
              className="hidden items-center gap-4 md:hidden lg:flex"
            />
          </div>

          <nav
            aria-label={copy.nav.primaryNavLabel}
            className="flex items-center gap-1.5"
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
                className="inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-full border border-[var(--line)] text-current transition-colors hover:border-[var(--line-strong)]"
              >
                {isUserPaused ? (
                  <Play aria-hidden="true" className="size-4" />
                ) : (
                  <Pause aria-hidden="true" className="size-4" />
                )}
                <span className="sr-only">
                  {isUserPaused ? copy.nav.resumeMotion : copy.nav.pauseMotion}
                </span>
              </button>
            ) : null}

            <span className="hidden sm:block">
              <LanguageSwitcher
                locale={locale}
                localeHrefBuilder={(next) => (next === 'id' ? idHref : enHref)}
              />
            </span>

            <span className="hidden md:block">
              <Link
                href={loginHref}
                className="landing-nav-link whitespace-nowrap px-2"
              >
                {uiCopy.actions.signIn}
              </Link>
            </span>

            <span className="hidden sm:block">
              <Link
                href={registerHref}
                className="landing-cta landing-cta--primary min-h-11 whitespace-nowrap px-4 text-[0.82rem]"
              >
                {uiCopy.actions.register}
              </Link>
            </span>

            <details
              ref={menuRef}
              className="relative lg:hidden"
              onKeyDown={handleMenuKeyDown}
            >
              <summary
                aria-label={copy.nav.menuLabel}
                className="inline-flex min-h-11 min-w-11 cursor-pointer list-none items-center justify-center rounded-full border border-[var(--line)] marker:hidden hover:border-[var(--line-strong)] [&::-webkit-details-marker]:hidden"
              >
                <Menu aria-hidden="true" className="size-4" />
              </summary>
              <div className="landing-menu-panel absolute right-0 top-[calc(100%+0.6rem)] z-50 flex w-[min(18rem,calc(100vw-2rem))] flex-col gap-1 rounded-2xl p-4">
                <div className="flex items-center justify-between pb-2">
                  <span className="text-[0.65rem] font-semibold uppercase tracking-[0.16em] text-[var(--ink-muted)]">
                    {copy.nav.menuTitle}
                  </span>
                  <button
                    type="button"
                    onClick={closeMenu}
                    className="inline-flex size-9 items-center justify-center rounded-full border border-[var(--line)]"
                    aria-label={copy.nav.menuCloseLabel}
                  >
                    <X aria-hidden="true" className="size-4" />
                  </button>
                </div>
                <ResponsiveNav
                  variant="drawer"
                  items={sceneNavItems}
                  pathname={scenePathname}
                  locale={locale}
                  onNavigate={closeMenu}
                  className="gap-0.5"
                />
                <div className="my-2 h-px bg-[var(--line)]" />
                <div className="pb-2">
                  <LanguageSwitcher
                    locale={locale}
                    localeHrefBuilder={(next) =>
                      next === 'id' ? idHref : enHref
                    }
                  />
                </div>
                <Link
                  href={loginHref}
                  onClick={closeMenu}
                  className="landing-nav-link text-[var(--ink)]"
                >
                  {uiCopy.actions.signIn}
                </Link>
                <Link
                  href={registerHref}
                  onClick={closeMenu}
                  className="landing-cta landing-cta--primary mt-2"
                >
                  {uiCopy.actions.register}
                </Link>
              </div>
            </details>
          </nav>
        </div>
      </header>

      <main id="main-content" tabIndex={-1} className="relative outline-none">
        <HeroSection
          copy={copy}
          loginHref={loginHref}
          registerHref={registerHref}
        />
        <EnterSection
          copy={copy}
          activeState={enterOrbState}
          onSelectState={handleSelectEnterOrb}
          isPaused={isUserPaused}
          reducedMotion={reducedMotion}
        />
        <ConversationSection
          copy={copy}
          activeState={conversationState}
          onSelectState={handleSelectConversationState}
        />
        <ActivitySection copy={copy} />
        <VocabSection copy={copy} />
        <JourneySection copy={copy} />
        <RolesSection
          copy={copy}
          loginHref={loginHref}
          registerHref={registerHref}
        />
        <ClosingSection
          copy={copy}
          loginHref={loginHref}
          registerHref={registerHref}
          isPaused={isUserPaused}
          reducedMotion={reducedMotion}
        />
      </main>

      <LandingFooter copy={copy} />
    </div>
  );
}
