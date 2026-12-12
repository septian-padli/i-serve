import {
  and,
  eq,
  sql,
  activityStatistics,
  aiConfigurationVersions,
  assessmentResults,
  learningUnitVersions,
  learningUnits,
  practiceSessions,
  rubricVersions,
  scenarioStatistics,
  scenarioVersions,
  scenarios,
  studentActivityStatistics,
  studentStatistics,
  studentUnitStatistics,
  unitStatistics,
  userProfiles,
  type DatabaseClient,
} from '../../infrastructure/database/client';
import {
  pilotStatisticsSchema,
  statisticsViewSchema,
  type ActivityBreakdown,
  type PilotStatistics,
  type ScoreSeries,
  type StatisticsView,
  type StatusCounts,
} from '../../contracts/dto';
import type { DomainFailure } from '../conversation/policy-gate';

type AppDb = DatabaseClient['db'];

const DEFINITION_VERSION = 'synthetic-v1';
const ALL_ACTIVITIES = ['conversation', 'activity', 'vocab_focus'] as const;

interface SessionAggregateSource {
  activityType: 'conversation' | 'activity' | 'vocab_focus';
  interactionStatus: string;
  assessmentStatus: string | null;
  finalScore: string | null;
  rubricKey: string | null;
  rubricVersionNo: number | null;
}

interface ComputedGrainStats {
  sourceSessionCount: number;
  scoredSessionCount: number;
  statusCounts: StatusCounts;
  activityBreakdownObj: Record<
    string,
    { sessionCount: string; scoredSessionCount: string }
  >;
  scoreSeries: ScoreSeries[];
  calculatedAt: Date;
}

function formatScoreDecimal(value: number): string {
  if (!Number.isFinite(value) || value < 0) return '0';
  const rounded = Math.round(value * 100) / 100;
  return Number.isInteger(rounded)
    ? String(rounded)
    : rounded.toFixed(2).replace(/\.?0+$/, '');
}

function computeAggregateFromRows(
  rows: SessionAggregateSource[],
): ComputedGrainStats {
  const interactionCounts: Record<string, number> = {};
  const assessmentCounts: Record<string, number> = {};
  const breakdownCounts = new Map<
    'conversation' | 'activity' | 'vocab_focus',
    { total: number; scored: number }
  >();
  const seriesBuckets = new Map<
    string,
    {
      activityType: 'conversation' | 'activity' | 'vocab_focus';
      comparisonKey: string;
      scores: number[];
    }
  >();

  let scoredSessionCount = 0;

  for (const row of rows) {
    interactionCounts[row.interactionStatus] =
      (interactionCounts[row.interactionStatus] ?? 0) + 1;

    if (row.assessmentStatus) {
      assessmentCounts[row.assessmentStatus] =
        (assessmentCounts[row.assessmentStatus] ?? 0) + 1;
    }

    const bucket = breakdownCounts.get(row.activityType) ?? {
      total: 0,
      scored: 0,
    };
    bucket.total += 1;

    const isScored =
      row.assessmentStatus === 'completed' && row.finalScore !== null;
    if (isScored) {
      const val = Number(row.finalScore);
      if (Number.isFinite(val) && val >= 0) {
        scoredSessionCount += 1;
        bucket.scored += 1;
        const comparisonKey =
          row.rubricKey && row.rubricVersionNo !== null
            ? `${row.rubricKey}:v${row.rubricVersionNo}`
            : `${row.activityType}:unpinned`;
        const mapKey = `${row.activityType}|${comparisonKey}`;
        const series = seriesBuckets.get(mapKey) ?? {
          activityType: row.activityType,
          comparisonKey,
          scores: [],
        };
        series.scores.push(val);
        seriesBuckets.set(mapKey, series);
      }
    }

    breakdownCounts.set(row.activityType, bucket);
  }

  const interaction: Record<string, string> = {};
  for (const [k, v] of Object.entries(interactionCounts)) {
    interaction[k] = String(v);
  }
  const assessment: Record<string, string> = {};
  for (const [k, v] of Object.entries(assessmentCounts)) {
    assessment[k] = String(v);
  }

  const activityBreakdownObj: Record<
    string,
    { sessionCount: string; scoredSessionCount: string }
  > = {};
  for (const [act, counts] of breakdownCounts.entries()) {
    activityBreakdownObj[act] = {
      sessionCount: String(counts.total),
      scoredSessionCount: String(counts.scored),
    };
  }

  const scoreSeries: ScoreSeries[] = [...seriesBuckets.values()].map(
    (series) => {
      const avg =
        series.scores.reduce((sum, v) => sum + v, 0) / series.scores.length;
      return {
        activityType: series.activityType,
        comparisonKey: series.comparisonKey,
        scoreScale: { minimum: '0', maximum: '100' },
        eligibleCount: String(series.scores.length),
        averageScore: formatScoreDecimal(avg),
      };
    },
  );

  return {
    sourceSessionCount: rows.length,
    scoredSessionCount,
    statusCounts: {
      interaction: interaction as StatusCounts['interaction'],
      assessment: assessment as StatusCounts['assessment'],
    },
    activityBreakdownObj,
    scoreSeries,
    calculatedAt: new Date(),
  };
}

async function queryAggregateSources(
  db: AppDb,
  whereClause: ReturnType<typeof and> | ReturnType<typeof eq>,
): Promise<SessionAggregateSource[]> {
  const rows = await db
    .select({
      activityType: practiceSessions.activityType,
      interactionStatus: practiceSessions.interactionStatus,
      assessmentStatus: assessmentResults.status,
      finalScore: assessmentResults.finalScore,
      rubricKey: rubricVersions.rubricKey,
      rubricVersionNo: rubricVersions.versionNo,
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
    .innerJoin(
      aiConfigurationVersions,
      eq(aiConfigurationVersions.id, practiceSessions.aiConfigurationVersionId),
    )
    .leftJoin(
      rubricVersions,
      eq(rubricVersions.id, aiConfigurationVersions.rubricVersionId),
    )
    .leftJoin(
      assessmentResults,
      eq(assessmentResults.sessionId, practiceSessions.id),
    )
    .where(whereClause);

  return rows.map((row) => ({
    activityType: row.activityType as SessionAggregateSource['activityType'],
    interactionStatus: row.interactionStatus,
    assessmentStatus: row.assessmentStatus ?? null,
    finalScore: row.finalScore ?? null,
    rubricKey: row.rubricKey ?? null,
    rubricVersionNo: row.rubricVersionNo ?? null,
  }));
}

export async function recomputeStatisticsForSession(
  db: AppDb,
  sessionId: string,
): Promise<boolean> {
  const [target] = await db
    .select({
      studentId: practiceSessions.studentId,
      activityType: practiceSessions.activityType,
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
    .where(eq(practiceSessions.id, sessionId))
    .limit(1);

  if (!target) return false;

  const [
    studentRows,
    studentUnitRows,
    studentActivityRows,
    unitRows,
    scenarioRows,
    activityRows,
  ] = await Promise.all([
    queryAggregateSources(db, eq(practiceSessions.studentId, target.studentId)),
    queryAggregateSources(
      db,
      and(
        eq(practiceSessions.studentId, target.studentId),
        eq(learningUnitVersions.unitId, target.unitId),
      ),
    ),
    queryAggregateSources(
      db,
      and(
        eq(practiceSessions.studentId, target.studentId),
        eq(practiceSessions.activityType, target.activityType),
      ),
    ),
    queryAggregateSources(db, eq(learningUnitVersions.unitId, target.unitId)),
    queryAggregateSources(
      db,
      eq(scenarioVersions.scenarioId, target.scenarioId),
    ),
    queryAggregateSources(
      db,
      eq(practiceSessions.activityType, target.activityType),
    ),
  ]);

  const sStats = computeAggregateFromRows(studentRows);
  const suStats = computeAggregateFromRows(studentUnitRows);
  const saStats = computeAggregateFromRows(studentActivityRows);
  const uStats = computeAggregateFromRows(unitRows);
  const scStats = computeAggregateFromRows(scenarioRows);
  const aStats = computeAggregateFromRows(activityRows);

  const upsertFields = (stats: ComputedGrainStats) => ({
    definitionVersion: DEFINITION_VERSION,
    sourceSessionCount: stats.sourceSessionCount,
    scoredSessionCount: stats.scoredSessionCount,
    statusCounts: stats.statusCounts,
    activityBreakdown: stats.activityBreakdownObj,
    scoreSeries: stats.scoreSeries,
    metricDetails: {},
    calculatedAt: stats.calculatedAt,
  });

  await db
    .insert(studentStatistics)
    .values({ studentId: target.studentId, ...upsertFields(sStats) })
    .onConflictDoUpdate({
      target: studentStatistics.studentId,
      set: upsertFields(sStats),
    });

  await db
    .insert(studentUnitStatistics)
    .values({
      studentId: target.studentId,
      unitId: target.unitId,
      ...upsertFields(suStats),
    })
    .onConflictDoUpdate({
      target: [studentUnitStatistics.studentId, studentUnitStatistics.unitId],
      set: upsertFields(suStats),
    });

  await db
    .insert(studentActivityStatistics)
    .values({
      studentId: target.studentId,
      activityType: target.activityType,
      ...upsertFields(saStats),
    })
    .onConflictDoUpdate({
      target: [
        studentActivityStatistics.studentId,
        studentActivityStatistics.activityType,
      ],
      set: upsertFields(saStats),
    });

  await db
    .insert(unitStatistics)
    .values({ unitId: target.unitId, ...upsertFields(uStats) })
    .onConflictDoUpdate({
      target: unitStatistics.unitId,
      set: upsertFields(uStats),
    });

  await db
    .insert(scenarioStatistics)
    .values({ scenarioId: target.scenarioId, ...upsertFields(scStats) })
    .onConflictDoUpdate({
      target: scenarioStatistics.scenarioId,
      set: upsertFields(scStats),
    });

  await db
    .insert(activityStatistics)
    .values({ activityType: target.activityType, ...upsertFields(aStats) })
    .onConflictDoUpdate({
      target: activityStatistics.activityType,
      set: upsertFields(aStats),
    });

  return true;
}

function projectRowToStatisticsView(
  row:
    | {
        definitionVersion: string;
        sourceSessionCount: number | string;
        scoredSessionCount: number | string;
        statusCounts: unknown;
        activityBreakdown: unknown;
        scoreSeries: unknown;
        calculatedAt: Date;
      }
    | undefined,
): StatisticsView {
  if (!row) {
    return statisticsViewSchema.parse({
      status: 'unavailable',
      aggregate: null,
    });
  }

  const rawBreakdown =
    row.activityBreakdown &&
    typeof row.activityBreakdown === 'object' &&
    !Array.isArray(row.activityBreakdown)
      ? (row.activityBreakdown as Record<
          string,
          { sessionCount?: string; scoredSessionCount?: string }
        >)
      : {};

  const activityBreakdown: ActivityBreakdown[] = ALL_ACTIVITIES.flatMap(
    (act) => {
      const entry = rawBreakdown[act];
      if (!entry) return [];
      return [
        {
          activityType: act,
          sessionCount: String(entry.sessionCount ?? '0'),
          scoredSessionCount: String(entry.scoredSessionCount ?? '0'),
        },
      ];
    },
  );

  const rawStatus =
    row.statusCounts && typeof row.statusCounts === 'object'
      ? (row.statusCounts as {
          interaction?: Record<string, string>;
          assessment?: Record<string, string>;
        })
      : {};

  return statisticsViewSchema.parse({
    status: 'ready',
    aggregate: {
      definitionVersion: row.definitionVersion,
      calculatedAt: row.calculatedAt.toISOString(),
      sourceSessionCount: String(row.sourceSessionCount),
      scoredSessionCount: String(row.scoredSessionCount),
      statusCounts: {
        interaction: rawStatus.interaction ?? {},
        assessment: rawStatus.assessment ?? {},
      },
      activityBreakdown,
      scoreSeries: Array.isArray(row.scoreSeries) ? row.scoreSeries : [],
    },
  });
}

export async function getStudentStatisticsView(
  db: AppDb,
  studentId: string,
): Promise<
  { ok: true; view: StatisticsView } | { ok: false; failure: DomainFailure }
> {
  const [row] = await db
    .select()
    .from(studentStatistics)
    .where(eq(studentStatistics.studentId, studentId))
    .limit(1);

  return { ok: true, view: projectRowToStatisticsView(row) };
}

export async function getStudentUnitStatisticsView(
  db: AppDb,
  studentId: string,
  unitSlug: string,
): Promise<
  { ok: true; view: StatisticsView } | { ok: false; failure: DomainFailure }
> {
  const [unit] = await db
    .select({ id: learningUnits.id })
    .from(learningUnits)
    .where(eq(learningUnits.slug, unitSlug))
    .limit(1);

  if (!unit) {
    return {
      ok: false,
      failure: {
        status: 404,
        code: 'RESOURCE_NOT_FOUND',
        detail: 'Learning unit was not found',
      },
    };
  }

  const [row] = await db
    .select()
    .from(studentUnitStatistics)
    .where(
      and(
        eq(studentUnitStatistics.studentId, studentId),
        eq(studentUnitStatistics.unitId, unit.id),
      ),
    )
    .limit(1);

  return { ok: true, view: projectRowToStatisticsView(row) };
}

export async function getStudentActivityStatisticsView(
  db: AppDb,
  studentId: string,
  activityType: 'conversation' | 'activity' | 'vocab_focus',
): Promise<
  { ok: true; view: StatisticsView } | { ok: false; failure: DomainFailure }
> {
  const [row] = await db
    .select()
    .from(studentActivityStatistics)
    .where(
      and(
        eq(studentActivityStatistics.studentId, studentId),
        eq(studentActivityStatistics.activityType, activityType),
      ),
    )
    .limit(1);

  return { ok: true, view: projectRowToStatisticsView(row) };
}

export async function resolveStudentIdBySlug(
  db: AppDb,
  userSlug: string,
): Promise<
  { ok: true; studentId: string } | { ok: false; failure: DomainFailure }
> {
  const [user] = await db
    .select({ id: userProfiles.id })
    .from(userProfiles)
    .where(
      and(eq(userProfiles.slug, userSlug), eq(userProfiles.role, 'student')),
    )
    .limit(1);

  if (!user) {
    return {
      ok: false,
      failure: {
        status: 404,
        code: 'RESOURCE_NOT_FOUND',
        detail: 'Student profile was not found',
      },
    };
  }
  return { ok: true, studentId: user.id };
}

export async function getUnitStatisticsView(
  db: AppDb,
  unitSlug: string,
): Promise<
  { ok: true; view: StatisticsView } | { ok: false; failure: DomainFailure }
> {
  const [unit] = await db
    .select({ id: learningUnits.id })
    .from(learningUnits)
    .where(eq(learningUnits.slug, unitSlug))
    .limit(1);

  if (!unit) {
    return {
      ok: false,
      failure: {
        status: 404,
        code: 'RESOURCE_NOT_FOUND',
        detail: 'Learning unit was not found',
      },
    };
  }

  const [row] = await db
    .select()
    .from(unitStatistics)
    .where(eq(unitStatistics.unitId, unit.id))
    .limit(1);

  return { ok: true, view: projectRowToStatisticsView(row) };
}

export async function getScenarioStatisticsView(
  db: AppDb,
  unitSlug: string,
  scenarioSlug: string,
): Promise<
  { ok: true; view: StatisticsView } | { ok: false; failure: DomainFailure }
> {
  const [scenario] = await db
    .select({ id: scenarios.id })
    .from(scenarios)
    .innerJoin(learningUnits, eq(learningUnits.id, scenarios.unitId))
    .where(
      and(eq(learningUnits.slug, unitSlug), eq(scenarios.slug, scenarioSlug)),
    )
    .limit(1);

  if (!scenario) {
    return {
      ok: false,
      failure: {
        status: 404,
        code: 'RESOURCE_NOT_FOUND',
        detail: 'Scenario was not found in this learning unit',
      },
    };
  }

  const [row] = await db
    .select()
    .from(scenarioStatistics)
    .where(eq(scenarioStatistics.scenarioId, scenario.id))
    .limit(1);

  return { ok: true, view: projectRowToStatisticsView(row) };
}

export async function getActivityStatisticsView(
  db: AppDb,
  activityType: 'conversation' | 'activity' | 'vocab_focus',
): Promise<
  { ok: true; view: StatisticsView } | { ok: false; failure: DomainFailure }
> {
  const [row] = await db
    .select()
    .from(activityStatistics)
    .where(eq(activityStatistics.activityType, activityType))
    .limit(1);

  return { ok: true, view: projectRowToStatisticsView(row) };
}

export async function getPilotStatisticsView(
  db: AppDb,
): Promise<
  | { ok: true; statistics: PilotStatistics }
  | { ok: false; failure: DomainFailure }
> {
  const rows = await db
    .select()
    .from(activityStatistics)
    .where(
      sql`${activityStatistics.activityType} IN ('conversation', 'activity', 'vocab_focus')`,
    );

  const byType = new Map<string, (typeof rows)[number]>();
  for (const row of rows) {
    byType.set(row.activityType, row);
  }

  const activities = ALL_ACTIVITIES.map((act) => ({
    activityType: act,
    statistics: projectRowToStatisticsView(byType.get(act)),
  }));

  const anyReady = activities.some((a) => a.statistics.status === 'ready');
  const status = anyReady ? 'ready' : 'unavailable';

  return {
    ok: true,
    statistics: pilotStatisticsSchema.parse({
      status,
      activities,
    }),
  };
}
