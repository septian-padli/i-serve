import { expect, test, type Page } from '@playwright/test';
import {
  LECTURER_EMAIL,
  LECTURER_PASSWORD,
  requireEnv,
} from './support/accounts';
import { signIn } from './support/auth';
import { readBrowserFixtures } from './support/browser-fixtures';

async function signInLecturer(page: Page) {
  await page.goto('/login');
  await signIn(
    page,
    requireEnv(LECTURER_EMAIL, 'BOOTSTRAP_LECTURER_EMAIL'),
    requireEnv(LECTURER_PASSWORD, 'BOOTSTRAP_LECTURER_PASSWORD'),
  );
  await expect(page).toHaveURL(/\/admin(\?|$)/);
}

const ENABLED_MESSAGE_EN =
  'Excel export is not enabled. Ask an administrator to enable the QA export policy.';
const ENABLED_MESSAGE_ID =
  'Ekspor Excel belum diaktifkan. Minta administrator mengaktifkan kebijakan ekspor QA.';

test.describe.serial('Lecturer Excel export UI', () => {
  test.beforeEach(async ({ page }) => {
    await signInLecturer(page);
  });

  test('English results page exposes Export Data and Download Excel (.xlsx)', async ({
    page,
  }) => {
    await page.goto('/admin/results');
    const trigger = page.getByRole('button', { name: 'Export Data' });
    await expect(trigger).toBeEnabled();
    await trigger.click();
    const item = page.getByRole('menuitem', {
      name: 'Download Excel (.xlsx)',
    });
    await expect(item).toBeVisible();
    await item.click();
    await expect(
      page.getByText(ENABLED_MESSAGE_EN, { exact: true }),
    ).toBeVisible();
  });

  test('Indonesian results page exposes Ekspor Data and Unduh Excel (.xlsx)', async ({
    page,
  }) => {
    await page.goto('/admin/results?locale=id');
    const trigger = page.getByRole('button', { name: 'Ekspor Data' });
    await expect(trigger).toBeEnabled();
    await trigger.click();
    const item = page.getByRole('menuitem', { name: 'Unduh Excel (.xlsx)' });
    await expect(item).toBeVisible();
    await item.click();
    await expect(
      page.getByText(ENABLED_MESSAGE_ID, { exact: true }),
    ).toBeVisible();
  });

  test('detail page exposes Download Report and Unduh Laporan in both locales', async ({
    page,
  }) => {
    const fixtures = readBrowserFixtures();
    await page.goto(`/admin/results/${fixtures.conversationSessionSlug}`);
    const reportTrigger = page.getByRole('button', { name: 'Download Report' });
    await expect(reportTrigger).toBeEnabled();
    await reportTrigger.click();
    await page
      .getByRole('menuitem', { name: 'Download Excel (.xlsx)' })
      .click();
    await expect(
      page.getByText(ENABLED_MESSAGE_EN, { exact: true }),
    ).toBeVisible();

    await page.goto(
      `/admin/results/${fixtures.conversationSessionSlug}?locale=id`,
    );
    const indonesianTrigger = page.getByRole('button', {
      name: 'Unduh Laporan',
    });
    await expect(indonesianTrigger).toBeEnabled();
    await indonesianTrigger.click();
    await page.getByRole('menuitem', { name: 'Unduh Excel (.xlsx)' }).click();
    await expect(
      page.getByText(ENABLED_MESSAGE_ID, { exact: true }),
    ).toBeVisible();
  });
});
