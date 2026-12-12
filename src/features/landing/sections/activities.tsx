import {
  ACTIVITY_ICON,
  ACTIVITY_TINT_CLASS,
  ActivityBadge,
} from '@/components/patterns/activity-badge';
import { SectionHeader } from '@/components/patterns/section-header';
import { Card, CardDescription, CardTitle } from '@/components/ui/card';
import { cn } from '@/lib/ui/cn';
import type { LandingCopy } from '../landing-copy';

type ActivityItem = LandingCopy['activities']['items'][number];

function ActivityCard({ item }: { item: ActivityItem }) {
  const Icon = ACTIVITY_ICON[item.id];

  return (
    <Card variant="feature" className="flex flex-col gap-5 p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span
          aria-hidden="true"
          className={cn(
            'flex size-11 shrink-0 items-center justify-center rounded-xl',
            ACTIVITY_TINT_CLASS[item.id],
          )}
        >
          <Icon className="size-5" />
        </span>
        <ActivityBadge activityType={item.id} showIcon={false} size="sm">
          {item.tag}
        </ActivityBadge>
      </div>
      <div className="space-y-2">
        <CardTitle className="text-balance">{item.name}</CardTitle>
        <CardDescription className="max-w-[42ch]">
          {item.description}
        </CardDescription>
      </div>
    </Card>
  );
}

export function ActivitiesSection({ copy }: { copy: LandingCopy }) {
  const { activities } = copy;

  return (
    <section
      id="activities"
      data-landing-section="activities"
      aria-labelledby="landing-activities-title"
      className="landing-section"
    >
      <div className="landing-wrap">
        <SectionHeader
          id="landing-activities-title"
          eyebrow={activities.eyebrow}
          title={activities.title}
          description={activities.description}
          className="mb-8"
        />
        <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-3">
          {activities.items.map((item) => (
            <ActivityCard key={item.id} item={item} />
          ))}
        </div>
      </div>
    </section>
  );
}
