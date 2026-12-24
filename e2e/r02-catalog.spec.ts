import { expect, test, type Page, type Request } from '@playwright/test';
import { signIn, signOut } from './support/auth';
import { readDashboardFixtures } from './support/dashboard-fixtures';
import { e2eBaseUrl, lecturerCookie } from './support/banners';
import { setStudentStatus } from './support/db';
import {
  disableR02UnitActivities,
  enableR02UnitActivities,
  hideR02CatalogUnits,
  renameR02Unit,
  seedR02CatalogUnits,
  setR02UnitPublished,
} from './support/r02-catalog';

const EXTRA_UNIT_SLUG = 'r02-extra-01';
const EXTRA_UNIT_TITLE = 'R02 Extra Unit 01';

test.beforeAll(async () => {
  await seedR02CatalogUnits();
});

test.afterAll(async () => {
  await hideR02CatalogUnits();
});

interface RequestLog {
  card: URL[];
  detail: URL[];
  scenario: URL[];
  projection: URL[];
  access: URL[];
  data: URL[];
  failed: string[];
  clear: () => void;
}

function pathOf(request: Request): string {
  return new URL(request.url()).pathname;
}

function isCardPageGet(request: Request): boolean {
  if (request.method() !== 'GET') return false;
  const url = new URL(request.url());
  return (
    url.pathname === '/api/v1/learning/units' &&
    url.searchParams.get('view') === 'card'
  );
}

function isUnitDetailGet(request: Request): boolean {
  return (
    request.method() === 'GET' &&
    /^\/api\/v1\/learning\/units\/[^/]+$/.test(pathOf(request))
  );
}

function isScenarioGet(request: Request): boolean {
  return (
    request.method() === 'GET' &&
    /^\/api\/v1\/learning\/units\/[^/]+\/scenarios\/[^/]+$/.test(
      pathOf(request),
    )
  );
}

function isProjectionGet(request: Request): boolean {
  if (request.method() !== 'GET') return false;
  const url = new URL(request.url());
  return (
    url.pathname === '/api/v1/me/dashboard' && url.searchParams.has('unitSlugs')
  );
}

function isAccessGet(request: Request): boolean {
  return request.method() === 'GET' && pathOf(request) === '/api/v1/me/access';
}

function isDataGet(request: Request): boolean {
  if (request.method() !== 'GET') return false;
  const path = pathOf(request);
  return (
    path.startsWith('/api/v1/') &&
    !isAccessGet(request) &&
    !path.startsWith('/api/auth/')
  );
}

function track(page: Page): RequestLog {
  const log: RequestLog = {
    card: [],
    detail: [],
    scenario: [],
    projection: [],
    access: [],
    data: [],
    failed: [],
    clear: () => {
      log.card.length = 0;
      log.detail.length = 0;
      log.scenario.length = 0;
      log.projection.length = 0;
      log.access.length = 0;
      log.data.length = 0;
      log.failed.length = 0;
    },
  };
  page.on('request', (request) => {
    if (isCardPageGet(request)) log.card.push(new URL(request.url()));
    if (isUnitDetailGet(request)) log.detail.push(new URL(request.url()));
    if (isScenarioGet(request)) log.scenario.push(new URL(request.url()));
    if (isProjectionGet(request)) log.projection.push(new URL(request.url()));
    if (isAccessGet(request)) log.access.push(new URL(request.url()));
    if (isDataGet(request)) log.data.push(new URL(request.url()));
  });
  page.on('requestfailed', (request) => {
    if (isDataGet(request) || isAccessGet(request)) {
      log.failed.push(request.url());
    }
  });
  return log;
}

function cardLinks(page: Page) {
  return page.locator('a[href^="/app/learning/"]');
}

async function expectSixCards(page: Page): Promise<void> {
  await expect(cardLinks(page)).toHaveCount(6, { timeout: 20_000 });
}

async function signInStudent(
  page: Page,
  key: 'studentA' | 'studentB' = 'studentA',
): Promise<void> {
  const fixtures = readDashboardFixtures();
  await page.goto('/login');
  await signIn(page, fixtures[key].email, fixtures[key].password);
  await expect(page).toHaveURL(/\/app(\?|$)/);
}

async function gotoCatalog(page: Page): Promise<void> {
  await page.goto('/app/learning');
  await expectSixCards(page);
}

async function navTo(page: Page, href: string): Promise<void> {
  await page
    .locator(`nav a[href="${href}"]:visible, nav a[href^="${href}?"]:visible`)
    .first()
    .click();
  await expect(page).toHaveURL(
    new RegExp(`${href.replaceAll('/', '\\/')}(\\?|$)`),
  );
}

async function gotoDashboardAndBack(page: Page): Promise<void> {
  await navTo(page, '/app');
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
  await navTo(page, '/app/learning');
  await expectSixCards(page);
}

test.describe('R02 catalog card projection', () => {
  test('cold catalog renders six meaningful cards from the card endpoint only', async ({
    page,
  }) => {
    await signInStudent(page);
    const log = track(page);
    await gotoCatalog(page);

    // Old N+1: one list GET plus one detail GET per card. New contract: one
    // card page GET and no eager detail.
    expect(log.detail, 'no eager detail GET').toEqual([]);
    expect(log.card.length).toBeGreaterThanOrEqual(1);
    for (const url of log.card) {
      expect(url.searchParams.get('view')).toBe('card');
      expect(url.searchParams.get('pageSize')).toBe('6');
    }
    expect(
      log.access.some((url) => url.searchParams.has('catalog')),
      'access validation carries the catalog context',
    ).toBe(true);

    // Meaningful content: title link, objective preview + count, scenario
    // count, activity badge and CTA.
    const extraCard = page.locator('div.group').filter({
      has: page.locator('a[href^="/app/learning/r02-extra-01"]'),
    });
    await expect(
      page.locator('a[href^="/app/learning/r02-extra-01"]'),
    ).toBeVisible();
    await expect(extraCard.getByText('3 objectives')).toBeVisible();
    await expect(extraCard.getByText('+1 more')).toBeVisible();
    await expect(extraCard.getByText('1 scenario')).toBeVisible();
    await expect(extraCard.getByText('Meet the Guest')).toBeVisible();
    await expect(extraCard.getByText('Open unit')).toBeVisible();
  });

  test('first unit opens detail once, then back and revisit reuse it', async ({
    page,
  }) => {
    await signInStudent(page);
    await gotoCatalog(page);
    const log = track(page);

    await page.locator(`a[href^="/app/learning/${EXTRA_UNIT_SLUG}"]`).click();
    await expect(page).toHaveURL(
      new RegExp(`/app/learning/${EXTRA_UNIT_SLUG}(\\?|$)`),
    );
    await expect(
      page.getByRole('heading', { level: 1, name: EXTRA_UNIT_TITLE }),
    ).toBeVisible();
    expect(log.detail).toHaveLength(1);
    expect(log.detail[0]!.pathname).toBe(
      `/api/v1/learning/units/${EXTRA_UNIT_SLUG}`,
    );

    await page
      .locator('nav[aria-label="Breadcrumb"] a[href^="/app/learning"]')
      .first()
      .click();
    await expectSixCards(page);
    const detailAfterBack = log.detail.length;

    await page.locator(`a[href^="/app/learning/${EXTRA_UNIT_SLUG}"]`).click();
    await expect(
      page.getByRole('heading', { level: 1, name: EXTRA_UNIT_TITLE }),
    ).toBeVisible();
    expect(log.detail.length, 'revisit reuses the cached detail').toBe(
      detailAfterBack,
    );

    // Focused practice content is reused after leaving and reopening.
    const practiceLink = page
      .locator(
        `a[href^="/app/learning/${EXTRA_UNIT_SLUG}/r02-extra-scenario-01/conversation"]`,
      )
      .first();
    await practiceLink.click();
    await expect(page).toHaveURL(/\/conversation(\/|\?|$)/);
    await expect(
      page.getByRole('button', { name: /start conversation/i }),
    ).toBeVisible();
    const scenarioLoads = log.scenario.length;
    expect(scenarioLoads).toBeGreaterThan(0);
    await page.goBack();
    await expect(
      page.getByRole('heading', { level: 1, name: EXTRA_UNIT_TITLE }),
    ).toBeVisible();
    await practiceLink.click();
    await expect(page).toHaveURL(/\/conversation(\/|\?|$)/);
    await expect(
      page.getByRole('button', { name: /start conversation/i }),
    ).toBeVisible();
    expect(log.scenario.length, 'practice content reused').toBe(scenarioLoads);
  });

  test('warm fresh catalog issues zero data GETs after fresh access validation', async ({
    page,
  }) => {
    await signInStudent(page);
    await gotoCatalog(page);
    await expect(page.getByText(/activity completed/i).first()).toBeVisible();
    const log = track(page);
    await navTo(page, '/app');
    await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
    log.clear();

    await navTo(page, '/app/learning');
    await expectSixCards(page);
    await page.waitForTimeout(400);
    expect(log.data, 'warm catalog data GETs').toEqual([]);
    expect(log.access.length).toBeGreaterThanOrEqual(1);
    expect(
      log.access.some((url) => url.searchParams.has('catalog')),
      'warm validation binds the catalog context',
    ).toBe(true);
  });
});

test.describe('R02 catalog search and filters', () => {
  test('fast typing debounces, cancels stale requests and resets the page', async ({
    page,
  }) => {
    await signInStudent(page);
    await gotoCatalog(page);
    // Move to page 2 first so a search must reset to page 1.
    await page.getByRole('button', { name: 'Next' }).click();
    await expect(page.getByRole('button', { name: 'Previous' })).toBeEnabled();
    const log = track(page);

    const search = page.getByRole('searchbox');
    await search.fill('menu');
    await search.fill('telephone');
    await expect(
      page.locator('a[href^="/app/learning/telephone-courtesy"]'),
    ).toBeVisible();
    await expect(cardLinks(page)).toHaveCount(1);

    const searches = log.card.map((url) => url.searchParams.get('search'));
    expect(searches.at(-1)).toBe('telephone');
    expect(searches.every((value) => value !== 'menu')).toBe(true);
    for (const url of log.card) expect(url.searchParams.get('page')).toBe('1');
  });

  test('empty search, clear, activity filter and pagination stay consistent', async ({
    page,
  }) => {
    await signInStudent(page);
    await gotoCatalog(page);
    const search = page.getByRole('searchbox');

    await search.fill('zzz-no-such-unit');
    await expect(
      page.getByRole('heading', { name: 'No matching learning units' }),
    ).toBeVisible();
    await expect(cardLinks(page)).toHaveCount(0);

    await page.getByRole('button', { name: /clear search/i }).click();
    await expectSixCards(page);

    await page.getByRole('button', { name: 'Meet the Guest' }).first().click();
    const filteredCards = page.locator('div.group').filter({
      has: page.locator('a[href^="/app/learning/"]'),
    });
    await expect(filteredCards.first()).toBeVisible();
    const count = await filteredCards.count();
    expect(count).toBeGreaterThan(0);
    for (let index = 0; index < count; index += 1) {
      await expect(
        filteredCards.nth(index).getByText('Meet the Guest'),
      ).toBeVisible();
    }

    await page.getByRole('button', { name: /reset filters/i }).click();
    await expectSixCards(page);

    await page.getByRole('button', { name: 'Next' }).click();
    await expect(page.getByRole('button', { name: 'Previous' })).toBeEnabled();
    const pageTwoCards = await cardLinks(page).count();
    expect(pageTwoCards).toBeGreaterThan(0);
    expect(pageTwoCards).toBeLessThan(6);
  });
});

test.describe('R02 catalog projection and security states', () => {
  test('projection failure keeps cards usable and recovers on revisit', async ({
    page,
  }) => {
    await signInStudent(page);
    await gotoCatalog(page);
    await navTo(page, '/app');
    await page.route('**/api/v1/me/dashboard*', (route) => route.abort());

    await navTo(page, '/app/learning');
    await expectSixCards(page);
    await expect(page.getByText('Unable to load learning catalog')).toHaveCount(
      0,
    );

    await page.unroute('**/api/v1/me/dashboard*');
    await gotoDashboardAndBack(page);
  });

  test('no restricted content flashes while access validation is delayed', async ({
    page,
  }) => {
    await signInStudent(page);
    await gotoCatalog(page);
    await expect(page.getByText(/activity completed/i).first()).toBeVisible();
    await navTo(page, '/app');
    await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();

    await page.route('**/api/v1/me/access*', async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 1200));
      await route.continue();
    });
    const log = track(page);
    await page.locator('nav a[href="/app/learning"]:visible').first().click();

    // During the deliberately slow validation the cached card page must stay
    // hidden, but no new data GET is needed to render it afterwards.
    await page.waitForTimeout(400);
    await expect(cardLinks(page)).toHaveCount(0);
    await expectSixCards(page);
    expect(log.data).toEqual([]);
    await page.unroute('**/api/v1/me/access*');
  });

  test('validation failure hides cached cards and retry recovers without a data GET', async ({
    page,
  }) => {
    await signInStudent(page);
    await gotoCatalog(page);
    await expect(page.getByText(/activity completed/i).first()).toBeVisible();
    await navTo(page, '/app');
    await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();

    await page.route('**/api/v1/me/access*', (route) => route.abort());
    const log = track(page);
    await navTo(page, '/app/learning');
    await expect(cardLinks(page)).toHaveCount(0);
    const retry = page
      .getByRole('button', { name: /try again|coba lagi/i })
      .first();
    await expect(retry).toBeVisible();
    expect(log.data, 'no data GET while validation fails').toEqual([]);

    await page.unroute('**/api/v1/me/access*');
    await retry.click();
    await expectSixCards(page);
    expect(log.card, 'cached card page reused after validation').toEqual([]);
  });

  test('unit detail validates access before issuing the unit data GET', async ({
    page,
  }) => {
    await signInStudent(page);
    await gotoCatalog(page);
    const log = track(page);
    await page.route('**/api/v1/me/access*', async (route) => {
      const { promise, resolve } = Promise.withResolvers<void>();
      setTimeout(resolve, 1200);
      await promise;
      await route.continue();
    });
    await page.locator(`a[href^="/app/learning/${EXTRA_UNIT_SLUG}"]`).click();
    await expect(page).toHaveURL(
      new RegExp(`/app/learning/${EXTRA_UNIT_SLUG}(\\?|$)`),
    );
    await page.waitForTimeout(300);
    expect(
      log.detail,
      'no unit data GET before fresh access validation resolves',
    ).toEqual([]);
    await expect(
      page.getByRole('heading', { level: 1, name: EXTRA_UNIT_TITLE }),
    ).toBeVisible();
    expect(log.detail).toHaveLength(1);
    await page.unroute('**/api/v1/me/access*');
  });

  test('cached unit detail remount validates access before display', async ({
    page,
  }) => {
    await signInStudent(page);
    await gotoCatalog(page);
    const log = track(page);
    const unitHeading = page.getByRole('heading', {
      level: 1,
      name: EXTRA_UNIT_TITLE,
    });

    await page.locator(`a[href^="/app/learning/${EXTRA_UNIT_SLUG}"]`).click();
    await expect(page).toHaveURL(
      new RegExp(`/app/learning/${EXTRA_UNIT_SLUG}(\\?|$)`),
    );
    await expect(unitHeading).toBeVisible();
    expect(log.detail).toHaveLength(1);

    await page
      .locator('nav[aria-label="Breadcrumb"] a[href^="/app/learning"]')
      .first()
      .click();
    await expectSixCards(page);

    const lateAccess = Promise.withResolvers<void>();
    const releaseLate = Promise.withResolvers<void>();
    let holdAccess = false;
    let held = false;
    await page.route('**/api/v1/me/access*', async (route) => {
      if (holdAccess) {
        if (!held) {
          held = true;
          lateAccess.resolve();
        }
        await releaseLate.promise;
      }
      await route.continue().catch(() => undefined);
    });
    try {
      holdAccess = true;
      await page.locator(`a[href^="/app/learning/${EXTRA_UNIT_SLUG}"]`).click();
      await expect(page).toHaveURL(
        new RegExp(`/app/learning/${EXTRA_UNIT_SLUG}(\\?|$)`),
      );
      await lateAccess.promise;
      await expect(unitHeading).toHaveCount(0);
      expect(log.detail, 'cached remount issues no new data GET').toHaveLength(
        1,
      );
      releaseLate.resolve();
      await expect(unitHeading).toBeVisible();
      expect(log.detail).toHaveLength(1);
    } finally {
      releaseLate.resolve();
      await page.unroute('**/api/v1/me/access*');
    }
  });

  test('each warm remount runs a fresh access validation without a data GET', async ({
    page,
  }) => {
    await signInStudent(page);
    await gotoCatalog(page);
    const log = track(page);

    for (let cycle = 1; cycle <= 2; cycle += 1) {
      await navTo(page, '/app');
      await expect(
        page.getByRole('heading', { level: 1 }).first(),
      ).toBeVisible();
      log.clear();

      await navTo(page, '/app/learning');
      await expectSixCards(page);
      expect(
        log.access.length,
        `access revalidated on remount ${cycle}`,
      ).toBeGreaterThan(0);
      expect(log.card, `no card data GET on warm remount ${cycle}`).toEqual([]);
      expect(
        log.detail,
        `no unit detail data GET on warm remount ${cycle}`,
      ).toEqual([]);
    }
  });

  test('focus revalidation hides warm catalog content until access resolves', async ({
    page,
  }) => {
    await signInStudent(page);
    await gotoCatalog(page);
    const log = track(page);

    const started = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    let armed = true;
    await page.route('**/api/v1/me/access*', async (route) => {
      const url = new URL(route.request().url());
      if (armed && url.searchParams.has('catalog')) {
        armed = false;
        started.resolve();
        await release.promise;
      }
      await route.continue().catch(() => undefined);
    });

    try {
      await page.evaluate(() => window.dispatchEvent(new Event('focus')));
      await started.promise;
      await expect(cardLinks(page)).toHaveCount(0);
      expect(log.data).toEqual([]);

      release.resolve();
      await expectSixCards(page);
    } finally {
      release.resolve();
      await page.unroute('**/api/v1/me/access*');
    }
  });

  test('leaving during pending validation surfaces no catalog error and remount revalidates', async ({
    page,
  }) => {
    await signInStudent(page);
    await gotoCatalog(page);
    const log = track(page);

    const started = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    let armed = true;
    await page.route('**/api/v1/me/access*', async (route) => {
      const url = new URL(route.request().url());
      if (armed && url.searchParams.has('catalog')) {
        armed = false;
        started.resolve();
        await release.promise;
      }
      await route.continue().catch(() => undefined);
    });

    try {
      await page.evaluate(() => window.dispatchEvent(new Event('focus')));
      await started.promise;

      await navTo(page, '/app');
      await expect(
        page.getByRole('heading', { level: 1 }).first(),
      ).toBeVisible();
      await expect(
        page.getByText('Unable to load learning catalog'),
      ).toHaveCount(0);
      await expect(
        page.getByRole('button', { name: /try again|coba lagi/i }),
      ).toHaveCount(0);

      release.resolve();
      await page.unroute('**/api/v1/me/access*');
      const accessBefore = log.access.length;
      await navTo(page, '/app/learning');
      await expectSixCards(page);
      expect(log.access.length).toBeGreaterThan(accessBefore);
    } finally {
      release.resolve();
      await page.unroute('**/api/v1/me/access*');
    }
  });

  test('card and access endpoints keep their authorization boundaries', async ({
    page,
    request,
  }) => {
    const fixtures = readDashboardFixtures();
    const base = e2eBaseUrl();
    const cardUrl = `${base}/api/v1/learning/units?view=card`;

    expect((await request.get(cardUrl)).status()).toBe(401);

    await signInStudent(page, 'studentB');
    expect((await page.request.get(cardUrl)).status()).toBe(200);
    expect(
      (
        await page.request.get(
          `${base}/api/v1/me/access?catalog=page%3D1%26pageSize%3D6`,
        )
      ).status(),
    ).toBe(200);

    await setStudentStatus(fixtures.studentB.email, 'inactive');
    try {
      expect((await page.request.get(cardUrl)).status()).toBe(403);
      expect(
        (
          await page.request.get(
            `${base}/api/v1/me/access?catalog=page%3D1%26pageSize%3D6`,
          )
        ).status(),
      ).toBe(403);
    } finally {
      await setStudentStatus(fixtures.studentB.email, 'active');
    }

    const lecturer = await request.get(cardUrl, {
      headers: { cookie: await lecturerCookie() },
    });
    expect(lecturer.status()).toBe(403);
  });

  test('unauthenticated visitor never reaches the catalog', async ({
    page,
  }) => {
    await page.goto('/app/learning');
    await expect(page).toHaveURL(/\/login/);
  });

  test('account switch never leaks the previous catalog cache', async ({
    page,
  }) => {
    const fixtures = readDashboardFixtures();
    await signInStudent(page, 'studentA');
    await gotoCatalog(page);
    await signOut(page);
    await signIn(page, fixtures.studentB.email, fixtures.studentB.password);
    await expect(page).toHaveURL(/\/app(\?|$)/);
    await gotoCatalog(page);
    const persisted = await page.evaluate(() => ({
      session: Object.keys(window.sessionStorage),
      localValues: Object.values(window.localStorage).join('\n'),
    }));
    expect(persisted.session).toEqual([]);
    expect(persisted.localValues).not.toContain('QA Dashboard Student A');
  });

  test('logout in one tab ends the catalog session in another tab', async ({
    context,
    page,
  }) => {
    await signInStudent(page);
    await gotoCatalog(page);
    const second = await context.newPage();
    await second.goto('/app/learning');
    await expectSixCards(second);

    await signOut(page);
    await expect(second).toHaveURL(/\/login(\?|$)/, { timeout: 10_000 });
    await second.goto('/app/learning');
    await expect(second).toHaveURL(/\/login(\?|$)/);
    await second.close();
  });
});

test.describe('R02 collection mutation in the browser', () => {
  test('warm catalog refreshes on a real mutation and not when unchanged', async ({
    page,
  }) => {
    await signInStudent(page);
    await gotoCatalog(page);
    // Keep the mutated unit on the current page.
    await page.getByRole('searchbox').fill(EXTRA_UNIT_TITLE);
    await expect(
      page.locator(`a[href^="/app/learning/${EXTRA_UNIT_SLUG}"]`),
    ).toBeVisible();

    // Unchanged cache: a revisit runs access validation but no card data GET.
    const warm = track(page);
    await gotoDashboardAndBack(page);
    await page.getByRole('searchbox').fill(EXTRA_UNIT_TITLE);
    await expect(
      page.locator(`a[href^="/app/learning/${EXTRA_UNIT_SLUG}"]`),
    ).toBeVisible();
    expect(warm.card).toEqual([]);

    try {
      // Title metadata change is detected by the page-scoped revision.
      await renameR02Unit(EXTRA_UNIT_SLUG, 'R02 Extra Unit 01 Renamed');
      const afterRename = track(page);
      await gotoDashboardAndBack(page);
      await page.getByRole('searchbox').fill('R02 Extra Unit 01 Renamed');
      await expect(
        page.getByText('R02 Extra Unit 01 Renamed').first(),
      ).toBeVisible();
      expect(afterRename.card.length).toBeGreaterThan(0);

      // Disabling every activity removes the unit from the collection.
      await disableR02UnitActivities(EXTRA_UNIT_SLUG);
      const afterDisable = track(page);
      await gotoDashboardAndBack(page);
      await page.getByRole('searchbox').fill('R02 Extra Unit 01 Renamed');
      await expect(
        page.locator(`a[href^="/app/learning/${EXTRA_UNIT_SLUG}"]`),
      ).toHaveCount(0);
      expect(afterDisable.card.length).toBeGreaterThan(0);

      // Republishing it fills the collection again.
      await enableR02UnitActivities(EXTRA_UNIT_SLUG);
      const afterEnable = track(page);
      await gotoDashboardAndBack(page);
      await page.getByRole('searchbox').fill('R02 Extra Unit 01 Renamed');
      await expect(
        page.locator(`a[href^="/app/learning/${EXTRA_UNIT_SLUG}"]`),
      ).toBeVisible();
      expect(afterEnable.card.length).toBeGreaterThan(0);

      // Empty search result becomes filled after a metadata change.
      await page.getByRole('searchbox').fill('r02 empty-to-filled token');
      await expect(
        page.getByRole('heading', { name: 'No matching learning units' }),
      ).toBeVisible();
      await renameR02Unit('r02-extra-02', 'r02 empty-to-filled token unit');
      const afterFill = track(page);
      await gotoDashboardAndBack(page);
      await page.getByRole('searchbox').fill('r02 empty-to-filled token');
      await expect(
        page.locator('a[href^="/app/learning/r02-extra-02"]'),
      ).toBeVisible();
      expect(afterFill.card.length).toBeGreaterThan(0);
    } finally {
      await enableR02UnitActivities(EXTRA_UNIT_SLUG);
      await renameR02Unit(EXTRA_UNIT_SLUG, EXTRA_UNIT_TITLE);
      await renameR02Unit('r02-extra-02', 'R02 Extra Unit 02');
      await setR02UnitPublished(EXTRA_UNIT_SLUG, true);
    }
  });
});

test.describe('R02 network resilience', () => {
  test('API offline fails closed and reconnect recovers', async ({ page }) => {
    await signInStudent(page);
    await gotoCatalog(page);
    await navTo(page, '/app');
    await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();

    await page.route('**/api/v1/**', (route) =>
      route.abort('internetdisconnected'),
    );
    await navTo(page, '/app/learning');
    await expect(cardLinks(page)).toHaveCount(0);
    await expect(
      page.getByRole('button', { name: /try again|coba lagi/i }).first(),
    ).toBeVisible();

    await page.unroute('**/api/v1/**');
    await page
      .getByRole('button', { name: /try again|coba lagi/i })
      .first()
      .click();
    await expectSixCards(page);
  });

  test('a late response never overwrites a newer search', async ({ page }) => {
    await signInStudent(page);
    await gotoCatalog(page);
    let firstCardRequest = true;
    await page.route('**/api/v1/learning/units?*', async (route) => {
      if (firstCardRequest) {
        firstCardRequest = false;
        await new Promise((resolve) => setTimeout(resolve, 800));
      }
      await route.continue().catch(() => {});
    });

    const search = page.getByRole('searchbox');
    await search.fill('telephone');
    // Let the debounce fire so the first card request exists and is delayed.
    await page.waitForTimeout(350);
    await search.fill('menu');
    await expect(
      page.locator('a[href^="/app/learning/menu-talk"]'),
    ).toBeVisible();
    await page.waitForTimeout(1200);
    await expect(
      page.locator('a[href^="/app/learning/menu-talk"]'),
    ).toBeVisible();
    await expect(
      page.locator('a[href^="/app/learning/telephone-courtesy"]'),
    ).toHaveCount(0);
    await page.unroute('**/api/v1/learning/units?*');
  });

  test('progress TTL (20s) and published content TTL (180s) expire separately', async ({
    page,
  }) => {
    await page.clock.install();
    await signInStudent(page);
    await gotoCatalog(page);
    await expect(page.getByText(/activity completed/i).first()).toBeVisible();
    const log = track(page);

    await page.clock.fastForward(15_000);
    await gotoDashboardAndBack(page);
    expect(log.card, 'content fresh at 15s').toEqual([]);
    expect(log.projection, 'progress fresh at 15s').toEqual([]);

    log.clear();
    await page.clock.fastForward(10_000); // 25s
    await gotoDashboardAndBack(page);
    expect(log.projection.length, 'progress expired after 20s').toBeGreaterThan(
      0,
    );
    expect(log.card, 'content still fresh at 25s').toEqual([]);

    log.clear();
    await page.clock.fastForward(200_000); // 225s
    await gotoDashboardAndBack(page);
    expect(log.card.length, 'content expired after 180s').toBeGreaterThan(0);
  });
});
