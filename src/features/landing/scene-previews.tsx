'use client';

import * as React from 'react';
import { Check, Volume2 } from 'lucide-react';
import { cn } from '@/lib/ui/cn';
import type { LandingCopy } from './landing-copy';
import type { OrbVoiceState } from './orb-director';

const WAVE_BAR_HEIGHTS: Record<
  Exclude<OrbVoiceState, 'transition'>,
  readonly number[]
> = {
  idle: [18, 26, 22, 32, 24, 18, 28, 22, 16, 24, 20, 14],
  listening: [24, 48, 36, 62, 44, 70, 52, 38, 56, 42, 30, 22],
  processing: [32, 38, 44, 52, 58, 52, 44, 52, 58, 44, 38, 32],
  speaking: [28, 66, 92, 54, 88, 74, 96, 60, 84, 50, 72, 34],
};

export interface ConversationPreviewProps {
  copy: LandingCopy['scene03'];
  activeState: Exclude<OrbVoiceState, 'transition'>;
  onSelectState: (state: Exclude<OrbVoiceState, 'transition'>) => void;
  motionPaused: boolean;
}

export function ConversationPreview({
  copy,
  activeState,
  onSelectState,
  motionPaused,
}: ConversationPreviewProps) {
  const activeDescriptor =
    copy.interactiveStates.find((item) => item.id === activeState) ??
    copy.interactiveStates[0];
  const barHeights = WAVE_BAR_HEIGHTS[activeState];

  return (
    <div className="flex flex-col gap-8 lg:grid lg:grid-cols-[minmax(0,1.2fr)_minmax(0,0.8fr)] lg:items-start lg:gap-12">
      <div className="landing-surface-card flex flex-col gap-6 rounded-2xl border p-6 sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--landing-border)] pb-4">
          <div className="flex flex-col gap-1">
            <h3 className="text-base font-semibold text-[var(--landing-fg)] sm:text-lg">
              {copy.scenarioTitle}
            </h3>
            <p className="text-xs font-medium text-[var(--landing-muted)] sm:text-sm">
              {copy.scenarioRole}
            </p>
          </div>
          {copy.previewBadge ? (
            <span className="inline-flex items-center rounded-full border border-[var(--landing-border-strong)] bg-[var(--landing-accent-tint)] px-3 py-1 text-xs font-medium text-[var(--landing-accent)]">
              {copy.previewBadge}
            </span>
          ) : null}
        </div>

        {/* Acoustic waveform visualization */}
        <div className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2 text-xs text-[var(--landing-muted)]">
            <span className="font-medium text-[var(--landing-fg)]">
              {activeDescriptor.label}
            </span>
            <span>{activeDescriptor.caption}</span>
          </div>
          <div
            aria-hidden="true"
            className="flex h-14 items-center gap-1.5 rounded-xl border border-[var(--landing-border)] bg-[var(--landing-surface-elevated)] px-4"
          >
            {barHeights.map((height, index) => (
              <span
                key={index}
                className={cn(
                  'landing-wave-bar h-full w-1.5 flex-1 rounded-full transition-transform duration-300',
                  activeState === 'speaking'
                    ? 'bg-[#e879f9]'
                    : activeState === 'listening'
                      ? 'bg-[#93c5fd]'
                      : 'bg-[var(--landing-muted)]/65',
                )}
                style={{
                  height: `${Math.max(18, height)}%`,
                  animationDelay: motionPaused ? undefined : `${index * 95}ms`,
                }}
              />
            ))}
          </div>
        </div>

        {/* Sample English hospitality exchange (untranslated in both EN and ID) */}
        <div className="flex flex-col gap-4" lang="en">
          <p className="text-xs font-medium text-[var(--landing-muted)]">
            {copy.dialogueLabel}
          </p>
          <div className="flex flex-col gap-3">
            <div className="rounded-xl border border-[var(--landing-border)] bg-[var(--landing-surface-elevated)] p-4">
              <p className="text-xs font-semibold text-[var(--landing-secondary)]">
                Virtual Guest
              </p>
              <p className="mt-1.5 text-sm leading-relaxed text-[var(--landing-fg)] sm:text-base">
                {copy.guestTurn}
              </p>
            </div>
            <div className="rounded-xl border border-[var(--landing-border-strong)] bg-[var(--landing-accent-tint)] p-4 sm:ml-8">
              <p className="text-xs font-semibold text-[var(--landing-accent)]">
                Student response example
              </p>
              <p className="mt-1.5 text-sm leading-relaxed text-[var(--landing-fg)] sm:text-base">
                {copy.studentTurn}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Interactive state inspector & scenario objectives */}
      <div className="flex flex-col gap-8">
        <div className="flex flex-col gap-3">
          <p className="text-sm font-semibold text-[var(--landing-fg)]">
            {copy.statePrompt}
          </p>
          <div
            role="group"
            aria-label={copy.statePrompt}
            className="grid grid-cols-2 gap-2.5"
          >
            {copy.interactiveStates.map((item) => {
              const selected = item.id === activeState;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => onSelectState(item.id)}
                  className={cn(
                    'flex min-h-11 cursor-pointer items-center justify-between rounded-lg border px-4 py-2.5 text-left text-sm font-medium transition-colors duration-150',
                    'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ring)]',
                    selected
                      ? 'border-[var(--landing-accent)] bg-[var(--landing-accent-tint)] text-[var(--landing-fg)]'
                      : 'border-[var(--landing-border)] bg-[var(--landing-surface)]/60 text-[var(--landing-muted)] hover:border-[var(--landing-border-strong)] hover:text-[var(--landing-fg)]',
                  )}
                >
                  <span>{item.label}</span>
                  <span
                    aria-hidden="true"
                    className={cn(
                      'size-2 rounded-full',
                      selected
                        ? 'bg-[var(--landing-accent)]'
                        : 'bg-[var(--landing-border-strong)]',
                    )}
                  />
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-col gap-3 border-t border-[var(--landing-border)] pt-6">
          <h3 className="text-sm font-semibold text-[var(--landing-fg)]">
            {copy.objectivesTitle}
          </h3>
          <ul className="flex flex-col gap-2.5 text-sm text-[var(--landing-muted)]">
            {copy.objectives.map((objective) => (
              <li key={objective} className="flex items-start gap-2.5">
                <Check
                  className="mt-0.5 size-4 shrink-0 text-[var(--landing-accent)]"
                  aria-hidden="true"
                />
                <span className="leading-relaxed text-[var(--landing-fg)]/90">
                  {objective}
                </span>
              </li>
            ))}
          </ul>
          <p className="pt-2 text-xs leading-relaxed text-[var(--landing-muted)]">
            {copy.timingNote}
          </p>
        </div>
      </div>
    </div>
  );
}

export interface ActivitySequencePreviewProps {
  copy: LandingCopy['scene04'];
}

export function ActivitySequencePreview({
  copy,
}: ActivitySequencePreviewProps) {
  const [activeIndex, setActiveIndex] = React.useState(0);
  const currentQuestion = copy.questions[activeIndex] ?? copy.questions[0];

  function handleKeyDown(
    event: React.KeyboardEvent<HTMLButtonElement>,
    index: number,
  ) {
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      setActiveIndex((index + 1) % copy.questions.length);
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      setActiveIndex(
        (index - 1 + copy.questions.length) % copy.questions.length,
      );
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {copy.previewBadge ? (
          <span className="inline-flex items-center rounded-full border border-[var(--landing-border-strong)] bg-[var(--landing-secondary-tint)] px-3 py-1 text-xs font-medium text-[var(--landing-secondary)]">
            {copy.previewBadge}
          </span>
        ) : (
          <span aria-hidden="true" />
        )}
        <span className="landing-tabular text-xs font-semibold text-[var(--landing-muted)]">
          {copy.stepPrefix} {activeIndex + 1} / {copy.questions.length}
        </span>
      </div>

      {/* 5-stage spatial progress selector */}
      <div
        role="tablist"
        aria-label={copy.progressLabel}
        className="grid grid-cols-5 gap-2 sm:gap-3"
      >
        {copy.questions.map((item, index) => {
          const isSelected = index === activeIndex;
          return (
            <button
              key={item.stage}
              type="button"
              role="tab"
              aria-selected={isSelected}
              aria-controls={`activity-question-panel-${item.stage}`}
              id={`activity-question-tab-${item.stage}`}
              onClick={() => setActiveIndex(index)}
              onKeyDown={(event) => handleKeyDown(event, index)}
              className={cn(
                'flex min-h-12 cursor-pointer flex-col items-start justify-between rounded-xl border p-3 text-left transition-colors duration-150',
                'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ring)]',
                isSelected
                  ? 'border-[var(--landing-accent)] bg-[var(--landing-accent-tint)] text-[var(--landing-fg)]'
                  : 'border-[var(--landing-border)] bg-[var(--landing-surface)]/55 text-[var(--landing-muted)] hover:border-[var(--landing-border-strong)] hover:text-[var(--landing-fg)]',
              )}
            >
              <span className="landing-tabular text-xs font-semibold text-[var(--landing-accent)]">
                {item.stage}
              </span>
              <span className="mt-1 hidden w-full truncate text-xs font-medium sm:block">
                {item.focus}
              </span>
            </button>
          );
        })}
      </div>

      {/* Active question panel */}
      <div
        role="tabpanel"
        id={`activity-question-panel-${currentQuestion.stage}`}
        aria-labelledby={`activity-question-tab-${currentQuestion.stage}`}
        className="landing-surface-card rounded-2xl border p-6 sm:p-8"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs font-semibold text-[var(--landing-secondary)]">
            {currentQuestion.focus}
          </span>
          <Volume2
            className="size-4 text-[var(--landing-accent)]"
            aria-hidden="true"
          />
        </div>
        <p
          lang="en"
          className="mt-4 text-lg font-medium leading-relaxed text-[var(--landing-fg)] sm:text-2xl"
        >
          {currentQuestion.prompt}
        </p>
        <p className="mt-5 border-t border-[var(--landing-border)] pt-4 text-xs leading-relaxed text-[var(--landing-muted)] sm:text-sm">
          {copy.assessmentRule}
        </p>
      </div>
    </div>
  );
}

export interface VocabFocusPreviewProps {
  copy: LandingCopy['scene05'];
}

export function VocabFocusPreview({ copy }: VocabFocusPreviewProps) {
  const [selectedTier, setSelectedTier] = React.useState<
    'word' | 'phrase' | 'sentence'
  >('phrase');
  const activeTier =
    copy.tiers.find((tier) => tier.id === selectedTier) ?? copy.tiers[0];

  const curvePath =
    selectedTier === 'word'
      ? 'M 0 36 Q 60 10, 120 36 T 240 36 T 360 36'
      : selectedTier === 'phrase'
        ? 'M 0 36 C 40 6, 80 66, 120 36 C 160 6, 200 66, 240 36 C 280 12, 320 60, 360 36'
        : 'M 0 36 C 30 8, 55 62, 90 30 C 125 4, 155 68, 190 32 C 225 10, 260 64, 300 34 C 330 14, 345 48, 360 36';

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Reference tier"
          className="inline-flex flex-wrap gap-2"
        >
          {copy.tiers.map((tier) => {
            const active = tier.id === selectedTier;
            return (
              <button
                key={tier.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setSelectedTier(tier.id)}
                className={cn(
                  'min-h-11 cursor-pointer rounded-full border px-4 py-2 text-sm font-medium transition-colors duration-150',
                  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ring)]',
                  active
                    ? 'border-[var(--landing-accent)] bg-[var(--landing-accent-tint)] text-[var(--landing-fg)]'
                    : 'border-[var(--landing-border)] bg-[var(--landing-surface)]/55 text-[var(--landing-muted)] hover:border-[var(--landing-border-strong)] hover:text-[var(--landing-fg)]',
                )}
              >
                {tier.label}
              </button>
            );
          })}
        </div>

        {copy.previewBadge ? (
          <span className="inline-flex items-center rounded-full border border-[var(--landing-border-strong)] bg-[var(--landing-accent-tint)] px-3 py-1 text-xs font-medium text-[var(--landing-accent)]">
            {copy.previewBadge}
          </span>
        ) : (
          <span aria-hidden="true" />
        )}
      </div>

      <div className="landing-surface-card rounded-2xl border p-6 sm:p-10">
        <p
          lang="en"
          className="text-2xl font-semibold tracking-tight text-[var(--landing-fg)] sm:text-4xl"
        >
          {activeTier.referenceText}
        </p>
        <p className="mt-3 text-sm leading-relaxed text-[var(--landing-muted)]">
          {activeTier.contextNote}
        </p>

        {/* Harmonic contour line */}
        <div className="mt-6 border-t border-[var(--landing-border)] pt-5">
          <svg
            aria-hidden="true"
            viewBox="0 0 360 72"
            className="h-14 w-full overflow-visible"
            preserveAspectRatio="none"
          >
            <line
              x1="0"
              y1="36"
              x2="360"
              y2="36"
              stroke="currentColor"
              strokeOpacity="0.18"
              strokeWidth="1"
            />
            <path
              d={curvePath}
              fill="none"
              stroke="#e879f9"
              strokeWidth="2.25"
              strokeLinecap="round"
            />
          </svg>
        </div>

        <p className="mt-4 text-xs leading-relaxed text-[var(--landing-muted)] sm:text-sm">
          {copy.assessmentRule}
        </p>
      </div>
    </div>
  );
}
