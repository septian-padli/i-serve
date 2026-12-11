import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/ui/cn';

const chipVariants = cva(
  [
    'inline-flex items-center gap-1.5 rounded-full border font-medium',
    'leading-4 whitespace-nowrap transition-colors duration-150',
    '[&_svg]:size-3.5 [&_svg]:shrink-0',
  ].join(' '),
  {
    variants: {
      size: {
        sm: 'text-[0.7rem] px-2 py-0.5',
        default: 'text-xs px-2.5 py-1',
      },
    },
    defaultVariants: {
      size: 'default',
    },
  },
);

export interface ChipProps
  extends
    React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof chipVariants> {}

const Chip = React.forwardRef<HTMLSpanElement, ChipProps>(
  ({ className, size, ...props }, ref) => (
    <span
      ref={ref}
      className={cn(
        chipVariants({ size }),
        'border-border bg-card text-foreground',
        className,
      )}
      {...props}
    />
  ),
);
Chip.displayName = 'Chip';

const chipButtonVariants = cva(
  [
    'inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-full border',
    'font-medium leading-4 whitespace-nowrap transition-colors duration-150',
    'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
    'disabled:pointer-events-none disabled:opacity-50',
    'aria-disabled:pointer-events-none aria-disabled:opacity-50',
    '[&_svg]:pointer-events-none [&_svg]:size-3.5 [&_svg]:shrink-0',
  ].join(' '),
  {
    variants: {
      size: {
        sm: 'min-h-11 px-3 text-[0.7rem] sm:min-h-8 sm:px-2',
        default: 'min-h-11 px-3.5 text-xs sm:min-h-9',
      },
      selected: {
        true: 'border-transparent bg-foreground text-background',
        false:
          'border-border bg-card text-foreground hover:bg-muted active:bg-muted',
      },
    },
    defaultVariants: {
      size: 'default',
      selected: false,
    },
  },
);

export interface ChipButtonProps
  extends
    Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'aria-pressed'>,
    VariantProps<typeof chipButtonVariants> {
  'aria-pressed': boolean;
}

const ChipButton = React.forwardRef<HTMLButtonElement, ChipButtonProps>(
  (
    {
      className,
      size,
      selected: selectedProp,
      type = 'button',
      'aria-pressed': ariaPressed,
      ...props
    },
    ref,
  ) => (
    <button
      ref={ref}
      type={type}
      aria-pressed={ariaPressed}
      className={cn(
        chipButtonVariants({ size, selected: selectedProp ?? ariaPressed }),
        className,
      )}
      {...props}
    />
  ),
);
ChipButton.displayName = 'ChipButton';

export { Chip, ChipButton, chipVariants, chipButtonVariants };
