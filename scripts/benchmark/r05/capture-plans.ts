import { SQL } from 'bun';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import {
  R05_DATABASE_NAMES,
  R05_EVIDENCE_DEFAULT,
  r05DatabaseUrl,
  worktreeFor,
  writeJson,
  type R05Label,
} from './lib';

const label = (process.argv[2] as R05Label | undefined) ?? 'before';
const dbName = `${R05_DATABASE_NAMES[label].replace(/_test$/, '')}_scale1000_test`;
const sql = new SQL(r05DatabaseUrl(dbName), { max: 1 });

interface PlanQuery {
  id: string;
  query: string;
}

function dashboardStatus(includeScored: boolean): string {
  return `
    EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)
    SELECT ps.activity_type,
           ps.interaction_status,
           ar.status AS assessment_status,
           ${includeScored ? "(ar.status = 'completed' AND ar.final_score IS NOT NULL) AS has_score," : ''}
           count(*)::int AS count
      FROM app.practice_sessions ps
      LEFT JOIN app.assessment_results ar ON ar.session_id = ps.id
     WHERE 1 = 1
     GROUP BY ps.activity_type, ps.interaction_status, ar.status
              ${includeScored ? ", (ar.status = 'completed' AND ar.final_score IS NOT NULL)" : ''}
  `;
}

function dashboardTrend(withWindow: boolean): string {
  return `
    EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)
    SELECT to_char((ps.created_at AT TIME ZONE 'UTC')::date, 'YYYY-MM-DD') AS day,
           count(*)::int AS total_sessions,
           count(*) FILTER (WHERE ps.activity_type = 'conversation')::int AS conversation_sessions,
           count(*) FILTER (WHERE ps.activity_type = 'activity')::int AS activity_sessions,
           count(*) FILTER (WHERE ps.activity_type = 'vocab_focus')::int AS vocab_focus_sessions,
           count(*) FILTER (
             WHERE ps.interaction_status = 'finished'
               AND ps.end_reason IS NOT NULL
               AND ps.end_reason NOT IN ('cancelled', 'technical_failure', 'inactivity')
           )::int AS completed_interactions
           ${withWindow ? ', count(*) OVER ()::int AS total_days' : ''}
      FROM app.practice_sessions ps
     WHERE 1 = 1
     GROUP BY (ps.created_at AT TIME ZONE 'UTC')::date
     ORDER BY day DESC
     LIMIT 30
  `;
}

function resultsPage(withWindow: boolean): string {
  return `
    EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)
    SELECT ps.slug,
           ps.activity_type,
           ps.interaction_status,
           ps.created_at,
           ps.updated_at,
           up.slug AS student_slug,
           u.name AS student_name,
           luv.unit_id,
           lu.slug AS unit_slug,
           luv.title AS unit_title,
           sv.scenario_id,
           sc.slug AS scenario_slug,
           sv.title AS scenario_title,
           ar.status AS assessment_status,
           ar.final_score
           ${withWindow ? ', count(*) OVER () AS total_count' : ''}
      FROM app.practice_sessions ps
      JOIN app.user_profiles up ON up.id = ps.student_id
      JOIN app.users u ON u.id = up.auth_user_id
      JOIN app.learning_unit_versions luv ON luv.id = ps.unit_version_id
      JOIN app.learning_units lu ON lu.id = luv.unit_id
      JOIN app.scenario_versions sv ON sv.id = ps.scenario_version_id
      JOIN app.scenarios sc ON sc.id = sv.scenario_id
      LEFT JOIN app.assessment_results ar ON ar.session_id = ps.id
     ORDER BY ps.created_at DESC, ps.id DESC
     LIMIT 20 OFFSET 180
  `;
}

function resultsCount(): string {
  return `
    EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)
    SELECT count(*)
      FROM app.practice_sessions ps
      JOIN app.user_profiles up ON up.id = ps.student_id
      JOIN app.users u ON u.id = up.auth_user_id
      JOIN app.learning_unit_versions luv ON luv.id = ps.unit_version_id
      JOIN app.learning_units lu ON lu.id = luv.unit_id
      JOIN app.scenario_versions sv ON sv.id = ps.scenario_version_id
      JOIN app.scenarios sc ON sc.id = sv.scenario_id
      LEFT JOIN app.assessment_results ar ON ar.session_id = ps.id
  `;
}

const queries: PlanQuery[] = [
  { id: 'dashboard_status_before', query: dashboardStatus(false) },
  { id: 'dashboard_status_after', query: dashboardStatus(true) },
  { id: 'dashboard_trend_before', query: dashboardTrend(false) },
  { id: 'dashboard_trend_after', query: dashboardTrend(true) },
  { id: 'results_page_before', query: resultsPage(false) },
  { id: 'results_page_after', query: resultsPage(true) },
  { id: 'results_count_before', query: resultsCount() },
];

function sanitizePlan(plan: unknown): unknown {
  if (Array.isArray(plan)) return plan.map(sanitizePlan);
  if (plan && typeof plan === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(
      plan as Record<string, unknown>,
    )) {
      if (key === 'Query Text') continue;
      out[key] = sanitizePlan(value);
    }
    return out;
  }
  return plan;
}

function summarize(raw: unknown): Record<string, unknown> {
  const outer = Array.isArray(raw) ? raw[0] : raw;
  const payload =
    outer && typeof outer === 'object' && 'Plan' in outer
      ? (outer as {
          Plan: Record<string, unknown>;
          'Planning Time'?: number;
          'Execution Time'?: number;
        })
      : null;
  if (!payload) return { raw };
  const top = payload.Plan as Record<string, unknown>;
  return {
    nodeType: top['Node Type'],
    planningTimeMs: payload['Planning Time'],
    executionTimeMs: payload['Execution Time'],
    planRows: top['Plan Rows'],
    actualRows: top['Actual Rows'],
    sharedHitBlocks: top['Shared Hit Blocks'],
    sharedReadBlocks: top['Shared Read Blocks'],
    tempReadBlocks: top['Temp Read Blocks'],
    tempWrittenBlocks: top['Temp Written Blocks'],
    root: sanitizePlan(top),
  };
}

function recomputeSourceBefore(target: { studentId: string }): string {
  if (!/^[0-9a-f-]{36}$/i.test(target.studentId)) {
    throw new Error('Unexpected target identifier format');
  }
  return `
    EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)
    SELECT ps.activity_type,
           ps.interaction_status,
           ar.status AS assessment_status,
           ar.final_score,
           rv.rubric_key,
           rv.version_no,
           rv.formula_key,
           rv.score_min,
           rv.score_max,
           rv.activity_type AS rubric_activity_type,
           ps.synthetic
      FROM app.practice_sessions ps
      JOIN app.learning_unit_versions luv ON luv.id = ps.unit_version_id
      JOIN app.scenario_versions sv ON sv.id = ps.scenario_version_id
      LEFT JOIN app.assessment_results ar ON ar.session_id = ps.id
      LEFT JOIN app.rubric_versions rv ON rv.id = ar.rubric_version_id
     WHERE ps.student_id = '${target.studentId}'::uuid
  `;
}
function recomputeGroupedExplain(target: {
  studentId: string;
  activityType: string;
  unitId: string;
  scenarioId: string;
}): string | null {
  if (label !== 'after') return null;
  const sourcePath = path.join(
    worktreeFor(label),
    'src/features/statistics/statistics-service.ts',
  );
  const text = readFileSync(sourcePath, 'utf8');
  const match = text.match(/WITH source AS MATERIALIZED \([\s\S]*?`\)\)/);
  if (!match) return null;
  const body = match[0].slice(0, -3);
  const uuid = /^[0-9a-f-]{36}$/i;
  if (
    !uuid.test(target.studentId) ||
    !uuid.test(target.unitId) ||
    !uuid.test(target.scenarioId)
  ) {
    throw new Error('Unexpected target identifier format');
  }
  const activityTypes = ['conversation', 'activity', 'vocab_focus'];
  if (!activityTypes.includes(target.activityType)) {
    throw new Error('Unexpected activity type');
  }
  return `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)\n${body
    .replaceAll('${target.studentId}', `'${target.studentId}'`)
    .replaceAll('${target.unitId}', `'${target.unitId}'`)
    .replaceAll('${target.scenarioId}', `'${target.scenarioId}'`)
    .replaceAll('${target.activityType}', `'${target.activityType}'`)}`;
}

try {
  const plans: Record<string, unknown> = {};
  for (const q of queries) {
    const rows = (await sql.unsafe(q.query)) as Array<{
      'QUERY PLAN': unknown;
    }>;
    plans[q.id] = summarize(rows[0]?.['QUERY PLAN']);
  }
  const targetRows = (await sql`
    SELECT ps.student_id,
           ps.activity_type,
           luv.unit_id,
           sv.scenario_id
      FROM app.practice_sessions ps
      JOIN app.learning_unit_versions luv ON luv.id = ps.unit_version_id
      JOIN app.scenario_versions sv ON sv.id = ps.scenario_version_id
      JOIN app.assessment_results ar ON ar.session_id = ps.id
     WHERE ar.status = 'completed'
     ORDER BY ps.created_at DESC
     LIMIT 1
  `) as Array<{
    student_id: string;
    activity_type: string;
    unit_id: string;
    scenario_id: string;
  }>;
  const target = targetRows[0];
  if (target) {
    if (label === 'before') {
      const rows = (await sql.unsafe(
        recomputeSourceBefore({ studentId: target.student_id }),
      )) as Array<{ 'QUERY PLAN': unknown }>;
      plans.recompute_source_before = summarize(rows[0]?.['QUERY PLAN']);
    }
    const explain = recomputeGroupedExplain({
      studentId: target.student_id,
      activityType: target.activity_type,
      unitId: target.unit_id,
      scenarioId: target.scenario_id,
    });
    if (explain) {
      const rows = (await sql.unsafe(explain)) as Array<{
        'QUERY PLAN': unknown;
      }>;
      plans.recompute_grouped_after = summarize(rows[0]?.['QUERY PLAN']);
    }
  } else if (label === 'after') {
    throw new Error('No completed target session for recompute plan capture');
  }
  writeJson(`${R05_EVIDENCE_DEFAULT}/plans-${label}.json`, {
    label,
    database: dbName,
    generatedAt: new Date().toISOString(),
    plans,
  });
  for (const [id, plan] of Object.entries(plans)) {
    const summary = plan as Record<string, unknown>;
    console.log(
      `[${label}] ${id} execution=${summary.executionTimeMs}ms blocks=${summary.sharedHitBlocks}/${summary.sharedReadBlocks}`,
    );
  }
  if (label === 'after' && !plans.recompute_grouped_after) {
    throw new Error('After plan capture must include recompute grouped query');
  }
} finally {
  await sql.close({ timeout: 1 });
}
