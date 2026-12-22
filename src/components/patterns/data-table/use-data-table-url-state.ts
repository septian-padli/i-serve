'use client';

import * as React from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { DEFAULT_PAGE_SIZE, PAGE_SIZE_OPTIONS } from './data-table-types';
import {
  DataTableUrlStateTracker,
  applyFilterParam,
  applyPageParam,
  applyPageSizeParam,
  applyResetParams,
  applySortingParams,
} from './data-table-url-state-tracker';

export interface UseDataTableUrlStateOptions {
  /** Prefix all managed query parameters, e.g. `users` -> `users_page`. */
  namespace?: string;
  defaultPageSize?: number;
  pageSizeOptions?: readonly number[];
  allowedSorts?: readonly string[];
  defaultSort?: { sort: string; direction?: 'asc' | 'desc' };
  filterDefaults?: Record<string, string>;
  debounceMs?: number;
}

export interface DataTableUrlState {
  search: string;
  searchInput: string;
  setSearchInput: (value: string) => void;
  filters: Record<string, string>;
  setFilter: (key: string, value: string) => void;
  setFilters: (values: Record<string, string>) => void;
  sorting: { sort?: string; direction?: 'asc' | 'desc' };
  setSorting: (next: { sort?: string; direction?: 'asc' | 'desc' }) => void;
  page: number;
  setPage: (page: number) => void;
  pageSize: number;
  setPageSize: (size: number) => void;
  reset: () => void;
  hasActiveFilters: boolean;
}

export function useDataTableUrlState(
  options: UseDataTableUrlStateOptions = {},
): DataTableUrlState {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [tracker] = React.useState(() => new DataTableUrlStateTracker());
  const [, bumpRevision] = React.useReducer(
    (revision: number) => revision + 1,
    0,
  );
  const committedSearch = searchParams.toString();
  const latestLocationRef = React.useRef({
    pathname,
    search: committedSearch,
  });
  const effectiveSearch = tracker.resolve(
    { pathname, search: committedSearch },
    false,
  );
  const effectiveParams = React.useMemo(
    () => new URLSearchParams(effectiveSearch),
    [effectiveSearch],
  );
  const {
    namespace,
    defaultPageSize = DEFAULT_PAGE_SIZE,
    pageSizeOptions = PAGE_SIZE_OPTIONS,
    allowedSorts,
    defaultSort,
    filterDefaults = {},
    debounceMs = 250,
  } = options;

  const prefix = namespace ? `${namespace}_` : '';
  const key = (name: string) => `${prefix}${name}`;
  const filterKeys = React.useMemo(
    () => Object.keys(filterDefaults),
    [filterDefaults],
  );

  const rawSearch = (effectiveParams.get(key('search')) ?? '').trim();
  const rawSort = effectiveParams.get(key('sort')) ?? undefined;
  const rawDirection = effectiveParams.get(key('direction')) ?? undefined;
  const rawPage = effectiveParams.get(key('page'));
  const rawPageSize = effectiveParams.get(key('pageSize'));

  const sort =
    rawSort && (!allowedSorts || allowedSorts.includes(rawSort))
      ? rawSort
      : defaultSort?.sort;
  const direction: 'asc' | 'desc' | undefined =
    rawDirection === 'asc' || rawDirection === 'desc'
      ? rawDirection
      : defaultSort?.direction;
  const parsedPage =
    rawPage && /^[1-9][0-9]*$/.test(rawPage) ? Number(rawPage) : 1;
  const parsedPageSize =
    rawPageSize && /^[1-9][0-9]*$/.test(rawPageSize)
      ? Number(rawPageSize)
      : defaultPageSize;
  const pageSize = pageSizeOptions.includes(parsedPageSize)
    ? parsedPageSize
    : defaultPageSize;

  const filters = React.useMemo(() => {
    const next: Record<string, string> = {};
    for (const filterKey of filterKeys) {
      next[filterKey] =
        effectiveParams.get(`${prefix}${filterKey}`) ??
        filterDefaults[filterKey] ??
        '';
    }
    return next;
  }, [effectiveParams, filterDefaults, filterKeys, prefix]);

  React.useEffect(() => {
    const location = { pathname, search: committedSearch };
    latestLocationRef.current = location;
    tracker.resolve(location, true);
  }, [committedSearch, pathname, tracker]);

  const replaceParams = React.useCallback(
    (mutate: (params: URLSearchParams) => void) => {
      const href = tracker.mutate(latestLocationRef.current, mutate);
      if (!href) return;
      router.replace(href, { scroll: false });
      bumpRevision();
    },
    [bumpRevision, router, tracker],
  );

  const clearPage = (params: URLSearchParams) => {
    params.delete(key('page'));
  };

  const [searchInput, setSearchInputValue] = React.useState(rawSearch);
  const appliedSearchRef = React.useRef(rawSearch);
  const timerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  React.useEffect(() => {
    if (rawSearch !== appliedSearchRef.current) {
      appliedSearchRef.current = rawSearch;
      setSearchInputValue(rawSearch);
    }
  }, [rawSearch]);

  React.useEffect(() => () => clearTimeout(timerRef.current ?? undefined), []);

  React.useEffect(() => {
    if (typeof window === 'undefined') return;
    const handlePopState = () => {
      clearTimeout(timerRef.current ?? undefined);
      const restored =
        new URLSearchParams(window.location.search)
          .get(`${prefix}search`)
          ?.trim() ?? '';
      appliedSearchRef.current = restored;
      setSearchInputValue(restored);
      if (tracker.clearPending()) bumpRevision();
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [bumpRevision, prefix, tracker]);

  const applySearch = React.useCallback(
    (value: string) => {
      const trimmed = value.trim();
      if (trimmed === appliedSearchRef.current) return;
      appliedSearchRef.current = trimmed;
      replaceParams((params) => {
        if (trimmed) params.set(key('search'), trimmed);
        else params.delete(key('search'));
        clearPage(params);
      });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [replaceParams, namespace],
  );

  const setSearchInput = React.useCallback(
    (value: string) => {
      setSearchInputValue(value);
      clearTimeout(timerRef.current ?? undefined);
      if (!value.trim()) {
        applySearch('');
        return;
      }
      timerRef.current = setTimeout(() => applySearch(value), debounceMs);
    },
    [applySearch, debounceMs],
  );

  const setFilter = React.useCallback(
    (name: string, value: string) => {
      replaceParams((params) => {
        applyFilterParam(params, key(name), value, filterDefaults[name] ?? '');
        clearPage(params);
      });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [replaceParams, namespace, filterDefaults],
  );

  const setFilters = React.useCallback(
    (values: Record<string, string>) => {
      replaceParams((params) => {
        for (const [name, value] of Object.entries(values)) {
          applyFilterParam(
            params,
            key(name),
            value,
            filterDefaults[name] ?? '',
          );
        }
        clearPage(params);
      });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [replaceParams, namespace, filterDefaults],
  );

  const setSorting = React.useCallback(
    (next: { sort?: string; direction?: 'asc' | 'desc' }) => {
      replaceParams((params) => {
        applySortingParams(
          params,
          { sort: key('sort'), direction: key('direction') },
          next,
          defaultSort,
        );
        clearPage(params);
      });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [replaceParams, namespace, defaultSort],
  );

  const setPage = React.useCallback(
    (nextPage: number) => {
      replaceParams((params) => {
        applyPageParam(params, key('page'), nextPage);
      });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [replaceParams, namespace],
  );

  const setPageSize = React.useCallback(
    (nextSize: number) => {
      const safeSize = pageSizeOptions.includes(nextSize)
        ? nextSize
        : defaultPageSize;
      replaceParams((params) => {
        applyPageSizeParam(params, key('pageSize'), safeSize, defaultPageSize);
        clearPage(params);
      });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [replaceParams, namespace, pageSizeOptions, defaultPageSize],
  );

  const reset = React.useCallback(() => {
    clearTimeout(timerRef.current ?? undefined);
    appliedSearchRef.current = '';
    setSearchInputValue('');
    replaceParams((params) => {
      applyResetParams(params, prefix, filterKeys);
    });
  }, [filterKeys, prefix, replaceParams]);

  const hasActiveFilters =
    rawSearch.length > 0 ||
    filterKeys.some(
      (filterKey) =>
        (filters[filterKey] ?? '') !== (filterDefaults[filterKey] ?? ''),
    );

  return {
    search: rawSearch,
    searchInput,
    setSearchInput,
    filters,
    setFilter,
    setFilters,
    sorting: sort || direction ? { sort, direction } : {},
    setSorting,
    page: parsedPage,
    setPage,
    pageSize,
    setPageSize,
    reset,
    hasActiveFilters,
  };
}
