import {
  and,
  desc,
  eq,
  gte,
  lt,
  sql,
  assessmentResults,
  learningUnitVersions,
  learningUnits,
  practiceSessions,
  scenarioVersions,
  scenarios,
  userProfiles,
  users,
  type DatabaseClient,
} from '../../infrastructure/database/client';
import {
  lecturerDashboardSchema,
  type ActivityBreakdown,
  type ActivityType,
  type LecturerDashboard,
  type LecturerResultSummary,
  type PilotStatistics,
  type ScoreSeries,
  type StatisticsView,
  type StatusCounts,
} from '../../contracts/dto';
import type { DomainFailure } from '../conversation/policy-gate';
import { buildSessionStatus } from '../conversation/session-read';
import { reportingEligibilitySql } from '../policy/reporting-eligibility';
import { parseResultFilters } from '../results/lecturer-results';

type AppDb = DatabaseClient['db'];
const ACTIVITY_ORDER: readonly ActivityType[] = [
  'conversation',
  'activity',
  'vocab_focus',
];
const CEFR_ORDER = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'] as const;
const DEFINITION_VERSION = 'synthetic-v1';
export const DASHBOARD_RECENT_LIMIT = 5;
export const DASHBOARD_ROW_LIMIT = 100;
export const DASHBOARD_TREND_LIMIT = 90;

function formatScoreDecimal(value: number): string {
  if (!Number.isFinite(value) || value < 0) return '0';
  const rounded = Math.round(value * 100) / 100;
  return Number.isInteger(rounded)
    ? String(rounded)
    : rounded.toFixed(2).replace(/\.?0+$/, '');
}

function canonicalDecimal(raw: string): string {
  const value = Number(raw);
  if (Number.isInteger(value)) return String(value);
  return raw.replace(/0+$/, '').replace(/\.$/, '');
}

interface ParsedDashboardPeriod {
  from: Date | null;
  to: Date | null;
}

export function parseLecturerDashboardPeriod(
  searchParams: URLSearchParams,
):
  | { ok: true; period: ParsedDashboardPeriod }
  | { ok: false; failure: DomainFailure } {
  const dateParams = new URLSearchParams();
  for (const key of ['from', 'to'] as const) {
    const value = searchParams.get(key);
    if (value !== null) dateParams.set(key, value);
  }
  const parsed = parseResultFilters(dateParams);
  if (!parsed.ok) return parsed;
  return {
    ok: true,
    period: { from: parsed.filters.from, to: parsed.filters.to },
  };
}

function periodConditions(period: ParsedDashboardPeriod) {
  const conditions = [];
  if (period.from)
    conditions.push(gte(practiceSessions.createdAt, period.from));
  if (period.to) conditions.push(lt(practiceSessions.createdAt, period.to));
  return conditions.length > 0 ? and(...conditions) : undefined;
}

function buildStatusCounts(
  rows: Array<{
    interaction_status: string;
    assessment_status: string | null;
    count: number | string;
  }>,
): StatusCounts {
  const interaction: Record<string, string> = {};
  const assessment: Record<string, string> = {};
  for (const row of rows) {
    interaction[row.interaction_status] = String(
      Number(interaction[row.interaction_status] ?? 0) + Number(row.count),
    );
    if (row.assessment_status) {
      assessment[row.assessment_status] = String(
        Number(assessment[row.assessment_status] ?? 0) + Number(row.count),
      );
    }
  }
  return {
    interaction: interaction as StatusCounts['interaction'],
    assessment: assessment as StatusCounts['assessment'],
  };
}

export async function getLecturerDashboard(
  db: AppDb,
  searchParams: URLSearchParams,
): Promise<
  | { ok: true; dashboard: LecturerDashboard }
  | { ok: false; failure: DomainFailure }
> {
  const parsedPeriod = parseLecturerDashboardPeriod(searchParams);
  if (!parsedPeriod.ok) return parsedPeriod;
  const { period } = parsedPeriod;
  const eligibility = reportingEligibilitySql();
  const eligibleSessionSql = sql`ps.id IN (SELECT id FROM app.practice_sessions WHERE ${eligibility})`;
  const periodWhere = periodConditions(period);
  const where = periodWhere ? and(periodWhere, eligibility) : eligibility;
  const periodSql = sql`${period.from ? sql`AND ps.created_at >= ${period.from}` : sql``} ${period.to ? sql`AND ps.created_at < ${period.to}` : sql``}`;

  const dashboard = await db.transaction(async (tx) => {
    await tx.execute(sql`SET TRANSACTION ISOLATION LEVEL REPEATABLE READ`);
    const calculatedAt = new Date().toISOString();

    const [summaryRow] = await tx.execute<{
      total_sessions: number | string;
      participant_count: number | string;
      completed_interaction_count: number | string;
      scored_session_count: number | string;
    }>(sql`
      SELECT count(*)::int AS total_sessions,
             count(DISTINCT ps.student_id)::int AS participant_count,
             count(*) FILTER (
               WHERE ps.interaction_status = 'finished'
                 AND ps.end_reason IS NOT NULL
                 AND ps.end_reason NOT IN ('cancelled', 'technical_failure', 'inactivity')
             )::int AS completed_interaction_count,
             count(*) FILTER (
               WHERE ar.status = 'completed' AND ar.final_score IS NOT NULL
             )::int AS scored_session_count
        FROM app.practice_sessions ps
        LEFT JOIN app.assessment_results ar ON ar.session_id = ps.id
        WHERE 1 = 1
          AND ${eligibleSessionSql}
        ${periodSql}
    `);

    const groupedRows = await tx.execute<{
      activity_type: string;
      interaction_status: string;
      assessment_status: string | null;
      has_score: boolean;
      count: number | string;
    }>(sql`
      SELECT ps.activity_type,
             ps.interaction_status,
             ar.status AS assessment_status,
             (ar.status = 'completed' AND ar.final_score IS NOT NULL) AS has_score,
             count(*)::int AS count
        FROM app.practice_sessions ps
        LEFT JOIN app.assessment_results ar ON ar.session_id = ps.id
        WHERE 1 = 1
          AND ${eligibleSessionSql}
        ${periodSql}
      GROUP BY ps.activity_type, ps.interaction_status, ar.status,
               (ar.status = 'completed' AND ar.final_score IS NOT NULL)
    `);

    const breakdownByType = new Map<
      ActivityType,
      { total: number; scored: number }
    >(ACTIVITY_ORDER.map((type) => [type, { total: 0, scored: 0 }]));
    const rowsByType = new Map<
      ActivityType,
      Array<{
        interaction_status: string;
        assessment_status: string | null;
        count: number | string;
      }>
    >(ACTIVITY_ORDER.map((type) => [type, []]));
    for (const row of groupedRows) {
      const type = row.activity_type as ActivityType;
      if (!breakdownByType.has(type)) continue;
      const breakdown = breakdownByType.get(type);
      if (breakdown) {
        breakdown.total += Number(row.count);
        if (row.has_score === true) breakdown.scored += Number(row.count);
      }
      rowsByType.get(type)?.push({
        interaction_status: String(row.interaction_status),
        assessment_status:
          row.assessment_status === null || row.assessment_status === undefined
            ? null
            : String(row.assessment_status),
        count: Number(row.count),
      });
    }

    const scoreSeriesRows = await tx.execute<{
      activity_type: string;
      rubric_key: string;
      version_no: number | string;
      formula_key: string;
      score_min: string;
      score_max: string;
      synthetic: boolean;
      eligible_count: number | string;
      average_score: string;
    }>(sql`
      SELECT ps.activity_type,
             rv.rubric_key,
             rv.version_no,
             rv.formula_key,
             rv.score_min::text AS score_min,
             rv.score_max::text AS score_max,
             ps.synthetic,
             count(*)::int AS eligible_count,
             avg(ar.final_score)::text AS average_score
        FROM app.practice_sessions ps
        JOIN app.assessment_results ar ON ar.session_id = ps.id
        JOIN app.ai_configuration_versions aiv ON aiv.id = ps.ai_configuration_version_id
        JOIN app.rubric_versions rv ON rv.id = aiv.rubric_version_id
        WHERE ar.status = 'completed'
          AND ${eligibleSessionSql}
          AND ar.final_score IS NOT NULL
          AND rv.rubric_key IS NOT NULL
          AND rv.version_no IS NOT NULL
          AND rv.formula_key IS NOT NULL
          AND rv.score_min IS NOT NULL
          AND rv.score_max IS NOT NULL
          AND rv.activity_type = ps.activity_type
          AND ar.final_score >= rv.score_min
          AND ar.final_score <= rv.score_max
          ${periodSql}
      GROUP BY ps.activity_type, rv.rubric_key, rv.version_no,
               rv.formula_key, rv.score_min, rv.score_max, ps.synthetic
      ORDER BY ps.activity_type, rv.rubric_key, rv.version_no,
               rv.formula_key, ps.synthetic
    `);
    const seriesByType = new Map<ActivityType, ScoreSeries[]>();
    for (const row of scoreSeriesRows) {
      const type = row.activity_type as ActivityType;
      const minimum = canonicalDecimal(row.score_min);
      const maximum = canonicalDecimal(row.score_max);
      const synthetic = row.synthetic === true;
      const series: ScoreSeries = {
        activityType: type,
        comparisonKey: `${row.rubric_key}:v${Number(row.version_no)}:${row.formula_key}:${minimum}-${maximum}:${synthetic ? 'synthetic' : 'real'}`,
        scoreScale: { minimum, maximum },
        eligibleCount: String(Number(row.eligible_count)),
        averageScore: formatScoreDecimal(Number(row.average_score)),
        synthetic,
      };
      const existing = seriesByType.get(type) ?? [];
      existing.push(series);
      seriesByType.set(type, existing);
    }

    const studentRows = await tx.execute<{
      student_slug: string;
      student_label: string;
      session_count: number | string;
      completed_interaction_count: number | string;
      conversation_sessions: number | string;
      activity_sessions: number | string;
      vocab_focus_sessions: number | string;
      non_scored_sessions: number | string;
      last_activity_at: Date | string;
    }>(sql`
      SELECT up.slug AS student_slug,
             u.name AS student_label,
             count(*)::int AS session_count,
             count(*) FILTER (
               WHERE ps.interaction_status = 'finished'
                 AND ps.end_reason IS NOT NULL
                 AND ps.end_reason NOT IN ('cancelled', 'technical_failure', 'inactivity')
             )::int AS completed_interaction_count,
             count(*) FILTER (WHERE ps.activity_type = 'conversation')::int AS conversation_sessions,
             count(*) FILTER (WHERE ps.activity_type = 'activity')::int AS activity_sessions,
             count(*) FILTER (WHERE ps.activity_type = 'vocab_focus')::int AS vocab_focus_sessions,
             (
               count(*) - count(*) FILTER (
                 WHERE ar.status = 'completed' AND ar.final_score IS NOT NULL
               )
             )::int AS non_scored_sessions,
             max(GREATEST(ps.created_at, ps.updated_at)) AS last_activity_at
        FROM app.practice_sessions ps
        JOIN app.user_profiles up ON up.id = ps.student_id
        JOIN app.users u ON u.id = up.auth_user_id
        LEFT JOIN app.assessment_results ar ON ar.session_id = ps.id
        WHERE 1 = 1
          AND ${eligibleSessionSql}
        ${periodSql}
      GROUP BY ps.student_id, up.slug, u.name
      ORDER BY last_activity_at DESC, student_slug ASC
      LIMIT ${DASHBOARD_ROW_LIMIT}
    `);

    const unitSessionRows = await tx.execute<{
      unit_slug: string;
      session_count: number | string;
      conversation_sessions: number | string;
      activity_sessions: number | string;
      vocab_focus_sessions: number | string;
    }>(sql`
      SELECT lu.slug AS unit_slug,
             count(*)::int AS session_count,
             count(*) FILTER (WHERE ps.activity_type = 'conversation')::int AS conversation_sessions,
             count(*) FILTER (WHERE ps.activity_type = 'activity')::int AS activity_sessions,
             count(*) FILTER (WHERE ps.activity_type = 'vocab_focus')::int AS vocab_focus_sessions
        FROM app.practice_sessions ps
        JOIN app.learning_unit_versions luv ON luv.id = ps.unit_version_id
        JOIN app.learning_units lu ON lu.id = luv.unit_id
        WHERE 1 = 1
          AND ${eligibleSessionSql}
        ${periodSql}
      GROUP BY lu.slug
    `);
    const sessionByUnit = new Map(
      unitSessionRows.map((row) => [row.unit_slug, row]),
    );

    const [unitTotalRow] = await tx.execute<{
      total_units: number | string;
    }>(sql`
      SELECT count(*)::int AS total_units FROM app.learning_units
    `);
    const unitCatalogRows = await tx.execute<{
      unit_slug: string;
      published_version_id: string | null;
      published_title: string | null;
      draft_title: string | null;
      scenario_count: number | string;
    }>(sql`
      SELECT lu.slug AS unit_slug,
             lu.published_version_id,
             puv.title AS published_title,
             (
               SELECT duv.title
                 FROM app.learning_unit_versions duv
                WHERE duv.unit_id = lu.id AND duv.sealed_at IS NULL
                ORDER BY duv.version_no DESC
                LIMIT 1
             ) AS draft_title,
             (SELECT count(*)::int FROM app.scenarios s WHERE s.unit_id = lu.id) AS scenario_count
        FROM app.learning_units lu
        LEFT JOIN app.learning_unit_versions puv ON puv.id = lu.published_version_id
        ORDER BY COALESCE(puv.title, lu.slug), lu.slug
        LIMIT ${DASHBOARD_ROW_LIMIT}
    `);
    const unitStatistics = unitCatalogRows.map((row) => {
      const sessions = sessionByUnit.get(row.unit_slug);
      return {
        unitSlug: row.unit_slug,
        unitTitle: row.published_title ?? row.draft_title ?? row.unit_slug,
        publicationStatus:
          row.published_version_id !== null
            ? ('published' as const)
            : ('draft' as const),
        scenarioCount: String(Number(row.scenario_count)),
        sessionCount: String(Number(sessions?.session_count ?? 0)),
        conversationSessions: String(
          Number(sessions?.conversation_sessions ?? 0),
        ),
        activitySessions: String(Number(sessions?.activity_sessions ?? 0)),
        vocabFocusSessions: String(Number(sessions?.vocab_focus_sessions ?? 0)),
        href: `/admin/learning/${row.unit_slug}`,
      };
    });

    const recentRows = await tx
      .select({
        studentSlug: userProfiles.slug,
        studentName: users.name,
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
      .innerJoin(userProfiles, eq(userProfiles.id, practiceSessions.studentId))
      .innerJoin(users, eq(users.id, userProfiles.authUserId))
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
      .where(where)
      .orderBy(
        desc(practiceSessions.createdAt),
        desc(practiceSessions.updatedAt),
        desc(practiceSessions.id),
      )
      .limit(DASHBOARD_RECENT_LIMIT);

    const recentActivities: LecturerResultSummary[] = recentRows.map((row) => ({
      studentSlug: row.studentSlug,
      studentName: row.studentName,
      session: {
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
          row.assessmentStatus === 'completed'
            ? (row.finalScore ?? null)
            : null,
      },
    }));

    const activityBreakdown: ActivityBreakdown[] = ACTIVITY_ORDER.map(
      (activityType) => {
        const counts = breakdownByType.get(activityType) ?? {
          total: 0,
          scored: 0,
        };
        return {
          activityType,
          sessionCount: String(counts.total),
          scoredSessionCount: String(counts.scored),
        };
      },
    );

    const activityStatsEntries = ACTIVITY_ORDER.map((activityType) => {
      const counts = breakdownByType.get(activityType) ?? {
        total: 0,
        scored: 0,
      };
      if (counts.total === 0) {
        return {
          activityType,
          statistics: {
            status: 'unavailable' as const,
            aggregate: null,
          } satisfies StatisticsView,
        };
      }
      return {
        activityType,
        statistics: {
          status: 'ready' as const,
          aggregate: {
            definitionVersion: DEFINITION_VERSION,
            calculatedAt,
            sourceSessionCount: String(counts.total),
            scoredSessionCount: String(counts.scored),
            statusCounts: buildStatusCounts(rowsByType.get(activityType) ?? []),
            activityBreakdown: [
              {
                activityType,
                sessionCount: String(counts.total),
                scoredSessionCount: String(counts.scored),
              },
            ],
            scoreSeries: seriesByType.get(activityType) ?? [],
          },
        } satisfies StatisticsView,
      };
    });
    const activityStatistics: PilotStatistics = {
      status: activityStatsEntries.some(
        (entry) => entry.statistics.status === 'ready',
      )
        ? 'ready'
        : 'unavailable',
      activities: activityStatsEntries,
    };

    const dailyTrendRows = await tx.execute<{
      day: string;
      total_sessions: number | string;
      conversation_sessions: number | string;
      activity_sessions: number | string;
      vocab_focus_sessions: number | string;
      completed_interactions: number | string;
      total_days: number | string;
    }>(sql`
      SELECT to_char((ps.created_at AT TIME ZONE 'UTC')::date, 'YYYY-MM-DD') AS day,
             count(*)::int AS total_sessions,
             count(*) FILTER (WHERE ps.activity_type = 'conversation')::int AS conversation_sessions,
             count(*) FILTER (WHERE ps.activity_type = 'activity')::int AS activity_sessions,
             count(*) FILTER (WHERE ps.activity_type = 'vocab_focus')::int AS vocab_focus_sessions,
             count(*) FILTER (
               WHERE ps.interaction_status = 'finished'
                 AND ps.end_reason IS NOT NULL
                 AND ps.end_reason NOT IN ('cancelled', 'technical_failure', 'inactivity')
             )::int AS completed_interactions,
             count(*) OVER ()::int AS total_days
        FROM app.practice_sessions ps
        WHERE 1 = 1
          AND ${eligibleSessionSql}
        ${periodSql}
      GROUP BY (ps.created_at AT TIME ZONE 'UTC')::date
      ORDER BY day DESC
      LIMIT ${DASHBOARD_TREND_LIMIT}
    `);

    const dailyActivityTrend = [...dailyTrendRows].reverse().map((row) => ({
      date: String(row.day),
      totalSessions: String(Number(row.total_sessions)),
      conversationSessions: String(Number(row.conversation_sessions)),
      activitySessions: String(Number(row.activity_sessions)),
      vocabFocusSessions: String(Number(row.vocab_focus_sessions)),
      completedInteractions: String(Number(row.completed_interactions)),
    }));

    const cefrRows = await tx.execute<{
      cefr_level: string;
      total_count: number | string;
      conversation_count: number | string;
      activity_count: number | string;
      vocab_focus_count: number | string;
    }>(sql`
      SELECT ar.cefr_level,
             count(*)::int AS total_count,
             count(*) FILTER (WHERE ps.activity_type = 'conversation')::int AS conversation_count,
             count(*) FILTER (WHERE ps.activity_type = 'activity')::int AS activity_count,
             count(*) FILTER (WHERE ps.activity_type = 'vocab_focus')::int AS vocab_focus_count
        FROM app.practice_sessions ps
        JOIN app.assessment_results ar ON ar.session_id = ps.id
        WHERE ar.status = 'completed'
          AND ar.cefr_level IS NOT NULL
          AND ${eligibleSessionSql}
          ${periodSql}
      GROUP BY ar.cefr_level
    `);
    const cefrMap = new Map(cefrRows.map((row) => [row.cefr_level, row]));
    const cefrDistribution = CEFR_ORDER.flatMap((level) => {
      const row = cefrMap.get(level);
      if (!row || Number(row.total_count) === 0) return [];
      return [
        {
          cefrLevel: level,
          totalCount: String(Number(row.total_count)),
          conversationCount: String(Number(row.conversation_count)),
          activityCount: String(Number(row.activity_count)),
          vocabFocusCount: String(Number(row.vocab_focus_count)),
        },
      ];
    });

    const [workspaceRow] = await tx.execute<{
      active_students: number | string;
      inactive_students: number | string;
      active_lecturers: number | string;
      pending_invitations: number | string;
      published_units: number | string;
      draft_units: number | string;
      published_scenarios: number | string;
      draft_scenarios: number | string;
      active_banners: number | string;
      total_banners: number | string;
    }>(sql`
      SELECT
        (SELECT count(*)::int FROM app.user_profiles WHERE role = 'student' AND status = 'active') AS active_students,
        (SELECT count(*)::int FROM app.user_profiles WHERE role = 'student' AND status = 'inactive') AS inactive_students,
        (SELECT count(*)::int FROM app.user_profiles WHERE role = 'lecturer' AND status = 'active') AS active_lecturers,
        (SELECT count(*)::int FROM app.lecturer_invitations WHERE pending_slot = true AND expires_at > now()) AS pending_invitations,
        (SELECT count(*)::int FROM app.learning_units WHERE published_version_id IS NOT NULL) AS published_units,
        (SELECT count(*)::int FROM app.learning_units WHERE published_version_id IS NULL) AS draft_units,
        (SELECT count(*)::int FROM app.scenarios WHERE published_version_id IS NOT NULL) AS published_scenarios,
        (SELECT count(*)::int FROM app.scenarios WHERE published_version_id IS NULL) AS draft_scenarios,
        (SELECT count(*)::int FROM app.banners WHERE is_active = true) AS active_banners,
        (SELECT count(*)::int FROM app.banners) AS total_banners
    `);

    const summaryStatusCounts = buildStatusCounts(
      groupedRows.map((row) => ({
        interaction_status: row.interaction_status,
        assessment_status: row.assessment_status,
        count: row.count,
      })),
    );

    const totalTrendDays = Number(dailyTrendRows[0]?.total_days ?? 0);

    return {
      calculatedAt,
      reportingPeriod: {
        from: period.from ? period.from.toISOString() : null,
        to: period.to ? period.to.toISOString() : null,
        timezone: 'UTC' as const,
      },
      summary: {
        calculatedAt,
        participantCount: String(Number(summaryRow?.participant_count ?? 0)),
        totalSessions: String(Number(summaryRow?.total_sessions ?? 0)),
        completedInteractionCount: String(
          Number(summaryRow?.completed_interaction_count ?? 0),
        ),
        scoredSessionCount: String(
          Number(summaryRow?.scored_session_count ?? 0),
        ),
        statusCounts: summaryStatusCounts,
        activityBreakdown,
      },
      activityStatistics,
      unitStatistics,
      studentStatistics: studentRows.map((row) => ({
        studentSlug: row.student_slug,
        studentLabel: row.student_label,
        sessionCount: String(Number(row.session_count)),
        completedInteractionCount: String(
          Number(row.completed_interaction_count),
        ),
        conversationSessions: String(Number(row.conversation_sessions)),
        activitySessions: String(Number(row.activity_sessions)),
        vocabFocusSessions: String(Number(row.vocab_focus_sessions)),
        nonScoredSessions: String(Number(row.non_scored_sessions)),
        lastActivityAt:
          row.last_activity_at instanceof Date
            ? row.last_activity_at.toISOString()
            : new Date(row.last_activity_at).toISOString(),
      })),
      recentActivities,
      dailyActivityTrend,
      cefrDistribution,
      workspaceSummary: {
        activeStudents: String(Number(workspaceRow?.active_students ?? 0)),
        inactiveStudents: String(Number(workspaceRow?.inactive_students ?? 0)),
        activeLecturers: String(Number(workspaceRow?.active_lecturers ?? 0)),
        pendingInvitations: String(
          Number(workspaceRow?.pending_invitations ?? 0),
        ),
        publishedUnits: String(Number(workspaceRow?.published_units ?? 0)),
        draftUnits: String(Number(workspaceRow?.draft_units ?? 0)),
        publishedScenarios: String(
          Number(workspaceRow?.published_scenarios ?? 0),
        ),
        draftScenarios: String(Number(workspaceRow?.draft_scenarios ?? 0)),
        activeBanners: String(Number(workspaceRow?.active_banners ?? 0)),
        totalBanners: String(Number(workspaceRow?.total_banners ?? 0)),
      },
      tableLimits: {
        unitStatistics: {
          returnedCount: String(unitStatistics.length),
          totalCount: String(Number(unitTotalRow?.total_units ?? 0)),
          truncated:
            Number(unitTotalRow?.total_units ?? 0) > unitStatistics.length,
        },
        studentStatistics: {
          returnedCount: String(studentRows.length),
          totalCount: String(Number(summaryRow?.participant_count ?? 0)),
          truncated:
            Number(summaryRow?.participant_count ?? 0) > studentRows.length,
        },
        dailyActivityTrend: {
          returnedCount: String(dailyActivityTrend.length),
          totalCount: String(totalTrendDays),
          truncated: totalTrendDays > dailyActivityTrend.length,
        },
      },
    };
  });

  return { ok: true, dashboard: lecturerDashboardSchema.parse(dashboard) };
}
