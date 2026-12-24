import {
  and,
  eq,
  sql,
  activityStatistics,
  learningUnitVersions,
  learningUnits,
  practiceSessions,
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
import { reportingEligibilitySql } from '../policy/reporting-eligibility';

type AppDb = DatabaseClient['db'];

/**
 * Internal technical definition identifier. It is intentionally not renamed to
 * an approved research definition while C12/O-13 remain pending.
 */
const DEFINITION_VERSION = 'synthetic-v1';
const ALL_ACTIVITIES = ['conversation', 'activity', 'vocab_focus'] as const;

/**
 * Shared transaction-scoped advisory lock key serializing terminal assessment
 * commits with statistics snapshots. `nextval` allocates sequence values before
 * commit, so without this lock an earlier-allocated revision can commit after a
 * later-allocated one and be permanently skipped by reconciliation.
 *
 * Both the terminal assessment write transaction and the statistics recompute
 * transaction acquire `pg_advisory_xact_lock(STATISTICS_ORDERING_LOCK_KEY)`
 * before reading/allocating revisions and hold it until commit. Keep every
 * critical section DB-only and short; never hold this lock across provider
 * calls or long-running work.
 */
export const STATISTICS_ORDERING_LOCK_KEY = 7_319_482_611;

/**
 * Invalidation token for terminal assessment writes. Must be used inside a
 * transaction holding `STATISTICS_ORDERING_LOCK_KEY`, and spread into every
 * Drizzle `.set()` that writes a terminal `assessment_results` row.
 */
export const terminalAssessmentStatisticsRevision = {
  statisticsRevision: sql`nextval('app.assessment_statistics_revision_seq')`,
  statisticsRevisionAt: sql`statement_timestamp()`,
};

export interface SessionAggregateSource {
  activityType: 'conversation' | 'activity' | 'vocab_focus';
  interactionStatus: string;
  assessmentStatus: string | null;
  finalScore: string | null;
  rubricKey: string | null;
  rubricVersionNo: number | null;
  rubricFormulaKey: string | null;
  rubricScoreMin: string | null;
  rubricScoreMax: string | null;
  rubricActivityType: string | null;
  synthetic: boolean;
  rowCount?: number;
}

export interface ComputedGrainStats {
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

function parseFiniteDecimal(raw: string | null): number | null {
  if (raw === null || raw.trim() === '') return null;
  const value = Number(raw);
  if (!Number.isFinite(value) || value < 0) return null;
  return value;
}

function canonicalDecimal(raw: string): string {
  const value = Number(raw);
  if (Number.isInteger(value)) return String(value);
  return raw.replace(/0+$/, '').replace(/\.$/, '');
}

interface EligibleScore {
  value: number;
  comparisonKey: string;
  synthetic: boolean;
  scaleMinimum: string;
  scaleMaximum: string;
}

function resolveEligibleScore(
  row: SessionAggregateSource,
): EligibleScore | null {
  if (row.assessmentStatus !== 'completed' || row.finalScore === null) {
    return null;
  }
  if (
    !row.rubricKey ||
    row.rubricVersionNo === null ||
    !row.rubricFormulaKey ||
    !row.rubricScoreMin ||
    !row.rubricScoreMax ||
    row.rubricActivityType !== row.activityType
  ) {
    return null;
  }
  const score = parseFiniteDecimal(row.finalScore);
  const minimum = parseFiniteDecimal(row.rubricScoreMin);
  const maximum = parseFiniteDecimal(row.rubricScoreMax);
  if (score === null || minimum === null || maximum === null) return null;
  if (minimum > maximum || score < minimum || score > maximum) return null;
  const minText = canonicalDecimal(row.rubricScoreMin);
  const maxText = canonicalDecimal(row.rubricScoreMax);
  const provenance = row.synthetic ? 'synthetic' : 'real';
  return {
    value: score,
    comparisonKey: `${row.rubricKey}:v${row.rubricVersionNo}:${row.rubricFormulaKey}:${minText}-${maxText}:${provenance}`,
    synthetic: row.synthetic,
    scaleMinimum: minText,
    scaleMaximum: maxText,
  };
}

export function computeAggregateFromRows(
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
      synthetic: boolean;
      scaleMinimum: string;
      scaleMaximum: string;
      scoreSum: number;
      scoreCount: number;
    }
  >();

  let scoredSessionCount = 0;
  let sourceSessionCount = 0;

  for (const row of rows) {
    const weight = row.rowCount ?? 1;
    sourceSessionCount += weight;
    interactionCounts[row.interactionStatus] =
      (interactionCounts[row.interactionStatus] ?? 0) + weight;

    if (row.assessmentStatus) {
      assessmentCounts[row.assessmentStatus] =
        (assessmentCounts[row.assessmentStatus] ?? 0) + weight;
    }

    const bucket = breakdownCounts.get(row.activityType) ?? {
      total: 0,
      scored: 0,
    };
    bucket.total += weight;

    const eligible = resolveEligibleScore(row);
    if (eligible) {
      scoredSessionCount += weight;
      bucket.scored += weight;
      const mapKey = `${row.activityType}|${eligible.comparisonKey}`;
      const series = seriesBuckets.get(mapKey) ?? {
        activityType: row.activityType,
        comparisonKey: eligible.comparisonKey,
        synthetic: eligible.synthetic,
        scaleMinimum: eligible.scaleMinimum,
        scaleMaximum: eligible.scaleMaximum,
        scoreSum: 0,
        scoreCount: 0,
      };
      series.scoreSum += eligible.value * weight;
      series.scoreCount += weight;
      seriesBuckets.set(mapKey, series);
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
      const avg = series.scoreSum / series.scoreCount;
      return {
        activityType: series.activityType,
        comparisonKey: series.comparisonKey,
        scoreScale: {
          minimum: series.scaleMinimum,
          maximum: series.scaleMaximum,
        },
        eligibleCount: String(series.scoreCount),
        averageScore: formatScoreDecimal(avg),
        synthetic: series.synthetic,
      };
    },
  );

  return {
    sourceSessionCount,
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

type AggregateGrain =
  | 'student'
  | 'student_unit'
  | 'student_activity'
  | 'unit'
  | 'scenario'
  | 'activity';

interface GroupedAggregateRow {
  grain: AggregateGrain;
  activity_type: SessionAggregateSource['activityType'];
  interaction_status: string;
  assessment_status: string | null;
  final_score: string | null;
  rubric_key: string | null;
  rubric_version_no: number | null;
  rubric_formula_key: string | null;
  rubric_score_min: string | null;
  rubric_score_max: string | null;
  rubric_activity_type: string | null;
  synthetic: boolean;
  row_count: number | string;
  snapshot_at: Date | string;
  applied_revision: number | string;
}

type AggregateBuckets = Record<AggregateGrain, SessionAggregateSource[]>;

// One materialized source scan feeds all six aggregate grains. Grouping in
// PostgreSQL bounds transfer to distinct status/rubric combinations instead of
// returning every matching practice session to the worker.
async function queryGroupedAggregateSources(
  db: Pick<AppDb, 'execute'>,
  target: {
    studentId: string;
    activityType: SessionAggregateSource['activityType'];
    unitId: string;
    scenarioId: string;
  },
): Promise<{
  buckets: AggregateBuckets;
  calculatedAt: Date;
  appliedRevision: number;
}> {
  const eligibility = reportingEligibilitySql();
  const rows = (await db.execute(sql`
    WITH source AS MATERIALIZED (
      SELECT
        ps.activity_type,
        ps.student_id,
        luv.unit_id,
        sv.scenario_id,
        ps.interaction_status,
        ar.status AS assessment_status,
        ar.final_score::text AS final_score,
        rv.rubric_key,
        rv.version_no AS rubric_version_no,
        rv.formula_key AS rubric_formula_key,
        rv.score_min::text AS rubric_score_min,
        rv.score_max::text AS rubric_score_max,
        rv.activity_type AS rubric_activity_type,
        ps.synthetic,
        ps.created_at
      FROM app.practice_sessions ps
      INNER JOIN app.learning_unit_versions luv
        ON luv.id = ps.unit_version_id
      INNER JOIN app.scenario_versions sv
        ON sv.id = ps.scenario_version_id
      LEFT JOIN app.assessment_results ar
        ON ar.session_id = ps.id
      LEFT JOIN app.rubric_versions rv
        ON rv.id = ar.rubric_version_id
      WHERE ps.id IN (SELECT id FROM app.practice_sessions WHERE ${eligibility})
        AND (
          ps.student_id = ${target.studentId}
          OR luv.unit_id = ${target.unitId}
          OR sv.scenario_id = ${target.scenarioId}
          OR ps.activity_type = ${target.activityType}
        )
    ),
    grouped AS (
      SELECT
        'student'::text AS grain,
        activity_type,
        interaction_status,
        assessment_status,
        final_score,
        rubric_key,
        rubric_version_no,
        rubric_formula_key,
        rubric_score_min,
        rubric_score_max,
        rubric_activity_type,
        synthetic,
        count(*)::int AS row_count,
        min(created_at) AS first_created_at
      FROM source
      WHERE student_id = ${target.studentId}
      GROUP BY
        activity_type, interaction_status, assessment_status, final_score,
        rubric_key, rubric_version_no, rubric_formula_key,
        rubric_score_min, rubric_score_max, rubric_activity_type, synthetic
      UNION ALL
      SELECT
        'student_unit'::text,
        activity_type,
        interaction_status,
        assessment_status,
        final_score,
        rubric_key,
        rubric_version_no,
        rubric_formula_key,
        rubric_score_min,
        rubric_score_max,
        rubric_activity_type,
        synthetic,
        count(*)::int,
        min(created_at)
      FROM source
      WHERE student_id = ${target.studentId} AND unit_id = ${target.unitId}
      GROUP BY
        activity_type, interaction_status, assessment_status, final_score,
        rubric_key, rubric_version_no, rubric_formula_key,
        rubric_score_min, rubric_score_max, rubric_activity_type, synthetic
      UNION ALL
      SELECT
        'student_activity'::text,
        activity_type,
        interaction_status,
        assessment_status,
        final_score,
        rubric_key,
        rubric_version_no,
        rubric_formula_key,
        rubric_score_min,
        rubric_score_max,
        rubric_activity_type,
        synthetic,
        count(*)::int,
        min(created_at)
      FROM source
      WHERE student_id = ${target.studentId}
        AND activity_type = ${target.activityType}
      GROUP BY
        activity_type, interaction_status, assessment_status, final_score,
        rubric_key, rubric_version_no, rubric_formula_key,
        rubric_score_min, rubric_score_max, rubric_activity_type, synthetic
      UNION ALL
      SELECT
        'unit'::text,
        activity_type,
        interaction_status,
        assessment_status,
        final_score,
        rubric_key,
        rubric_version_no,
        rubric_formula_key,
        rubric_score_min,
        rubric_score_max,
        rubric_activity_type,
        synthetic,
        count(*)::int,
        min(created_at)
      FROM source
      WHERE unit_id = ${target.unitId}
      GROUP BY
        activity_type, interaction_status, assessment_status, final_score,
        rubric_key, rubric_version_no, rubric_formula_key,
        rubric_score_min, rubric_score_max, rubric_activity_type, synthetic
      UNION ALL
      SELECT
        'scenario'::text,
        activity_type,
        interaction_status,
        assessment_status,
        final_score,
        rubric_key,
        rubric_version_no,
        rubric_formula_key,
        rubric_score_min,
        rubric_score_max,
        rubric_activity_type,
        synthetic,
        count(*)::int,
        min(created_at)
      FROM source
      WHERE scenario_id = ${target.scenarioId}
      GROUP BY
        activity_type, interaction_status, assessment_status, final_score,
        rubric_key, rubric_version_no, rubric_formula_key,
        rubric_score_min, rubric_score_max, rubric_activity_type, synthetic
      UNION ALL
      SELECT
        'activity'::text,
        activity_type,
        interaction_status,
        assessment_status,
        final_score,
        rubric_key,
        rubric_version_no,
        rubric_formula_key,
        rubric_score_min,
        rubric_score_max,
        rubric_activity_type,
        synthetic,
        count(*)::int,
        min(created_at)
      FROM source
      WHERE activity_type = ${target.activityType}
      GROUP BY
        activity_type, interaction_status, assessment_status, final_score,
        rubric_key, rubric_version_no, rubric_formula_key,
        rubric_score_min, rubric_score_max, rubric_activity_type, synthetic
    )
    SELECT
      grain,
      activity_type,
      interaction_status,
      assessment_status,
      final_score,
      rubric_key,
      rubric_version_no,
      rubric_formula_key,
      rubric_score_min,
      rubric_score_max,
      rubric_activity_type,
      synthetic,
      row_count,
      statement_timestamp() AS snapshot_at,
      (
        SELECT COALESCE(max(ar.statistics_revision), 0)
          FROM app.assessment_results ar
         WHERE ar.statistics_revision IS NOT NULL
      )::bigint AS applied_revision
    FROM grouped
    ORDER BY first_created_at, grain, activity_type, interaction_status,
      assessment_status, final_score, rubric_key, rubric_version_no,
      rubric_formula_key, rubric_score_min, rubric_score_max,
      rubric_activity_type, synthetic
  `)) as unknown as GroupedAggregateRow[];

  const calculatedAt = rows[0]?.snapshot_at
    ? new Date(rows[0].snapshot_at)
    : new Date();
  let appliedRevision = Number(rows[0]?.applied_revision ?? 0);
  if (rows.length === 0) {
    const revisionRows = (await db.execute(sql`
      SELECT COALESCE(max(ar.statistics_revision), 0)::bigint AS applied_revision
      FROM app.assessment_results ar
      WHERE ar.statistics_revision IS NOT NULL
    `)) as unknown as Array<{ applied_revision: number | string }>;
    appliedRevision = Number(revisionRows[0]?.applied_revision ?? 0);
  }
  const buckets: AggregateBuckets = {
    student: [],
    student_unit: [],
    student_activity: [],
    unit: [],
    scenario: [],
    activity: [],
  };
  for (const row of rows) {
    buckets[row.grain].push({
      activityType: row.activity_type,
      interactionStatus: row.interaction_status,
      assessmentStatus: row.assessment_status ?? null,
      finalScore: row.final_score ?? null,
      rubricKey: row.rubric_key ?? null,
      rubricVersionNo:
        row.rubric_version_no === null ? null : Number(row.rubric_version_no),
      rubricFormulaKey: row.rubric_formula_key ?? null,
      rubricScoreMin:
        row.rubric_score_min === null ? null : String(row.rubric_score_min),
      rubricScoreMax:
        row.rubric_score_max === null ? null : String(row.rubric_score_max),
      rubricActivityType: row.rubric_activity_type ?? null,
      synthetic: row.synthetic === true,
      rowCount: Number(row.row_count),
    });
  }
  return {
    buckets,
    calculatedAt,
    appliedRevision,
  };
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

  // Serialize the snapshot + aggregate writes against terminal assessment
  // commits so allocated revisions become visible in commit order.
  return db.transaction(async (tx) => {
    await tx.execute(
      sql`SELECT pg_advisory_xact_lock(${STATISTICS_ORDERING_LOCK_KEY})`,
    );

    const { buckets, calculatedAt, appliedRevision } =
      await queryGroupedAggregateSources(tx, {
        studentId: target.studentId,
        activityType:
          target.activityType as SessionAggregateSource['activityType'],
        unitId: target.unitId,
        scenarioId: target.scenarioId,
      });

    const sStats = computeAggregateFromRows(buckets.student);
    const suStats = computeAggregateFromRows(buckets.student_unit);
    const saStats = computeAggregateFromRows(buckets.student_activity);
    const uStats = computeAggregateFromRows(buckets.unit);
    const scStats = computeAggregateFromRows(buckets.scenario);
    const aStats = computeAggregateFromRows(buckets.activity);

    const upsert = (
      grain: string,
      stats: ComputedGrainStats,
      columns:
        | 'student_id'
        | 'student_unit'
        | 'student_activity'
        | 'unit'
        | 'scenario'
        | 'activity',
      keyValues: ReturnType<typeof sql>,
      conflictColumns: string,
    ) => sql`
      ${sql.raw(grain)} AS (
        INSERT INTO app.${sql.raw(grain)} (
          ${sql.raw(columns === 'student_id' ? 'student_id' : columns === 'student_unit' ? 'student_id, unit_id' : columns === 'student_activity' ? 'student_id, activity_type' : columns === 'unit' ? 'unit_id' : columns === 'scenario' ? 'scenario_id' : 'activity_type')},
          definition_version,
          source_session_count,
          scored_session_count,
          status_counts,
          activity_breakdown,
          score_series,
          metric_details,
          calculated_at,
          applied_revision
        )
        VALUES (
          ${keyValues},
          ${DEFINITION_VERSION},
          ${stats.sourceSessionCount},
          ${stats.scoredSessionCount},
          (${JSON.stringify(stats.statusCounts)}::text)::jsonb,
          (${JSON.stringify(stats.activityBreakdownObj)}::text)::jsonb,
          (${JSON.stringify(stats.scoreSeries)}::text)::jsonb,
          '{}'::jsonb,
          ${calculatedAt},
          ${appliedRevision}
        )
        ON CONFLICT (${sql.raw(conflictColumns)}) DO UPDATE SET
          definition_version = EXCLUDED.definition_version,
          source_session_count = EXCLUDED.source_session_count,
          scored_session_count = EXCLUDED.scored_session_count,
          status_counts = EXCLUDED.status_counts,
          activity_breakdown = EXCLUDED.activity_breakdown,
          score_series = EXCLUDED.score_series,
          metric_details = EXCLUDED.metric_details,
          calculated_at = EXCLUDED.calculated_at,
          applied_revision = EXCLUDED.applied_revision
        RETURNING 1
      )`;
    await tx.execute(sql`
      WITH
        ${upsert(
          'student_statistics',
          sStats,
          'student_id',
          sql`${target.studentId}::uuid`,
          'student_id',
        )},
        ${upsert(
          'student_unit_statistics',
          suStats,
          'student_unit',
          sql`${target.studentId}::uuid, ${target.unitId}::uuid`,
          'student_id, unit_id',
        )},
        ${upsert(
          'student_activity_statistics',
          saStats,
          'student_activity',
          sql`${target.studentId}::uuid, ${target.activityType}`,
          'student_id, activity_type',
        )},
        ${upsert(
          'unit_statistics',
          uStats,
          'unit',
          sql`${target.unitId}::uuid`,
          'unit_id',
        )},
        ${upsert(
          'scenario_statistics',
          scStats,
          'scenario',
          sql`${target.scenarioId}::uuid`,
          'scenario_id',
        )},
        ${upsert(
          'activity_statistics',
          aStats,
          'activity',
          sql`${target.activityType}`,
          'activity_type',
        )}
      SELECT 1
    `);
    return true;
  });
}

export function projectRowToStatisticsView(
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
