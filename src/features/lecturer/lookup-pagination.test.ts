import { describe, expect, test } from 'bun:test';
import {
  lookupHasMore,
  lookupSearchKey,
  mergeLookupOptions,
} from './lookup-pagination';

describe('lecturer lookup pagination', () => {
  test('keeps empty search distinct from literal first-page', () => {
    expect(lookupSearchKey('')).toBeUndefined();
    expect(lookupSearchKey('   ')).toBeUndefined();
    expect(lookupSearchKey(' first-page ')).toBe('first-page');
    expect(lookupSearchKey('first-page')).not.toBeUndefined();
  });

  test('deduplicates loaded pages by option value while preserving order', () => {
    expect(
      mergeLookupOptions(
        [
          { value: 'unit-1', label: 'One' },
          { value: 'unit-2', label: 'Two' },
        ],
        [
          { value: 'unit-2', label: 'Two refreshed' },
          { value: 'unit-3', label: 'Three' },
        ],
      ),
    ).toEqual([
      { value: 'unit-1', label: 'One' },
      { value: 'unit-2', label: 'Two refreshed' },
      { value: 'unit-3', label: 'Three' },
    ]);
  });

  test('handles 0, 20, 21 and 45+ page boundaries without extra fetches', () => {
    expect(lookupHasMore({ page: 1, pageSize: 20, total: '0' })).toBe(false);
    expect(lookupHasMore({ page: 1, pageSize: 20, total: '20' })).toBe(false);
    expect(lookupHasMore({ page: 1, pageSize: 20, total: '21' })).toBe(true);
    expect(lookupHasMore({ page: 2, pageSize: 20, total: '21' })).toBe(false);
    expect(lookupHasMore({ page: 2, pageSize: 20, total: '45' })).toBe(true);
    expect(lookupHasMore({ page: 3, pageSize: 20, total: '45' })).toBe(false);
    expect(lookupHasMore({ page: 1, pageSize: 20, total: 'bad' })).toBe(false);
  });

  test('deduplicates same names by stable ID while refreshing labels', () => {
    const first = mergeLookupOptions(
      [],
      [
        { value: 'usr-aaaaaaaaaaaaaaaaaaaaaa', label: 'Same Name' },
        { value: 'usr-bbbbbbbbbbbbbbbbbbbbbb', label: 'Same Name' },
      ],
    );
    expect(first.map((option) => option.value)).toEqual([
      'usr-aaaaaaaaaaaaaaaaaaaaaa',
      'usr-bbbbbbbbbbbbbbbbbbbbbb',
    ]);
    const merged = mergeLookupOptions(first, [
      { value: 'usr-aaaaaaaaaaaaaaaaaaaaaa', label: 'Same Name Updated' },
    ]);
    expect(merged).toHaveLength(2);
    expect(merged[0]?.label).toBe('Same Name Updated');
  });

  test('detects more pages from offset pagination', () => {
    expect(lookupHasMore({ page: 1, pageSize: 20, total: '45' })).toBe(true);
    expect(lookupHasMore({ page: 2, pageSize: 20, total: '45' })).toBe(true);
    expect(lookupHasMore({ page: 3, pageSize: 20, total: '45' })).toBe(false);
    expect(lookupHasMore({ page: 1, pageSize: 20, total: '0' })).toBe(false);
  });
});
