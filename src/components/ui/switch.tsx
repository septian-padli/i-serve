'use client';

import * as React from 'react';
import { cn } from '@/lib/ui/cn';

export interface SwitchProps {
  id?: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  label: string;
  description?: string;
  disabled?: boolean;
  className?: string;
}

export function Switch({
  id,
  checked,
  onCheckedChange,
  label,
  description,
  disabled = false,
  className,
}: SwitchProps) {
  const generatedId = React.useId();
  const buttonId = id ?? generatedId;
  const descriptionId = description ? `${buttonId}-desc` : undefined;

  return (
    <div className={cn('flex items-center justify-between gap-4', className)}>
      <div className="min-w-0 space-y-0.5">
        <label
          htmlFor={buttonId}
          className={cn(
            'block text-sm font-medium leading-snug text-foreground',
            disabled ? 'cursor-not-allowed opacity-70' : 'cursor-pointer',
          )}
        >
          {label}
        </label>
        {description ? (
          <p
            id={descriptionId}
            className="text-xs leading-relaxed text-muted-foreground"
          >
            {description}
          </p>
        ) : null}
      </div>

      <button
        id={buttonId}
        type="button"
        role="switch"
        aria-checked={checked}
        aria-describedby={descriptionId}
        disabled={disabled}
        onClick={() => onCheckedChange(!checked)}
        className={cn(
          'relative inline-flex min-h-11 min-w-14 shrink-0 cursor-pointer items-center justify-center rounded-md p-1',
          'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
          'disabled:cursor-not-allowed disabled:opacity-50',
        )}
      >
        <span
          aria-hidden="true"
          className={cn(
            'relative inline-flex h-6 w-11 items-center rounded-full border transition-colors duration-150',
            checked ? 'border-primary bg-primary' : 'border-input bg-muted',
          )}
        >
          <span
            className={cn(
              'inline-block size-4 rounded-full bg-white shadow-xs transition-transform duration-150',
              checked ? 'translate-x-5' : 'translate-x-1',
            )}
          />
        </span>
      </button>
    </div>
  );
}
