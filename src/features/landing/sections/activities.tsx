import type { CSSProperties } from 'react';
import {
  ACTIVITY_ICON,
  ActivityBadge,
} from '@/components/patterns/activity-badge';
import { Card, CardDescription, CardTitle } from '@/components/ui/card';
import { Text } from '@/components/ui/typography';
import type { LandingCopy } from '../landing-copy';
import '../activities.css';

type ActivityItem = LandingCopy['activities']['items'][number];

const ACTIVITY_TINT: Record<ActivityItem['id'], string> = {
  conversation: 'var(--activity-lavender)',
  activity: 'var(--activity-mint)',
  vocab_focus: 'var(--activity-peach)',
};

function ActivityCard({
  item,
  ordinal,
}: {
  item: ActivityItem;
  ordinal: number;
}) {
  const Icon = ACTIVITY_ICON[item.id];

  return (
    <Card
      variant="feature"
      data-activity={item.id}
      className="landing-activity-card"
      style={{ '--activity-tint': ACTIVITY_TINT[item.id] } as CSSProperties}
    >
      <span aria-hidden="true" className="landing-activity-card__ordinal">
        {String(ordinal).padStart(2, '0')}
      </span>
      <div className="landing-activity-card__head">
        <span aria-hidden="true" className="landing-activity-card__icon">
          <Icon className="landing-activity-card__glyph" aria-hidden="true" />
        </span>
        <ActivityBadge
          activityType={item.id}
          showIcon={false}
          size="sm"
          className="landing-activity-card__badge"
        >
          {item.tag}
        </ActivityBadge>
      </div>
      <div className="landing-activity-card__body">
        <CardTitle className="landing-activity-card__title">
          {item.name}
        </CardTitle>
        <CardDescription className="landing-activity-card__description">
          {item.description}
        </CardDescription>
      </div>
      <span aria-hidden="true" className="landing-activity-card__rule" />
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
      className="landing-section landing-activities"
    >
      <div className="landing-wrap landing-activities__inner">
        <div className="landing-activities__intro">
          <div className="landing-activities__heading">
            <p className="landing-kicker">{activities.eyebrow}</p>
            <h2
              id="landing-activities-title"
              className="landing-display landing-display--section landing-activities__title"
            >
              {activities.titleLead} <em>{activities.titleAccent}</em>
            </h2>
          </div>
          <Text role="supporting" className="landing-activities__description">
            {activities.description}
          </Text>
        </div>
        <div className="landing-activities__cards">
          {activities.items.map((item, index) => (
            <ActivityCard key={item.id} item={item} ordinal={index + 1} />
          ))}
        </div>
      </div>
    </section>
  );
}
