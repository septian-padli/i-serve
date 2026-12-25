import path from 'node:path';

type Row = Record<string, string>;

function parseCsv(text: string): Row[] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (quoted) {
      if (char === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          quoted = false;
        }
      } else {
        field += char;
      }
      continue;
    }
    if (char === '"') {
      quoted = true;
    } else if (char === ',') {
      row.push(field);
      field = '';
    } else if (char === '\n') {
      row.push(field);
      field = '';
      if (row.some((value) => value.length > 0)) rows.push(row);
      row = [];
    } else if (char !== '\r') {
      field += char;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    if (row.some((value) => value.length > 0)) rows.push(row);
  }
  const [header, ...data] = rows;
  if (!header) return [];
  return data.map((values) =>
    Object.fromEntries(header.map((key, index) => [key, values[index] ?? ''])),
  );
}

function percentile(values: number[], p: number): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(
    sorted.length - 1,
    Math.max(0, Math.ceil((p / 100) * sorted.length) - 1),
  );
  return Number(sorted[index]!.toFixed(2));
}

function round(value: number): number {
  return Number(value.toFixed(2));
}

function mean(values: number[]): number {
  return values.length === 0
    ? 0
    : round(values.reduce((sum, value) => sum + value, 0) / values.length);
}

function numbers(rows: Row[], key: string): number[] {
  return rows
    .map((row) => Number(row[key]))
    .filter((value) => Number.isFinite(value));
}

function pctDelta(before: number | null, after: number | null): number | null {
  if (before === null || after === null || before === 0) return null;
  return round(((after - before) / before) * 100);
}

function summarizeGroup(rows: Row[]) {
  const content = numbers(rows, 'contentReadyMs');
  const settled = numbers(rows, 'settledMs');
  const requests = numbers(rows, 'totalRequests');
  const bytes = numbers(rows, 'totalBytes');
  return {
    samples: rows.length,
    failures: rows.filter((row) => row.status !== 'ok').length,
    settleTimedOut: rows.filter((row) => row.settleTimedOut === 'true').length,
    failedRequests: rows.reduce((sum, row) => sum + Number(row.failed || 0), 0),
    errors: rows.reduce((sum, row) => sum + Number(row.errors || 0), 0),
    contentReadyMsP50: percentile(content, 50),
    contentReadyMsP95: percentile(content, 95),
    contentReadyMsMean: mean(content),
    settledMsP50: percentile(settled, 50),
    settledMsP95: percentile(settled, 95),
    settledMsMean: mean(settled),
    totalRequestsMean: mean(requests),
    totalBytesMean: mean(bytes),
  };
}

function groupKey(row: Row): string {
  return row.suite === 'reconnect'
    ? `reconnect|${row.scenario}|${row.step}|${row.condition}`
    : `${row.journey}|${row.step}|${row.condition}`;
}

function parseArgs(argv: string[]) {
  let before = '';
  let after = '';
  let out = '';
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--before') before = argv[++i] ?? '';
    else if (argv[i] === '--after') after = argv[++i] ?? '';
    else if (argv[i] === '--out') out = argv[++i] ?? '';
  }
  if (!before || !after || !out) {
    throw new Error(
      'Usage: summarize-targeted.ts --before raw.csv --after raw.csv --out summary.json',
    );
  }
  return { before, after, out };
}

const args = parseArgs(process.argv.slice(2));
const beforeRows = parseCsv(await Bun.file(args.before).text());
const afterRows = parseCsv(await Bun.file(args.after).text());
const groups = new Set<string>();
for (const row of [...beforeRows, ...afterRows]) {
  if (
    row.suite === 'reconnect' ||
    row.step === 'back_to_unit' ||
    row.step === 'back_to_results'
  ) {
    groups.add(groupKey(row));
  }
}
const summaries: Record<string, unknown> = {};
for (const key of [...groups].sort()) {
  const before = beforeRows.filter((row) => groupKey(row) === key);
  const after = afterRows.filter((row) => groupKey(row) === key);
  const beforeSummary = summarizeGroup(before);
  const afterSummary = summarizeGroup(after);
  summaries[key] = {
    before: beforeSummary,
    after: afterSummary,
    deltaPct: {
      contentReadyMsP50: pctDelta(
        beforeSummary.contentReadyMsP50,
        afterSummary.contentReadyMsP50,
      ),
      contentReadyMsP95: pctDelta(
        beforeSummary.contentReadyMsP95,
        afterSummary.contentReadyMsP95,
      ),
      settledMsP50: pctDelta(
        beforeSummary.settledMsP50,
        afterSummary.settledMsP50,
      ),
      settledMsP95: pctDelta(
        beforeSummary.settledMsP95,
        afterSummary.settledMsP95,
      ),
      totalRequestsMean: pctDelta(
        beforeSummary.totalRequestsMean,
        afterSummary.totalRequestsMean,
      ),
      totalBytesMean: pctDelta(
        beforeSummary.totalBytesMean,
        afterSummary.totalBytesMean,
      ),
    },
  };
}
const payload = {
  generatedAt: new Date().toISOString(),
  beforeCsv: path.resolve(args.before),
  afterCsv: path.resolve(args.after),
  groups: summaries,
};
await Bun.write(args.out, `${JSON.stringify(payload, null, 2)}\n`);
console.log(`Wrote ${args.out} (${Object.keys(summaries).length} groups)`);
