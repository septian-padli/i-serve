import { getServerEnvironment } from '../../infrastructure/config/env';
import { getAuthDb } from '../../infrastructure/auth/database';
import {
  getMailer,
  EmailNotConfiguredError,
} from '../../infrastructure/email/index';
import { getLogger } from '../../infrastructure/observability/logger';
import { findProfileByAuthUserId } from '../identity/profile';
import { buildEmailVerificationEmail } from './email-template';

const EXPIRY_SECONDS = 60 * 60 * 24;

/**
 * Points the email at the explicit confirmation page, never at the native
 * `/api/auth/verify-email` endpoint. The page requires a deliberate confirm
 * action, so mail scanners and link previews cannot verify an address.
 */
export function buildEmailVerificationUrl(input: {
  appBaseUrl: string;
  locale: 'en' | 'id';
  token: string;
}): string {
  const base = input.appBaseUrl.replace(/\/+$/, '');
  return `${base}/verify-email?locale=${input.locale}&token=${encodeURIComponent(input.token)}`;
}

/**
 * Delivers one verification email.
 *
 * Delivery failures are swallowed on purpose: sign-up and resend must answer
 * generically so the response never becomes an account oracle. Only the user
 * identifier is logged; the token, URL, body and password never are.
 */
export async function sendEmailVerificationEmail(input: {
  userId: string;
  email: string;
  name: string;
  token: string;
}): Promise<void> {
  try {
    const environment = getServerEnvironment();
    const found = await findProfileByAuthUserId(getAuthDb(), input.userId);
    const locale = found?.profile.preferredLocale ?? 'en';
    const verifyUrl = buildEmailVerificationUrl({
      appBaseUrl: environment.BETTER_AUTH_URL,
      locale,
      token: input.token,
    });
    const expiresAt = new Date(Date.now() + EXPIRY_SECONDS * 1000);
    const message = buildEmailVerificationEmail({ verifyUrl, expiresAt });

    await getMailer().send({
      to: input.email,
      subject: message.subject,
      text: message.text,
      html: message.html,
    });
  } catch (error) {
    getLogger().warn(
      {
        userId: input.userId,
        reason:
          error instanceof EmailNotConfiguredError
            ? 'EMAIL_NOT_CONFIGURED'
            : 'DELIVERY_FAILED',
      },
      'Email verification delivery failed',
    );
  }
}
