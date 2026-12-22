import { createHash } from 'node:crypto';
import { SQL } from 'bun';
import {
  R05_BASE_PORT,
  R05_DATABASE_NAMES,
  R05_STUDENT_A,
  R05_LECTURER,
  R05_EVIDENCE_DEFAULT,
  ensureDir,
  r05DatabaseUrl,
  writeJson,
  type R05Label,
} from './lib';
import { startProductionServer, stopServer } from './server-process';

const label = (process.argv[2] as R05Label | undefined) ?? 'before';
const sizes = (
  process.argv[3] ? process.argv[3]!.split(',').map(Number) : [6, 100, 1000]
) as number[];
const baseName = R05_DATABASE_NAMES[label].replace(/_test$/, '');
const dbNameFor = (size: number) => `${baseName}_scale${size}_test`;
const REPS = 20;
const CONCURRENCY = 4;
const CONCURRENT_REPS = 20;

interface Cookie {
  name: string;
  value: string;
}

interface FlowSpec {
  id: string;
  role: 'student' | 'lecturer';
  path: string;
  reps?: number;
}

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

function percentile(values: readonly number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(
    sorted.length - 1,
    Math.max(0, Math.ceil((p / 100) * sorted.length) - 1),
  );
  return sorted[index]!;
}

function round(value: number, digits = 3): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function normalizeValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(normalizeValue);
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, inner] of Object.entries(
      value as Record<string, unknown>,
    )) {
      if (
        key === 'calculatedAt' ||
        key === 'generatedAt' ||
        key === 'serverTime' ||
        key === 'now'
      ) {
        continue;
      }
      out[key] = normalizeValue(inner);
    }
    return out;
  }
  return value;
}

function responseDigest(contentType: string, text: string): string {
  if (contentType.includes('application/json')) {
    try {
      const canonical = JSON.stringify(normalizeValue(JSON.parse(text)));
      return createHash('sha256').update(canonical).digest('hex');
    } catch {
      return createHash('sha256').update(text).digest('hex');
    }
  }
  return createHash('sha256').update(text).digest('hex');
}

async function signIn(
  baseUrl: string,
  email: string,
  password: string,
): Promise<Cookie[]> {
  const response = await fetch(`${baseUrl}/api/auth/sign-in/email`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: baseUrl },
    body: JSON.stringify({ email, password }),
  });
  if (!response.ok) {
    throw new Error(`Sign-in failed for ${email}: ${response.status}`);
  }
  return response.headers.getSetCookie().map((raw) => {
    const pair = raw.split(';')[0] ?? '';
    const eq = pair.indexOf('=');
    return { name: pair.slice(0, eq), value: pair.slice(eq + 1) };
  });
}

function cookieHeader(cookies: readonly Cookie[]): string {
  return cookies.map((c) => `${c.name}=${c.value}`).join('; ');
}

let statsSql: SQL | null = null;
async function snapshotStats(dbName: string): Promise<StatsSnapshot> {
  statsSql ??= new SQL(r05DatabaseUrl('postgres'), { max: 1 });
  const rows = (await statsSql`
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

async function resetStats(): Promise<void> {
  statsSql ??= new SQL(r05DatabaseUrl('postgres'), { max: 1 });
  await statsSql`SELECT pg_stat_statements_reset()`;
}

interface DbMeta {
  unitSlug: string;
  studentSlug: string;
  resultSlug: string;
}

async function readMeta(dbName: string, size: number): Promise<DbMeta> {
  const sql = new SQL(r05DatabaseUrl(dbName), { max: 1 });
  try {
    const unitRows = (
      size === 6
        ? await sql`
          SELECT slug FROM app.learning_units
           WHERE published_version_id IS NOT NULL
           ORDER BY slug LIMIT 1
        `
        : await sql`
          SELECT slug FROM app.learning_units
           WHERE slug = ${`scale-${size}-0001`}
           LIMIT 1
        `
    ) as { slug: string }[];
    const studentRows = (await sql`
      SELECT p.id AS id, p.slug AS slug
        FROM app.users u
        JOIN app.user_profiles p ON p.auth_user_id = u.id
       WHERE u.email = ${R05_STUDENT_A.email}
       LIMIT 1
    `) as { id: string; slug: string }[];
    const student = studentRows[0];
    if (!student) throw new Error('QA student A missing');
    const resultRows = (await sql`
      SELECT slug FROM app.practice_sessions
       WHERE student_id = ${student.id}::uuid
       ORDER BY created_at DESC
       LIMIT 1
    `) as { slug: string }[];
    const scaleStudentRows = (await sql`
      SELECT slug FROM app.user_profiles
       WHERE slug LIKE ${`usr-scale-${size}-%`}
       ORDER BY slug
       LIMIT 1
    `) as { slug: string }[];
    const studentSlug = scaleStudentRows[0]?.slug ?? student.slug;
    return {
      unitSlug: unitRows[0]?.slug ?? 'missing-unit',
      studentSlug,
      resultSlug: resultRows[0]?.slug ?? 'missing-session',
    };
  } finally {
    await sql.close({ timeout: 1 });
  }
}

async function runFlow(
  baseUrl: string,
  cookies: readonly Cookie[],
  flow: FlowSpec,
): Promise<Record<string, unknown>> {
  const url = new URL(flow.path, baseUrl).toString();
  const headers = { cookie: cookieHeader(cookies) };
  const reps = flow.reps ?? REPS;
  let digest = '';
  let status = 0;
  let failures = 0;
  const latencies: number[] = [];
  for (let i = 0; i < 3; i += 1) {
    const warm = await fetch(url, { headers });
    if (!warm.ok) failures += 1;
    await warm.arrayBuffer();
  }
  await resetStats();
  const beforeStats = await snapshotStats(dbNameGlobal);
  for (let i = 0; i < reps; i += 1) {
    const start = performance.now();
    const response = await fetch(url, { headers });
    const text = await response.text();
    latencies.push(performance.now() - start);
    if (!response.ok) failures += 1;
    status = response.status;
    digest = responseDigest(response.headers.get('content-type') ?? '', text);
  }
  const afterStats = await snapshotStats(dbNameGlobal);
  const stats = delta(afterStats, beforeStats);
  const totalLatency = latencies.reduce((sum, v) => sum + v, 0);

  await resetStats();
  const concBefore = await snapshotStats(dbNameGlobal);
  const concStart = performance.now();
  const perWorker = Math.ceil(CONCURRENT_REPS / CONCURRENCY);
  const workerLatencies: number[] = [];
  let concFailures = 0;
  await Promise.all(
    Array.from({ length: CONCURRENCY }, async () => {
      for (let i = 0; i < perWorker; i += 1) {
        const start = performance.now();
        const response = await fetch(url, { headers });
        await response.arrayBuffer();
        workerLatencies.push(performance.now() - start);
        if (!response.ok) concFailures += 1;
      }
    }),
  );
  const concElapsedMs = performance.now() - concStart;
  const concAfter = await snapshotStats(dbNameGlobal);
  const concStats = delta(concAfter, concBefore);

  return {
    id: flow.id,
    path: flow.path.replace(/usr-scale-\d+-\d+/g, 'usr-scale-*'),
    reps,
    status,
    failures,
    checksum: digest,
    latencyMs: {
      p50: round(percentile(latencies, 50)),
      p95: round(percentile(latencies, 95)),
      mean: round(totalLatency / latencies.length),
      min: round(Math.min(...latencies)),
      max: round(Math.max(...latencies)),
    },
    sqlPerOp: {
      calls: round(stats.calls / reps, 2),
      execMs: round(stats.execMs / reps, 3),
      rows: round(stats.rows / reps, 2),
      sharedBlocks: round((stats.sharedHit + stats.sharedRead) / reps, 2),
      sharedDirtied: round(stats.sharedDirtied / reps, 2),
      sharedWritten: round(stats.sharedWritten / reps, 2),
      tempBlocks: round((stats.tempRead + stats.tempWritten) / reps, 2),
    },
    concurrency: {
      workers: CONCURRENCY,
      requests: perWorker * CONCURRENCY,
      elapsedMs: round(concElapsedMs),
      throughputRps: round((perWorker * CONCURRENCY * 1000) / concElapsedMs, 2),
      p95Ms: round(percentile(workerLatencies, 95)),
      failures: concFailures,
      sqlCallsPerOp: round(concStats.calls / (perWorker * CONCURRENCY), 2),
    },
  };
}

let dbNameGlobal = '';
const evidenceDir = R05_EVIDENCE_DEFAULT;
ensureDir(evidenceDir);
const servers = new Map<string, { stop: () => Promise<void> }>();
const reports: Array<Record<string, unknown>> = [];

try {
  for (const size of sizes) {
    const dbName = dbNameFor(size);
    dbNameGlobal = dbName;
    const meta = await readMeta(dbName, size);
    const started = await startProductionServer(label, R05_BASE_PORT, dbName);
    servers.set(dbName, { stop: () => stopServer(started) });
    const baseUrl = started.baseUrl;
    const cookies = {
      student: await signIn(
        baseUrl,
        R05_STUDENT_A.email,
        R05_STUDENT_A.password,
      ),
      lecturer: await signIn(
        baseUrl,
        R05_LECTURER.email,
        R05_LECTURER.password,
      ),
    };
    const flows: FlowSpec[] = [
      {
        id: 'lecturer_dashboard',
        role: 'lecturer',
        path: '/api/v1/statistics/dashboard',
      },
      {
        id: 'lecturer_results_page',
        role: 'lecturer',
        path: '/api/v1/results?page=1&pageSize=20&sort=createdAt&direction=desc',
      },
      {
        id: 'lecturer_results_deep',
        role: 'lecturer',
        path: '/api/v1/results?page=10&pageSize=20&sort=createdAt&direction=desc',
      },
      {
        id: 'lecturer_results_filtered',
        role: 'lecturer',
        path:
          '/api/v1/results?page=1&pageSize=20&sort=createdAt&direction=desc&studentSlug=' +
          meta.studentSlug,
      },
      {
        id: 'lecturer_results_empty_deep',
        role: 'lecturer',
        path:
          '/api/v1/results?page=10&pageSize=20&sort=createdAt&direction=desc&studentSlug=' +
          meta.studentSlug,
      },
      {
        id: 'lecturer_results_export',
        role: 'lecturer',
        path: '/api/v1/results/export?sort=createdAt&direction=desc',
        reps: 5,
      },
      {
        id: 'lecturer_unit_management',
        role: 'lecturer',
        path: '/api/v1/units?page=1&pageSize=20&sort=updatedAt&direction=desc&include=summary',
      },
      {
        id: 'lecturer_unit_statistics',
        role: 'lecturer',
        path: `/api/v1/statistics/units/${encodeURIComponent(meta.unitSlug)}`,
      },
      {
        id: 'lecturer_result_detail',
        role: 'lecturer',
        path: `/api/v1/results/${encodeURIComponent(meta.resultSlug)}`,
      },
      {
        id: 'student_dashboard',
        role: 'student',
        path: '/api/v1/me/dashboard',
      },
      {
        id: 'student_history',
        role: 'student',
        path: '/api/v1/sessions?limit=20',
      },
      {
        id: 'student_statistics',
        role: 'student',
        path: '/api/v1/me/statistics',
      },
    ];
    const results: Array<Record<string, unknown>> = [];
    for (const flow of flows) {
      const result = await runFlow(baseUrl, cookies[flow.role], flow);
      results.push(result);
      console.log(
        `[${label}] scale=${size} ${flow.id} p50=${(result.latencyMs as { p50: number }).p50}ms calls=${(result.sqlPerOp as { calls: number }).calls} status=${result.status}`,
      );
    }
    reports.push({
      label,
      size,
      database: dbName,
      baseUrl,
      generatedAt: new Date().toISOString(),
      flows: results,
    });
    await stopServer(started);
    servers.delete(dbName);
  }
  writeJson(`${evidenceDir}/db-flow-${label}.json`, {
    label,
    sizes,
    reps: REPS,
    concurrency: CONCURRENCY,
    concurrentReps: CONCURRENT_REPS,
    runs: reports,
  });
} finally {
  for (const server of servers.values()) {
    await server.stop().catch(() => undefined);
  }
  await (statsSql as SQL | null)?.close({ timeout: 1 }).catch(() => undefined);
}
