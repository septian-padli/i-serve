import { SQL } from 'bun';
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
const rootArg = process.argv[3];
const dbName = `${R05_DATABASE_NAMES[label].replace(/_test$/, '')}_scale1000_test`;
const targetRoot = rootArg ? path.resolve(rootArg) : worktreeFor(label);
const REPS = 20;

interface StatsSnapshot {
  calls: number;
  execMs: number;
  rows: number;
  sharedHit: number;
  sharedRead: number;
  sharedDirtied: number;
  sharedWritten: number;
  tempRead: number;
  tempWritten: number;
}

let adminSql: SQL | null = null;
async function snapshot(): Promise<StatsSnapshot> {
  adminSql ??= new SQL(r05DatabaseUrl('postgres'), { max: 1 });
  const rows = (await adminSql`
    SELECT COALESCE(SUM(s.calls), 0)::bigint AS calls,
           COALESCE(SUM(s.total_exec_time), 0)::double precision AS exec_ms,
           COALESCE(SUM(s.rows), 0)::bigint AS rows,
           COALESCE(SUM(s.shared_blks_hit), 0)::bigint AS shared_hit,
           COALESCE(SUM(s.shared_blks_read), 0)::bigint AS shared_read,
           COALESCE(SUM(s.shared_blks_dirtied), 0)::bigint AS shared_dirtied,
           COALESCE(SUM(s.shared_blks_written), 0)::bigint AS shared_written,
           COALESCE(SUM(s.temp_blks_read), 0)::bigint AS temp_read,
           COALESCE(SUM(s.temp_blks_written), 0)::bigint AS temp_written
      FROM pg_stat_statements s
     WHERE s.dbid = (SELECT oid FROM pg_database WHERE datname = ${dbName})
  `) as Array<Record<string, string | number>>;
  const row = rows[0] ?? {};
  return {
    calls: Number(row.calls ?? 0),
    execMs: Number(row.exec_ms ?? 0),
    rows: Number(row.rows ?? 0),
    sharedHit: Number(row.shared_hit ?? 0),
    sharedRead: Number(row.shared_read ?? 0),
    sharedDirtied: Number(row.shared_dirtied ?? 0),
    sharedWritten: Number(row.shared_written ?? 0),
    tempRead: Number(row.temp_read ?? 0),
    tempWritten: Number(row.temp_written ?? 0),
  };
}

function delta(after: StatsSnapshot, before: StatsSnapshot): StatsSnapshot {
  return {
    calls: after.calls - before.calls,
    execMs: after.execMs - before.execMs,
    rows: after.rows - before.rows,
    sharedHit: after.sharedHit - before.sharedHit,
    sharedRead: after.sharedRead - before.sharedRead,
    sharedDirtied: after.sharedDirtied - before.sharedDirtied,
    sharedWritten: after.sharedWritten - before.sharedWritten,
    tempRead: after.tempRead - before.tempRead,
    tempWritten: after.tempWritten - before.tempWritten,
  };
}

function round(value: number, digits = 3): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

interface SemanticTableDigest {
  rows: number;
  digest: string;
}

const STATISTICS_TABLES = [
  'student_statistics',
  'student_unit_statistics',
  'student_activity_statistics',
  'unit_statistics',
  'scenario_statistics',
  'activity_statistics',
] as const;

async function semanticChecksum(
  sqlClient: SQL,
): Promise<Record<string, SemanticTableDigest>> {
  const result: Record<string, SemanticTableDigest> = {};
  for (const table of STATISTICS_TABLES) {
    const rows = (await sqlClient.unsafe(`
      SELECT count(*)::int AS rows,
             coalesce(md5(string_agg(row_json::text, '|' ORDER BY row_json::text)), 'empty') AS digest
        FROM (
          SELECT to_jsonb(t) - 'id' - 'calculated_at' AS row_json
            FROM app.${table} t
        ) s
    `)) as Array<{ rows: number; digest: string }>;
    result[table] = {
      rows: Number(rows[0]?.rows ?? 0),
      digest: String(rows[0]?.digest ?? 'empty'),
    };
  }
  return result;
}

const lookupSql = new SQL(r05DatabaseUrl(dbName), { max: 1 });
try {
  const targetRows = (await lookupSql`
    SELECT ps.id AS session_id,
           ps.student_id AS student_id,
           luv.unit_id AS unit_id,
           sv.scenario_id AS scenario_id,
           ps.activity_type AS activity_type
      FROM app.practice_sessions ps
      JOIN app.learning_unit_versions luv ON luv.id = ps.unit_version_id
      JOIN app.scenario_versions sv ON sv.id = ps.scenario_version_id
      JOIN app.assessment_results ar ON ar.session_id = ps.id
     WHERE ps.slug LIKE 'ses-s1000-%'
       AND ar.status = 'completed'
     ORDER BY ps.created_at DESC
     LIMIT 1
  `) as Array<{
    session_id: string;
    student_id: string;
    unit_id: string;
    scenario_id: string;
    activity_type: string;
  }>;
  const targetRow = targetRows[0];
  if (!targetRow)
    throw new Error('No seeded scale1000 completed session found');
  const target = targetRow.session_id;
  process.env.DATABASE_URL = r05DatabaseUrl(dbName);
  // Runtime-selected: benchmark loads before/after snapshot worktrees in turn.
  const modulePath = path.join(
    targetRoot,
    'src/features/statistics/statistics-service.ts',
  );
  const statisticsService = (await import(modulePath)) as {
    recomputeStatisticsForSession: (
      db: unknown,
      sessionId: string,
    ) => Promise<boolean>;
  };
  // Runtime-selected: benchmark loads the snapshot worktree's database module.
  const { getAuthDb } = (await import(
    path.join(targetRoot, 'src/infrastructure/auth/database.ts')
  )) as { getAuthDb: () => unknown };
  const db = getAuthDb();

  // Warm one call so process-level caches and connections settle.
  const warm = await statisticsService.recomputeStatisticsForSession(
    db,
    target,
  );
  if (!warm) throw new Error('recomputeStatisticsForSession returned false');
  const semanticBefore = await semanticChecksum(lookupSql);

  adminSql ??= new SQL(r05DatabaseUrl('postgres'), { max: 1 });
  await adminSql`SELECT pg_stat_statements_reset()`;
  const before = await snapshot();
  const started = performance.now();
  for (let i = 0; i < REPS; i += 1) {
    const ok = await statisticsService.recomputeStatisticsForSession(
      db,
      target,
    );
    if (!ok) throw new Error(`recompute call ${i} returned false`);
  }
  const elapsedMs = performance.now() - started;
  const after = await snapshot();
  const semanticAfter = await semanticChecksum(lookupSql);
  if (JSON.stringify(semanticBefore) !== JSON.stringify(semanticAfter)) {
    throw new Error('Recompute changed persisted semantic statistics output');
  }
  const stats = delta(after, before);
  const result = {
    label,
    database: dbName,
    targetRoot,
    reps: REPS,
    elapsedMs: round(elapsedMs),
    meanMs: round(elapsedMs / REPS),
    checksumTarget: target,
    sqlPerRecompute: {
      calls: round(stats.calls / REPS, 2),
      execMs: round(stats.execMs / REPS, 3),
      rows: round(stats.rows / REPS, 2),
      sharedBlocks: round((stats.sharedHit + stats.sharedRead) / REPS, 2),
      sharedDirtied: round(stats.sharedDirtied / REPS, 2),
      sharedWritten: round(stats.sharedWritten / REPS, 2),
      tempBlocks: round((stats.tempRead + stats.tempWritten) / REPS, 2),
    },
    totals: stats,
    semanticChecksum: semanticAfter,
    generatedAt: new Date().toISOString(),
  };
  writeJson(`${R05_EVIDENCE_DEFAULT}/recompute-${label}.json`, result);
  console.log(JSON.stringify(result));
} finally {
  await lookupSql.close({ timeout: 1 });
  await adminSql?.close({ timeout: 1 }).catch(() => undefined);
}
