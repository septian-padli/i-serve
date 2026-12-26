import { getAuthDb } from '@/infrastructure/auth/database';
import { getServerEnvironment } from '@/infrastructure/config/env';
import { getMailer, EmailNotConfiguredError } from '@/infrastructure/email';
import { getLogger } from '@/infrastructure/observability/logger';
import { findProfileByAuthUserId } from '@/features/identity/profile';
import {
  buildSignInMethodChangeEmail,
  type SignInMethodChangeEvent,
} from './email-template';
import { DEFAULT_TIME_ZONE, toTimeZone, type TimeZone } from '@/lib/time-zone';

/**
 * Resolves the settings path for a role.
 *
 * Students manage security under the app shell, Lecturers under the admin
 * shell; both pages own the shared Sign-in Methods section.
 */
export function buildSignInMethodsSettingsPath(input: {
  role: 'student' | 'lecturer';
  locale: 'en' | 'id';
  appBaseUrl: string;
}): string {
  const base = input.appBaseUrl.replace(/\/+$/, '');
  const path = input.role === 'lecturer' ? '/admin/settings' : '/app/settings';
  return `${base}${path}?locale=${input.locale}`;
}

interface SignInMethodChangeMailInput {
  userId: string;
  email: string;
  name: string;
  event: SignInMethodChangeEvent;
  occurredAt: Date;
}

/**
 * Delivers one sign-in method change notification.
 *
 * The mail is sent after the DB mutation commits, so delivery failures are
 * swallowed and logged with a stable reason code: the mutation must never roll
 * back or surface as an error to the caller. Only the user identifier and the
 * reason are logged; the body, addresses and timestamp never are.
 */
export async function sendSignInMethodChangeEmail(
  input: SignInMethodChangeMailInput,
): Promise<void> {
  try {
    const environment = getServerEnvironment();

    let locale: 'en' | 'id' = 'en';
    let role: 'student' | 'lecturer' = 'student';
    let timeZone: TimeZone = DEFAULT_TIME_ZONE;
    try {
      const found = await findProfileByAuthUserId(getAuthDb(), input.userId);
      if (found?.profile.preferredLocale === 'id') locale = 'id';
      if (found?.profile.role === 'lecturer') role = 'lecturer';
      timeZone = toTimeZone(found?.profile.preferredTimeZone);
    } catch {
      locale = 'en';
      role = 'student';
    }

    const settingsUrl = buildSignInMethodsSettingsPath({
      role,
      locale,
      appBaseUrl: environment.BETTER_AUTH_URL,
    });
    const message = buildSignInMethodChangeEmail({
      event: input.event,
      occurredAt: input.occurredAt,
      timeZone,
      settingsUrl,
    });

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
        event: input.event,
        reason:
          error instanceof EmailNotConfiguredError
            ? 'EMAIL_NOT_CONFIGURED'
            : 'DELIVERY_FAILED',
      },
      'Sign-in method change email delivery failed',
    );
  }
}
