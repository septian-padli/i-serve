import * as React from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from '@/lib/ui/cn';

export type SelectProps = React.SelectHTMLAttributes<HTMLSelectElement>;

const Select = React.forwardRef<HTMLSelectElement, SelectProps>(
  ({ className, children, ...props }, ref) => {
    return (
      <div className="relative flex w-full items-center">
        <select
          ref={ref}
          className={cn(
            'flex min-h-11 w-full appearance-none rounded-md border border-input bg-card py-2 pl-3 pr-9 text-base text-foreground shadow-xs transition-colors duration-150 sm:text-sm',
            'focus-visible:border-ring focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
            'aria-[invalid=true]:border-destructive aria-[invalid=true]:focus-visible:outline-destructive',
            'disabled:cursor-not-allowed disabled:bg-muted disabled:text-muted-foreground disabled:opacity-70',
            className,
          )}
          {...props}
        >
          {children}
        </select>
        <ChevronDown
          className="pointer-events-none absolute right-3 size-4 text-muted-foreground"
          aria-hidden="true"
        />
      </div>
    );
  },
);
Select.displayName = 'Select';

export { Select };
