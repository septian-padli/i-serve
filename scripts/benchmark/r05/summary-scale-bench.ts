import {
  ensureDir,
  pgStatsSnapshot,
  R05_DATABASE_NAMES,
  R05_EVIDENCE_DEFAULT,
  R05_LECTURER,
  r05DatabaseUrl,
  writeJson,
  type R05Label,
} from './lib';
import { startProductionServer, stopServer } from './server-process';

const SIZES = [100, 1000] as const;
const PAGE_SIZE = 20;
const CONCURRENCY = 4;

interface Cookie {
  name: string;
  value: string;
}

interface CaseSpec {
  id: string;
  query: string;
  pageSize: number;
}

const CASES: CaseSpec[] = [
  {
    id: 'single_row',
    query: `search=${encodeURIComponent('Scale Unit 0001')}`,
    pageSize: PAGE_SIZE,
  },
  {
    id: 'page_limit_100',
    query: '',
    pageSize: 100,
  },
  {
    id: 'filtered_deep_page',
    query: `search=${encodeURIComponent('shared title a')}&page=2`,
    pageSize: PAGE_SIZE,
  },
];

async function signIn(baseUrl: string): Promise<Cookie[]> {
  const response = await fetch(`${baseUrl}/api/auth/sign-in/email`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: baseUrl },
    body: JSON.stringify({
      email: R05_LECTURER.email,
      password: R05_LECTURER.password,
    }),
  });
  if (!response.ok) {
    throw new Error(`Sign-in failed: ${response.status}`);
  }
  return response.headers.getSetCookie().map((raw) => {
    const pair = raw.split(';')[0] ?? '';
    const eq = pair.indexOf('=');
    return { name: pair.slice(0, eq), value: pair.slice(eq + 1) };
  });
}

function cookieHeader(cookies: Cookie[]): string {
  return cookies.map((cookie) => `${cookie.name}=${cookie.value}`).join('; ');
}

async function fetchJson(
  url: string,
  cookies: Cookie[],
): Promise<{ status: number; bytes: number; data: unknown }> {
  const response = await fetch(url, {
    headers: { cookie: cookieHeader(cookies) },
  });
  const text = await response.text();
  return {
    status: response.status,
    bytes: Buffer.byteLength(text),
    data: JSON.parse(text),
  };
}

async function mapWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  fn: (item: T) => Promise<R>,
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let index = 0;
  async function worker() {
    for (;;) {
      const current = index;
      index += 1;
      if (current >= items.length) return;
      results[current] = await fn(items[current]!);
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(concurrency, items.length) }, () => worker()),
  );
  return results;
}

async function measureCase(
  label: R05Label,
  databaseName: string,
  baseUrl: string,
  cookies: Cookie[],
  spec: CaseSpec,
) {
  const startedAt = performance.now();
  const sqlStart = await pgStatsSnapshot(databaseName);
  let requests = 0;
  let bytes = 0;
  let errors = 0;
  const listUrl = `${baseUrl}/api/v1/units?page=1&pageSize=${spec.pageSize}&sort=updatedAt&direction=desc${spec.query ? `&${spec.query}` : ''}${label === 'after' ? '&include=summary' : ''}`;
  const list = await fetchJson(listUrl, cookies);
  requests += 1;
  bytes += list.bytes;
  if (list.status !== 200) errors += 1;
  const page = list.data as {
    items?: Array<{ slug: string }>;
  };
  const items = page.items ?? [];
  if (label === 'before') {
    const counts = await mapWithConcurrency(items, CONCURRENCY, (item) =>
      fetchJson(
        `${baseUrl}/api/v1/units/${item.slug}/scenarios?page=1&pageSize=1`,
        cookies,
      ),
    );
    requests += counts.length;
    bytes += counts.reduce((sum, item) => sum + item.bytes, 0);
    errors += counts.filter((item) => item.status !== 200).length;
    const stats = await mapWithConcurrency(items, CONCURRENCY, (item) =>
      fetchJson(
        `${baseUrl}/api/v1/statistics/units/${item.slug}`,
        cookies,
      ),
    );
    requests += stats.length;
    bytes += stats.reduce((sum, item) => sum + item.bytes, 0);
    errors += stats.filter((item) => item.status !== 200).length;
  }
  const sqlEnd = await pgStatsSnapshot(databaseName);
  return {
    dataset: databaseName,
    case: spec.id,
    pageSize: spec.pageSize,
    rows: items.length,
    durationMs: Number((performance.now() - startedAt).toFixed(2)),
    requests,
    bytes,
    errors,
    sqlCalls: sqlEnd.calls - sqlStart.calls,
    sqlMs: Number((sqlEnd.execMs - sqlStart.execMs).toFixed(3)),
  };
}

const results: Array<Record<string, unknown>> = [];
for (const label of ['before', 'after'] as const) {
  for (const size of SIZES) {
    const databaseName = `iserve_e2e_r05_scale${size}_test`;
    const server = await startProductionServer(
      label,
      label === 'before' ? 3270 : 3271,
      databaseName,
    );
    try {
      const cookies = await signIn(server.baseUrl);
      for (const spec of CASES) {
        results.push({
          label,
          ...(await measureCase(
            label,
            databaseName,
            server.baseUrl,
            cookies,
            spec,
          )),
        });
      }
    } finally {
      await stopServer(server);
    }
  }
}
ensureDir(R05_EVIDENCE_DEFAULT);
const payload = {
  generatedAt: new Date().toISOString(),
  databasePort: r05DatabaseUrl(R05_DATABASE_NAMES.before).split(':')[2],
  protocol: {
    before:
      'GET /api/v1/units + per-row GET scenarios?page=1&pageSize=1 + per-row GET statistics/units/:slug (concurrency 4)',
    after: 'GET /api/v1/units?include=summary (single request)',
  },
  results,
};
writeJson(`${R05_EVIDENCE_DEFAULT}/summary-scale.json`, payload);
console.log(JSON.stringify(payload, null, 2));
