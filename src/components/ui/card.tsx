import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/ui/cn';
import { headingVariants } from './typography';

const cardVariants = cva('text-card-foreground', {
  variants: {
    variant: {
      default:
        'rounded-lg border border-border bg-card shadow-[var(--shadow-surface)]',
      subtle: 'rounded-lg border border-border bg-background shadow-none',
      raised:
        'rounded-lg border border-border bg-card shadow-[var(--shadow-raised)]',
      feature:
        'rounded-[var(--radius-panel)] border border-border bg-card shadow-[var(--shadow-soft)]',
      plain: '',
    },
    tone: {
      none: '',
      conversation:
        'border-[var(--activity-conversation-line)] bg-[var(--activity-conversation-soft)]',
      'ai-activity':
        'border-[var(--activity-ai-line)] bg-[var(--activity-ai-soft)]',
      'vocab-focus':
        'border-[var(--activity-vocab-line)] bg-[var(--activity-vocab-soft)]',
    },
  },
  defaultVariants: {
    variant: 'default',
    tone: 'none',
  },
});

interface CardProps
  extends
    React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof cardVariants> {}

export type { CardProps };

const Card = React.forwardRef<HTMLDivElement, CardProps>(
  ({ className, variant, tone, ...props }, ref) => (
    <div
      ref={ref}
      className={cn(cardVariants({ variant, tone }), className)}
      {...props}
    />
  ),
);
Card.displayName = 'Card';

const CardHeader = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement>
>(({ className, ...props }, ref) => (
  <div
    ref={ref}
    className={cn('flex flex-col gap-1.5 p-4 sm:p-6', className)}
    {...props}
  />
));
CardHeader.displayName = 'CardHeader';

const CardTitle = React.forwardRef<
  HTMLHeadingElement,
  React.HTMLAttributes<HTMLHeadingElement>
>(({ className, ...props }, ref) => (
  <h3
    ref={ref}
    className={cn(
      headingVariants({ role: 'card' }),
      'text-card-foreground',
      className,
    )}
    {...props}
  />
));
CardTitle.displayName = 'CardTitle';

const CardDescription = React.forwardRef<
  HTMLParagraphElement,
  React.HTMLAttributes<HTMLParagraphElement>
>(({ className, ...props }, ref) => (
  <p
    ref={ref}
    className={cn('text-sm leading-relaxed text-muted-foreground', className)}
    {...props}
  />
));
CardDescription.displayName = 'CardDescription';

const CardContent = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement>
>(({ className, ...props }, ref) => (
  <div
    ref={ref}
    className={cn('px-4 pb-4 pt-0 sm:px-6 sm:pb-6', className)}
    {...props}
  />
));
CardContent.displayName = 'CardContent';

const CardFooter = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement>
>(({ className, ...props }, ref) => (
  <div
    ref={ref}
    className={cn(
      'flex flex-wrap items-center gap-3 border-t border-border px-4 py-3 sm:px-6 sm:py-4',
      className,
    )}
    {...props}
  />
));
CardFooter.displayName = 'CardFooter';

export {
  Card,
  cardVariants,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
  CardFooter,
};
