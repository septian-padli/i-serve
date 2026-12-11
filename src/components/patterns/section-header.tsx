import * as React from 'react';
import { cn } from '@/lib/ui/cn';

export interface SectionHeaderProps {
  id?: string;
  title?: string;
  description?: string;
  eyebrow?: string;
  badge?: React.ReactNode;
  actions?: React.ReactNode;
  headingLevel?: 'h2' | 'h3';
  divider?: boolean;
  className?: string;
}

const TITLE_CLASSES: Record<'h2' | 'h3', string> = {
  h2: 'text-balance text-2xl font-semibold leading-tight tracking-tight text-foreground',
  h3: 'text-balance text-lg font-semibold leading-snug tracking-tight text-foreground',
};

/**
 * Single heading anatomy for page sections and cards: optional eyebrow, title
 * with adjacent badge, description below, actions to the side.
 */
export function SectionHeader({
  id,
  title,
  description,
  eyebrow,
  badge,
  actions,
  headingLevel = 'h2',
  divider = false,
  className,
}: SectionHeaderProps) {
  const HeadingTag = headingLevel;

  return (
    <div
      className={cn(
        'flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between',
        divider && 'border-b border-border pb-4',
        className,
      )}
    >
      <div className="min-w-0 space-y-1.5">
        {eyebrow ? (
          <p className="text-xs font-medium uppercase tracking-[0.14em] text-muted-foreground">
            {eyebrow}
          </p>
        ) : null}
        {title || badge ? (
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
            {title ? (
              <HeadingTag id={id} className={TITLE_CLASSES[headingLevel]}>
                {title}
              </HeadingTag>
            ) : null}
            {badge}
          </div>
        ) : null}
        {description ? (
          <p className="max-w-prose text-sm leading-relaxed text-muted-foreground">
            {description}
          </p>
        ) : null}
      </div>
      {actions ? (
        <div className="flex shrink-0 flex-wrap items-center gap-2 sm:justify-end">
          {actions}
        </div>
      ) : null}
    </div>
  );
}
