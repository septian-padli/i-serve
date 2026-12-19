import { describe, expect, test } from 'bun:test';
import {
  decodeHistoryCursor,
  encodeHistoryCursor,
  hashHistoryFilters,
} from '../../src/features/conversation/history-cursor';

describe('student history cursor search scope', () => {
  test('binds search text into the signed cursor scope', () => {
    const secret = 'test-secret-value';
    const studentId = '00000000-0000-4000-8000-000000000001';
    const baseScope = {
      studentId,
      filterHash: hashHistoryFilters({ unitSlug: 'telephone-courtesy' }),
    };
    const searchScope = {
      studentId,
      filterHash: hashHistoryFilters({
        unitSlug: 'telephone-courtesy',
        search: 'reservation',
      }),
    };
    expect(baseScope.filterHash).not.toBe(searchScope.filterHash);

    const cursor = encodeHistoryCursor(
      searchScope,
      {
        createdAt: new Date('2026-12-10T10:00:00.000Z'),
        id: '00000000-0000-4000-8000-000000000099',
      },
      secret,
    );
    expect(decodeHistoryCursor(cursor, searchScope, secret)?.id).toBe(
      '00000000-0000-4000-8000-000000000099',
    );
    expect(decodeHistoryCursor(cursor, baseScope, secret)).toBeNull();
  });

  test('produces distinct scopes for different search text', () => {
    expect(hashHistoryFilters({ search: 'reservation' })).not.toBe(
      hashHistoryFilters({ search: 'menu' }),
    );
  });
});
