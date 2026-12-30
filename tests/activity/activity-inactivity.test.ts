import { describe, expect, test } from 'bun:test';
import {
  DEFAULT_ACTIVITY_INACTIVITY_TIMEOUT_MS,
  isActivitySessionInactive,
} from '../../src/features/activity/activity-lifecycle';

describe('isActivitySessionInactive', () => {
  const now = Date.parse('2026-12-30T12:00:00Z');

  test('returns false when lastActivityAt is within the 30-minute timeout', () => {
    const last = new Date(now - 10 * 60 * 1000);
    expect(isActivitySessionInactive(last, last, last, now)).toBe(false);
  });

  test('returns true when lastActivityAt exceeds 30 minutes', () => {
    const last = new Date(now - (DEFAULT_ACTIVITY_INACTIVITY_TIMEOUT_MS + 1));
    expect(isActivitySessionInactive(last, last, last, now)).toBe(true);
  });

  test('falls back to startedAt then createdAt when lastActivityAt is null', () => {
    const oldDate = new Date(now - 45 * 60 * 1000);
    const recentDate = new Date(now - 5 * 60 * 1000);
    expect(isActivitySessionInactive(null, recentDate, oldDate, now)).toBe(
      false,
    );
    expect(isActivitySessionInactive(null, oldDate, recentDate, now)).toBe(
      true,
    );
    expect(isActivitySessionInactive(null, null, oldDate, now)).toBe(true);
  });

  test('marks a 33-hour stale session as inactive', () => {
    const stale = new Date(now - 33 * 60 * 60 * 1000);
    expect(isActivitySessionInactive(stale, stale, stale, now)).toBe(true);
  });
});
