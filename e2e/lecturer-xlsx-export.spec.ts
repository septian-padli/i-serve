import { readFile } from 'node:fs/promises';
import {
  expect,
  test,
  type Download,
  type Page,
  type Response,
} from '@playwright/test';
import {
  LECTURER_XLSX_BULK_SHEET_NAMES,
  LECTURER_XLSX_MIME,
  expectedLecturerXlsxSheetNames,
} from '../src/features/results/lecturer-xlsx-types';
import { parseWorkbook } from '../tests/results/helpers/xlsx-reader';
import { E2E_XLSX_QA_EXPORT_OPT_IN_ENV } from '../scripts/test/e2e-fixtures';
import {
  LECTURER_EMAIL,
  LECTURER_PASSWORD,
  requireEnv,
} from './support/accounts';
import { signIn } from './support/auth';
import { readDashboardFixtures } from './support/dashboard-fixtures';

const optIn = process.env[E2E_XLSX_QA_EXPORT_OPT_IN_ENV];
if (optIn !== undefined && optIn !== '1') {
  throw new Error(
    `${E2E_XLSX_QA_EXPORT_OPT_IN_ENV} must be "1" when set, got "${optIn}"`,
  );
}
const POLICY_ENABLED = optIn === '1';
const POLICY_MODE = POLICY_ENABLED ? 'enabled' : 'disabled';

async function signInLecturer(page: Page) {
  await page.goto('/login');
  await signIn(
    page,
    requireEnv(LECTURER_EMAIL, 'BOOTSTRAP_LECTURER_EMAIL'),
    requireEnv(LECTURER_PASSWORD, 'BOOTSTRAP_LECTURER_PASSWORD'),
  );
  await expect(page).toHaveURL(/\/admin(\?|$)/);
}

async function openExportMenu(
  page: Page,
  triggerName: string,
  itemName: string,
) {
  const trigger = page.getByRole('button', { name: triggerName });
  await expect(trigger).toBeEnabled();
  await trigger.click();
  const item = page.getByRole('menuitem', { name: itemName });
  await expect(item).toBeVisible();
  return item;
}

async function downloadViaMenu(
  page: Page,
  itemName: string,
): Promise<{ response: Response; download: Download }> {
  const item = page.getByRole('menuitem', { name: itemName });
  await expect(item).toBeVisible();
  const responsePromise = page.waitForResponse(
    (response) =>
      response.request().method() === 'GET' &&
      response.url().includes('/export/xlsx'),
  );
  const downloadPromise = page.waitForEvent('download');
  await item.click();
  const [response, download] = await Promise.all([
    responsePromise,
    downloadPromise,
  ]);
  return { response, download };
}

async function readDownloadedWorkbook(download: Download) {
  const path = await download.path();
  expect(path).toBeTruthy();
  return parseWorkbook(new Uint8Array(await readFile(path!)));
}

function expectXlsxAcceptHeaders(
  response: Response,
  scope: 'bulk' | 'detail',
): string {
  expect(response.status()).toBe(200);
  expect(response.headers()['content-type']).toBe(LECTURER_XLSX_MIME);
  const disposition = response.headers()['content-disposition'] ?? '';
  const prefix =
    scope === 'bulk' ? 'i-serve-lecturer-export-' : 'i-serve-session-summary-';
  const match = new RegExp(
    `^attachment; filename="${prefix}\\d{8}T\\d{6}Z\\.xlsx"$`,
  ).exec(disposition);
  expect(match, `content-disposition: ${disposition}`).not.toBeNull();
  return new RegExp(`^${prefix}\\d{8}T\\d{6}Z\\.xlsx$`).source;
}

const ENABLED_MESSAGE_EN =
  'Excel export is not enabled. Ask an administrator to enable the QA export policy.';
const ENABLED_MESSAGE_ID =
  'Ekspor Excel belum diaktifkan. Minta administrator mengaktifkan kebijakan ekspor QA.';

test.describe.serial(`Lecturer Excel export UI (${POLICY_MODE} policy)`, () => {
  test.beforeEach(async ({ page }) => {
    await signInLecturer(page);
  });
  test.afterAll(() => {
    console.log(`[lecturer-xlsx-e2e] policy mode ran: ${POLICY_MODE}`);
  });

  test('English results page exposes Export Data and Download Excel (.xlsx)', async ({
    page,
  }) => {
    await page.goto('/admin/results?activity=vocab_focus');
    const item = await openExportMenu(
      page,
      'Export Data',
      'Download Excel (.xlsx)',
    );
    if (!POLICY_ENABLED) {
      await item.click();
      await expect(
        page.getByText(ENABLED_MESSAGE_EN, { exact: true }),
      ).toBeVisible();
      return;
    }
    const { response, download } = await downloadViaMenu(
      page,
      'Download Excel (.xlsx)',
    );
    expect(new URL(response.url()).searchParams.get('activityType')).toBe(
      'vocab_focus',
    );
    const filenamePattern = expectXlsxAcceptHeaders(response, 'bulk');
    expect(download.suggestedFilename()).toMatch(new RegExp(filenamePattern));
    const parsed = await readDownloadedWorkbook(download);
    expect(parsed.sheetNames).toEqual([...LECTURER_XLSX_BULK_SHEET_NAMES]);
    const overview = parsed.sheets.find(
      (sheet) => sheet.name === '01 Overview',
    )!;
    expect(
      overview.rows.some(
        (row) =>
          (row[0] ?? '').trim() === 'Activity type' &&
          (row[1] ?? '').includes('Language Boost') &&
          (row[1] ?? '').includes('vocab_focus'),
      ),
    ).toBe(true);
    const sessions = parsed.sheets.find(
      (sheet) => sheet.name === '03 Sessions',
    )!;
    const headers = sessions.rows[0]!.map((value) =>
      (value ?? '').toLowerCase(),
    );
    const activityIndex = headers.indexOf('activity');
    const dataRows = sessions.rows
      .slice(1)
      .filter((row) => row.some((value) => (value ?? '').trim() !== ''));
    expect(dataRows.length).toBeGreaterThan(0);
    for (const row of dataRows) {
      expect((row[activityIndex] ?? '').trim()).toBe('Language Boost');
    }
  });

  test('Indonesian results page exposes Ekspor Data and Unduh Excel (.xlsx)', async ({
    page,
  }) => {
    await page.goto('/admin/results?locale=id&activity=vocab_focus');
    const item = await openExportMenu(
      page,
      'Ekspor Data',
      'Unduh Excel (.xlsx)',
    );
    if (!POLICY_ENABLED) {
      await item.click();
      await expect(
        page.getByText(ENABLED_MESSAGE_ID, { exact: true }),
      ).toBeVisible();
      return;
    }
    const { response, download } = await downloadViaMenu(
      page,
      'Unduh Excel (.xlsx)',
    );
    expect(new URL(response.url()).searchParams.get('activityType')).toBe(
      'vocab_focus',
    );
    const filenamePattern = expectXlsxAcceptHeaders(response, 'bulk');
    expect(download.suggestedFilename()).toMatch(new RegExp(filenamePattern));
    const parsed = await readDownloadedWorkbook(download);
    expect(parsed.sheetNames).toEqual([...LECTURER_XLSX_BULK_SHEET_NAMES]);
    const sessions = parsed.sheets.find(
      (sheet) => sheet.name === '03 Sessions',
    )!;
    const headers = sessions.rows[0]!.map((value) =>
      (value ?? '').toLowerCase(),
    );
    const activityIndex = headers.indexOf('activity');
    const dataRows = sessions.rows
      .slice(1)
      .filter((row) => row.some((value) => (value ?? '').trim() !== ''));
    expect(dataRows.length).toBeGreaterThan(0);
    expect(
      dataRows.every(
        (row) => (row[activityIndex] ?? '').trim() === 'Language Boost',
      ),
    ).toBe(true);
  });

  test('detail page exposes Download Report and Unduh Laporan in both locales', async ({
    page,
  }) => {
    const fixtures = readDashboardFixtures();
    const sessionSlug = fixtures.studentASessionSlugs.vocabPending;
    const expectedSheets = expectedLecturerXlsxSheetNames(
      'detail',
      'vocab_focus',
    );
    if (!POLICY_ENABLED) {
      await page.goto(`/admin/results/${sessionSlug}`);
      const enItem = await openExportMenu(
        page,
        'Download Report',
        'Download Excel (.xlsx)',
      );
      await enItem.click();
      await expect(
        page.getByText(ENABLED_MESSAGE_EN, { exact: true }),
      ).toBeVisible();

      await page.goto(`/admin/results/${sessionSlug}?locale=id`);
      const idItem = await openExportMenu(
        page,
        'Unduh Laporan',
        'Unduh Excel (.xlsx)',
      );
      await idItem.click();
      await expect(
        page.getByText(ENABLED_MESSAGE_ID, { exact: true }),
      ).toBeVisible();
      return;
    }

    for (const [locale, triggerName, itemName] of [
      ['en', 'Download Report', 'Download Excel (.xlsx)'],
      ['id', 'Unduh Laporan', 'Unduh Excel (.xlsx)'],
    ] as const) {
      await page.goto(
        locale === 'id'
          ? `/admin/results/${sessionSlug}?locale=id`
          : `/admin/results/${sessionSlug}`,
      );
      await openExportMenu(page, triggerName, itemName);
      const { response, download } = await downloadViaMenu(page, itemName);
      expect(response.url()).toContain(
        `/api/v1/results/${sessionSlug}/export/xlsx`,
      );
      const filenamePattern = expectXlsxAcceptHeaders(response, 'detail');
      expect(download.suggestedFilename()).toMatch(new RegExp(filenamePattern));
      const parsed = await readDownloadedWorkbook(download);
      expect(parsed.sheetNames).toEqual(expectedSheets);
    }
  });
});
