import {
  chromium,
  type Browser,
  type BrowserContext,
  type Locator,
  type Page,
  type Request,
} from '@playwright/test';
import { performance } from 'node:perf_hooks';
import { R04_STUDENT_A, ensureDir, writeJson, type R04Label } from '../r04/lib';
import { startProductionServer, stopServer } from '../r04/server-process';

const UNIT_PATH = 'telephone-courtesy';
const OTHER_UNIT_PATH = 'menu-talk';
const UNIT_ENDPOINT = `/api/v1/learning/units/${UNIT_PATH}`;
const OTHER_UNIT_ENDPOINT = `/api/v1/learning/units/${OTHER_UNIT_PATH}`;
const CATALOG_URL = '/app/learning';
const HEADING_TIMEOUT = 15_000;

function parseArgs(argv: string[]) {
  let label: R04Label = 'after';
  let outDir = 'docs/chore/caching-refinement/fix-final/benchmark';
  let reps = Number(process.env.R04_INTENT_REPS ?? 10);
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--label') label = argv[++i] as R04Label;
    else if (argv[i] === '--out') outDir = argv[++i] ?? outDir;
    else if (argv[i] === '--reps') reps = Number(argv[++i] ?? reps);
  }
  if (label !== 'before' && label !== 'after') {
    throw new Error('Usage: intent-prefetch-bench.ts --label <before|after>');
  }
  return { label, outDir, reps };
}

interface RequestTiming {
  url: string;
  path: string;
  startedAt: number;
  finishedAt: number | null;
  failedAt: number | null;
  failureText: string | null;
  status: number | null;
  bytes: number;
}

function isTargetEndpoint(path: string): boolean {
  return path === UNIT_ENDPOINT || path === OTHER_UNIT_ENDPOINT;
}

function trackTargetRequests(page: Page) {
  const byRequest = new Map<Request, RequestTiming>();
  const events: RequestTiming[] = [];

  page.on('request', (request) => {
    if (request.method() !== 'GET') return;
    const path = new URL(request.url()).pathname;
    if (!isTargetEndpoint(path)) return;
    const entry: RequestTiming = {
      url: request.url(),
      path,
      startedAt: performance.now(),
      finishedAt: null,
      failedAt: null,
      failureText: null,
      status: null,
      bytes: 0,
    };
    byRequest.set(request, entry);
    events.push(entry);
  });
  page.on('response', (response) => {
    const entry = byRequest.get(response.request());
    if (entry) entry.status = response.status();
  });
  page.on('requestfinished', (request) => {
    const entry = byRequest.get(request);
    if (!entry) return;
    entry.finishedAt = performance.now();
    void request
      .sizes()
      .then((sizes) => {
        entry.bytes = sizes.responseBodySize + sizes.responseHeadersSize;
      })
      .catch(() => undefined);
  });
  page.on('requestfailed', (request) => {
    const entry = byRequest.get(request);
    if (!entry) return;
    entry.failedAt = performance.now();
    entry.failureText = request.failure()?.errorText ?? 'unknown';
  });

  return { events, byRequest };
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

function mean(values: number[]): number {
  if (values.length === 0) return 0;
  return Number(
    (values.reduce((sum, value) => sum + value, 0) / values.length).toFixed(2),
  );
}

async function waitForCondition(
  condition: () => boolean,
  timeoutMs = 5000,
): Promise<boolean> {
  const deadline = performance.now() + timeoutMs;
  while (performance.now() < deadline) {
    if (condition()) return true;
    await Bun.sleep(10);
  }
  return condition();
}

interface StoredCookie {
  name: string;
  value: string;
}

async function signIn(baseUrl: string): Promise<StoredCookie[]> {
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const response = await fetch(`${baseUrl}/api/auth/sign-in/email`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: baseUrl },
      body: JSON.stringify({
        email: R04_STUDENT_A.email,
        password: R04_STUDENT_A.password,
      }),
    });
    if (response.ok) {
      return response.headers.getSetCookie().map((raw) => {
        const pair = raw.split(';')[0] ?? '';
        const eq = pair.indexOf('=');
        return { name: pair.slice(0, eq), value: pair.slice(eq + 1) };
      });
    }
    if (response.status !== 429) {
      throw new Error(`Sign-in failed: ${response.status}`);
    }
    const retryAfter = Number(response.headers.get('retry-after') ?? '1');
    await Bun.sleep(Math.max(250, retryAfter * 1000));
  }
  throw new Error('Sign-in rate limited');
}

async function newContext(
  browser: Browser,
  baseUrl: string,
  cookies: StoredCookie[],
  options: { touch?: boolean } = {},
): Promise<BrowserContext> {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    hasTouch: options.touch ?? false,
  });
  await context.addCookies(
    cookies.map((cookie) => ({
      ...cookie,
      url: baseUrl,
      httpOnly: true,
      secure: false,
      sameSite: 'Lax' as const,
    })),
  );
  return context;
}

async function stableHover(page: Page, link: Locator): Promise<void> {
  await link.scrollIntoViewIfNeeded();
  await page.mouse.move(2, 2);
  await Bun.sleep(200);
  const box = await link.boundingBox();
  if (!box) throw new Error('Link has no bounding box');
  await page.mouse.move(
    Math.round(box.x + box.width / 2),
    Math.round(box.y + box.height / 2),
  );
}

async function openCatalog(page: Page, baseUrl: string): Promise<void> {
  await page.goto(`${baseUrl}${CATALOG_URL}`, {
    waitUntil: 'domcontentloaded',
  });
  await page
    .locator(`a[href^="/app/learning/${UNIT_PATH}"]`)
    .filter({ visible: true })
    .first()
    .waitFor({ state: 'visible', timeout: HEADING_TIMEOUT });
  await page
    .locator(`a[href^="/app/learning/${OTHER_UNIT_PATH}"]`)
    .filter({ visible: true })
    .first()
    .waitFor({ state: 'visible', timeout: HEADING_TIMEOUT });
  await page.waitForLoadState('networkidle').catch(() => undefined);
  await page.waitForFunction(
    () => {
      const link = document.querySelector(
        'a[href^="/app/learning/telephone-courtesy"]',
      );
      if (!link) return false;
      return Object.keys(link).some(
        (key) =>
          key.startsWith('__reactProps$') || key.startsWith('__reactFiber$'),
      );
    },
    undefined,
    { timeout: HEADING_TIMEOUT },
  );
  await page.mouse.move(2, 2);
  await Bun.sleep(100);
}

function linkLocator(page: Page, unitPath: string) {
  return page
    .locator(`a[href^="/app/learning/${unitPath}"]`)
    .filter({ visible: true })
    .first();
}

async function runScenario(
  browser: Browser,
  baseUrl: string,
  cookies: StoredCookie[],
  scenario: string,
  repetition: number,
) {
  const isTouch =
    scenario === 'intent_touch_move_cancel' ||
    scenario === 'intent_touch_quick_tap';
  const context = await newContext(browser, baseUrl, cookies, {
    touch: isTouch,
  });
  const page = await context.newPage();
  const tracker = trackTargetRequests(page);
  const accessEvents: Array<{
    startedAt: number;
    status: number | null;
    failed: boolean;
  }> = [];
  const accessByRequest = new Map<Request, (typeof accessEvents)[number]>();
  page.on('request', (request) => {
    if (request.method() !== 'GET') return;
    const path = new URL(request.url()).pathname;
    if (path !== '/api/v1/me/access') return;
    const entry = { startedAt: performance.now(), status: null, failed: false };
    accessByRequest.set(request, entry);
    accessEvents.push(entry);
  });
  page.on('response', (response) => {
    const entry = accessByRequest.get(response.request());
    if (entry) entry.status = response.status();
  });
  page.on('requestfailed', (request) => {
    const entry = accessByRequest.get(request);
    if (entry) entry.failed = true;
  });
  const metrics: Record<string, number | boolean | string | null> = {};
  try {
    await openCatalog(page, baseUrl);
    const unitLink = linkLocator(page, UNIT_PATH);
    const otherLink = linkLocator(page, OTHER_UNIT_PATH);

    if (scenario === 'intent_click_hit') {
      await page.waitForLoadState('networkidle').catch(() => undefined);
      const intentAt = performance.now();
      await stableHover(page, unitLink);
      const prefetchSeen = await waitForCondition(
        () => tracker.events.some((entry) => entry.path === UNIT_ENDPOINT),
        3000,
      );
      let firstFetchMs: number | null = null;
      if (prefetchSeen) {
        await waitForCondition(
          () =>
            tracker.events.some(
              (entry) =>
                entry.path === UNIT_ENDPOINT &&
                (entry.finishedAt !== null || entry.failedAt !== null),
            ),
          5000,
        );
        const first = tracker.events.find(
          (entry) => entry.path === UNIT_ENDPOINT,
        );
        firstFetchMs =
          first?.finishedAt != null
            ? Number((first.finishedAt - intentAt).toFixed(2))
            : null;
      }
      await Bun.sleep(80);
      const beforeClick = tracker.events.filter(
        (entry) => entry.path === UNIT_ENDPOINT,
      ).length;
      await unitLink.click();
      await page.waitForURL(new RegExp(`/app/learning/${UNIT_PATH}(\\?|$)`), {
        timeout: HEADING_TIMEOUT,
      });
      await page
        .getByRole('heading', { name: 'Telephone Courtesy' })
        .waitFor({ state: 'visible', timeout: HEADING_TIMEOUT });
      const contentMs = Number((performance.now() - intentAt).toFixed(2));
      await Bun.sleep(150);
      const unitEvents = tracker.events.filter(
        (entry) => entry.path === UNIT_ENDPOINT,
      );
      const completed = unitEvents.filter((entry) => entry.finishedAt !== null);
      const aborted = unitEvents.filter((entry) => entry.failedAt !== null);
      const statusOk = completed.some(
        (entry) => entry.status === 200 && entry.bytes > 0,
      );
      metrics.intentToFetchMs = firstFetchMs;
      metrics.intentToContentMs = contentMs;
      metrics.requests = unitEvents.length;
      metrics.prefetchRequests = beforeClick;
      metrics.postClickRequests = Math.max(0, unitEvents.length - beforeClick);
      metrics.bytes = completed.reduce((sum, entry) => sum + entry.bytes, 0);
      metrics.aborted = aborted.length;
      metrics.hit = beforeClick === 1 && statusOk && unitEvents.length === 1;
      metrics.waste = metrics.hit ? 0 : unitEvents.length;
    } else if (scenario === 'intent_quick_leave_cancel') {
      await page.waitForLoadState('networkidle').catch(() => undefined);
      const intentAt = performance.now();
      await stableHover(page, unitLink);
      await Bun.sleep(40);
      await page.mouse.move(4, 4);
      await Bun.sleep(500);
      const unitEvents = tracker.events.filter(
        (entry) => entry.path === UNIT_ENDPOINT,
      );
      metrics.intentToFetchMs = null;
      metrics.intentToContentMs = Number(
        (performance.now() - intentAt).toFixed(2),
      );
      metrics.requests = unitEvents.length;
      metrics.prefetchRequests = unitEvents.length;
      metrics.bytes = unitEvents.reduce((sum, entry) => sum + entry.bytes, 0);
      metrics.aborted = unitEvents.filter(
        (entry) => entry.failedAt !== null,
      ).length;
      metrics.hit = false;
      metrics.waste = unitEvents.length;
      metrics.avoidedBeforeStart = unitEvents.length === 0;
    } else if (scenario === 'intent_leave_aborts_inflight') {
      let releaseRoute: () => void = () => undefined;
      const holdRoute = new Promise<void>((resolve) => {
        releaseRoute = resolve;
      });
      await page.route(`**${UNIT_ENDPOINT}`, async (route) => {
        await holdRoute;
        await route.continue().catch(() => undefined);
      });
      try {
        await stableHover(page, unitLink);
        await waitForCondition(
          () => tracker.events.some((entry) => entry.path === UNIT_ENDPOINT),
          3000,
        );
        await page.mouse.move(4, 4);
        await waitForCondition(
          () =>
            tracker.events.some(
              (entry) =>
                entry.path === UNIT_ENDPOINT && entry.failedAt !== null,
            ),
          3000,
        );
      } finally {
        releaseRoute();
        await page.unroute(`**${UNIT_ENDPOINT}`).catch(() => undefined);
      }
      await Bun.sleep(150);
      const unitEvents = tracker.events.filter(
        (entry) => entry.path === UNIT_ENDPOINT,
      );
      metrics.intentToFetchMs = null;
      metrics.intentToContentMs = null;
      metrics.requests = unitEvents.length;
      metrics.prefetchRequests = unitEvents.length;
      metrics.bytes = unitEvents.reduce((sum, entry) => sum + entry.bytes, 0);
      metrics.aborted = unitEvents.filter(
        (entry) => entry.failedAt !== null,
      ).length;
      metrics.hit = false;
      metrics.waste = unitEvents.filter(
        (entry) => entry.finishedAt !== null,
      ).length;
    } else if (scenario === 'intent_cross_link_cancel') {
      await page.waitForLoadState('networkidle').catch(() => undefined);
      const intentAt = performance.now();
      await stableHover(page, unitLink);
      await Bun.sleep(40);
      await stableHover(page, otherLink);
      const prefetchSeen = await waitForCondition(
        () =>
          tracker.events.some((entry) => entry.path === OTHER_UNIT_ENDPOINT),
        3000,
      );
      let firstFetchMs: number | null = null;
      if (prefetchSeen) {
        await waitForCondition(
          () =>
            tracker.events.some(
              (entry) =>
                entry.path === OTHER_UNIT_ENDPOINT && entry.finishedAt !== null,
            ),
          5000,
        );
        const first = tracker.events.find(
          (entry) => entry.path === OTHER_UNIT_ENDPOINT,
        );
        firstFetchMs =
          first?.finishedAt != null
            ? Number((first.finishedAt - intentAt).toFixed(2))
            : null;
      }
      await Bun.sleep(80);
      const beforeClick = tracker.events.filter(
        (entry) => entry.path === OTHER_UNIT_ENDPOINT,
      ).length;
      await otherLink.click();
      await page.waitForURL(
        new RegExp(`/app/learning/${OTHER_UNIT_PATH}(\\?|$)`),
        {
          timeout: HEADING_TIMEOUT,
        },
      );
      await page
        .getByRole('heading', { name: 'Menu Talk' })
        .waitFor({ state: 'visible', timeout: HEADING_TIMEOUT });
      const contentMs = Number((performance.now() - intentAt).toFixed(2));
      await Bun.sleep(150);
      const firstEvents = tracker.events.filter(
        (entry) => entry.path === UNIT_ENDPOINT,
      );
      const otherEvents = tracker.events.filter(
        (entry) => entry.path === OTHER_UNIT_ENDPOINT,
      );
      const completedOther = otherEvents.filter(
        (entry) => entry.finishedAt !== null,
      );
      metrics.intentToFetchMs = firstFetchMs;
      metrics.intentToContentMs = contentMs;
      metrics.requests = firstEvents.length + otherEvents.length;
      metrics.prefetchRequests = beforeClick;
      metrics.postClickRequests = Math.max(0, otherEvents.length - beforeClick);
      metrics.bytes =
        firstEvents.reduce((sum, entry) => sum + entry.bytes, 0) +
        completedOther.reduce((sum, entry) => sum + entry.bytes, 0);
      metrics.aborted =
        firstEvents.filter((entry) => entry.failedAt !== null).length +
        otherEvents.filter((entry) => entry.failedAt !== null).length;
      metrics.cancelledFirstLink = firstEvents.length === 0;
      metrics.hit =
        firstEvents.length === 0 &&
        beforeClick === 1 &&
        otherEvents.length === 1 &&
        completedOther.some((entry) => entry.status === 200 && entry.bytes > 0);
      metrics.waste = metrics.hit ? 0 : metrics.requests;
    } else if (scenario === 'intent_scroll_cancel') {
      await page.waitForLoadState('networkidle').catch(() => undefined);
      await stableHover(page, unitLink);
      await Bun.sleep(40);
      await page.mouse.wheel(0, 240);
      await Bun.sleep(500);
      const unitEvents = tracker.events.filter(
        (entry) => entry.path === UNIT_ENDPOINT,
      );
      metrics.intentToFetchMs = null;
      metrics.intentToContentMs = null;
      metrics.requests = unitEvents.length;
      metrics.prefetchRequests = unitEvents.length;
      metrics.bytes = unitEvents.reduce((sum, entry) => sum + entry.bytes, 0);
      metrics.aborted = unitEvents.filter(
        (entry) => entry.failedAt !== null,
      ).length;
      metrics.hit = false;
      metrics.waste = unitEvents.length;
      metrics.avoidedBeforeStart = unitEvents.length === 0;
    } else if (scenario === 'intent_completed_unused') {
      await page.waitForLoadState('networkidle').catch(() => undefined);
      const intentAt = performance.now();
      await stableHover(page, unitLink);
      await waitForCondition(
        () =>
          tracker.events.some(
            (entry) =>
              entry.path === UNIT_ENDPOINT && entry.finishedAt !== null,
          ),
        3000,
      );
      const first = tracker.events.find(
        (entry) => entry.path === UNIT_ENDPOINT,
      );
      const fetchMs =
        first?.finishedAt != null
          ? Number((first.finishedAt - intentAt).toFixed(2))
          : null;
      await page.mouse.move(4, 4);
      await Bun.sleep(300);
      const unitEvents = tracker.events.filter(
        (entry) => entry.path === UNIT_ENDPOINT,
      );
      metrics.intentToFetchMs = fetchMs;
      metrics.intentToContentMs = null;
      metrics.requests = unitEvents.length;
      metrics.prefetchRequests = unitEvents.length;
      metrics.bytes = unitEvents.reduce((sum, entry) => sum + entry.bytes, 0);
      metrics.aborted = unitEvents.filter(
        (entry) => entry.failedAt !== null,
      ).length;
      metrics.hit = false;
      metrics.waste = unitEvents.filter(
        (entry) => entry.finishedAt !== null,
      ).length;
    } else if (scenario === 'baseline_click_no_intent') {
      const intentAt = performance.now();
      const before = tracker.events.filter(
        (entry) => entry.path === UNIT_ENDPOINT,
      ).length;
      await unitLink.click();
      await page.waitForURL(new RegExp(`/app/learning/${UNIT_PATH}(\\?|$)`), {
        timeout: HEADING_TIMEOUT,
      });
      await page
        .getByRole('heading', { name: 'Telephone Courtesy' })
        .waitFor({ state: 'visible', timeout: HEADING_TIMEOUT });
      await Bun.sleep(150);
      const unitEvents = tracker.events.filter(
        (entry) => entry.path === UNIT_ENDPOINT,
      );
      const completed = unitEvents.filter((entry) => entry.finishedAt !== null);
      metrics.intentToFetchMs =
        completed.length > 0 && completed[0]!.finishedAt != null
          ? Number((completed[0]!.finishedAt - intentAt).toFixed(2))
          : null;
      metrics.intentToContentMs = Number(
        (performance.now() - intentAt).toFixed(2),
      );
      metrics.requests = unitEvents.length;
      metrics.prefetchRequests = before;
      metrics.postClickRequests = Math.max(0, unitEvents.length - before);
      metrics.bytes = completed.reduce((sum, entry) => sum + entry.bytes, 0);
      metrics.aborted = unitEvents.filter(
        (entry) => entry.failedAt !== null,
      ).length;
      metrics.hit = false;
      metrics.waste = 0;
    } else if (scenario === 'intent_keyboard_enter') {
      await page.waitForLoadState('networkidle').catch(() => undefined);
      await unitLink.scrollIntoViewIfNeeded();
      await page.mouse.move(2, 2);
      await Bun.sleep(200);
      const intentAt = performance.now();
      await unitLink.focus();
      await waitForCondition(
        () =>
          tracker.events.some(
            (entry) =>
              entry.path === UNIT_ENDPOINT && entry.finishedAt !== null,
          ),
        3000,
      );
      const first = tracker.events.find(
        (entry) => entry.path === UNIT_ENDPOINT,
      );
      const fetchMs =
        first?.finishedAt != null
          ? Number((first.finishedAt - intentAt).toFixed(2))
          : null;
      const beforeEnter = tracker.events.filter(
        (entry) => entry.path === UNIT_ENDPOINT,
      ).length;
      await page.keyboard.press('Enter');
      await page.waitForURL(new RegExp(`/app/learning/${UNIT_PATH}(\\?|$)`), {
        timeout: HEADING_TIMEOUT,
      });
      await page
        .getByRole('heading', { name: 'Telephone Courtesy' })
        .waitFor({ state: 'visible', timeout: HEADING_TIMEOUT });
      const contentMs = Number((performance.now() - intentAt).toFixed(2));
      await Bun.sleep(150);
      const unitEvents = tracker.events.filter(
        (entry) => entry.path === UNIT_ENDPOINT,
      );
      const completed = unitEvents.filter((entry) => entry.finishedAt !== null);
      metrics.intentToFetchMs = fetchMs;
      metrics.intentToContentMs = contentMs;
      metrics.requests = unitEvents.length;
      metrics.prefetchRequests = beforeEnter;
      metrics.postClickRequests = Math.max(0, unitEvents.length - beforeEnter);
      metrics.bytes = completed.reduce((sum, entry) => sum + entry.bytes, 0);
      metrics.aborted = unitEvents.filter(
        (entry) => entry.failedAt !== null,
      ).length;
      metrics.hit =
        beforeEnter === 1 &&
        unitEvents.length === 1 &&
        completed.some((entry) => entry.status === 200 && entry.bytes > 0);
      metrics.waste = metrics.hit ? 0 : unitEvents.length;
    } else if (scenario === 'intent_keyboard_short_blur') {
      await page.waitForLoadState('networkidle').catch(() => undefined);
      await unitLink.scrollIntoViewIfNeeded();
      await page.mouse.move(2, 2);
      await Bun.sleep(200);
      await unitLink.focus();
      await Bun.sleep(50);
      await page.evaluate(() =>
        (document.activeElement as HTMLElement)?.blur(),
      );
      await Bun.sleep(450);
      const unitEvents = tracker.events.filter(
        (entry) => entry.path === UNIT_ENDPOINT,
      );
      metrics.intentToFetchMs = null;
      metrics.intentToContentMs = null;
      metrics.requests = unitEvents.length;
      metrics.prefetchRequests = unitEvents.length;
      metrics.bytes = unitEvents.reduce((sum, entry) => sum + entry.bytes, 0);
      metrics.aborted = unitEvents.filter(
        (entry) => entry.failedAt !== null,
      ).length;
      metrics.hit = false;
      metrics.waste = unitEvents.length;
      metrics.avoidedBeforeStart = unitEvents.length === 0;
    } else if (scenario === 'intent_touch_quick_tap') {
      await page.waitForLoadState('networkidle').catch(() => undefined);
      const intentAt = performance.now();
      await unitLink.tap();
      await page.waitForURL(new RegExp(`/app/learning/${UNIT_PATH}(\\?|$)`), {
        timeout: HEADING_TIMEOUT,
      });
      await page
        .getByRole('heading', { name: 'Telephone Courtesy' })
        .waitFor({ state: 'visible', timeout: HEADING_TIMEOUT });
      await Bun.sleep(150);
      const unitEvents = tracker.events.filter(
        (entry) => entry.path === UNIT_ENDPOINT,
      );
      const completed = unitEvents.filter((entry) => entry.finishedAt !== null);
      metrics.intentToFetchMs =
        completed.length > 0 && completed[0]!.finishedAt != null
          ? Number((completed[0]!.finishedAt - intentAt).toFixed(2))
          : null;
      metrics.intentToContentMs = Number(
        (performance.now() - intentAt).toFixed(2),
      );
      metrics.requests = unitEvents.length;
      metrics.prefetchRequests = 0;
      metrics.postClickRequests = unitEvents.length;
      metrics.bytes = completed.reduce((sum, entry) => sum + entry.bytes, 0);
      metrics.aborted = unitEvents.filter(
        (entry) => entry.failedAt !== null,
      ).length;
      metrics.hit = false;
      metrics.waste = 0;
      metrics.singleNavigationRequest = unitEvents.length === 1;
    } else if (scenario === 'intent_touch_move_cancel') {
      await page.waitForLoadState('networkidle').catch(() => undefined);
      const cdp = await context.newCDPSession(page);
      await cdp.send('Emulation.setTouchEmulationEnabled', {
        enabled: true,
        maxTouchPoints: 1,
      });
      const box = await unitLink.boundingBox();
      if (!box) throw new Error('Unit link has no bounding box');
      const point = {
        x: Math.round(box.x + box.width / 2),
        y: Math.round(box.y + box.height / 2),
      };
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchStart',
        touchPoints: [point],
      });
      await Bun.sleep(40);
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [{ x: point.x, y: point.y + 40 }],
      });
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchEnd',
        touchPoints: [],
      });
      await Bun.sleep(500);
      const unitEvents = tracker.events.filter(
        (entry) => entry.path === UNIT_ENDPOINT,
      );
      metrics.intentToFetchMs = null;
      metrics.intentToContentMs = null;
      metrics.requests = unitEvents.length;
      metrics.prefetchRequests = unitEvents.length;
      metrics.bytes = unitEvents.reduce((sum, entry) => sum + entry.bytes, 0);
      metrics.aborted = unitEvents.filter(
        (entry) => entry.failedAt !== null,
      ).length;
      metrics.hit = false;
      metrics.waste = unitEvents.length;
      metrics.avoidedBeforeStart =
        unitEvents.length === 0 && new URL(page.url()).pathname === CATALOG_URL;
    } else if (scenario === 'intent_revoke_before_click') {
      await page.waitForLoadState('networkidle').catch(() => undefined);
      await stableHover(page, unitLink);
      await waitForCondition(
        () =>
          tracker.events.some(
            (entry) =>
              entry.path === UNIT_ENDPOINT && entry.finishedAt !== null,
          ),
        3000,
      );
      const beforeClick = tracker.events.filter(
        (entry) => entry.path === UNIT_ENDPOINT,
      ).length;
      const accessBeforeClick = accessEvents.length;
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
      await unitLink.click();
      await Bun.sleep(800);
      const accessAfterClick = accessEvents.slice(accessBeforeClick);
      const unitEvents = tracker.events.filter(
        (entry) => entry.path === UNIT_ENDPOINT,
      );
      metrics.intentToFetchMs = null;
      metrics.intentToContentMs = null;
      metrics.requests = unitEvents.length;
      metrics.prefetchRequests = beforeClick;
      metrics.postClickRequests = Math.max(0, unitEvents.length - beforeClick);
      metrics.bytes = unitEvents.reduce((sum, entry) => sum + entry.bytes, 0);
      metrics.aborted = unitEvents.filter(
        (entry) => entry.failedAt !== null,
      ).length;
      metrics.hit = false;
      metrics.waste = 0;
      metrics.accessRequestsAfterClick = accessAfterClick.length;
      metrics.access403Count = accessAfterClick.filter(
        (entry) => entry.status === 403,
      ).length;
      metrics.revocationLoopBounded =
        accessAfterClick.length > 0 && accessAfterClick.length <= 3;
      metrics.unitHeadingVisible = await page
        .getByRole('heading', { name: 'Telephone Courtesy' })
        .isVisible()
        .catch(() => false);
    } else {
      throw new Error(`Unknown scenario: ${scenario}`);
    }
    return {
      scenario,
      repetition,
      status: 'ok' as const,
      metrics,
      error: null,
    };
  } catch (error) {
    return {
      scenario,
      repetition,
      status: 'failed' as const,
      metrics,
      error: error instanceof Error ? error.message : String(error),
    };
  } finally {
    await context.close().catch(() => undefined);
  }
}

const args = parseArgs(process.argv.slice(2));
ensureDir(args.outDir);
const server = await startProductionServer(args.label);
const baseUrl = server.baseUrl;
const browser = await chromium.launch({ headless: true });
const rows: Array<{
  scenario: string;
  repetition: number;
  status: 'ok' | 'failed';
  metrics: Record<string, number | boolean | string | null>;
  error: string | null;
}> = [];
try {
  const cookies = await signIn(baseUrl);
  // Warm-up page load to avoid cold compiler/route effects.
  const warmContext = await newContext(browser, baseUrl, cookies);
  const warmPage = await warmContext.newPage();
  await openCatalog(warmPage, baseUrl);
  await warmContext.close();

  const requestedScenarios =
    process.env.R04_INTENT_SCENARIOS?.split(',').filter(Boolean);
  const allScenarios = [
    'baseline_click_no_intent',
    'intent_click_hit',
    'intent_quick_leave_cancel',
    'intent_leave_aborts_inflight',
    'intent_cross_link_cancel',
    'intent_scroll_cancel',
    'intent_completed_unused',
    'intent_keyboard_enter',
    'intent_keyboard_short_blur',
    'intent_touch_quick_tap',
    'intent_touch_move_cancel',
    'intent_revoke_before_click',
  ];
  const scenarios = requestedScenarios?.length
    ? allScenarios.filter((scenario) => requestedScenarios.includes(scenario))
    : allScenarios;
  for (const scenario of scenarios) {
    for (let rep = 1; rep <= args.reps; rep += 1) {
      const row = await runScenario(browser, baseUrl, cookies, scenario, rep);
      rows.push(row);
      if (row.status !== 'ok') {
        console.warn(`failed ${scenario} rep ${rep}: ${row.error}`);
      }
    }
    console.log(`[${args.label}] ${scenario} ${args.reps}/${args.reps}`);
  }
} finally {
  await browser.close().catch(() => undefined);
  await stopServer(server);
}

const summary: Record<string, Record<string, unknown>> = {};
for (const scenario of new Set(rows.map((row) => row.scenario))) {
  const scenarioRows = rows.filter(
    (row) => row.scenario === scenario && row.status === 'ok',
  );
  const numbers = (key: string) =>
    scenarioRows
      .map((row) => row.metrics[key])
      .filter((value): value is number => typeof value === 'number');
  const booleans = (key: string) =>
    scenarioRows.filter((row) => row.metrics[key] === true).length;
  summary[scenario] = {
    samples: scenarioRows.length,
    failed: rows.filter(
      (row) => row.scenario === scenario && row.status !== 'ok',
    ).length,
    hitRate:
      scenarioRows.length === 0
        ? 0
        : Number((booleans('hit') / scenarioRows.length).toFixed(4)),
    hits: booleans('hit'),
    avoidedBeforeStart: booleans('avoidedBeforeStart'),
    cancelledFirstLink: booleans('cancelledFirstLink'),
    singleNavigationRequest: booleans('singleNavigationRequest'),
    revocationLoopBounded: booleans('revocationLoopBounded'),
    unitHeadingVisible: booleans('unitHeadingVisible'),
    accessRequestsAfterClickMean: mean(numbers('accessRequestsAfterClick')),
    access403CountMean: mean(numbers('access403Count')),
    requestsMean: mean(numbers('requests')),
    prefetchRequestsMean: mean(numbers('prefetchRequests')),
    postClickRequestsMean: mean(numbers('postClickRequests')),
    bytesMean: mean(numbers('bytes')),
    wasteRequestsMean: mean(numbers('waste')),
    wasteRequestsTotal: numbers('waste').reduce((sum, value) => sum + value, 0),
    abortedMean: mean(numbers('aborted')),
    abortedTotal: numbers('aborted').reduce((sum, value) => sum + value, 0),
    intentToFetchMsP50: percentile(numbers('intentToFetchMs'), 50),
    intentToFetchMsP95: percentile(numbers('intentToFetchMs'), 95),
    intentToContentMsP50: percentile(numbers('intentToContentMs'), 50),
    intentToContentMsP95: percentile(numbers('intentToContentMs'), 95),
  };
}

const payload = {
  label: args.label,
  baseUrl,
  repetitions: args.reps,
  generatedAt: new Date().toISOString(),
  definitions: {
    hit: 'prefetch GET completed with 200 and destination navigation issued zero additional GETs for the same resource',
    waste:
      'prefetch GET completed but was not consumed by destination navigation',
    aborted: 'prefetch GET was aborted in flight after intent cancellation',
    bytes:
      'response body plus headers reported by Playwright request.sizes() for target unit GETs',
    intentToFetchMs: 'mouse enter/first intent to prefetch response finished',
    intentToContentMs: 'first intent to destination heading visible',
  },
  summary,
  rows,
};
const outputPath = `${args.outDir}/intent-prefetch-${args.label}.json`;
await writeJson(outputPath, payload);
console.log(`Wrote ${outputPath}`);
