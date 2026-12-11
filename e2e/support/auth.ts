import { expect, type Page } from '@playwright/test';

const REQUIRED_SUFFIX = String.raw`(?: \((?:required|wajib diisi)\))?`;

export const EMAIL_FIELD = new RegExp(
  `^(?:email address|alamat email)${REQUIRED_SUFFIX}$`,
  'i',
);
export const PASSWORD_FIELD = new RegExp(
  `^(?:password|kata sandi)${REQUIRED_SUFFIX}$`,
  'i',
);
export const NAME_FIELD = new RegExp(
  `^(?:full name|nama lengkap)${REQUIRED_SUFFIX}$`,
  'i',
);

export function uniqueStudentEmail(): string {
  return `student-${Date.now()}-${Math.random().toString(36).slice(2, 10)}@example.test`;
}

export const STUDENT_PASSWORD = 'QaBrowser!Passw0rd-2026';

/** One bounded retry only for an explicit HTTP 429, paced by Retry-After. */
async function submitAuth(
  page: Page,
  buttonName: RegExp,
  endpoint: string,
): Promise<void> {
  const responsePromise = page.waitForResponse(
    (response) =>
      response.request().method() === 'POST' &&
      new URL(response.url()).pathname === endpoint,
  );
  await page.getByRole('button', { name: buttonName }).click();
  const response = await responsePromise;
  if (response.status() !== 429) {
    return;
  }
  const retryAfterSeconds = Number(response.headers()['retry-after'] ?? 10);
  // Real wait required: the shared local limiter enforces a 10s window, and
  // fake time cannot advance the server's clock.
  await page.waitForTimeout(
    Math.min(Math.max(retryAfterSeconds, 1) + 1, 15) * 1000,
  );
  await page.getByRole('button', { name: buttonName }).click();
}

export async function registerStudent(
  page: Page,
  name: string,
  email: string,
  password = STUDENT_PASSWORD,
): Promise<void> {
  await page.goto('/register');
  await page.getByRole('textbox', { name: NAME_FIELD }).fill(name);
  await page.getByRole('textbox', { name: EMAIL_FIELD }).fill(email);
  await page.getByRole('textbox', { name: PASSWORD_FIELD }).fill(password);
  await submitAuth(
    page,
    /create student account|buat akun mahasiswa/i,
    '/api/auth/sign-up/email',
  );
  await expect(page).toHaveURL(/\/app(\?|$)/);
}

export async function signIn(
  page: Page,
  email: string,
  password: string,
): Promise<void> {
  await page.getByRole('textbox', { name: EMAIL_FIELD }).fill(email);
  await page.getByRole('textbox', { name: PASSWORD_FIELD }).fill(password);
  await submitAuth(page, /^sign in$|^masuk$/i, '/api/auth/sign-in/email');
}

export const ACCOUNT_MENU_BUTTON =
  /(account and language controls|kontrol akun dan bahasa)/i;

export async function signOut(page: Page): Promise<void> {
  await page.getByRole('button', { name: ACCOUNT_MENU_BUTTON }).click();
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
