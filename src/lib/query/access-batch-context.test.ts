import { describe, expect, test } from 'bun:test';
import {
  accessBatchScopeKey,
  type AccessValidationContext,
} from './access-batch-context';

const base: AccessValidationContext = {
  profileSlug: 'student-a',
  role: 'student',
  sessionGeneration: 'session-1',
  navigationKey: '/app/learning',
  trigger: 0,
};

describe('access validation batch context', () => {
  test('same fresh context shares one key', () => {
    expect(accessBatchScopeKey({ ...base })).toBe(accessBatchScopeKey(base));
  });

  test('account, role, session, navigation and trigger contexts never share', () => {
    const keys = new Set([
      accessBatchScopeKey(base),
      accessBatchScopeKey({ ...base, profileSlug: 'student-b' }),
      accessBatchScopeKey({ ...base, role: 'lecturer' }),
      accessBatchScopeKey({ ...base, sessionGeneration: 'session-2' }),
      accessBatchScopeKey({ ...base, navigationKey: '/app' }),
      accessBatchScopeKey({ ...base, navigationKey: '/app/learning?q=x' }),
      accessBatchScopeKey({ ...base, trigger: 1 }),
    ]);
    expect(keys.size).toBe(7);
  });
});
