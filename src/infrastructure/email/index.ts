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

/** Test-only: drops the substitute, the SMTP transport and the memoised capability. */
export function resetMailerForTests(): void {
  override = null;
  cached = null;
  capabilityCache = null;
}

/**
 * Configuration-level email capability. `healthy` means complete SMTP values
 * are present; it does not prove the relay answers. `unavailable` belongs to
 * the network probe, never to this synchronous read.
 */
export type EmailCapabilityState =
  'healthy' | 'not_configured' | 'misconfigured' | 'unavailable';

export interface EmailCapabilityResolution {
  state: EmailCapabilityState;
  /** `email` is listed in `ISERVE_REQUIRED_CAPABILITIES`. */
  requiredFromEnv: boolean;
}

let capabilityCache: EmailCapabilityResolution | null = null;

/**
 * Resolves the email capability from environment only.
 *
 * `resolveSmtpConfig` distinguishes absent from partial configuration, so a
 * half-configured relay is reported as `misconfigured` instead of silently
 * disabling email. The environment is static per process, so the result is
 * memoised; tests reset it through `resetMailerForTests`. An installed test
 * mailer counts as configured.
 */
export function resolveEmailCapability(): EmailCapabilityResolution {
  if (capabilityCache) return capabilityCache;

  let requiredFromEnv = false;
  try {
    requiredFromEnv = getServerEnvironment()
      .ISERVE_REQUIRED_CAPABILITIES.split(',')
      .some((token) => token.trim().toLowerCase() === 'email');
  } catch {
    requiredFromEnv = false;
  }

  let state: EmailCapabilityState;
  if (override) {
    state = 'healthy';
  } else {
    try {
      state =
        resolveSmtpConfig(getServerEnvironment()) === null
          ? 'not_configured'
          : 'healthy';
    } catch {
      state = 'misconfigured';
    }
  }

  capabilityCache = { state, requiredFromEnv };
  return capabilityCache;
}

function withTimeout<T>(work: Promise<T>, timeoutMs: number): Promise<T> {
  const { promise, resolve, reject } = Promise.withResolvers<T>();
  const timer = setTimeout(() => {
    reject(new Error('Email capability probe timed out'));
  }, timeoutMs);
  work.then(
    (value) => {
      clearTimeout(timer);
      resolve(value);
    },
    (error: unknown) => {
      clearTimeout(timer);
      reject(error);
    },
  );
  return promise;
}

/**
 * Proves the configured relay accepts a handshake, bounded by `timeoutMs`.
 *
 * Only a configured transport is probed; a missing or partial configuration is
 * reported as-is. A failed or slow handshake reports `unavailable`, and the
 * transport's own timeouts close the abandoned connection.
 */
export async function probeEmailCapability(
  timeoutMs: number,
): Promise<EmailCapabilityState> {
  const { state } = resolveEmailCapability();
  if (state !== 'healthy' || override) return state;

  try {
    const mailer = getMailer();
    if (!mailer.verify) return state;
    await withTimeout(mailer.verify(), timeoutMs);
    return state;
  } catch {
    return 'unavailable';
  }
}
