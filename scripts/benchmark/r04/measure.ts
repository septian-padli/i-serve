import {
  chromium,
  type Browser,
  type BrowserContext,
  type CDPSession,
  type Page,
} from '@playwright/test';
import { performance } from 'node:perf_hooks';
import { SQL } from 'bun';
import path from 'node:path';
import {
  R04_BANNER_TITLE,
  R04_DATABASE_NAMES,
  R04_POSTGRES_CONTAINER,
  R04_REF_AFTER,
  R04_REF_BEFORE,
  R04_EVIDENCE_DEFAULT,
  R04_LECTURER,
  R04_STUDENT_A,
  R04_STUDENT_B,
  R04_TEMP_ROOT,
  ensureDir,
  labelDatabaseUrl,
  pgStatsSnapshot,
  readJson,
  writeJson,
  type R04Label,
} from './lib';
import { resolveR04Reps } from './config';

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------
function parseArgs(argv: string[]) {
  const label = argv[0] as R04Label;
  if (label !== 'before' && label !== 'after') {
    throw new Error(
      'Usage: measure.ts <before|after> --base-url URL --server-pid PID [--out DIR]',
    );
  }
  let baseUrl = 'http://127.0.0.1:3210';
  let serverPid = 0;
  let outDir = R04_EVIDENCE_DEFAULT;
  for (let i = 1; i < argv.length; i += 1) {
    if (argv[i] === '--base-url') baseUrl = argv[++i] ?? baseUrl;
    else if (argv[i] === '--server-pid') serverPid = Number(argv[++i] ?? 0);
    else if (argv[i] === '--out') outDir = argv[++i] ?? outDir;
  }
  if (!serverPid) throw new Error('--server-pid is required');
  return { label, baseUrl, serverPid, outDir };
}

const args = parseArgs(process.argv.slice(2));
const label = args.label;
const baseUrl = args.baseUrl;
const databaseName = R04_DATABASE_NAMES[label];
const databaseUrl = labelDatabaseUrl(label);
const outDir = args.outDir;
ensureDir(outDir);
const TARGETED_ONLY = process.env.R04_ONLY_TARGETED === '1';
const ONLY_RECONNECT = process.env.R04_ONLY_RECONNECT === '1';
const ONLY_JOURNEY = process.env.R04_ONLY_JOURNEY ?? '';
const REPETITIONS = resolveR04Reps(process.env).reps;
const TARGETED_REPETITIONS = Number(process.env.R04_TARGETED_REPS ?? 5);
const EXTRA_COLD_REPETITIONS = Number(process.env.R04_EXTRA_COLD ?? 30);
const SETTLE_IDLE_MS = 200;
const SETTLE_MAX_MS = 1500;
const STEP_TIMEOUT_MS = 15_000;
const accessBatchObservations: Array<Record<string, unknown>> = [];

// ---------------------------------------------------------------------------
// Fixture state (read from seed temp file; identical slugs for cloned DBs)
// ---------------------------------------------------------------------------
interface FixtureState {
  label: string;
  lecturer: { email: string; name: string };
  studentA: { name: string; email: string };
  studentB: { name: string; email: string };
  browserFixtures: {
    conversationSessionSlug: string;
    activitySessionSlug: string;
  };
  dashboardFixtures: {
    studentA: {
      conversationOld: string;
      conversationLatestPending: string;
      conversationCancelled: string;
      activityWithheld: string;
      vocabPending: string;
      catchConversationPending: string;
    };
    studentB: {
      conversationCompleted: string;
      activityZero: string;
      activityCustomRubric: string;
    };
  };
  pollingSessionSlugs: string[];
  banner: { id: string; title: string };
}

function loadFixtureState(): FixtureState {
  const own = path.join(R04_TEMP_ROOT, `fixture-state-${label}.json`);
  const fallback = path.join(R04_TEMP_ROOT, 'fixture-state-before.json');
  const file = own;
  try {
    return readJson<FixtureState>(file);
  } catch {
    const state = readJson<FixtureState>(fallback);
    return { ...state, label };
  }
}

const fixture = loadFixtureState();
const STUDENT_B_COMPLETED =
  fixture.dashboardFixtures.studentB.conversationCompleted;
const POLLING_SLUGS = fixture.pollingSessionSlugs ?? [
  fixture.dashboardFixtures.studentA.conversationLatestPending,
];

// ---------------------------------------------------------------------------
// Auth (cookies kept in memory only; never written to evidence)
// ---------------------------------------------------------------------------
interface Cookie {
  name: string;
  value: string;
}

async function signIn(email: string, password: string): Promise<Cookie[]> {
  const response = await fetch(`${baseUrl}/api/auth/sign-in/email`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: baseUrl },
    body: JSON.stringify({ email, password }),
  });
  if (!response.ok) {
    throw new Error(
      `Sign-in failed for ${email} with status ${response.status}`,
    );
  }
  return response.headers.getSetCookie().map((raw) => {
    const pair = raw.split(';')[0] ?? '';
    const eq = pair.indexOf('=');
    return { name: pair.slice(0, eq), value: pair.slice(eq + 1) };
  });
}

const cookies = {
  studentA: await signIn(R04_STUDENT_A.email, R04_STUDENT_A.password),
  studentB: await signIn(R04_STUDENT_B.email, R04_STUDENT_B.password),
  lecturer: await signIn(R04_LECTURER.email, R04_LECTURER.password),
};
console.log('Authenticated R04 synthetic student/lecturer identities');

// ---------------------------------------------------------------------------
// Network telemetry via CDP
// ---------------------------------------------------------------------------
interface NetRecord {
  id: string;
  url: string;
  method: string;
  resourceType: string;
  requestHeaders: Record<string, string>;
  startMono: number;
  startWall: number;
  status: number | null;
  mimeType: string;
  fromDiskCache: boolean;
  fromServiceWorker: boolean;
  servedFromCache: boolean;
  responseHeaders: Record<string, string>;
  responseTiming: unknown;
  failed: boolean;
  errorText: string | null;
  finishedMono: number | null;
  wireBytes: number | null;
  beforeContent: boolean;
  category: string;
  endpoint: string;
  error: boolean;
  external: boolean;
}

function normalizeEndpoint(pathname: string): string {
  return pathname
    .replace(/\/ses-[a-z0-9]+/gi, '/:sessionSlug')
    .replace(/\/usr-[a-z0-9]+/gi, '/:userSlug')
    .replace(
      /\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi,
      '/:uuid',
    )
    .replace(/\/[0-9a-f]{24,}/gi, '/:id');
}

class Recorder {
  private readonly client: CDPSession;
  private active = false;
  private records = new Map<string, NetRecord>();
  private ended = new Set<string>();
  private servingFromCache = new Set<string>();
  private allExternal = new Set<string>();
  private mode: 'read' | 'polling' = 'read';
  private readonly origin: string;

  constructor(client: CDPSession, origin: string) {
    this.client = client;
    this.origin = origin;
  }

  static async create(client: CDPSession, origin: string): Promise<Recorder> {
    const recorder = new Recorder(client, origin);
    await recorder.install();
    return recorder;
  }

  private async install(): Promise<void> {
    await this.client.send('Network.enable');
    this.client.on('Network.requestWillBeSent', (params: unknown) => {
      const event = params as {
        requestId?: string;
        type?: string;
        request?: {
          url?: string;
          method?: string;
          headers?: Record<string, unknown>;
        };
      };
      const url = String(event.request?.url ?? '');
      let parsedUrl: URL | null = null;
      try {
        parsedUrl = new URL(url);
      } catch {
        parsedUrl = null;
      }
      // Ignore browser-local pseudo requests (data:, blob:, about:) so they are
      // not counted as network traffic or external origin calls.
      if (
        !parsedUrl ||
        (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:')
      ) {
        return;
      }
      if (parsedUrl.origin !== this.origin) {
        this.allExternal.add(`${parsedUrl.origin}${parsedUrl.pathname}`);
      }
      if (!this.active) return;
      const headers: Record<string, string> = {};
      for (const [key, value] of Object.entries(event.request?.headers ?? {})) {
        headers[String(key).toLowerCase()] = String(value);
      }
      const record: NetRecord = {
        id: String(event.requestId),
        url,
        method: String(event.request?.method ?? 'GET').toUpperCase(),
        resourceType: String(event.type ?? 'Other'),
        requestHeaders: headers,
        startMono: performance.now(),
        startWall: Date.now(),
        status: null,
        mimeType: '',
        fromDiskCache: false,
        fromServiceWorker: false,
        servedFromCache: false,
        responseHeaders: {},
        responseTiming: null,
        failed: false,
        errorText: null,
        finishedMono: null,
        wireBytes: null,
        beforeContent: false,
        category: 'other',
        endpoint: '',
        error: false,
        external: false,
      };
      this.records.set(record.id, record);
    });
    this.client.on('Network.requestServedFromCache', (params: unknown) => {
      const event = params as { requestId?: string };
      this.servingFromCache.add(String(event.requestId));
    });
    this.client.on('Network.responseReceived', (params: unknown) => {
      const event = params as {
        requestId?: string;
        response?: {
          status?: number;
          mimeType?: string;
          fromDiskCache?: boolean;
          fromServiceWorker?: boolean;
          headers?: Record<string, string>;
          timing?: unknown;
        };
      };
      const record = this.records.get(String(event.requestId));
      if (!record) return;
      const response = event.response ?? {};
      record.status =
        typeof response.status === 'number' ? response.status : null;
      record.mimeType = String(response.mimeType ?? '');
      record.fromDiskCache = Boolean(response.fromDiskCache);
      record.fromServiceWorker = Boolean(response.fromServiceWorker);
      record.responseHeaders = response.headers ?? {};
      record.responseTiming = response.timing ?? null;
    });
    this.client.on('Network.loadingFinished', (params: unknown) => {
      const event = params as {
        requestId?: string;
        encodedDataLength?: number;
      };
      const id = String(event.requestId);
      const record = this.records.get(id);
      if (!record) return;
      record.finishedMono = performance.now();
      record.wireBytes =
        typeof event.encodedDataLength === 'number' &&
        Number.isFinite(event.encodedDataLength)
          ? event.encodedDataLength
          : null;
      this.ended.add(id);
    });
    this.client.on('Network.loadingFailed', (params: unknown) => {
      const event = params as { requestId?: string; errorText?: string };
      const id = String(event.requestId);
      const record = this.records.get(id);
      if (!record) return;
      record.failed = true;
      record.errorText = String(event.errorText ?? 'failed');
      record.finishedMono = performance.now();
      record.error = true;
      this.ended.add(id);
    });
    await this.client.send('Network.setCacheDisabled', {
      cacheDisabled: false,
    });
  }

  beginWindow(mode: 'read' | 'polling' = 'read'): void {
    this.records.clear();
    this.ended.clear();
    this.servingFromCache.clear();
    this.mode = mode;
    this.active = true;
  }

  inFlightCount(): number {
    let count = 0;
    for (const record of this.records.values()) {
      if (!this.ended.has(record.id)) count += 1;
    }
    return count;
  }

  externalRequests(): string[] {
    return [...this.allExternal].filter(
      (value) => !value.includes('/api/health'),
    );
  }

  finishWindow(contentReadyMono: number): {
    records: NetRecord[];
    summary: {
      counts: Record<string, number>;
      bytes: Record<string, number>;
      errors: number;
      failed: number;
      totalRequests: number;
      totalBytes: number;
      missingBytes: number;
      cacheServed: number;
      cacheDisk: number;
      cacheMemory: number;
      authValidation: number;
      mutationRequests: number;
      endpointCounts: Record<
        string,
        { count: number; bytes: number; errors: number; statuses: string[] }
      >;
      prefetchRequests: number;
      beforeContentJson: number;
      afterContentJson: number;
      beforeContentBytes: number;
      afterContentBytes: number;
      external: number;
      accessBatches: Array<{
        encodedQueryLength: number;
        identifierCount: number;
        categoryCounts: Record<string, number>;
        failed: boolean;
        error: boolean;
      }>;
    };
  } {
    this.active = false;
    const records = [...this.records.values()];
    const counts: Record<string, number> = {};
    const bytes: Record<string, number> = {};
    const endpointCounts: Record<
      string,
      { count: number; bytes: number; errors: number; statuses: string[] }
    > = {};
    let errors = 0;
    let failed = 0;
    let totalBytes = 0;
    let missingBytes = 0;
    let cacheServed = 0;
    let cacheDisk = 0;
    let cacheMemory = 0;
    let authValidation = 0;
    let mutationRequests = 0;
    let prefetchRequests = 0;
    let beforeContentJson = 0;
    let afterContentJson = 0;
    let beforeContentBytes = 0;
    let afterContentBytes = 0;
    let external = 0;
    let parsedOrigin = '';
    try {
      parsedOrigin = new URL(baseUrl).origin;
    } catch {
      parsedOrigin = '';
    }
    for (const record of records) {
      let parsed: URL;
      try {
        parsed = new URL(record.url);
      } catch {
        record.category = 'other';
        record.endpoint = record.url;
        continue;
      }
      record.endpoint = normalizeEndpoint(parsed.pathname);
      record.external =
        (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
        parsed.origin !== parsedOrigin;
      if (record.external) external += 1;
      const headers = record.requestHeaders;
      const isRsc = headers.rsc === '1' || parsed.searchParams.has('_rsc');
      const isPrefetch =
        headers['next-router-prefetch'] === '1' ||
        headers['next-router-prefetch'] === 'true' ||
        headers['x-nextjs-prefetch'] === '1';
      const type = record.resourceType.toLowerCase();
      const method = record.method;
      const isApi = parsed.pathname.startsWith('/api/');
      let category: string;
      if (isRsc) {
        category = isPrefetch ? 'rsc_prefetch' : 'rsc';
      } else if (type === 'document') {
        category = 'document';
      } else if (isApi) {
        if (method !== 'GET') {
          category = 'mutation';
          mutationRequests += 1;
        } else if (parsed.pathname.startsWith('/api/auth/')) {
          category = 'json_auth';
          authValidation += 1;
        } else if (parsed.pathname === '/api/v1/me/access') {
          category = 'json_access';
        } else if (isPrefetch) {
          category = 'json_prefetch';
          prefetchRequests += 1;
        } else if (
          this.mode === 'polling' &&
          /\/api\/v1\/sessions\/[^/]+\/(result|status)$/.test(parsed.pathname)
        ) {
          category = 'json_polling';
        } else {
          category = 'json_data';
        }
      } else if (
        ['media', 'image'].includes(type) ||
        /\.(mp3|wav|ogg|mp4|webm)$/i.test(parsed.pathname)
      ) {
        category = 'media';
      } else if (
        ['script', 'stylesheet', 'font'].includes(type) ||
        parsed.pathname.startsWith('/_next/static/')
      ) {
        category = 'asset';
      } else if (type === 'fetch' || type === 'xhr') {
        category = 'other';
      } else {
        category = 'asset';
      }
      record.category = category;
      record.beforeContent = record.startMono <= contentReadyMono;
      record.error =
        record.failed ||
        record.status === null ||
        (record.status !== null && record.status >= 400);
      counts[category] = (counts[category] ?? 0) + 1;
      if (record.wireBytes === null) {
        if (!record.fromDiskCache && !record.servedFromCache) missingBytes += 1;
      } else {
        totalBytes += record.wireBytes;
        bytes[category] = (bytes[category] ?? 0) + record.wireBytes;
        if (record.beforeContent) beforeContentBytes += record.wireBytes;
        else afterContentBytes += record.wireBytes;
      }
      if (record.error) errors += 1;
      if (record.failed) failed += 1;
      if (this.servingFromCache.has(record.id) || record.fromDiskCache) {
        cacheServed += 1;
        if (record.fromDiskCache) cacheDisk += 1;
        else cacheMemory += 1;
      }
      if (category.startsWith('json_') && category !== 'json_access') {
        if (
          category === 'json_auth' ||
          category === 'json_polling' ||
          category === 'json_data' ||
          category === 'json_prefetch'
        ) {
          if (record.beforeContent) beforeContentJson += 1;
          else afterContentJson += 1;
        }
      }
      const key = `${category} ${method} ${record.endpoint}`;
      const item = endpointCounts[key] ?? {
        count: 0,
        bytes: 0,
        errors: 0,
        statuses: [],
      };
      item.count += 1;
      item.bytes += record.wireBytes ?? 0;
      if (record.error) item.errors += 1;
      const statusText = record.failed
        ? 'FAILED'
        : String(record.status ?? 'none');
      if (!item.statuses.includes(statusText)) item.statuses.push(statusText);
      endpointCounts[key] = item;
    }
    const accessBatches = records
      .filter((record) => record.category === 'json_access')
      .map((record) => {
        const url = new URL(record.url);
        const categoryCounts: Record<string, number> = {};
        let identifierCount = 0;
        for (const name of [
          'unitSlugs',
          'scenarioRefs',
          'bannerIds',
          'resultSlugs',
        ]) {
          const raw = url.searchParams.get(name);
          const count = raw ? raw.split(',').filter(Boolean).length : 0;
          if (count > 0) categoryCounts[name] = count;
          identifierCount += count;
        }
        return {
          encodedQueryLength: url.search.length,
          identifierCount,
          categoryCounts,
          failed: record.failed,
          error: record.error,
        };
      });
    return {
      records,
      summary: {
        counts,
        bytes,
        errors,
        failed,
        totalRequests: records.length,
        totalBytes,
        missingBytes,
        cacheServed,
        cacheDisk,
        cacheMemory,
        authValidation,
        mutationRequests,
        endpointCounts,
        prefetchRequests,
        beforeContentJson,
        afterContentJson,
        beforeContentBytes,
        afterContentBytes,
        external,
        accessBatches,
      },
    };
  }
}

// ---------------------------------------------------------------------------
// System sampler (app PID tree + Postgres container cgroup)
// ---------------------------------------------------------------------------
interface SystemSampleRow {
  timestamp: string;
  appPids: number;
  appRssKb: number;
  appCpuSeconds: number;
  appCpuPct: number;
  pgCpuUsec: number;
  pgMemBytes: number;
  pgMemPeakBytes: number;
}

function parsePsTime(value: string): number {
  const parts = value.trim().split(':').map(Number);
  if (parts.some((part) => Number.isNaN(part))) return 0;
  if (parts.length === 3) return parts[0]! * 3600 + parts[1]! * 60 + parts[2]!;
  if (parts.length === 2) return parts[0]! * 60 + parts[1]!;
  return parts[0] ?? 0;
}

function readPs(): Array<{
  pid: number;
  ppid: number;
  rss: number;
  cpuSeconds: number;
  cpuPct: number;
}> {
  const result = Bun.spawnSync(['ps', '-axo', 'pid=,ppid=,rss=,time=,pcpu='], {
    stdout: 'pipe',
    stderr: 'pipe',
  });
  const rows = result.stdout.toString().split('\n');
  const parsed: Array<{
    pid: number;
    ppid: number;
    rss: number;
    cpuSeconds: number;
    cpuPct: number;
  }> = [];
  for (const row of rows) {
    const match = row
      .trim()
      .match(/^(\d+)\s+(\d+)\s+(\d+)\s+(\S+)\s+([\d.]+)$/);
    if (!match) continue;
    parsed.push({
      pid: Number(match[1]),
      ppid: Number(match[2]),
      rss: Number(match[3]),
      cpuSeconds: parsePsTime(match[4]!),
      cpuPct: Number(match[5]),
    });
  }
  return parsed;
}

function appProcessTree(rootPid: number): {
  pids: number[];
  rssKb: number;
  cpuSeconds: number;
  cpuPct: number;
} {
  const rows = readPs();
  const children = new Map<number, number[]>();
  for (const row of rows) {
    const list = children.get(row.ppid) ?? [];
    list.push(row.pid);
    children.set(row.ppid, list);
  }
  const seen = new Set<number>();
  const stack = [rootPid];
  while (stack.length > 0) {
    const current = stack.pop()!;
    if (seen.has(current)) continue;
    seen.add(current);
    for (const child of children.get(current) ?? []) stack.push(child);
  }
  let rssKb = 0;
  let cpuSeconds = 0;
  let cpuPct = 0;
  for (const row of rows) {
    if (!seen.has(row.pid)) continue;
    rssKb += row.rss;
    cpuSeconds += row.cpuSeconds;
    cpuPct += row.cpuPct;
  }
  return { pids: [...seen], rssKb, cpuSeconds, cpuPct };
}

function readPostgresCgroup(): {
  cpuUsec: number;
  memBytes: number;
  memPeakBytes: number;
} | null {
  const result = Bun.spawnSync(
    [
      'docker',
      'exec',
      R04_POSTGRES_CONTAINER,
      'sh',
      '-c',
      'cat /sys/fs/cgroup/cpu.stat /sys/fs/cgroup/memory.current /sys/fs/cgroup/memory.peak 2>/dev/null',
    ],
    { stdout: 'pipe', stderr: 'pipe' },
  );
  if (result.exitCode !== 0) return null;
  const text = result.stdout.toString();
  const usage = text.match(/usage_usec\s+(\d+)/);
  const lines = text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => /^\d+$/.test(line));
  const memBytes = Number(lines[0] ?? 0);
  const memPeakBytes = Number(lines[1] ?? lines[0] ?? 0);
  return {
    cpuUsec: usage ? Number(usage[1]) : 0,
    memBytes,
    memPeakBytes,
  };
}

class SystemSampler {
  private timer: ReturnType<typeof setInterval> | null = null;
  private fastTimer: ReturnType<typeof setInterval> | null = null;
  private lastApp = {
    pids: [] as number[],
    rssKb: 0,
    cpuSeconds: 0,
    cpuPct: 0,
  };
  private lastPg = { cpuUsec: 0, memBytes: 0, memPeakBytes: 0 };
  private pgTick = 0;
  readonly rows: SystemSampleRow[] = [];
  private readonly rootPid: number;
  private startMono = performance.now();

  constructor(rootPid: number) {
    this.rootPid = rootPid;
  }

  start(): void {
    this.rows.length = 0;
    this.startMono = performance.now();
    this.lastApp = appProcessTree(this.rootPid);
    this.lastPg = readPostgresCgroup() ?? this.lastPg;
    this.fastTimer = setInterval(() => this.sampleApp(), 250);
    this.timer = setInterval(() => this.samplePg(), 1000);
    this.sampleApp();
  }

  private sampleApp(): void {
    try {
      this.lastApp = appProcessTree(this.rootPid);
    } catch {
      // keep previous sample
    }
    this.push();
  }

  private samplePg(): void {
    this.pgTick += 1;
    try {
      const next = readPostgresCgroup();
      if (next) this.lastPg = next;
    } catch {
      // keep previous sample
    }
    this.push();
  }

  private push(): void {
    this.rows.push({
      timestamp: new Date().toISOString(),
      appPids: this.lastApp.pids.length,
      appRssKb: this.lastApp.rssKb,
      appCpuSeconds: this.lastApp.cpuSeconds,
      appCpuPct: Number(this.lastApp.cpuPct.toFixed(2)),
      pgCpuUsec: this.lastPg.cpuUsec,
      pgMemBytes: this.lastPg.memBytes,
      pgMemPeakBytes: this.lastPg.memPeakBytes,
    });
  }

  stop(): void {
    if (this.fastTimer) clearInterval(this.fastTimer);
    if (this.timer) clearInterval(this.timer);
    this.fastTimer = null;
    this.timer = null;
    this.sampleApp();
  }

  summary(): Record<string, unknown> {
    const rows = this.rows;
    const first = rows[0];
    const last = rows[rows.length - 1];
    const durationS = Math.max(
      0.001,
      (performance.now() - this.startMono) / 1000,
    );
    const appCpuDelta =
      last && first ? Math.max(0, last.appCpuSeconds - first.appCpuSeconds) : 0;
    const pgCpuDeltaUsec =
      last && first ? Math.max(0, last.pgCpuUsec - first.pgCpuUsec) : 0;
    const appRssValues = rows.map((row) => row.appRssKb);
    const pgMemValues = rows.map((row) => row.pgMemBytes);
    return {
      samples: rows.length,
      durationS: Number(durationS.toFixed(2)),
      app: {
        pids: last?.appPids ?? 0,
        rssBaselineKb: appRssValues[0] ?? 0,
        rssPeakKb: Math.max(0, ...appRssValues),
        cpuSeconds: Number(appCpuDelta.toFixed(2)),
        cpuUtilizationPct: Number(((appCpuDelta / durationS) * 100).toFixed(2)),
        cpuPctSamplePeak: Math.max(0, ...rows.map((row) => row.appCpuPct)),
      },
      postgres: {
        memBaselineBytes: pgMemValues[0] ?? 0,
        memPeakObservedBytes: Math.max(0, ...pgMemValues),
        cgroupMemoryPeakBytes: last?.pgMemPeakBytes ?? 0,
        cpuSeconds: Number((pgCpuDeltaUsec / 1_000_000).toFixed(2)),
        cpuUtilizationPct: Number(
          ((pgCpuDeltaUsec / 1_000_000 / durationS) * 100).toFixed(2),
        ),
      },
    };
  }
}

// ---------------------------------------------------------------------------
// Playwright helpers
// ---------------------------------------------------------------------------
interface ObservationResult {
  snapshot: R04Label;
  suite: 'main' | 'extra_cold' | 'slow_network' | 'reconnect' | 'polling';
  scenario: string;
  journey: string;
  role: 'student' | 'lecturer';
  condition: 'cold' | 'warm';
  repetition: number;
  step: string;
  stepIndex: number;
  navType: string;
  fromUrl: string;
  toUrl: string;
  status: 'ok' | 'failed';
  error: string;
  startedAt: string;
  finishedAt: string;
  contentReadyMs: number;
  settledMs: number;
  settleTimedOut: boolean;
  contentValid: boolean;
  counts: Record<string, number>;
  bytes: Record<string, number>;
  jsonEndpointCounts: Record<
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
  extra?: Record<string, unknown>;
}

type StepAction = (page: Page, context: BrowserContext) => Promise<unknown>;
type StepAssert = (page: Page) => Promise<unknown>;

interface StepDef {
  id: string;
  navType: string;
  action: StepAction;
  assert: StepAssert;
  toUrl: (page: Page) => string;
  freshnessWindowMs?: number;
  extra?: () => Promise<Record<string, unknown>>;
}

interface JourneyDef {
  id: string;
  role: 'student' | 'lecturer';
  account: 'studentA' | 'studentB' | 'lecturer';
  freshnessWindowMs: number;
  startUrl: string;
  coldStart: (page: Page) => Promise<unknown>;
  preWarm?: (page: Page, context: BrowserContext) => Promise<unknown>;
  warmStart: (page: Page, context: BrowserContext) => Promise<unknown>;
  steps: StepDef[];
}

async function waitVisible(
  page: Page,
  selector: string,
  timeout = STEP_TIMEOUT_MS,
): Promise<void> {
  await page
    .locator(selector)
    .filter({ visible: true })
    .first()
    .waitFor({ state: 'visible', timeout });
}

async function waitText(
  page: Page,
  text: string,
  timeout = STEP_TIMEOUT_MS,
): Promise<void> {
  await page
    .locator('main')
    .getByText(text, { exact: true })
    .filter({ visible: true })
    .first()
    .waitFor({ state: 'visible', timeout });
}

async function waitHeading(
  page: Page,
  name: string,
  timeout = STEP_TIMEOUT_MS,
): Promise<void> {
  await page
    .getByRole('heading', { level: 1, name, exact: true })
    .filter({ visible: true })
    .first()
    .waitFor({ state: 'visible', timeout });
}

async function waitPath(
  page: Page,
  path: string,
  timeout = STEP_TIMEOUT_MS,
): Promise<void> {
  await page.waitForURL((url) => url.pathname === path, { timeout });
}

async function clickVisibleHref(
  page: Page,
  hrefPrefixOrExact: string,
  exact = false,
): Promise<void> {
  const selector = exact
    ? `a[href="${hrefPrefixOrExact}"], a[href="${hrefPrefixOrExact}?locale=en"], a[href="${hrefPrefixOrExact}?locale=id"]`
    : `a[href^="${hrefPrefixOrExact}"]`;
  const link = page.locator(selector).filter({ visible: true }).first();
  await link.waitFor({ state: 'visible', timeout: STEP_TIMEOUT_MS });
  await link.click();
}

async function clickNav(page: Page, path: string): Promise<void> {
  await clickVisibleHref(page, path, true);
}

async function waitForNetworkQuiet(
  recorder: Recorder,
  idleMs = SETTLE_IDLE_MS,
  maxMs = SETTLE_MAX_MS,
): Promise<{ timedOut: boolean }> {
  const start = performance.now();
  let quietStart: number | null = null;
  while (performance.now() - start < maxMs) {
    if (recorder.inFlightCount() === 0) {
      quietStart ??= performance.now();
      if (performance.now() - quietStart >= idleMs) return { timedOut: false };
    } else {
      quietStart = null;
    }
    await Bun.sleep(20);
  }
  return { timedOut: true };
}

// ---------------------------------------------------------------------------
// Content assertions
// ---------------------------------------------------------------------------
const E2E_UNIT_TITLES = [
  'Benchmark Checkout Courtesy',
  'Benchmark Spa Welcome',
  'Catch the Point Lab',
  'Menu Talk',
  'Telephone Courtesy',
  'Vocab Focus Lab',
] as const;

async function assertStudentDashboard(
  page: Page,
  name: string = fixture.studentA.name,
): Promise<void> {
  await waitPath(page, '/app');
  await waitHeading(page, `Welcome, ${name}`);
  await waitText(page, 'Continue learning');
  await waitText(page, 'Telephone Courtesy');
}

async function assertStudentCatalog(page: Page): Promise<void> {
  await waitPath(page, '/app/learning');
  await waitHeading(page, 'Learning Catalog');
  await waitText(page, 'Available units');
  for (const title of E2E_UNIT_TITLES) {
    await waitText(page, title);
  }
  const visibleCount = await page.evaluate(() => {
    const hrefs = new Set<string>();
    for (const anchor of Array.from(document.querySelectorAll('a'))) {
      const element = anchor as HTMLElement;
      if (element.offsetParent === null) continue;
      const href = anchor.getAttribute('href') ?? '';
      const match = /^\/app\/learning\/([^/?#]+)/.exec(href);
      if (!match) continue;
      hrefs.add(match[1]!);
    }
    return hrefs.size;
  });
  if (visibleCount !== 6) {
    throw new Error(`Expected 6 visible catalog units, got ${visibleCount}`);
  }
}

async function assertUnitDetail(page: Page): Promise<void> {
  await waitPath(page, '/app/learning/telephone-courtesy');
  await waitHeading(page, 'Telephone Courtesy');
  await waitText(page, 'Taking a Reservation by Phone');
  await waitVisible(page, 'a[href*="/reservation-call/conversation"]');
  await waitVisible(page, 'a[href*="/reservation-call/activity"]');
}

async function assertConversationIntro(page: Page): Promise<void> {
  await waitPath(
    page,
    '/app/learning/telephone-courtesy/reservation-call/conversation',
  );
  await waitHeading(page, 'Taking a Reservation by Phone');
  await waitText(page, 'Scenario brief and open rules');
  await waitVisible(page, 'button:has-text("Start conversation")');
}

async function assertActivityPractice(page: Page): Promise<void> {
  await waitPath(
    page,
    '/app/learning/telephone-courtesy/reservation-call/activity',
  );
  await waitHeading(page, 'Taking a Reservation by Phone');
  await waitVisible(page, 'button:has-text("Start Catch the Point")');
  await waitText(page, 'Five-question structure');
}

async function assertStudentHistory(page: Page): Promise<void> {
  await waitPath(page, '/app/history');
  await waitHeading(page, 'Learning History');
  await waitVisible(page, `a[href*="/app/history/${STUDENT_B_COMPLETED}"]`);
}

async function assertStudentResultDetail(page: Page): Promise<void> {
  await waitPath(page, `/app/history/${STUDENT_B_COMPLETED}`);
  await waitHeading(page, 'Taking a Reservation by Phone');
  await waitText(page, '72.5');
  await waitText(page, 'B1');
}

async function assertLecturerOverview(page: Page): Promise<void> {
  await waitPath(page, '/admin');
  await waitHeading(page, `Signed in as ${R04_LECTURER.name}`);
  await waitText(page, 'Published units');
  await waitText(page, 'Total sessions');
}

async function assertUnitManagement(page: Page): Promise<void> {
  await waitPath(page, '/admin/learning');
  await waitHeading(page, 'Learning Management');
  await waitVisible(page, 'a[href^="/admin/learning/telephone-courtesy"]');
  await waitText(page, '[SYNTHETIC] Telephone Courtesy');
}

async function assertLecturerResults(page: Page): Promise<void> {
  await waitPath(page, '/admin/results');
  await waitHeading(page, 'Learning Results');
  await waitText(page, 'Filtered pilot session results');
  await waitVisible(page, `a[href*="/admin/results/${STUDENT_B_COMPLETED}"]`);
}

async function assertLecturerResultDetail(page: Page): Promise<void> {
  await waitPath(page, `/admin/results/${STUDENT_B_COMPLETED}`);
  await waitHeading(page, 'Taking a Reservation by Phone');
  await waitText(page, '72.5');
  await waitText(page, 'B1');
  await waitText(page, 'Independent assessment outcome');
}

async function assertUserManagement(page: Page): Promise<void> {
  await waitPath(page, '/admin/users');
  await waitHeading(page, 'User Management');
  const link = page
    .locator('a[href^="/admin/users/usr-"]')
    .filter({ hasText: fixture.studentA.name })
    .filter({ visible: true })
    .first();
  await link.waitFor({ state: 'visible', timeout: STEP_TIMEOUT_MS });
}

async function assertUserDetail(page: Page): Promise<void> {
  await page.waitForURL((url) => url.pathname.startsWith('/admin/users/usr-'), {
    timeout: STEP_TIMEOUT_MS,
  });
  await waitHeading(page, fixture.studentA.name);
  await waitText(page, 'User profile');
  await waitText(page, 'Independent student statistics');
}

async function assertBanners(page: Page): Promise<void> {
  await waitPath(page, '/admin/banners');
  await waitHeading(page, 'Student Banners');
  await waitText(page, R04_BANNER_TITLE);
}

// ---------------------------------------------------------------------------
// Journey definitions
// ---------------------------------------------------------------------------
const RESULTS_QUERY = '?fromDate=2026-12-01&toDate=2026-12-31';

function clickStudentCatalogUnit(page: Page): Promise<void> {
  return clickVisibleHref(page, '/app/learning/telephone-courtesy', false);
}

const journeys: JourneyDef[] = [
  {
    id: 'student_catalog_flow',
    role: 'student',
    account: 'studentA',
    freshnessWindowMs: 20_000,
    startUrl: '/app',
    coldStart: (page) =>
      page.goto(`${baseUrl}/app`, { waitUntil: 'domcontentloaded' }),
    preWarm: async (page) => {
      await clickNav(page, '/app/learning');
      await assertStudentCatalog(page);
    },
    warmStart: (page) => clickNav(page, '/app'),
    steps: [
      {
        id: 'dashboard',
        navType: 'initial_load_or_nav',
        action: async () => {},
        assert: assertStudentDashboard,
        toUrl: () => '/app',
      },
      {
        id: 'catalog',
        navType: 'client_link',
        action: (page) => clickNav(page, '/app/learning'),
        assert: assertStudentCatalog,
        toUrl: () => '/app/learning',
      },
      {
        id: 'unit_detail',
        navType: 'client_link',
        action: clickStudentCatalogUnit,
        assert: assertUnitDetail,
        toUrl: () => '/app/learning/telephone-courtesy',
      },
      {
        id: 'conversation_intro',
        navType: 'client_link',
        action: (page) =>
          clickVisibleHref(
            page,
            '/app/learning/telephone-courtesy/reservation-call/conversation',
          ),
        assert: assertConversationIntro,
        toUrl: () =>
          '/app/learning/telephone-courtesy/reservation-call/conversation',
      },
      {
        id: 'back_to_dashboard',
        navType: 'client_link',
        action: (page) => clickVisibleHref(page, '/app', true),
        assert: assertStudentDashboard,
        toUrl: () => '/app',
      },
    ],
  },
  {
    id: 'student_history_flow',
    role: 'student',
    account: 'studentB',
    freshnessWindowMs: 20_000,
    startUrl: '/app/history',
    coldStart: (page) =>
      page.goto(`${baseUrl}/app/history`, { waitUntil: 'domcontentloaded' }),
    preWarm: async (page) => {
      await clickNav(page, '/app');
      await assertStudentDashboard(page, fixture.studentB.name);
    },
    warmStart: (page) => clickNav(page, '/app/history'),
    steps: [
      {
        id: 'history',
        navType: 'initial_load_or_nav',
        action: async () => {},
        assert: assertStudentHistory,
        toUrl: () => '/app/history',
      },
      {
        id: 'result_detail',
        navType: 'client_link',
        action: (page) =>
          clickVisibleHref(page, `/app/history/${STUDENT_B_COMPLETED}`),
        assert: assertStudentResultDetail,
        toUrl: () => `/app/history/${STUDENT_B_COMPLETED}`,
      },
      {
        id: 'back_to_history',
        navType: 'browser_back',
        action: async (page) => {
          await page.goBack();
        },
        assert: assertStudentHistory,
        toUrl: () => '/app/history',
      },
    ],
  },
  {
    id: 'student_practice_reuse',
    role: 'student',
    account: 'studentA',
    freshnessWindowMs: 20_000,
    startUrl: '/app/learning',
    coldStart: (page) =>
      page.goto(`${baseUrl}/app/learning`, { waitUntil: 'domcontentloaded' }),
    preWarm: async (page) => {
      await clickVisibleHref(page, '/app', true);
      await assertStudentDashboard(page);
    },
    warmStart: (page) => clickNav(page, '/app/learning'),
    steps: [
      {
        id: 'catalog',
        navType: 'initial_load_or_nav',
        action: async () => {},
        assert: assertStudentCatalog,
        toUrl: () => '/app/learning',
      },
      {
        id: 'unit_detail',
        navType: 'client_link',
        action: clickStudentCatalogUnit,
        assert: assertUnitDetail,
        toUrl: () => '/app/learning/telephone-courtesy',
      },
      {
        id: 'conversation_intro',
        navType: 'client_link',
        action: (page) =>
          clickVisibleHref(
            page,
            '/app/learning/telephone-courtesy/reservation-call/conversation',
          ),
        assert: assertConversationIntro,
        toUrl: () =>
          '/app/learning/telephone-courtesy/reservation-call/conversation',
      },
      {
        id: 'back_to_unit',
        navType: 'browser_back',
        action: async (page) => {
          await page.goBack();
        },
        assert: assertUnitDetail,
        toUrl: () => '/app/learning/telephone-courtesy',
      },
      {
        id: 'activity_practice_reuse',
        navType: 'client_link',
        action: (page) =>
          clickVisibleHref(
            page,
            '/app/learning/telephone-courtesy/reservation-call/activity',
          ),
        assert: assertActivityPractice,
        toUrl: () =>
          '/app/learning/telephone-courtesy/reservation-call/activity',
      },
    ],
  },
  {
    id: 'lecturer_overview_flow',
    role: 'lecturer',
    account: 'lecturer',
    freshnessWindowMs: 20_000,
    startUrl: '/admin',
    coldStart: (page) =>
      page.goto(`${baseUrl}/admin`, { waitUntil: 'domcontentloaded' }),
    preWarm: async (page) => {
      await clickNav(page, '/admin/learning');
      await assertUnitManagement(page);
    },
    warmStart: (page) => clickNav(page, '/admin'),
    steps: [
      {
        id: 'overview',
        navType: 'initial_load_or_nav',
        action: async () => {},
        assert: assertLecturerOverview,
        toUrl: () => '/admin',
      },
      {
        id: 'unit_management',
        navType: 'client_link',
        action: (page) => clickNav(page, '/admin/learning'),
        assert: assertUnitManagement,
        toUrl: () => '/admin/learning',
      },
      {
        id: 'back_to_overview',
        navType: 'client_link',
        action: (page) => clickNav(page, '/admin'),
        assert: assertLecturerOverview,
        toUrl: () => '/admin',
      },
    ],
  },
  {
    id: 'lecturer_results_flow',
    role: 'lecturer',
    account: 'lecturer',
    freshnessWindowMs: 20_000,
    startUrl: `/admin/results${RESULTS_QUERY}`,
    coldStart: (page) =>
      page.goto(`${baseUrl}/admin/results${RESULTS_QUERY}`, {
        waitUntil: 'domcontentloaded',
      }),
    preWarm: async (page) => {
      await clickNav(page, '/admin/learning');
      await assertUnitManagement(page);
    },
    warmStart: async (page) => {
      await page.goBack();
    },
    steps: [
      {
        id: 'results_filtered',
        navType: 'initial_load_or_nav',
        action: async () => {},
        assert: assertLecturerResults,
        toUrl: () => `/admin/results${RESULTS_QUERY}`,
      },
      {
        id: 'result_detail',
        navType: 'client_link',
        action: (page) =>
          clickVisibleHref(page, `/admin/results/${STUDENT_B_COMPLETED}`),
        assert: assertLecturerResultDetail,
        toUrl: () => `/admin/results/${STUDENT_B_COMPLETED}`,
      },
      {
        id: 'back_to_results',
        navType: 'browser_back',
        action: async (page) => {
          await page.goBack();
        },
        assert: async (page) => {
          await page.waitForURL(
            (url) =>
              url.pathname === '/admin/results' &&
              url.searchParams.get('fromDate') === '2026-12-01' &&
              url.searchParams.get('toDate') === '2026-12-31',
            { timeout: STEP_TIMEOUT_MS },
          );
          await waitHeading(page, 'Learning Results');
          await waitVisible(
            page,
            `a[href*="/admin/results/${STUDENT_B_COMPLETED}"]`,
          );
          await waitText(page, 'Filtered pilot session results');
        },
        toUrl: () => `/admin/results${RESULTS_QUERY}`,
      },
    ],
  },
  {
    id: 'lecturer_admin_reads',
    role: 'lecturer',
    account: 'lecturer',
    freshnessWindowMs: 20_000,
    startUrl: '/admin/users',
    coldStart: (page) =>
      page.goto(`${baseUrl}/admin/users`, { waitUntil: 'domcontentloaded' }),
    warmStart: (page) => clickNav(page, '/admin/users'),
    steps: [
      {
        id: 'users',
        navType: 'initial_load_or_nav',
        action: async () => {},
        assert: assertUserManagement,
        toUrl: () => '/admin/users',
      },
      {
        id: 'user_detail',
        navType: 'client_link',
        action: async (page) => {
          const link = page
            .locator('a[href^="/admin/users/usr-"]')
            .filter({ hasText: fixture.studentA.name })
            .filter({ visible: true })
            .first();
          await link.waitFor({ state: 'visible', timeout: STEP_TIMEOUT_MS });
          await link.click();
        },
        assert: assertUserDetail,
        toUrl: (page) => new URL(page.url()).pathname,
      },
      {
        id: 'back_to_users',
        navType: 'client_link',
        action: (page) => clickNav(page, '/admin/users'),
        assert: assertUserManagement,
        toUrl: () => '/admin/users',
      },
      {
        id: 'banners',
        navType: 'client_link',
        action: (page) => clickNav(page, '/admin/banners'),
        assert: assertBanners,
        toUrl: () => '/admin/banners',
      },
      {
        id: 'back_to_overview',
        navType: 'client_link',
        action: (page) => clickNav(page, '/admin'),
        assert: assertLecturerOverview,
        toUrl: () => '/admin',
      },
    ],
  },
];

// ---------------------------------------------------------------------------
// Context and observation runner
// ---------------------------------------------------------------------------
async function newAuthedContext(
  browser: Browser,
  account: keyof typeof cookies,
): Promise<{
  context: BrowserContext;
  page: Page;
  cdp: CDPSession;
  recorder: Recorder;
}> {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    locale: 'en-US',
    timezoneId: 'UTC',
    serviceWorkers: 'block',
  });
  await context.addCookies(
    cookies[account].map((cookie) => ({
      name: cookie.name,
      value: cookie.value,
      domain: '127.0.0.1',
      path: '/',
      httpOnly: true,
      secure: false,
      sameSite: 'Lax' as const,
    })),
  );
  const page = await context.newPage();
  page.setDefaultTimeout(STEP_TIMEOUT_MS);
  const cdp = await context.newCDPSession(page);
  const recorder = await Recorder.create(cdp, baseUrl);
  return { context, page, cdp, recorder };
}

interface RunStepOptions {
  recorder: Recorder;
  page: Page;
  context: BrowserContext;
  step: StepDef;
  suite: ObservationResult['suite'];
  scenario: string;
  journey: string;
  role: 'student' | 'lecturer';
  condition: 'cold' | 'warm';
  repetition: number;
  stepIndex: number;
  warmGapMs: number | null;
  freshnessWindowMs: number;
  beforeAction?: () => Promise<void>;
  actionOverride?: StepAction;
  assertOverride?: StepAssert;
  toUrlOverride?: () => string;
  navTypeOverride?: string;
  mode?: 'read' | 'polling';
}

async function measureStep(
  options: RunStepOptions,
): Promise<ObservationResult> {
  const {
    recorder,
    page,
    context,
    step,
    suite,
    scenario,
    journey,
    role,
    condition,
    repetition,
    stepIndex,
    warmGapMs,
    freshnessWindowMs,
  } = options;
  const fromUrl = page.url() ? new URL(page.url()).pathname : '';
  const startedWall = Date.now();
  const startedAt = new Date(startedWall).toISOString();
  const startMono = performance.now();
  recorder.beginWindow(options.mode ?? 'read');
  const sqlStart = await pgStatsSnapshot(databaseName);
  let status: 'ok' | 'failed' = 'ok';
  let errorText = '';
  let contentReadyMono = startMono;
  let settledMono = startMono;
  let settleTimedOut = false;
  let sqlContent = sqlStart;
  let sqlEnd = sqlStart;
  let contentValid = false;
  let toUrl = options.toUrlOverride?.() ?? step.toUrl(page);
  try {
    if (options.beforeAction) await options.beforeAction();
    const action = options.actionOverride ?? step.action;
    await action(page, context);
    const assert = options.assertOverride ?? step.assert;
    await assert(page);
    contentReadyMono = performance.now();
    contentValid = true;
    sqlContent = await pgStatsSnapshot(databaseName);
    const quiet = await waitForNetworkQuiet(recorder);
    settleTimedOut = quiet.timedOut;
    settledMono = performance.now();
    sqlEnd = await pgStatsSnapshot(databaseName);
    toUrl = (() => {
      try {
        return new URL(page.url()).pathname + new URL(page.url()).search;
      } catch {
        return page.url();
      }
    })();
  } catch (error) {
    status = 'failed';
    errorText =
      error instanceof Error
        ? error.message.slice(0, 300)
        : String(error).slice(0, 300);
    contentReadyMono = performance.now();
    sqlContent = await pgStatsSnapshot(databaseName).catch(() => sqlStart);
    settleTimedOut = true;
    settledMono = performance.now();
    sqlEnd = await pgStatsSnapshot(databaseName).catch(() => sqlContent);
    try {
      toUrl = new URL(page.url()).pathname + new URL(page.url()).search;
    } catch {
      toUrl = page.url();
    }
  }
  const { summary } = recorder.finishWindow(contentReadyMono);
  for (const batch of summary.accessBatches) {
    accessBatchObservations.push({
      suite: options.suite,
      scenario: options.scenario,
      journey: options.journey,
      role: options.role,
      condition: options.condition,
      repetition: options.repetition,
      step: options.step.id,
      ...batch,
    });
  }
  const contentReadyMs = Number((contentReadyMono - startMono).toFixed(2));
  const settledMs = Number((settledMono - startMono).toFixed(2));
  const jsonEndpointCounts = Object.fromEntries(
    Object.entries(summary.endpointCounts).filter(
      ([key]) => !key.startsWith('asset ') && !key.startsWith('media '),
    ),
  );
  const result: ObservationResult = {
    snapshot: label,
    suite,
    scenario,
    journey,
    role,
    condition,
    repetition,
    step: step.id,
    stepIndex,
    navType: options.navTypeOverride ?? step.navType,
    fromUrl,
    toUrl,
    status,
    error: errorText,
    startedAt,
    finishedAt: new Date().toISOString(),
    contentReadyMs,
    settledMs,
    settleTimedOut,
    contentValid,
    counts: summary.counts,
    bytes: summary.bytes,
    jsonEndpointCounts,
    metrics: {
      totalRequests: summary.totalRequests,
      totalBytes: summary.totalBytes,
      missingBytes: summary.missingBytes,
      errors: summary.errors,
      failed: summary.failed,
      cacheServed: summary.cacheServed,
      cacheDisk: summary.cacheDisk,
      cacheMemory: summary.cacheMemory,
      authValidation: summary.authValidation,
      mutationRequests: summary.mutationRequests,
      prefetchRequests: summary.prefetchRequests,
      beforeContentJson: summary.beforeContentJson,
      afterContentJson: summary.afterContentJson,
      beforeContentBytes: summary.beforeContentBytes,
      afterContentBytes: summary.afterContentBytes,
      external: summary.external,
      sqlCalls: sqlEnd.calls - sqlStart.calls,
      sqlMs: Number((sqlEnd.execMs - sqlStart.execMs).toFixed(3)),
      initialSqlCalls: sqlContent.calls - sqlStart.calls,
      initialSqlMs: Number((sqlContent.execMs - sqlStart.execMs).toFixed(3)),
      backgroundSqlCalls: sqlEnd.calls - sqlContent.calls,
      backgroundSqlMs: Number((sqlEnd.execMs - sqlContent.execMs).toFixed(3)),
    },
    warmGapMs,
    freshnessWindowMs,
  };
  if (step.extra) {
    try {
      result.extra = await step.extra();
    } catch {
      // optional
    }
  }
  return result;
}

interface JourneyRunRowSet {
  rows: ObservationResult[];
  coldStartedAt: Map<string, number>;
  valid: boolean;
}

async function runJourneyRepetition(
  browser: Browser,
  journey: JourneyDef,
  repetition: number,
  suite: ObservationResult['suite'] = 'main',
  coldOnly = false,
): Promise<JourneyRunRowSet> {
  const rows: ObservationResult[] = [];
  const coldStartedAt = new Map<string, number>();
  let valid = true;
  const account = journey.account;
  const auth = await newAuthedContext(browser, account);
  try {
    // Cold pass
    for (let index = 0; index < journey.steps.length; index += 1) {
      const step = journey.steps[index]!;
      const coldStarted = Date.now();
      const row = await measureStep({
        recorder: auth.recorder,
        page: auth.page,
        context: auth.context,
        step,
        suite,
        scenario: journey.id,
        journey: journey.id,
        role: journey.role,
        condition: 'cold',
        repetition,
        stepIndex: index,
        warmGapMs: null,
        freshnessWindowMs: journey.freshnessWindowMs,
        beforeAction:
          index === 0
            ? async () => {
                await journey.coldStart(auth.page);
              }
            : undefined,
        navTypeOverride: index === 0 ? 'full_load' : step.navType,
        toUrlOverride: undefined,
      });
      coldStartedAt.set(step.id, coldStarted);
      rows.push(row);
      if (row.status !== 'ok') {
        valid = false;
        break;
      }
    }
    // Warm pass in same context/session
    if (valid && !coldOnly) {
      if (journey.preWarm) {
        await journey.preWarm(auth.page, auth.context);
      }
      for (let index = 0; index < journey.steps.length; index += 1) {
        const step = journey.steps[index]!;
        const coldStart = coldStartedAt.get(step.id) ?? Date.now();
        const warmStarted = Date.now();
        const row = await measureStep({
          recorder: auth.recorder,
          page: auth.page,
          context: auth.context,
          step,
          suite,
          scenario: journey.id,
          journey: journey.id,
          role: journey.role,
          condition: 'warm',
          repetition,
          stepIndex: index,
          warmGapMs: warmStarted - coldStart,
          freshnessWindowMs: journey.freshnessWindowMs,
          beforeAction:
            index === 0
              ? async () => {
                  await journey.warmStart(auth.page, auth.context);
                }
              : undefined,
          navTypeOverride: index === 0 ? 'warm_client_nav' : step.navType,
          toUrlOverride: undefined,
        });
        rows.push(row);
        if (row.status !== 'ok') {
          valid = false;
          break;
        }
      }
    }
  } finally {
    await auth.context.close().catch(() => {});
  }
  return { rows, coldStartedAt, valid };
}

// ---------------------------------------------------------------------------
// Supplementary: slow network, disconnect/reconnect, polling
// ---------------------------------------------------------------------------
async function configureThrottle(
  cdp: CDPSession,
  offline: boolean,
): Promise<{
  applied: boolean;
  latencyMs: number;
  downloadThroughput: number;
  uploadThroughput: number;
}> {
  const latencyMs = offline ? 0 : 300;
  const downloadThroughput = offline ? 0 : 250_000;
  const uploadThroughput = offline ? 0 : 250_000;
  try {
    await cdp.send('Network.emulateNetworkConditions', {
      offline,
      latency: latencyMs,
      downloadThroughput,
      uploadThroughput,
      connectionType: offline ? 'none' : 'cellular3g',
    });
    return {
      applied: true,
      latencyMs,
      downloadThroughput,
      uploadThroughput,
    };
  } catch {
    return { applied: false, latencyMs, downloadThroughput, uploadThroughput };
  }
}

async function runSlowNetwork(
  browser: Browser,
  scenario: 'student_catalog' | 'lecturer_overview',
  repetition: number,
): Promise<ObservationResult[]> {
  const rows: ObservationResult[] = [];
  const isStudent = scenario === 'student_catalog';
  const auth = await newAuthedContext(
    browser,
    isStudent ? 'studentA' : 'lecturer',
  );
  try {
    const throttle = await configureThrottle(auth.cdp, false);
    const extra = { throttle };
    const stepCold: StepDef = {
      id: isStudent ? 'catalog_cold' : 'overview_cold',
      navType: 'full_load',
      action: async () => {},
      assert: isStudent ? assertStudentCatalog : assertLecturerOverview,
      toUrl: () => (isStudent ? '/app/learning' : '/admin'),
    };
    const cold = await measureStep({
      recorder: auth.recorder,
      page: auth.page,
      context: auth.context,
      step: stepCold,
      suite: 'slow_network',
      scenario,
      journey: scenario,
      role: isStudent ? 'student' : 'lecturer',
      condition: 'cold',
      repetition,
      stepIndex: 0,
      warmGapMs: null,
      freshnessWindowMs: 20_000,
      beforeAction: async () => {
        await auth.page.goto(
          `${baseUrl}${isStudent ? '/app/learning' : '/admin'}`,
          { waitUntil: 'domcontentloaded' },
        );
      },
    });
    cold.extra = { ...cold.extra, ...extra };
    rows.push(cold);
    if (isStudent) {
      await clickNav(auth.page, '/app');
      await assertStudentDashboard(auth.page);
    } else {
      await clickNav(auth.page, '/admin/learning');
      await assertUnitManagement(auth.page);
    }
    const warm = await measureStep({
      recorder: auth.recorder,
      page: auth.page,
      context: auth.context,
      step: stepCold,
      suite: 'slow_network',
      scenario,
      journey: scenario,
      role: isStudent ? 'student' : 'lecturer',
      condition: 'warm',
      repetition,
      stepIndex: 0,
      warmGapMs: Date.now() - Date.parse(cold.startedAt),
      freshnessWindowMs: 20_000,
      beforeAction: async () => {
        if (isStudent) await clickNav(auth.page, '/app/learning');
        else await clickNav(auth.page, '/admin');
      },
      navTypeOverride: 'warm_client_nav',
    });
    warm.extra = { ...warm.extra, ...extra };
    rows.push(warm);
  } finally {
    await auth.context.close().catch(() => {});
  }
  return rows;
}

async function runReconnect(
  browser: Browser,
  scenario: 'student_catalog' | 'lecturer_learning',
  repetition: number,
): Promise<ObservationResult[]> {
  const rows: ObservationResult[] = [];
  const isStudent = scenario === 'student_catalog';
  const auth = await newAuthedContext(
    browser,
    isStudent ? 'studentA' : 'lecturer',
  );
  try {
    const startPath = isStudent ? '/app/learning' : '/admin/learning';
    const awayPath = isStudent ? '/app' : '/admin';
    const assertContent = isStudent
      ? assertStudentCatalog
      : assertUnitManagement;
    const assertAway = isStudent
      ? assertStudentDashboard
      : assertLecturerOverview;
    const stepLoad: StepDef = {
      id: 'initial_load',
      navType: 'full_load',
      action: async () => {},
      assert: assertContent,
      toUrl: () => startPath,
    };
    rows.push(
      await measureStep({
        recorder: auth.recorder,
        page: auth.page,
        context: auth.context,
        step: stepLoad,
        suite: 'reconnect',
        scenario,
        journey: scenario,
        role: isStudent ? 'student' : 'lecturer',
        condition: 'cold',
        repetition,
        stepIndex: 0,
        warmGapMs: null,
        freshnessWindowMs: 20_000,
        beforeAction: async () => {
          await auth.page.goto(`${baseUrl}${startPath}`, {
            waitUntil: 'domcontentloaded',
          });
        },
      }),
    );
    // Move away (unmeasured) so the start page entry is a client-side revisit.
    await clickNav(auth.page, awayPath);
    await assertAway(auth.page);
    const offlineInfo = await configureThrottle(auth.cdp, true);
    await auth.context.setOffline(true);
    const offlineStarted = performance.now();
    auth.recorder.beginWindow('read');
    const offlineSqlStart = await pgStatsSnapshot(databaseName);
    const offlineStep: StepDef = {
      id: 'offline_revisit',
      navType: 'client_link',
      action: async (page) => {
        const link = page
          .locator(`a[href="${startPath}"], a[href="${startPath}?locale=en"]`)
          .filter({ visible: true })
          .first();
        await link.waitFor({ state: 'visible', timeout: STEP_TIMEOUT_MS });
        await link.click();
      },
      assert: async () => {},
      toUrl: () => startPath,
    };
    let offlineOutcome = 'timeout';
    let offlineContent = false;
    try {
      await offlineStep.action(auth.page, auth.context);
      const deadline = performance.now() + 4000;
      while (performance.now() < deadline) {
        const state = await auth.page.evaluate(() => {
          const mainText = document.querySelector('main')?.textContent ?? '';
          const loading = /loading/i.test(mainText);
          const hasCatalog = mainText.includes('Learning Catalog');
          const hasManagement = mainText.includes('Learning Management');
          const hasError =
            /unable to load|could not load|error|failed|offline|network/i.test(
              mainText,
            );
          return { loading, hasCatalog, hasManagement, hasError };
        });
        if (isStudent && state.hasCatalog) {
          offlineOutcome = 'cached_content_rendered';
          offlineContent = true;
          break;
        }
        if (!isStudent && state.hasManagement) {
          offlineOutcome = 'cached_content_rendered';
          offlineContent = true;
          break;
        }
        if (state.hasError && !state.loading) {
          offlineOutcome = 'error_state_visible';
          break;
        }
        await Bun.sleep(100);
      }
    } catch (error) {
      offlineOutcome = `navigation_error: ${error instanceof Error ? error.message.slice(0, 120) : 'unknown'}`;
    }
    const offlineSettled = performance.now();
    const offlineNet = auth.recorder.finishWindow(offlineSettled);
    const offlineSqlEnd = await pgStatsSnapshot(databaseName);
    rows.push({
      snapshot: label,
      suite: 'reconnect',
      scenario,
      journey: scenario,
      role: isStudent ? 'student' : 'lecturer',
      condition: 'cold',
      repetition,
      step: 'offline_revisit',
      stepIndex: 1,
      navType: 'client_link',
      fromUrl: awayPath,
      toUrl: new URL(auth.page.url()).pathname,
      status: 'ok',
      error: '',
      startedAt: new Date(
        Date.now() - (offlineSettled - offlineStarted),
      ).toISOString(),
      finishedAt: new Date().toISOString(),
      contentReadyMs: Number((offlineSettled - offlineStarted).toFixed(2)),
      settledMs: Number((offlineSettled - offlineStarted).toFixed(2)),
      settleTimedOut: offlineOutcome === 'timeout',
      contentValid: offlineContent,
      counts: offlineNet.summary.counts,
      bytes: offlineNet.summary.bytes,
      jsonEndpointCounts: offlineNet.summary.endpointCounts,
      metrics: {
        totalRequests: offlineNet.summary.totalRequests,
        totalBytes: offlineNet.summary.totalBytes,
        missingBytes: offlineNet.summary.missingBytes,
        errors: offlineNet.summary.errors,
        failed: offlineNet.summary.failed,
        cacheServed: offlineNet.summary.cacheServed,
        cacheDisk: offlineNet.summary.cacheDisk,
        cacheMemory: offlineNet.summary.cacheMemory,
        authValidation: offlineNet.summary.authValidation,
        mutationRequests: offlineNet.summary.mutationRequests,
        prefetchRequests: offlineNet.summary.prefetchRequests,
        beforeContentJson: offlineNet.summary.beforeContentJson,
        afterContentJson: offlineNet.summary.afterContentJson,
        beforeContentBytes: offlineNet.summary.beforeContentBytes,
        afterContentBytes: offlineNet.summary.afterContentBytes,
        external: offlineNet.summary.external,
        sqlCalls: offlineSqlEnd.calls - offlineSqlStart.calls,
        sqlMs: Number(
          (offlineSqlEnd.execMs - offlineSqlStart.execMs).toFixed(3),
        ),
        initialSqlCalls: offlineSqlEnd.calls - offlineSqlStart.calls,
        initialSqlMs: Number(
          (offlineSqlEnd.execMs - offlineSqlStart.execMs).toFixed(3),
        ),
        backgroundSqlCalls: 0,
        backgroundSqlMs: 0,
      },
      warmGapMs: null,
      freshnessWindowMs: 20_000,
      extra: {
        networkOfflineApplied: offlineInfo.applied,
        offlineOutcome,
        cachedContentAvailable: offlineContent,
        mandatoryValidationSkipped: false,
      },
    });
    // Recovery: go online, retry/reload, measure readiness.
    const recoveryStep: StepDef = {
      id: 'reconnect_recovery',
      navType: 'recovery_load',
      action: async () => {},
      assert: assertContent,
      toUrl: () => startPath,
    };
    rows.push(
      await measureStep({
        recorder: auth.recorder,
        page: auth.page,
        context: auth.context,
        step: recoveryStep,
        suite: 'reconnect',
        scenario,
        journey: scenario,
        role: isStudent ? 'student' : 'lecturer',
        condition: 'warm',
        repetition,
        stepIndex: 2,
        warmGapMs: Date.now() - Date.parse(rows[0]!.startedAt),
        freshnessWindowMs: 20_000,
        beforeAction: async () => {
          await configureThrottle(auth.cdp, false);
          await auth.context.setOffline(false);
          await Bun.sleep(400);
          const retry = auth.page
            .getByRole('button', { name: /try again|retry/i })
            .filter({ visible: true });
          if ((await retry.count()) > 0) {
            await retry.first().click();
            await Bun.sleep(300);
          }
          if (new URL(auth.page.url()).pathname !== startPath) {
            for (let attempt = 0; attempt < 3; attempt += 1) {
              try {
                await auth.page.goto(`${baseUrl}${startPath}`, {
                  waitUntil: 'domcontentloaded',
                });
                break;
              } catch (error) {
                if (attempt === 2) throw error;
                await Bun.sleep(300);
              }
            }
          }
        },
        actionOverride: async () => {},
        assertOverride: assertContent,
      }),
    );
    rows[rows.length - 1]!.extra = {
      recoveryMode: 'retry_or_load',
      onlineRestored: true,
      duplicateRequests: `${rows[rows.length - 1]!.metrics.totalRequests}`,
    };
  } finally {
    await auth.context.close().catch(() => {});
  }
  return rows;
}

async function completePendingFixture(
  slug: string,
  score = '68.5',
  cefr = 'B1',
): Promise<void> {
  const sql = new SQL(databaseUrl, { max: 1 });
  try {
    const [row] = (await sql`
      SELECT ar.rubric_version_id
        FROM app.assessment_results AS ar
        JOIN app.practice_sessions AS ps ON ps.id = ar.session_id
       WHERE ps.slug = ${slug}
       LIMIT 1
    `) as { rubric_version_id: string }[];
    if (!row) throw new Error(`Pending fixture assessment missing: ${slug}`);
    await sql`
      UPDATE app.assessment_results AS ar
         SET status = 'completed',
             final_score = ${score}::numeric,
             weighted_mean = ${score}::numeric,
             cefr_level = ${cefr},
             assessed_at = now(),
             feedback_status = 'not_applicable',
             feedback = NULL,
             feedback_at = now(),
             updated_at = now()
        FROM app.practice_sessions AS ps
       WHERE ps.id = ar.session_id
         AND ps.slug = ${slug}
    `;
  } finally {
    await sql.close({ timeout: 1 });
  }
}

async function runPolling(
  browser: Browser,
  repetition: number,
): Promise<ObservationResult[]> {
  const rows: ObservationResult[] = [];
  const pendingSlug = POLLING_SLUGS[repetition - 1];
  if (!pendingSlug) {
    throw new Error(`No pending polling fixture for repetition ${repetition}`);
  }
  const auth = await newAuthedContext(browser, 'studentA');
  try {
    const pendingStep: StepDef = {
      id: 'pending_initial',
      navType: 'full_load',
      action: async () => {},
      assert: async (page) => {
        await waitPath(page, `/app/history/${pendingSlug}`);
        await waitHeading(page, 'Taking a Reservation by Phone');
        await waitText(
          page,
          'Assessment is pending or still processing. No score has been computed.',
        );
      },
      toUrl: () => `/app/history/${pendingSlug}`,
    };
    rows.push(
      await measureStep({
        recorder: auth.recorder,
        page: auth.page,
        context: auth.context,
        step: pendingStep,
        suite: 'polling',
        scenario: 'student_pending_polling',
        journey: 'student_pending_polling',
        role: 'student',
        condition: 'cold',
        repetition,
        stepIndex: 0,
        warmGapMs: null,
        freshnessWindowMs: 0,
        beforeAction: async () => {
          await auth.page.goto(`${baseUrl}/app/history/${pendingSlug}`, {
            waitUntil: 'domcontentloaded',
          });
        },
        mode: 'polling',
      }),
    );

    // Transition fixture pending -> terminal and wait for the polled result to
    // render. The measured window starts at the simulated worker update.
    const terminalStep: StepDef = {
      id: 'pending_to_terminal',
      navType: 'poll_update',
      action: async () => {
        await completePendingFixture(pendingSlug);
      },
      assert: async (page) => {
        await waitText(page, '68.5', 12_000);
        await waitText(page, 'B1', 12_000);
        const pendingCount = await page
          .getByText(
            'Assessment is pending or still processing. No score has been computed.',
          )
          .count();
        if (pendingCount > 0) {
          throw new Error(
            'Pending assessment text remained after terminal transition',
          );
        }
      },
      toUrl: () => `/app/history/${pendingSlug}`,
    };
    const terminalRow = await measureStep({
      recorder: auth.recorder,
      page: auth.page,
      context: auth.context,
      step: terminalStep,
      suite: 'polling',
      scenario: 'student_pending_polling',
      journey: 'student_pending_polling',
      role: 'student',
      condition: 'warm',
      repetition,
      stepIndex: 1,
      warmGapMs: Date.now() - Date.parse(rows[0]!.startedAt),
      freshnessWindowMs: 0,
      mode: 'polling',
    });
    terminalRow.extra = {
      terminalUpdateSimulated: true,
      transitionTrigger: 'test_only_db_update',
      score: '68.5',
      cefr: 'B1',
    };
    rows.push(terminalRow);

    // Observe a short post-terminal window to check polling stops.
    const postStart = performance.now();
    auth.recorder.beginWindow('polling');
    await Bun.sleep(2500);
    await waitForNetworkQuiet(auth.recorder, 200, 1000);
    const post = auth.recorder.finishWindow(performance.now());
    const postResult: ObservationResult = {
      snapshot: label,
      suite: 'polling',
      scenario: 'student_pending_polling',
      journey: 'student_pending_polling',
      role: 'student',
      condition: 'warm',
      repetition,
      step: 'post_terminal_quiet_window',
      stepIndex: 2,
      navType: 'observe_only',
      fromUrl: `/app/history/${pendingSlug}`,
      toUrl: `/app/history/${pendingSlug}`,
      status: 'ok',
      error: '',
      startedAt: new Date(postStart).toISOString(),
      finishedAt: new Date().toISOString(),
      contentReadyMs: 0,
      settledMs: Number((performance.now() - postStart).toFixed(2)),
      settleTimedOut: false,
      contentValid: true,
      counts: post.summary.counts,
      bytes: post.summary.bytes,
      jsonEndpointCounts: Object.fromEntries(
        Object.entries(post.summary.endpointCounts).filter(
          ([key]) => !key.startsWith('asset ') && !key.startsWith('media '),
        ),
      ),
      metrics: {
        totalRequests: post.summary.totalRequests,
        totalBytes: post.summary.totalBytes,
        missingBytes: post.summary.missingBytes,
        errors: post.summary.errors,
        failed: post.summary.failed,
        cacheServed: post.summary.cacheServed,
        cacheDisk: post.summary.cacheDisk,
        cacheMemory: post.summary.cacheMemory,
        authValidation: post.summary.authValidation,
        mutationRequests: post.summary.mutationRequests,
        prefetchRequests: post.summary.prefetchRequests,
        beforeContentJson: post.summary.beforeContentJson,
        afterContentJson: post.summary.afterContentJson,
        beforeContentBytes: post.summary.beforeContentBytes,
        afterContentBytes: post.summary.afterContentBytes,
        external: post.summary.external,
        sqlCalls: 0,
        sqlMs: 0,
        initialSqlCalls: 0,
        initialSqlMs: 0,
        backgroundSqlCalls: 0,
        backgroundSqlMs: 0,
      },
      warmGapMs: null,
      freshnessWindowMs: 0,
      extra: { observationWindowMs: 2500 },
    };
    rows.push(postResult);
  } finally {
    await auth.context.close().catch(() => {});
  }
  return rows;
}

// ---------------------------------------------------------------------------
// CSV output
// ---------------------------------------------------------------------------
function csvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  return `"${text.replace(/"/g, '""')}"`;
}

function observationCsvHeader(): string[] {
  return [
    'snapshot',
    'suite',
    'scenario',
    'journey',
    'role',
    'condition',
    'repetition',
    'step',
    'stepIndex',
    'navType',
    'fromUrl',
    'toUrl',
    'status',
    'error',
    'startedAt',
    'finishedAt',
    'contentReadyMs',
    'settledMs',
    'settleTimedOut',
    'contentValid',
    'totalRequests',
    'totalBytes',
    'missingBytes',
    'errors',
    'failed',
    'cacheServed',
    'cacheDisk',
    'cacheMemory',
    'authValidation',
    'mutationRequests',
    'prefetchRequests',
    'beforeContentJson',
    'afterContentJson',
    'beforeContentBytes',
    'afterContentBytes',
    'externalRequests',
    'sqlCalls',
    'sqlMs',
    'initialSqlCalls',
    'initialSqlMs',
    'backgroundSqlCalls',
    'backgroundSqlMs',
    'warmGapMs',
    'freshnessWindowMs',
    'countsJson',
    'bytesJson',
    'endpointCountsJson',
    'extraJson',
  ];
}

function observationCsvRow(row: ObservationResult): unknown[] {
  return [
    row.snapshot,
    row.suite,
    row.scenario,
    row.journey,
    row.role,
    row.condition,
    row.repetition,
    row.step,
    row.stepIndex,
    row.navType,
    row.fromUrl,
    row.toUrl,
    row.status,
    row.error,
    row.startedAt,
    row.finishedAt,
    row.contentReadyMs,
    row.settledMs,
    row.settleTimedOut,
    row.contentValid,
    row.metrics.totalRequests,
    row.metrics.totalBytes,
    row.metrics.missingBytes,
    row.metrics.errors,
    row.metrics.failed,
    row.metrics.cacheServed,
    row.metrics.cacheDisk,
    row.metrics.cacheMemory,
    row.metrics.authValidation,
    row.metrics.mutationRequests,
    row.metrics.prefetchRequests,
    row.metrics.beforeContentJson,
    row.metrics.afterContentJson,
    row.metrics.beforeContentBytes,
    row.metrics.afterContentBytes,
    row.metrics.external,
    row.metrics.sqlCalls,
    row.metrics.sqlMs,
    row.metrics.initialSqlCalls,
    row.metrics.initialSqlMs,
    row.metrics.backgroundSqlCalls,
    row.metrics.backgroundSqlMs,
    row.warmGapMs,
    row.freshnessWindowMs,
    row.counts,
    row.bytes,
    row.jsonEndpointCounts,
    row.extra ?? null,
  ];
}

function endpointTotalsCsv(rows: ObservationResult[]): string[] {
  const lines = [
    [
      'snapshot',
      'suite',
      'journey',
      'role',
      'condition',
      'step',
      'category',
      'methodAndEndpoint',
      'observations',
      'requests',
      'bytes',
      'errors',
      'statuses',
    ].join(','),
  ];
  const map = new Map<
    string,
    {
      snapshot: string;
      suite: string;
      journey: string;
      role: string;
      condition: string;
      step: string;
      category: string;
      key: string;
      observations: number;
      requests: number;
      bytes: number;
      errors: number;
      statuses: Set<string>;
    }
  >();
  for (const row of rows) {
    for (const [key, value] of Object.entries(row.jsonEndpointCounts)) {
      const [category = '', ...rest] = key.split(' ');
      const methodAndEndpoint = rest.join(' ');
      const mapKey = `${row.suite}|${row.journey}|${row.role}|${row.condition}|${row.step}|${category}|${methodAndEndpoint}`;
      const item = map.get(mapKey) ?? {
        snapshot: row.snapshot,
        suite: row.suite,
        journey: row.journey,
        role: row.role,
        condition: row.condition,
        step: row.step,
        category,
        key: methodAndEndpoint,
        observations: 0,
        requests: 0,
        bytes: 0,
        errors: 0,
        statuses: new Set<string>(),
      };
      item.observations += 1;
      item.requests += value.count;
      item.bytes += value.bytes;
      item.errors += value.errors;
      for (const status of value.statuses) item.statuses.add(status);
      map.set(mapKey, item);
    }
  }
  for (const item of map.values()) {
    lines.push(
      [
        item.snapshot,
        item.suite,
        item.journey,
        item.role,
        item.condition,
        item.step,
        item.category,
        item.key,
        item.observations,
        item.requests,
        item.bytes,
        item.errors,
        [...item.statuses].sort().join('|'),
      ]
        .map((cell) =>
          typeof cell === 'string' ? csvCell(cell) : String(cell),
        )
        .join(','),
    );
  }
  return lines;
}

function systemCsv(rows: SystemSampleRow[]): string[] {
  const lines = [
    'timestamp,appPids,appRssKb,appCpuSeconds,appCpuPct,pgCpuUsec,pgMemBytes,pgMemPeakBytes',
  ];
  for (const row of rows) {
    lines.push(
      [
        row.timestamp,
        row.appPids,
        row.appRssKb,
        row.appCpuSeconds,
        row.appCpuPct,
        row.pgCpuUsec,
        row.pgMemBytes,
        row.pgMemPeakBytes,
      ].join(','),
    );
  }
  return lines;
}

// ---------------------------------------------------------------------------
// Main execution
// ---------------------------------------------------------------------------
const browser = await chromium.launch({
  headless: true,
  args: [
    '--disable-background-timer-throttling',
    '--disable-backgrounding-occluded-windows',
    '--disable-renderer-backgrounding',
  ],
});
const selectedJourneys = ONLY_JOURNEY
  ? journeys.filter((journey) => journey.id === ONLY_JOURNEY)
  : journeys;
if (ONLY_JOURNEY && selectedJourneys.length === 0) {
  throw new Error(`Unknown journey for R04_ONLY_JOURNEY: ${ONLY_JOURNEY}`);
}
const browserVersion = browser.version();
const sampler = new SystemSampler(args.serverPid);
const allRows: ObservationResult[] = [];
const runStartedAt = new Date().toISOString();
let failures = 0;
let systemSummary: Record<string, unknown> = {};
try {
  // Unmeasured warm-up: one cold+warm pass per main journey.
  if (!TARGETED_ONLY) {
    for (const journey of selectedJourneys) {
      const warm = await runJourneyRepetition(browser, journey, -1);
      if (!warm.valid) {
        console.warn(
          `warm-up journey failed: ${journey.id}: ${JSON.stringify(
            warm.rows
              .filter((row) => row.status !== 'ok')
              .map((row) => ({
                step: row.step,
                condition: row.condition,
                error: row.error,
              })),
          )}`,
        );
      }
    }
  }
  if (!ONLY_RECONNECT && !ONLY_JOURNEY) {
    for (const scenario of ['student_catalog', 'lecturer_overview'] as const) {
      await runSlowNetwork(browser, scenario, -1).catch((error) => {
        console.warn(`warm-up slow failed: ${scenario}: ${String(error)}`);
      });
    }
  }
  if (!ONLY_JOURNEY) {
    for (const scenario of ['student_catalog', 'lecturer_learning'] as const) {
      await runReconnect(browser, scenario, -1).catch((error) => {
        console.warn(`warm-up reconnect failed: ${scenario}: ${String(error)}`);
      });
    }
  }
  sampler.start();

  // Main measured journeys.
  if (!TARGETED_ONLY) {
    for (const journey of selectedJourneys) {
      for (let rep = 1; rep <= REPETITIONS; rep += 1) {
        const iteration = await runJourneyRepetition(browser, journey, rep);
        allRows.push(...iteration.rows);
        if (!iteration.valid) {
          failures += 1;
          console.warn(`journey failed: ${journey.id} rep ${rep}`);
        }
        if (rep % 5 === 0) {
          console.log(`[${label}] ${journey.id} ${rep}/${REPETITIONS}`);
        }
      }
    }
  }
  // Extra cold-only catalog cohort (separate from the 20 paired cohort).
  if (!TARGETED_ONLY && !ONLY_JOURNEY) {
    const catalogJourney = journeys.find(
      (journey) => journey.id === 'student_catalog_flow',
    );
    if (!catalogJourney) {
      throw new Error('student_catalog_flow journey is missing');
    }
    for (let rep = 1; rep <= EXTRA_COLD_REPETITIONS; rep += 1) {
      const iteration = await runJourneyRepetition(
        browser,
        catalogJourney,
        REPETITIONS + rep,
        'extra_cold',
        true,
      );
      allRows.push(...iteration.rows);
      if (!iteration.valid) {
        failures += 1;
        console.warn(`extra cold journey failed rep ${rep}`);
      }
      if (rep % 10 === 0) {
        console.log(
          `[${label}] extra_cold student_catalog_flow ${rep}/${EXTRA_COLD_REPETITIONS}`,
        );
      }
    }
  }
  // Targeted slow-network scenarios.
  if (!ONLY_RECONNECT && !ONLY_JOURNEY) {
    for (const scenario of ['student_catalog', 'lecturer_overview'] as const) {
      for (let rep = 1; rep <= TARGETED_REPETITIONS; rep += 1) {
        const rows = await runSlowNetwork(browser, scenario, rep);
        allRows.push(...rows);
        for (const row of rows) if (row.status !== 'ok') failures += 1;
      }
    }
  }
  // Disconnect/reconnect scenarios.
  if (!ONLY_JOURNEY) {
    for (const scenario of ['student_catalog', 'lecturer_learning'] as const) {
      for (let rep = 1; rep <= TARGETED_REPETITIONS; rep += 1) {
        const rows = await runReconnect(browser, scenario, rep);
        allRows.push(...rows);
        for (const row of rows) {
          if (row.status !== 'ok') failures += 1;
        }
      }
    }
  }
  // Mocked pending -> terminal polling scenario.
  if (!ONLY_JOURNEY) {
    const pollingRepetitions = Math.min(
      TARGETED_REPETITIONS,
      POLLING_SLUGS.length,
    );
    for (let rep = 1; rep <= pollingRepetitions; rep += 1) {
      const rows = await runPolling(browser, rep);
      allRows.push(...rows);
      for (const row of rows) {
        if (row.status !== 'ok' && row.step !== 'offline_revisit')
          failures += 1;
      }
    }
  }
} finally {
  sampler.stop();
  systemSummary = sampler.summary();
  await browser.close().catch(() => {});
}
const suffix = label;
const obsCsv = [
  observationCsvHeader().map(csvCell).join(','),
  ...allRows.map((row) => observationCsvRow(row).map(csvCell).join(',')),
].join('\n');
await Bun.write(
  path.join(outDir, `raw-observations-${suffix}.csv`),
  `${obsCsv}\n`,
);
await Bun.write(
  path.join(outDir, `endpoint-totals-${suffix}.csv`),
  `${endpointTotalsCsv(allRows).join('\n')}\n`,
);
await Bun.write(
  path.join(outDir, `raw-system-${suffix}.csv`),
  `${systemCsv(sampler.rows).join('\n')}\n`,
);

const validRows = allRows.filter((row) => row.status === 'ok').length;
const failedRows = allRows.filter((row) => row.status !== 'ok');
const externalRequests: string[] = [];
const accessBatchSummary = {
  snapshot: label,
  generatedAt: new Date().toISOString(),
  totalAccessGets: accessBatchObservations.length,
  failedAccessGets: accessBatchObservations.filter(
    (row) => row.failed || row.error,
  ).length,
  byBatchSize: Object.fromEntries(
    [
      ...new Set(
        accessBatchObservations.map((row) => String(row.identifierCount)),
      ),
    ]
      .sort((a, b) => Number(a) - Number(b))
      .map((size) => [
        size,
        accessBatchObservations.filter(
          (row) => String(row.identifierCount) === size,
        ).length,
      ]),
  ),
  byCategoryCombination: Object.fromEntries(
    [
      ...new Set(
        accessBatchObservations.map(
          (row) =>
            Object.keys(row.categoryCounts as Record<string, number>)
              .sort()
              .join('+') || 'empty',
        ),
      ),
    ]
      .sort()
      .map((combo) => [
        combo,
        accessBatchObservations.filter(
          (row) =>
            (Object.keys(row.categoryCounts as Record<string, number>)
              .sort()
              .join('+') || 'empty') === combo,
        ).length,
      ]),
  ),
  maxEncodedQueryLength: accessBatchObservations.reduce(
    (max, row) => Math.max(max, Number(row.encodedQueryLength ?? 0)),
    0,
  ),
  rows: accessBatchObservations,
};
writeJson(
  path.join(outDir, `access-batching-${suffix}.json`),
  accessBatchSummary,
);
writeJson(path.join(outDir, `measurement-run-${suffix}.json`), {
  snapshot: label,
  commit: label === 'before' ? R04_REF_BEFORE : R04_REF_AFTER,
  database: databaseUrl.replace(/\/\/.*@/, '//***@'),
  baseUrl,
  runStartedAt,
  runFinishedAt: new Date().toISOString(),
  browserVersion,
  repetitions: REPETITIONS,
  extraColdRepetitions: EXTRA_COLD_REPETITIONS,
  targetedRepetitions: TARGETED_REPETITIONS,
  failedJourneyRepetitions: failures,
  totalRows: allRows.length,
  validRows,
  failedRows: failedRows.length,
  failures: failedRows.slice(0, 50).map((row) => ({
    suite: row.suite,
    scenario: row.scenario,
    journey: row.journey,
    condition: row.condition,
    repetition: row.repetition,
    step: row.step,
    error: row.error,
  })),
  externalRequests,
  fixtures: {
    studentBCompletedSession: STUDENT_B_COMPLETED,
    studentAPendingSessions: POLLING_SLUGS,
    catalogUnits: E2E_UNIT_TITLES,
    banner: R04_BANNER_TITLE,
  },
  systemSummary,
  protocol: {
    settleIdleMs: SETTLE_IDLE_MS,
    settleMaxMs: SETTLE_MAX_MS,
    stepTimeoutMs: STEP_TIMEOUT_MS,
    throttling: {
      latencyMs: 300,
      downloadThroughputBytesPerSec: 250_000,
      uploadThroughputBytesPerSec: 250_000,
    },
    byteSource: 'CDP Network.loadingFinished.encodedDataLength (wire bytes)',
    sqlSource: 'pg_stat_statements delta filtered by target database oid',
    cpuMemorySource:
      'ps RSS/CPU-time delta for app PID tree every 250ms; Postgres cgroup v2 cpu.stat/memory.current/memory.peak every 1s',
  },
});
console.log(
  JSON.stringify({
    snapshot: label,
    rows: allRows.length,
    validRows,
    failedRows: failedRows.length,
    failures: failedRows.slice(0, 5),
    outputDir: outDir,
  }),
);
if (failedRows.length > 0) process.exitCode = 1;
