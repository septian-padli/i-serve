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

    return (
      <label
        htmlFor={inputId}
        className={cn(
          'flex min-h-11 cursor-pointer items-start gap-3 rounded-md px-1 py-1.5',
          props.disabled && 'cursor-not-allowed opacity-70',
          className,
        )}
      >
        <input
          ref={ref}
          id={inputId}
          type="checkbox"
          className={cn(
            'mt-0.5 size-5 shrink-0 cursor-pointer rounded-sm border border-input accent-primary',
            'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
            'disabled:cursor-not-allowed',
          )}
          {...props}
        />
        <span className="flex min-w-0 flex-col gap-0.5">
          <span className="text-sm font-medium leading-snug text-foreground">
            {label}
          </span>
          {description ? (
            <span className="text-xs leading-relaxed text-muted-foreground">
              {description}
            </span>
          ) : null}
        </span>
      </label>
    );
  },
);
Checkbox.displayName = 'Checkbox';

export { Checkbox };
