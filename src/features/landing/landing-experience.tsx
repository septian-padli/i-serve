'use client';

import { useRouter } from 'next/navigation';
import * as React from 'react';
import { cn } from '@/lib/ui/cn';
import { getUiCopy } from '@/lib/ui/i18n';
import type { UiLocale } from '@/lib/ui/types';
import { SkipLink } from '@/components/layout/skip-link';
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
  LandingHeader,
  RolesSection,
  VocabSection,
} from './sections';
import './landing.css';

export interface LandingExperienceProps {
  locale: UiLocale;
  loginHref: string;
  registerHref: string;
  enHref: string;
  idHref: string;
  dashboardHref?: string | null;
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
  dashboardHref = null,
  className,
}: LandingExperienceProps) {
  const copy = getLandingCopy(locale);
  const router = useRouter();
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
      paused: false,
      playIntro: !introPlayedRef.current,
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
  }, [locale, reducedMotion]);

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
      data-motion-paused={reducedMotion ? 'true' : 'false'}
      className={cn('landing-root flex flex-col', className)}
    >
      <SkipLink label={copy.nav.skipToContent} />

      <LandingHeader
        copy={copy}
        uiCopy={uiCopy}
        locale={locale}
        sceneNavItems={sceneNavItems}
        scenePathname={scenePathname}
        loginHref={loginHref}
        registerHref={registerHref}
        dashboardHref={dashboardHref}
        idHref={idHref}
        enHref={enHref}
        onLocaleChange={(next) => router.push(next === 'id' ? idHref : enHref)}
        menuRef={menuRef}
        onMenuKeyDown={handleMenuKeyDown}
        onCloseMenu={closeMenu}
      />

      <main id="main-content" tabIndex={-1} className="relative outline-none">
        <HeroSection
          copy={copy}
          loginHref={loginHref}
          registerHref={registerHref}
          dashboardHref={dashboardHref}
        />
        <EnterSection
          copy={copy}
          activeState={enterOrbState}
          onSelectState={handleSelectEnterOrb}
          isPaused={false}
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
          dashboardHref={dashboardHref}
        />
        <ClosingSection
          copy={copy}
          loginHref={loginHref}
          registerHref={registerHref}
          dashboardHref={dashboardHref}
          isPaused={false}
          reducedMotion={reducedMotion}
        />
      </main>

      <LandingFooter copy={copy} />
    </div>
  );
}
