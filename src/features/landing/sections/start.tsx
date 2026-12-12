import { BookOpen, Mic, UserRound } from 'lucide-react';

import { Heading, Text } from '@/components/ui/typography';
import type { LandingCopy } from '../landing-copy';
import { ClosingCta } from './closing-cta';
import '../journey.css';

const STEP_ICON = {
  user: UserRound,
  book: BookOpen,
  microphone: Mic,
} as const;

const STEP_ACCENT = ['lavender', 'mint', 'peach'] as const;

export function StartSection({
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
  const { start } = copy;

  return (
    <section
      id="start"
      data-landing-section="start"
      aria-labelledby="landing-start-title"
      className="landing-section landing-journey"
    >
      <div className="landing-wrap">
        <div className="landing-journey__intro">
          <div className="landing-journey__copy">
            <p className="landing-kicker">{start.eyebrow}</p>
            <h2
              id="landing-start-title"
              className="landing-display landing-display--section landing-journey__title"
            >
              {start.titleLead} <em>{start.titleAccent}</em>
            </h2>
            <Text role="supporting" className="landing-journey__support">
              {start.description}
            </Text>
          </div>
          <div className="landing-journey__art">
            <picture className="block">
              <source
                srcSet="/assets/images/book-mic-illustration.webp"
                type="image/webp"
              />
              <img
                src="/assets/images/book-mic-illustration.webp"
                alt=""
                aria-hidden="true"
                width={632}
                height={632}
                loading="lazy"
                decoding="async"
                draggable={false}
                className="landing-journey__illustration"
              />
            </picture>
          </div>
        </div>

        <ol className="landing-journey__steps" role="list">
          {start.steps.map((step, index) => {
            const Icon = STEP_ICON[step.icon];

            return (
              <li
                key={step.step}
                className="landing-journey__step"
                data-accent={STEP_ACCENT[index % STEP_ACCENT.length]}
              >
                <div className="landing-journey__marker">
                  <span className="landing-journey__number" aria-hidden="true">
                    {step.step}
                  </span>
                  <span className="landing-journey__icon" aria-hidden="true">
                    <Icon className="size-5" strokeWidth={1.6} />
                  </span>
                </div>
                <span className="landing-journey__rule" aria-hidden="true" />
                <div className="landing-journey__body">
                  <Heading as="h3" role="subsection" className="text-balance">
                    {step.title}
                  </Heading>
                  <Text role="supporting" className="max-w-[38ch]">
                    {step.detail}
                  </Text>
                </div>
              </li>
            );
          })}
        </ol>

        <ClosingCta
          copy={copy}
          loginHref={loginHref}
          registerHref={registerHref}
          dashboardHref={dashboardHref}
        />
      </div>
    </section>
  );
}
