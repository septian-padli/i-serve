import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import {
  buildR04AggregateCohortMetadata,
  deriveR04CohortIdentity,
} from './cohort';
import {
  R04_EVIDENCE_DEFAULT,
  ensureDir,
  readJson,
  writeJson,
  type R04Label,
} from './lib';

function parseCsv(text: string): Array<Record<string, string>> {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index]!;
    if (inQuotes) {
      if (char === '"') {
        if (text[index + 1] === '"') {
          cell += '"';
          index += 1;
        } else {
          inQuotes = false;
        }
      } else {
        cell += char;
      }
      continue;
    }
    if (char === '"') {
      inQuotes = true;
    } else if (char === ',') {
      row.push(cell);
      cell = '';
    } else if (char === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else if (char !== '\r') {
      cell += char;
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  if (rows.length === 0) return [];
  const header = rows[0]!;
  return rows.slice(1).map((values) => {
    const record: Record<string, string> = {};
    for (let i = 0; i < header.length; i += 1) {
      record[header[i]!] = values[i] ?? '';
    }
    return record;
  });
}

function json<T>(value: string, fallback: T): T {
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

function percentile(sorted: number[], p: number): number | null {
  if (sorted.length === 0) return null;
  const index = Math.min(
    sorted.length - 1,
    Math.max(0, Math.ceil((p / 100) * sorted.length) - 1),
  );
  return Number(sorted[index]!.toFixed(2));
}

function stats(values: number[]): {
  n: number;
  min: number | null;
  p50: number | null;
  p95: number | null;
  max: number | null;
  mean: number | null;
  sum: number;
} {
  if (values.length === 0) {
    return {
      n: 0,
      min: null,
      p50: null,
      p95: null,
      max: null,
      mean: null,
      sum: 0,
    };
  }
  const sorted = [...values].sort((a, b) => a - b);
  const sum = values.reduce((total, value) => total + value, 0);
  return {
    n: values.length,
    min: Number(sorted[0]!.toFixed(2)),
    p50: percentile(sorted, 50),
    p95: percentile(sorted, 95),
    max: Number(sorted[sorted.length - 1]!.toFixed(2)),
    mean: Number((sum / values.length).toFixed(2)),
    sum: Number(sum.toFixed(2)),
  };
}

interface ObservationRow {
  snapshot: R04Label;
  suite: string;
  scenario: string;
  journey: string;
  role: string;
  condition: string;
  repetition: number;
  step: string;
  stepIndex: number;
  navType: string;
  status: string;
  error: string;
  contentReadyMs: number;
  settledMs: number;
  settleTimedOut: boolean;
  contentValid: boolean;
  counts: Record<string, number>;
  bytes: Record<string, number>;
  endpointCounts: Record<
    string,
    { count: number; bytes: number; errors: number; statuses: string[] }
  >;
  metrics: {
    totalRequests: number;
    totalBytes: number;
    missingBytes: number;
    errors: number;
    failed: number;
    cacheServed: number;
    cacheDisk: number;
    cacheMemory: number;
    authValidation: number;
    mutationRequests: number;
    prefetchRequests: number;
    beforeContentJson: number;
    afterContentJson: number;
    beforeContentBytes: number;
    afterContentBytes: number;
    external: number;
    sqlCalls: number;
    sqlMs: number;
    initialSqlCalls: number;
    initialSqlMs: number;
    backgroundSqlCalls: number;
    backgroundSqlMs: number;
  };
  warmGapMs: number | null;
  freshnessWindowMs: number | null;
  extra: Record<string, unknown> | null;
}

function loadObservations(label: R04Label, dir: string): ObservationRow[] {
  const text = readFileSync(
    path.join(dir, `raw-observations-${label}.csv`),
    'utf8',
  );
  return parseCsv(text).map((row) => ({
    snapshot: row.snapshot as R04Label,
    suite: row.suite!,
    scenario: row.scenario!,
    journey: row.journey!,
    role: row.role!,
    condition: row.condition!,
    repetition: Number(row.repetition),
    step: row.step!,
    stepIndex: Number(row.stepIndex),
    navType: row.navType!,
    status: row.status!,
    error: row.error!,
    contentReadyMs: Number(row.contentReadyMs),
    settledMs: Number(row.settledMs),
    settleTimedOut: row.settleTimedOut === 'true',
    contentValid: row.contentValid === 'true',
    counts: json<Record<string, number>>(row.countsJson!, {}),
    bytes: json<Record<string, number>>(row.bytesJson!, {}),
    endpointCounts: json<
      Record<
        string,
        { count: number; bytes: number; errors: number; statuses: string[] }
      >
    >(row.endpointCountsJson!, {}),
    metrics: {
      totalRequests: Number(row.totalRequests),
      totalBytes: Number(row.totalBytes),
      missingBytes: Number(row.missingBytes),
      errors: Number(row.errors),
      failed: Number(row.failed),
      cacheServed: Number(row.cacheServed),
      cacheDisk: Number(row.cacheDisk),
      cacheMemory: Number(row.cacheMemory),
      authValidation: Number(row.authValidation),
      mutationRequests: Number(row.mutationRequests),
      prefetchRequests: Number(row.prefetchRequests),
      beforeContentJson: Number(row.beforeContentJson),
      afterContentJson: Number(row.afterContentJson),
      beforeContentBytes: Number(row.beforeContentBytes),
      afterContentBytes: Number(row.afterContentBytes),
      external: Number(row.externalRequests),
      sqlCalls: Number(row.sqlCalls),
      sqlMs: Number(row.sqlMs),
      initialSqlCalls: Number(row.initialSqlCalls),
      initialSqlMs: Number(row.initialSqlMs),
      backgroundSqlCalls: Number(row.backgroundSqlCalls),
      backgroundSqlMs: Number(row.backgroundSqlMs),
    },
    warmGapMs: row.warmGapMs ? Number(row.warmGapMs) : null,
    freshnessWindowMs: row.freshnessWindowMs
      ? Number(row.freshnessWindowMs)
      : null,
    extra:
      row.extraJson && row.extraJson !== 'null'
        ? json<Record<string, unknown>>(row.extraJson, {})
        : null,
  }));
}

const CATEGORIES = [
  'json_data',
  'json_access',
  'json_auth',
  'json_polling',
  'json_prefetch',
  'rsc',
  'rsc_prefetch',
  'document',
  'media',
  'asset',
  'mutation',
  'other',
] as const;

function countCategory(row: ObservationRow, category: string): number {
  return row.counts[category] ?? 0;
}

function byteCategory(row: ObservationRow, category: string): number {
  return row.bytes[category] ?? 0;
}

function summarizeGroup(rows: ObservationRow[]): {
  observations: number;
  validObservations: number;
  failedObservations: number;
  contentReadyMs: ReturnType<typeof stats>;
  settledMs: ReturnType<typeof stats>;
  settleTimeouts: number;
  counts: Record<string, { total: number; mean: number }>;
  bytes: Record<string, { total: number; mean: number }>;
  totalRequests: { total: number; mean: number };
  totalBytes: { total: number; mean: number };
  sqlCalls: { total: number; mean: number };
  sqlMs: { total: number; mean: number };
  initialSqlCalls: { total: number; mean: number };
  initialSqlMs: { total: number; mean: number };
  backgroundSqlCalls: { total: number; mean: number };
  backgroundSqlMs: { total: number; mean: number };
  beforeContentJson: { total: number; mean: number };
  afterContentJson: { total: number; mean: number };
  cacheServed: { total: number; mean: number };
  cacheDisk: { total: number; mean: number };
  cacheMemory: { total: number; mean: number };
  authValidation: { total: number; mean: number };
  mutationRequests: { total: number; mean: number };
  prefetchRequests: { total: number; mean: number };
  errors: { total: number; mean: number };
  failedRequests: { total: number; mean: number };
  missingBytes: { total: number; mean: number };
  externalRequests: { total: number; mean: number };
  maxWarmGapMs: number | null;
} {
  const okRows = rows.filter((row) => row.status === 'ok');
  const n = okRows.length;
  const agg = (fn: (row: ObservationRow) => number) => {
    const total = okRows.reduce((sum, row) => sum + fn(row), 0);
    return {
      total: Number(total.toFixed(3)),
      mean: n > 0 ? Number((total / n).toFixed(3)) : 0,
    };
  };
  const counts: Record<string, { total: number; mean: number }> = {};
  for (const category of CATEGORIES) {
    counts[category] = agg((row) => countCategory(row, category));
  }
  const bytes: Record<string, { total: number; mean: number }> = {};
  for (const category of CATEGORIES) {
    bytes[category] = agg((row) => byteCategory(row, category));
  }
  const warmGaps = okRows
    .map((row) => row.warmGapMs)
    .filter((value): value is number => typeof value === 'number');
  return {
    observations: rows.length,
    validObservations: n,
    failedObservations: rows.length - n,
    contentReadyMs: stats(okRows.map((row) => row.contentReadyMs)),
    settledMs: stats(okRows.map((row) => row.settledMs)),
    settleTimeouts: rows.filter((row) => row.settleTimedOut).length,
    counts,
    bytes,
    totalRequests: agg((row) => row.metrics.totalRequests),
    totalBytes: agg((row) => row.metrics.totalBytes),
    sqlCalls: agg((row) => row.metrics.sqlCalls),
    sqlMs: agg((row) => row.metrics.sqlMs),
    initialSqlCalls: agg((row) => row.metrics.initialSqlCalls),
    initialSqlMs: agg((row) => row.metrics.initialSqlMs),
    backgroundSqlCalls: agg((row) => row.metrics.backgroundSqlCalls),
    backgroundSqlMs: agg((row) => row.metrics.backgroundSqlMs),
    beforeContentJson: agg((row) => row.metrics.beforeContentJson),
    afterContentJson: agg((row) => row.metrics.afterContentJson),
    cacheServed: agg((row) => row.metrics.cacheServed),
    cacheDisk: agg((row) => row.metrics.cacheDisk),
    cacheMemory: agg((row) => row.metrics.cacheMemory),
    authValidation: agg((row) => row.metrics.authValidation),
    mutationRequests: agg((row) => row.metrics.mutationRequests),
    prefetchRequests: agg((row) => row.metrics.prefetchRequests),
    errors: agg((row) => row.metrics.errors),
    failedRequests: agg((row) => row.metrics.failed),
    missingBytes: agg((row) => row.metrics.missingBytes),
    externalRequests: agg((row) => row.metrics.external),
    maxWarmGapMs: warmGaps.length > 0 ? Math.max(...warmGaps) : null,
  };
}

function deltaStats(
  before: ReturnType<typeof summarizeGroup>,
  after: ReturnType<typeof summarizeGroup>,
) {
  const delta = (a: number | null, b: number | null) =>
    a === null || b === null ? null : Number((b - a).toFixed(2));
  const pct = (a: number | null, b: number | null) =>
    a === null || b === null || a === 0
      ? null
      : Number((((b - a) / a) * 100).toFixed(2));
  return {
    contentReadyP50DeltaMs: delta(
      before.contentReadyMs.p50,
      after.contentReadyMs.p50,
    ),
    contentReadyP50DeltaPct: pct(
      before.contentReadyMs.p50,
      after.contentReadyMs.p50,
    ),
    contentReadyP95DeltaMs: delta(
      before.contentReadyMs.p95,
      after.contentReadyMs.p95,
    ),
    contentReadyP95DeltaPct: pct(
      before.contentReadyMs.p95,
      after.contentReadyMs.p95,
    ),
    jsonDataMeanDelta: Number(
      (after.counts.json_data!.mean - before.counts.json_data!.mean).toFixed(3),
    ),
    rscMeanDelta: Number(
      (after.counts.rsc!.mean - before.counts.rsc!.mean).toFixed(3),
    ),
    rscPrefetchMeanDelta: Number(
      (
        after.counts.rsc_prefetch!.mean - before.counts.rsc_prefetch!.mean
      ).toFixed(3),
    ),
    totalBytesMeanDelta: Number(
      (after.totalBytes.mean - before.totalBytes.mean).toFixed(2),
    ),
    sqlCallsMeanDelta: Number(
      (after.sqlCalls.mean - before.sqlCalls.mean).toFixed(3),
    ),
    sqlMsMeanDelta: Number((after.sqlMs.mean - before.sqlMs.mean).toFixed(3)),
  };
}

const dir = R04_EVIDENCE_DEFAULT;
ensureDir(dir);
const labels: R04Label[] = ['before', 'after'];
const observations: Record<R04Label, ObservationRow[]> = {
  before: loadObservations('before', dir),
  after: loadObservations('after', dir),
};
const runMeta = {
  before: readJson<Record<string, unknown>>(
    path.join(dir, 'measurement-run-before.json'),
  ),
  after: readJson<Record<string, unknown>>(
    path.join(dir, 'measurement-run-after.json'),
  ),
};
const readOptionalJson = (file: string): unknown =>
  existsSync(file) ? readJson<unknown>(file) : undefined;
const cohortIdentity = deriveR04CohortIdentity({
  beforeRun: runMeta.before,
  afterRun: runMeta.after,
  beforeFixture: readOptionalJson(
    path.join(dir, 'fixture-manifest-before.json'),
  ),
  afterFixture: readOptionalJson(path.join(dir, 'fixture-manifest-after.json')),
  environment: readOptionalJson(path.join(dir, 'environment.json')),
});
const cohortMetadata = buildR04AggregateCohortMetadata(cohortIdentity);

const mainJourneys = [
  'student_catalog_flow',
  'student_history_flow',
  'student_practice_reuse',
  'lecturer_overview_flow',
  'lecturer_results_flow',
  'lecturer_admin_reads',
] as const;

interface MainComparisonRow {
  journey: string;
  condition: string;
  step: string;
  before: ReturnType<typeof summarizeGroup>;
  after: ReturnType<typeof summarizeGroup>;
  delta: ReturnType<typeof deltaStats>;
}

const mainComparisons: MainComparisonRow[] = [];
const mainJourneyTotals: Record<
  string,
  {
    condition: string;
    before: ReturnType<typeof summarizeGroup>;
    after: ReturnType<typeof summarizeGroup>;
    delta: ReturnType<typeof deltaStats>;
  }
> = {};

for (const journey of mainJourneys) {
  for (const condition of ['cold', 'warm'] as const) {
    const journeyRows = {
      before: observations.before.filter(
        (row) =>
          row.suite === 'main' &&
          row.journey === journey &&
          row.condition === condition,
      ),
      after: observations.after.filter(
        (row) =>
          row.suite === 'main' &&
          row.journey === journey &&
          row.condition === condition,
      ),
    };
    const stepIds = [
      ...new Set([
        ...journeyRows.before.map((row) => row.step),
        ...journeyRows.after.map((row) => row.step),
      ]),
    ];
    for (const step of stepIds) {
      const beforeRows = journeyRows.before.filter((row) => row.step === step);
      const afterRows = journeyRows.after.filter((row) => row.step === step);
      const beforeSummary = summarizeGroup(beforeRows);
      const afterSummary = summarizeGroup(afterRows);
      mainComparisons.push({
        journey,
        condition,
        step,
        before: beforeSummary,
        after: afterSummary,
        delta: deltaStats(beforeSummary, afterSummary),
      });
    }
    // Journey-level per-repetition totals.
    const totalsFor = (
      rows: ObservationRow[],
      snapshot: R04Label,
    ): ObservationRow[] => {
      const byRep = new Map<number, ObservationRow[]>();
      for (const row of rows) {
        const list = byRep.get(row.repetition) ?? [];
        list.push(row);
        byRep.set(row.repetition, list);
      }
      return [...byRep.entries()].map(([repetition, steps]) => {
        const base = steps[0]!;
        const sumField = (fn: (row: ObservationRow) => number) =>
          steps.reduce((sum, row) => sum + fn(row), 0);
        return {
          ...base,
          repetition,
          step: 'journey_total',
          contentReadyMs: sumField((row) => row.contentReadyMs),
          settledMs: sumField((row) => row.settledMs),
          status: steps.every((row) => row.status === 'ok') ? 'ok' : 'failed',
          counts: Object.fromEntries(
            CATEGORIES.map((category) => [
              category,
              sumField((row) => countCategory(row, category)),
            ]),
          ),
          bytes: Object.fromEntries(
            CATEGORIES.map((category) => [
              category,
              sumField((row) => byteCategory(row, category)),
            ]),
          ),
          metrics: {
            ...base.metrics,
            totalRequests: sumField((row) => row.metrics.totalRequests),
            totalBytes: sumField((row) => row.metrics.totalBytes),
            missingBytes: sumField((row) => row.metrics.missingBytes),
            errors: sumField((row) => row.metrics.errors),
            failed: sumField((row) => row.metrics.failed),
            cacheServed: sumField((row) => row.metrics.cacheServed),
            cacheDisk: sumField((row) => row.metrics.cacheDisk),
            cacheMemory: sumField((row) => row.metrics.cacheMemory),
            authValidation: sumField((row) => row.metrics.authValidation),
            mutationRequests: sumField((row) => row.metrics.mutationRequests),
            prefetchRequests: sumField((row) => row.metrics.prefetchRequests),
            beforeContentJson: sumField((row) => row.metrics.beforeContentJson),
            afterContentJson: sumField((row) => row.metrics.afterContentJson),
            beforeContentBytes: sumField(
              (row) => row.metrics.beforeContentBytes,
            ),
            afterContentBytes: sumField((row) => row.metrics.afterContentBytes),
            external: sumField((row) => row.metrics.external),
            sqlCalls: sumField((row) => row.metrics.sqlCalls),
            sqlMs: sumField((row) => row.metrics.sqlMs),
            initialSqlCalls: sumField((row) => row.metrics.initialSqlCalls),
            initialSqlMs: sumField((row) => row.metrics.initialSqlMs),
            backgroundSqlCalls: sumField(
              (row) => row.metrics.backgroundSqlCalls,
            ),
            backgroundSqlMs: sumField((row) => row.metrics.backgroundSqlMs),
          },
          snapshot,
        };
      });
    };
    const beforeTotal = summarizeGroup(totalsFor(journeyRows.before, 'before'));
    const afterTotal = summarizeGroup(totalsFor(journeyRows.after, 'after'));
    mainJourneyTotals[`${journey}|${condition}`] = {
      condition,
      before: beforeTotal,
      after: afterTotal,
      delta: deltaStats(beforeTotal, afterTotal),
    };
  }
}

function rawMean(rows: ObservationRow[], fn: (row: ObservationRow) => number) {
  return rows.length > 0
    ? rows.reduce((sum, row) => sum + fn(row), 0) / rows.length
    : 0;
}
function rowsForCatalogStep(
  snapshot: R04Label,
  condition: 'cold' | 'warm',
  suites: readonly string[],
): ObservationRow[] {
  return observations[snapshot].filter(
    (row) =>
      suites.includes(row.suite) &&
      row.journey === 'student_catalog_flow' &&
      row.condition === condition &&
      row.step === 'catalog',
  );
}
function journeyTotalsFromRows(
  rows: ObservationRow[],
  snapshot: R04Label,
): ObservationRow[] {
  const byRep = new Map<number, ObservationRow[]>();
  for (const row of rows) {
    const list = byRep.get(row.repetition) ?? [];
    list.push(row);
    byRep.set(row.repetition, list);
  }
  return [...byRep.entries()].map(([repetition, steps]) => {
    const base = steps[0]!;
    const sumField = (fn: (row: ObservationRow) => number) =>
      steps.reduce((sum, row) => sum + fn(row), 0);
    return {
      ...base,
      repetition,
      step: 'journey_total',
      contentReadyMs: sumField((row) => row.contentReadyMs),
      settledMs: sumField((row) => row.settledMs),
      status: steps.every((row) => row.status === 'ok') ? 'ok' : 'failed',
      counts: Object.fromEntries(
        CATEGORIES.map((category) => [
          category,
          sumField((row) => countCategory(row, category)),
        ]),
      ),
      bytes: Object.fromEntries(
        CATEGORIES.map((category) => [
          category,
          sumField((row) => byteCategory(row, category)),
        ]),
      ),
      metrics: {
        ...base.metrics,
        totalRequests: sumField((row) => row.metrics.totalRequests),
        totalBytes: sumField((row) => row.metrics.totalBytes),
        missingBytes: sumField((row) => row.metrics.missingBytes),
        errors: sumField((row) => row.metrics.errors),
        failed: sumField((row) => row.metrics.failed),
        cacheServed: sumField((row) => row.metrics.cacheServed),
        cacheDisk: sumField((row) => row.metrics.cacheDisk),
        cacheMemory: sumField((row) => row.metrics.cacheMemory),
        authValidation: sumField((row) => row.metrics.authValidation),
        mutationRequests: sumField((row) => row.metrics.mutationRequests),
        prefetchRequests: sumField((row) => row.metrics.prefetchRequests),
        beforeContentJson: sumField((row) => row.metrics.beforeContentJson),
        afterContentJson: sumField((row) => row.metrics.afterContentJson),
        beforeContentBytes: sumField((row) => row.metrics.beforeContentBytes),
        afterContentBytes: sumField((row) => row.metrics.afterContentBytes),
        external: sumField((row) => row.metrics.external),
        sqlCalls: sumField((row) => row.metrics.sqlCalls),
        sqlMs: sumField((row) => row.metrics.sqlMs),
        initialSqlCalls: sumField((row) => row.metrics.initialSqlCalls),
        initialSqlMs: sumField((row) => row.metrics.initialSqlMs),
        backgroundSqlCalls: sumField((row) => row.metrics.backgroundSqlCalls),
        backgroundSqlMs: sumField((row) => row.metrics.backgroundSqlMs),
      },
      snapshot,
    };
  });
}

// Hard R04 numeric gates on the student catalog step.
const primaryColdBefore = rowsForCatalogStep('before', 'cold', ['main']);
const primaryColdAfter = rowsForCatalogStep('after', 'cold', ['main']);
const primaryWarmBefore = rowsForCatalogStep('before', 'warm', ['main']);
const primaryWarmAfter = rowsForCatalogStep('after', 'warm', ['main']);
const extraColdBefore = rowsForCatalogStep('before', 'cold', ['extra_cold']);
const extraColdAfter = rowsForCatalogStep('after', 'cold', ['extra_cold']);
const cohort50Before = [...primaryColdBefore, ...extraColdBefore];
const cohort50After = [...primaryColdAfter, ...extraColdAfter];
const coldBeforeSqlMean = rawMean(
  primaryColdBefore.filter((row) => row.status === 'ok'),
  (row) => row.metrics.sqlCalls,
);
const coldAfterSqlMean = rawMean(
  primaryColdAfter.filter((row) => row.status === 'ok'),
  (row) => row.metrics.sqlCalls,
);
const coldSqlReduction =
  coldBeforeSqlMean > 0
    ? (coldBeforeSqlMean - coldAfterSqlMean) / coldBeforeSqlMean
    : null;
const coldDataGetMax = Math.max(
  0,
  ...primaryColdAfter
    .filter((row) => row.status === 'ok')
    .map((row) => countCategory(row, 'json_data')),
);
const cohort50ColdDataGetMax = Math.max(
  0,
  ...cohort50After
    .filter((row) => row.status === 'ok')
    .map((row) => countCategory(row, 'json_data')),
);
const warmAfterDataGetMax = Math.max(
  0,
  ...primaryWarmAfter
    .filter((row) => row.status === 'ok')
    .map((row) => countCategory(row, 'json_data')),
);
const warmAfterDataGetMean = rawMean(
  primaryWarmAfter.filter((row) => row.status === 'ok'),
  (row) => countCategory(row, 'json_data'),
);
const coldBeforeAccessMean = rawMean(
  primaryColdBefore.filter((row) => row.status === 'ok'),
  (row) => countCategory(row, 'json_access'),
);
const coldAfterAccessMean = rawMean(
  primaryColdAfter.filter((row) => row.status === 'ok'),
  (row) => countCategory(row, 'json_access'),
);
const warmBeforeAccessMean = rawMean(
  primaryWarmBefore.filter((row) => row.status === 'ok'),
  (row) => countCategory(row, 'json_access'),
);
const warmAfterAccessMean = rawMean(
  primaryWarmAfter.filter((row) => row.status === 'ok'),
  (row) => countCategory(row, 'json_access'),
);
const r04HardGates = {
  coldDataGet: {
    target: '<= 2 per normal cold catalog sample (list + projection)',
    beforeMean: rawMean(primaryColdBefore, (row) =>
      countCategory(row, 'json_data'),
    ),
    afterMean: rawMean(primaryColdAfter, (row) =>
      countCategory(row, 'json_data'),
    ),
    afterMax: coldDataGetMax,
    cohort50AfterMax: cohort50ColdDataGetMax,
    afterFailed: primaryColdAfter.filter((row) => row.status !== 'ok').length,
    pass:
      primaryColdAfter.length >= 20 &&
      primaryColdAfter.every((row) => row.status === 'ok') &&
      coldDataGetMax <= 2 &&
      cohort50ColdDataGetMax <= 2,
  },
  coldTotalSql: {
    target: 'mean reduction >= 50% vs matched baseline catalog step',
    beforeMean: Number(coldBeforeSqlMean.toFixed(4)),
    afterMean: Number(coldAfterSqlMean.toFixed(4)),
    reduction: coldSqlReduction,
    pass: coldSqlReduction !== null && coldSqlReduction >= 0.5,
  },
  warmFreshDataGet: {
    target: '0 data GET on normal fresh revisit',
    beforeMean: rawMean(primaryWarmBefore, (row) =>
      countCategory(row, 'json_data'),
    ),
    afterMean: Number(warmAfterDataGetMean.toFixed(4)),
    afterMax: warmAfterDataGetMax,
    afterFailed: primaryWarmAfter.filter((row) => row.status !== 'ok').length,
    pass:
      primaryWarmAfter.length >= 20 &&
      primaryWarmAfter.every((row) => row.status === 'ok') &&
      warmAfterDataGetMax === 0,
  },
  authorizationGet: {
    target: 'not increased cold or warm vs matched baseline',
    coldBeforeMean: Number(coldBeforeAccessMean.toFixed(4)),
    coldAfterMean: Number(coldAfterAccessMean.toFixed(4)),
    warmBeforeMean: Number(warmBeforeAccessMean.toFixed(4)),
    warmAfterMean: Number(warmAfterAccessMean.toFixed(4)),
    coldPass: coldAfterAccessMean <= coldBeforeAccessMean + 1e-9,
    warmPass: warmAfterAccessMean <= warmBeforeAccessMean + 1e-9,
    pass:
      coldAfterAccessMean <= coldBeforeAccessMean + 1e-9 &&
      warmAfterAccessMean <= warmBeforeAccessMean + 1e-9,
  },
};
const cold50Catalog = {
  before: {
    stepCatalog: summarizeGroup(
      cohort50Before.filter((row) => row.step === 'catalog'),
    ),
    journey: summarizeGroup(
      journeyTotalsFromRows(
        observations.before.filter(
          (row) =>
            (row.suite === 'main' || row.suite === 'extra_cold') &&
            row.journey === 'student_catalog_flow' &&
            row.condition === 'cold',
        ),
        'before',
      ),
    ),
  },
  after: {
    stepCatalog: summarizeGroup(cohort50After),
    journey: summarizeGroup(
      journeyTotalsFromRows(
        observations.after.filter(
          (row) =>
            (row.suite === 'main' || row.suite === 'extra_cold') &&
            row.journey === 'student_catalog_flow' &&
            row.condition === 'cold',
        ),
        'after',
      ),
    ),
  },
  counts: {
    before: cohort50Before.length,
    after: cohort50After.length,
  },
};
const r04LatencyWatch = mainComparisons
  .filter(
    (row) =>
      (row.journey === 'student_catalog_flow' &&
        (row.step === 'catalog' || row.step === 'unit_detail')) ||
      (row.journey === 'student_practice_reuse' && row.step === 'unit_detail'),
  )
  .map((row) => ({
    journey: row.journey,
    condition: row.condition,
    step: row.step,
    p50Before: row.before.contentReadyMs.p50,
    p50After: row.after.contentReadyMs.p50,
    p50DeltaPct: row.delta.contentReadyP50DeltaPct,
    p95Before: row.before.contentReadyMs.p95,
    p95After: row.after.contentReadyMs.p95,
    p95DeltaPct: row.delta.contentReadyP95DeltaPct,
    investigate:
      (row.delta.contentReadyP50DeltaPct ?? 0) > 10 ||
      (row.delta.contentReadyP95DeltaPct ?? 0) > 15,
  }));

// Hard R01.1 numeric gates: evaluate each warm student journey independently
// from unrounded raw means (access GET attempts and pg_stat_statements calls).
function hardGate(journey: string) {
  const totals = mainJourneyTotals[`${journey}|warm`];
  if (!totals) return { journey, condition: 'warm', status: 'MISSING' };
  const baselineAccess = totals.before.counts.json_access?.mean ?? 0;
  const candidateAccess = totals.after.counts.json_access?.mean ?? 0;
  const baselineSql = totals.before.sqlCalls.mean;
  const candidateSql = totals.after.sqlCalls.mean;
  const accessReduction =
    baselineAccess > 0
      ? (baselineAccess - candidateAccess) / baselineAccess
      : null;
  const sqlReduction =
    baselineSql > 0 ? (baselineSql - candidateSql) / baselineSql : null;
  const accessPass = accessReduction !== null && accessReduction >= 0.5;
  const sqlPass = sqlReduction !== null && sqlReduction >= 0.3;
  return {
    journey,
    condition: 'warm',
    baselineAccessGetMean: baselineAccess,
    candidateAccessGetMean: candidateAccess,
    accessGetReduction: accessReduction,
    accessGetGate: { threshold: 0.5, pass: accessPass },
    baselineSqlCallsMean: baselineSql,
    candidateSqlCallsMean: candidateSql,
    sqlCallsReduction: sqlReduction,
    sqlCallsGate: { threshold: 0.3, pass: sqlPass },
    status: accessPass && sqlPass ? 'PASS' : 'FAIL',
  };
}
const hardGates = [
  hardGate('student_catalog_flow'),
  hardGate('student_practice_reuse'),
];

// Supplementary summaries.
function supplementary(suite: string, fields: string[]) {
  const result: Record<string, unknown> = {};
  for (const label of labels) {
    const rows = observations[label].filter((row) => row.suite === suite);
    const byKey = new Map<string, ObservationRow[]>();
    for (const row of rows) {
      const key = [
        row.scenario,
        row.condition,
        row.step,
        ...fields.map((field) => field),
      ].join('|');
      const list = byKey.get(key) ?? [];
      list.push(row);
      byKey.set(key, list);
    }
    result[label] = Object.fromEntries(
      [...byKey.entries()].map(([key, list]) => [
        key,
        {
          summary: summarizeGroup(list),
          outcomes: [
            ...new Set(list.map((row) => JSON.stringify(row.extra))),
          ].map((value) => json(value, {})),
          failures: list
            .filter((row) => row.status !== 'ok')
            .map((row) => ({
              repetition: row.repetition,
              step: row.step,
              error: row.error,
            })),
        },
      ]),
    );
  }
  return result;
}

const slowNetwork = supplementary('slow_network', []);
const reconnect = supplementary('reconnect', []);
const polling = supplementary('polling', []);

// Endpoint totals by snapshot/journey/condition/step/category/endpoint.
function loadEndpointRows(label: R04Label) {
  const text = readFileSync(
    path.join(dir, `endpoint-totals-${label}.csv`),
    'utf8',
  );
  return parseCsv(text).map((row) => ({
    snapshot: row.snapshot!,
    suite: row.suite!,
    journey: row.journey!,
    role: row.role!,
    condition: row.condition!,
    step: row.step!,
    category: row.category!,
    endpoint: row.methodAndEndpoint!,
    observations: Number(row.observations),
    requests: Number(row.requests),
    bytes: Number(row.bytes),
    errors: Number(row.errors),
    statuses: row.statuses!,
  }));
}

const endpointRows = {
  before: loadEndpointRows('before'),
  after: loadEndpointRows('after'),
};

const providerEndpoints = [
  ...endpointRows.before,
  ...endpointRows.after,
].filter((row) =>
  /(gemini|azure|speech|tts|openai|anthropic|smtp|mail|provider)/i.test(
    row.endpoint,
  ),
);

const totals = {
  before: {
    rows: observations.before.length,
    validRows: observations.before.filter((row) => row.status === 'ok').length,
    failedRows: observations.before.filter((row) => row.status !== 'ok').length,
    externalRequests: observations.before.reduce(
      (sum, row) => sum + row.metrics.external,
      0,
    ),
    mutationRequests: observations.before.reduce(
      (sum, row) => sum + row.metrics.mutationRequests,
      0,
    ),
  },
  after: {
    rows: observations.after.length,
    validRows: observations.after.filter((row) => row.status === 'ok').length,
    failedRows: observations.after.filter((row) => row.status !== 'ok').length,
    externalRequests: observations.after.reduce(
      (sum, row) => sum + row.metrics.external,
      0,
    ),
    mutationRequests: observations.after.reduce(
      (sum, row) => sum + row.metrics.mutationRequests,
      0,
    ),
  },
};

const aggregate = {
  generatedAt: new Date().toISOString(),
  r04HardGates,
  cold50Catalog,
  r04LatencyWatch,
  method: {
    sampleCounts: {
      mainRepetitions: Number(runMeta.before.repetitions ?? 0),
      extraColdRepetitions: Number(runMeta.before.extraColdRepetitions ?? 0),
      targetedRepetitions: Number(runMeta.before.targetedRepetitions ?? 0),
    },
    percentileMethod:
      'nearest-rank on n observations; rows with status=succeeded only',
    timingBoundary:
      'contentReadyMs = action start to stable meaningful-content assertion; settledMs adds network-quiet settle window (idle 200ms, max 1500ms)',
    bytesMethod:
      'CDP Network.loadingFinished.encodedDataLength summed by category; missing byte fields are counted, not invented as zero',
    sqlMethod:
      'pg_stat_statements calls/total_exec_time delta scoped to target database oid across each step window',
    systemMethod:
      'ps RSS/CPU-time delta for app PID tree every 250ms; Postgres container cgroup v2 cpu.stat/memory.current/memory.peak every 1000ms; excludes warm-up and browser process',
    providerPolicy:
      'Mock providers pinned in server environment; external requests and provider endpoint requests observed separately; missing provider invocation counters are reported as not instrumented, not zero',
  },
  totals,
  mainJourneys: mainComparisons,
  mainJourneyTotals,
  hardGates,
  slowNetwork,
  reconnect,
  polling,
  provider: {
    externalRequestsObserved:
      totals.before.externalRequests + totals.after.externalRequests,
    providerEndpointRequestsObserved: providerEndpoints.length,
    providerEndpointRows: providerEndpoints.slice(0, 20),
    mockProviderInvocationInstrumentation:
      'not instrumented; read and polling scenarios do not start AI/speech/TTS jobs',
    queueLatency:
      'not exercised; worker/realtime not started and ENABLE_QUEUE_DISPATCH=false',
  },
  system: {
    before: runMeta.before.systemSummary,
    after: runMeta.after.systemSummary,
  },
  failures: {
    before: runMeta.before.failures,
    after: runMeta.after.failures,
  },
  metadata: {
    before: {
      commit: runMeta.before.commit,
      startedAt: runMeta.before.runStartedAt,
      finishedAt: runMeta.before.runFinishedAt,
      browserVersion: runMeta.before.browserVersion,
    },
    after: {
      commit: runMeta.after.commit,
      startedAt: runMeta.after.runStartedAt,
      finishedAt: runMeta.after.runFinishedAt,
      browserVersion: runMeta.after.browserVersion,
    },
    cohort: cohortMetadata.cohort,
    cohortIdentity: cohortMetadata.cohortIdentity,
  },
};

writeJson(path.join(dir, 'aggregate.json'), aggregate);
console.log(
  JSON.stringify(
    {
      output: path.join(dir, 'aggregate.json'),
      cohort: cohortMetadata.cohort,
      cohortComparable: cohortIdentity.comparable,
      totals,
      r04HardGates,
      cold50CatalogCounts: cold50Catalog.counts,
      r04LatencyWatch,
      hardGates,
      mainJourneyTotals: Object.fromEntries(
        Object.entries(mainJourneyTotals).map(([key, value]) => [
          key,
          {
            before: {
              n: value.before.contentReadyMs.n,
              p50: value.before.contentReadyMs.p50,
              p95: value.before.contentReadyMs.p95,
              jsonDataMean: value.before.counts.json_data!.mean,
              totalBytesMean: value.before.totalBytes.mean,
              sqlCallsMean: value.before.sqlCalls.mean,
            },
            after: {
              n: value.after.contentReadyMs.n,
              p50: value.after.contentReadyMs.p50,
              p95: value.after.contentReadyMs.p95,
              jsonDataMean: value.after.counts.json_data!.mean,
              totalBytesMean: value.after.totalBytes.mean,
              sqlCallsMean: value.after.sqlCalls.mean,
            },
            delta: value.delta,
          },
        ]),
      ),
    },
    null,
    2,
  ),
);
