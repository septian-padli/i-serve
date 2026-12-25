import { expect, test, type Page } from '@playwright/test';
import {
  EMAIL_FIELD,
  PASSWORD_FIELD,
  STUDENT_PASSWORD,
  expectOnLogin,
  registerStudent,
  sessionIsEmpty,
  signIn,
  uniqueStudentEmail,
} from './support/auth';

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

let studentEmail = '';
let studentCookies: StoredCookie[] = [];

function requireStudentCookies(): StoredCookie[] {
  if (studentCookies.length === 0) {
    throw new Error('Student cookies were not captured by registration');
  }
  return studentCookies;
}

function assertNoHorizontalOverflow(page: Page) {
  return page.evaluate(
    () => document.documentElement.scrollWidth <= window.innerWidth,
  );
}

test.describe.serial('Student authentication journey', () => {
  test('redirects guests away from protected Student and Lecturer areas', async ({
    page,
  }) => {
    await page.goto('/app');
    await expectOnLogin(page);

    await page.goto('/admin');
    await expectOnLogin(page);
    expect(await sessionIsEmpty(page)).toBe(true);
  });

  test('registers a Student and reaches the real /app dashboard', async ({
    page,
  }) => {
    const email = uniqueStudentEmail();
    studentEmail = email;
    await registerStudent(page, 'QA Student', email);

    await expect(
      page.getByRole('heading', { name: 'Access denied', exact: true }),
    ).toHaveCount(0);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    expect(await sessionIsEmpty(page)).toBe(false);
    studentCookies = (await page.context().storageState()).cookies;
  });

  test('Student session is denied the Lecturer area on mobile', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.context().addCookies(requireStudentCookies());
    await page.goto('/admin');

    await expect(
      page.getByRole('heading', { name: 'Access denied', exact: true }),
    ).toBeVisible();
    await expect(page).toHaveURL(/\/admin/);
    expect(page.viewportSize()).toEqual({ width: 390, height: 844 });
    expect(await assertNoHorizontalOverflow(page)).toBe(true);
  });

  test('signs out on mobile with keyboard activation and revokes the session', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.context().addCookies(requireStudentCookies());
    await page.goto('/app');

    await expect(page).toHaveURL(/\/app(\?|$)/);
    expect(page.viewportSize()).toEqual({ width: 390, height: 844 });
    expect(await assertNoHorizontalOverflow(page)).toBe(true);

    const accountMenuButton = page.getByRole('button', {
      name: /account controls/i,
    });
    await accountMenuButton.focus();
    await expect(accountMenuButton).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(
      page.getByRole('dialog', { name: /account controls/i }),
    ).toBeVisible();
    await expect(
      page
        .getByRole('dialog', { name: /account controls/i })
        .getByRole('link', { name: /settings/i }),
    ).toBeVisible();

    const signOutButton = page.getByRole('button', {
      name: 'Sign out',
      exact: true,
    });
    await signOutButton.focus();
    await expect(signOutButton).toBeFocused();
    await page.keyboard.press('Enter');
    const confirmSignOut = page
      .getByRole('dialog')
      .getByRole('button', { name: 'Sign out', exact: true });
    await expect(confirmSignOut).toBeVisible();
    await confirmSignOut.focus();
    await page.keyboard.press('Enter');
    await expectOnLogin(page);
    expect(await sessionIsEmpty(page)).toBe(true);
  });

  test('signs in with Indonesian interface labels', async ({ page }) => {
    await page.goto('/login?locale=id');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      'Masuk ke i-serve',
    );
    await expect(
      page.getByRole('textbox', { name: EMAIL_FIELD }),
    ).toBeVisible();
    await expect(
      page.getByRole('textbox', { name: PASSWORD_FIELD }),
    ).toBeVisible();

    await signIn(page, studentEmail, STUDENT_PASSWORD);
    await expect(page).toHaveURL(/\/app(\?|$)/);
  });
});

test('a locked email explains the wait and offers password reset', async ({
  page,
}) => {
  const email = `locked.${Date.now()}@example.test`;
  await page.goto('/login?locale=id');
  const origin = new URL(page.url()).origin;
  for (let index = 0; index < 10; index += 1) {
    const response = await page.request.post('/api/auth/sign-in/email', {
      headers: { origin },
      data: { email, password: 'Wrong-Horse-9' },
    });
    expect(response.status()).toBe(401);
  }

  await page.getByRole('textbox', { name: EMAIL_FIELD }).fill(email);
  await page
    .getByRole('textbox', { name: PASSWORD_FIELD })
    .fill('Wrong-Horse-9');
  await page.locator('button[type="submit"]').click();
  await expect(
    page.getByText(/Terlalu banyak percobaan gagal.*Coba lagi dalam \d+ menit/),
  ).toBeVisible();
  await expect(
    page.getByRole('link', { name: 'Lupa kata sandi?' }),
  ).toBeVisible();
});
