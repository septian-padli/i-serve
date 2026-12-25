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
  test('Student primary navigation exposes three bar destinations and Settings in the profile menu', async ({
    page,
  }) => {
    await registerStudent(page, 'QA Nav Student', uniqueStudentEmail());
    studentCookies = (await page.context().storageState()).cookies;
    const links = await captureNavLinks(page, 'Primary navigation');
    expect(links.map((link) => link.name)).toEqual([
      'Home',
      'Learning',
      'History',
    ]);
    expect(links.map((link) => link.href)).toEqual([
      '/app',
      '/app/learning',
      '/app/history',
    ]);
    await expectDestinations(page, links);

    await page.getByRole('button', { name: /Account controls$/ }).click();
    const accountMenu = page.getByRole('dialog', { name: 'Account controls' });
    await expect(accountMenu).toBeVisible();
    const settingsLink = accountMenu.getByRole('link', {
      name: 'Settings',
      exact: true,
    });
    await expect(settingsLink).toHaveAttribute('href', '/app/settings');
    await settingsLink.click();
    await expect(page).toHaveURL(/\/app\/settings(\?|$)/);
    await expect(page.locator('main')).toHaveCount(1);
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);

    await page.getByRole('button', { name: /Account controls$/ }).click();
    await expect(
      page
        .getByRole('dialog', { name: 'Account controls' })
        .getByRole('link', { name: 'Settings', exact: true }),
    ).toHaveAttribute('aria-current', 'page');
  });

  test('Settings persists the Student locale and document language', async ({
    page,
  }) => {
    await page.context().addCookies(requireStudentCookies());
    await page.goto('/app/settings?locale=en');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await page
      .getByRole('button', { name: 'Bahasa Indonesia (ID)', exact: true })
      .click();
    await expect(page).toHaveURL(/\/app\/settings\?locale=id$/);
    await expect(page.locator('html')).toHaveAttribute('lang', 'id');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Pengaturan Akun' }),
    ).toBeVisible();
    await page
      .getByRole('button', { name: 'English (EN)', exact: true })
      .click();
    await expect(page).toHaveURL(/\/app\/settings\?locale=en$/);
  });

  test('Reset link locale switch preserves the opaque token', async ({
    page,
  }) => {
    const token = 'b'.repeat(40);
    await page.goto(`/reset-password?locale=en&token=${token}`);
    await page.getByRole('combobox', { name: 'Interface language' }).click();
    await page.getByRole('option', { name: 'Bahasa Indonesia' }).click();
    await expect(page).toHaveURL(
      new RegExp(`/reset-password\\?locale=id&token=${token}$`),
    );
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
    const accountTrigger = page.getByRole('button', {
      name: /Account controls$/,
    });
    for (const route of ['/app', '/app/learning', '/app/history']) {
      await page.goto(route);
      await assertNoHorizontalOverflow(page);
      await expect(accountTrigger).toBeVisible();
      const mobileLinks = await captureNavLinks(page, 'Mobile navigation');
      expect(mobileLinks.map((link) => link.name)).toEqual([
        'Home',
        'Learning',
        'History',
      ]);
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
      'Banners',
      'Users',
      'Results',
      'Settings',
    ]);
    expect(links.map((link) => link.href)).toEqual([
      '/admin',
      '/admin/learning',
      '/admin/banners',
      '/admin/users',
      '/admin/results',
      '/admin/settings',
    ]);
    await expectDestinations(page, links);
  });

  test('Lecturer routes follow the URL locale without an in-shell switcher', async ({
    page,
  }) => {
    await page.context().addCookies(requireLecturerCookies());
    await page.goto('/admin/results?locale=en&period=last_7d');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(
      page.getByRole('link', { name: 'Bahasa Indonesia', exact: true }),
    ).toHaveCount(0);
    await page.goto('/admin/results?locale=id&period=last_7d');
    await expect(page.locator('html')).toHaveAttribute('lang', 'id');
    await expect(
      page.getByRole('heading', {
        level: 1,
        name: 'Hasil Pembelajaran',
      }),
    ).toBeVisible();
  });

  test('Lecturer drafts survive client navigation and reload with database persistence', async ({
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

    // An untouched page must not ask to discard changes.
    await page
      .getByRole('navigation', { name: 'Lecturer routes' })
      .getByRole('link', { name: 'Learning', exact: true })
      .click();
    await expect(page).toHaveURL(/\/admin\/learning(\?|$)/);
    const row = page.getByRole('row', { name: new RegExp(slug) });
    await expect(row).toBeVisible();
    await row.getByRole('link', { name: 'Manage unit' }).click();
    await expect(page).toHaveURL(
      new RegExp(`/admin/learning/${slug}(\\?locale=en)?$`),
    );
    await expect(
      page.getByRole('heading', { level: 1, name: 'Nav Draft Unit' }),
    ).toBeVisible();

    // A real edit still does.
    await page
      .getByRole('textbox', { name: 'Unit title' })
      .fill('Nav Draft Unit edited');
    await page
      .getByRole('navigation', { name: 'Lecturer routes' })
      .getByRole('link', { name: 'Learning', exact: true })
      .click();
    const discardDialog = page.getByRole('dialog');
    await expect(
      discardDialog.getByRole('heading', {
        name: 'Discard unsaved changes?',
        exact: true,
      }),
    ).toBeVisible();
    await discardDialog
      .getByRole('button', { name: 'Discard and leave', exact: true })
      .click();
    await expect(page).toHaveURL(/\/admin\/learning(\?|$)/);
    await row.getByRole('link', { name: 'Manage unit' }).click();
    await expect(
      page.getByRole('heading', { level: 1, name: 'Nav Draft Unit' }),
    ).toBeVisible();

    await page.reload();
    await expect(
      page.getByRole('heading', { level: 1, name: 'Nav Draft Unit' }),
    ).toBeVisible();

    await page.getByRole('button', { name: 'Sign out', exact: true }).click();
    await page
      .getByRole('dialog')
      .getByRole('button', { name: 'Sign out', exact: true })
      .click();
    await expect(page).toHaveURL(/\/login(\?|$)/);
    await signIn(
      page,
      requireEnv(LECTURER_EMAIL, 'BOOTSTRAP_LECTURER_EMAIL'),
      requireEnv(LECTURER_PASSWORD, 'BOOTSTRAP_LECTURER_PASSWORD'),
    );
    await expect(page).toHaveURL(/\/admin(\?|$)/);
    await page.goto('/admin/learning');
    await expect(
      page.getByRole('row', { name: new RegExp(slug) }),
    ).toBeVisible();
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
    await expect(page).toHaveURL(
      /\/app\/learning\/telephone-courtesy\/reservation-call\/conversation\/live(\?|$)/,
    );
    await page.getByRole('button', { name: 'Student turn' }).click();
    await page
      .getByRole('button', { name: 'Interrupt Guest (barge-in)' })
      .click();
    await page.getByRole('button', { name: 'Student turn' }).click();
    await page.getByRole('button', { name: 'End call' }).click();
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
      /^\/app\/history\/ses-[A-Za-z0-9_-]+\?locale=en$/,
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
    await page
      .getByRole('navigation', { name: 'Breadcrumb' })
      .getByRole('link', { name: 'History', exact: true })
      .click();
    await expect(page).toHaveURL(/\/app\/history(\?|$)/);
    await expect(
      page.locator(`a[href="${recordHref}"]:visible`).first(),
    ).toBeVisible();

    await page.reload();
    // Practice sessions persist in the database, so the record survives reload.
    await expect(
      page.locator(`a[href="${recordHref}"]:visible`).first(),
    ).toBeVisible();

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
