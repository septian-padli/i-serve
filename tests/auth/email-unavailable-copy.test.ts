import { describe, expect, test } from 'bun:test';
import { getAuthCopy } from '../../src/features/auth-ui/auth-copy';
import {
  registrationUnavailableError,
  resendOutcomeForStatus,
} from '../../src/features/auth-ui/status-mapping';

const EN_UNAVAILABLE =
  'The email service is temporarily unavailable. Please try again later.';
const ID_UNAVAILABLE =
  'Layanan email sedang tidak tersedia. Silakan coba kembali beberapa saat lagi.';

describe('email service unavailable copy', () => {
  test('uses the contract strings for both locales', () => {
    expect(getAuthCopy('en').checkEmail.serviceUnavailable).toBe(
      EN_UNAVAILABLE,
    );
    expect(getAuthCopy('en').resend.serviceUnavailable).toBe(EN_UNAVAILABLE);
    expect(getAuthCopy('id').checkEmail.serviceUnavailable).toBe(
      ID_UNAVAILABLE,
    );
    expect(getAuthCopy('id').resend.serviceUnavailable).toBe(ID_UNAVAILABLE);
  });

  test('maps resend status to a distinct unavailable outcome', () => {
    expect(resendOutcomeForStatus(200)).toBe('sent');
    expect(resendOutcomeForStatus(429)).toBe('cooling');
    expect(resendOutcomeForStatus(503)).toBe('unavailable');
    expect(resendOutcomeForStatus(500)).toBe('failed');
    expect(resendOutcomeForStatus(422)).toBe('failed');
  });

  test('maps only a 503 registration response to the unavailable copy', () => {
    const copy = getAuthCopy('id');
    expect(registrationUnavailableError(503, copy)).toBe(ID_UNAVAILABLE);
    expect(registrationUnavailableError(422, copy)).toBeNull();
    expect(registrationUnavailableError(200, copy)).toBeNull();
  });
});
