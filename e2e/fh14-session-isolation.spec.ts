import { expect, test, type Page } from '@playwright/test';
import { signIn, signOut } from './support/auth';
import { readDashboardFixtures } from './support/dashboard-fixtures';

/**
 * FH-14: one account's session, cache and rendered content must never survive
 * into another tab or another account.
 */

const STUDENT_A_NAME = 'QA Dashboard Student A';
const STUDENT_B_NAME = 'QA Dashboard Student B';

async function signInStudent(
  page: Page,
  account: 'studentA' | 'studentB',
): Promise<void> {
  const fixtures = readDashboardFixtures();
  const fixture = fixtures[account];
  await page.goto('/login');
  await signIn(page, fixture.email, fixture.password);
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

async function expectDashboard(page: Page, name: string): Promise<void> {
  await expect(
    page.getByRole('heading', { level: 1, name: `Welcome, ${name}` }),
  ).toBeVisible();
}

async function expectNoPrivateContent(page: Page, name: string): Promise<void> {
  await expect(page.getByText(name)).toHaveCount(0);
}

async function persistedStorage(page: Page): Promise<{
  local: string[];
  session: string[];
  localValues: string;
}> {
  return page.evaluate(() => ({
    local: Object.keys(window.localStorage),
    session: Object.keys(window.sessionStorage),
    localValues: Object.values(window.localStorage).join('\n'),
  }));
}

test.describe.serial('FH-14 session isolation', () => {
  test('cross-tab logout clears the other tab and the next account sees only its own content', async ({
    context,
    page,
  }) => {
    await signInStudent(page, 'studentA');
    await expectDashboard(page, STUDENT_A_NAME);
    await clickNav(page, '/app/learning');
    await expectCatalogLoaded(page);

    const second = await context.newPage();
    await second.goto('/app/learning');
    await expectCatalogLoaded(second);

    await signOut(page);
    // The other tab receives the session-sync storage event, clears its cache
    // and reloads; the shared cookie jar is already signed out.
    await expect(second).toHaveURL(/\/login(\?|$)/, { timeout: 15_000 });
    await expectNoPrivateContent(second, STUDENT_A_NAME);

    const afterLogout = await persistedStorage(page);
    expect(afterLogout.session).toEqual([]);
    expect(afterLogout.localValues).not.toContain(STUDENT_A_NAME);
    expect(
      afterLogout.local.every((key) => key === 'iserve:session-sync'),
    ).toBe(true);

    await signInStudent(page, 'studentB');
    await expectDashboard(page, STUDENT_B_NAME);
    await expectNoPrivateContent(page, STUDENT_A_NAME);
    await clickNav(page, '/app/learning');
    await expectCatalogLoaded(page);
    await expectNoPrivateContent(page, STUDENT_A_NAME);

    await second.goto('/app');
    await expectDashboard(second, STUDENT_B_NAME);
    await expectNoPrivateContent(second, STUDENT_A_NAME);
    await second.close();
  });

  test('a delayed response from the previous account cannot overwrite the next account', async ({
    page,
  }) => {
    await signInStudent(page, 'studentA');
    await expectDashboard(page, STUDENT_A_NAME);
    await clickNav(page, '/app/learning');
    await expectCatalogLoaded(page);

    const delayedGate = Promise.withResolvers<void>();
    let delayedStarted = false;
    let capturedStatus: number | null = null;
    await page.route('**/api/v1/me/access*', async (route) => {
      if (delayedStarted) {
        await route.continue();
        return;
      }
      delayedStarted = true;
      // Capture Student A's authoritative response now, but do not deliver it
      // until Student B is signed in.
      const captured = await route.fetch();
      capturedStatus = captured.status();
      await delayedGate.promise;
      await route.fulfill({ response: captured }).catch(() => undefined);
    });
    try {
      // Focus triggers fresh access validation without leaving the page.
      await page.evaluate(() => window.dispatchEvent(new Event('focus')));
      await expect.poll(() => capturedStatus, { timeout: 10_000 }).toBe(200);
      await signOut(page);
      await signInStudent(page, 'studentB');
      await expectDashboard(page, STUDENT_B_NAME);
    } finally {
      delayedGate.resolve();
      await page.unroute('**/api/v1/me/access*');
    }
    await page.waitForTimeout(500);
    await expectDashboard(page, STUDENT_B_NAME);
    await expectNoPrivateContent(page, STUDENT_A_NAME);
    await clickNav(page, '/app/learning');
    await expectCatalogLoaded(page);
    await expectNoPrivateContent(page, STUDENT_A_NAME);
  });

  test('failed sign-in cleanup publishes session end and allows a clean retry', async ({
    page,
  }) => {
    const fixtures = readDashboardFixtures();
    await page.route('**/api/v1/me', (route) =>
      route.fulfill({
        status: 403,
        contentType: 'application/problem+json',
        body: JSON.stringify({
          type: 'about:blank',
          title: 'Account unavailable',
          status: 403,
        }),
      }),
    );
    await page.goto('/login');
    await signIn(page, fixtures.studentA.email, fixtures.studentA.password);
    await expect(
      page.getByText(/account access is unavailable/i),
    ).toBeVisible();
    await expect(page).toHaveURL(/\/login(\?|$)/);
    await expectNoPrivateContent(page, STUDENT_A_NAME);
    const marker = await page.evaluate(() =>
      window.localStorage.getItem('iserve:session-sync'),
    );
    expect(marker).not.toBeNull();
    await page.unroute('**/api/v1/me');
    await signIn(page, fixtures.studentA.email, fixtures.studentA.password);
    await expect(page).toHaveURL(/\/app(\?|$)/);
    await expectDashboard(page, STUDENT_A_NAME);
  });
  test('offline protected navigation hides private content and recovers after reconnect', async ({
    page,
  }) => {
    await signInStudent(page, 'studentA');
    await expectDashboard(page, STUDENT_A_NAME);
    await page.route('**/api/v1/**', (route) =>
      route.abort('internetdisconnected'),
    );
    try {
      await clickNav(page, '/app/learning');
      await expect(
        page.getByRole('button', { name: /try again|coba lagi/i }).first(),
      ).toBeVisible({ timeout: 15_000 });
      await expect(
        page.locator('a[href^="/app/learning/telephone-courtesy"]'),
      ).toHaveCount(0);
    } finally {
      await page.unroute('**/api/v1/**');
    }
    await page
      .getByRole('button', { name: /try again|coba lagi/i })
      .first()
      .click();
    await expectCatalogLoaded(page);
    await expect(page).toHaveURL(/\/app\/learning(\?|$)/);
    // Denial path: failed fresh validation hides restricted cached content.
    await page.route('**/api/v1/me/access*', (route) =>
      route.abort('internetdisconnected'),
    );
    try {
      await page.evaluate(() => window.dispatchEvent(new Event('focus')));
      await expect(
        page.getByRole('button', { name: /try again|coba lagi/i }).first(),
      ).toBeVisible({ timeout: 15_000 });
      await expect(
        page.locator('a[href^="/app/learning/telephone-courtesy"]'),
      ).toHaveCount(0);
    } finally {
      await page.unroute('**/api/v1/me/access*');
    }
    await page
      .getByRole('button', { name: /try again|coba lagi/i })
      .first()
      .click();
    await expectCatalogLoaded(page);
    await clickNav(page, '/app');
    await expectDashboard(page, STUDENT_A_NAME);
    await signOut(page);
    await expect(page).toHaveURL(/\/login(\?|$)/);
    await expectNoPrivateContent(page, STUDENT_A_NAME);
    // Expiry stays server-authoritative: cleared cookies fail closed.
    await signInStudent(page, 'studentA');
    await expectDashboard(page, STUDENT_A_NAME);
    await page.context().clearCookies();
    await page.reload();
    await expect(page).toHaveURL(/\/login(\?|$)/);
    await expectNoPrivateContent(page, STUDENT_A_NAME);
  });
});
