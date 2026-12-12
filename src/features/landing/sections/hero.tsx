'use client';

import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { ArrowDown, ArrowRight } from 'lucide-react';
import type { LandingCopy } from '../landing-copy';
import { MagneticLink } from './shared';

export function HeroSection({
  copy,
  loginHref,
  registerHref,
  dashboardHref = null,
}: {
  copy: LandingCopy;
  loginHref: string;
  registerHref: string;
  dashboardHref?: string | null;
}) {
  return (
    <section
      id="scene-arrival"
      data-scene="arrival"
      data-polarity="light"
      aria-labelledby="landing-hero-title"
      className="landing-hero"
    >
      <div className="landing-wrap landing-wrap--wide">
        <div className="landing-hero__stage">
          <div className="landing-hero__art" data-parallax="26">
            <picture className="block">
              <source
                srcSet="/assets/images/hero-illustration.avif"
                type="image/avif"
              />
              <img
                src="/assets/images/hero-illustration.webp"
                alt=""
                aria-hidden="true"
                width={721}
                height={541}
                fetchPriority="high"
                className="h-auto w-full"
                draggable={false}
              />
            </picture>
          </div>

          <div
            className="landing-bubble landing-bubble--server"
            data-hero-accent
          >
            <span className="landing-bubble__label">
              {copy.hero.serverLabel}
            </span>
            <span lang="en">{copy.hero.serverLine}</span>
          </div>

          <div className="landing-hero__ticket" data-hero-accent>
            <span className="font-semibold text-[var(--ink)]">
              {copy.hero.serviceTag}
            </span>
            <span className="text-[var(--ink-muted)]">
              Beyond the Menu · {copy.conversation.previewTag}
            </span>
          </div>

          <div className="landing-hero__copy">
            <h1
              id="landing-hero-title"
              className="landing-hero__title landing-display"
            >
              <span data-hero-line className="block">
                {copy.hero.titleLead}
              </span>{' '}
              <span data-hero-line className="is-indent block">
                <em>{copy.hero.titleAccent}</em>
              </span>
            </h1>

            <p className="landing-lead landing-hero__lead" data-hero-reveal>
              {copy.hero.lead}
            </p>

            <div className="landing-hero__actions" data-hero-reveal>
              {dashboardHref ? (
                <MagneticLink href={dashboardHref}>
                  {copy.nav.dashboardCta}
                  <ArrowRight aria-hidden="true" className="size-4" />
                </MagneticLink>
              ) : (
                <>
                  <MagneticLink href={registerHref}>
                    {copy.hero.primaryCta}
                    <ArrowRight aria-hidden="true" className="size-4" />
                  </MagneticLink>
                  <Button asChild variant="outline" size="lg">
                    <Link href={loginHref}>{copy.hero.secondaryCta}</Link>
                  </Button>
                </>
              )}
            </div>

            <div className="landing-hero__notes" data-hero-reveal>
              <p className="landing-note">{copy.hero.bilingualNote}</p>
              <p className="landing-note font-medium text-[var(--ink-soft)]">
                {copy.hero.availabilityNote}
              </p>
            </div>
          </div>
        </div>

        <div className="landing-hero__foot">
          <a
            href="#scene-enter"
            className="landing-nav-link gap-2 text-[var(--ink-soft)]"
          >
            <ArrowDown
              aria-hidden="true"
              className="landing-hero__cue-icon size-4"
            />
            {copy.hero.scrollCue}
          </a>
          <p className="text-[0.7rem] font-medium uppercase tracking-[0.16em] text-[var(--ink-muted)]">
            {copy.closing.footerRights}
          </p>
        </div>
      </div>
    </section>
  );
}
