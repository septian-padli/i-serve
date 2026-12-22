import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  LECTURER_EMAIL,
  LECTURER_PASSWORD,
  requireEnv,
} from './support/accounts';
import {
  clearBrowserCookies,
  registerStudent,
  signIn,
  uniqueStudentEmail,
} from './support/auth';
import { readBrowserFixtures } from './support/browser-fixtures';

async function signInAsLecturer(page: Page): Promise<void> {
  await page.goto('/login');
  await signIn(
    page,
    requireEnv(LECTURER_EMAIL, 'BOOTSTRAP_LECTURER_EMAIL'),
    requireEnv(LECTURER_PASSWORD, 'BOOTSTRAP_LECTURER_PASSWORD'),
  );
  await expect(page).toHaveURL(/\/admin(\?|$)/);
}

async function minimumTargetBox(
  locator: Locator,
  label: string,
): Promise<void> {
  await expect(locator).toBeVisible();
  const box = await locator.boundingBox();
  expect(box, `${label} bounding box`).not.toBeNull();
  expect(box?.width ?? 0, `${label} width`).toBeGreaterThanOrEqual(44);
  expect(box?.height ?? 0, `${label} height`).toBeGreaterThanOrEqual(44);
}

async function expectSearchHintReadable(
  page: Page,
  label: string,
): Promise<void> {
  const search = page.getByRole('searchbox', { name: /^(Search|Cari)$/ });
  await expect(search).toHaveAttribute('placeholder', /\S/);
  await expect(search).toBeVisible();
  const measurement = await search.evaluate(async (element) => {
    const input = element as HTMLInputElement;
    await document.fonts.ready;
    const style = getComputedStyle(input);
    const context = document.createElement('canvas').getContext('2d');
    if (!context) {
      throw new Error('Canvas 2D context is unavailable');
    }
    context.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    return {
      hintWidth: context.measureText(input.placeholder).width,
      available:
        input.clientWidth -
        Number.parseFloat(style.paddingLeft) -
        Number.parseFloat(style.paddingRight),
    };
  });
  expect(measurement.available, `${label} field width`).toBeGreaterThan(0);
  expect(measurement.hintWidth, `${label} hint width`).toBeLessThanOrEqual(
    measurement.available,
  );
}

test.describe.serial('review remediation regressions', () => {
  test('forgot password removes the redundant eyebrow above the heading', async ({
    page,
  }) => {
    await page.goto('/forgot-password');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Forgot your password?' }),
    ).toBeVisible();
    await expect(
      page.getByText('Forgot password', { exact: true }),
    ).toHaveCount(0);
  });

  test('lecturer overview derives per-activity counts and keeps one primary navigation', async ({
    page,
  }) => {
    await signInAsLecturer(page);
    const statsSection = page
      .locator('[aria-labelledby]')
      .filter({
        has: page.getByRole('heading', {
          name: 'Independent activity statistics',
        }),
      })
      .first();
    await expect(statsSection).toBeVisible();
    const cards = statsSection
      .locator('div.grid')
      .first()
      .locator(':scope > div');
    const statsRes = await page.request.get('/api/v1/statistics/dashboard');
    expect(statsRes.ok()).toBe(true);
    const stats = (await statsRes.json()) as {
      activityStatistics: {
        activities: Array<{
          activityType: string;
          statistics: {
            aggregate: {
              sourceSessionCount: string;
              scoredSessionCount: string;
            } | null;
          };
        }>;
      };
    };
    const expectedActivities = [
      { type: 'conversation', label: 'Meet the Guest' },
      { type: 'activity', label: 'Catch the Point' },
      { type: 'vocab_focus', label: 'Language Boost' },
    ];
    await expect(cards).toHaveCount(expectedActivities.length);
    for (const [index, activity] of expectedActivities.entries()) {
      const aggregate = stats.activityStatistics.activities.find(
        (entry) => entry.activityType === activity.type,
      )?.statistics.aggregate;
      expect(aggregate, `persisted ${activity.type} aggregate`).not.toBeNull();
      await expect(cards.nth(index)).toContainText(activity.label);
      await expect(cards.nth(index)).toContainText(
        new RegExp(`Total sessions\\s*${aggregate?.sourceSessionCount}`),
      );
      await expect(cards.nth(index)).toContainText(
        new RegExp(`Scored sessions\\s*${aggregate?.scoredSessionCount}`),
      );
    }
    await expect(
      page.getByRole('navigation', { name: 'Lecturer routes' }),
    ).toHaveCount(0);
    await expect(
      page.getByRole('navigation', { name: 'Lecturer navigation' }),
    ).toHaveCount(1);
  });

  test('lecturer settings, editor and results keep localized labels and readable copy', async ({
    page,
  }) => {
    await signInAsLecturer(page);
    await page.goto('/admin/settings');
    await expect(page.getByText('lecturer', { exact: true })).toHaveCount(0);
    await expect(
      page.locator('main').getByText('Lecturer', { exact: true }).first(),
    ).toBeVisible();
    await page.goto('/admin/learning/create');
    await expect(
      page.getByText('Learning image placeholder', { exact: true }),
    ).toHaveCount(0);
    await page.goto('/admin/results');
    await expectSearchHintReadable(page, 'results search');
    await page.goto(
      `/admin/results/${readBrowserFixtures().activitySessionSlug}`,
    );
    await expect(
      page.getByRole('heading', {
        level: 1,
        name: /Taking a Reservation by Phone/,
      }),
    ).toBeVisible();
    await expect(page.getByText('null', { exact: true })).toHaveCount(0);
  });

  test('mobile lecturer toolbar, breadcrumb and compact practice brand reach 44px', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await signInAsLecturer(page);
    await page.goto('/admin/learning/create');
    await minimumTargetBox(
      page.getByRole('button', { name: 'Bold' }),
      'Tiptap toolbar button',
    );
    await page.goto('/admin/settings');
    await minimumTargetBox(
      page
        .getByRole('navigation', { name: 'Lecturer routes' })
        .getByRole('link', { name: 'Dashboard' }),
      'Breadcrumb link',
    );
    await clearBrowserCookies(page);
    await registerStudent(page, 'QA Target Student', uniqueStudentEmail());
    await page.goto(
      '/app/learning/telephone-courtesy/reservation-call/activity',
    );
    await minimumTargetBox(
      page.getByRole('button', { name: 'Exit practice', exact: true }),
      'Compact mobile practice exit button',
    );
    await page.setViewportSize({ width: 640, height: 844 });
    await minimumTargetBox(
      page.locator('a[aria-label="i-serve"]').first(),
      'Compact practice brand',
    );
  });

  test('results search hint fits the field at desktop and mobile in both locales', async ({
    page,
  }) => {
    await signInAsLecturer(page);
    for (const locale of ['en', 'id'] as const) {
      await page.goto(`/admin/results?locale=${locale}`);
      await expectSearchHintReadable(page, `desktop ${locale}`);
    }
    await page.setViewportSize({ width: 390, height: 844 });
    for (const locale of ['en', 'id'] as const) {
      await page.goto(`/admin/results?locale=${locale}`);
      await expectSearchHintReadable(page, `mobile ${locale}`);
    }
  });

  test('short breadcrumb links reach the 44px mobile target in both locales', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await signInAsLecturer(page);
    const meRes = await page.request.get('/api/v1/me');
    expect(meRes.ok()).toBe(true);
    const me = (await meRes.json()) as { slug: string };
    await page.goto(`/admin/users/${me.slug}`);
    await minimumTargetBox(
      page
        .getByRole('navigation', { name: 'Lecturer routes' })
        .getByRole('link', { name: 'Users', exact: true }),
      'Users breadcrumb link',
    );
    await page.goto(
      `/admin/results/${readBrowserFixtures().conversationSessionSlug}?locale=id`,
    );
    await minimumTargetBox(
      page.getByRole('link', { name: 'Kembali ke hasil', exact: true }),
      'Mobile result back link',
    );
    await page.goto('/admin/results?locale=id');
    await minimumTargetBox(
      page
        .getByRole('navigation', { name: 'Rute dosen' })
        .getByRole('link', { name: 'Dasbor', exact: true }),
      'Dasbor breadcrumb link',
    );
    await clearBrowserCookies(page);
    await registerStudent(page, 'QA Breadcrumb Student', uniqueStudentEmail());
    await page.goto('/app/learning');
    await minimumTargetBox(
      page
        .getByRole('navigation', { name: 'Breadcrumb' })
        .getByRole('link', { name: 'Home', exact: true }),
      'Home breadcrumb link',
    );
  });

  test('mobile table row links reach the 44px target', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await signInAsLecturer(page);
    await page.goto('/admin/learning');
    await page
      .getByRole('searchbox', { name: 'Search' })
      .fill('Telephone Courtesy');
    await minimumTargetBox(
      page.getByRole('link', { name: /Telephone Courtesy/ }).first(),
      'Unit row link',
    );
    await minimumTargetBox(
      page.getByRole('link', { name: 'Manage unit', exact: true }).first(),
      'Unit row action link',
    );
    await page.goto('/admin/users');
    const firstUserLink = page
      .locator('main table tbody tr td a, main article a')
      .first();
    await expect(firstUserLink).toBeVisible();
    await minimumTargetBox(firstUserLink, 'User row link');
    await page.goto('/admin/results');
    const resultsGroup = page.getByRole('group', {
      name: 'Filtered pilot session results',
    });
    await minimumTargetBox(
      resultsGroup.getByRole('link').first(),
      'Result student row link',
    );
    await minimumTargetBox(
      page.getByRole('link', { name: 'Inspect', exact: true }).first(),
      'Result row action link',
    );
    await page.goto('/admin/learning/telephone-courtesy');
    await minimumTargetBox(
      page
        .getByRole('link', {
          name: 'Taking a Reservation by Phone',
          exact: true,
        })
        .first(),
      'Scenario row link',
    );
  });
});
