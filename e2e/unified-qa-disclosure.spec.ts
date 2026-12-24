import { expect, test } from '@playwright/test';

/**
 * Entry-level internal QA disclosure coverage. The E2E server inherits the
 * runner environment, so the same spec covers both the default disabled flag
 * and an explicitly enabled QA disclosure deployment without arbitrary waits.
 */
const disclosureEnabled = process.env.ISERVE_INTERNAL_QA_DISCLOSURE === 'true';

test.describe('internal QA disclosure at sign-in', () => {
  test('login entry reflects the disclosure flag in both locales', async ({
    page,
  }) => {
    for (const locale of ['en', 'id'] as const) {
      await page.goto(`/login?locale=${locale}`);
      const disclosure = page.getByTestId('internal-qa-disclosure');
      if (disclosureEnabled) {
        await expect(disclosure).toBeVisible();
        await expect(disclosure).toContainText('Internal QA workspace');
        await expect(disclosure).toContainText('Ruang kerja QA internal');
        await expect(disclosure).toContainText('not certified evidence');
        await expect(disclosure).toContainText('bukan bukti tersertifikasi');
      } else {
        await expect(disclosure).toHaveCount(0);
        await expect(page.locator('body')).not.toContainText('Internal QA');
      }
      await expect(page.locator('body')).not.toContainText('[SYNTHETIC]');
    }
  });
});
