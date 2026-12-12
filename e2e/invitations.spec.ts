import { expect, test } from '@playwright/test';
import {
  LECTURER_EMAIL,
  LECTURER_PASSWORD,
  requireEnv,
} from './support/accounts';
import { signIn } from './support/auth';

const UNKNOWN_INVITATION_TOKEN = 'a'.repeat(43);

test.describe.serial('Invitation UI', () => {
  test('invite link without a token reports an invalid link', async ({
    page,
  }) => {
    await page.goto('/invite?locale=en');

    await expect(
      page.getByRole('heading', { level: 1, name: 'Lecturer invitation' }),
    ).toBeVisible();
    await expect(
      page.getByText('Invitation link invalid', { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Accept invitation' }),
    ).toHaveCount(0);
  });

  test('unknown token is rejected by the preview endpoint', async ({
    page,
  }) => {
    await page.goto(`/invite?locale=en&token=${UNKNOWN_INVITATION_TOKEN}`);

    await expect(
      page.getByText('Invitation link invalid', { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Accept invitation' }),
    ).toHaveCount(0);
  });

  test('Lecturer can open invitation management', async ({ page }) => {
    await page.goto('/login?locale=en');
    await signIn(
      page,
      requireEnv(LECTURER_EMAIL, 'BOOTSTRAP_LECTURER_EMAIL'),
      requireEnv(LECTURER_PASSWORD, 'BOOTSTRAP_LECTURER_PASSWORD'),
    );
    await expect(page).toHaveURL(/\/admin(\?|$)/);

    await page.goto('/admin/users?locale=en');

    await expect(
      page.getByRole('heading', { level: 2, name: 'Lecturer invitations' }),
    ).toBeVisible();
    await expect(
      page.getByRole('textbox', { name: 'Lecturer email' }),
    ).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Send invitation' }),
    ).toBeVisible();
  });
});
