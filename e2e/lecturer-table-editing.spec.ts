import { expect, test, type Page } from '@playwright/test';
import {
  LECTURER_EMAIL,
  LECTURER_PASSWORD,
  requireEnv,
} from './support/accounts';
import { signIn } from './support/auth';

const SCENARIO_PATH =
  '/admin/learning/telephone-courtesy/scenarios/reservation-call';

// A phone keyboard closes as soon as its input loses focus or is removed.
test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

/**
 * Pads the question bank to 12 rows (two pages) in the browser only, so paging
 * can be checked without changing the shared fixture. Nothing is saved.
 */
async function openQuestionBank(page: Page): Promise<void> {
  await page.route('**/activities/activity/questions?**', async (route) => {
    const response = await route.fetch();
    const body = (await response.json()) as {
      items: Array<Record<string, unknown>>;
      pagination: Record<string, unknown>;
    };
    const items = Array.from({ length: 12 }, (_, index) => ({
      ...body.items[0],
      questionKey: `00000000-0000-7000-8000-${String(index).padStart(12, '0')}`,
      questionText: `Table question ${String(index + 1).padStart(2, '0')}`,
      sourceKey: null,
      position: index + 1,
    }));
    await route.fulfill({
      response,
      json: { items, pagination: { ...body.pagination, total: '12' } },
    });
  });

  await page.goto('/login');
  await signIn(
    page,
    requireEnv(LECTURER_EMAIL, 'BOOTSTRAP_LECTURER_EMAIL'),
    requireEnv(LECTURER_PASSWORD, 'BOOTSTRAP_LECTURER_PASSWORD'),
  );
  await expect(page).toHaveURL(/\/admin(\?|$)/);
  await page.goto(SCENARIO_PATH);
  await page.getByRole('tab', { name: /Catch the Point/ }).click();
}

test('editing a question keeps the row open, the input focused and the page', async ({
  page,
}) => {
  await openQuestionBank(page);
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await page.getByRole('button', { name: 'Expand row' }).first().click();

  const input = page.locator('input[id^="q-text-"]');
  await expect(input).toHaveValue('Table question 11');
  await input.click();
  await input.press('End');
  await input.pressSequentially(' typed', { delay: 30 });

  await expect(input).toHaveValue('Table question 11 typed');
  await expect(input).toBeFocused();
  await expect(
    page.getByRole('button', { name: 'Collapse row' }),
  ).toBeVisible();
});

test('searching from a later page returns to the first page', async ({
  page,
}) => {
  await openQuestionBank(page);
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(page.getByText('Table question 11')).toBeVisible();

  await page.getByPlaceholder('Search questions...').fill('question 0');

  await expect(page.getByText('Table question 01')).toBeVisible();
});
