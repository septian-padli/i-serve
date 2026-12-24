import { describe, expect, test } from 'bun:test';
import {
  applyLookupPage,
  createLookupPaginationState,
  lookupHasMore,
  lookupSearchKey,
  lookupStateForScope,
  mergeLookupOptions,
  nextLookupPage,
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
  test('resets accumulated options when search or parent scope changes', () => {
    const initial = createLookupPaginationState('unit-a', undefined);
    const first = applyLookupPage(initial, 'unit-a', undefined, {
      items: [{ value: 'unit-a-1', label: 'A One' }],
      hasMore: true,
    });
    const second = nextLookupPage(first, 'unit-a', undefined);
    expect(second.page).toBe(2);
    const appended = applyLookupPage(second, 'unit-a', undefined, {
      items: [{ value: 'unit-a-2', label: 'A Two' }],
      hasMore: false,
    });
    expect(appended.items.map((option) => option.value)).toEqual([
      'unit-a-1',
      'unit-a-2',
    ]);
    const changedSearch = lookupStateForScope(appended, 'unit-a', 'needle');
    expect(changedSearch.page).toBe(1);
    expect(changedSearch.items).toEqual([]);
    expect(changedSearch.appliedResult).toBeNull();
    const changedParent = lookupStateForScope(appended, 'unit-b', undefined);
    expect(changedParent.page).toBe(1);
    expect(changedParent.items).toEqual([]);
    const reset = applyLookupPage(changedParent, 'unit-b', undefined, {
      items: [{ value: 'unit-b-1', label: 'B One' }],
      hasMore: false,
    });
    expect(reset.items.map((option) => option.value)).toEqual(['unit-b-1']);
  });
});
