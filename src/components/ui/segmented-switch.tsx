'use client';

import * as React from 'react';
import { cn } from '@/lib/ui/cn';
import { Button } from './button';

export interface SegmentedSwitchOption<T extends string = string> {
  readonly value: T;
  readonly label: React.ReactNode;
  readonly ariaLabel?: string;
  readonly title?: string;
  readonly disabled?: boolean;
}

export interface SegmentedSwitchProps<T extends string = string> {
  value: T;
  onValueChange: (value: T) => void;
  options: readonly [SegmentedSwitchOption<T>, SegmentedSwitchOption<T>];
  ariaLabel?: string;
  ariaLabelledBy?: string;
  disabled?: boolean;
  busy?: boolean;
  fullWidthOnMobile?: boolean;
  className?: string;
}

/**
 * Two-option sliding pill switch shared by settings and editor mode toggles.
 */
export function SegmentedSwitch<T extends string = string>({
  value,
  onValueChange,
  options,
  ariaLabel,
  ariaLabelledBy,
  disabled = false,
  busy = false,
  fullWidthOnMobile = false,
  className,
}: SegmentedSwitchProps<T>) {
  const activeIndex = options[1].value === value ? 1 : 0;

  return (
    <div
      role="group"
      aria-label={ariaLabel}
      aria-labelledby={ariaLabelledBy}
      aria-busy={busy || undefined}
      className={cn(
        'relative shrink-0 grid-cols-2 items-center gap-1 rounded-full border border-border bg-muted p-1 transition-colors duration-300',
        fullWidthOnMobile
          ? 'grid w-full sm:inline-grid sm:w-fit'
          : 'inline-grid w-fit',
        className,
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          'pointer-events-none absolute top-1 bottom-1 left-1 w-[calc((100%-0.75rem)/2)] rounded-full border border-[var(--activity-conversation-line)] bg-[var(--activity-conversation)] shadow-[var(--shadow-surface)] transition-[transform,background-color,border-color,box-shadow] duration-300 ease-out',
          activeIndex === 1
            ? 'translate-x-[calc(100%+0.25rem)]'
            : 'translate-x-0',
        )}
      />
      {options.map((option) => {
        const isSelected = value === option.value;
        return (
          <Button
            key={option.value}
            type="button"
            size="sm"
            variant="ghost"
            aria-pressed={isSelected}
            aria-label={option.ariaLabel}
            title={option.title}
            disabled={disabled || option.disabled}
            onClick={() => onValueChange(option.value)}
            className={cn(
              'relative z-10 min-h-11 w-full min-w-11 rounded-full border border-transparent px-3.5 text-xs transition-colors duration-300 sm:min-h-9 sm:min-w-11 sm:px-3.5',
              isSelected
                ? 'font-semibold text-[var(--activity-conversation-ink)] hover:bg-transparent hover:text-[var(--activity-conversation-ink)] active:bg-transparent'
                : 'font-medium text-muted-foreground hover:bg-card/50 hover:text-foreground',
            )}
          >
            {option.label}
          </Button>
        );
      })}
    </div>
  );
}
