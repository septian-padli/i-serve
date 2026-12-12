import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { AlertCircle, AlertTriangle, CheckCircle2, Info } from 'lucide-react';
import { cn } from '@/lib/ui/cn';

const alertVariants = cva(
  'flex items-start gap-3 rounded-[var(--radius-md)] border p-4 text-sm leading-relaxed',
  {
    variants: {
      variant: {
        info: 'border-[color-mix(in_srgb,var(--info)_22%,transparent)] bg-info-subtle text-info-subtle-foreground',
        success:
          'border-[color-mix(in_srgb,var(--success)_22%,transparent)] bg-success-subtle text-success-subtle-foreground',
        warning:
          'border-[color-mix(in_srgb,var(--warning)_22%,transparent)] bg-warning-subtle text-warning-subtle-foreground',
        destructive:
          'border-[color-mix(in_srgb,var(--destructive)_22%,transparent)] bg-destructive-subtle text-destructive-subtle-foreground',
      },
    },
    defaultVariants: {
      variant: 'info',
    },
  },
);

const ALERT_ICONS = {
  info: Info,
  success: CheckCircle2,
  warning: AlertTriangle,
  destructive: AlertCircle,
} as const;

export interface AlertProps
  extends
    React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof alertVariants> {
  title?: string;
}

function Alert({
  className,
  variant = 'info',
  title,
  children,
  ...props
}: AlertProps) {
  const resolvedVariant = variant ?? 'info';
  const Icon = ALERT_ICONS[resolvedVariant];

  return (
    <div
      role={resolvedVariant === 'destructive' ? 'alert' : 'status'}
      className={cn(alertVariants({ variant: resolvedVariant }), className)}
      {...props}
    >
      <Icon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <div className="min-w-0 flex-1 space-y-1">
        {title ? <p className="font-semibold leading-snug">{title}</p> : null}
        <div className="text-foreground">{children}</div>
      </div>
    </div>
  );
}

export { Alert, alertVariants };
