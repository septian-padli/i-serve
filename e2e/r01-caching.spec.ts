import { expect, test, type Page, type Request } from '@playwright/test';
import { signIn, signOut } from './support/auth';
import { readDashboardFixtures } from './support/dashboard-fixtures';
import { e2eBaseUrl, lecturerCookie } from './support/banners';

function isApiDataGet(request: Request): boolean {
  if (request.method() !== 'GET') return false;
  const path = new URL(request.url()).pathname;
  return (
    path.startsWith('/api/v1/') &&
    path !== '/api/v1/me/access' &&
    !path.startsWith('/api/auth/')
  );
}
function isAccessValidation(request: Request): boolean {
  if (request.method() !== 'GET') return false;
  return new URL(request.url()).pathname === '/api/v1/me/access';
}
async function openUnitDetail(page: Page, unitSlug: string): Promise<void> {
  await clickNav(page, '/app/learning');
  await expectCatalogLoaded(page);
  await page
    .locator(`a[href^="/app/learning/${unitSlug}"]:visible`)
    .first()
    .click();
  await expect(page).toHaveURL(new RegExp(`/app/learning/${unitSlug}(\\?|$)`));
}
async function signInStudentA(page: Page): Promise<void> {
  const fixtures = readDashboardFixtures();
  await page.goto('/login');
  await signIn(page, fixtures.studentA.email, fixtures.studentA.password);
  await expect(page).toHaveURL(/\/app(\?|$)/);
}
async function clickNav(page: Page, href: string): Promise<void> {
  await page
    .locator(`nav a[href="${href}"]:visible, nav a[href^="${href}?"]:visible`)
    .first()
    .click();
  await expect(page).toHaveURL(
    new RegExp(`${href.replaceAll('/', '\\/')}(\\?|$)`),
  );
}
async function expectCatalogLoaded(page: Page): Promise<void> {
  await expect(
    page.locator('a[href^="/app/learning/telephone-courtesy"]').first(),
  ).toBeVisible();
  await expect(
    page.locator('a[href^="/app/learning/menu-talk"]').first(),
  ).toBeVisible();
}

test.describe.serial('R01 cached reads and fresh authorization', () => {
  test('warm student navigation reuses data and runs mandatory access validation', async ({
    page,
  }) => {
    await signInStudentA(page);
    await expect(
      page.getByRole('heading', {
        level: 1,
        name: 'Welcome, QA Dashboard Student A',
      }),
    ).toBeVisible();
    await expect(
      page.getByText(/^4 of \d+ available activities completed$/),
    ).toBeVisible();

    const dataGets: string[] = [];
    const accessGets: string[] = [];
    page.on('request', (request) => {
      if (isAccessValidation(request)) accessGets.push(request.url());
      else if (isApiDataGet(request)) dataGets.push(request.url());
    });

    await clickNav(page, '/app/learning');
    await expectCatalogLoaded(page);
    await page.waitForTimeout(300);

    dataGets.length = 0;
    accessGets.length = 0;

    // Warm revisit through the persistent shell: dashboard first, then catalog.
    await clickNav(page, '/app');
    await expect(
      page.getByRole('heading', {
        level: 1,
        name: 'Welcome, QA Dashboard Student A',
      }),
    ).toBeVisible();
    await page.waitForTimeout(300);
    expect(dataGets, 'warm dashboard data GETs').toEqual([]);
    expect(accessGets.length).toBeGreaterThan(0);

    await clickNav(page, '/app/learning');
    await expectCatalogLoaded(page);
    await page.waitForTimeout(400);
    expect(dataGets, 'warm catalog data GETs').toEqual([]);
    expect(accessGets.length).toBeGreaterThan(1);
  });

  test('validation failure hides cached restricted content and recovers without data refetch', async ({
    page,
  }) => {
    await signInStudentA(page);
    await clickNav(page, '/app/learning');
    await expectCatalogLoaded(page);
    await expect(page.getByRole('progressbar').first()).toBeVisible();
    await clickNav(page, '/app');
    await expect(
      page.getByRole('heading', {
        level: 1,
        name: 'Welcome, QA Dashboard Student A',
      }),
    ).toBeVisible();

    const dataGets: string[] = [];
    page.on('request', (request) => {
      if (isApiDataGet(request)) dataGets.push(request.url());
    });
    await page.route('**/api/v1/me/access*', (route) => route.abort());
    await clickNav(page, '/app/learning');

    await expect(
      page.locator('a[href^="/app/learning/telephone-courtesy"]'),
    ).toHaveCount(0);
    const retry = page
      .getByRole('button', { name: /try again|coba lagi/i })
      .first();
    await expect(retry).toBeVisible();
    expect(dataGets, 'no data GET while validation fails').toEqual([]);

    await page.unroute('**/api/v1/me/access*');
    await retry.click();
    await expectCatalogLoaded(page);
    await page.waitForTimeout(300);
    expect(dataGets, 'cached data reused after validation recovers').toEqual(
      [],
    );
  });

  test('logout and account switch never leak the previous account cache', async ({
    page,
  }) => {
    const fixtures = readDashboardFixtures();
    await signInStudentA(page);
    await clickNav(page, '/app/learning');
    await expectCatalogLoaded(page);
    await signOut(page);
    await signIn(page, fixtures.studentB.email, fixtures.studentB.password);
    await expect(page).toHaveURL(/\/app(\?|$)/);
    await expect(
      page.getByRole('heading', {
        level: 1,
        name: 'Welcome, QA Dashboard Student B',
      }),
    ).toBeVisible();
    await expect(page.getByText('QA Dashboard Student A')).toHaveCount(0);
    const persisted = await page.evaluate(() => ({
      local: Object.keys(window.localStorage),
      session: Object.keys(window.sessionStorage),
      localValues: Object.values(window.localStorage).join('\n'),
    }));
    expect(persisted.session).toEqual([]);
    expect(persisted.localValues).not.toContain('QA Dashboard Student A');
    expect(persisted.local.every((key) => key === 'iserve:session-sync')).toBe(
      true,
    );
  });

  test('lecturer availability change invalidates the warm student unit revision', async ({
    page,
  }) => {
    await signInStudentA(page);
    await clickNav(page, '/app/learning');
    await expectCatalogLoaded(page);
    await page
      .locator('a[href^="/app/learning/telephone-courtesy"]:visible')
      .first()
      .click();
    await expect(page).toHaveURL(/\/app\/learning\/telephone-courtesy(\?|$)/);
    const activityLink = page.locator(
      'a[href^="/app/learning/telephone-courtesy/reservation-call/activity"]',
    );
    await expect(activityLink.first()).toBeVisible();

    const baseUrl = e2eBaseUrl();
    const cookie = await lecturerCookie();
    const configUrl = `${baseUrl}/api/v1/units/telephone-courtesy/scenarios/reservation-call/activities/activity`;
    const configResponse = await fetch(configUrl, {
      headers: { cookie },
    });
    expect(configResponse.status).toBe(200);
    const initialEtag = configResponse.headers.get('etag');
    expect(initialEtag).toBeTruthy();
    const disable = await fetch(`${configUrl}/availability`, {
      method: 'PATCH',
      headers: {
        cookie,
        origin: baseUrl,
        'content-type': 'application/json',
        'if-match': initialEtag ?? '',
      },
      body: JSON.stringify({ enabled: false }),
    });
    expect(disable.status).toBe(200);
    const disabledEtag = disable.headers.get('etag');
    expect(disabledEtag).toBeTruthy();

    try {
      await clickNav(page, '/app');
      await expect(
        page.getByRole('heading', {
          level: 1,
          name: 'Welcome, QA Dashboard Student A',
        }),
      ).toBeVisible();
      await openUnitDetail(page, 'telephone-courtesy');
      await expect(
        page.getByRole('heading', {
          level: 3,
          name: 'Taking a Reservation by Phone',
        }),
      ).toBeVisible();
      await expect(
        page.locator(
          'a[href^="/app/learning/telephone-courtesy/reservation-call/conversation"]',
        ),
      ).toBeVisible();
      await expect(activityLink).toHaveCount(0);
    } finally {
      const enable = await fetch(`${configUrl}/availability`, {
        method: 'PATCH',
        headers: {
          cookie,
          origin: baseUrl,
          'content-type': 'application/json',
          'if-match': disabledEtag ?? '',
        },
        body: JSON.stringify({ enabled: true }),
      });
      expect(enable.status).toBe(200);
    }

    await clickNav(page, '/app');
    await openUnitDetail(page, 'telephone-courtesy');
    await expect(activityLink.first()).toBeVisible();
  });
});
