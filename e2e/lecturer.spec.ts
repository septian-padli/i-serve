import { expect, test } from '@playwright/test';
import {
  LECTURER_EMAIL,
  LECTURER_PASSWORD,
  requireEnv,
  setProfileStatus,
} from './support/accounts';
import {
  expectOnLogin,
  registerStudent,
  signIn,
  signOut,
  uniqueStudentEmail,
} from './support/auth';

test.describe('Lecturer access control', () => {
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

    await signOut(page);
  });

  test('Student session is denied the Lecturer area without redirection', async ({
    page,
  }) => {
    const email = uniqueStudentEmail();
    await registerStudent(page, 'QA Blocked Student', email);

    await page.goto('/admin');
    await expect(
      page.getByText(
        /not authorized|access denied|forbidden|tidak memiliki akses|akses ditolak/i,
      ),
    ).toBeVisible();
    await expect(page).toHaveURL(/\/admin/);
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
        page.getByText(
          /account access is unavailable|unable to sign in|akun belum dapat diakses|tidak dapat masuk/i,
        ),
      ).toBeVisible();
    } finally {
      expect(await setProfileStatus(email, 'active')).toBe(1);
    }
  });
});
