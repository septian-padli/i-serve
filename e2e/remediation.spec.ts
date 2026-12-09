import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  LECTURER_EMAIL,
  LECTURER_PASSWORD,
  requireEnv,
} from './support/accounts';
import { registerStudent, signIn, uniqueStudentEmail } from './support/auth';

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

test.describe.serial('review remediation regressions', () => {
  test('forgot password removes the redundant eyebrow above the heading', async ({
    page,
  }) => {
    await page.goto('/forgot-password');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Recover your password' }),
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
    await expect(cards).toHaveCount(3);
    await expect(cards.nth(0)).toContainText('AI Conversation');
    await expect(cards.nth(0)).toContainText(/Total sessions\s*3/);
    await expect(cards.nth(0)).toContainText(/Scored sessions\s*1/);
    await expect(cards.nth(0)).not.toContainText(/\b7\b/);
    await expect(cards.nth(1)).toContainText('AI Activity');
    await expect(cards.nth(1)).toContainText(/Total sessions\s*3/);
    await expect(cards.nth(1)).toContainText(/Scored sessions\s*2/);
    await expect(cards.nth(1)).not.toContainText(/\b7\b/);
    await expect(cards.nth(2)).toContainText('Vocab Focus');
    await expect(cards.nth(2)).toContainText(/Total sessions\s*1/);
    await expect(cards.nth(2)).toContainText(/Scored sessions\s*0/);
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
      page.getByText('Lecturer', { exact: true }).first(),
    ).toBeVisible();
    await page.goto('/admin/learning/create');
    await expect(
      page.getByText('Learning image placeholder', { exact: true }),
    ).toHaveCount(0);
    await page.goto('/admin/results');
    await expect(page.getByRole('searchbox')).toHaveAttribute(
      'placeholder',
      'Search student, unit, or scenario...',
    );
    await page.goto('/admin/results/sess-demo-activity');
    await expect(
      page.getByText(/Question text hidden per O-05 visibility policy/),
    ).toHaveCount(5);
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
    await page.context().clearCookies();
    await registerStudent(page, 'QA Target Student', uniqueStudentEmail());
    await page.goto(
      '/app/learning/telephone-courtesy/reservation-call/activity',
    );
    await minimumTargetBox(
      page.locator('a[aria-label="i-serve"]').first(),
      'Compact practice brand',
    );
  });
});
