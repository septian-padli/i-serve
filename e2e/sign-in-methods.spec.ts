import { expect, test } from '@playwright/test';
import { SQL } from 'bun';
import { e2eDatabaseUrl } from '../tests/integration/helpers';
import { uniqueStudentEmail, registerStudent, signIn } from './support/auth';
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
