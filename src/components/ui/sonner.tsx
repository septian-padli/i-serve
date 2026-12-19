'use client';

import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Info,
  Loader2,
} from 'lucide-react';
import { Toaster as Sonner, type ToasterProps } from 'sonner';

const TOAST_BASE =
  'flex w-[var(--width)] max-w-[calc(100vw-2rem)] items-start gap-3 rounded-[var(--radius-md)] border p-4 text-sm leading-relaxed shadow-[var(--shadow-raised)]';

const Toaster = ({ ...props }: ToasterProps) => {
  return (
    <Sonner
      className="toaster group"
      style={{ fontFamily: 'var(--font-sans)' }}
      icons={{
        success: <CheckCircle2 aria-hidden="true" />,
        info: <Info aria-hidden="true" />,
        warning: <AlertTriangle aria-hidden="true" />,
        error: <AlertCircle aria-hidden="true" />,
        loading: (
          <Loader2
            className="animate-spin motion-reduce:animate-none"
            aria-hidden="true"
          />
        ),
      }}
      toastOptions={{
        unstyled: true,
        classNames: {
          toast: TOAST_BASE,
          default: 'border-border bg-popover text-popover-foreground',
          success:
            'border-[color-mix(in_srgb,var(--success)_22%,transparent)] bg-success-subtle text-success-subtle-foreground',
          error:
            'border-[color-mix(in_srgb,var(--destructive)_22%,transparent)] bg-destructive-subtle text-destructive-subtle-foreground',
          warning:
            'border-[color-mix(in_srgb,var(--warning)_22%,transparent)] bg-warning-subtle text-warning-subtle-foreground',
          info: 'border-[color-mix(in_srgb,var(--info)_22%,transparent)] bg-info-subtle text-info-subtle-foreground',
          loading: 'border-border bg-popover text-popover-foreground',
          icon: 'mt-0.5 flex size-4 shrink-0 items-center justify-center [&_svg]:size-4',
          content: 'min-w-0 flex-1 space-y-0.5',
          title: 'font-medium leading-snug text-foreground',
          description: 'text-sm leading-relaxed text-foreground',
        },
      }}
      {...props}
    />
  );
};

export { Toaster };
