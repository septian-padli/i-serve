import { expect, test } from '@playwright/test';
import {
  LECTURER_EMAIL,
  LECTURER_PASSWORD,
  requireEnv,
  setProfileStatus,
} from './support/accounts';
import { expectOnLogin, signIn } from './support/auth';

interface StoredCookie {
  name: string;
  value: string;
  domain: string;
  path: string;
  expires: number;
  httpOnly: boolean;
  secure: boolean;
  sameSite: 'Strict' | 'Lax' | 'None';
}

let lecturerCookies: StoredCookie[] = [];

function requireLecturerCookies(): StoredCookie[] {
  if (lecturerCookies.length === 0) {
    throw new Error('Lecturer cookies were not captured by the login test');
  }
  return lecturerCookies;
}

test.describe.serial('Lecturer access control', () => {
  test('bootstrapped Lecturer signs in and sees the Lecturer area', async ({
    page,
  }) => {
    const email = requireEnv(LECTURER_EMAIL, 'BOOTSTRAP_LECTURER_EMAIL');
    const password = requireEnv(
      LECTURER_PASSWORD,
      'BOOTSTRAP_LECTURER_PASSWORD',
    );

    await page.goto('/login');
    await signIn(page, email, password);
    await expect(page).toHaveURL(/\/admin(\?|$)/);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    lecturerCookies = (await page.context().storageState()).cookies;
  });

  test('mobile menu Escape resets aria-expanded and can reopen', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.context().addCookies(requireLecturerCookies());
    await page.goto('/admin');

    const menuButton = page.getByRole('button', { name: 'Menu', exact: true });
    await expect(menuButton).toHaveAttribute('aria-expanded', 'false');
    await expect(page.getByRole('dialog')).toHaveCount(0);

    await menuButton.click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await expect(menuButton).toHaveAttribute('aria-expanded', 'true');

    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toBeHidden();
    await expect(menuButton).toHaveAttribute('aria-expanded', 'false');
    await expect(menuButton).toBeFocused();

    await menuButton.click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await expect(menuButton).toHaveAttribute('aria-expanded', 'true');

    await page.getByRole('button', { name: 'Close menu', exact: true }).click();
    await expect(page.getByRole('dialog')).toBeHidden();
    await expect(menuButton).toHaveAttribute('aria-expanded', 'false');
  });

  test('inactive Lecturer cannot sign in', async ({ page }) => {
    const email = requireEnv(LECTURER_EMAIL, 'BOOTSTRAP_LECTURER_EMAIL');
    const password = requireEnv(
      LECTURER_PASSWORD,
      'BOOTSTRAP_LECTURER_PASSWORD',
    );

    const changed = await setProfileStatus(email, 'inactive');
    expect(changed).toBe(1);
    try {
      await page.goto('/login');
      await signIn(page, email, password);

      await expectOnLogin(page);
      await expect(
        page.getByText('Account access is unavailable. Try signing in again.', {
          exact: true,
        }),
      ).toBeVisible();
    } finally {
      expect(await setProfileStatus(email, 'active')).toBe(1);
    }
  });
});
