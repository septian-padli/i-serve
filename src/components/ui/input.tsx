import * as React from 'react';
import { cn } from '@/lib/ui/cn';

export type InputProps = React.InputHTMLAttributes<HTMLInputElement>;
const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, type = 'text', ...props }, ref) => {
    return (
      <input
        ref={ref}
        type={type}
        className={cn(
          // `block` keeps native date/time shadow-DOM fields stretched so the picker icon stays right-aligned.
          'block min-h-11 w-full rounded-[var(--radius-input)] border border-input bg-card px-3.5 py-2 text-base text-foreground shadow-xs transition-colors duration-150 sm:text-sm',
          'placeholder:text-muted-foreground',
          'focus-visible:border-ring focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
          'aria-[invalid=true]:border-destructive aria-[invalid=true]:focus-visible:outline-destructive',
          'disabled:cursor-not-allowed disabled:bg-muted disabled:text-muted-foreground disabled:opacity-70',
          'read-only:cursor-default read-only:bg-muted/50',
          'file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground',
          className,
        )}
        {...props}
      />
    );
  },
);
Input.displayName = 'Input';

export { Input };
