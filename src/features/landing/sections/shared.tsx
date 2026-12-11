'use client';

import * as React from 'react';
import Link from 'next/link';

import { Button } from '@/components/ui/button';
import { ChipButton } from '@/components/ui/chip';
import { Heading } from '@/components/ui/typography';
import { cn } from '@/lib/ui/cn';
import type { OrbVoiceState } from '../orb-director';

export type LandingVoiceState = Exclude<OrbVoiceState, 'transition'>;

export interface StateChipOption {
  id: LandingVoiceState;
  label: string;
}

export const WAVE_HEIGHTS: Record<LandingVoiceState, readonly number[]> = {
  idle: [10, 18, 14, 22, 16, 12, 20, 15, 11, 17, 13, 9, 15, 11],
  listening: [16, 34, 24, 46, 32, 52, 38, 28, 42, 30, 22, 16, 26, 18],
  processing: [22, 28, 34, 40, 46, 40, 34, 40, 46, 34, 28, 22, 30, 24],
  speaking: [20, 48, 68, 38, 62, 54, 70, 44, 60, 36, 52, 26, 44, 30],
};

export const VOCAB_CURVES: Record<'word' | 'phrase' | 'sentence', string> = {
  word: 'M 0 40 Q 60 14, 120 40 T 240 40 T 360 40 T 480 40',
  phrase:
    'M 0 40 C 46 8, 92 72, 138 40 C 184 8, 230 72, 276 40 C 322 14, 368 66, 414 38 C 446 20, 464 52, 480 40',
  sentence:
    'M 0 40 C 30 12, 58 70, 92 34 C 126 2, 156 74, 192 36 C 228 14, 258 68, 296 34 C 330 10, 358 66, 396 38 C 428 16, 456 58, 480 40',
};

export function StateChipGroup({
  label,
  options,
  active,
  onSelect,
}: {
  label: string;
  options: readonly StateChipOption[];
  active: LandingVoiceState;
  onSelect: (state: LandingVoiceState) => void;
}) {
  return (
    <div role="group" aria-label={label} className="landing-state-control">
      {options.map((option) => (
        <ChipButton
          key={option.id}
          aria-pressed={option.id === active}
          data-state={option.id}
          onClick={() => onSelect(option.id)}
          className="landing-state-chip"
        >
          <span aria-hidden="true" className="landing-state-chip__dot" />
          {option.label}
        </ChipButton>
      ))}
    </div>
  );
}

export function WaveBars({ activeState }: { activeState: LandingVoiceState }) {
  return (
    <div aria-hidden="true" className="landing-wave" data-active={activeState}>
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
  );
}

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
export function MagneticLink({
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
      <Button
        asChild
        variant={variant === 'primary' ? 'default' : 'outline'}
        size="lg"
        className={className}
      >
        <Link href={href}>
          <span ref={innerRef} className="landing-magnetic__inner">
            {children}
          </span>
        </Link>
      </Button>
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
    <Heading role="display" as="h2" id={id} className="landing-h2">
      {titleLead} <em>{titleAccent}</em>
    </Heading>
  );
}

const PREVIEW_TONE_CLASSES = {
  conversation:
    'border-[color-mix(in_srgb,var(--activity-lavender-ink)_28%,transparent)]',
  activity:
    'border-[color-mix(in_srgb,var(--activity-mint-ink)_35%,transparent)]',
  'vocab-focus':
    'border-[color-mix(in_srgb,var(--activity-peach-ink)_30%,transparent)]',
} as const;

export type PreviewTone = keyof typeof PREVIEW_TONE_CLASSES;

/**
 * Section-local preview tag. The activity family tints the border only; the
 * label keeps its quiet uppercase editorial voice.
 */
export function PreviewTag({
  tone,
  className,
  children,
}: {
  tone: PreviewTone;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <span
      className={cn(
        'inline-flex w-fit items-center gap-2 rounded-full border px-3 py-1 text-[0.65rem] font-semibold tracking-[0.14em] uppercase',
        PREVIEW_TONE_CLASSES[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}
