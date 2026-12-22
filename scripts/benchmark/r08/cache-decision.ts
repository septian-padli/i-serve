import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

const ROOT = process.cwd();
const EVIDENCE = join(ROOT, 'docs/chore/caching-refinement/r08-evidence');
const PAIRED_REPS = 20;

type Row = Record<string, string>;

function parseCsvLine(line: string): string[] {
  const cells: string[] = [];
  let current = '';
  let quoted = false;
  for (let index = 0; index < line.length; index += 1) {
    const char = line[index];
    if (quoted) {
      if (char === '"' && line[index + 1] === '"') {
        current += '"';
        index += 1;
      } else if (char === '"') {
        quoted = false;
      } else {
        current += char;
      }
    } else if (char === '"') {
      quoted = true;
    } else if (char === ',') {
      cells.push(current);
      current = '';
    } else {
      current += char;
    }
  }
  cells.push(current);
  return cells;
}

function parseCsv(text: string): Row[] {
  const lines = text.trim().split(/\r?\n/);
  const header = parseCsvLine(lines[0] ?? '');
  return lines.slice(1).map((line) => {
    const cells = parseCsvLine(line);
    return Object.fromEntries(
      header.map((name, index) => [name, cells[index] ?? '']),
    );
  });
}

function number(value: string | undefined): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function parseJson<T>(value: string | undefined, fallback: T): T {
  if (!value) return fallback;
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

function isPublishedMetadataEndpoint(endpoint: string): boolean {
  const normalized = endpoint.replace(/^[a-z_]+ /, '');
  return (
    normalized.startsWith('GET /api/v1/learning/units') ||
    normalized.startsWith('GET /api/v1/banners')
  );
}

function summarizeSnapshot(rows: Row[], systemRows: Row[]) {
  const mainRows = rows.filter(
    (row) =>
      row.suite === 'main' &&
      number(row.repetition) >= 1 &&
      number(row.repetition) <= PAIRED_REPS,
  );
  const publishedRows = mainRows.filter((row) =>
    Object.keys(
      parseJson<Record<string, { count?: number }>>(row.endpointCountsJson, {}),
    ).some(isPublishedMetadataEndpoint),
  );

  let requests = 0;
  let bytes = 0;
  let uniqueJourneyRequests = 0;
  let withinStepDuplicateRequests = 0;
  let sqlCallsOnPublishedRows = 0;
  const journeyEndpointCounts = new Map<
    string,
    Map<string, { count: number; bytes: number }>
  >();
  const endpointTotals = new Map<string, { requests: number; bytes: number }>();

  for (const row of publishedRows) {
    sqlCallsOnPublishedRows += number(row.sqlCalls);
    const endpoints = parseJson<
      Record<string, { count?: number; bytes?: number }>
    >(row.endpointCountsJson, {});
    const journeyKey = `${row.role}:${row.journey}:${row.condition}`;
    const byEndpoint = journeyEndpointCounts.get(journeyKey) ?? new Map();
    for (const [endpoint, entry] of Object.entries(endpoints)) {
      if (!isPublishedMetadataEndpoint(endpoint)) continue;
      const count = entry.count ?? 0;
      const endpointBytes = number(String(entry.bytes));
      requests += count;
      bytes += endpointBytes;
      const endpointTotal = endpointTotals.get(endpoint) ?? {
        requests: 0,
        bytes: 0,
      };
      endpointTotal.requests += count;
      endpointTotal.bytes += endpointBytes;
      endpointTotals.set(endpoint, endpointTotal);
      if (count > 1) withinStepDuplicateRequests += count - 1;
      const previous = byEndpoint.get(endpoint) ?? { count: 0, bytes: 0 };
      previous.count += count;
      previous.bytes += endpointBytes;
      byEndpoint.set(endpoint, previous);
    }
    journeyEndpointCounts.set(journeyKey, byEndpoint);
  }

  let ceilingCachedRequests = 0;
  let ceilingSavedBytes = 0;
  for (const endpoints of journeyEndpointCounts.values()) {
    for (const [endpoint, totals] of endpoints) {
      uniqueJourneyRequests += 1;
      if (totals.count > 1) {
        const duplicate = totals.count - 1;
        ceilingCachedRequests += duplicate;
        ceilingSavedBytes += Math.round(
          (totals.bytes * duplicate) / totals.count,
        );
      }
      void endpoint;
    }
  }
  const cachedShare =
    requests > 0
      ? Math.round((ceilingCachedRequests / requests) * 10000) / 10000
      : 0;

  const rssKb = systemRows
    .map((row) => number(row.appRssKb))
    .filter((value) => value > 0);
  const meanRssKb =
    rssKb.length > 0
      ? Math.round(rssKb.reduce((sum, value) => sum + value, 0) / rssKb.length)
      : 0;
  const peakRssKb = rssKb.length > 0 ? Math.max(...rssKb) : 0;

  return {
    pairedMainRows: mainRows.length,
    publishedMetadataRows: publishedRows.length,
    publishedMetadata: {
      requests,
      bytes,
      uniqueJourneyRequests,
      withinStepDuplicateRequests,
      endpoints: [...endpointTotals.entries()]
        .sort((a, b) => b[1].requests - a[1].requests)
        .map(([endpoint, totals]) => ({ endpoint, ...totals })),
    },
    hypotheticalInProcessCacheCeiling: {
      note: 'Upper bound only. Assumes the first published metadata GET per role/journey/condition is a miss, every later identical GET across repetitions hits, and ignores mutations, authorization, TTL refresh, aborts, and multi-process invalidation.',
      savedRequests: ceilingCachedRequests,
      savedBytes: ceilingSavedBytes,
      savedRequestShare: cachedShare,
      savedSqlCallCeilingEstimate: Math.round(
        sqlCallsOnPublishedRows * cachedShare,
      ),
    },
    appRss: {
      samples: rssKb.length,
      meanKb: meanRssKb,
      peakKb: peakRssKb,
    },
  };
}

async function main() {
  const beforeRows = parseCsv(
    await readFile(join(EVIDENCE, 'raw-observations-before.csv'), 'utf8'),
  );
  const afterRows = parseCsv(
    await readFile(join(EVIDENCE, 'raw-observations-after.csv'), 'utf8'),
  );
  const beforeSystem = parseCsv(
    await readFile(join(EVIDENCE, 'raw-system-before.csv'), 'utf8'),
  );
  const afterSystem = parseCsv(
    await readFile(join(EVIDENCE, 'raw-system-after.csv'), 'utf8'),
  );
  const result = {
    generatedAt: new Date().toISOString(),
    pairedRepetitions: PAIRED_REPS,
    decision: 'NO_SERVER_CACHE',
    before: summarizeSnapshot(beforeRows, beforeSystem),
    after: summarizeSnapshot(afterRows, afterSystem),
  };
  await mkdir(dirname(join(EVIDENCE, 'cache-decision.json')), {
    recursive: true,
  });
  await writeFile(
    join(EVIDENCE, 'cache-decision.json'),
    `${JSON.stringify(result, null, 2)}\n`,
  );
  console.log(JSON.stringify(result, null, 2));
}

await main();
