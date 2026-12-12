import * as React from 'react';
import { cn } from '@/lib/ui/cn';
import { getUiCopy } from '@/lib/ui/i18n';
import type { UiLocale } from '@/lib/ui/types';
import { Alert, type AlertProps } from '@/components/ui/alert';
import { StatusBadge, type StatusBadgeKind } from './status-badge';

export type DemoNoticeVariant =
  'synthetic' | 'simulation' | 'unavailable' | 'academic-open';

const VARIANT_MAP: Record<
  DemoNoticeVariant,
  {
    alertVariant: NonNullable<AlertProps['variant']>;
    badgeStatus: StatusBadgeKind;
  }
> = {
  synthetic: { alertVariant: 'warning', badgeStatus: 'synthetic' },
  simulation: { alertVariant: 'info', badgeStatus: 'simulation' },
  unavailable: { alertVariant: 'info', badgeStatus: 'unavailable' },
  'academic-open': { alertVariant: 'warning', badgeStatus: 'pending' },
};

export interface DemoNoticeProps {
  variant?: DemoNoticeVariant;
  title?: string;
  description?: string;
  locale?: UiLocale;
  action?: React.ReactNode;
  compact?: boolean;
  className?: string;
}

/**
 * Explicit surface disclosure for synthetic prototype data, local simulations,
 * unavailable backend capabilities, and unresolved academic decisions.
 */
export function DemoNotice({
  variant = 'synthetic',
  title,
  description,
  locale = 'en',
  action,
  compact = false,
  className,
}: DemoNoticeProps) {
  const copy = getUiCopy(locale).patterns.demoNotice;

  const defaults: Record<DemoNoticeVariant, { title: string; body: string }> = {
    synthetic: {
      title: copy.syntheticTitle,
      body: copy.syntheticBody,
    },
    simulation: {
      title: copy.simulationTitle,
      body: copy.simulationBody,
    },
    unavailable: {
      title: copy.unavailableTitle,
      body: copy.unavailableBody,
    },
    'academic-open': {
      title: copy.academicOpenTitle,
      body: copy.academicOpenBody,
    },
  };

  const { alertVariant, badgeStatus } = VARIANT_MAP[variant];
  const resolvedTitle = title ?? defaults[variant].title;
  const resolvedBody = description ?? defaults[variant].body;

  if (compact) {
    return (
      <div
        role="status"
        className={cn(
          'flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-md)] border border-border bg-card px-3 py-2 text-xs text-foreground',
          className,
        )}
      >
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <StatusBadge status={badgeStatus} locale={locale} />
          <span className="font-medium text-foreground">{resolvedTitle}</span>
        </div>
        {action ? <div className="shrink-0">{action}</div> : null}
      </div>
    );
  }

  return (
    <Alert variant={alertVariant} title={resolvedTitle} className={className}>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm leading-relaxed text-foreground">
          {resolvedBody}
        </p>
        {action ? <div className="shrink-0">{action}</div> : null}
      </div>
    </Alert>
  );
}
