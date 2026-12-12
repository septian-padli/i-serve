import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { ArrowRight } from 'lucide-react';
import type { LandingCopy } from '../landing-copy';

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
      id="hero"
      data-landing-section="hero"
      aria-labelledby="landing-hero-title"
      className="landing-hero"
    >
      <div className="landing-wrap landing-wrap--wide">
        <div className="landing-hero__stage flex flex-col items-center gap-8 lg:grid lg:grid-cols-2 lg:gap-12">
          <div className="landing-hero__copy flex w-full flex-col items-start gap-5">
            <h1
              id="landing-hero-title"
              className="landing-hero__title landing-display"
            >
              {copy.hero.titleLead} <em>{copy.hero.titleAccent}</em>
            </h1>

            <p className="landing-lead landing-hero__lead">{copy.hero.lead}</p>

            <div className="landing-hero__actions flex flex-wrap items-center gap-3">
              {dashboardHref ? (
                <Button asChild variant="default">
                  <Link href={dashboardHref}>
                    {copy.nav.dashboardCta}
                    <ArrowRight aria-hidden="true" className="size-4" />
                  </Link>
                </Button>
              ) : (
                <>
                  <Button asChild variant="default">
                    <Link href={registerHref}>
                      {copy.hero.primaryCta}
                      <ArrowRight aria-hidden="true" className="size-4" />
                    </Link>
                  </Button>
                  <Button asChild variant="outline">
                    <Link href={loginHref}>{copy.hero.secondaryCta}</Link>
                  </Button>
                </>
              )}
            </div>

            <div className="flex flex-col gap-1.5">
              <p className="landing-note">{copy.hero.bilingualNote}</p>
              <p className="landing-note">{copy.hero.availabilityNote}</p>
            </div>
          </div>

          <div className="landing-hero__art relative mx-auto w-full max-w-[34rem]">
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

            <div className="landing-bubble pointer-events-none">
              <span className="landing-bubble__label">
                {copy.hero.serverLabel}
              </span>
              <span lang="en">{copy.hero.serverLine}</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
