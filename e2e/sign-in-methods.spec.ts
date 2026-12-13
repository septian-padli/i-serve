import { expect, test } from '@playwright/test';
import { SQL } from 'bun';
import { e2eDatabaseUrl } from '../tests/integration/helpers';
import {
  STUDENT_PASSWORD,
  uniqueStudentEmail,
  registerStudent,
  signIn,
} from './support/auth';
import { assertNoHorizontalOverflow } from './support/ui';
import { LECTURER_EMAIL, LECTURER_PASSWORD } from './support/accounts';

async function withSql<T>(work: (sql: SQL) => Promise<T>): Promise<T> {
  const sql = new SQL(e2eDatabaseUrl(), { max: 1 });
  try {
    return await work(sql);
  } finally {
    await sql.close({ timeout: 1 });
  }
}

async function authUserId(email: string): Promise<string> {
  const rows = await withSql(
    (sql) => sql`SELECT id FROM app.users WHERE email = ${email} LIMIT 1`,
  );
  if (rows.length === 0) throw new Error(`No auth user for ${email}`);
  return rows[0].id as string;
}

/** Attaches a synthetic Google identity; the provider round trip is out of scope. */
async function attachGoogle(email: string): Promise<void> {
  const userId = await authUserId(email);
  await withSql(
    (sql) => sql`
      INSERT INTO app.accounts
        (id, "accountId", "providerId", "userId", password, "createdAt", "updatedAt")
      VALUES
        (${crypto.randomUUID()}, ${`google-sub-${crypto.randomUUID()}`}, 'google', ${userId}, NULL, now() - interval '2 days', now())
    `,
  );
}

/** Leaves the Google association as the only usable sign-in method. */
async function removeCredentialAccount(email: string): Promise<void> {
  const userId = await authUserId(email);
  await withSql(
    (sql) => sql`
      DELETE FROM app.accounts
       WHERE "userId" = ${userId} AND "providerId" = 'credential'
    `,
  );
}

test.describe('Google authentication surfaces', () => {
  test('login and registration offer Google with localized OAuth notices', async ({
    page,
  }) => {
    test.skip(
      !process.env.GOOGLE_CLIENT_ID || !process.env.GOOGLE_CLIENT_SECRET,
      'Google OAuth credentials are not configured for this environment',
    );
    await page.goto('/login');
    const google = page.getByRole('button', { name: /continue with google/i });
    await expect(google).toBeVisible();

    await page.goto('/login?locale=en&oauth=error&error=account_not_linked');
    await expect(
      page.getByText(/never links to an existing account on its own/i),
    ).toBeVisible();

    await page.goto('/login?locale=id&oauth=error&error=account_not_linked');
    await expect(
      page.getByText(/tidak pernah menautkan akun lama secara otomatis/i),
    ).toBeVisible();

    await page.goto('/register');
    await expect(
      page.getByRole('button', { name: /continue with google/i }),
    ).toBeVisible();
  });
});

test.describe('Sign-in methods settings', () => {
  test('a dual-method Student sees the Google state and can open the disconnect form', async ({
    page,
  }) => {
    const email = uniqueStudentEmail();
    await registerStudent(page, 'Dual Method Student', email);
    await attachGoogle(email);

    await page.goto('/app/settings');
    await expect(
      page.getByRole('heading', { name: 'Sign-in methods' }),
    ).toBeVisible();
    await expect(page.getByText(`Connected as ${email}`)).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Disconnect Google' }),
    ).toBeEnabled();
    await expect(page.getByText('Set a password')).toHaveCount(0);
    await expect(page.getByText('No password to change')).toHaveCount(0);
  });

  test('a Google-only Student sees Set password, no Change password form, and a blocked disconnect', async ({
    page,
  }) => {
    const email = uniqueStudentEmail();
    await registerStudent(page, 'Google Only Student', email);
    await attachGoogle(email);
    await removeCredentialAccount(email);

    await page.goto('/app/settings');
    await expect(
      page.getByRole('heading', { name: 'Sign-in methods' }),
    ).toBeVisible();
    await expect(
      page.getByRole('heading', { name: 'Set a password', exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText('No password to change', { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Disconnect Google' }),
    ).toBeDisabled();
    await expect(
      page.getByText('Keep at least one sign-in method'),
    ).toBeVisible();
  });

  test('the Lecturer settings surface reuses the same section in Indonesian', async ({
    page,
  }) => {
    await page.goto('/login?locale=id');
    await signIn(page, LECTURER_EMAIL, LECTURER_PASSWORD);
    await expect(page).toHaveURL(/\/admin(\?|$)/);
    await page.goto('/admin/settings?locale=id');
    await expect(
      page.getByRole('heading', { name: 'Metode masuk' }),
    ).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Tautkan Google' }),
    ).toBeVisible();
  });

  test('the mobile layout keeps the Google action and the settings card usable', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/login');
    const google = page.getByRole('button', { name: /continue with google/i });
    if ((await google.count()) > 0) {
      await expect(google).toBeVisible();
      await assertNoHorizontalOverflow(page);
    }
    await signIn(page, LECTURER_EMAIL, LECTURER_PASSWORD);
    await expect(page).toHaveURL(/\/admin(\?|$)/);
    await page.goto('/admin/settings');
    await expect(
      page.getByRole('heading', { name: 'Sign-in methods' }),
    ).toBeVisible();
    await assertNoHorizontalOverflow(page);
  });
});

test.describe('Guided Google link', () => {
  test('the collision notice offers a localized guided link', async ({
    page,
  }) => {
    await page.goto('/login?locale=id&oauth=error&error=account_not_linked');
    const action = page.getByRole('link', {
      name: 'Masuk untuk menautkan Google',
    });
    await expect(action).toBeVisible();
    await expect(action).toHaveAttribute('href', /locale=id/);
    await expect(action).toHaveAttribute('href', /link=google/);
  });

  test('a password sign-in resumes the Google link with the typed password', async ({
    page,
  }) => {
    const email = uniqueStudentEmail();
    await registerStudent(page, 'Guided Link Student', email);
    await page.context().clearCookies();

    let capturedBody: unknown = null;
    await page.route(
      '**/api/v1/account/sign-in-methods/google/link',
      async (route) => {
        capturedBody = route.request().postDataJSON();
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            url: 'https://accounts.google.com/o/oauth2/v2/auth?guided=1',
          }),
        });
      },
    );
    await page.route('https://accounts.google.com/**', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'text/html',
        body: '<main>Google stub</main>',
      });
    });

    await page.goto('/login?link=google&locale=en');
    await expect(
      page.getByText('Connect Google to this account'),
    ).toBeVisible();
    await expect(
      page.getByText(/Sign in with the password for this account\./),
    ).toBeVisible();

    await signIn(page, email, STUDENT_PASSWORD);
    await expect
      .poll(() => capturedBody)
      .toEqual({
        password: STUDENT_PASSWORD,
      });
    await expect(page).toHaveURL(/accounts\.google\.com/);
    await expect(page.getByRole('main')).toHaveText('Google stub');
  });

  test('a failed link falls back to the settings page with the session kept', async ({
    page,
  }) => {
    const email = uniqueStudentEmail();
    await registerStudent(page, 'Guided Fallback Student', email);
    await page.context().clearCookies();

    await page.route(
      '**/api/v1/account/sign-in-methods/google/link',
      async (route) => {
        await route.fulfill({
          status: 409,
          contentType: 'application/problem+json',
          body: JSON.stringify({
            type: 'about:blank',
            title: 'Conflict',
            status: 409,
            code: 'INVALID_TRANSITION',
            detail: 'Google cannot be linked from this account state',
          }),
        });
      },
    );

    await page.goto('/login?link=google&locale=en');
    await expect(
      page.getByText('Connect Google to this account'),
    ).toBeVisible();
    await signIn(page, email, STUDENT_PASSWORD);
    await expect(page).toHaveURL(/\/app\/settings/);
    await expect(page).toHaveURL(/link=failed/);
    await expect(
      page.getByRole('heading', { name: 'Sign-in methods' }),
    ).toBeVisible();
    await expect(page.getByText('Google was not connected')).toBeVisible();
  });

  test('the link endpoint still rejects an unauthenticated start', async ({
    request,
  }) => {
    const baseUrl = process.env.E2E_BASE_URL ?? 'http://127.0.0.1:3100';
    const response = await request.post(
      '/api/v1/account/sign-in-methods/google/link',
      {
        headers: { origin: baseUrl },
        data: { password: 'not-a-real-password' },
      },
    );
    expect(response.status()).toBe(401);
    const problem = (await response.json()) as { code?: string };
    expect(problem.code).toBe('UNAUTHENTICATED');
  });

  test('an invitation continuation suppresses the guided offer', async ({
    page,
  }) => {
    const baseUrl = process.env.E2E_BASE_URL ?? 'http://127.0.0.1:3100';
    await page.context().addCookies([
      {
        name: 'iserve_invitation_context',
        value: 'synthetic-continuation',
        url: baseUrl,
        httpOnly: true,
        sameSite: 'Lax',
      },
    ]);
    await page.goto('/login?link=google&locale=en');
    await expect(page.getByText('Connect Google to this account')).toHaveCount(
      0,
    );
    await page.goto('/login?locale=en&oauth=error&error=account_not_linked');
    await expect(
      page.getByRole('link', { name: 'Sign in to connect Google' }),
    ).toHaveCount(0);
    await expect(
      page.getByText(/never links to an existing account on its own/i),
    ).toBeVisible();
  });
});
