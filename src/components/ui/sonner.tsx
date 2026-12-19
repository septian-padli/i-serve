'use client';

import * as React from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Info,
  Loader2,
} from 'lucide-react';
import { Toaster as Sonner, type ToasterProps } from 'sonner';

/** Matches Sonner's own mobile breakpoint, so layout and position agree. */
const MOBILE_TOAST_QUERY = '(max-width: 600px)';

const TOAST_BASE =
  'flex w-[var(--width)] max-w-[calc(100vw-2rem)] items-start gap-3 rounded-[var(--radius-md)] border p-4 text-sm leading-relaxed shadow-[var(--shadow-raised)]';

const Toaster = ({ ...props }: ToasterProps) => {
  // On phones the stack sits top-right (above the app header); from the
  // medium breakpoint up it keeps the desktop bottom-right placement.
  const [position, setPosition] =
    React.useState<NonNullable<ToasterProps['position']>>('bottom-right');

  React.useEffect(() => {
    const query = window.matchMedia(MOBILE_TOAST_QUERY);
    const update = () =>
      setPosition(query.matches ? 'top-right' : 'bottom-right');
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);

  return (
    <Sonner
      position={position}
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
            'border-[color-mix(in_srgb,var(--success)_38%,var(--popover))] bg-[color-mix(in_srgb,var(--success)_14%,var(--popover))] text-success-subtle-foreground',
          error:
            'border-[color-mix(in_srgb,var(--destructive)_38%,var(--popover))] bg-[color-mix(in_srgb,var(--destructive)_14%,var(--popover))] text-destructive-subtle-foreground',
          warning:
            'border-[color-mix(in_srgb,var(--warning)_38%,var(--popover))] bg-[color-mix(in_srgb,var(--warning)_14%,var(--popover))] text-warning-subtle-foreground',
          info:
            'border-[color-mix(in_srgb,var(--info)_38%,var(--popover))] bg-[color-mix(in_srgb,var(--info)_14%,var(--popover))] text-info-subtle-foreground',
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
