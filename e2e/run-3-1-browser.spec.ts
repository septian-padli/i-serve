import { expect, test, type Page } from '@playwright/test';
import { startTestSmtpServer } from '../tests/setup/test-smtp-server';
import {
  completeConversationViaBrowser,
  readResultRow,
  signInAsLecturer,
  signInAsNewStudent,
  startWorker,
  stopWorker,
  waitForWorkerReady,
  workerEnv,
} from './support/run-3-1-h5r';
const LECTURER_RESULT_PATH = '/admin/results';

async function assertNoLeakedResultDetails(page: Page): Promise<void> {
  const body = await page.locator('body').innerText();
  expect(body).not.toMatch(
    /private answer|hidden guest fact|internal synthetic/i,
  );
  expect(body).not.toContain('synthetic-e2e-default');
}

test.describe.serial('RUN 3.1 H5-RECOVERY browser lifecycle coverage', () => {
  test.beforeAll(async () => {
    const smtp = await startTestSmtpServer();
    const env = workerEnv(String(smtp.port));
    const worker = startWorker(env);
    await waitForWorkerReady(worker);
    (test.info().project as unknown as Record<string, unknown>).__h5rWorker =
      worker;
    (test.info().project as unknown as Record<string, unknown>).__h5rSmtp =
      smtp;
  });

  test.afterAll(async () => {
    const extra = test.info().project as unknown as Record<string, unknown>;
    await stopWorker(extra.__h5rWorker as Parameters<typeof stopWorker>[0]);
    await (
      extra.__h5rSmtp as { close: () => Promise<void> } | undefined
    )?.close();
  });

  test('E17/E18/E19/E20: lecturer access, foreign student denial, browser/DB agreement', async ({
    browser,
    page,
  }) => {
    const studentContext = await browser.newContext();
    const studentPage = await studentContext.newPage();
    try {
      await signInAsNewStudent(studentPage);
      await completeConversationViaBrowser(studentPage);
      const historyLink = studentPage.getByRole('link', {
        name: 'View session in history',
      });
      const href = await historyLink.getAttribute('href');
      expect(href).toMatch(/\/app\/history\/[^/?]+/);
      const slug = href!.split('/').filter(Boolean).pop()!.split('?')[0]!;
      await historyLink.click();
      await expect(studentPage).toHaveURL(new RegExp(`/app/history/${slug}`));
      await expect
        .poll(async () => (await readResultRow(slug)).status, {
          timeout: 30_000,
          intervals: [200, 500, 1000],
        })
        .toBe('completed');
      await expect(
        studentPage.getByText('Assessed', { exact: true }).first(),
      ).toBeVisible({ timeout: 30_000 });
      const dbRow = await readResultRow(slug);
      expect(dbRow.final_score).not.toBeNull();

      expect(await studentPage.locator('body').innerText()).toContain(
        Number(dbRow.final_score!).toFixed(3),
      );
      await assertNoLeakedResultDetails(studentPage);

      const foreignContext = await browser.newContext();
      const foreignPage = await foreignContext.newPage();
      try {
        await signInAsNewStudent(foreignPage);
        expect(
          (
            await foreignPage.request.get(`/api/v1/sessions/${slug}/result`)
          ).status(),
        ).not.toBe(200);
        await foreignPage.goto(`/app/history/${slug}`);
        await expect(
          foreignPage
            .getByText('Session or result not found', { exact: true })
            .first(),
        ).toBeVisible();
        expect(await foreignPage.locator('body').innerText()).not.toContain(
          Number(dbRow.final_score!).toFixed(3),
        );
      } finally {
        await foreignContext.close();
      }

      await signInAsLecturer(page);
      await page.goto(LECTURER_RESULT_PATH);
      await expect(
        page.getByText('Assessment pending', { exact: false }),
      ).toHaveCount(0);
    } finally {
      await studentContext.close();
    }
  });
});
