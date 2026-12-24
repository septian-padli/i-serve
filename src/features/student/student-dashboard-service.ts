import {
  and,
  asc,
  desc,
  eq,
  inArray,
  isNotNull,
  sql,
  activityConfigurations,
  assessmentResults,
  learningUnitVersions,
  learningUnits,
  practiceSessions,
  scenarioVersions,
  scenarios,
  studentActivityStatistics,
  type DatabaseClient,
} from '../../infrastructure/database/client';
import {
  slugSchema,
  studentDashboardSchema,
  type ActivityType,
  type SessionSummary,
  type StudentDashboard,
  type StatisticsView,
} from '../../contracts/dto';
import type { DomainFailure } from '../conversation/policy-gate';
import { buildSessionStatus } from '../conversation/session-read';
import { reportingEligibilitySql } from '../policy/reporting-eligibility';
import { projectRowToStatisticsView } from '../statistics/statistics-service';

type AppDb = DatabaseClient['db'];
const ACTIVITY_ORDER: readonly ActivityType[] = [
  'conversation',
  'activity',
  'vocab_focus',
];
export const RECENT_ACTIVITY_LIMIT = 5;
export const MAX_PROJECTION_UNITS = 10;
export const MAX_PROJECTION_ACTIVITIES = 300;

function parseProjectionUnitSlugs(
  searchParams?: URLSearchParams,
): { ok: true; slugs: string[] } | { ok: false; failure: DomainFailure } {
  const raw = searchParams?.get('unitSlugs') ?? null;
  if (raw === null || raw.trim() === '') return { ok: true, slugs: [] };
  const tokens = raw.split(',').map((value) => value.trim());
  if (tokens.some((value) => value.length === 0)) {
    return {
      ok: false,
      failure: {
        status: 422,
        code: 'VALIDATION_FAILED',
        detail: 'unitSlugs contains an empty slug',
      },
    };
  }
  const slugs: string[] = [];
  for (const token of tokens) {
    const parsed = slugSchema.safeParse(token);
    if (!parsed.success || parsed.data === 'create') {
      return {
        ok: false,
        failure: {
          status: 422,
          code: 'VALIDATION_FAILED',
          detail: 'unitSlugs contains an invalid learning unit slug',
        },
      };
    }
    if (!slugs.includes(parsed.data)) slugs.push(parsed.data);
  }
  if (slugs.length > MAX_PROJECTION_UNITS) {
    return {
      ok: false,
      failure: {
        status: 422,
        code: 'VALIDATION_FAILED',
        detail: `unitSlugs accepts at most ${MAX_PROJECTION_UNITS} units`,
      },
    };
  }
  return { ok: true, slugs };
}

function progressPercent(completed: number, total: number): number {
  if (total <= 0) return 0;
  return Math.min(100, Math.round((completed / total) * 100));
}

function asDate(value: Date | string): Date {
  return value instanceof Date ? value : new Date(value);
}

export class ProjectionValidationError extends Error {
  readonly failure: DomainFailure;
  constructor(failure: DomainFailure) {
    super(failure.detail);
    this.name = 'ProjectionValidationError';
    this.failure = failure;
  }
}

interface LatestActivityRow {
  [key: string]: unknown;
  slug: string;
  activity_type: string;
  interaction_status: string;
  end_reason: string | null;
  state_revision: number | string;
  started_at: Date | string | null;
  ended_at: Date | string | null;
  created_at: Date | string;
  updated_at: Date | string;
  unit_slug: string;
  unit_title: string;
  scenario_slug: string;
  scenario_title: string;
  assessment_status: string | null;
  feedback_status: string | null;
  final_score: string | null;
}

interface DashboardConfigRow {
  scenario_id: string;
  activity_type: ActivityType;
  enabled: boolean;
  published_version_id: string | null;
}

export async function getStudentDashboard(
  db: AppDb,
  studentId: string,
  searchParams?: URLSearchParams,
): Promise<StudentDashboard> {
  const projectionRequest = parseProjectionUnitSlugs(searchParams);
  if (!projectionRequest.ok) {
    throw new ProjectionValidationError(projectionRequest.failure);
  }
  const projectionSlugs = projectionRequest.slugs;
  const calculatedAt = new Date().toISOString();
  const reportingEligibility = reportingEligibilitySql();
  const result = await db.transaction(async (tx) => {
    await tx.execute(sql`SET TRANSACTION ISOLATION LEVEL REPEATABLE READ`);

    const unitRows = await tx
      .select({
        unitId: learningUnits.id,
        unitSlug: learningUnits.slug,
        unitTitle: learningUnitVersions.title,
        unitSummary: learningUnitVersions.summary,
        objectives: learningUnitVersions.objectives,
      })
      .from(learningUnits)
      .innerJoin(
        learningUnitVersions,
        eq(learningUnitVersions.id, learningUnits.publishedVersionId),
      )
      .where(isNotNull(learningUnits.publishedVersionId))
      .orderBy(asc(learningUnitVersions.title), asc(learningUnits.slug));

    const unitIds = unitRows.map((row) => row.unitId);
    const scenarioRows =
      unitIds.length > 0
        ? await tx
            .select({
              scenarioId: scenarios.id,
              unitId: scenarios.unitId,
              scenarioSlug: scenarios.slug,
              scenarioTitle: scenarioVersions.title,
            })
            .from(scenarios)
            .innerJoin(
              scenarioVersions,
              eq(scenarioVersions.id, scenarios.publishedVersionId),
            )
            .where(
              and(
                inArray(scenarios.unitId, unitIds),
                isNotNull(scenarios.publishedVersionId),
              ),
            )
            .orderBy(asc(scenarioVersions.title), asc(scenarios.slug))
        : [];

    const scenarioIds = scenarioRows.map((row) => row.scenarioId);
    const configRows =
      scenarioIds.length > 0
        ? await tx
            .select({
              scenarioId: activityConfigurations.scenarioId,
              activityType: activityConfigurations.activityType,
              enabled: activityConfigurations.enabled,
              publishedVersionId: activityConfigurations.publishedVersionId,
            })
            .from(activityConfigurations)
            .where(inArray(activityConfigurations.scenarioId, scenarioIds))
        : [];

    const configsByScenario = new Map<string, DashboardConfigRow[]>();
    for (const config of configRows) {
      const list = configsByScenario.get(config.scenarioId) ?? [];
      list.push({
        scenario_id: config.scenarioId,
        activity_type: config.activityType as ActivityType,
        enabled: config.enabled,
        published_version_id: config.publishedVersionId,
      });
      configsByScenario.set(config.scenarioId, list);
    }

    const availableByKey = new Map<string, { unitSlug: string }>();
    const unitStats = new Map<
      string,
      {
        unitSlug: string;
        unitTitle: string;
        unitSummary: string | null;
        objectivesCount: number;
        scenarioCount: number;
        enabled: Set<ActivityType>;
      }
    >();
    for (const unit of unitRows) {
      unitStats.set(unit.unitId, {
        unitSlug: unit.unitSlug,
        unitTitle: unit.unitTitle,
        unitSummary: unit.unitSummary,
        objectivesCount: Array.isArray(unit.objectives)
          ? unit.objectives.length
          : 0,
        scenarioCount: 0,
        enabled: new Set<ActivityType>(),
      });
    }
    for (const scenario of scenarioRows) {
      const configs = configsByScenario.get(scenario.scenarioId) ?? [];
      const availableTypes = ACTIVITY_ORDER.filter((type) =>
        configs.some(
          (config) =>
            config.activity_type === type &&
            config.enabled &&
            config.published_version_id !== null,
        ),
      );
      if (availableTypes.length === 0) continue;
      const unit = unitStats.get(scenario.unitId);
      if (!unit) continue;
      unit.scenarioCount += 1;
      for (const type of availableTypes) {
        unit.enabled.add(type);
        availableByKey.set(
          `${unit.unitSlug}\u0000${scenario.scenarioSlug}\u0000${type}`,
          { unitSlug: unit.unitSlug },
        );
      }
    }

    const completedRows = await tx.execute<{
      unit_slug: string;
      scenario_slug: string;
      activity_type: string;
    }>(sql`
      SELECT lu.slug AS unit_slug,
             sc.slug AS scenario_slug,
             ps.activity_type
        FROM app.practice_sessions ps
        JOIN app.learning_unit_versions luv ON luv.id = ps.unit_version_id
        JOIN app.learning_units lu ON lu.id = luv.unit_id
        JOIN app.scenario_versions sv ON sv.id = ps.scenario_version_id
        JOIN app.scenarios sc ON sc.id = sv.scenario_id
       WHERE ps.student_id = ${studentId}
         AND ps.interaction_status = 'finished'
         AND ps.end_reason IS NOT NULL
         AND ps.end_reason NOT IN ('cancelled', 'technical_failure', 'inactivity')
       GROUP BY lu.slug, sc.slug, ps.activity_type
    `);
    const completedKeys = new Set<string>();
    for (const row of completedRows) {
      const key = `${row.unit_slug}\u0000${row.scenario_slug}\u0000${row.activity_type}`;
      if (availableByKey.has(key)) completedKeys.add(key);
    }

    const unitAttemptSummaries: Record<
      string,
      {
        sessionCount: string;
        scoredCount: string;
        withoutScoreCount: string;
      }
    > = {};
    for (const slug of projectionSlugs) {
      unitAttemptSummaries[slug] = {
        sessionCount: '0',
        scoredCount: '0',
        withoutScoreCount: '0',
      };
    }
    const projectionActivities: Array<{
      unitSlug: string;
      scenarioSlug: string;
      activityType: ActivityType;
      completed: boolean;
      latestAttempt: SessionSummary;
    }> = [];
    let projectionTruncated = false;

    if (projectionSlugs.length > 0) {
      const slugList = sql.join(
        projectionSlugs.map((unitSlug) => sql`${unitSlug}`),
        sql`, `,
      );
      const attemptRows = await tx.execute<{
        unit_slug: string;
        session_count: number | string;
        scored_count: number | string;
      }>(sql`
        SELECT lu.slug AS unit_slug,
               count(*)::int AS session_count,
               count(*) FILTER (
                 WHERE ar.status = 'completed' AND ar.final_score IS NOT NULL
               )::int AS scored_count
          FROM app.practice_sessions ps
          JOIN app.learning_unit_versions luv ON luv.id = ps.unit_version_id
          JOIN app.learning_units lu ON lu.id = luv.unit_id
          LEFT JOIN app.assessment_results ar ON ar.session_id = ps.id
         WHERE ps.student_id = ${studentId}
           AND lu.slug IN (${slugList})
         GROUP BY lu.slug
      `);
      for (const row of attemptRows) {
        const sessionCount = Number(row.session_count);
        const scoredCount = Number(row.scored_count);
        unitAttemptSummaries[row.unit_slug] = {
          sessionCount: String(sessionCount),
          scoredCount: String(scoredCount),
          withoutScoreCount: String(sessionCount - scoredCount),
        };
      }

      const latestRows = await tx.execute<LatestActivityRow>(sql`
        SELECT DISTINCT ON (lu.slug, sc.slug, ps.activity_type)
               ps.slug,
               ps.activity_type,
               ps.interaction_status,
               ps.end_reason,
               ps.state_revision,
               ps.started_at,
               ps.ended_at,
               ps.created_at,
               ps.updated_at,
               lu.slug AS unit_slug,
               puv.title AS unit_title,
               sc.slug AS scenario_slug,
               psv.title AS scenario_title,
               ar.status AS assessment_status,
               ar.feedback_status,
               ar.final_score
          FROM app.practice_sessions ps
          JOIN app.learning_unit_versions luv ON luv.id = ps.unit_version_id
          JOIN app.learning_units lu ON lu.id = luv.unit_id
          JOIN app.learning_unit_versions puv ON puv.id = lu.published_version_id
          JOIN app.scenario_versions sv ON sv.id = ps.scenario_version_id
          JOIN app.scenarios sc ON sc.id = sv.scenario_id
          JOIN app.scenario_versions psv ON psv.id = sc.published_version_id
          JOIN app.activity_configurations ac
            ON ac.scenario_id = sc.id
           AND ac.activity_type = ps.activity_type
          LEFT JOIN app.assessment_results ar ON ar.session_id = ps.id
         WHERE ps.student_id = ${studentId}
           AND lu.slug IN (${slugList})
           AND lu.published_version_id IS NOT NULL
           AND sc.published_version_id IS NOT NULL
           AND ac.enabled = true
           AND ac.published_version_id IS NOT NULL
         ORDER BY lu.slug, sc.slug, ps.activity_type,
                  ps.created_at DESC, ps.updated_at DESC, ps.slug DESC
         LIMIT ${MAX_PROJECTION_ACTIVITIES + 1}
      `);
      projectionTruncated = latestRows.length > MAX_PROJECTION_ACTIVITIES;
      for (const row of latestRows.slice(0, MAX_PROJECTION_ACTIVITIES)) {
        const activityType = row.activity_type as ActivityType;
        const key = `${row.unit_slug}\u0000${row.scenario_slug}\u0000${activityType}`;
        if (!availableByKey.has(key)) continue;
        projectionActivities.push({
          unitSlug: row.unit_slug,
          scenarioSlug: row.scenario_slug,
          activityType,
          completed: completedKeys.has(key),
          latestAttempt: {
            status: buildSessionStatus({
              slug: row.slug,
              activityType,
              interactionStatus: row.interaction_status,
              endReason: row.end_reason,
              stateRevision: Number(row.state_revision),
              startedAt: row.started_at ? asDate(row.started_at) : null,
              endedAt: row.ended_at ? asDate(row.ended_at) : null,
              createdAt: asDate(row.created_at),
              updatedAt: asDate(row.updated_at),
              assessmentStatus: row.assessment_status,
              feedbackStatus: row.feedback_status,
            }),
            unitSlug: row.unit_slug,
            scenarioSlug: row.scenario_slug,
            unitTitle: row.unit_title,
            scenarioTitle: row.scenario_title,
            finalScore:
              row.assessment_status === 'completed'
                ? (row.final_score ?? null)
                : null,
          },
        });
      }
    }

    const byUnit: Record<
      string,
      {
        status: 'ready' | 'empty' | 'unavailable';
        completedActivities: string | null;
        totalActivities: string | null;
        percent: number | null;
      }
    > = {};
    for (const unit of unitRows) {
      const unitActivities = [...availableByKey.entries()].filter(
        ([, item]) => item.unitSlug === unit.unitSlug,
      );
      const total = unitActivities.length;
      if (total === 0) {
        byUnit[unit.unitSlug] = {
          status: 'empty',
          completedActivities: '0',
          totalActivities: '0',
          percent: null,
        };
      } else {
        const completed = unitActivities.filter(([key]) =>
          completedKeys.has(key),
        ).length;
        byUnit[unit.unitSlug] = {
          status: 'ready',
          completedActivities: String(Math.min(completed, total)),
          totalActivities: String(total),
          percent: progressPercent(completed, total),
        };
      }
    }

    const totalActivities = availableByKey.size;
    const completedActivities = Math.min(completedKeys.size, totalActivities);
    const progress =
      totalActivities === 0
        ? {
            status: 'empty' as const,
            completedActivities: '0',
            totalActivities: '0',
            percent: null,
            byUnit,
          }
        : {
            status: 'ready' as const,
            completedActivities: String(completedActivities),
            totalActivities: String(totalActivities),
            percent: progressPercent(completedActivities, totalActivities),
            byUnit,
          };

    const learningUnitViews = unitRows.map((unit) => {
      const stat = unitStats.get(unit.unitId)!;
      return {
        unitSlug: unit.unitSlug,
        unitTitle: unit.unitTitle,
        unitSummary: unit.unitSummary,
        scenarioCount: String(stat.scenarioCount),
        objectivesCount: String(stat.objectivesCount),
        enabledActivities: ACTIVITY_ORDER.filter((type) =>
          stat.enabled.has(type),
        ),
      };
    });

    const [outcomeRow] = await tx.execute<{
      session_count: number | string;
      scored_count: number | string;
      pending_count: number | string;
      withheld_count: number | string;
      failed_or_cancelled_count: number | string;
    }>(sql`
      SELECT count(*)::int AS session_count,
             count(*) FILTER (
               WHERE ar.status = 'completed' AND ar.final_score IS NOT NULL
             )::int AS scored_count,
             count(*) FILTER (
               WHERE ar.status IN ('pending', 'processing')
             )::int AS pending_count,
             count(*) FILTER (WHERE ar.status = 'withheld')::int AS withheld_count,
             count(*) FILTER (
               WHERE ps.interaction_status IN ('failed', 'cancelled')
                  OR ps.end_reason IN ('cancelled', 'technical_failure')
                  OR ar.status = 'failed'
             )::int AS failed_or_cancelled_count
        FROM app.practice_sessions ps
        LEFT JOIN app.assessment_results ar ON ar.session_id = ps.id
       WHERE ps.student_id = ${studentId}
         AND ps.id IN (SELECT id FROM app.practice_sessions WHERE ${reportingEligibility})
    `);
    const sessionCount = Number(outcomeRow?.session_count ?? 0);
    const scoredCount = Number(outcomeRow?.scored_count ?? 0);
    const pendingCount = Number(outcomeRow?.pending_count ?? 0);
    const withheldCount = Number(outcomeRow?.withheld_count ?? 0);

    const recentRows = await tx
      .select({
        slug: practiceSessions.slug,
        activityType: practiceSessions.activityType,
        interactionStatus: practiceSessions.interactionStatus,
        endReason: practiceSessions.endReason,
        stateRevision: practiceSessions.stateRevision,
        startedAt: practiceSessions.startedAt,
        endedAt: practiceSessions.endedAt,
        createdAt: practiceSessions.createdAt,
        updatedAt: practiceSessions.updatedAt,
        unitSlug: learningUnits.slug,
        unitTitle: learningUnitVersions.title,
        scenarioSlug: scenarios.slug,
        scenarioTitle: scenarioVersions.title,
        assessmentStatus: assessmentResults.status,
        feedbackStatus: assessmentResults.feedbackStatus,
        finalScore: assessmentResults.finalScore,
      })
      .from(practiceSessions)
      .innerJoin(
        learningUnitVersions,
        eq(learningUnitVersions.id, practiceSessions.unitVersionId),
      )
      .innerJoin(
        learningUnits,
        eq(learningUnits.id, learningUnitVersions.unitId),
      )
      .innerJoin(
        scenarioVersions,
        eq(scenarioVersions.id, practiceSessions.scenarioVersionId),
      )
      .innerJoin(scenarios, eq(scenarios.id, scenarioVersions.scenarioId))
      .leftJoin(
        assessmentResults,
        eq(assessmentResults.sessionId, practiceSessions.id),
      )
      .where(eq(practiceSessions.studentId, studentId))
      .orderBy(
        desc(practiceSessions.createdAt),
        desc(practiceSessions.updatedAt),
        desc(practiceSessions.slug),
      )
      .limit(RECENT_ACTIVITY_LIMIT);

    const recentActivities: SessionSummary[] = recentRows.map((row) => ({
      status: buildSessionStatus({
        slug: row.slug,
        activityType: row.activityType as ActivityType,
        interactionStatus: row.interactionStatus,
        endReason: row.endReason,
        stateRevision: row.stateRevision,
        startedAt: row.startedAt,
        endedAt: row.endedAt,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
        assessmentStatus: row.assessmentStatus ?? null,
        feedbackStatus: row.feedbackStatus ?? null,
      }),
      unitSlug: row.unitSlug,
      scenarioSlug: row.scenarioSlug,
      unitTitle: row.unitTitle,
      scenarioTitle: row.scenarioTitle,
      finalScore:
        row.assessmentStatus === 'completed' ? (row.finalScore ?? null) : null,
    }));

    const statRows = await tx
      .select()
      .from(studentActivityStatistics)
      .where(eq(studentActivityStatistics.studentId, studentId));
    const statsByType = new Map<string, (typeof statRows)[number]>();
    for (const row of statRows) statsByType.set(row.activityType, row);
    const activities = ACTIVITY_ORDER.map((activityType) => ({
      activityType,
      statistics: projectRowToStatisticsView(
        statsByType.get(activityType),
      ) as StatisticsView,
    }));
    const activityStatistics = {
      status: activities.some((entry) => entry.statistics.status === 'ready')
        ? ('ready' as const)
        : ('unavailable' as const),
      activities,
    };

    return {
      calculatedAt,
      progress,
      learningUnits: learningUnitViews,
      activityStatistics,
      recentActivities,
      learningProjection: {
        unitAttemptSummaries,
        activities: projectionActivities,
        truncated: projectionTruncated,
      },
      attemptSummary: {
        sessionCount: String(sessionCount),
        scoredCount: String(scoredCount),
        withoutScoreCount: String(sessionCount - scoredCount),
        pendingCount: String(pendingCount),
        withheldCount: String(withheldCount),
        pendingOrWithheldCount: String(pendingCount + withheldCount),
        failedOrCancelledCount: String(
          Number(outcomeRow?.failed_or_cancelled_count ?? 0),
        ),
      },
    };
  });
  return studentDashboardSchema.parse(result);
}
