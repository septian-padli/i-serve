export const SEED_DATASET_ANCHOR = new Date('2026-12-16T12:00:00.000Z');

export const PRACTICE_OUTCOMES = [
  'completed_scored',
  'assessment_pending',
  'failed',
  'completed_withheld',
  'cancelled',
  'in_progress',
] as const;

export type PracticeOutcome = (typeof PRACTICE_OUTCOMES)[number];
export type SeedActivityType = 'conversation' | 'activity' | 'vocab_focus';

const ACTIVITY_OUTCOMES_REQUIRING_FINISH: PracticeOutcome[] = [
  'completed_scored',
  'assessment_pending',
  'completed_withheld',
];

const OUTCOME_COUNTS: Record<PracticeOutcome, number> = {
  completed_scored: 70,
  assessment_pending: 8,
  failed: 8,
  completed_withheld: 5,
  cancelled: 5,
  in_progress: 4,
};

export interface PracticeFixture {
  index: number;
  creationKey: string;
  activityType: SeedActivityType;
  outcome: PracticeOutcome;
  studentIndex: number;
  scenarioIndex: number;
  cycleNo: number;
  createdAt: Date;
}

/** Stable fixture schedule: one exact 90-day window ending at the dataset anchor. */
export function buildPracticeFixtures(): PracticeFixture[] {
  const activities: SeedActivityType[] = [
    'conversation',
    'activity',
    'vocab_focus',
  ];
  const windowMs = 90 * 24 * 60 * 60 * 1000;

  return activities.flatMap((activityType, activityIndex) => {
    let index = 0;
    return PRACTICE_OUTCOMES.flatMap((outcome) =>
      Array.from({ length: OUTCOME_COUNTS[outcome] }, () => {
        const current = index++;
        return {
          index: current,
          creationKey: `local-full-seed:v1:${activityType}:${String(current + 1).padStart(3, '0')}`,
          activityType,
          outcome,
          studentIndex:
            outcome === 'in_progress'
              ? 6 + activityIndex * 4 + (current - 96)
              : current % 18,
          scenarioIndex: current % 4,
          cycleNo: Math.floor(current / 36) + 1,
          createdAt: new Date(
            SEED_DATASET_ANCHOR.getTime() -
              windowMs +
              Math.floor((current * (windowMs - 1_200_000)) / 100) +
              activities.indexOf(activityType) * 600_000,
          ),
        };
      }),
    );
  });
}

/** Fails before writes when fixture outcomes conflict with the supported lifecycle. */
export function assertPracticeFixtureCompatibility(
  fixtures = buildPracticeFixtures(),
): void {
  if (
    fixtures.some(
      (fixture) =>
        fixture.activityType === 'activity' &&
        ACTIVITY_OUTCOMES_REQUIRING_FINISH.includes(fixture.outcome),
    )
  ) {
    throw new Error(
      'The approved Catch the Point completed/pending/withheld fixtures are not representable without five accepted audio answers. The database requires answers before finishing, and full local seed must not fabricate Student voice evidence; resolve this policy conflict before reset or practice seeding.',
    );
  }
}
