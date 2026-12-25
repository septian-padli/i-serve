import { expect, type Page, type Response } from '@playwright/test';
import { markEmailVerified } from './db';
import { retryDelaySeconds } from './retry-after';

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
): Promise<Response> {
  const responsePromise = page.waitForResponse(
    (response) =>
      response.request().method() === 'POST' &&
      new URL(response.url()).pathname === endpoint,
  );
  await page.getByRole('button', { name: buttonName }).click();
  const response = await responsePromise;
  if (response.status() !== 429) {
    return response;
  }
  const headers = response.headers();
  // Real wait required: the shared local limiter enforces a 10s window, and
  // fake time cannot advance the server's clock.
  await page.waitForTimeout(
    retryDelaySeconds(headers['x-retry-after'], headers['retry-after']) * 1000,
  );
  const retryPromise = page.waitForResponse(
    (retryResponse) =>
      retryResponse.request().method() === 'POST' &&
      new URL(retryResponse.url()).pathname === endpoint,
  );
  await page.getByRole('button', { name: buttonName }).click();
  return retryPromise;
}

export interface RegisterStudentOptions {
  password?: string;
  /**
   * Fixture accounts need a session, so the default marks the address verified
   * and signs in. Tests that exercise the unverified state opt out.
   */
  completeVerification?: boolean;
}

export async function registerStudent(
  page: Page,
  name: string,
  email: string,
  options: RegisterStudentOptions = {},
): Promise<void> {
  const { password = STUDENT_PASSWORD, completeVerification = true } = options;
  await page.goto('/register');
  await page.getByRole('textbox', { name: NAME_FIELD }).fill(name);
  await page.getByRole('textbox', { name: EMAIL_FIELD }).fill(email);
  await page.getByRole('textbox', { name: PASSWORD_FIELD }).fill(password);
  const response = await submitAuth(
    page,
    /create student account|buat akun mahasiswa/i,
    '/api/auth/sign-up/email',
  );
  expect(response.ok()).toBe(true);
  await expect(page).toHaveURL(/\/register(\?|$)/);
  await expect(page).not.toHaveURL(/\/app(\?|$)/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Check your email.',
  );
  if (!completeVerification) {
    return;
  }
  const verified = await markEmailVerified(email);
  if (verified !== 1) {
    throw new Error(
      `Registration did not create an account for ${email} in the e2e database`,
    );
  }
  await page.goto('/login');
  await signIn(page, email, password);
  await expect(page).toHaveURL(/\/app(\?|$)/);
  await expect(
    page.getByRole('button', { name: ACCOUNT_MENU_BUTTON }),
  ).toBeVisible();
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

export const ACCOUNT_MENU_BUTTON = /(account controls|kontrol akun)/i;

export async function signOut(page: Page): Promise<void> {
  await page.getByRole('button', { name: ACCOUNT_MENU_BUTTON }).click();
  await page.getByRole('button', { name: /^sign out$|^keluar$/i }).click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: /^sign out$|^keluar$/i })
    .click();
  await expect(page).toHaveURL(/\/login(\?|$)/);
}

export async function expectOnLogin(page: Page): Promise<void> {
  await expect(page).toHaveURL(/\/login(\?|$)/);
}

/**
 * Clears cookies from a blank document. Protected pages react to a missing
 * session by redirecting; leaving them first prevents that client guard from
 * racing the next public navigation.
 */
export async function clearBrowserCookies(page: Page): Promise<void> {
  await page.goto('about:blank');
  await page.context().clearCookies();
}

/** Better Auth returns null when no session is active. */
export async function sessionIsEmpty(page: Page): Promise<boolean> {
  const response = await page.request.get('/api/auth/get-session');
  expect(response.ok()).toBe(true);
  const body = await response.json();
  return body === null || body?.session == null;
}
