import { expect, test } from '@playwright/test';

test.describe('login entry labels', () => {
  test('renders no internal QA disclosure or synthetic labels in both locales', async ({
    page,
  }) => {
    for (const locale of ['en', 'id'] as const) {
      await page.goto(`/login?locale=${locale}`);
      await expect(page.getByTestId('internal-qa-disclosure')).toHaveCount(0);
      const body = page.locator('body');
      await expect(body).not.toContainText('Internal QA');
      await expect(body).not.toContainText('[SYNTHETIC]');
    }
  });
});
