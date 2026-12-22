import { describe, expect, test } from 'bun:test';
import {
  DataTableUrlStateTracker,
  applyFilterParam,
  applyPageParam,
  applyResetParams,
  applySortingParams,
  type DataTableUrlLocation,
} from './data-table-url-state-tracker';

const RESULTS_PATH = '/lecturer/results';

function locationFromHref(href: string): DataTableUrlLocation {
  const queryIndex = href.indexOf('?');
  if (queryIndex === -1) return { pathname: href, search: '' };
  return {
    pathname: href.slice(0, queryIndex),
    search: href.slice(queryIndex + 1),
  };
}

function filterMutation(
  paramKey: string,
  value: string,
  defaultValue = '',
): (params: URLSearchParams) => void {
  return (params) => {
    applyFilterParam(params, paramKey, value, defaultValue);
    params.delete('page');
  };
}

describe('DataTableUrlStateTracker', () => {
  test('composes reset, from date and to date before intermediate navigation completes', () => {
    const tracker = new DataTableUrlStateTracker();
    const committed = {
      pathname: RESULTS_PATH,
      search: 'assessment=withheld&page=2&legacy=keep',
    };

    const resetHref = tracker.mutate(committed, (params) =>
      applyResetParams(params, '', ['assessment', 'fromDate', 'toDate']),
    );
    expect(resetHref).toBe(`${RESULTS_PATH}?legacy=keep`);

    const fromHref = tracker.mutate(
      committed,
      filterMutation('fromDate', '2026-12-10'),
    );
    expect(fromHref).toBe(`${RESULTS_PATH}?legacy=keep&fromDate=2026-12-10`);

    const toHref = tracker.mutate(
      committed,
      filterMutation('toDate', '2026-12-11'),
    );
    expect(toHref).toBe(
      `${RESULTS_PATH}?legacy=keep&fromDate=2026-12-10&toDate=2026-12-11`,
    );

    const intended = new URLSearchParams(locationFromHref(toHref ?? '').search);
    expect(intended.has('assessment')).toBe(false);
    expect(intended.get('fromDate')).toBe('2026-12-10');
    expect(intended.get('toDate')).toBe('2026-12-11');
    expect(intended.get('legacy')).toBe('keep');

    expect(tracker.resolve(locationFromHref(resetHref ?? ''))).toBe(
      'legacy=keep&fromDate=2026-12-10&toDate=2026-12-11',
    );
    expect(tracker.resolve(locationFromHref(toHref ?? ''))).toBe(
      'legacy=keep&fromDate=2026-12-10&toDate=2026-12-11',
    );
  });

  test('composes two independent filters before rerender and ignores first completion', () => {
    const tracker = new DataTableUrlStateTracker();
    const committed = { pathname: RESULTS_PATH, search: 'legacy=1' };

    const assessmentHref = tracker.mutate(
      committed,
      filterMutation('assessment', 'withheld', 'all'),
    );
    const studentHref = tracker.mutate(
      committed,
      filterMutation('student', 'student-a', 'all'),
    );

    expect(assessmentHref).toBe(`${RESULTS_PATH}?legacy=1&assessment=withheld`);
    expect(studentHref).toBe(
      `${RESULTS_PATH}?legacy=1&assessment=withheld&student=student-a`,
    );

    expect(tracker.resolve(locationFromHref(assessmentHref ?? ''))).toBe(
      'legacy=1&assessment=withheld&student=student-a',
    );
    expect(tracker.resolve(locationFromHref(studentHref ?? ''))).toBe(
      'legacy=1&assessment=withheld&student=student-a',
    );
  });

  test('keeps pagination reset on filter while composing a later page change', () => {
    const tracker = new DataTableUrlStateTracker();
    const committed = {
      pathname: RESULTS_PATH,
      search: 'legacy=1&page=3',
    };

    const filterHref = tracker.mutate(
      committed,
      filterMutation('assessment', 'withheld', 'all'),
    );
    expect(filterHref).toBe(`${RESULTS_PATH}?legacy=1&assessment=withheld`);

    const pageHref = tracker.mutate(committed, (params) => {
      applyPageParam(params, 'page', 2);
    });
    expect(pageHref).toBe(
      `${RESULTS_PATH}?legacy=1&assessment=withheld&page=2`,
    );

    const pageOneHref = tracker.mutate(committed, (params) => {
      applyPageParam(params, 'page', 1);
    });
    expect(pageOneHref).toBe(`${RESULTS_PATH}?legacy=1&assessment=withheld`);
  });

  test('removes a filter parameter at its default while preserving other filters', () => {
    const tracker = new DataTableUrlStateTracker();
    const committed = {
      pathname: RESULTS_PATH,
      search: 'assessment=withheld&student=student-a&legacy=1',
    };

    const href = tracker.mutate(
      committed,
      filterMutation('assessment', 'all', 'all'),
    );
    expect(href).toBe(`${RESULTS_PATH}?student=student-a&legacy=1`);
    expect(
      new URLSearchParams(locationFromHref(href ?? '').search).has(
        'assessment',
      ),
    ).toBe(false);
  });

  test('composes combined setFilters with a pending filter and preserves unrelated params', () => {
    const tracker = new DataTableUrlStateTracker();
    const committed = {
      pathname: RESULTS_PATH,
      search: 'unit=unit-a&scenario=scenario-a&legacy=keep',
    };

    tracker.mutate(committed, filterMutation('student', 'student-a', 'all'));
    const filtersHref = tracker.mutate(committed, (params) => {
      applyFilterParam(params, 'unit', 'unit-b', 'all');
      applyFilterParam(params, 'scenario', 'all', 'all');
      params.delete('page');
    });

    expect(filtersHref).toBe(
      `${RESULTS_PATH}?unit=unit-b&legacy=keep&student=student-a`,
    );
  });

  test('reflects external query and pathname navigation instead of stale pending state', () => {
    const tracker = new DataTableUrlStateTracker();
    const committed = { pathname: RESULTS_PATH, search: 'legacy=keep' };
    tracker.mutate(committed, filterMutation('fromDate', '2026-12-10'));

    const external = {
      pathname: RESULTS_PATH,
      search: 'student=external&page=2',
    };
    expect(tracker.resolve(external)).toBe('student=external&page=2');

    const nextHref = tracker.mutate(external, (params) => {
      applyPageParam(params, 'page', 3);
    });
    expect(nextHref).toBe(`${RESULTS_PATH}?student=external&page=3`);

    const otherPath = { pathname: '/lecturer/users', search: 'page=4' };
    expect(tracker.resolve(otherPath)).toBe('page=4');
  });

  test('does not treat moving through an intermediate URL back to base as pending', () => {
    const tracker = new DataTableUrlStateTracker();
    const committed = { pathname: RESULTS_PATH, search: 'legacy=1' };
    const firstHref = tracker.mutate(
      committed,
      filterMutation('fromDate', '2026-12-10'),
    );
    const secondHref = tracker.mutate(
      committed,
      filterMutation('toDate', '2026-12-11'),
    );

    expect(tracker.resolve(locationFromHref(firstHref ?? ''))).toBe(
      'legacy=1&fromDate=2026-12-10&toDate=2026-12-11',
    );
    expect(tracker.resolve(committed)).toBe('legacy=1');
    expect(locationFromHref(secondHref ?? '').search).toBe(
      'legacy=1&fromDate=2026-12-10&toDate=2026-12-11',
    );
  });

  test('render peek is pure while a committed resolve reconciles pending state', () => {
    const tracker = new DataTableUrlStateTracker();
    const committed = { pathname: RESULTS_PATH, search: 'legacy=1' };
    const firstHref = tracker.mutate(
      committed,
      filterMutation('fromDate', '2026-12-10'),
    );
    const secondHref = tracker.mutate(
      committed,
      filterMutation('toDate', '2026-12-11'),
    );
    const desiredSearch = 'legacy=1&fromDate=2026-12-10&toDate=2026-12-11';

    // An intermediate completion peek must not mark leftBase.
    expect(tracker.resolve(locationFromHref(firstHref ?? ''), false)).toBe(
      desiredSearch,
    );
    expect(tracker.resolve(committed, false)).toBe(desiredSearch);

    // External query, pathname and desired-base peeks are all pure.
    const external = { pathname: RESULTS_PATH, search: 'student=external' };
    expect(tracker.resolve(external, false)).toBe('student=external');
    expect(tracker.resolve(committed, false)).toBe(desiredSearch);

    const otherPath = { pathname: '/lecturer/users', search: 'page=4' };
    expect(tracker.resolve(otherPath, false)).toBe('page=4');
    expect(tracker.resolve(committed, false)).toBe(desiredSearch);

    const desired = locationFromHref(secondHref ?? '');
    expect(tracker.resolve(desired, false)).toBe(desiredSearch);
    expect(tracker.resolve(committed, false)).toBe(desiredSearch);

    // Only a committed resolve clears the pending chain.
    expect(tracker.resolve(desired, true)).toBe(desiredSearch);
    expect(tracker.resolve(committed, false)).toBe('legacy=1');

    const externalTracker = new DataTableUrlStateTracker();
    externalTracker.mutate(committed, filterMutation('fromDate', '2026-12-10'));
    expect(externalTracker.resolve(external, true)).toBe('student=external');
    expect(externalTracker.resolve(committed, false)).toBe('legacy=1');
  });

  test('debounced search after completed filter/page navigation uses latest committed location', () => {
    const tracker = new DataTableUrlStateTracker();
    const preNavigation = {
      pathname: RESULTS_PATH,
      search: 'legacy=keep&page=1',
    };

    const filterHref = tracker.mutate(
      preNavigation,
      filterMutation('status', 'active', 'all'),
    );
    const filterAndPageHref = tracker.mutate(preNavigation, (params) => {
      applyPageParam(params, 'page', 2);
    });
    expect(filterHref).toBe(`${RESULTS_PATH}?legacy=keep&status=active`);
    expect(filterAndPageHref).toBe(
      `${RESULTS_PATH}?legacy=keep&status=active&page=2`,
    );

    const committed = locationFromHref(filterAndPageHref ?? '');
    expect(tracker.resolve(committed)).toBe('legacy=keep&status=active&page=2');

    const searchMutation = (params: URLSearchParams) => {
      applyFilterParam(params, 'search', 'phone', '');
      params.delete('page');
    };
    const latestHref = tracker.mutate(committed, searchMutation);
    expect(latestHref).toBe(
      `${RESULTS_PATH}?legacy=keep&status=active&search=phone`,
    );

    const staleTracker = new DataTableUrlStateTracker();
    const staleHref = staleTracker.mutate(preNavigation, searchMutation);
    expect(staleHref).toBe(`${RESULTS_PATH}?legacy=keep&search=phone`);
    expect(
      new URLSearchParams(locationFromHref(staleHref ?? '').search).has(
        'status',
      ),
    ).toBe(false);
  });

  test('clears pending state on browser history traversal', () => {
    const tracker = new DataTableUrlStateTracker();
    const committed = { pathname: RESULTS_PATH, search: 'legacy=1' };
    tracker.mutate(committed, filterMutation('fromDate', '2026-12-10'));
    tracker.mutate(committed, filterMutation('toDate', '2026-12-11'));

    expect(tracker.clearPending()).toBe(true);
    expect(tracker.clearPending()).toBe(false);
    expect(tracker.resolve(committed)).toBe('legacy=1');

    const afterHistoryHref = tracker.mutate(
      committed,
      filterMutation('assessment', 'withheld', 'all'),
    );
    expect(afterHistoryHref).toBe(
      `${RESULTS_PATH}?legacy=1&assessment=withheld`,
    );
  });

  test('skips duplicate navigation for identical intended params', () => {
    const tracker = new DataTableUrlStateTracker();
    const committed = { pathname: RESULTS_PATH, search: 'legacy=1' };

    const firstHref = tracker.mutate(
      committed,
      filterMutation('assessment', 'withheld', 'all'),
    );
    expect(firstHref).toBe(`${RESULTS_PATH}?legacy=1&assessment=withheld`);
    expect(
      tracker.mutate(
        committed,
        filterMutation('assessment', 'withheld', 'all'),
      ),
    ).toBeNull();
    tracker.resolve(locationFromHref(firstHref ?? ''));
    expect(
      tracker.mutate(
        locationFromHref(firstHref ?? ''),
        filterMutation('assessment', 'withheld', 'all'),
      ),
    ).toBeNull();
  });

  test('composes sorting updates and clears pagination', () => {
    const tracker = new DataTableUrlStateTracker();
    const committed = {
      pathname: RESULTS_PATH,
      search: 'legacy=1&page=4&sort=old',
    };

    const href = tracker.mutate(committed, (params) => {
      applySortingParams(
        params,
        { sort: 'sort', direction: 'direction' },
        { sort: 'studentName', direction: 'asc' },
        { sort: 'createdAt', direction: 'desc' },
      );
      params.delete('page');
    });

    expect(href).toBe(
      `${RESULTS_PATH}?legacy=1&sort=studentName&direction=asc`,
    );

    const defaultTracker = new DataTableUrlStateTracker();
    const defaultHref = defaultTracker.mutate(committed, (params) => {
      applySortingParams(
        params,
        { sort: 'sort', direction: 'direction' },
        { sort: 'createdAt', direction: 'desc' },
        { sort: 'createdAt', direction: 'desc' },
      );
      params.delete('page');
    });
    expect(defaultHref).toBe(`${RESULTS_PATH}?legacy=1`);
  });
});
