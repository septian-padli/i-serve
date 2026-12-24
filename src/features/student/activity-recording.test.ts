import { describe, expect, test } from 'bun:test';
import {
  isStoredRecordingOwnedBy,
  recordingScopeKey,
} from './activity-recording';

describe('activity recording ownership', () => {
  const scope = recordingScopeKey('student-a', 'session-1');

  test('accepts only the exact profile/session and slot', () => {
    const recording = { scope, position: 2 };
    expect(isStoredRecordingOwnedBy(recording, scope, 2)).toBe(true);
    expect(
      isStoredRecordingOwnedBy(
        recording,
        recordingScopeKey('student-b', 'session-1'),
        2,
      ),
    ).toBe(false);
    expect(
      isStoredRecordingOwnedBy(
        recording,
        recordingScopeKey('student-a', 'session-2'),
        2,
      ),
    ).toBe(false);
    expect(isStoredRecordingOwnedBy(recording, scope, 3)).toBe(false);
    expect(isStoredRecordingOwnedBy(recording, null, 2)).toBe(false);
  });
});
