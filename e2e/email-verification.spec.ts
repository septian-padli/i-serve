import { expect, test } from '@playwright/test';
import {
  EMAIL_FIELD,
  STUDENT_PASSWORD,
  registerStudent,
  sessionIsEmpty,
  signIn,
  uniqueStudentEmail,
} from './support/auth';
import { isEmailVerified } from './support/db';
import {
  mintVerificationToken,
  openVerifyEmail,
  requireAuthUserId,
} from './support/verification';

const CHECK_EMAIL_TITLE = 'Check your email.';
const VERIFICATION_REQUIRED_TITLE = 'Verify your email first.';
const CONFIRM_TITLE = 'Confirm your email address.';
const SUCCESS_TITLE = 'Email verified.';
const FAILURE_TITLE = 'This verification link did not work';
const CONFIRM_ACTION = 'Verify email address';
const RESEND_ACTION = 'Send a new verification link';

test.describe('Email verification', () => {
  test('registration shows the Check Your Email state and never reaches /app', async ({
    page,
  }) => {
    const email = uniqueStudentEmail();
    await registerStudent(page, 'QA Verify Student', email, {
      completeVerification: false,
    });

    await expect(page).toHaveURL(/\/register(\?|$)/);
    await expect(
      page.getByRole('heading', { level: 1, name: CHECK_EMAIL_TITLE }),
    ).toBeVisible();
    await expect(
      page.getByRole('link', { name: 'Go to sign in' }),
    ).toBeVisible();
    expect(await sessionIsEmpty(page)).toBe(true);
  });

  test('an unverified Student signing in sees the verification-required state', async ({
    page,
  }) => {
    const email = uniqueStudentEmail();
    await registerStudent(page, 'QA Unverified Student', email, {
      completeVerification: false,
    });

    await page.goto('/login');
    await signIn(page, email, STUDENT_PASSWORD);

    await expect(page).toHaveURL(/\/login(\?|$)/);
    await expect(
      page.getByRole('heading', {
        level: 1,
        name: VERIFICATION_REQUIRED_TITLE,
      }),
    ).toBeVisible();
    await expect(
      page.getByRole('button', { name: RESEND_ACTION }),
    ).toBeVisible();
    await expect(
      page.getByRole('textbox', { name: 'Account email' }),
    ).toHaveValue(email);
    expect(await sessionIsEmpty(page)).toBe(true);

    await page.getByRole('button', { name: 'Sign out', exact: true }).click();
    await expect(page).toHaveURL(/\/login(\?|$)/);
    await expect(
      page.getByRole('textbox', { name: EMAIL_FIELD }),
    ).toBeVisible();
  });

  test('a minted token verifies only after the explicit confirmation', async ({
    page,
  }) => {
    const email = uniqueStudentEmail();
    await registerStudent(page, 'QA Confirm Student', email, {
      completeVerification: false,
    });
    const userId = await requireAuthUserId(email);
    const token = await mintVerificationToken(email, userId);

    await openVerifyEmail(page, token);
    await expect(
      page.getByRole('heading', { level: 1, name: CONFIRM_TITLE }),
    ).toBeVisible();
    // Rendering the page is inert: the account stays unverified until the
    // confirmation link is followed.
    expect(await isEmailVerified(email)).toBe(false);

    await page.getByRole('link', { name: CONFIRM_ACTION }).click();
    await expect(page).toHaveURL(/\/verify-email\?(?=.*result=success)/);
    await expect(
      page.getByRole('heading', { level: 1, name: SUCCESS_TITLE }),
    ).toBeVisible();
    expect(await isEmailVerified(email)).toBe(true);

    await page.goto('/login');
    await signIn(page, email, STUDENT_PASSWORD);
    await expect(page).toHaveURL(/\/app(\?|$)/);
  });

  test('an invalid token shows the failure state with a request-new-link action', async ({
    page,
  }) => {
    const email = uniqueStudentEmail();
    await registerStudent(page, 'QA Invalid Token Student', email, {
      completeVerification: false,
    });

    // The endpoint redirects here with a named error when it rejects a token.
    await page.goto('/verify-email?locale=en&error=INVALID_TOKEN');

    await expect(page).toHaveURL(/\/verify-email\?(?=.*error=INVALID_TOKEN)/);
    await expect(
      page.getByRole('heading', { level: 1, name: FAILURE_TITLE }),
    ).toBeVisible();
    await expect(
      page.getByText('The verification link is invalid.', { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole('button', { name: RESEND_ACTION }),
    ).toBeVisible();
    expect(await isEmailVerified(email)).toBe(false);
  });
});
