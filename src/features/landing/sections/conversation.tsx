'use client';

import { Bot, Check, UserRound } from 'lucide-react';
import type { LandingCopy } from '../landing-copy';
import {
  PreviewTag,
  SectionHeading,
  StateChipGroup,
  WaveBars,
  type LandingVoiceState,
} from './shared';

export function ConversationSection({
  copy,
  activeState,
  onSelectState,
}: {
  copy: LandingCopy;
  activeState: LandingVoiceState;
  onSelectState: (state: LandingVoiceState) => void;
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
        <div
          className="grid gap-6 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)] lg:items-end"
          data-reveal
        >
          <SectionHeading
            id="scene-conversation-title"
            titleLead={copy.conversation.titleLead}
            titleAccent={copy.conversation.titleAccent}
          />
          <div className="flex flex-col gap-3 lg:pb-2">
            <p className="landing-lead">{copy.conversation.description}</p>
            <PreviewTag tone="conversation">
              {copy.conversation.previewTag}
            </PreviewTag>
          </div>
        </div>

        <div className="landing-conversation__grid mt-12 lg:mt-16">
          <div className="flex flex-col gap-8">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[color-mix(in_srgb,var(--activity-lavender-ink)_20%,transparent)] pb-3">
              <div>
                <p className="text-sm font-semibold">
                  {copy.conversation.scenarioTitle}
                </p>
                <p className="text-[0.72rem] uppercase tracking-[0.12em]">
                  {copy.conversation.scenarioRole}
                </p>
              </div>
            </div>

            <picture className="block w-full">
              <source
                srcSet="/assets/images/menu-talk-illustration.avif"
                type="image/avif"
              />
              <img
                src="/assets/images/menu-talk-illustration.webp"
                alt=""
                aria-hidden="true"
                width={697}
                height={522}
                loading="lazy"
                decoding="async"
                fetchPriority="low"
                data-parallax="16"
                className="mx-auto h-auto w-full max-w-[34rem]"
                draggable={false}
              />
            </picture>

            <div className="landing-dialogue">
              <blockquote className="landing-quote" data-reveal="slide">
                <span className="landing-quote__label">
                  <Bot aria-hidden="true" className="size-3.5" />
                  {copy.conversation.guestLabel}
                </span>
                <p className="landing-quote__text" lang="en">
                  {copy.conversation.guestTurn}
                </p>
              </blockquote>
              <blockquote
                className="landing-quote landing-quote--reply"
                data-reveal="slide"
                data-reveal-delay="0.12"
              >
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
            <div className="flex flex-col gap-3" data-reveal>
              <p className="text-xs font-semibold uppercase tracking-[0.14em] opacity-75">
                {copy.conversation.statePrompt}
              </p>
              <StateChipGroup
                label={copy.conversation.statePrompt}
                options={copy.conversation.interactiveStates}
                active={activeState}
                onSelect={onSelectState}
              />
            </div>

            <div
              className="landing-conversation__voice flex flex-col justify-center gap-2"
              data-reveal
            >
              <WaveBars activeState={activeState} />
              <p aria-live="polite" className="text-xs opacity-80">
                <span className="font-semibold">{active.label}</span>
                {' - '}
                {active.caption}
              </p>
            </div>

            <div className="landing-objectives" data-reveal-group>
              <h3 className="text-xs font-semibold uppercase tracking-[0.14em] opacity-75">
                {copy.conversation.objectivesTitle}
              </h3>
              <ul className="flex flex-col gap-3">
                {copy.conversation.objectives.map((objective) => (
                  <li key={objective} data-reveal-item>
                    <Check aria-hidden="true" className="size-4" />
                    <span>{objective}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="landing-turnflow" data-reveal-group>
              <h3 className="text-xs font-semibold uppercase tracking-[0.14em] opacity-75">
                {copy.conversation.turnFlowTitle}
              </h3>
              <ol className="flex flex-col gap-4">
                {copy.conversation.turnFlow.map((item, index) => (
                  <li key={item.step} data-reveal-item>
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
