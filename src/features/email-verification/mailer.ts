import { getServerEnvironment } from '../../infrastructure/config/env';
import { getAuthDb } from '../../infrastructure/auth/database';
import {
  getMailer,
  EmailNotConfiguredError,
} from '../../infrastructure/email/index';
import { getLogger } from '../../infrastructure/observability/logger';
import { findProfileByAuthUserId } from '../identity/profile';
import { buildEmailVerificationEmail } from './email-template';
import { toTimeZone } from '@/lib/time-zone';

const EXPIRY_SECONDS = 60 * 60 * 24;

export type EmailDeliveryFailureReason =
  'EMAIL_NOT_CONFIGURED' | 'DELIVERY_FAILED';

/**
 * Delivery failure safe to hand back to the auth layer.
 *
 * The message and fields deliberately carry no recipient, token, URL or
 * transport detail: callers answer one generic 503 for every address.
 */
export class EmailDeliveryError extends Error {
  readonly reason: EmailDeliveryFailureReason;

  constructor(reason: EmailDeliveryFailureReason) {
    super('Email delivery failed');
    this.name = 'EmailDeliveryError';
    this.reason = reason;
  }
}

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
 * A failed delivery rejects with a typed error and marks the request scope, so
 * neither sign-up nor resend can report success for a mail that never left the
 * process. Only the user identifier and a coarse reason are logged; the token,
 * URL, body and password never are.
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
    const message = buildEmailVerificationEmail({
      verifyUrl,
      expiresAt,
      timeZone: toTimeZone(found?.profile.preferredTimeZone),
    });

    await getMailer().send({
      to: input.email,
      subject: message.subject,
      text: message.text,
      html: message.html,
    });
  } catch (error) {
    const reason: EmailDeliveryFailureReason =
      error instanceof EmailNotConfiguredError
        ? 'EMAIL_NOT_CONFIGURED'
        : 'DELIVERY_FAILED';
    getLogger().warn(
      { userId: input.userId, reason },
      'Email verification delivery failed',
    );
    throw new EmailDeliveryError(reason);
  }
}
