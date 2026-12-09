import * as React from 'react';
import { cn } from '@/lib/ui/cn';

export interface LabelProps extends React.LabelHTMLAttributes<HTMLLabelElement> {
  required?: boolean;
  requiredText?: string;
}

const Label = React.forwardRef<HTMLLabelElement, LabelProps>(
  (
    {
      className,
      children,
      required = false,
      requiredText = 'Required',
      ...props
    },
    ref,
  ) => {
    return (
      <label
        ref={ref}
        className={cn(
          'inline-flex items-center gap-1 text-sm font-medium leading-snug text-foreground',
          'peer-disabled:cursor-not-allowed peer-disabled:opacity-70',
          className,
        )}
        {...props}
      >
        <span>{children}</span>
        {required ? (
          <>
            <span className="text-destructive" aria-hidden="true">
              *
            </span>
            <span className="sr-only">({requiredText})</span>
          </>
        ) : null}
      </label>
    );
  },
);
Label.displayName = 'Label';

export { Label };
