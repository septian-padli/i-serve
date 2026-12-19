'use client';

import * as React from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { DEFAULT_PAGE_SIZE, PAGE_SIZE_OPTIONS } from './data-table-types';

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

  const rawSearch = (searchParams.get(key('search')) ?? '').trim();
  const rawSort = searchParams.get(key('sort')) ?? undefined;
  const rawDirection = searchParams.get(key('direction')) ?? undefined;
  const rawPage = searchParams.get(key('page'));
  const rawPageSize = searchParams.get(key('pageSize'));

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
        searchParams.get(`${prefix}${filterKey}`) ??
        filterDefaults[filterKey] ??
        '';
    }
    return next;
  }, [filterDefaults, filterKeys, prefix, searchParams]);

  const replaceParams = React.useCallback(
    (mutate: (params: URLSearchParams) => void) => {
      const next = new URLSearchParams(searchParams.toString());
      mutate(next);
      const qs = next.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [pathname, router, searchParams],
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
        const paramKey = key(name);
        if (value === (filterDefaults[name] ?? '')) params.delete(paramKey);
        else params.set(paramKey, value);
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
          const paramKey = key(name);
          if (value === (filterDefaults[name] ?? '')) params.delete(paramKey);
          else params.set(paramKey, value);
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
        const nextSort = next.sort ?? defaultSort?.sort;
        const nextDirection = next.direction ?? defaultSort?.direction;
        if (nextSort && nextSort !== defaultSort?.sort) {
          params.set(key('sort'), nextSort);
        } else {
          params.delete(key('sort'));
        }
        if (
          nextDirection &&
          nextDirection !== (defaultSort?.direction ?? 'asc')
        ) {
          params.set(key('direction'), nextDirection);
        } else {
          params.delete(key('direction'));
        }
        clearPage(params);
      });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [replaceParams, namespace, defaultSort],
  );

  const setPage = React.useCallback(
    (nextPage: number) => {
      const safePage = Math.max(1, Math.floor(nextPage));
      replaceParams((params) => {
        if (safePage === 1) params.delete(key('page'));
        else params.set(key('page'), String(safePage));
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
        if (safeSize === defaultPageSize) params.delete(key('pageSize'));
        else params.set(key('pageSize'), String(safeSize));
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
      params.delete(`${prefix}search`);
      params.delete(`${prefix}sort`);
      params.delete(`${prefix}direction`);
      params.delete(`${prefix}page`);
      params.delete(`${prefix}pageSize`);
      for (const filterKey of filterKeys) {
        params.delete(`${prefix}${filterKey}`);
      }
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
