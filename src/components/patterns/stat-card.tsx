import * as React from 'react';
import { cn } from '@/lib/ui/cn';
import { Card } from '@/components/ui/card';

export interface StatCardProps {
  label: string;
  value: string | number | null | undefined;
  emptyValueLabel?: string;
  helperText?: string;
  badge?: React.ReactNode;
  icon?: React.ReactNode;
  tone?:
    | 'default'
    | 'primary'
    | 'secondary'
    | 'muted'
    | 'success'
    | 'warning'
    | 'conversation'
    | 'ai-activity'
    | 'vocab-focus';
  className?: string;
}

const TONE_CLASSES: Record<NonNullable<StatCardProps['tone']>, string> = {
  default: 'border-border bg-card',
  primary: 'border-primary/25 bg-primary-subtle',
  secondary:
    'border-[var(--secondary-card-line)] bg-[var(--secondary-card-soft)]',
  muted: 'border-border bg-muted/60',
  success:
    'border-[color-mix(in_srgb,var(--success)_28%,transparent)] bg-success-subtle',
  warning:
    'border-[color-mix(in_srgb,var(--warning)_28%,transparent)] bg-warning-subtle',
  conversation:
    'border-[var(--activity-conversation-line)] bg-[var(--activity-conversation-soft)]',
  'ai-activity':
    'border-[var(--activity-ai-line)] bg-[var(--activity-ai-soft)]',
  'vocab-focus':
    'border-[var(--activity-vocab-line)] bg-[var(--activity-vocab-soft)]',
};

/**
 * Displays a single numeric or categorical metric without inventing trend deltas.
 * Null or undefined values render an explicit empty marker rather than zero.
 */
export function StatCard({
  label,
  value,
  emptyValueLabel = '-',
  helperText,
  badge,
  icon,
  tone = 'default',
  className,
}: StatCardProps) {
  const displayValue =
    value === null || value === undefined || value === ''
      ? emptyValueLabel
      : String(value);
  const isMissing = value === null || value === undefined || value === '';

  return (
    <Card
      variant="subtle"
      className={cn(
        'flex min-w-0 flex-col gap-1.5 p-3.5 sm:p-4',
        TONE_CLASSES[tone],
        className,
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <dt className="min-w-0 text-xs font-medium leading-snug text-muted-foreground">
          {label}
        </dt>
        {icon ? (
          <span className="shrink-0 text-muted-foreground" aria-hidden="true">
            {icon}
          </span>
        ) : null}
      </div>

      <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
        <dd
          className={cn(
            'min-w-0 break-words text-xl font-semibold leading-tight tracking-tight tabular-nums sm:text-2xl',
            isMissing ? 'text-muted-foreground' : 'text-foreground',
          )}
        >
          {displayValue}
        </dd>
        {badge}
      </div>

      {helperText ? (
        <p className="mt-auto text-xs leading-relaxed text-muted-foreground">
          {helperText}
        </p>
      ) : null}
    </Card>
  );
}

export interface MetricTileProps {
  label: string;
  value: string | number | null | undefined;
  helperText?: string;
  className?: string;
}

/**
 * Standalone metric tile without `dl` semantics: the caller owns `dt`/`dd`
 * context; the visible label and value are read in order.
 */
export function MetricTile({
  label,
  value,
  helperText,
  className,
}: MetricTileProps) {
  const displayValue =
    value === null || value === undefined || value === '' ? '-' : String(value);

  return (
    <Card
      variant="subtle"
      className={cn('flex min-w-0 flex-col gap-1.5 p-3.5 sm:p-4', className)}
    >
      <span className="min-w-0 text-xs font-medium leading-snug text-muted-foreground">
        {label}
      </span>
      <span className="min-w-0 break-words text-xl font-semibold leading-tight tracking-tight tabular-nums text-foreground sm:text-2xl">
        {displayValue}
      </span>
      {helperText ? (
        <span className="text-xs leading-relaxed text-muted-foreground">
          {helperText}
        </span>
      ) : null}
    </Card>
  );
}

export interface MetricGridProps {
  items?: readonly StatCardProps[];
  columns?: 2 | 3 | 4 | 5 | 6;
  ariaLabel?: string;
  className?: string;
  children?: React.ReactNode;
}

const COLUMN_CLASSES: Record<
  NonNullable<MetricGridProps['columns']>,
  string
> = {
  2: 'grid-cols-1 sm:grid-cols-2',
  3: 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3',
  4: 'grid-cols-1 sm:grid-cols-2 xl:grid-cols-4',
  5: 'grid-cols-2 sm:grid-cols-4 lg:grid-cols-5',
  6: 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-6',
};

/**
 * Responsive definition-list grid for StatCard items across mobile, tablet, and desktop.
 */
export function MetricGrid({
  items,
  columns = 3,
  ariaLabel,
  className,
  children,
}: MetricGridProps) {
  return (
    <dl
      aria-label={ariaLabel}
      className={cn('grid gap-3 sm:gap-4', COLUMN_CLASSES[columns], className)}
    >
      {items
        ? items.map((item, index) => (
            <StatCard key={`${item.label}-${index}`} {...item} />
          ))
        : children}
    </dl>
  );
}
