'use client';

import * as React from 'react';
import { Mic } from 'lucide-react';
import type { LandingCopy } from '../landing-copy';
import { PreviewTag, SectionHeading, VOCAB_CURVES } from './shared';

export function VocabSection({ copy }: { copy: LandingCopy }) {
  const tiers = copy.vocab.tiers;
  const [tier, setTier] = React.useState<'word' | 'phrase' | 'sentence'>(
    'phrase',
  );
  const active = tiers.find((item) => item.id === tier) ?? tiers[0];

  return (
    <section
      id="scene-vocab"
      data-scene="vocab"
      data-polarity="light"
      aria-labelledby="scene-vocab-title"
      className="landing-section"
    >
      <div className="landing-vocab" data-parallax="14">
        <div className="grid gap-8 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:items-start">
          <div className="flex flex-col gap-5" data-reveal>
            <SectionHeading
              id="scene-vocab-title"
              titleLead={copy.vocab.titleLead}
              titleAccent={copy.vocab.titleAccent}
            />
            <p className="landing-lead">{copy.vocab.description}</p>
            <PreviewTag tone="vocab-focus">{copy.vocab.previewTag}</PreviewTag>
          </div>

          <div
            className="flex flex-col gap-6"
            data-reveal
            data-reveal-delay="0.08"
          >
            <div
              role="tablist"
              aria-label={copy.vocab.tierLabel}
              className="flex flex-wrap gap-2"
            >
              {tiers.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={item.id === tier}
                  id={`vocab-tab-${item.id}`}
                  aria-controls="vocab-panel"
                  onClick={() => setTier(item.id)}
                  className="landing-vocab__tier"
                >
                  {item.label}
                </button>
              ))}
            </div>

            <div
              id="vocab-panel"
              role="tabpanel"
              aria-labelledby={`vocab-tab-${tier}`}
              className="flex flex-col gap-4 border-t border-[color-mix(in_srgb,var(--activity-peach-ink)_22%,transparent)] pt-6"
            >
              <div
                key={tier}
                className="landing-vocab__swap flex flex-col gap-4"
              >
                <p
                  className={`landing-vocab__word landing-vocab__word--${tier}`}
                  lang="en"
                >
                  {active.referenceText}
                </p>
                <p className="max-w-[40ch] text-sm leading-relaxed opacity-85">
                  {active.contextNote}
                </p>
              </div>
              <div className="flex items-center gap-3">
                <span aria-hidden="true" className="landing-vocab__mic">
                  <Mic className="size-4" />
                </span>
                <span className="text-[0.7rem] font-semibold uppercase tracking-[0.14em] opacity-70">
                  {copy.vocab.practiceCue}
                </span>
              </div>
              <svg
                aria-hidden="true"
                viewBox="0 0 480 80"
                preserveAspectRatio="none"
                className="mt-2 h-16 w-full overflow-visible"
              >
                <line
                  x1="0"
                  y1="40"
                  x2="480"
                  y2="40"
                  stroke="currentColor"
                  strokeOpacity="0.2"
                  strokeWidth="1"
                />
                <path
                  key={tier}
                  d={VOCAB_CURVES[tier]}
                  pathLength={1}
                  fill="none"
                  stroke="var(--activity-peach-ink)"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                  className="landing-vocab__curve"
                />
              </svg>
              <p className="text-xs leading-relaxed opacity-75">
                {copy.vocab.assessmentRule}
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
