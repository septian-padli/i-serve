import type { AuthCopy } from './auth-copy';

/** Client-visible outcome of a verification resend request. */
export type ResendOutcome = 'sent' | 'cooling' | 'unavailable' | 'failed';

/**
 * Maps the resend HTTP status onto the alert state.
 *
 * Cooldown and global unavailability are distinct from a generic failure, so
 * the control can explain the situation without disclosing account state.
 */
export function resendOutcomeForStatus(status: number): ResendOutcome {
  if (status === 429) return 'cooling';
  if (status === 503) return 'unavailable';
  return status >= 200 && status < 300 ? 'sent' : 'failed';
}

/**
 * Returns the service-unavailable copy for a 503 registration response,
 * `null` for every other status so the caller keeps its existing message.
 */
export function registrationUnavailableError(
  status: number,
  copy: AuthCopy,
): string | null {
  return status === 503 ? copy.checkEmail.serviceUnavailable : null;
}
