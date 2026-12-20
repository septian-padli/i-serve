import { SQL } from 'bun';
import { sql as drizzleSql } from 'drizzle-orm';
import {
  createDatabaseClient,
  type AppDatabase,
} from '../../../src/infrastructure/database/client';
import {
  buildPublishedUnitCardQuery,
  buildPublishedUnitSummaryQuery,
} from '../../../src/features/learning-content/student-catalog';
import {
  normalizeStudentCatalogQuery,
  type StudentCatalogQuery,
} from '../../../src/features/learning-content/catalog-query';
import {
  ensureDir,
  R02_EVIDENCE_DEFAULT,
  r02DatabaseUrl,
  readJson,
  writeJson,
} from './lib';

interface PlanContext {
  readonly id: string;
  readonly page: number;
  readonly pageSize: number;
  readonly sort: 'title' | 'slug';
  readonly direction: 'asc' | 'desc';
  readonly search: string;
  readonly description: string;
}

const DATASETS = [
  {
    size: 6,
    database: 'iserve_e2e_r02_before_test',
    searchTerm: 'benchmark',
    deepPage: 2,
    metadata: 'fixture-manifest-before.json',
  },
  {
    size: 100,
    database: 'iserve_e2e_r02_scale100_test',
    searchTerm: 'shared title a',
    deepPage: 10,
    metadata: 'scale-fixture-100.json',
  },
  {
    size: 1000,
    database: 'iserve_e2e_r02_scale1000_test',
    searchTerm: 'shared title a',
    deepPage: 100,
    metadata: 'scale-fixture-1000.json',
  },
] as const;

function contextsFor(dataset: (typeof DATASETS)[number]): PlanContext[] {
  return [
    {
      id: 'default',
      page: 1,
      pageSize: 6,
      sort: 'title',
      direction: 'asc',
      search: '',
      description: 'first page, default title asc, six cards',
    },
    {
      id: 'search',
      page: 1,
      pageSize: 6,
      sort: 'title',
      direction: 'asc',
      search: dataset.searchTerm,
      description: `literal substring search "${dataset.searchTerm}"`,
    },
    {
      id: 'deep_page',
      page: dataset.deepPage,
      pageSize: 6,
      sort: 'title',
      direction: 'desc',
      search: '',
      description: `deep page ${dataset.deepPage}, title desc`,
    },
    {
      id: 'empty',
      page: 1,
      pageSize: 6,
      sort: 'title',
      direction: 'asc',
      search: 'no-such-r02-search-result-zzzz',
      description: 'empty search result set',
    },
  ];
}

interface PlanSummary {
  planningMs: number | null;
  executionMs: number | null;
  planRows: number | null;
  actualRows: number | null;
  loops: number | null;
  sharedHitBlocks: number | null;
  sharedReadBlocks: number | null;
  tempReadBlocks: number | null;
  tempWrittenBlocks: number | null;
  nodeSummary: Array<{
    nodeType: string;
    relationName: string | null;
    indexName: string | null;
    actualRows: number | null;
    loops: number | null;
    sharedHitBlocks: number | null;
    sharedReadBlocks: number | null;
  }>;
}

function summarizePlan(raw: unknown): PlanSummary {
  const parsed = Array.isArray(raw) ? raw : [];
  const root = parsed[0] as
    | {
        Planning?: number;
        'Execution Time'?: number;
        Plan?: Record<string, unknown>;
      }
    | undefined;
  const nodes: PlanSummary['nodeSummary'] = [];
  function walk(node: Record<string, unknown> | undefined) {
    if (!node) return;
    const nodeType = typeof node['Node Type'] === 'string' ? node['Node Type'] : '';
    if (
      [
        'Seq Scan',
        'Index Scan',
        'Index Only Scan',
        'Bitmap Heap Scan',
        'Nested Loop',
        'Hash Join',
        'Merge Join',
        'Sort',
        'Limit',
        'Aggregate',
        'Memoize',
      ].includes(nodeType)
    ) {
      nodes.push({
        nodeType,
        relationName:
          typeof node['Relation Name'] === 'string'
            ? node['Relation Name']
            : null,
        indexName:
          typeof node['Index Name'] === 'string' ? node['Index Name'] : null,
        actualRows:
          typeof node['Actual Rows'] === 'number' ? node['Actual Rows'] : null,
        loops: typeof node['Actual Loops'] === 'number' ? node['Actual Loops'] : null,
        sharedHitBlocks:
          typeof node['Shared Hit Blocks'] === 'number'
            ? node['Shared Hit Blocks']
            : null,
        sharedReadBlocks:
          typeof node['Shared Read Blocks'] === 'number'
            ? node['Shared Read Blocks']
            : null,
      });
    }
    const children = Array.isArray(node['Plans']) ? node['Plans'] : [];
    for (const child of children) walk(child as Record<string, unknown>);
  }
  walk(root?.Plan);
  const plan = root?.Plan;
  const num = (value: unknown) => (typeof value === 'number' ? value : null);
  return {
    planningMs: plan ? num(root?.Planning) : null,
    executionMs: num(root?.['Execution Time']),
    planRows: plan ? num(plan['Plan Rows']) : null,
    actualRows: plan ? num(plan['Actual Rows']) : null,
    loops: plan ? num(plan['Actual Loops']) : null,
    sharedHitBlocks: plan ? num(plan['Shared Hit Blocks']) : null,
    sharedReadBlocks: plan ? num(plan['Shared Read Blocks']) : null,
    tempReadBlocks: plan ? num(plan['Temp Read Blocks']) : null,
    tempWrittenBlocks: plan ? num(plan['Temp Written Blocks']) : null,
    nodeSummary: nodes,
  };
}

async function explainCandidate(db: AppDatabase, query: StudentCatalogQuery) {
  const rows = await db.execute(
    drizzleSql`EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ${buildPublishedUnitCardQuery(query)}`,
  );
  const first = (rows[0] ?? {}) as Record<string, unknown>;
  return summarizePlan(first['QUERY PLAN'] ?? Object.values(first)[0]);
}

async function explainBaseline(client: SQL, query: StudentCatalogQuery) {
  // Baseline service loaded every published unit ordered in SQL, then loaded
  // availability for every published unit id, then searched/sorted/sliced in JS.
  const statement1 = await client.unsafe(
    'EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ' +
      `SELECT lu.id, lu.slug, luv.title, luv.summary
         FROM app.learning_units lu
         JOIN app.learning_unit_versions luv
           ON luv.id = lu.published_version_id
        WHERE lu.published_version_id IS NOT NULL
        ORDER BY luv.title ASC, lu.slug ASC`,
  );
  const root1 = summarizePlan(
    (statement1[0] as Record<string, unknown>)?.['QUERY PLAN'] ??
      Object.values(statement1[0] as Record<string, unknown>)[0],
  );
  const unitRows = (await client.unsafe(
    `SELECT lu.id
       FROM app.learning_units lu
      WHERE lu.published_version_id IS NOT NULL`,
  )) as Array<{ id: string }>;
  const ids = unitRows.map((row) => row.id);
  const statement2 = await client.unsafe(
    'EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ' +
      `SELECT s.unit_id
         FROM app.scenarios s
         JOIN app.activity_configurations ac ON ac.scenario_id = s.id
        WHERE s.unit_id = ANY($1::uuid[])
          AND s.published_version_id IS NOT NULL
          AND ac.enabled = TRUE
          AND ac.published_version_id IS NOT NULL`,
    [`{${ids.join(',')}}`],
  );
  const root2 = summarizePlan(
    (statement2[0] as Record<string, unknown>)?.['QUERY PLAN'] ??
      Object.values(statement2[0] as Record<string, unknown>)[0],
  );
  void query;
  return {
    statements: 2,
    planningMs: Number(
      ((root1.planningMs ?? 0) + (root2.planningMs ?? 0)).toFixed(3),
    ),
    executionMs: Number(
      ((root1.executionMs ?? 0) + (root2.executionMs ?? 0)).toFixed(3),
    ),
    planRows: Number((root1.planRows ?? 0) + (root2.planRows ?? 0)),
    actualRows: Number((root1.actualRows ?? 0) + (root2.actualRows ?? 0)),
    loops: Number((root1.loops ?? 0) + (root2.loops ?? 0)),
    sharedHitBlocks: Number(
      (root1.sharedHitBlocks ?? 0) + (root2.sharedHitBlocks ?? 0),
    ),
    sharedReadBlocks: Number(
      (root1.sharedReadBlocks ?? 0) + (root2.sharedReadBlocks ?? 0),
    ),
    tempReadBlocks: Number(
      (root1.tempReadBlocks ?? 0) + (root2.tempReadBlocks ?? 0),
    ),
    tempWrittenBlocks: Number(
      (root1.tempWrittenBlocks ?? 0) + (root2.tempWrittenBlocks ?? 0),
    ),
    statementsDetail: [root1, root2],
    note: 'app-side search/sort/pagination happens after these two SQL statements in baseline',
  };
}

ensureDir(R02_EVIDENCE_DEFAULT);
const report: Array<Record<string, unknown>> = [];
for (const dataset of DATASETS) {
  const url = r02DatabaseUrl(dataset.database);
  const dbClient = createDatabaseClient(url, { max: 1 });
  const sqlClient = new SQL(url, { max: 1 });
  try {
    let metadata: unknown = null;
    try {
      metadata = readJson(
        `${R02_EVIDENCE_DEFAULT}/${dataset.metadata}`,
      );
    } catch {
      metadata = null;
    }
    const plans = [];
    for (const context of contextsFor(dataset)) {
      const query = normalizeStudentCatalogQuery(context);
      const baseline = await explainBaseline(sqlClient, query);
      const candidate = await explainCandidate(dbClient.db, query);
      const summaryCandidate = {
        statements: 1,
        ...candidate,
      };
      plans.push({
        context,
        baseline,
        candidate: summaryCandidate,
        delta: {
          executionMs:
            (summaryCandidate.executionMs ?? 0) -
            (baseline.executionMs ?? 0),
          sharedBlocks:
            ((summaryCandidate.sharedHitBlocks ?? 0) +
              (summaryCandidate.sharedReadBlocks ?? 0)) -
            ((baseline.sharedHitBlocks ?? 0) +
              (baseline.sharedReadBlocks ?? 0)),
          statements: 1 - baseline.statements,
        },
      });
    }
    const entry = {
      size: dataset.size,
      database: dataset.database,
      metadata,
      plans,
    };
    report.push(entry);
    writeJson(
      `${R02_EVIDENCE_DEFAULT}/query-plans-${dataset.size}.json`,
      entry,
    );
    console.log(
      JSON.stringify({
        size: dataset.size,
        contexts: plans.map((plan) => ({
          id: (plan.context as PlanContext).id,
          baselineMs: (plan.baseline as { executionMs: number }).executionMs,
          candidateMs: (plan.candidate as { executionMs: number }).executionMs,
          baselineStatements: (plan.baseline as { statements: number })
            .statements,
          candidateStatements: (plan.candidate as { statements: number })
            .statements,
        })),
      }),
    );
  } finally {
    await dbClient.close();
    await sqlClient.close({ timeout: 1 });
  }
}
writeJson(`${R02_EVIDENCE_DEFAULT}/query-plans.json`, {
  generatedAt: new Date().toISOString(),
  method:
    'EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) on isolated PostgreSQL 18.3 test databases; baseline = two pre-R02 list statements (all published units + all unit availability ids), candidate = one page-scoped card statement; subsequent JS search/sort/slice in baseline not included in SQL time. Contexts run sequentially per isolated database.',
  datasets: report,
});
