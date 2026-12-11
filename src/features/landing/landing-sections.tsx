'use client';

import * as React from 'react';
import Link from 'next/link';
import {
  ArrowDown,
  ArrowRight,
  Bot,
  Check,
  Mic,
  UserRound,
} from 'lucide-react';
import { cn } from '@/lib/ui/cn';
import type { LandingCopy } from './landing-copy';
import type { OrbVoiceState } from './orb-director';
import { SectionOrb } from './section-orb';
import { BrushUnderline } from './illustrations';

const WAVE_HEIGHTS: Record<
  Exclude<OrbVoiceState, 'transition'>,
  readonly number[]
> = {
  idle: [10, 18, 14, 22, 16, 12, 20, 15, 11, 17, 13, 9, 15, 11],
  listening: [16, 34, 24, 46, 32, 52, 38, 28, 42, 30, 22, 16, 26, 18],
  processing: [22, 28, 34, 40, 46, 40, 34, 40, 46, 34, 28, 22, 30, 24],
  speaking: [20, 48, 68, 38, 62, 54, 70, 44, 60, 36, 52, 26, 44, 30],
};

const VOCAB_CURVES: Record<'word' | 'phrase' | 'sentence', string> = {
  word: 'M 0 40 Q 60 14, 120 40 T 240 40 T 360 40 T 480 40',
  phrase:
    'M 0 40 C 46 8, 92 72, 138 40 C 184 8, 230 72, 276 40 C 322 14, 368 66, 414 38 C 446 20, 464 52, 480 40',
  sentence:
    'M 0 40 C 30 12, 58 70, 92 34 C 126 2, 156 74, 192 36 C 228 14, 258 68, 296 34 C 330 10, 358 66, 396 38 C 428 16, 456 58, 480 40',
};

interface MagneticLinkProps {
  href: string;
  children: React.ReactNode;
  variant?: 'primary' | 'ghost';
  className?: string;
}

/**
 * Magnetic CTA. Only the inner label moves; the anchor keeps its geometry,
 * focus outline and hit area. Disabled for reduced motion and coarse pointers.
 */
function MagneticLink({
  href,
  children,
  variant = 'primary',
  className,
}: MagneticLinkProps) {
  const innerRef = React.useRef<HTMLSpanElement>(null);

  const handleMove = (event: React.PointerEvent<HTMLSpanElement>) => {
    const inner = innerRef.current;
    if (!inner) return;
    if (!window.matchMedia('(pointer: fine)').matches) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const dx =
      (event.clientX - (rect.left + rect.width / 2)) / (rect.width / 2);
    const dy =
      (event.clientY - (rect.top + rect.height / 2)) / (rect.height / 2);
    const max = 5;
    inner.style.transform = `translate(${(dx * max).toFixed(2)}px, ${(dy * max).toFixed(2)}px)`;
  };

  const reset = () => {
    const inner = innerRef.current;
    if (inner) inner.style.transform = 'translate(0, 0)';
  };

  return (
    <span
      className="landing-magnetic"
      onPointerMove={handleMove}
      onPointerLeave={reset}
      onPointerCancel={reset}
    >
      <Link
        href={href}
        className={cn(
          'landing-cta',
          variant === 'primary' ? 'landing-cta--primary' : 'landing-cta--ghost',
          className,
        )}
      >
        <span ref={innerRef} className="landing-magnetic__inner">
          {children}
        </span>
      </Link>
    </span>
  );
}

export function SectionHeading({
  titleLead,
  titleAccent,
  id,
}: {
  titleLead: string;
  titleAccent: string;
  id: string;
}) {
  return (
    <h2 id={id} className="landing-h2">
      {titleLead} <em>{titleAccent}</em>
    </h2>
  );
}

/* ------------------------------------------------------------------ */

export function HeroSection({
  copy,
  loginHref,
  registerHref,
}: {
  copy: LandingCopy;
  loginHref: string;
  registerHref: string;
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
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/assets/images/hero-illustration.webp"
              alt=""
              aria-hidden="true"
              className="h-auto w-full"
              draggable={false}
            />
          </div>

          <div className="landing-bubble landing-bubble--server">
            <span className="landing-bubble__label">
              {copy.hero.serverLabel}
            </span>
            <span lang="en">{copy.hero.serverLine}</span>
          </div>

          <div className="landing-hero__ticket">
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
              <MagneticLink href={registerHref}>
                {copy.hero.primaryCta}
                <ArrowRight aria-hidden="true" className="size-4" />
              </MagneticLink>
              <Link href={loginHref} className="landing-cta landing-cta--ghost">
                {copy.hero.secondaryCta}
              </Link>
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
            <ArrowDown aria-hidden="true" className="size-4" />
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

/* ------------------------------------------------------------------ */

export function EnterSection({
  copy,
  activeState,
  onSelectState,
  isPaused,
  reducedMotion,
}: {
  copy: LandingCopy;
  activeState: Exclude<OrbVoiceState, 'transition'>;
  onSelectState: (state: Exclude<OrbVoiceState, 'transition'>) => void;
  isPaused: boolean;
  reducedMotion: boolean;
}) {
  return (
    <section
      id="scene-enter"
      data-scene="enter"
      data-polarity="dark"
      aria-labelledby="scene-enter-title"
      className="landing-night landing-enter"
    >
      <div className="landing-wrap landing-wrap--wide w-full">
        <div className="relative z-10 grid items-center gap-10 lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)] lg:grid-rows-[auto_auto]">
          <div className="lg:col-start-1 lg:row-start-1">
            <h2 id="scene-enter-title" className="sr-only">
              {copy.enter.words.join(' ')}
            </h2>
            <div className="landing-enter__words mt-6" aria-hidden="true">
              {copy.enter.words.map((word) => (
                <span key={word} data-enter-word>
                  {word}
                </span>
              ))}
            </div>
            <p className="landing-lead mt-8 max-w-[38ch]">{copy.enter.body}</p>
          </div>

          <div
            aria-hidden="true"
            data-orb-voice={activeState}
            className="landing-orb-scene mx-auto aspect-square w-full max-w-[21rem] sm:max-w-[25rem] lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:max-w-[40rem] lg:justify-self-center xl:max-w-[42rem] 2xl:max-w-[44rem]"
          >
            <span className="landing-orb-scene__halo" />
            <span className="landing-orb-scene__orbit landing-orb-scene__orbit--outer" />
            <span className="landing-orb-scene__orbit landing-orb-scene__orbit--inner" />
            <SectionOrb
              section="enter"
              voiceState={activeState}
              isPaused={isPaused}
              reducedMotion={reducedMotion}
              interactive
            />
          </div>

          <div className="flex flex-col gap-3 lg:col-start-1 lg:row-start-2">
            <p className="text-[0.66rem] font-semibold uppercase tracking-[0.18em] text-[var(--night-muted)]">
              {copy.enter.orbCue}
            </p>
            <div
              role="group"
              aria-label={copy.enter.orbActionLabel}
              className="landing-state-control"
            >
              {copy.enter.orbStates.map((state) => (
                <button
                  key={state.id}
                  type="button"
                  aria-pressed={state.id === activeState}
                  onClick={() => onSelectState(state.id)}
                  className="landing-state-chip"
                >
                  <span
                    aria-hidden="true"
                    className="landing-state-chip__dot"
                  />
                  {state.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="landing-enter__meta" data-enter-meta>
          <span className="text-[0.66rem] font-semibold uppercase tracking-[0.2em] text-[var(--night-muted)]">
            02 - {copy.enter.kicker}
          </span>
          <span
            aria-live="polite"
            className="landing-orb-state"
            data-orb-state={activeState}
          >
            {copy.orb.stateNames[activeState]}
          </span>
          <span className="text-[0.66rem] font-semibold uppercase tracking-[0.2em] text-[var(--night-muted)]">
            {copy.orb.stageLabel}
          </span>
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */

export function ConversationSection({
  copy,
  activeState,
  onSelectState,
}: {
  copy: LandingCopy;
  activeState: Exclude<OrbVoiceState, 'transition'>;
  onSelectState: (state: Exclude<OrbVoiceState, 'transition'>) => void;
}) {
  const active =
    copy.conversation.interactiveStates.find((s) => s.id === activeState) ??
    copy.conversation.interactiveStates[0];

  return (
    <section
      id="scene-conversation"
      data-scene="conversation"
      data-polarity="light"
      aria-labelledby="scene-conversation-title"
      className="landing-conversation landing-band landing-section"
    >
      <div className="landing-wrap">
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)] lg:items-end">
          <SectionHeading
            id="scene-conversation-title"
            titleLead={copy.conversation.titleLead}
            titleAccent={copy.conversation.titleAccent}
          />
          <div className="flex flex-col gap-3 lg:pb-2">
            <p className="landing-lead">{copy.conversation.description}</p>
            <span className="inline-flex w-fit items-center gap-2 rounded-full border border-[color-mix(in_srgb,var(--lavender-ink)_28%,transparent)] px-3 py-1 text-[0.65rem] font-semibold uppercase tracking-[0.14em]">
              {copy.conversation.previewTag}
            </span>
          </div>
        </div>

        <div className="landing-conversation__grid mt-12 lg:mt-16">
          <div className="flex flex-col gap-8">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[color-mix(in_srgb,var(--lavender-ink)_20%,transparent)] pb-3">
              <div>
                <p className="text-sm font-semibold">
                  {copy.conversation.scenarioTitle}
                </p>
                <p className="text-[0.72rem] uppercase tracking-[0.12em] opacity-70">
                  {copy.conversation.scenarioRole}
                </p>
              </div>
            </div>

            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/assets/images/menu-talk-illustration.webp"
              alt=""
              aria-hidden="true"
              className="mx-auto h-auto w-full max-w-[34rem]"
              draggable={false}
            />

            <div className="landing-dialogue">
              <blockquote className="landing-quote">
                <span className="landing-quote__label">
                  <Bot aria-hidden="true" className="size-3.5" />
                  {copy.conversation.guestLabel}
                </span>
                <p className="landing-quote__text" lang="en">
                  {copy.conversation.guestTurn}
                </p>
              </blockquote>
              <blockquote className="landing-quote landing-quote--reply">
                <span className="landing-quote__label">
                  <UserRound aria-hidden="true" className="size-3.5" />
                  {copy.conversation.studentLabel}
                </span>
                <p className="landing-quote__text" lang="en">
                  {copy.conversation.studentTurn}
                </p>
              </blockquote>
            </div>
            <p className="landing-note">{copy.conversation.timingNote}</p>
          </div>

          <aside className="landing-conversation__aside flex flex-col gap-8">
            <div className="flex flex-col gap-3">
              <p className="text-xs font-semibold uppercase tracking-[0.14em] opacity-75">
                {copy.conversation.statePrompt}
              </p>
              <div
                role="group"
                aria-label={copy.conversation.statePrompt}
                className="landing-state-control"
              >
                {copy.conversation.interactiveStates.map((state) => (
                  <button
                    key={state.id}
                    type="button"
                    aria-pressed={state.id === activeState}
                    onClick={() => onSelectState(state.id)}
                    className="landing-state-chip"
                  >
                    <span
                      aria-hidden="true"
                      className="landing-state-chip__dot"
                    />
                    {state.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="landing-conversation__voice flex flex-col justify-center gap-2">
              <div
                aria-hidden="true"
                className="landing-wave"
                data-active={activeState}
              >
                {WAVE_HEIGHTS[activeState].map((height, index) => (
                  <span
                    key={index}
                    style={{
                      height: `${Math.max(8, height)}%`,
                      animationDelay: `${index * 78}ms`,
                    }}
                  />
                ))}
              </div>
              <p aria-live="polite" className="text-xs opacity-80">
                <span className="font-semibold">{active.label}</span>
                {' - '}
                {active.caption}
              </p>
            </div>

            <div className="landing-objectives">
              <h3 className="text-xs font-semibold uppercase tracking-[0.14em] opacity-75">
                {copy.conversation.objectivesTitle}
              </h3>
              <ul className="flex flex-col gap-3">
                {copy.conversation.objectives.map((objective) => (
                  <li key={objective}>
                    <Check aria-hidden="true" className="size-4" />
                    <span>{objective}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="landing-turnflow">
              <h3 className="text-xs font-semibold uppercase tracking-[0.14em] opacity-75">
                {copy.conversation.turnFlowTitle}
              </h3>
              <ol className="flex flex-col gap-4">
                {copy.conversation.turnFlow.map((item, index) => (
                  <li key={item.step}>
                    <span className="landing-turnflow__num">{index + 1}</span>
                    <div>
                      <p className="text-sm font-semibold">{item.step}</p>
                      <p className="text-xs opacity-80">{item.detail}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </div>
          </aside>
        </div>
      </div>
      <p className="sr-only">{copy.conversation.illustrationLabel}</p>
    </section>
  );
}

/* ------------------------------------------------------------------ */

export function ActivitySection({ copy }: { copy: LandingCopy }) {
  const [activeIndex, setActiveIndex] = React.useState(0);
  const sectionRef = React.useRef<HTMLElement>(null);
  const [inView, setInView] = React.useState(false);

  React.useEffect(() => {
    const section = sectionRef.current;
    if (!section || !('IntersectionObserver' in window)) return;
    const observer = new IntersectionObserver(
      ([entry]) => setInView(entry.isIntersecting),
      { threshold: 0.35 },
    );
    observer.observe(section);
    return () => observer.disconnect();
  }, []);

  const [cycle, setCycle] = React.useState(0);

  React.useEffect(() => {
    if (!inView) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      return;
    }
    const total = copy.activity.questions.length;
    const timer = window.setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % total);
    }, 3000);
    return () => window.clearInterval(timer);
  }, [inView, copy.activity.questions.length, cycle]);

  const selectQuestion = (index: number) => {
    setActiveIndex(index);
    setCycle((prev) => prev + 1);
  };

  const current =
    copy.activity.questions[activeIndex] ?? copy.activity.questions[0];

  const handleKeyDown = (
    event: React.KeyboardEvent<HTMLButtonElement>,
    index: number,
  ) => {
    const total = copy.activity.questions.length;
    if (event.key === 'ArrowRight') {
      selectQuestion((index + 1) % total);
    } else if (event.key === 'ArrowLeft') {
      selectQuestion((index - 1 + total) % total);
    } else if (event.key === 'Home') {
      selectQuestion(0);
    } else if (event.key === 'End') {
      selectQuestion(total - 1);
    }
  };

  return (
    <section
      ref={sectionRef}
      id="scene-activity"
      data-scene="activity"
      data-polarity="light"
      aria-labelledby="scene-activity-title"
      className="landing-section relative"
    >
      <div className="landing-wrap">
        <div className="grid gap-6 lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)] lg:items-end">
          <SectionHeading
            id="scene-activity-title"
            titleLead={copy.activity.titleLead}
            titleAccent={copy.activity.titleAccent}
          />
          <div className="flex flex-col gap-3 lg:pb-2">
            <p className="landing-lead">{copy.activity.description}</p>
            <p className="landing-note">{copy.activity.tabHint}</p>
          </div>
        </div>

        <div className="mt-12 lg:mt-16">
          <div
            role="tablist"
            aria-label={copy.activity.progressLabel}
            className="landing-activity__rail"
          >
            {copy.activity.questions.map((item, index) => {
              const selected = index === activeIndex;
              return (
                <button
                  key={item.stage}
                  type="button"
                  role="tab"
                  id={`activity-tab-${item.stage}`}
                  aria-selected={selected}
                  aria-controls={`activity-panel-${item.stage}`}
                  onClick={() => selectQuestion(index)}
                  onKeyDown={(event) => handleKeyDown(event, index)}
                  className="landing-activity__tab"
                >
                  <span className="landing-activity__num">{item.stage}</span>
                  <span className="landing-activity__focus">{item.focus}</span>
                </button>
              );
            })}
          </div>

          <div
            role="tabpanel"
            id={`activity-panel-${current.stage}`}
            aria-labelledby={`activity-tab-${current.stage}`}
            className="landing-activity__panel"
          >
            <div className="relative flex flex-wrap items-center justify-between gap-3">
              <span className="text-[0.65rem] font-bold uppercase tracking-[0.16em]">
                {current.focus}
              </span>
            </div>
            <div className="landing-activity__body relative mt-6">
              <div>
                <p className="landing-activity__prompt" lang="en">
                  {current.prompt}
                </p>
              </div>
              <div className="landing-activity__session">
                <span className="inline-flex w-fit items-center gap-2 rounded-full border border-[color-mix(in_srgb,var(--mint-ink)_35%,transparent)] px-3 py-1 text-[0.65rem] font-semibold uppercase tracking-[0.12em]">
                  <Mic aria-hidden="true" className="size-3.5" />
                  {copy.activity.previewTag}
                </span>
                <div className="landing-activity__dots" aria-hidden="true">
                  {copy.activity.questions.map((item, index) => (
                    <span key={item.stage} data-on={index <= activeIndex} />
                  ))}
                </div>
                <p className="max-w-[36ch] text-xs leading-relaxed opacity-80">
                  {copy.activity.assessmentRule}
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */

export function VocabSection({ copy }: { copy: LandingCopy }) {
  const [tier, setTier] = React.useState<'word' | 'phrase' | 'sentence'>(
    'phrase',
  );
  const active =
    copy.vocab.tiers.find((item) => item.id === tier) ?? copy.vocab.tiers[0];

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
          <div className="flex flex-col gap-5">
            <h2 id="scene-vocab-title" className="landing-h2">
              {copy.vocab.titleLead} <em>{copy.vocab.titleAccent}</em>
            </h2>
            <p className="landing-lead">{copy.vocab.description}</p>
            <span className="inline-flex w-fit items-center gap-2 rounded-full border border-[color-mix(in_srgb,var(--peach-ink)_30%,transparent)] px-3 py-1 text-[0.65rem] font-semibold uppercase tracking-[0.14em]">
              {copy.vocab.previewTag}
            </span>
          </div>

          <div className="flex flex-col gap-6">
            <div
              role="tablist"
              aria-label={copy.vocab.tierLabel}
              className="flex flex-wrap gap-2"
            >
              {copy.vocab.tiers.map((item) => (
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
              className="flex flex-col gap-4 border-t border-[color-mix(in_srgb,var(--peach-ink)_22%,transparent)] pt-6"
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
              <div className="flex items-center gap-3">
                <span
                  aria-hidden="true"
                  className="inline-flex size-10 items-center justify-center rounded-full bg-[var(--peach-ink)] text-[var(--peach)]"
                >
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
                  d={VOCAB_CURVES[tier]}
                  fill="none"
                  stroke="var(--peach-ink)"
                  strokeWidth="2.4"
                  strokeLinecap="round"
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

/* ------------------------------------------------------------------ */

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
        <div className="grid gap-8 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)] lg:items-end">
          <SectionHeading
            id="scene-journey-title"
            titleLead={copy.journey.titleLead}
            titleAccent={copy.journey.titleAccent}
          />
          <p className="landing-lead lg:pb-2">{copy.journey.description}</p>
        </div>

        <div className="mt-10 lg:mt-14" data-parallax="12">
          <div className="landing-journey__diagram" aria-hidden="true">
            <div className="landing-journey__node landing-journey__node--book">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/assets/images/book-illustration.webp"
                alt=""
                draggable={false}
              />
            </div>
            <div className="landing-journey__node landing-journey__node--table">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/assets/images/table-illustration.webp"
                alt=""
                draggable={false}
              />
            </div>
            <div className="landing-journey__node landing-journey__node--mic">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/assets/images/mic-illustration.webp"
                alt=""
                draggable={false}
              />
            </div>
          </div>
        </div>

        <ol className="landing-journey__steps">
          {copy.journey.steps.map((step) => (
            <li key={step.step} className="landing-journey__step">
              <span className="landing-journey__step-num">{step.step}</span>
              <h3 className="landing-h3">{step.title}</h3>
              <p className="text-sm leading-relaxed text-[var(--ink-soft)]">
                {step.detail}
              </p>
              <p className="mt-auto pt-3 text-[0.7rem] font-semibold uppercase tracking-[0.1em] text-[var(--fuchsia-deep)]">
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

/* ------------------------------------------------------------------ */

export function RolesSection({
  copy,
  loginHref,
  registerHref,
}: {
  copy: LandingCopy;
  loginHref: string;
  registerHref: string;
}) {
  return (
    <section
      id="scene-roles"
      data-scene="roles"
      data-polarity="light"
      aria-labelledby="scene-roles-title"
      className="landing-section"
    >
      <div className="landing-wrap">
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.8fr)] lg:items-end">
          <SectionHeading
            id="scene-roles-title"
            titleLead={copy.roles.titleLead}
            titleAccent={copy.roles.titleAccent}
          />
          <div className="flex flex-col gap-3 lg:pb-2">
            <p className="landing-lead">{copy.roles.description}</p>
            <p className="landing-note">{copy.roles.roleSeparationNote}</p>
          </div>
        </div>

        <div className="landing-roles__grid">
          <article className="landing-role landing-role--student">
            <span className="landing-role__badge">
              {copy.roles.student.badge}
            </span>
            <h3 className="landing-h3">{copy.roles.student.title}</h3>
            <p className="text-sm leading-relaxed text-[var(--ink-soft)]">
              {copy.roles.student.description}
            </p>
            <ul>
              {copy.roles.student.points.map((point) => (
                <li key={point}>
                  <Check aria-hidden="true" className="size-4" />
                  <span>{point}</span>
                </li>
              ))}
            </ul>
            <div className="mt-2">
              <MagneticLink href={registerHref} className="w-full sm:w-auto">
                {copy.roles.student.ctaLabel}
                <ArrowRight aria-hidden="true" className="size-4" />
              </MagneticLink>
            </div>
          </article>

          <article className="landing-role landing-role--lecturer">
            <span className="landing-role__badge">
              {copy.roles.lecturer.badge}
            </span>
            <h3 className="landing-h3">{copy.roles.lecturer.title}</h3>
            <p className="text-sm leading-relaxed text-[var(--ink-soft)]">
              {copy.roles.lecturer.description}
            </p>
            <ul>
              {copy.roles.lecturer.points.map((point) => (
                <li key={point}>
                  <Check aria-hidden="true" className="size-4" />
                  <span>{point}</span>
                </li>
              ))}
            </ul>
            <div className="mt-2">
              <Link
                href={loginHref}
                className="landing-cta landing-cta--ghost w-full sm:w-auto"
              >
                {copy.roles.lecturer.ctaLabel}
              </Link>
            </div>
          </article>
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */

export function ClosingSection({
  copy,
  loginHref,
  registerHref,
  isPaused,
  reducedMotion,
}: {
  copy: LandingCopy;
  loginHref: string;
  registerHref: string;
  isPaused: boolean;
  reducedMotion: boolean;
}) {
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
          <div>
            <h2
              id="scene-closing-title"
              className="landing-display landing-closing__title mt-5"
            >
              {copy.closing.title}
            </h2>
            <p className="landing-lead mt-6">{copy.closing.lead}</p>
            <div className="landing-closing__actions">
              <MagneticLink href={registerHref}>
                {copy.closing.primaryCta}
                <ArrowRight aria-hidden="true" className="size-4" />
              </MagneticLink>
              <Link
                href={loginHref}
                className="landing-cta landing-cta--ghost text-[var(--night-ink)]"
              >
                {copy.closing.secondaryCta}
              </Link>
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
              interactive
            />
          </div>
        </div>

        <div className="landing-closing__facts">
          <div className="landing-closing__fact">
            <h3>{copy.closing.scopeTitle}</h3>
            <p>{copy.closing.scopeBody}</p>
          </div>
          <div className="landing-closing__fact">
            <h3>{copy.closing.privacyTitle}</h3>
            <p>{copy.closing.privacyBody}</p>
          </div>
        </div>
      </div>
    </section>
  );
}

export function LandingFooter({ copy }: { copy: LandingCopy }) {
  const year = new Date().getFullYear();

  return (
    <footer className="landing-footer">
      <div className="landing-wrap landing-footer__main">
        <div className="landing-footer__brand">
          <p className="landing-footer__wordmark">i-serve</p>
          <p className="landing-footer__tagline">{copy.closing.footerNote}</p>
        </div>
        <nav
          aria-label={copy.nav.pageSectionsLabel}
          className="landing-footer__links"
        >
          {copy.closing.footerLinks.map((link) => (
            <a key={link.href} href={link.href} className="landing-nav-link">
              {link.label}
            </a>
          ))}
        </nav>
      </div>
      <div className="landing-wrap landing-footer__legal">
        <p>© {year} i-serve · Beyond the Menu</p>
        <p>{copy.closing.footerRights}</p>
      </div>
    </footer>
  );
}

export { MagneticLink, BrushUnderline };
