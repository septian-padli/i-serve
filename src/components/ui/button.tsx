import * as React from 'react';
import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import { Loader2 } from 'lucide-react';
import { cn } from '@/lib/ui/cn';

const buttonVariants = cva(
  [
    'inline-flex items-center justify-center gap-2 rounded-md text-sm font-medium',
    'whitespace-nowrap transition-colors duration-150',
    'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
    'disabled:pointer-events-none disabled:opacity-50',
    'aria-disabled:pointer-events-none aria-disabled:opacity-50',
    '[&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0',
    'cursor-pointer',
  ].join(' '),
  {
    variants: {
      variant: {
        default:
          'bg-primary text-primary-foreground shadow-xs hover:bg-primary-hover active:bg-primary-hover',
        secondary:
          'bg-secondary text-secondary-foreground shadow-xs hover:bg-secondary-hover active:bg-secondary-hover',
        outline:
          'border border-input bg-card text-foreground shadow-xs hover:bg-muted active:bg-muted',
        subtle:
          'bg-primary-subtle text-accent-foreground hover:bg-accent active:bg-accent',
        ghost: 'text-foreground hover:bg-muted active:bg-muted',
        destructive:
          'bg-destructive text-destructive-foreground shadow-xs hover:bg-destructive-hover active:bg-destructive-hover',
        link: 'text-primary underline-offset-4 hover:underline',
        editorial:
          'bg-brand-fuchsia text-white shadow-[0_8px_20px_-14px_rgba(168,0,183,0.55)] hover:bg-brand-fuchsia-deep',
        editorialOutline:
          'border border-[var(--editorial-button-border,var(--line-strong))] bg-transparent text-inherit hover:bg-[color-mix(in_srgb,currentColor_7%,transparent)]',
      },
      size: {
        default: 'min-h-11 px-4 py-2',
        sm: 'min-h-11 px-3 py-1.5 sm:min-h-9',
        lg: 'min-h-12 px-6 py-2.5 text-base',
        icon: 'size-11',
        editorial:
          'min-h-12 gap-[0.55rem] rounded-full px-[1.4rem] py-[0.7rem] text-[0.95rem] font-semibold tracking-[-0.006em] transition-[background-color,color,border-color,transform] duration-180 ease-[ease]',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  },
);

export interface ButtonProps
  extends
    React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
  loading?: boolean;
  loadingLabel?: string;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      className,
      variant,
      size,
      asChild = false,
      loading = false,
      loadingLabel,
      disabled,
      type = 'button',
      children,
      ...props
    },
    ref,
  ) => {
    if (asChild) {
      return (
        <Slot
          ref={ref}
          className={cn(buttonVariants({ variant, size, className }))}
          aria-busy={loading || undefined}
          {...props}
        >
          {children}
        </Slot>
      );
    }

    const isDisabled = Boolean(disabled || loading);

    return (
      <button
        ref={ref}
        type={type}
        disabled={isDisabled}
        aria-busy={loading || undefined}
        className={cn(buttonVariants({ variant, size, className }))}
        {...props}
      >
        {loading ? (
          <>
            <Loader2
              className="size-4 animate-spin motion-reduce:animate-none"
              aria-hidden="true"
            />
            <span>{loadingLabel ?? children}</span>
          </>
        ) : (
          children
        )}
      </button>
    );
  },
);
Button.displayName = 'Button';

export { Button, buttonVariants };
