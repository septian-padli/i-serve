import * as React from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Ban,
  CheckCircle2,
  Clock,
  FlaskConical,
  Info,
  Pencil,
} from 'lucide-react';
import { getUiCopy, type PatternStatusKey } from '@/lib/ui/i18n';
import type { UiLocale } from '@/lib/ui/types';
import { Badge, type BadgeProps } from '@/components/ui/badge';

export type StatusBadgeKind = PatternStatusKey;

interface StatusVisualConfig {
  variant: NonNullable<BadgeProps['variant']>;
  icon: React.ComponentType<{ className?: string; 'aria-hidden'?: boolean }>;
}

const STATUS_CONFIG: Record<StatusBadgeKind, StatusVisualConfig> = {
  draft: { variant: 'neutral', icon: Pencil },
  published: { variant: 'success', icon: CheckCircle2 },
  active: { variant: 'success', icon: CheckCircle2 },
  inactive: { variant: 'neutral', icon: Ban },
  disabled: { variant: 'neutral', icon: Ban },
  unavailable: { variant: 'neutral', icon: Ban },
  pending: { variant: 'warning', icon: Clock },
  processing: { variant: 'warning', icon: Clock },
  stale: { variant: 'warning', icon: Clock },
  in_progress: { variant: 'info', icon: Clock },
  completed: { variant: 'success', icon: CheckCircle2 },
  finished: { variant: 'success', icon: CheckCircle2 },
  ready: { variant: 'success', icon: CheckCircle2 },
  eligible: { variant: 'success', icon: CheckCircle2 },
  withheld: { variant: 'warning', icon: AlertTriangle },
  interrupted: { variant: 'warning', icon: AlertTriangle },
  cancelled: { variant: 'warning', icon: AlertTriangle },
  failed: { variant: 'destructive', icon: AlertCircle },
  error: { variant: 'destructive', icon: AlertCircle },
  expired: { variant: 'destructive', icon: AlertCircle },
  ineligible: { variant: 'destructive', icon: AlertCircle },
  synthetic: { variant: 'warning', icon: FlaskConical },
  simulation: { variant: 'info', icon: Info },
  info: { variant: 'info', icon: Info },
};

export interface StatusBadgeProps {
  status: StatusBadgeKind;
  label?: string;
  locale?: UiLocale;
  showIcon?: boolean;
  className?: string;
}

/**
 * Status badge pairing semantic color with an icon and text label (never color-only).
 */
export function StatusBadge({
  status,
  label,
  locale = 'en',
  showIcon = true,
  className,
}: StatusBadgeProps) {
  const copy = getUiCopy(locale);
  const config = STATUS_CONFIG[status];
  const Icon = config.icon;
  const resolvedLabel = label ?? copy.patterns.statuses[status];

  return (
    <Badge variant={config.variant} shape="pill" className={className}>
      {showIcon ? <Icon className="size-3.5" aria-hidden={true} /> : null}
      <span>{resolvedLabel}</span>
    </Badge>
  );
}
