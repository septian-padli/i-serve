import * as React from 'react';
import { cn } from '@/lib/ui/cn';

export interface StatCardProps {
  label: string;
  value: string | number | null | undefined;
  emptyValueLabel?: string;
  helperText?: string;
  badge?: React.ReactNode;
  icon?: React.ReactNode;
  tone?: 'default' | 'primary' | 'secondary' | 'muted';
  className?: string;
}

const TONE_CLASSES: Record<NonNullable<StatCardProps['tone']>, string> = {
  default: 'border-border bg-card',
  primary: 'border-fuchsia-200 bg-primary-subtle',
  secondary: 'border-blue-200 bg-secondary-subtle',
  muted: 'border-border bg-muted/60',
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
    <div
      className={cn(
        'flex flex-col gap-2 rounded-lg border p-4 shadow-xs',
        TONE_CLASSES[tone],
        className,
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <dt className="text-xs font-medium leading-snug text-muted-foreground">
          {label}
        </dt>
        {icon ? (
          <span className="text-muted-foreground" aria-hidden="true">
            {icon}
          </span>
        ) : null}
      </div>

      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <dd
          className={cn(
            'text-2xl font-bold tracking-tight tabular-nums',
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
    </div>
  );
}

export interface MetricGridProps {
  items?: readonly StatCardProps[];
  columns?: 2 | 3 | 4 | 6;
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
