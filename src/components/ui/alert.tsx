import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { AlertCircle, AlertTriangle, CheckCircle2, Info } from 'lucide-react';
import { cn } from '@/lib/ui/cn';

const alertVariants = cva(
  'flex items-start gap-3 rounded-md border p-4 text-sm leading-relaxed',
  {
    variants: {
      variant: {
        info: 'border-blue-200 bg-info-subtle text-info-subtle-foreground',
        success:
          'border-green-200 bg-success-subtle text-success-subtle-foreground',
        warning:
          'border-amber-200 bg-warning-subtle text-warning-subtle-foreground',
        destructive:
          'border-red-200 bg-destructive-subtle text-destructive-subtle-foreground',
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
