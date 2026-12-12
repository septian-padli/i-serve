import * as React from 'react';
import { AudioLines, ListChecks, MessageSquare } from 'lucide-react';
import { Badge, type BadgeProps } from '@/components/ui/badge';

export type LearningActivityType = 'conversation' | 'activity' | 'vocab_focus';

export const ACTIVITY_BADGE_VARIANT: Record<
  LearningActivityType,
  NonNullable<BadgeProps['variant']>
> = {
  conversation: 'conversation',
  activity: 'ai-activity',
  vocab_focus: 'vocab-focus',
};

export const ACTIVITY_ICON: Record<LearningActivityType, React.ElementType> = {
  conversation: MessageSquare,
  activity: ListChecks,
  vocab_focus: AudioLines,
};

/** Soft surface tint for activity tiles and icon wells (never a status). */
export const ACTIVITY_TINT_CLASS: Record<LearningActivityType, string> = {
  conversation:
    'bg-[var(--activity-conversation-soft)] text-[var(--activity-conversation-ink)]',
  activity: 'bg-[var(--activity-ai-soft)] text-[var(--activity-ai-ink)]',
  vocab_focus:
    'bg-[var(--activity-vocab-soft)] text-[var(--activity-vocab-ink)]',
};

export interface ActivityBadgeProps extends Omit<BadgeProps, 'variant'> {
  activityType: LearningActivityType;
  /** Canonical activity icon; set false for text-only dense contexts. */
  showIcon?: boolean;
}

/**
 * Activity identity badge: decorative environment, never a status.
 * Callers pass the localized label; no copy or translation lives here.
 */
const ActivityBadge = React.forwardRef<HTMLSpanElement, ActivityBadgeProps>(
  ({ activityType, showIcon = true, className, children, ...props }, ref) => {
    const Icon = ACTIVITY_ICON[activityType];
    return (
      <Badge
        ref={ref}
        variant={ACTIVITY_BADGE_VARIANT[activityType]}
        className={className}
        {...props}
      >
        {showIcon ? <Icon aria-hidden="true" /> : null}
        {children}
      </Badge>
    );
  },
);
ActivityBadge.displayName = 'ActivityBadge';

export { ActivityBadge };
