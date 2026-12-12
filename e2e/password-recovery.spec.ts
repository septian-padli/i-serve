import { expect, test } from '@playwright/test';
import { deleteAuthUser } from './support/db';
import {
  EMAIL_FIELD,
  STUDENT_PASSWORD,
  registerStudent,
  signIn,
  signOut,
  uniqueStudentEmail,
} from './support/auth';
import {
  credentialPasswordHash,
  deleteResetRows,
  insertResetRow,
  insertSessionRow,
  recoveryToken,
  sessionCount,
} from './support/recovery';

const NEW_PASSWORD = 'Browser-Reset-Password-2026';
const EMAIL_REQUIRED = String.raw`(?: \((?:required|wajib diisi)\))?`;
const NEW_PASSWORD_FIELD = new RegExp(
  `^(?:new password|kata sandi baru)${EMAIL_REQUIRED}$`,
  'i',
);
const CONFIRM_PASSWORD_FIELD = new RegExp(
  `^(?:confirm new password|konfirmasi kata sandi baru)${EMAIL_REQUIRED}$`,
  'i',
);

test.describe.serial('password recovery', () => {
  test('forgot password shows a generic confirmation', async ({ page }) => {
    await page.goto('/forgot-password?locale=en');
    await expect(
      page.getByRole('heading', { name: /forgot your password\?/i }),
    ).toBeVisible();

    await page
      .getByRole('textbox', { name: EMAIL_FIELD })
      .fill(uniqueStudentEmail());
    const responsePromise = page.waitForResponse(
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === '/api/auth/request-password-reset',
    );
    await page.getByRole('button', { name: /send reset link/i }).click();
    const response = await responsePromise;
    expect(response.status()).toBe(200);

    await expect(
      page.getByText(
        /if an account exists for this email, we sent a reset link/i,
      ),
    ).toBeVisible();
    await expect(
      page.getByRole('button', { name: /send reset link/i }),
    ).toHaveCount(0);
  });

  test('reset page reports a missing token', async ({ page }) => {
    await page.goto('/reset-password?locale=en');
    await expect(
      page.getByText(/this page received no reset token/i),
    ).toBeVisible();
    await expect(
      page.getByRole('button', { name: /reset password/i }),
    ).toHaveCount(0);
  });

  test('reset page reports a malformed token', async ({ page }) => {
    await page.goto('/reset-password?locale=en&token=%40%40not-a-token');
    await expect(
      page.getByText(/token in this link has an unexpected format/i),
    ).toBeVisible();
    await expect(
      page.getByRole('button', { name: /reset password/i }),
    ).toHaveCount(0);
  });

  test('a valid reset row changes the password and revokes sessions', async ({
    page,
  }) => {
    const email = uniqueStudentEmail();
    await registerStudent(page, 'Recovery Browser Student', email);
    await signOut(page);

    const originalHash = await credentialPasswordHash(email);
    expect(originalHash).not.toBeNull();

    const sessionToken = await insertSessionRow(email);
    expect(sessionToken.length).toBeGreaterThan(0);
    expect(await sessionCount(email)).toBeGreaterThan(0);

    const token = recoveryToken();
    await insertResetRow(email, token);

    try {
      await page.goto(
        `/reset-password?locale=en&token=${encodeURIComponent(token)}`,
      );
      await expect(
        page.getByRole('heading', { name: /choose a new password/i }),
      ).toBeVisible();

      await page
        .getByRole('textbox', { name: NEW_PASSWORD_FIELD })
        .fill(NEW_PASSWORD);
      await page
        .getByRole('textbox', { name: CONFIRM_PASSWORD_FIELD })
        .fill(NEW_PASSWORD);

      const responsePromise = page.waitForResponse(
        (response) =>
          response.request().method() === 'POST' &&
          new URL(response.url()).pathname === '/api/auth/reset-password',
      );
      await page.getByRole('button', { name: /reset password/i }).click();
      const response = await responsePromise;
      expect(response.status()).toBe(200);

      await expect(
        page.getByText(
          /your password has been reset\. sign in with your new password/i,
        ),
      ).toBeVisible();

      expect(await sessionCount(email)).toBe(0);
      const updatedHash = await credentialPasswordHash(email);
      expect(updatedHash).not.toBeNull();
      expect(updatedHash).not.toBe(originalHash);

      const oldPassword = await page.request.post('/api/auth/sign-in/email', {
        data: { email, password: STUDENT_PASSWORD },
      });
      expect(oldPassword.ok()).toBe(false);

      await page.goto('/login?locale=en');
      await signIn(page, email, NEW_PASSWORD);
      await expect(page).toHaveURL(/\/app(\?|$)/);
    } finally {
      await deleteResetRows(email);
      await deleteAuthUser(email);
    }
  });
});
