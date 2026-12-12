import * as React from 'react';
import { cn } from '@/lib/ui/cn';

export type TextareaProps = React.TextareaHTMLAttributes<HTMLTextAreaElement>;
const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ className, rows = 4, ...props }, ref) => {
    return (
      <textarea
        ref={ref}
        rows={rows}
        className={cn(
          'flex min-h-28 w-full resize-y rounded-[var(--radius-input)] border border-input bg-card px-3.5 py-2.5 text-base leading-relaxed text-foreground shadow-xs transition-colors duration-150 sm:text-sm',
          'placeholder:text-muted-foreground',
          'focus-visible:border-ring focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
          'aria-[invalid=true]:border-destructive aria-[invalid=true]:focus-visible:outline-destructive',
          'disabled:cursor-not-allowed disabled:bg-muted disabled:text-muted-foreground disabled:opacity-70',
          className,
        )}
        {...props}
      />
    );
  },
);
Textarea.displayName = 'Textarea';

export { Textarea };
