'use client';

import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { ArrowRight } from 'lucide-react';
import type { LandingCopy } from '../landing-copy';
import { MagneticLink } from './shared';
import { SectionOrb } from '../section-orb';

export function ClosingSection({
  copy,
  loginHref,
  registerHref,
  dashboardHref = null,
  isPaused,
  reducedMotion,
}: {
  copy: LandingCopy;
  loginHref: string;
  registerHref: string;
  dashboardHref?: string | null;
  isPaused: boolean;
  reducedMotion: boolean;
}) {
  const facts = [
    { title: copy.closing.scopeTitle, body: copy.closing.scopeBody },
    { title: copy.closing.privacyTitle, body: copy.closing.privacyBody },
  ];

  return (
    <section
      id="scene-closing"
      data-scene="closing"
      data-polarity="dark"
      aria-labelledby="scene-closing-title"
      className="landing-night landing-band landing-section landing-closing"
    >
      <div className="landing-wrap relative z-10">
        <div className="grid gap-10 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,0.8fr)] lg:items-end">
          <div data-reveal>
            <h2
              id="scene-closing-title"
              className="landing-display landing-closing__title mt-5"
            >
              {copy.closing.title}
            </h2>
            <p className="landing-lead mt-6">{copy.closing.lead}</p>
            <div className="landing-closing__actions">
              {dashboardHref ? (
                <MagneticLink href={dashboardHref}>
                  {copy.nav.dashboardCta}
                  <ArrowRight aria-hidden="true" className="size-4" />
                </MagneticLink>
              ) : (
                <>
                  <MagneticLink href={registerHref}>
                    {copy.closing.primaryCta}
                    <ArrowRight aria-hidden="true" className="size-4" />
                  </MagneticLink>
                  <Button
                    asChild
                    variant="outline"
                    size="lg"
                    className="text-[var(--night-ink)]"
                  >
                    <Link href={loginHref}>{copy.closing.secondaryCta}</Link>
                  </Button>
                </>
              )}
            </div>
          </div>

          <div
            aria-hidden="true"
            className="mx-auto aspect-square w-full max-w-[18rem] sm:max-w-[21rem] lg:max-w-[27rem] lg:justify-self-end"
          >
            <SectionOrb
              section="closing"
              voiceState="idle"
              isPaused={isPaused}
              reducedMotion={reducedMotion}
            />
          </div>
        </div>

        <div
          className="landing-closing__facts"
          data-reveal-group
          data-reveal-stagger="0.12"
        >
          {facts.map((fact) => (
            <div
              key={fact.title}
              className="landing-closing__fact"
              data-reveal-item
            >
              <h3>{fact.title}</h3>
              <p>{fact.body}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
