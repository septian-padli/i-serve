import { SQL } from 'bun';
import { createHash, randomBytes } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { e2eDatabaseUrl } from '../tests/integration/helpers';
import { LECTURER_EMAIL, requireEnv } from './support/accounts';
import {
  NAME_FIELD,
  PASSWORD_FIELD,
  STUDENT_PASSWORD,
  registerStudent,
  signIn,
  signOut,
  uniqueStudentEmail,
} from './support/auth';

const EMAIL_FIELD_EXACT = /^(?:invited email|email undangan)$/i;
const CONFIRM_PASSWORD_FIELD =
  /^(?:confirm password|konfirmasi kata sandi)(?: \((?:required|wajib diisi)\))?$/i;

function rawToken(): string {
  return randomBytes(32).toString('base64url');
}

function tokenHash(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

async function seedInvitation(email: string): Promise<string> {
  const token = rawToken();
  const sql = new SQL(e2eDatabaseUrl(), { max: 1 });
  try {
    const [lecturer] = await sql`
      SELECT profile.id
        FROM app.user_profiles AS profile
        JOIN app.users AS auth_user ON auth_user.id = profile.auth_user_id
       WHERE auth_user.email = ${requireEnv(
         LECTURER_EMAIL,
         'BOOTSTRAP_LECTURER_EMAIL',
       )}
    `;
    if (!lecturer) {
      throw new Error(
        'Synthetic Lecturer profile is missing in the e2e database',
      );
    }
    await sql`
      INSERT INTO app.lecturer_invitations
        (issued_by, email, token_hash, expires_at, delivery_state, pending_slot)
      VALUES (
        ${lecturer.id}, ${email}, ${tokenHash(token)},
        now() + interval '7 days', 'delivered', true
      )
    `;
    return token;
  } finally {
    await sql.close({ timeout: 1 });
  }
}

test.describe.serial('Lecturer invitation onboarding', () => {
  test('shows the localized invalid state for missing and unknown tokens', async ({
    page,
  }) => {
    await page.goto('/invite?locale=en');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Lecturer invitation' }),
    ).toBeVisible();
    await expect(
      page.getByText('Invitation link invalid', { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Accept invitation' }),
    ).toHaveCount(0);

    await page.goto('/invite?locale=id');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Undangan Dosen' }),
    ).toBeVisible();
    await expect(
      page.getByText('Tautan undangan tidak valid', { exact: true }),
    ).toBeVisible();

    const unknownToken = rawToken();
    await page.goto(`/invite?locale=en&token=${unknownToken}`);
    await expect(
      page.getByText('Invitation unavailable', { exact: true }),
    ).toBeVisible();

    await page.goto(`/invite?locale=id&token=${unknownToken}`);
    await expect(
      page.getByText('Undangan tidak tersedia', { exact: true }),
    ).toBeVisible();
  });

  test('registers a new Lecturer from a valid invitation and reaches /admin', async ({
    page,
  }) => {
    const email = `new-lecturer-${Date.now()}-${Math.random()
      .toString(36)
      .slice(2, 8)}@example.test`;
    const token = await seedInvitation(email);

    await page.goto(`/invite?locale=en&token=${token}`);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Create Lecturer account' }),
    ).toBeVisible();

    const emailField = page.getByRole('textbox', { name: EMAIL_FIELD_EXACT });
    await expect(emailField).toHaveValue(email);
    await expect(emailField).toHaveAttribute('readonly', '');
    await expect(page.getByText('Create Student account')).toHaveCount(0);
    await expect(page.getByText('Student account')).toHaveCount(0);

    await page
      .getByRole('textbox', { name: NAME_FIELD })
      .fill('QA Invited Lecturer');
    await page
      .getByRole('textbox', { name: PASSWORD_FIELD })
      .fill(STUDENT_PASSWORD);
    await page
      .getByRole('textbox', { name: CONFIRM_PASSWORD_FIELD })
      .fill(STUDENT_PASSWORD);
    await page.getByRole('button', { name: 'Create Lecturer Account' }).click();

    await expect(page).toHaveURL(/\/admin(\?|$)/);
    const me = await page.request.get('/api/v1/me');
    expect(me.ok()).toBe(true);
    expect((await me.json()).role).toBe('lecturer');
  });

  test('shows the mismatch state and switch action for a wrong signed-in account', async ({
    page,
  }) => {
    await registerStudent(page, 'QA Mismatch Student', uniqueStudentEmail());
    const token = await seedInvitation(
      `other-invitee-${Date.now()}@example.test`,
    );

    await page.goto(`/invite?locale=en&token=${token}`);
    await expect(
      page.getByText('This account does not match the invitation', {
        exact: true,
      }),
    ).toBeVisible();
    const switchButton = page.getByRole('button', {
      name: 'Sign out and use another account',
    });
    await expect(switchButton).toBeVisible();
    await switchButton.click();
    await expect(page).toHaveURL(/\/login(\?|$)/);
  });

  test('resumes an existing Student invitation after sign-in and reaches /admin', async ({
    page,
  }) => {
    const email = uniqueStudentEmail();
    await registerStudent(page, 'QA Invite Student', email);
    await signOut(page);

    const token = await seedInvitation(email);
    await page.goto(`/invite?locale=en&token=${token}`);
    await expect(
      page.getByText('Sign in with the invited email', { exact: true }),
    ).toBeVisible();
    await page.getByRole('link', { name: 'Sign in to continue' }).click();
    await expect(page).toHaveURL(/\/login(\?|$)/);

    await signIn(page, email, STUDENT_PASSWORD);
    await expect(page).toHaveURL(/\/invite(\?|$)/);
    await expect(
      page.getByRole('button', { name: 'Accept invitation' }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Accept invitation' }).click();

    await expect(page).toHaveURL(/\/admin(\?|$)/);
    const me = await page.request.get('/api/v1/me');
    expect(me.ok()).toBe(true);
    expect((await me.json()).role).toBe('lecturer');
  });
});
