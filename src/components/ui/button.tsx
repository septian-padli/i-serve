import * as React from 'react';
import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import { Loader2 } from 'lucide-react';
import { cn } from '@/lib/ui/cn';

const buttonVariants = cva(
  [
    'inline-flex items-center justify-center gap-2 text-sm font-semibold',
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
          'bg-primary text-primary-foreground shadow-[var(--shadow-surface)] hover:bg-primary-hover active:bg-primary-hover',
        secondary:
          'bg-secondary text-secondary-foreground shadow-[var(--shadow-surface)] hover:bg-secondary-hover active:bg-secondary-hover',
        'secondary-outline':
          'border border-[color-mix(in_srgb,var(--secondary)_45%,transparent)] bg-transparent text-secondary hover:border-secondary hover:bg-secondary-subtle hover:text-secondary-subtle-foreground active:bg-secondary-subtle',
        outline:
          'border border-[var(--control-border)] bg-transparent text-current hover:bg-[color-mix(in_srgb,currentColor_8%,transparent)] active:bg-[color-mix(in_srgb,currentColor_12%,transparent)]',
        subtle:
          'bg-primary-subtle text-accent-foreground hover:bg-accent active:bg-accent',
        ghost: 'text-foreground hover:bg-muted active:bg-muted',
        destructive:
          'bg-destructive text-destructive-foreground shadow-[var(--shadow-surface)] hover:bg-destructive-hover active:bg-destructive-hover',
        'destructive-outline':
          'border border-[color-mix(in_srgb,var(--destructive)_45%,transparent)] bg-transparent text-destructive hover:border-destructive hover:bg-destructive-subtle hover:text-destructive-subtle-foreground active:bg-destructive-subtle',
        success:
          'bg-success text-success-foreground shadow-[var(--shadow-surface)] hover:bg-success-hover active:bg-success-hover',
        'success-outline':
          'border border-[color-mix(in_srgb,var(--success)_45%,transparent)] bg-transparent text-success hover:border-success hover:bg-success-subtle hover:text-success-subtle-foreground active:bg-success-subtle',
        link: 'text-primary underline-offset-4 hover:underline',
      },
      size: {
        xs: 'min-h-9 px-3 text-xs font-semibold [&_svg]:size-3.5',
        sm: 'min-h-11 px-3.5 text-[0.82rem] font-semibold sm:min-h-9',
        default: 'min-h-11 px-5 text-sm font-semibold',
        lg: 'min-h-12 px-6 text-[0.95rem] font-semibold tracking-[-0.006em]',
        icon: 'size-11 rounded-full p-0',
      },
      shape: {
        pill: 'rounded-full',
        soft: 'rounded-[var(--radius-control-soft)]',
      },
      tone: {
        none: '',
        conversation:
          'bg-[color:var(--activity-conversation-ink)] text-[color:var(--activity-conversation-soft)] shadow-[var(--shadow-surface)] hover:bg-[color:color-mix(in_srgb,var(--activity-conversation-ink)_88%,var(--activity-conversation-soft))] active:bg-[color:color-mix(in_srgb,var(--activity-conversation-ink)_82%,var(--activity-conversation-soft))]',
        'ai-activity':
          'bg-[color:var(--activity-ai-ink)] text-[color:var(--activity-ai-soft)] shadow-[var(--shadow-surface)] hover:bg-[color:color-mix(in_srgb,var(--activity-ai-ink)_88%,var(--activity-ai-soft))] active:bg-[color:color-mix(in_srgb,var(--activity-ai-ink)_82%,var(--activity-ai-soft))]',
        'vocab-focus':
          'bg-[color:var(--activity-vocab-ink)] text-[color:var(--activity-vocab-soft)] shadow-[var(--shadow-surface)] hover:bg-[color:color-mix(in_srgb,var(--activity-vocab-ink)_88%,var(--activity-vocab-soft))] active:bg-[color:color-mix(in_srgb,var(--activity-vocab-ink)_82%,var(--activity-vocab-soft))]',
      },
    },
    compoundVariants: [
      {
        variant: 'link',
        class: 'rounded-[var(--radius-control-soft)]',
      },
    ],
    defaultVariants: {
      variant: 'default',
      size: 'default',
      shape: 'pill',
      tone: 'none',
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
      shape,
      tone,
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
          className={cn(
            buttonVariants({ variant, size, shape, tone, className }),
          )}
          aria-busy={loading || undefined}
          {...props}
        >
          {children}
        </Slot>
      );
    }

    const isDisabled = Boolean(disabled || loading);
    const spinner = (
      <Loader2
        data-button-spinner=""
        className="size-4 animate-spin motion-reduce:animate-none"
        aria-hidden="true"
      />
    );

    return (
      <button
        ref={ref}
        type={type}
        disabled={isDisabled}
        aria-busy={loading || undefined}
        className={cn(
          buttonVariants({ variant, size, shape, tone, className }),
          loading &&
            !loadingLabel &&
            '[&>svg:not([data-button-spinner])]:hidden',
        )}
        {...props}
      >
        {loading ? (
          loadingLabel ? (
            <>
              {spinner}
              <span>{loadingLabel}</span>
            </>
          ) : size === 'icon' ? (
            spinner
          ) : (
            <>
              {spinner}
              {children}
            </>
          )
        ) : (
          children
        )}
      </button>
    );
  },
);
Button.displayName = 'Button';

export { Button, buttonVariants };
