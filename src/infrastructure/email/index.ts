import { getServerEnvironment, resolveSmtpConfig } from '../config/env';
import { createSmtpMailer } from './smtp-mailer';
import type { Mailer } from './types';

export type { EmailMessage, Mailer } from './types';

let override: Mailer | null = null;
let cached: Mailer | null = null;

/**
 * Returns the process-wide mailer.
 *
 * Throws `EmailNotConfiguredError` when SMTP values are absent, which callers
 * translate into a 503 instead of pretending delivery happened. Tests and local
 * runs substitute a fake through `setMailer`.
 */
export class EmailNotConfiguredError extends Error {
  constructor() {
    super('Email delivery is not configured');
    this.name = 'EmailNotConfiguredError';
  }
}

export function getMailer(): Mailer {
  if (override) return override;
  if (cached) return cached;
  const config = resolveSmtpConfig(getServerEnvironment());
  if (!config) throw new EmailNotConfiguredError();
  cached = createSmtpMailer(config);
  return cached;
}

/** Installs a substitute mailer; `null` restores the configured transport. */
export function setMailer(mailer: Mailer | null): void {
  override = mailer;
}

/** Reports whether email delivery is configured, without sending anything. */
export function isEmailConfigured(): boolean {
  if (override) return true;
  try {
    return resolveSmtpConfig(getServerEnvironment()) !== null;
  } catch {
    return false;
  }
}
