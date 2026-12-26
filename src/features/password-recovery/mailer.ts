import { getAuthDb } from '@/infrastructure/auth/database';
import { getServerEnvironment } from '@/infrastructure/config/env';
import { getMailer } from '@/infrastructure/email';
import { createLogger } from '@/infrastructure/observability/logger';
import { findProfileByAuthUserId } from '@/features/identity/profile';
import { buildPasswordResetEmail } from './email-template';
import { DEFAULT_TIME_ZONE, toTimeZone, type TimeZone } from '@/lib/time-zone';

const RESET_LINK_TTL_MS = 30 * 60 * 1000;
const logger = createLogger({ name: 'password-recovery-mailer' });

/**
 * Builds the public password reset URL for a recovery token.
 *
 * The configured application base URL is used as-is (minus trailing slashes),
 * so the reset page receives the locale and token query parameters directly.
 */
export function buildPasswordResetUrl(input: {
  appBaseUrl: string;
  locale: 'en' | 'id';
  token: string;
}): string {
  const appBaseUrl = input.appBaseUrl.replace(/\/+$/, '');
  return `${appBaseUrl}/reset-password?locale=${input.locale}&token=${encodeURIComponent(input.token)}`;
}

async function deliverPasswordResetEmail(input: {
  userId: string;
  email: string;
  token: string;
}): Promise<void> {
  try {
    const appBaseUrl = getServerEnvironment().BETTER_AUTH_URL.replace(
      /\/+$/,
      '',
    );
    let locale: 'en' | 'id' = 'en';
    let timeZone: TimeZone = DEFAULT_TIME_ZONE;
    try {
      const profile = await findProfileByAuthUserId(getAuthDb(), input.userId);
      locale = profile?.profile.preferredLocale === 'id' ? 'id' : 'en';
      timeZone = toTimeZone(profile?.profile.preferredTimeZone);
    } catch {
      locale = 'en';
    }

    const resetUrl = buildPasswordResetUrl({
      appBaseUrl,
      locale,
      token: input.token,
    });
    const email = buildPasswordResetEmail({
      resetUrl,
      expiresAt: new Date(Date.now() + RESET_LINK_TTL_MS),
      timeZone,
    });

    await getMailer().send({
      to: input.email,
      subject: email.subject,
      text: email.text,
      html: email.html,
    });
  } catch {
    logger.error(
      { userId: input.userId },
      'Password reset email delivery failed',
    );
  }
}

/**
 * Sends the bilingual password reset email without blocking the recovery
 * response.
 *
 * Better Auth awaits this hook. Awaiting the SMTP round-trip here would make
 * known addresses measurably slower than unknown ones and create a timing
 * oracle, so delivery is scheduled and every failure, including an unconfigured
 * mailer, is swallowed after one structured error event.
 */
export async function sendPasswordResetEmail(input: {
  userId: string;
  email: string;
  name: string;
  token: string;
}): Promise<void> {
  void deliverPasswordResetEmail(input);
}
