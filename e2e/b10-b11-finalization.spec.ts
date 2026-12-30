import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { E2E_XLSX_EXPORT_OPT_IN_ENV } from '../scripts/test/e2e-fixtures';
import {
  LECTURER_EMAIL,
  LECTURER_PASSWORD,
  requireEnv,
} from './support/accounts';
import { signIn } from './support/auth';
import { readDashboardFixtures } from './support/dashboard-fixtures';

async function signInLecturer(page: Page) {
  await page.goto('/login');
  await signIn(
    page,
    requireEnv(LECTURER_EMAIL, 'BOOTSTRAP_LECTURER_EMAIL'),
    requireEnv(LECTURER_PASSWORD, 'BOOTSTRAP_LECTURER_PASSWORD'),
  );
  await expect(page).toHaveURL(/\/admin(\?|$)/);
}

test('export UI exposes the Excel download menu and reports the disabled policy state', async ({
  page,
}) => {
  await signInLecturer(page);
  await page.goto('/admin/results');
  const exportButton = page.getByRole('button', { name: 'Export Data' });
  await expect(exportButton).toBeEnabled();
  await exportButton.click();
  const downloadItem = page.getByRole('menuitem', {
    name: 'Download Excel (.xlsx)',
  });
  await expect(downloadItem).toBeVisible();

  if (process.env[E2E_XLSX_EXPORT_OPT_IN_ENV] === '1') {
    const downloadPromise = page.waitForEvent('download');
    await downloadItem.click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(
      /^i-serve-lecturer-export-\d{8}T\d{6}Z\.xlsx$/,
    );
    const path = await download.path();
    expect(path).toBeTruthy();
    const xlsx = await readFile(path!);
    expect(xlsx.subarray(0, 2).toString('utf8')).toBe('PK');
  } else {
    await downloadItem.click();
    await expect(
      page.getByText(
        'Excel export is not enabled. Ask an administrator to enable it on the server.',
        { exact: true },
      ),
    ).toBeVisible();
  }
});

test('Student role cannot read the Lecturer export endpoint', async ({
  page,
}) => {
  const fixtures = readDashboardFixtures();
  await page.goto('/login');
  await signIn(page, fixtures.studentA.email, fixtures.studentA.password);
  await expect(page).toHaveURL(/\/app(\?|$)/);
  const response = await page.request.get('/api/v1/results/export');
  expect(response.status()).toBe(403);
});

test('unauthenticated export request is denied', async ({ request }) => {
  const response = await request.get('/api/v1/results/export');
  expect(response.status()).toBe(401);
});
