import * as React from 'react';
import { cn } from '@/lib/ui/cn';

export interface CheckboxProps extends Omit<
  React.InputHTMLAttributes<HTMLInputElement>,
  'type'
> {
  label: string;
  description?: string;
}

const Checkbox = React.forwardRef<HTMLInputElement, CheckboxProps>(
  ({ id, label, description, className, ...props }, ref) => {
    const generatedId = React.useId();
    const inputId = id ?? generatedId;
    const descriptionId = description ? `${inputId}-desc` : undefined;

    return (
      <div
        className={cn(
          'flex min-h-11 items-start gap-3 rounded-md px-1 py-1.5',
          props.disabled && 'opacity-70',
          className,
        )}
      >
        <input
          ref={ref}
          id={inputId}
          type="checkbox"
          className={cn(
            'mt-0.5 size-5 shrink-0 cursor-pointer rounded-[0.35rem] border border-input accent-[var(--primary)]',
            'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
            'disabled:cursor-not-allowed',
          )}
          {...props}
          aria-describedby={props['aria-describedby'] ?? descriptionId}
        />
        <span className="flex min-w-0 flex-col gap-0.5">
          <label
            htmlFor={inputId}
            className={cn(
              'text-sm font-medium leading-snug text-foreground',
              props.disabled ? 'cursor-not-allowed' : 'cursor-pointer',
            )}
          >
            {label}
          </label>
          {description ? (
            <span
              id={descriptionId}
              className="text-xs leading-relaxed text-muted-foreground"
            >
              {description}
            </span>
          ) : null}
        </span>
      </div>
    );
  },
);
Checkbox.displayName = 'Checkbox';

export { Checkbox };
