import { expect, test } from '@playwright/test';
import {
  EMAIL_FIELD,
  PASSWORD_FIELD,
  STUDENT_PASSWORD,
  expectOnLogin,
  registerStudent,
  sessionIsEmpty,
  signIn,
  signOut,
  uniqueStudentEmail,
} from './support/auth';

test.describe('Student authentication journey', () => {
  test('redirects guests away from protected Student and Lecturer areas', async ({
    page,
  }) => {
    await page.goto('/app');
    await expectOnLogin(page);

    await page.goto('/admin');
    await expectOnLogin(page);
    expect(await sessionIsEmpty(page)).toBe(true);
  });

  test('registers a Student, reaches /app, and revokes the session on sign-out', async ({
    page,
  }) => {
    const email = uniqueStudentEmail();
    await registerStudent(page, 'QA Synthetic Student', email);

    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    expect(await sessionIsEmpty(page)).toBe(false);

    await signOut(page);
    expect(await sessionIsEmpty(page)).toBe(true);

    await page.goto('/app');
    await expectOnLogin(page);
  });

  test('signs in with Indonesian interface labels', async ({ page }) => {
    const email = uniqueStudentEmail();
    await registerStudent(page, 'QA Bilingual Student', email);
    await signOut(page);

    await page.goto('/login?locale=id');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      'Masuk ke i-serve',
    );
    await expect(page.getByLabel(EMAIL_FIELD)).toBeVisible();
    await expect(page.getByLabel(PASSWORD_FIELD)).toBeVisible();

    await signIn(page, email, STUDENT_PASSWORD);
    await expect(page).toHaveURL(/\/app(\?|$)/);
  });
});
