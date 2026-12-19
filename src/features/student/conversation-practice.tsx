'use client';

import type { ScenarioPublic, UnitPublic } from '@/contracts/dto';
import { ConversationDetailView } from './conversation-detail-view';

export function ConversationPractice(props: {
  unitSlug: string;
  scenarioSlug: string;
  initialUnit?: UnitPublic | null;
  initialScenario?: ScenarioPublic | null;
  enableReplay?: boolean;
}) {
  return <ConversationDetailView {...props} />;
}
