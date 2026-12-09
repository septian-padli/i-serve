import { expect, type Page } from '@playwright/test';

export const EMAIL_FIELD = /^email address$|^alamat email$/i;
export const PASSWORD_FIELD = /^password$|^kata sandi$/i;
export const NAME_FIELD = /^full name$|^nama lengkap$/i;

export function uniqueStudentEmail(): string {
  return `student-${Date.now()}-${Math.random().toString(36).slice(2, 10)}@example.test`;
}

export const STUDENT_PASSWORD = 'QaBrowser!Passw0rd-2026';

export async function registerStudent(
  page: Page,
  name: string,
  email: string,
  password = STUDENT_PASSWORD,
): Promise<void> {
  await page.goto('/register');
  await page.getByLabel(NAME_FIELD).fill(name);
  await page.getByLabel(EMAIL_FIELD).fill(email);
  await page.getByLabel(PASSWORD_FIELD).fill(password);
  await page
    .getByRole('button', {
      name: /create student account|buat akun mahasiswa/i,
    })
    .click();
  await expect(page).toHaveURL(/\/app(\?|$)/);
}

export async function signIn(
  page: Page,
  email: string,
  password: string,
): Promise<void> {
  await page.getByLabel(EMAIL_FIELD).fill(email);
  await page.getByLabel(PASSWORD_FIELD).fill(password);
  await page.getByRole('button', { name: /^sign in$|^masuk$/i }).click();
}

export async function signOut(page: Page): Promise<void> {
  await page.getByRole('button', { name: /^sign out$|^keluar$/i }).click();
  await expect(page).toHaveURL(/\/login(\?|$)/);
}

export async function expectOnLogin(page: Page): Promise<void> {
  await expect(page).toHaveURL(/\/login(\?|$)/);
}

/** Better Auth returns null when no session is active. */
export async function sessionIsEmpty(page: Page): Promise<boolean> {
  const response = await page.request.get('/api/auth/get-session');
  expect(response.ok()).toBe(true);
  const body = await response.json();
  return body === null || body?.session == null;
}
