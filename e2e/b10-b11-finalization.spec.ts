import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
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

test('export UI distinguishes the disabled policy state and enabled synthetic download', async ({
  page,
}) => {
  await signInLecturer(page);
  await page.goto('/admin/results');
  const exportButton = page.getByRole('button', { name: 'Export CSV' });
  await expect(exportButton).toBeEnabled();

  if (process.env.ENABLE_SYNTHETIC_CSV_EXPORT === 'true') {
    const downloadPromise = page.waitForEvent('download');
    await exportButton.click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe('i-serve-synthetic-results.csv');
    const path = await download.path();
    expect(path).toBeTruthy();
    const csv = await readFile(path!, 'utf8');
    expect(csv).toContain('"record_id","participant_ref"');
    expect(csv).toContain('"synthetic"');
    expect(csv).toContain('"true"');
    expect(csv).toContain('prt_');
    expect(csv).not.toContain('student_name');
    expect(csv).not.toContain('student_slug');
    await expect(
      page.getByText('Synthetic CSV downloaded', { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText(
        'The file contains synthetic-only records using the provisional export column allowlist.',
        { exact: true },
      ),
    ).toBeVisible();
  } else {
    await exportButton.click();
    await expect(
      page.getByText(/Export is unavailable: O-07\/O-08/),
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
