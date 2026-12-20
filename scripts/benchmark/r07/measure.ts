import { spawn, type Subprocess } from 'bun';
import { SQL } from 'bun';
import { openSync } from 'node:fs';
import path from 'node:path';
import {
  chromium,
  type Browser,
  type BrowserContext,
  type Cookie,
  type Page,
} from '@playwright/test';
import {
  R07_EVIDENCE_DEFAULT,
  R07_TEMP_ROOT,
  R07_TEMPLATE_DB,
  baseUrlFor,
  databaseNameFor,
  ensureDir,
  r07DatabaseUrl,
  serverEnvironment,
  worktreeFor,
  type R07Label,
} from './lib';

const STUDENT = {
  email: 'e2e-dashboard-student-a@example.test',
  password: 'QaDashboard!Passw0rd-2026',
} as const;

interface NetRequest {
  readonly startedAt: number;
  readonly url: string;
  readonly method: string;
  readonly kind: 'unit_data' | 'scenario_data' | 'access' | 'rsc' | 'other_api';
  status: number | null;
  failed: boolean;
}

const TARGET_UNIT = 'telephone-courtesy';
const TARGET_SCENARIO = 'reservation-call';
const CATALOG_PATH = '/app/learning';
const UNIT_PATH = `/app/learning/${TARGET_UNIT}`;
const REPETITIONS = Number(process.env.R07_REPS ?? 20);

async function prepareDatabase(label: R07Label): Promise<void> {
  const name = databaseNameFor(label);
  const sql = new SQL(r07DatabaseUrl('postgres'), { max: 1 });
  try {
    await sql.unsafe(
      `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '${R07_TEMPLATE_DB}' AND pid <> pg_backend_pid()`,
    );
    await sql.unsafe(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
    await sql.unsafe(
      `CREATE DATABASE "${name}" TEMPLATE "${R07_TEMPLATE_DB}"`,
    );
  } finally {
    await sql.close({ timeout: 1 });
  }
}

interface ServerHandle {
  process: Subprocess;
  baseUrl: string;
  logPath: string;
}

async function waitForHealth(baseUrl: string): Promise<void> {
  const deadline = Date.now() + 60_000;
  let lastError = '';
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`${baseUrl}/api/health`, {
        signal: AbortSignal.timeout(2000),
      });
      if (response.ok) return;
      lastError = `status ${response.status}`;
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error);
    }
    await Bun.sleep(200);
  }
  throw new Error(`Server at ${baseUrl} did not become healthy: ${lastError}`);
}

async function startServer(label: R07Label): Promise<ServerHandle> {
  const worktree = worktreeFor(label);
  const baseUrl = baseUrlFor(label);
  const logDir = path.join(R07_TEMP_ROOT, label);
  ensureDir(logDir);
  const logPath = path.join(logDir, 'server.log');
  const logFd = openSync(logPath, 'a');
  const env = serverEnvironment(label, baseUrl);
  ensureDir(env.TEMPORARY_EVIDENCE_DIR!);
  const nextBin = path.join(worktree, 'node_modules', '.bin', 'next');
  const child = spawn(
    [
      'bun',
      '--bun',
      nextBin,
      'start',
      '--port',
      String(new URL(baseUrl).port),
      '--hostname',
      '127.0.0.1',
    ],
    {
      cwd: worktree,
      env,
      stdout: logFd,
      stderr: logFd,
      stdin: 'ignore',
    },
  );
  await waitForHealth(baseUrl).catch((error) => {
    child.kill('SIGTERM');
    throw error;
  });
  return { process: child, baseUrl, logPath };
}

async function stopServer(server: ServerHandle): Promise<void> {
  if (server.process.exitCode !== null) return;
  server.process.kill('SIGTERM');
  const deadline = Date.now() + 10_000;
  while (server.process.exitCode === null && Date.now() < deadline) {
    await Bun.sleep(100);
  }
  if (server.process.exitCode === null) {
    server.process.kill('SIGKILL');
    await server.process.exited;
  }
}

type SimpleCookie = Pick<Cookie, 'name' | 'value'>;

async function signIn(baseUrl: string): Promise<SimpleCookie[]> {
  const response = await fetch(`${baseUrl}/api/auth/sign-in/email`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: baseUrl },
    body: JSON.stringify({
      email: STUDENT.email,
      password: STUDENT.password,
    }),
  });
  if (!response.ok) {
    throw new Error(`Sign-in failed with status ${response.status}`);
  }
  return response.headers.getSetCookie().map((raw) => {
    const pair = raw.split(';')[0] ?? '';
    const eq = pair.indexOf('=');
    return { name: pair.slice(0, eq), value: pair.slice(eq + 1) };
  });
}

function classify(url: string): NetRequest['kind'] {
  const pathname = new URL(url).pathname;
  if (pathname === `/api/v1/learning/units/${TARGET_UNIT}`) return 'unit_data';
  if (
    pathname.startsWith(
      `/api/v1/learning/units/${TARGET_UNIT}/scenarios/${TARGET_SCENARIO}`,
    )
  ) {
    return 'scenario_data';
  }
  if (pathname === '/api/v1/me/access') return 'access';
  if (pathname === UNIT_PATH || pathname === CATALOG_PATH) return 'rsc';
  return 'other_api';
}

interface PageTracker {
  readonly requests: NetRequest[];
  byId: Map<unknown, NetRequest>;
  reset(): void;
  snapshot(): NetRequest[];
}

function trackPage(page: Page, baseUrl: string): PageTracker {
  const requests: NetRequest[] = [];
  const byId = new Map<unknown, NetRequest>();
  page.on('request', (request) => {
    const url = request.url();
    if (!url.startsWith(baseUrl)) return;
    if (!url.includes('/api/v1/') && classify(url) !== 'rsc') return;
    const record: NetRequest = {
      startedAt: performance.now(),
      url,
      method: request.method(),
      kind: classify(url),
      status: null,
      failed: false,
    };
    byId.set(request, record);
    requests.push(record);
  });
  page.on('response', (response) => {
    const record = byId.get(response.request());
    if (record) record.status = response.status();
  });
  page.on('requestfailed', (request) => {
    const record = byId.get(request);
    if (record) record.failed = true;
  });
  return {
    requests,
    byId,
    reset() {
      requests.length = 0;
      byId.clear();
    },
    snapshot() {
      return [...requests];
    },
  };
}

async function openCatalog(
  context: BrowserContext,
  baseUrl: string,
): Promise<Page> {
  const page = await context.newPage();
  await page.goto(`${baseUrl}${CATALOG_PATH}`, { waitUntil: 'domcontentloaded' });
  try {
    await page.locator(`a[href^="${UNIT_PATH}"]`).first().waitFor({
      state: 'visible',
      timeout: 15_000,
    });
  } catch (error) {
    const links = await page
      .locator('a')
      .evaluateAll((nodes) => nodes.slice(0, 12).map((n) => n.getAttribute('href')));
    console.log(
      JSON.stringify({
        diagnostic: 'catalog-load-failed',
        url: page.url(),
        title: await page.title(),
        links,
        body: (await page.locator('body').innerText()).slice(0, 500),
      }),
    );
    throw error;
  }
  await page.waitForLoadState('networkidle').catch(() => undefined);
  await page.waitForTimeout(200);
  return page;
}

async function waitUnitSettled(page: Page): Promise<void> {
  await page.waitForURL((url) => url.pathname === UNIT_PATH, {
    timeout: 15_000,
  });
  await page
    .getByRole('heading', { name: 'Telephone Courtesy' })
    .waitFor({ timeout: 10_000 });
  await page
    .getByText('Taking a Reservation by Phone', { exact: true })
    .waitFor({ timeout: 10_000 });
  await page
    .locator(`a[href*="/${TARGET_SCENARIO}/conversation"]`)
    .first()
    .waitFor({ state: 'visible', timeout: 10_000 });
  await page
    .locator(`a[href*="/${TARGET_SCENARIO}/activity"]`)
    .first()
    .waitFor({ state: 'visible', timeout: 10_000 });
}

interface RunRecord {
  readonly intentToSettledMs?: number;
  readonly clickToSettledMs: number;
  readonly requestsBeforeClick: number;
  readonly requests: number;
  readonly unitDataGets: number;
  readonly accessGets: number;
  readonly rscGets: number;
  readonly failedRequests: number;
}

function summarizeRun(
  tracker: PageTracker,
  intentStart: number,
  clickStart: number,
  clickEnd: number,
  settled: number,
): RunRecord {
  const requests = tracker
    .snapshot()
    .filter((r) => r.startedAt >= intentStart && r.startedAt <= settled);
  return {
    intentToSettledMs: settled - intentStart,
    clickToSettledMs: settled - clickStart,
    requestsBeforeClick: requests.filter((r) => r.startedAt < clickStart).length,
    requests: requests.length,
    unitDataGets: requests.filter((r) => r.kind === 'unit_data').length,
    accessGets: requests.filter((r) => r.kind === 'access').length,
    rscGets: requests.filter((r) => r.kind === 'rsc').length,
    failedRequests: requests.filter((r) => r.failed).length,
  };
}

async function scenarioRun(
  browser: Browser,
  baseUrl: string,
  cookies: SimpleCookie[],
  mode: 'no_intent' | 'intent_correct' | 'mixed_wrong_short',
): Promise<RunRecord> {
  const context = await browser.newContext();
  await context.addCookies(
    cookies.map((cookie) => ({ ...cookie, url: baseUrl })),
  );
  try {
    const page = await openCatalog(context, baseUrl);
    const tracker = trackPage(page, baseUrl);
    const target = page.locator(`a[href^="${UNIT_PATH}"]`).first();
    tracker.reset();
    const intentStart = performance.now();
    if (mode === 'no_intent') {
      const clickStart = performance.now();
      await target.click();
      await waitUnitSettled(page);
      const settled = performance.now();
      return summarizeRun(tracker, intentStart, clickStart, settled, settled);
    }
    if (mode === 'intent_correct') {
      await target.hover();
      await page.waitForTimeout(220);
      const clickStart = performance.now();
      await target.click();
      await waitUnitSettled(page);
      const settled = performance.now();
      return summarizeRun(tracker, intentStart, clickStart, settled, settled);
    }
    const other = page
      .locator(`a[href^="/app/learning/"]:not([href^="${UNIT_PATH}"])`)
      .first();
    await other.hover();
    await page.waitForTimeout(80);
    await page.mouse.move(4, 4);
    await page.waitForTimeout(30);
    const clickStart = performance.now();
    await target.click();
    await waitUnitSettled(page);
    const settled = performance.now();
    return summarizeRun(tracker, intentStart, clickStart, settled, settled);
  } finally {
    await context.close();
  }
}

async function probe(
  browser: Browser,
  baseUrl: string,
  cookies: SimpleCookie[],
  name: string,
): Promise<Record<string, unknown>> {
  const context = await browser.newContext({
    hasTouch: name === 'touch',
  });
  await context.addCookies(
    cookies.map((cookie) => ({ ...cookie, url: baseUrl })),
  );
  if (name === 'slow_network' || name === 'save_data') {
    await context.addInitScript(
      ({ type, saveData }) => {
        Object.defineProperty(navigator, 'connection', {
          configurable: true,
          value: { effectiveType: type, saveData },
        });
      },
      {
        type: name === 'slow_network' ? '3g' : '4g',
        saveData: name === 'save_data',
      },
    );
  }
  try {
    const page = await openCatalog(context, baseUrl);
    const tracker = trackPage(page, baseUrl);
    const target = page.locator(`a[href^="${UNIT_PATH}"]`).first();
    tracker.reset();
    if (name === 'hidden_tab') {
      await page.evaluate(() => {
        Object.defineProperty(document, 'visibilityState', {
          configurable: true,
          value: 'hidden',
        });
      });
      await target.hover();
      await page.waitForTimeout(240);
      return {
        name,
        unitDataGetsDuringIntent: tracker
          .snapshot()
          .filter((r) => r.kind === 'unit_data').length,
      };
    }
    if (
      name === 'slow_network' ||
      name === 'save_data' ||
      name === 'offline'
    ) {
      if (name === 'offline') await context.setOffline(true);
      await target.hover();
      await page.waitForTimeout(240);
      const result = {
        name,
        unitDataGetsDuringIntent: tracker
          .snapshot()
          .filter((r) => r.kind === 'unit_data').length,
      };
      if (name === 'offline') {
        await context.setOffline(false);
        await target.hover();
        await page.waitForTimeout(240);
        const onlineGets = tracker
          .snapshot()
          .filter((r) => r.kind === 'unit_data').length;
        return { ...result, unitDataGetsAfterReconnect: onlineGets };
      }
      return result;
    }
    if (name === 'hover_cancel_short') {
      await target.hover();
      await page.waitForTimeout(80);
      await page.mouse.move(4, 4);
      await page.waitForTimeout(180);
      return {
        name,
        unitDataGets: tracker
          .snapshot()
          .filter((r) => r.kind === 'unit_data').length,
        accessGets: tracker
          .snapshot()
          .filter((r) => r.kind === 'access').length,
      };
    }
    if (name === 'keyboard') {
      await target.focus();
      await page.waitForTimeout(220);
      const beforeEnter = tracker
        .snapshot()
        .filter((r) => r.kind === 'unit_data').length;
      await page.keyboard.press('Enter');
      await waitUnitSettled(page);
      return {
        name,
        unitDataGetsBeforeEnter: beforeEnter,
        unitDataGetsTotal: tracker
          .snapshot()
          .filter((r) => r.kind === 'unit_data').length,
        accessGets: tracker
          .snapshot()
          .filter((r) => r.kind === 'access').length,
      };
    }
    if (name === 'touch') {
      await target.dispatchEvent('touchstart');
      await page.waitForTimeout(220);
      return {
        name,
        unitDataGets: tracker
          .snapshot()
          .filter((r) => r.kind === 'unit_data').length,
      };
    }
    if (name === 'revoke_between_intent_and_click') {
      await target.hover();
      await page.waitForTimeout(220);
      const beforeClick = tracker
        .snapshot()
        .filter((r) => r.kind === 'unit_data').length;
      await page.route(
        (url) => url.pathname === '/api/v1/me/access',
        async (route) => {
          await route.fulfill({
            status: 403,
            contentType: 'application/problem+json',
            body: JSON.stringify({
              type: 'about:blank',
              title: 'Forbidden',
              status: 403,
              detail: 'Access revoked between intent and click',
            }),
          });
        },
      );
      await target.click();
      await page.waitForTimeout(800);
      const accessRequests = tracker
        .snapshot()
        .filter((request) => request.kind === 'access');
      return {
        name,
        url: page.url(),
        unitDataGetsBeforeClick: beforeClick,
        accessRequestCount: accessRequests.length,
        accessUrls: [...new Set(accessRequests.map((request) => request.url))],
        accessTiming: accessRequests.slice(0, 8).map((request) => ({
          url: request.url,
          startedAt: request.startedAt,
          status: request.status,
        })),
        scenarioLinksVisible: await page
          .locator(`a[href*="/${TARGET_SCENARIO}/"]`)
          .count(),
        bodySnippet: (await page.locator('body').innerText()).slice(0, 300),
      };
    }
    if (name === 'warm_revisit') {
      await target.click();
      await waitUnitSettled(page);
      await page.goBack();
      await page.locator(`a[href^="${UNIT_PATH}"]`).first().waitFor({
        state: 'visible',
        timeout: 10_000,
      });
      await page.waitForLoadState('networkidle').catch(() => undefined);
      tracker.reset();
      const revisit = page.locator(`a[href^="${UNIT_PATH}"]`).first();
      await revisit.click();
      await waitUnitSettled(page);
      return {
        name,
        unitDataGets: tracker
          .snapshot()
          .filter((r) => r.kind === 'unit_data').length,
        accessGets: tracker
          .snapshot()
          .filter((r) => r.kind === 'access').length,
      };
    }
    throw new Error(`Unknown probe ${name}`);
  } finally {
    await context.close();
  }
}

function percentile(values: number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(
    sorted.length - 1,
    Math.max(0, Math.ceil((p / 100) * sorted.length) - 1),
  );
  return sorted[index]!;
}

function mean(values: number[]): number {
  if (values.length === 0) return 0;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function summarizeRecords(records: RunRecord[]) {
  return {
    samples: records.length,
    intentToSettledP50Ms: Number(
      percentile(
        records.map((r) => r.intentToSettledMs ?? 0),
        50,
      ).toFixed(2),
    ),
    intentToSettledP95Ms: Number(
      percentile(
        records.map((r) => r.intentToSettledMs ?? 0),
        95,
      ).toFixed(2),
    ),
    clickToSettledP50Ms: Number(
      percentile(
        records.map((r) => r.clickToSettledMs),
        50,
      ).toFixed(2),
    ),
    clickToSettledP95Ms: Number(
      percentile(
        records.map((r) => r.clickToSettledMs),
        95,
      ).toFixed(2),
    ),
    meanRequestsBeforeClick: Number(
      mean(records.map((r) => r.requestsBeforeClick)).toFixed(2),
    ),
    meanTotalRequests: Number(
      mean(records.map((r) => r.requests)).toFixed(2),
    ),
    meanUnitDataGets: Number(
      mean(records.map((r) => r.unitDataGets)).toFixed(2),
    ),
    meanAccessGets: Number(mean(records.map((r) => r.accessGets)).toFixed(2)),
    meanRscGets: Number(mean(records.map((r) => r.rscGets)).toFixed(2)),
    failedRequests: records.reduce((sum, r) => sum + r.failedRequests, 0),
  };
}

async function measureLabel(
  label: R07Label,
): Promise<Record<string, unknown>> {
  await prepareDatabase(label);
  const server = await startServer(label);
  const browser = await chromium.launch({ headless: true });
  try {
    const cookies = await signIn(server.baseUrl);
    const workloads: Record<string, RunRecord[]> = {
      no_intent: [],
      intent_correct: [],
      mixed_wrong_short: [],
    };
    for (let i = 0; i < REPETITIONS; i += 1) {
      workloads.no_intent!.push(
        await scenarioRun(browser, server.baseUrl, cookies, 'no_intent'),
      );
      workloads.intent_correct!.push(
        await scenarioRun(
          browser,
          server.baseUrl,
          cookies,
          'intent_correct',
        ),
      );
      workloads.mixed_wrong_short!.push(
        await scenarioRun(
          browser,
          server.baseUrl,
          cookies,
          'mixed_wrong_short',
        ),
      );
    }
    const probes: Record<string, unknown> = {};
    for (const name of [
      'hidden_tab',
      'slow_network',
      'save_data',
      'offline',
      'hover_cancel_short',
      'keyboard',
      'touch',
      'revoke_between_intent_and_click',
      'warm_revisit',
    ]) {
      probes[name] = await probe(browser, server.baseUrl, cookies, name);
    }
    return {
      label,
      baseUrl: server.baseUrl,
      database: databaseNameFor(label),
      repetitions: REPETITIONS,
      workloads: Object.fromEntries(
        Object.entries(workloads).map(([name, records]) => [
          name,
          { summary: summarizeRecords(records), records },
        ]),
      ),
      probes,
    };
  } finally {
    await browser.close();
    await stopServer(server);
  }
}

const evidence =
  process.env.R07_EVIDENCE_OUT ?? R07_EVIDENCE_DEFAULT;
ensureDir(evidence);
const before = await measureLabel('before');
const after = await measureLabel('after');
const result = {
  generatedAt: new Date().toISOString(),
  target: {
    unit: TARGET_UNIT,
    scenario: TARGET_SCENARIO,
    unitPath: UNIT_PATH,
    catalogPath: CATALOG_PATH,
  },
  repetitions: REPETITIONS,
  before,
  after,
  limitations: [
    'Synthetic R04 fixture clone on loopback Postgres; no production provider calls.',
    'Measures browser network/latency only; database SQL timing is covered by R05.',
    'Next Link RSC prefetch remains enabled; TanStack intent prefetch issues only the public unit JSON GET before click.',
  ],
};
await Bun.write(
  path.join(evidence, 'measurement.json'),
  `${JSON.stringify(result, null, 2)}\n`,
);
console.log(JSON.stringify(result, null, 2));
