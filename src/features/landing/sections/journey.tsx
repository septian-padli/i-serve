'use client';

import type { LandingCopy } from '../landing-copy';
import { SectionHeading } from './shared';

const DIAGRAM_NODES = [
  {
    modifier: 'book',
    src: '/assets/images/book-illustration.webp',
    avif: '/assets/images/book-illustration.avif',
    width: 516,
    height: 516,
  },
  {
    modifier: 'table',
    src: '/assets/images/table-illustration.webp',
    avif: '/assets/images/table-illustration.avif',
    width: 526,
    height: 526,
  },
  {
    modifier: 'mic',
    src: '/assets/images/mic-illustration.webp',
    avif: '/assets/images/mic-illustration.avif',
    width: 487,
    height: 487,
  },
] as const;

export function JourneySection({ copy }: { copy: LandingCopy }) {
  return (
    <section
      id="scene-journey"
      data-scene="journey"
      data-polarity="light"
      aria-labelledby="scene-journey-title"
      className="landing-journey landing-section"
    >
      <div className="landing-wrap">
        <div
          className="grid gap-8 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)] lg:items-end"
          data-reveal
        >
          <SectionHeading
            id="scene-journey-title"
            titleLead={copy.journey.titleLead}
            titleAccent={copy.journey.titleAccent}
          />
          <p className="landing-lead lg:pb-2">{copy.journey.description}</p>
        </div>

        <div className="mt-10 lg:mt-14" data-parallax="12">
          <div
            className="landing-journey__diagram"
            aria-hidden="true"
            data-reveal-group
            data-reveal-stagger="0.12"
          >
            {DIAGRAM_NODES.map((node) => (
              <div
                key={node.modifier}
                className={`landing-journey__node landing-journey__node--${node.modifier}`}
                data-reveal-item
              >
                <picture className="contents">
                  <source srcSet={node.avif} type="image/avif" />
                  <img
                    src={node.src}
                    alt=""
                    width={node.width}
                    height={node.height}
                    loading="lazy"
                    decoding="async"
                    fetchPriority="low"
                    draggable={false}
                  />
                </picture>
              </div>
            ))}
          </div>
        </div>

        <ol
          className="landing-journey__steps"
          data-reveal-group
          data-reveal-stagger="0.12"
        >
          {copy.journey.steps.map((step) => (
            <li
              key={step.step}
              className="landing-journey__step"
              data-reveal-item
            >
              <span className="landing-journey__step-num">{step.step}</span>
              <h3 className="landing-h3">{step.title}</h3>
              <p className="text-sm leading-relaxed text-[var(--ink-soft)]">
                {step.detail}
              </p>
              <p className="mt-auto pt-3 text-[0.7rem] font-semibold uppercase tracking-[0.1em] text-[var(--brand-fuchsia-deep)]">
                {step.example}
              </p>
            </li>
          ))}
        </ol>

        <p className="landing-note mt-10">{copy.journey.freedomNote}</p>
        <p className="sr-only">{copy.journey.diagramLabel}</p>
      </div>
    </section>
  );
}
