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
 * Returns the wait message for a refused sign-in. Only the application answers
 * with `RATE_LIMITED`, which means this email reached its wrong-password limit;
 * any other 429 comes from the ingress and says nothing about the account.
 */
export async function signInLimitedError(
  response: Response,
  copy: AuthCopy,
): Promise<string | null> {
  if (response.status !== 429) return null;
  const body = (await response.json().catch(() => null)) as {
    code?: unknown;
  } | null;
  const seconds = Number(response.headers.get('retry-after'));
  return body?.code === 'RATE_LIMITED' && seconds > 0
    ? copy.login.tooManyAttempts(Math.ceil(seconds / 60))
    : copy.common.tooManyRequests;
}

/**
 * Returns the copy for a 503 or an ingress 429 registration response, `null`
 * for every other status so the caller keeps its existing message.
 */
export function registrationUnavailableError(
  status: number,
  copy: AuthCopy,
): string | null {
  if (status === 429) return copy.common.tooManyRequests;
  return status === 503 ? copy.checkEmail.serviceUnavailable : null;
}
