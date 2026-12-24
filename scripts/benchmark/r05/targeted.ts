import { chromium, type Browser, type Page } from '@playwright/test';
import { performance } from 'node:perf_hooks';
import {
  R05_EVIDENCE_DEFAULT,
  R05_LECTURER,
  R05_STUDENT_A,
  ensureDir,
  writeJson,
} from './lib';

function parseArgs(argv: string[]) {
  let baseUrl = `http://127.0.0.1:${process.env.R05_BASE_PORT ?? '3260'}`;
  let outDir = R05_EVIDENCE_DEFAULT;
  let label = 'after';
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--base-url') baseUrl = argv[++i] ?? baseUrl;
    else if (argv[i] === '--out') outDir = argv[++i] ?? outDir;
    else if (argv[i] === '--label') label = argv[++i] ?? label;
  }
  return { baseUrl, outDir, label };
}
const args = parseArgs(process.argv.slice(2));
const baseUrl = args.baseUrl;
ensureDir(args.outDir);
const REPETITIONS = Number(process.env.R05_TARGETED_REPS ?? 5);
const HEADING_TIMEOUT = 15_000;

interface StoredCookie {
  name: string;
  value: string;
}
async function signIn(
  email: string,
  password: string,
): Promise<StoredCookie[]> {
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const response = await fetch(`${baseUrl}/api/auth/sign-in/email`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: baseUrl },
      body: JSON.stringify({ email, password }),
    });
    if (response.ok) {
      return response.headers.getSetCookie().map((raw) => {
        const pair = raw.split(';')[0] ?? '';
        const eq = pair.indexOf('=');
        return { name: pair.slice(0, eq), value: pair.slice(eq + 1) };
      });
    }
    if (response.status !== 429) {
      throw new Error(`Sign-in failed for ${email}: ${response.status}`);
    }
    const retryAfter = Number(response.headers.get('retry-after') ?? '1');
    await new Promise((resolve) =>
      setTimeout(resolve, Math.max(250, retryAfter * 1000)),
    );
  }
  throw new Error(`Sign-in rate limited for ${email}`);
}
const cookies = {
  studentA: await signIn(R05_STUDENT_A.email, R05_STUDENT_A.password),
  lecturer: await signIn(R05_LECTURER.email, R05_LECTURER.password),
};
const lecturerCookieHeader = cookies.lecturer
  .map((cookie) => `${cookie.name}=${cookie.value}`)
  .join('; ');

interface ScenarioRow {
  scenario: string;
  repetition: number;
  status: 'ok' | 'failed';
  durationMs: number;
  metrics: Record<string, unknown>;
  error: string | null;
}

async function newPage(browser: Browser, account: keyof typeof cookies) {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
  });
  await context.addCookies(
    cookies[account].map((cookie) => ({
      ...cookie,
      url: baseUrl,
      httpOnly: true,
      secure: false,
      sameSite: 'Lax' as const,
    })),
  );
  const page = await context.newPage();
  return { context, page };
}
function trackRequests(page: Page) {
  const data: string[] = [];
  const access: string[] = [];
  page.on('request', (request) => {
    if (request.method() !== 'GET') return;
    const url = new URL(request.url());
    const path = url.pathname;
    if (path === '/api/v1/me/access') access.push(`${path}${url.search}`);
    else if (path.startsWith('/api/v1/') && !path.startsWith('/api/auth/')) {
      data.push(`${path}${url.search}`);
    }
  });
  return { data, access };
}
async function clickVisibleExact(page: Page, href: string) {
  const selector = `a[href="${href}"], a[href="${href}?locale=en"], a[href="${href}?locale=id"]`;
  const link = page.locator(selector).filter({ visible: true }).first();
  await link.waitFor({ state: 'visible', timeout: HEADING_TIMEOUT });
  await link.click();
}
async function clickNav(page: Page, href: string) {
  await page
    .locator(`nav a[href="${href}"]:visible, nav a[href^="${href}?"]:visible`)
    .first()
    .click();
  await page.waitForURL(new RegExp(`${href.replaceAll('/', '\\/')}(\\?|$)`), {
    timeout: HEADING_TIMEOUT,
  });
}
async function expectCatalog(page: Page) {
  await page
    .locator('a[href^="/app/learning/telephone-courtesy"]')
    .first()
    .waitFor({ state: 'visible', timeout: HEADING_TIMEOUT });
  await page
    .locator('a[href^="/app/learning/menu-talk"]')
    .first()
    .waitFor({ state: 'visible', timeout: HEADING_TIMEOUT });
}
async function expectDashboard(page: Page) {
  await page
    .getByRole('heading', { level: 1, name: 'Welcome, QA Dashboard Student A' })
    .waitFor({ state: 'visible', timeout: HEADING_TIMEOUT });
}
async function expectDashboardData(page: Page) {
  await expectDashboard(page);
  await page
    .getByText(/\d+ of \d+ available activities completed/)
    .first()
    .waitFor({ state: 'visible', timeout: HEADING_TIMEOUT });
}

function describeAccessBatch(raw: string) {
  const url = new URL(raw.startsWith('http') ? raw : `${baseUrl}${raw}`);
  const categoryCounts: Record<string, number> = {};
  let identifierCount = 0;
  for (const name of [
    'unitSlugs',
    'scenarioRefs',
    'bannerIds',
    'resultSlugs',
  ]) {
    const value = url.searchParams.get(name);
    const count = value ? value.split(',').filter(Boolean).length : 0;
    if (count > 0) categoryCounts[name] = count;
    identifierCount += count;
  }
  if (url.searchParams.get('catalog')) {
    categoryCounts.catalog = 1;
    identifierCount += 1;
  }
  return {
    encodedQueryLength: url.search.length,
    identifierCount,
    categoryCounts,
    hasUnit: Boolean(url.searchParams.get('unitSlugs')),
    hasScenario: Boolean(url.searchParams.get('scenarioRefs')),
    hasCatalog: Boolean(url.searchParams.get('catalog')),
  };
}
async function expectUnitDetail(page: Page) {
  await page.waitForURL(/\/app\/learning\/telephone-courtesy(\?|$)/, {
    timeout: HEADING_TIMEOUT,
  });
  await page
    .getByRole('heading', { name: 'Telephone Courtesy' })
    .waitFor({ state: 'visible', timeout: HEADING_TIMEOUT });
}
async function expectConversation(page: Page) {
  await page.waitForURL(/\/conversation(\?|$)/, { timeout: HEADING_TIMEOUT });
  await page
    .getByText('Reservation Call')
    .first()
    .waitFor({ state: 'visible', timeout: HEADING_TIMEOUT });
}
async function scenarioWarmCatalogBatching(
  browser: Browser,
  repetition: number,
): Promise<ScenarioRow> {
  const started = performance.now();
  const { context, page } = await newPage(browser, 'studentA');
  try {
    await page.goto(`${baseUrl}/app`);
    await expectDashboardData(page);
    await clickNav(page, '/app/learning');
    await expectCatalog(page);
    await page.waitForTimeout(400);
    await clickNav(page, '/app');
    await expectDashboard(page);
    await page.waitForTimeout(600);
    const counts = trackRequests(page);
    await clickNav(page, '/app/learning');
    await expectCatalog(page);
    await page.waitForTimeout(600);
    const batches = counts.access.map(describeAccessBatch);
    const ok =
      counts.data.length === 0 &&
      batches.length === 1 &&
      batches[0]!.categoryCounts.unitSlugs !== undefined &&
      batches[0]!.categoryCounts.unitSlugs! > 0 &&
      batches[0]!.categoryCounts.catalog === 1 &&
      batches[0]!.hasCatalog === true &&
      batches[0]!.categoryCounts.bannerIds === undefined;
    return {
      scenario: 'warm_catalog_batching',
      repetition,
      status: ok ? 'ok' : 'failed',
      durationMs: performance.now() - started,
      metrics: {
        catalogAccessGets: batches.length,
        catalogDataGets: counts.data.length,
        batches,
      },
      error: ok
        ? null
        : 'warm catalog validation did not coalesce into one compatible batch',
    };
  } finally {
    await context.close();
  }
}
async function scenarioWarmPracticeBatching(
  browser: Browser,
  repetition: number,
): Promise<ScenarioRow> {
  const started = performance.now();
  const { context, page } = await newPage(browser, 'studentA');
  try {
    await page.goto(`${baseUrl}/app`);
    await expectDashboardData(page);
    await clickNav(page, '/app/learning');
    await expectCatalog(page);
    await page
      .locator('a[href^="/app/learning/telephone-courtesy"]:visible')
      .first()
      .click();
    await expectUnitDetail(page);
    await page
      .locator(
        'a[href^="/app/learning/telephone-courtesy/reservation-call/conversation"]:visible',
      )
      .first()
      .click();
    await expectConversation(page);
    await page.waitForTimeout(500);
    await clickVisibleExact(page, '/app');
    await page.waitForURL(/\/app(\?|$)/, { timeout: HEADING_TIMEOUT });
    await expectDashboard(page);
    await page.waitForTimeout(600);
    await clickNav(page, '/app/learning');
    await expectCatalog(page);
    await page
      .locator('a[href^="/app/learning/telephone-courtesy"]:visible')
      .first()
      .click();
    await expectUnitDetail(page);
    await page.waitForTimeout(500);
    const counts = trackRequests(page);
    await page
      .locator(
        'a[href^="/app/learning/telephone-courtesy/reservation-call/conversation"]:visible',
      )
      .first()
      .click();
    await expectConversation(page);
    await page.waitForTimeout(600);
    const batches = counts.access.map(describeAccessBatch);
    const ok =
      counts.data.length === 0 &&
      batches.length === 1 &&
      batches[0]!.hasUnit &&
      batches[0]!.hasScenario;
    return {
      scenario: 'warm_practice_batching',
      repetition,
      status: ok ? 'ok' : 'failed',
      durationMs: performance.now() - started,
      metrics: {
        practiceAccessGets: batches.length,
        practiceDataGets: counts.data.length,
        batches,
      },
      error: ok
        ? null
        : 'warm practice validation did not coalesce unit+scenario into one batch',
    };
  } finally {
    await context.close();
  }
}

async function scenarioWarmValidation(
  browser: Browser,
  repetition: number,
): Promise<ScenarioRow> {
  const started = performance.now();
  const { context, page } = await newPage(browser, 'studentA');
  try {
    await page.goto(`${baseUrl}/app`);
    await expectDashboardData(page);
    const counts = trackRequests(page);
    await clickNav(page, '/app/learning');
    await expectCatalog(page);
    await page.waitForTimeout(300);
    counts.data.length = 0;
    counts.access.length = 0;
    await clickNav(page, '/app');
    await expectDashboardData(page);
    await page.waitForTimeout(300);
    const warmDashboardData = counts.data.length;
    const warmDashboardAccess = counts.access.length;
    const warmDashboardDataPaths = [...counts.data];
    counts.data.length = 0;
    counts.access.length = 0;
    await clickNav(page, '/app/learning');
    await expectCatalog(page);
    await page.waitForTimeout(300);
    const ok =
      warmDashboardData === 0 &&
      warmDashboardAccess > 0 &&
      counts.data.length === 0 &&
      counts.access.length > 0;
    return {
      scenario: 'warm_authorization_freshness',
      repetition,
      status: ok ? 'ok' : 'failed',
      durationMs: performance.now() - started,
      metrics: {
        warmDashboardDataGets: warmDashboardData,
        warmDashboardAccessGets: warmDashboardAccess,
        warmDashboardDataPaths,
        warmCatalogDataGets: counts.data.length,
        warmCatalogAccessGets: counts.access.length,
        contentVisible: ok,
      },
      error: ok ? null : 'warm navigation fetched data or skipped validation',
    };
  } finally {
    await context.close();
  }
}

async function scenarioValidationFailure(
  browser: Browser,
  repetition: number,
): Promise<ScenarioRow> {
  const started = performance.now();
  const { context, page } = await newPage(browser, 'studentA');
  try {
    await page.goto(`${baseUrl}/app`);
    await expectDashboardData(page);
    await clickNav(page, '/app/learning');
    await expectCatalog(page);
    await page.waitForTimeout(700);
    await clickNav(page, '/app');
    await expectDashboardData(page);
    await page.waitForTimeout(800);
    const counts = trackRequests(page);
    await page.route('**/api/v1/me/access*', (route) => route.abort());
    await clickNav(page, '/app/learning');
    await page.waitForTimeout(400);
    const hidden =
      (await page
        .locator('a[href^="/app/learning/telephone-courtesy"]')
        .count()) === 0;
    const retry = page
      .getByRole('button', { name: /try again|coba lagi/i })
      .first();
    const errorVisible = await retry.isVisible().catch(() => false);
    const dataDuringFailure = counts.data.length;
    const failureDataPaths = [...counts.data];
    await page.unroute('**/api/v1/me/access*');
    if (errorVisible) await retry.click();
    await expectCatalog(page);
    await page.waitForTimeout(250);
    const recoveryDataPaths = [...counts.data];
    const recoveredDataGets = counts.data.length - dataDuringFailure;
    const ok =
      hidden &&
      errorVisible &&
      dataDuringFailure === 0 &&
      recoveredDataGets === 0;
    return {
      scenario: 'validation_failure_hides_cache',
      repetition,
      status: ok ? 'ok' : 'failed',
      durationMs: performance.now() - started,
      metrics: {
        hiddenWhilePendingOrFailed: hidden,
        errorRetryVisible: errorVisible,
        dataGetsDuringFailure: dataDuringFailure,
        dataGetsAfterRecovery: recoveredDataGets,
        failureDataPaths,
        recoveryDataPaths,
      },
      error: ok ? null : 'cached restricted payload shown or data refetched',
    };
  } finally {
    await context.close();
  }
}

async function scenarioAvailabilityChange(
  browser: Browser,
  repetition: number,
): Promise<ScenarioRow> {
  const started = performance.now();
  const { context, page } = await newPage(browser, 'studentA');
  const configUrl = `${baseUrl}/api/v1/units/telephone-courtesy/scenarios/reservation-call/activities/activity`;
  let disabledEtag: string | null = null;
  try {
    await page.goto(`${baseUrl}/app/learning`);
    await expectCatalog(page);
    await page
      .locator('a[href^="/app/learning/telephone-courtesy"]:visible')
      .first()
      .click();
    await page.waitForURL(/\/app\/learning\/telephone-courtesy(\?|$)/, {
      timeout: HEADING_TIMEOUT,
    });
    const activityLink = page.locator(
      'a[href^="/app/learning/telephone-courtesy/reservation-call/activity"]',
    );
    await activityLink
      .first()
      .waitFor({ state: 'visible', timeout: HEADING_TIMEOUT });
    const configResponse = await fetch(configUrl, {
      headers: { cookie: lecturerCookieHeader },
    });
    const etag = configResponse.headers.get('etag') ?? '';
    const disable = await fetch(`${configUrl}/availability`, {
      method: 'PATCH',
      headers: {
        cookie: lecturerCookieHeader,
        origin: baseUrl,
        'content-type': 'application/json',
        'if-match': etag,
      },
      body: JSON.stringify({ enabled: false }),
    });
    disabledEtag = disable.headers.get('etag');
    const counts = trackRequests(page);
    await clickNav(page, '/app');
    await expectDashboardData(page);
    await clickNav(page, '/app/learning');
    await expectCatalog(page);
    await page
      .locator('a[href^="/app/learning/telephone-courtesy"]:visible')
      .first()
      .click();
    await page.waitForURL(/\/app\/learning\/telephone-courtesy(\?|$)/, {
      timeout: HEADING_TIMEOUT,
    });
    await page.waitForTimeout(600);
    const hidden = (await activityLink.count()) === 0;
    const accessAfterChange = counts.access.length;
    const dataAfterChange = counts.data.length;
    const enable = await fetch(`${configUrl}/availability`, {
      method: 'PATCH',
      headers: {
        cookie: lecturerCookieHeader,
        origin: baseUrl,
        'content-type': 'application/json',
        'if-match': disabledEtag ?? '',
      },
      body: JSON.stringify({ enabled: true }),
    });
    disabledEtag = null;
    const restoredStatus = enable.status;
    await clickNav(page, '/app');
    await expectDashboardData(page);
    await clickNav(page, '/app/learning');
    await expectCatalog(page);
    await page
      .locator('a[href^="/app/learning/telephone-courtesy"]:visible')
      .first()
      .click();
    await page.waitForURL(/\/app\/learning\/telephone-courtesy(\?|$)/, {
      timeout: HEADING_TIMEOUT,
    });
    await activityLink
      .first()
      .waitFor({ state: 'visible', timeout: HEADING_TIMEOUT });
    const ok = hidden && accessAfterChange > 0 && restoredStatus === 200;
    return {
      scenario: 'availability_revocation_and_restore',
      repetition,
      status: ok ? 'ok' : 'failed',
      durationMs: performance.now() - started,
      metrics: {
        hiddenAfterDisable: hidden,
        accessValidationsAfterDisable: accessAfterChange,
        dataGetsAfterDisable: dataAfterChange,
        restoredVisible: true,
        restoreStatus: restoredStatus,
      },
      error: ok ? null : 'availability change not enforced on warm revisit',
    };
  } finally {
    if (disabledEtag) {
      await fetch(`${configUrl}/availability`, {
        method: 'PATCH',
        headers: {
          cookie: lecturerCookieHeader,
          origin: baseUrl,
          'content-type': 'application/json',
          'if-match': disabledEtag,
        },
        body: JSON.stringify({ enabled: true }),
      }).catch(() => undefined);
    }
    await context.close();
  }
}

async function scenarioHistoryCursor(
  browser: Browser,
  repetition: number,
): Promise<ScenarioRow> {
  const started = performance.now();
  const { context, page } = await newPage(browser, 'studentA');
  try {
    await page.goto(`${baseUrl}/app/history`);
    await page.waitForSelector('tbody tr', { timeout: HEADING_TIMEOUT });
    const beforeCount = await page.locator('tbody tr').count();
    const loadMore = page
      .getByRole('button', { name: /load more|muat lebih banyak/i })
      .first();
    const canLoadMore = await loadMore.isVisible().catch(() => false);
    let afterLoadCount = beforeCount;
    let uniqueAfterLoad = beforeCount;
    if (canLoadMore) {
      await loadMore.click();
      await page.waitForTimeout(600);
      afterLoadCount = await page.locator('tbody tr').count();
      const links = await page
        .locator('tbody tr a[href^="/app/history/"]')
        .evaluateAll((nodes) =>
          nodes.map((node) => (node as HTMLAnchorElement).getAttribute('href')),
        );
      uniqueAfterLoad = new Set(links).size;
    }
    const search = page.locator('input[type="search"]:visible').first();
    await search.fill('telephone');
    await page.waitForTimeout(600);
    const filteredCount = await page.locator('tbody tr').count();
    const filteredLinks = await page
      .locator('tbody tr a[href^="/app/history/"]')
      .evaluateAll((nodes) =>
        nodes.map((node) => (node as HTMLAnchorElement).getAttribute('href')),
      );
    const filteredUnique = new Set(filteredLinks).size;
    const ok =
      (!canLoadMore || afterLoadCount > beforeCount) &&
      uniqueAfterLoad === (canLoadMore ? afterLoadCount : beforeCount) &&
      filteredCount <= afterLoadCount &&
      filteredUnique === filteredLinks.length;
    return {
      scenario: 'history_cursor_filter_reset',
      repetition,
      status: ok ? 'ok' : 'failed',
      durationMs: performance.now() - started,
      metrics: {
        initialRows: beforeCount,
        loadMoreVisible: canLoadMore,
        rowsAfterLoadMore: afterLoadCount,
        uniqueLinksAfterLoadMore: uniqueAfterLoad,
        rowsAfterFilter: filteredCount,
        uniqueLinksAfterFilter: filteredUnique,
      },
      error: ok
        ? null
        : 'cursor append or filter reset produced duplicate/cross-filter rows',
    };
  } finally {
    await context.close();
  }
}

async function scenarioTtlExpiry(
  browser: Browser,
  repetition: number,
): Promise<ScenarioRow> {
  const started = performance.now();
  const { context, page } = await newPage(browser, 'studentA');
  try {
    await page.goto(`${baseUrl}/app`);
    await expectDashboardData(page);
    const counts = trackRequests(page);
    await page.waitForTimeout(21_000);
    await clickNav(page, '/app/learning');
    await expectCatalog(page);
    await clickNav(page, '/app');
    await expectDashboardData(page);
    await page.waitForTimeout(400);
    const ok = counts.data.length > 0;
    return {
      scenario: 'ttl_expiry_revalidation',
      repetition,
      status: ok ? 'ok' : 'failed',
      durationMs: performance.now() - started,
      metrics: {
        waitMs: 21_000,
        dataGetsAfterExpiry: counts.data.length,
        accessGetsAfterExpiry: counts.access.length,
      },
      error: ok ? null : 'expired TTL did not trigger revalidation',
    };
  } finally {
    await context.close();
  }
}

const browser = await chromium.launch({ headless: true });
const rows: ScenarioRow[] = [];
try {
  for (let rep = 1; rep <= REPETITIONS; rep += 1) {
    for (const scenario of [
      scenarioWarmValidation,
      scenarioValidationFailure,
      scenarioAvailabilityChange,
      scenarioHistoryCursor,
      scenarioWarmCatalogBatching,
      scenarioWarmPracticeBatching,
    ]) {
      try {
        rows.push(await scenario(browser, rep));
      } catch (error) {
        rows.push({
          scenario: scenario.name,
          repetition: rep,
          status: 'failed',
          durationMs: 0,
          metrics: {},
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }
  }
  try {
    rows.push(await scenarioTtlExpiry(browser, 1));
  } catch (error) {
    rows.push({
      scenario: 'ttl_expiry_revalidation',
      repetition: 1,
      status: 'failed',
      durationMs: 0,
      metrics: {},
      error: error instanceof Error ? error.message : String(error),
    });
  }
} finally {
  await browser.close();
}
const summary = {
  label: args.label,
  generatedAt: new Date().toISOString(),
  repetitions: REPETITIONS,
  baseUrl,
  total: rows.length,
  passed: rows.filter((row) => row.status === 'ok').length,
  failed: rows.filter((row) => row.status !== 'ok').length,
  rows,
};
writeJson(`${args.outDir}/targeted-scenarios-${args.label}.json`, summary);
console.log(
  JSON.stringify({
    file: `${args.outDir}/targeted-scenarios-${args.label}.json`,
    ...summary,
    rows: undefined,
  }),
);
if (summary.failed > 0) process.exitCode = 1;
