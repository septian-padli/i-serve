'use client';

import type { LandingCopy } from '../landing-copy';
import type { OrbVoiceState } from '../orb-director';
import { SectionOrb } from '../section-orb';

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
