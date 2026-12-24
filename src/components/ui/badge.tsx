import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/ui/cn';

const badgeVariants = cva(
  [
    'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium',
    'leading-4 whitespace-nowrap transition-colors duration-150',
    '[&_svg]:size-3.5 [&_svg]:shrink-0',
  ].join(' '),
  {
    variants: {
      variant: {
        default:
          'border-[var(--brand-fuchsia-line)] bg-accent text-accent-foreground',
        secondary:
          'border-[var(--brand-blue-line)] bg-secondary-subtle text-secondary-subtle-foreground',
        neutral: 'border-border bg-muted text-foreground',
        outline: 'border-input bg-card text-foreground',
        success:
          'border-[color-mix(in_srgb,var(--success)_22%,transparent)] bg-success-subtle text-success-subtle-foreground',
        warning:
          'border-[color-mix(in_srgb,var(--warning)_22%,transparent)] bg-warning-subtle text-warning-subtle-foreground',
        info: 'border-[color-mix(in_srgb,var(--info)_22%,transparent)] bg-info-subtle text-info-subtle-foreground',
        destructive:
          'border-[color-mix(in_srgb,var(--destructive)_22%,transparent)] bg-destructive-subtle text-destructive-subtle-foreground',
        conversation:
          'border-[var(--activity-conversation-line)] bg-[var(--activity-conversation-soft)] text-[var(--activity-conversation-ink)]',
        'ai-activity':
          'border-[var(--activity-ai-line)] bg-[var(--activity-ai-soft)] text-[var(--activity-ai-ink)]',
        'vocab-focus':
          'border-[var(--activity-vocab-line)] bg-[var(--activity-vocab-soft)] text-[var(--activity-vocab-ink)]',
      },
      size: {
        sm: 'text-[0.7rem] px-2 py-0.5',
        default: 'text-xs px-2.5 py-1',
      },
      shape: {
        pill: 'rounded-full',
        soft: 'rounded-[var(--radius-sm)]',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
      shape: 'pill',
    },
  },
);

export interface BadgeProps
  extends
    React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

const Badge = React.forwardRef<HTMLSpanElement, BadgeProps>(
  ({ className, variant, size, shape, ...props }, ref) => {
    return (
      <span
        ref={ref}
        className={cn(badgeVariants({ variant, size, shape }), className)}
        {...props}
      />
    );
  },
);
Badge.displayName = 'Badge';

export { Badge, badgeVariants };
