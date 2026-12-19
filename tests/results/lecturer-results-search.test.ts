import { describe, expect, test } from 'bun:test';
import { parseResultFilters } from '../../src/features/results/lecturer-results';

describe('lecturer result query search validation', () => {
  test('parses bounded search input alongside existing filters', () => {
    const parsed = parseResultFilters(
      new URLSearchParams({
        search: '  reservation call  ',
        unitSlug: 'telephone-courtesy',
        pageSize: '25',
        sort: 'studentName',
        direction: 'asc',
      }),
    );
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.filters.search).toBe('reservation call');
    expect(parsed.filters.unitSlug).toBe('telephone-courtesy');
    expect(parsed.filters.pageSize).toBe(25);
    expect(parsed.filters.sort).toBe('studentName');
    expect(parsed.filters.direction).toBe('asc');
  });

  test('rejects empty and oversized search values', () => {
    const empty = parseResultFilters(new URLSearchParams({ search: '   ' }));
    expect(empty.ok).toBe(false);
    if (!empty.ok) {
      expect(empty.failure.status).toBe(422);
      expect(empty.failure.code).toBe('VALIDATION_FAILED');
    }

    const oversized = parseResultFilters(
      new URLSearchParams({ search: 'x'.repeat(101) }),
    );
    expect(oversized.ok).toBe(false);
    if (!oversized.ok) {
      expect(oversized.failure.status).toBe(422);
    }
  });

  test('preserves backwards compatibility when search is omitted', () => {
    const parsed = parseResultFilters(new URLSearchParams());
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.filters.search).toBeNull();
    expect(parsed.filters.page).toBe(1);
    expect(parsed.filters.pageSize).toBe(20);
    expect(parsed.filters.sort).toBe('createdAt');
    expect(parsed.filters.direction).toBe('desc');
  });

  test('still rejects unsupported sort fields and invalid page sizes', () => {
    expect(parseResultFilters(new URLSearchParams({ sort: 'email' })).ok).toBe(
      false,
    );
    expect(
      parseResultFilters(new URLSearchParams({ pageSize: '101' })).ok,
    ).toBe(false);
  });
});
