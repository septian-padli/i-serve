export const SEED_FIXTURE_KEY_PREFIX = 'local-full-seed:v1:';

export const PRACTICE_ACTIVITIES = [
  'conversation',
  'activity',
  'vocab_focus',
] as const;

export type SeedActivityType = (typeof PRACTICE_ACTIVITIES)[number];

export const PRACTICE_OUTCOMES = [
  'completed_scored',
  'assessment_pending',
  'failed',
  'completed_withheld',
  'cancelled',
  'in_progress',
] as const;

export type PracticeOutcome = (typeof PRACTICE_OUTCOMES)[number];

export const OUTCOME_COUNTS: Record<PracticeOutcome, number> = {
  completed_scored: 70,
  assessment_pending: 8,
  failed: 8,
  completed_withheld: 5,
  cancelled: 5,
  in_progress: 4,
};

export const SEED_HISTORY_DAYS = 90;
export const SEED_HISTORY_WINDOW_MS = SEED_HISTORY_DAYS * 24 * 60 * 60 * 1000;
export const FIXTURE_START_DELAY_MS = 60_000;
export const FIXTURE_TERMINAL_DURATION_MS = 300_000;

const ACTIVITY_SCHEDULE_GAP_MS = 600_000;
const SCHEDULE_END_MARGIN_MS = 1_200_000;
const UTC_ISO_RE =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,3}))?Z$/;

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

const FINISHED_OUTCOMES: readonly PracticeOutcome[] = [
  'completed_scored',
  'assessment_pending',
  'completed_withheld',
];

function validateAnchorDate(anchorAt: Date): Date {
  if (!(anchorAt instanceof Date) || !Number.isFinite(anchorAt.getTime())) {
    throw new Error('Practice fixture anchor must be a valid Date');
  }
  return anchorAt;
}

/**
 * Strict UTC ISO-8601 parser for the optional deterministic anchor override.
 * Rejects ambiguous local times and calendar rollover.
 */
export function parseSeedDatasetAnchorEnv(
  raw: string | undefined,
  variableName = 'SEED_DATASET_ANCHOR',
): Date | undefined {
  if (raw === undefined || raw.trim() === '') return undefined;
  const value = raw.trim();
  const match = UTC_ISO_RE.exec(value);
  if (!match) {
    throw new Error(
      `${variableName} must be a valid UTC ISO-8601 timestamp, for example 2026-12-16T12:00:00.000Z`,
    );
  }
  const [, year, month, day, hour, minute, second, millisecond] = match;
  const ms = millisecond ? Number(millisecond.padEnd(3, '0')) : 0;
  const date = new Date(
    Date.UTC(
      Number(year),
      Number(month) - 1,
      Number(day),
      Number(hour),
      Number(minute),
      Number(second),
      ms,
    ),
  );
  if (
    !Number.isFinite(date.getTime()) ||
    date.getUTCFullYear() !== Number(year) ||
    date.getUTCMonth() !== Number(month) - 1 ||
    date.getUTCDate() !== Number(day) ||
    date.getUTCHours() !== Number(hour) ||
    date.getUTCMinutes() !== Number(minute) ||
    date.getUTCSeconds() !== Number(second)
  ) {
    throw new Error(
      `${variableName} must be a valid UTC ISO-8601 timestamp, for example 2026-12-16T12:00:00.000Z`,
    );
  }
  return date;
}

export function practiceFixtureCreationKey(
  activityType: SeedActivityType,
  index: number,
): string {
  return `${SEED_FIXTURE_KEY_PREFIX}${activityType}:${String(index + 1).padStart(3, '0')}`;
}

export function parsePracticeFixtureCreationKey(creationKey: string): {
  activityType: SeedActivityType;
  index: number;
} | null {
  const match =
    /^local-full-seed:v1:(conversation|activity|vocab_focus):(\d{3})$/.exec(
      creationKey,
    );
  if (!match) return null;
  const index = Number(match[2]) - 1;
  if (!Number.isInteger(index) || index < 0 || index >= 100) return null;
  return {
    activityType: match[1] as SeedActivityType,
    index,
  };
}

/** Milli-seconds relative to the dataset anchor for one fixture session. */
export function practiceFixtureOffsetMs(
  activityType: SeedActivityType,
  index: number,
): number {
  const activityIndex = PRACTICE_ACTIVITIES.indexOf(activityType);
  if (activityIndex < 0) {
    throw new Error(`Unsupported fixture activity type: ${activityType}`);
  }
  if (!Number.isInteger(index) || index < 0 || index >= 100) {
    throw new Error(`Practice fixture index must be in 0..99, got ${index}`);
  }
  return (
    -SEED_HISTORY_WINDOW_MS +
    Math.floor(
      (index * (SEED_HISTORY_WINDOW_MS - SCHEDULE_END_MARGIN_MS)) / 100,
    ) +
    activityIndex * ACTIVITY_SCHEDULE_GAP_MS
  );
}

export function practiceFixtureScheduledAt(
  anchorAt: Date,
  activityType: SeedActivityType,
  index: number,
): Date {
  return new Date(
    validateAnchorDate(anchorAt).getTime() +
      practiceFixtureOffsetMs(activityType, index),
  );
}

function fixtureStudentIndex(
  activityType: SeedActivityType,
  outcome: PracticeOutcome,
  index: number,
): number {
  if (outcome !== 'in_progress') return index % 18;
  const activityIndex = PRACTICE_ACTIVITIES.indexOf(activityType);
  return 6 + activityIndex * 4 + (index - 96);
}

/**
 * Stable fixture schedule anchored at an explicit dataset anchor. When no
 * argument is given, the deterministic UTC environment override is used, or a
 * fresh timestamp is taken once. Orchestration resolves and passes one anchor
 * to every stage.
 */
export function buildPracticeFixtures(anchorAt?: Date): PracticeFixture[] {
  const anchor = validateAnchorDate(
    anchorAt ??
      parseSeedDatasetAnchorEnv(process.env.SEED_DATASET_ANCHOR) ??
      new Date(),
  );

  return PRACTICE_ACTIVITIES.flatMap((activityType) => {
    let index = 0;
    return PRACTICE_OUTCOMES.flatMap((outcome) =>
      Array.from({ length: OUTCOME_COUNTS[outcome] }, () => {
        const current = index++;
        return {
          index: current,
          creationKey: practiceFixtureCreationKey(activityType, current),
          activityType,
          outcome,
          studentIndex: fixtureStudentIndex(activityType, outcome, current),
          scenarioIndex: current % 4,
          cycleNo: Math.floor(current / 36) + 1,
          createdAt: practiceFixtureScheduledAt(anchor, activityType, current),
        };
      }),
    );
  });
}

export function collectPracticeFixtureCompatibilityIssues(
  fixtures: readonly PracticeFixture[],
): string[] {
  const issues: string[] = [];
  if (!Array.isArray(fixtures) || fixtures.length !== 300) {
    issues.push(
      `Expected exactly 300 practice fixtures, got ${Array.isArray(fixtures) ? fixtures.length : 'non-array'}`,
    );
    if (!Array.isArray(fixtures)) return issues;
  }

  const expectedKeys = new Set<string>();
  for (const activityType of PRACTICE_ACTIVITIES) {
    for (let index = 0; index < 100; index += 1) {
      expectedKeys.add(practiceFixtureCreationKey(activityType, index));
    }
  }
  const seenKeys = new Map<string, number>();
  for (const fixture of fixtures) {
    const count = (seenKeys.get(fixture.creationKey) ?? 0) + 1;
    seenKeys.set(fixture.creationKey, count);
    if (count === 2) {
      issues.push(`Duplicate fixture creation key: ${fixture.creationKey}`);
    }
    if (!expectedKeys.has(fixture.creationKey)) {
      issues.push(`Unexpected fixture creation key: ${fixture.creationKey}`);
    }
    if (!Number.isFinite(fixture.createdAt?.getTime?.())) {
      issues.push(`Invalid createdAt for fixture: ${fixture.creationKey}`);
    }
  }
  for (const key of expectedKeys) {
    if (!seenKeys.has(key)) issues.push(`Missing fixture creation key: ${key}`);
  }

  const byActivityIndex = new Map<string, PracticeFixture>();
  for (const fixture of fixtures) {
    byActivityIndex.set(`${fixture.activityType}:${fixture.index}`, fixture);
  }

  const activeStudents = new Map<number, string>();
  for (const activityType of PRACTICE_ACTIVITIES) {
    const rows = fixtures.filter(
      (fixture) => fixture.activityType === activityType,
    );
    if (rows.length !== 100) {
      issues.push(`Expected 100 ${activityType} fixtures, got ${rows.length}`);
    }
    for (const outcome of PRACTICE_OUTCOMES) {
      const count = rows.filter(
        (fixture) => fixture.outcome === outcome,
      ).length;
      if (count !== OUTCOME_COUNTS[outcome]) {
        issues.push(
          `${activityType}/${outcome} expected ${OUTCOME_COUNTS[outcome]} fixtures, got ${count}`,
        );
      }
    }
    for (let index = 0; index < 100; index += 1) {
      const row = rows.find((fixture) => fixture.index === index);
      if (!row) {
        issues.push(`Missing ${activityType} fixture index ${index}`);
        continue;
      }
      const expectedKey = practiceFixtureCreationKey(activityType, index);
      if (row.creationKey !== expectedKey) {
        issues.push(
          `${activityType} index ${index} creation key mismatch: expected ${expectedKey}, got ${row.creationKey}`,
        );
      }
      if (
        !Number.isInteger(row.studentIndex) ||
        row.studentIndex < 0 ||
        row.studentIndex > 17
      ) {
        issues.push(
          `${expectedKey} has invalid studentIndex ${row.studentIndex}`,
        );
      }
      const expectedStudent = fixtureStudentIndex(
        activityType,
        row.outcome,
        index,
      );
      if (row.studentIndex !== expectedStudent) {
        issues.push(
          `${expectedKey} student ownership mismatch: expected ${expectedStudent}, got ${row.studentIndex}`,
        );
      }
      if (row.scenarioIndex !== index % 4) {
        issues.push(
          `${expectedKey} scenario index mismatch: expected ${index % 4}, got ${row.scenarioIndex}`,
        );
      }
      if (row.cycleNo !== Math.floor(index / 36) + 1) {
        issues.push(
          `${expectedKey} cycle number mismatch: expected ${Math.floor(index / 36) + 1}, got ${row.cycleNo}`,
        );
      }
      if (row.outcome === 'in_progress') {
        if (row.studentIndex === 0) {
          issues.push(
            `${expectedKey} assigns an active fixture to primary Student`,
          );
        }
        const prior = activeStudents.get(row.studentIndex);
        if (prior !== undefined) {
          issues.push(
            `${expectedKey} active fixture student collides with ${prior}`,
          );
        } else {
          activeStudents.set(row.studentIndex, expectedKey);
        }
      }
    }
  }

  for (let index = 0; index < 100; index += 1) {
    const conversation = byActivityIndex.get(`conversation:${index}`);
    const activity = byActivityIndex.get(`activity:${index}`);
    const vocab = byActivityIndex.get(`vocab_focus:${index}`);
    if (!conversation || !activity || !vocab) continue;
    const conversationTime = conversation.createdAt.getTime();
    const activityTime = activity.createdAt.getTime();
    const vocabTime = vocab.createdAt.getTime();
    if (!(conversationTime < activityTime && activityTime < vocabTime)) {
      issues.push(
        `Fixture index ${index} activity chronology is not conversation < activity < vocab_focus`,
      );
    }
    const qualifyingPrerequisite = fixtures.some(
      (candidate) =>
        candidate.activityType === 'conversation' &&
        FINISHED_OUTCOMES.includes(candidate.outcome) &&
        candidate.studentIndex === activity.studentIndex &&
        candidate.scenarioIndex === activity.scenarioIndex &&
        candidate.createdAt.getTime() +
          FIXTURE_START_DELAY_MS +
          FIXTURE_TERMINAL_DURATION_MS <
          activityTime,
    );
    if (!qualifyingPrerequisite) {
      issues.push(
        `Activity fixture ${activity.creationKey} lacks an earlier finished Conversation prerequisite`,
      );
    }
  }

  return issues;
}

/** Fails before writes when fixture structure conflicts with supported lifecycles. */
export function assertPracticeFixtureCompatibility(
  fixtures: readonly PracticeFixture[] = buildPracticeFixtures(),
): void {
  const issues = collectPracticeFixtureCompatibilityIssues(fixtures);
  if (issues.length > 0) {
    throw new Error(
      `Practice fixture compatibility failed:\n- ${issues.join('\n- ')}`,
    );
  }
}
