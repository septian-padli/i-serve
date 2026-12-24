import * as React from 'react';
import { AlertCircle, Inbox, Loader2 } from 'lucide-react';
import { cn } from '@/lib/ui/cn';
import { getUiCopy } from '@/lib/ui/i18n';
import type { UiLocale } from '@/lib/ui/types';
import { Button } from './button';

export function Skeleton({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        'animate-pulse rounded-[var(--radius-md)] bg-muted motion-reduce:animate-none',
        className,
      )}
      {...props}
    />
  );
}

export interface LoadingStateProps {
  label: string;
  description?: string;
  className?: string;
}

export function LoadingState({
  label,
  description,
  className,
}: LoadingStateProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        'flex w-full flex-col items-start gap-3 rounded-[var(--radius-card)] border border-border bg-card shadow-[var(--shadow-surface)] p-6',
        className,
      )}
    >
      <div className="flex items-center gap-2.5 text-sm font-semibold text-foreground">
        <Loader2
          className="size-4 animate-spin text-primary motion-reduce:animate-none"
          aria-hidden="true"
        />
        <span>{label}</span>
      </div>
      {description ? (
        <p className="max-w-prose text-sm leading-relaxed text-muted-foreground">
          {description}
        </p>
      ) : null}
      <div className="mt-2 flex w-full flex-col gap-2">
        <Skeleton className="h-4 w-3/4" />
        <Skeleton className="h-4 w-1/2" />
      </div>
    </div>
  );
}

export interface EmptyStateProps {
  title: string;
  description: string;
  action?: React.ReactNode;
  icon?: React.ReactNode;
  className?: string;
}

export function EmptyState({
  title,
  description,
  action,
  icon,
  className,
}: EmptyStateProps) {
  return (
    <div
      className={cn(
        'flex w-full flex-col items-start gap-4 rounded-[var(--radius-card)] border border-border bg-card shadow-[var(--shadow-surface)] p-6',
        className,
      )}
    >
      <div className="flex size-10 items-center justify-center rounded-full bg-primary-subtle text-primary">
        {icon ?? <Inbox className="size-5" aria-hidden="true" />}
      </div>
      <div className="space-y-1.5">
        <h3 className="text-base font-semibold tracking-tight text-foreground">
          {title}
        </h3>
        <p className="max-w-prose text-sm leading-relaxed text-muted-foreground">
          {description}
        </p>
      </div>
      {action ? <div className="pt-1">{action}</div> : null}
    </div>
  );
}

export interface ErrorStateProps {
  title: string;
  description: string;
  action?: React.ReactNode;
  onRetry?: () => void;
  retryLabel?: string;
  locale?: UiLocale;
  className?: string;
}

export function ErrorState({
  title,
  description,
  action,
  onRetry,
  retryLabel,
  locale = 'en',
  className,
}: ErrorStateProps) {
  const resolvedAction =
    action ??
    (onRetry ? (
      <Button type="button" variant="default" size="sm" onClick={onRetry}>
        {retryLabel ?? getUiCopy(locale).actions.retry}
      </Button>
    ) : null);

  return (
    <div
      role="alert"
      className={cn(
        'flex w-full flex-col items-start gap-3 rounded-[var(--radius-card)] border border-[color-mix(in_srgb,var(--destructive)_24%,transparent)] bg-destructive-subtle p-6 text-destructive-subtle-foreground',
        className,
      )}
    >
      <div className="flex items-center gap-2">
        <AlertCircle className="size-5 shrink-0" aria-hidden="true" />
        <h3 className="text-base font-semibold tracking-tight">{title}</h3>
      </div>
      <p className="max-w-prose text-sm leading-relaxed text-foreground">
        {description}
      </p>
      {resolvedAction ? <div className="pt-1">{resolvedAction}</div> : null}
    </div>
  );
}
