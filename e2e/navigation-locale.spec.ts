import { expect, test, type Page } from '@playwright/test';
import {
  LECTURER_EMAIL,
  LECTURER_PASSWORD,
  requireEnv,
} from './support/accounts';
import {
  registerStudent,
  signIn,
  signOut,
  uniqueStudentEmail,
} from './support/auth';
import {
  assertNoHorizontalOverflow,
  assertPageStructure,
  captureNavLinks,
  localeSwitchHref,
  type NavLink,
} from './support/ui';
import { deleteAuthUser } from './support/db';

interface StoredCookie {
  name: string;
  value: string;
  domain: string;
  path: string;
  expires: number;
  httpOnly: boolean;
  secure: boolean;
  sameSite: 'Strict' | 'Lax' | 'None';
}

let studentCookies: StoredCookie[] = [];
let lecturerCookies: StoredCookie[] = [];

function requireStudentCookies(): StoredCookie[] {
  if (studentCookies.length === 0) {
    throw new Error('Student cookies were not captured by registration');
  }
  return studentCookies;
}

function requireLecturerCookies(): StoredCookie[] {
  if (lecturerCookies.length === 0) {
    throw new Error('Lecturer cookies were not captured by sign-in');
  }
  return lecturerCookies;
}

async function expectDestinations(page: Page, links: NavLink[]): Promise<void> {
  expect(links.length).toBeGreaterThan(0);
  for (const link of links) {
    expect(link.href, `href for ${link.name}`).toMatch(/^\/(app|admin)/);
    const response = await page.goto(link.href);
    expect(response?.status(), `status for ${link.name}`).toBe(200);
    await expect(page.locator('main')).toHaveCount(1);
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
  }
}

test.describe.serial('navigation, locale and page composition', () => {
  test('Student primary navigation exposes exactly the approved destinations', async ({
    page,
  }) => {
    await registerStudent(page, 'QA Nav Student', uniqueStudentEmail());
    studentCookies = (await page.context().storageState()).cookies;
    const links = await captureNavLinks(page, 'Primary navigation');
    expect(links.map((link) => link.name)).toEqual([
      'Home',
      'Learning',
      'History',
      'Settings',
    ]);
    expect(links.map((link) => link.href)).toEqual([
      '/app',
      '/app/learning',
      '/app/history',
      '/app/settings',
    ]);
    await expectDestinations(page, links);
  });

  test('Locale switch keeps the Student pathname and every query value', async ({
    page,
  }) => {
    await page.context().addCookies(requireStudentCookies());
    await page.goto('/app/history?locale=en&view=compact');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await page
      .getByRole('button', { name: /account and language controls/i })
      .click();
    const toIndonesian = localeSwitchHref(page, 'id');
    await expect(toIndonesian).toHaveAttribute(
      'href',
      '/app/history?locale=id&view=compact',
    );
    await toIndonesian.click();
    await expect(page).toHaveURL(/\/app\/history\?locale=id&view=compact$/);
    await expect(page.locator('html')).toHaveAttribute('lang', 'id');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Riwayat Pembelajaran' }),
    ).toBeVisible();
    await page
      .getByRole('button', { name: /kontrol akun dan bahasa/i })
      .click();
    await expect(localeSwitchHref(page, 'en')).toHaveAttribute(
      'href',
      '/app/history?locale=en&view=compact',
    );
  });

  test('Reset link locale switch preserves the opaque token', async ({
    page,
  }) => {
    const token = 'b'.repeat(40);
    await page.goto(`/reset-password?locale=en&token=${token}`);
    const toIndonesian = localeSwitchHref(page, 'id');
    await expect(toIndonesian).toHaveAttribute(
      'href',
      `/reset-password?locale=id&token=${token}`,
    );
    await toIndonesian.click();
    await expect(page).toHaveURL(new RegExp(`token=${token}$`));
    await expect(page.locator('html')).toHaveAttribute('lang', 'id');
  });

  test('Focused practice owns one header, main and skip link with no app navigation', async ({
    page,
  }) => {
    await page.context().addCookies(requireStudentCookies());
    await page.goto(
      '/app/learning/telephone-courtesy/reservation-call/activity',
    );
    await assertPageStructure(page, 'Taking a Reservation by Phone');
    await expect(page.locator('header')).toHaveCount(1);
    await expect(page.locator('main')).toHaveCount(1);
    await expect(
      page.getByRole('link', { name: 'Skip to main content', exact: true }),
    ).toHaveCount(1);
    await expect(page.getByRole('navigation')).toHaveCount(0);
    await expect(
      page.getByRole('navigation', { name: 'Primary navigation' }),
    ).toHaveCount(0);
    await expect(
      page.getByRole('button', { name: 'Sign out', exact: true }),
    ).toHaveCount(0);
    await expect(
      page.getByRole('link', { name: 'Learning', exact: true }),
    ).toHaveCount(0);
  });

  test('Mobile Student layout fits the viewport and keeps keyboard skip access', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.context().addCookies(requireStudentCookies());
    for (const route of ['/app', '/app/learning', '/app/history']) {
      await page.goto(route);
      await assertNoHorizontalOverflow(page);
      await expect(
        page.getByRole('navigation', { name: 'Mobile navigation' }),
      ).toBeVisible();
    }
    await page.goto('/app');
    // `/app` streams a loading shell first; wait for the real Student shell so
    // the keyboard focus target exists before the first Tab.
    await expect(
      page.getByRole('navigation', { name: 'Mobile navigation' }),
    ).toBeVisible();
    await page.keyboard.press('Tab');
    const skipLink = page.getByRole('link', {
      name: 'Skip to main content',
      exact: true,
    });
    await expect(skipLink).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/#main-content$/);
  });

  test('Lecturer navigation exposes exactly the approved destinations', async ({
    page,
  }) => {
    await page.goto('/login');
    await signIn(
      page,
      requireEnv(LECTURER_EMAIL, 'BOOTSTRAP_LECTURER_EMAIL'),
      requireEnv(LECTURER_PASSWORD, 'BOOTSTRAP_LECTURER_PASSWORD'),
    );
    await expect(page).toHaveURL(/\/admin(\?|$)/);
    lecturerCookies = (await page.context().storageState()).cookies;
    const links = await captureNavLinks(page, 'Lecturer navigation');
    expect(links.map((link) => link.name)).toEqual([
      'Dashboard',
      'Learning',
      'Users',
      'Results',
      'Settings',
    ]);
    expect(links.map((link) => link.href)).toEqual([
      '/admin',
      '/admin/learning',
      '/admin/users',
      '/admin/results',
      '/admin/settings',
    ]);
    await expectDestinations(page, links);
  });

  test('Locale switch keeps the Lecturer pathname and filters', async ({
    page,
  }) => {
    await page.context().addCookies(requireLecturerCookies());
    await page.goto('/admin/results?locale=en&period=last_7d');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(localeSwitchHref(page, 'id')).toHaveAttribute(
      'href',
      '/admin/results?locale=id&period=last_7d',
    );
    await localeSwitchHref(page, 'id').click();
    await expect(page).toHaveURL(/\/admin\/results\?locale=id&period=last_7d$/);
    await expect(
      page.getByRole('heading', {
        level: 1,
        name: 'Hasil Pembelajaran',
      }),
    ).toBeVisible();
  });

  test('Lecturer drafts survive client navigation and reset on reload and sign-out', async ({
    page,
  }) => {
    await page.context().addCookies(requireLecturerCookies());
    const slug = `nav-draft-${Date.now().toString(36)}`;
    await page.goto('/admin/learning/create');
    await page
      .getByRole('textbox', { name: 'Unit title' })
      .fill('Nav Draft Unit');
    await page.getByRole('textbox', { name: 'Unit slug' }).fill(slug);
    await page
      .locator('[contenteditable="true"]')
      .first()
      .fill('Synthetic material typed for the navigation test.');
    await page.getByRole('button', { name: 'Create draft' }).click();
    await expect(page).toHaveURL(
      new RegExp(`/admin/learning/${slug}(\\?locale=en)?$`),
    );
    await expect(
      page.getByRole('heading', { level: 1, name: 'Nav Draft Unit' }),
    ).toBeVisible();

    await page.getByRole('link', { name: 'Back to units' }).click();
    await expect(page).toHaveURL(/\/admin\/learning(\?|$)/);
    const row = page.getByRole('row', { name: /Nav Draft Unit/ });
    await expect(row).toBeVisible();
    await row.getByRole('link', { name: 'Manage unit' }).click();
    await expect(page).toHaveURL(
      new RegExp(`/admin/learning/${slug}(\\?locale=en)?$`),
    );
    await expect(
      page.getByRole('heading', { level: 1, name: 'Nav Draft Unit' }),
    ).toBeVisible();

    await page.reload();
    await expect(
      page.getByText('Unit not found', { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole('heading', { level: 1, name: 'Nav Draft Unit' }),
    ).toHaveCount(0);

    await page.goto('/admin/learning/create');
    await page
      .getByRole('textbox', { name: 'Unit title' })
      .fill('Nav Logout Unit');
    await page
      .getByRole('textbox', { name: 'Unit slug' })
      .fill(`logout-${Date.now().toString(36)}`);
    await page
      .locator('[contenteditable="true"]')
      .first()
      .fill('Synthetic material typed before sign-out.');
    await page.getByRole('button', { name: 'Create draft' }).click();
    await expect(
      page.getByRole('heading', { level: 1, name: 'Nav Logout Unit' }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Sign out', exact: true }).click();
    await expect(page).toHaveURL(/\/login(\?|$)/);
    await signIn(
      page,
      requireEnv(LECTURER_EMAIL, 'BOOTSTRAP_LECTURER_EMAIL'),
      requireEnv(LECTURER_PASSWORD, 'BOOTSTRAP_LECTURER_PASSWORD'),
    );
    await expect(page).toHaveURL(/\/admin(\?|$)/);
    await page.goto('/admin/learning');
    await expect(
      page.getByText('Nav Logout Unit', { exact: true }),
    ).toHaveCount(0);
  });

  test('Student practice continuity flows into history and resets on account change', async ({
    page,
  }) => {
    const firstEmail = uniqueStudentEmail();
    await registerStudent(page, 'QA Continuity One', firstEmail);
    await page.goto(
      '/app/learning/telephone-courtesy/reservation-call/conversation',
    );
    await page.getByRole('button', { name: 'Start conversation' }).click();
    await page.getByRole('button', { name: 'Student turn' }).click();
    await page
      .getByRole('button', { name: 'Interrupt Guest (barge-in)' })
      .click();
    await page.getByRole('button', { name: 'Resume listening' }).click();
    await page.getByRole('button', { name: 'Finish conversation' }).click();
    await expect(
      page.getByText('Post-session assessment pending', { exact: true }),
    ).toBeVisible();
    const recordLink = page.getByRole('link', {
      name: 'View session in history',
      exact: true,
    });
    const recordHref = await recordLink.getAttribute('href');
    expect(recordHref).toMatch(
      /^\/app\/history\/sess-local-conversation-\d+\?locale=en$/,
    );

    await recordLink.click();
    await expect(
      page.getByText(
        'Assessment is pending or still processing. No score has been computed.',
        {
          exact: true,
        },
      ),
    ).toBeVisible();
    await page.getByRole('link', { name: 'Back to history' }).click();
    await expect(page).toHaveURL(/\/app\/history(\?|$)/);
    expect(
      await page
        .locator(`a[href="${recordHref}"]`)
        .evaluateAll((nodes) =>
          nodes.some(
            (node) => node instanceof HTMLElement && node.offsetParent !== null,
          ),
        ),
    ).toBe(true);

    await page.reload();
    await expect(page.locator(`a[href="${recordHref}"]`)).toHaveCount(0);
    expect(
      await page.locator('a[href^="/app/history/sess-demo-"]').count(),
    ).toBeGreaterThan(0);

    await signOut(page);
    const secondEmail = uniqueStudentEmail();
    try {
      await registerStudent(page, 'QA Continuity Two', secondEmail);
      await page.goto(recordHref ?? '/app/history');
      await expect(
        page.getByRole('heading', {
          level: 1,
          name: 'Session or result not found',
        }),
      ).toBeVisible();
    } finally {
      expect(await deleteAuthUser(firstEmail)).toBe(1);
      expect(await deleteAuthUser(secondEmail)).toBe(1);
    }
  });
});
