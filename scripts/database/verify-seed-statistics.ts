import { eq, inArray, or } from 'drizzle-orm';
import type { DatabaseClient } from '../../src/infrastructure/database/client';
import {
  activityStatistics,
  assessmentResults,
  learningUnitVersions,
  practiceSessions,
  rubricVersions,
  scenarioStatistics,
  scenarioVersions,
  studentActivityStatistics,
  studentStatistics,
  studentUnitStatistics,
  unitStatistics,
} from '../../src/infrastructure/database/schema';
import {
  computeAggregateFromRows,
  type ComputedGrainStats,
  type SessionAggregateSource,
} from '../../src/features/statistics/statistics-service';

type Db = Pick<DatabaseClient['db'], 'select'>;
function canonical(value: unknown): string {
  if (Array.isArray(value)) return JSON.stringify(value.map(canonical));
  if (value && typeof value === 'object')
    return JSON.stringify(
      Object.entries(value)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([key, entry]) => [key, canonical(entry)]),
    );
  return JSON.stringify(value);
}

export function compareSeedStatistics(
  expected: ComputedGrainStats,
  actual: {
    definitionVersion: string;
    sourceSessionCount: number;
    scoredSessionCount: number;
    statusCounts: unknown;
    activityBreakdown: unknown;
    scoreSeries: unknown;
    metricDetails: unknown;
  },
): string[] {
  const fields = {
    sourceSessionCount: expected.sourceSessionCount,
    scoredSessionCount: expected.scoredSessionCount,
    statusCounts: expected.statusCounts,
    activityBreakdown: expected.activityBreakdownObj,
    scoreSeries: expected.scoreSeries,
    metricDetails: expected.metricDetails,
  };
  const errors = Object.entries(fields)
    .filter(
      ([key, value]) =>
        canonical(actual[key as keyof typeof actual]) !== canonical(value),
    )
    .map(([key]) => key);
  if (actual.definitionVersion !== 'synthetic-v1')
    errors.push('definitionVersion');
  return errors;
}

/** Read-only comparison against the same source aggregation used by the runtime. */
export async function verifySeedStatistics(
  db: Db,
  fixtureSessionIds: string[],
): Promise<{ errors: string[]; counts: Record<string, number> }> {
  const errors: string[] = [];
  const counts: Record<string, number> = {};
  if (!fixtureSessionIds.length)
    return {
      errors: ['No fixture sessions for aggregate verification'],
      counts,
    };
  const targets = await db
    .select({
      studentId: practiceSessions.studentId,
      unitId: learningUnitVersions.unitId,
      scenarioId: scenarioVersions.scenarioId,
    })
    .from(practiceSessions)
    .innerJoin(
      learningUnitVersions,
      eq(learningUnitVersions.id, practiceSessions.unitVersionId),
    )
    .innerJoin(
      scenarioVersions,
      eq(scenarioVersions.id, practiceSessions.scenarioVersionId),
    )
    .where(inArray(practiceSessions.id, fixtureSessionIds));
  if (targets.length !== fixtureSessionIds.length)
    return {
      errors: [
        'Fixture session targets incomplete or fixture ids were not unique for aggregate verification',
      ],
      counts,
    };
  const studentIds = [...new Set(targets.map((row) => row.studentId))];
  const unitIds = [...new Set(targets.map((row) => row.unitId))];
  const scenarioIds = [...new Set(targets.map((row) => row.scenarioId))];
  // Cohort grains include non-fixture sessions; verifying fixture ownership must not exclude legitimate local work.
  const sources = await db
    .select({
      studentId: practiceSessions.studentId,
      unitId: learningUnitVersions.unitId,
      scenarioId: scenarioVersions.scenarioId,
      activityType: practiceSessions.activityType,
      interactionStatus: practiceSessions.interactionStatus,
      assessmentStatus: assessmentResults.status,
      finalScore: assessmentResults.finalScore,
      rubricKey: rubricVersions.rubricKey,
      rubricVersionNo: rubricVersions.versionNo,
      rubricFormulaKey: rubricVersions.formulaKey,
      rubricScoreMin: rubricVersions.scoreMin,
      rubricScoreMax: rubricVersions.scoreMax,
      rubricActivityType: rubricVersions.activityType,
      synthetic: practiceSessions.synthetic,
      startedAt: practiceSessions.startedAt,
      endedAt: practiceSessions.endedAt,
      lastActivityAt: practiceSessions.lastActivityAt,
    })
    .from(practiceSessions)
    .innerJoin(
      learningUnitVersions,
      eq(learningUnitVersions.id, practiceSessions.unitVersionId),
    )
    .innerJoin(
      scenarioVersions,
      eq(scenarioVersions.id, practiceSessions.scenarioVersionId),
    )
    .leftJoin(
      assessmentResults,
      eq(assessmentResults.sessionId, practiceSessions.id),
    )
    .leftJoin(
      rubricVersions,
      eq(rubricVersions.id, assessmentResults.rubricVersionId),
    )
    .where(
      or(
        inArray(practiceSessions.studentId, studentIds),
        inArray(learningUnitVersions.unitId, unitIds),
        inArray(scenarioVersions.scenarioId, scenarioIds),
        inArray(practiceSessions.activityType, [
          'conversation',
          'activity',
          'vocab_focus',
        ]),
      ),
    );
  const check = (
    name: string,
    key: string,
    rows: typeof sources,
    actual: Parameters<typeof compareSeedStatistics>[1] | undefined,
  ) => {
    if (!actual) {
      errors.push(`Missing ${name} aggregate: ${key}`);
      return;
    }
    const expected = computeAggregateFromRows(
      rows as Array<SessionAggregateSource>,
    );
    for (const field of compareSeedStatistics(expected, actual))
      errors.push(`Corrupted ${name}.${field}: ${key}`);
    counts[name] = (counts[name] ?? 0) + 1;
    if (
      Number(actual.sourceSessionCount) !== rows.length ||
      Number(actual.scoredSessionCount) !==
        rows.filter(
          (row) =>
            row.assessmentStatus === 'completed' &&
            row.finalScore !== null &&
            row.rubricKey &&
            row.rubricVersionNo !== null &&
            row.rubricFormulaKey &&
            row.rubricScoreMin !== null &&
            row.rubricScoreMax !== null &&
            row.rubricActivityType === row.activityType &&
            Number.isFinite(Number(row.finalScore)) &&
            Number(row.finalScore) >= Number(row.rubricScoreMin) &&
            Number(row.finalScore) <= Number(row.rubricScoreMax),
        ).length
    )
      errors.push(`Independent aggregate count mismatch: ${name}:${key}`);
  };
  const students = await db
    .select()
    .from(studentStatistics)
    .where(inArray(studentStatistics.studentId, studentIds));
  for (const id of studentIds)
    check(
      'student_statistics',
      id,
      sources.filter((row) => row.studentId === id),
      students.find((row) => row.studentId === id),
    );
  const studentUnits = await db
    .select()
    .from(studentUnitStatistics)
    .where(inArray(studentUnitStatistics.studentId, studentIds));
  const studentActivities = await db
    .select()
    .from(studentActivityStatistics)
    .where(inArray(studentActivityStatistics.studentId, studentIds));
  for (const studentId of studentIds) {
    for (const unitId of unitIds) {
      const rows = sources.filter(
        (row) => row.studentId === studentId && row.unitId === unitId,
      );
      if (rows.length)
        check(
          'student_unit_statistics',
          `${studentId}:${unitId}`,
          rows,
          studentUnits.find(
            (row) => row.studentId === studentId && row.unitId === unitId,
          ),
        );
    }
    for (const activityType of ['conversation', 'activity', 'vocab_focus']) {
      const rows = sources.filter(
        (row) =>
          row.studentId === studentId && row.activityType === activityType,
      );
      if (rows.length)
        check(
          'student_activity_statistics',
          `${studentId}:${activityType}`,
          rows,
          studentActivities.find(
            (row) =>
              row.studentId === studentId && row.activityType === activityType,
          ),
        );
    }
  }
  const units = await db
    .select()
    .from(unitStatistics)
    .where(inArray(unitStatistics.unitId, unitIds));
  for (const id of unitIds)
    check(
      'unit_statistics',
      id,
      sources.filter((row) => row.unitId === id),
      units.find((row) => row.unitId === id),
    );
  const scenarios = await db
    .select()
    .from(scenarioStatistics)
    .where(inArray(scenarioStatistics.scenarioId, scenarioIds));
  for (const id of scenarioIds)
    check(
      'scenario_statistics',
      id,
      sources.filter((row) => row.scenarioId === id),
      scenarios.find((row) => row.scenarioId === id),
    );
  const activities = await db.select().from(activityStatistics);
  for (const type of ['conversation', 'activity', 'vocab_focus'])
    check(
      'activity_statistics',
      type,
      sources.filter((row) => row.activityType === type),
      activities.find((row) => row.activityType === type),
    );
  return { errors, counts };
}
