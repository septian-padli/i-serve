import * as React from 'react';
import { cn } from '@/lib/ui/cn';

const iconButtonVariants = {
  ghost: 'text-foreground hover:bg-muted active:bg-muted',
  outline:
    'border border-[var(--control-border)] bg-transparent text-current hover:bg-[color-mix(in_srgb,currentColor_8%,transparent)] active:bg-[color-mix(in_srgb,currentColor_12%,transparent)]',
  subtle:
    'bg-primary-subtle text-accent-foreground hover:bg-accent active:bg-accent',
  destructive:
    'bg-destructive text-destructive-foreground shadow-[var(--shadow-surface)] hover:bg-destructive-hover active:bg-destructive-hover',
} as const;

const iconButtonSizes = {
  sm: 'size-9',
  default: 'size-11',
  lg: 'size-12',
} as const;

export type IconButtonVariant = keyof typeof iconButtonVariants;
export type IconButtonSize = keyof typeof iconButtonSizes;

export interface IconButtonProps
  extends Omit<
    React.ButtonHTMLAttributes<HTMLButtonElement>,
    'aria-label' | 'children'
  > {
  /** Required accessible name, rendered as `aria-label`. */
  label: string;
  icon: React.ReactNode;
  variant?: IconButtonVariant;
  size?: IconButtonSize;
}

const IconButton = React.forwardRef<HTMLButtonElement, IconButtonProps>(
  (
    {
      className,
      label,
      icon,
      variant = 'ghost',
      size = 'default',
      disabled,
      type = 'button',
      ...props
    },
    ref,
  ) => (
    <button
      ref={ref}
      type={type}
      disabled={disabled}
      aria-label={label}
      className={cn(
        'inline-flex cursor-pointer items-center justify-center rounded-full p-0',
        'whitespace-nowrap transition-colors duration-150',
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
        'disabled:pointer-events-none disabled:opacity-50',
        'aria-disabled:pointer-events-none aria-disabled:opacity-50',
        '[&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0',
        iconButtonVariants[variant],
        iconButtonSizes[size],
        className,
      )}
      {...props}
    >
      {icon}
    </button>
  ),
);
IconButton.displayName = 'IconButton';

export { IconButton };
