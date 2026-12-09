import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/ui/cn';

const badgeVariants = cva(
  [
    'inline-flex items-center gap-1.5 rounded-sm border px-2.5 py-0.5 text-xs font-medium',
    'leading-5 whitespace-nowrap transition-colors duration-150',
    '[&_svg]:size-3.5 [&_svg]:shrink-0',
  ].join(' '),
  {
    variants: {
      variant: {
        default: 'border-fuchsia-200 bg-accent text-accent-foreground',
        secondary: 'border-blue-200 bg-secondary-subtle text-secondary',
        neutral: 'border-border bg-muted text-foreground',
        outline: 'border-input bg-card text-foreground',
        success:
          'border-green-200 bg-success-subtle text-success-subtle-foreground',
        warning:
          'border-amber-200 bg-warning-subtle text-warning-subtle-foreground',
        info: 'border-blue-200 bg-info-subtle text-info-subtle-foreground',
        destructive:
          'border-red-200 bg-destructive-subtle text-destructive-subtle-foreground',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  },
);

export interface BadgeProps
  extends
    React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, ...props }: BadgeProps) {
  return (
    <span className={cn(badgeVariants({ variant }), className)} {...props} />
  );
}

export { Badge, badgeVariants };
