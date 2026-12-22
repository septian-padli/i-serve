export interface DataTableUrlLocation {
  pathname: string;
  search: string;
}

interface PendingUrlMutation {
  pathname: string;
  baseSearch: string;
  desiredSearch: string;
  issued: Set<string>;
  leftBase: boolean;
}

function normalizeSearch(search: string): string {
  return search.startsWith('?') ? search.slice(1) : search;
}

export function applyFilterParam(
  params: URLSearchParams,
  paramKey: string,
  value: string,
  defaultValue: string,
): void {
  if (value === defaultValue) params.delete(paramKey);
  else params.set(paramKey, value);
}

export function applyPageParam(
  params: URLSearchParams,
  paramKey: string,
  nextPage: number,
): void {
  const safePage = Math.max(1, Math.floor(nextPage));
  if (safePage === 1) params.delete(paramKey);
  else params.set(paramKey, String(safePage));
}

export function applyPageSizeParam(
  params: URLSearchParams,
  paramKey: string,
  safeSize: number,
  defaultPageSize: number,
): void {
  if (safeSize === defaultPageSize) params.delete(paramKey);
  else params.set(paramKey, String(safeSize));
}

export function applySortingParams(
  params: URLSearchParams,
  keys: { sort: string; direction: string },
  next: { sort?: string; direction?: 'asc' | 'desc' },
  defaultSort?: { sort: string; direction?: 'asc' | 'desc' },
): void {
  const nextSort = next.sort ?? defaultSort?.sort;
  const nextDirection = next.direction ?? defaultSort?.direction;
  if (nextSort && nextSort !== defaultSort?.sort) {
    params.set(keys.sort, nextSort);
  } else {
    params.delete(keys.sort);
  }
  if (nextDirection && nextDirection !== (defaultSort?.direction ?? 'asc')) {
    params.set(keys.direction, nextDirection);
  } else {
    params.delete(keys.direction);
  }
}

export function applyResetParams(
  params: URLSearchParams,
  prefix: string,
  filterKeys: readonly string[],
): void {
  params.delete(`${prefix}search`);
  params.delete(`${prefix}sort`);
  params.delete(`${prefix}direction`);
  params.delete(`${prefix}page`);
  params.delete(`${prefix}pageSize`);
  for (const filterKey of filterKeys) {
    params.delete(`${prefix}${filterKey}`);
  }
}

/**
 * Tracks one in-flight replace chain on top of committed URL search params.
 * Rapid mutations compose against the latest intended params, not the stale
 * render snapshot. Reconciliation distinguishes our own intermediate
 * completions from external navigation and browser history traversal.
 * `resolve(location, false)` is a pure peek for render; committed navigation
 * reconciles with `resolve(location, true)` (the default) from an effect/event.
 */
export class DataTableUrlStateTracker {
  private pending: PendingUrlMutation | null = null;

  resolve(location: DataTableUrlLocation, commit = true): string {
    const search = normalizeSearch(location.search);
    const pending = this.pending;
    if (!pending) return search;

    if (location.pathname !== pending.pathname) {
      if (commit) this.pending = null;
      return search;
    }

    if (search === pending.desiredSearch) {
      if (commit) this.pending = null;
      return search;
    }

    if (pending.issued.has(search)) {
      if (commit && search !== pending.baseSearch) pending.leftBase = true;
      return pending.desiredSearch;
    }

    if (search === pending.baseSearch && !pending.leftBase) {
      return pending.desiredSearch;
    }

    if (commit) this.pending = null;
    return search;
  }

  mutate(
    location: DataTableUrlLocation,
    mutate: (params: URLSearchParams) => void,
  ): string | null {
    const resolvedSearch = this.resolve(location);
    const next = new URLSearchParams(resolvedSearch);
    mutate(next);
    const nextSearch = next.toString();

    let pending = this.pending;
    const baselineSearch = pending ? pending.desiredSearch : resolvedSearch;
    if (nextSearch === baselineSearch) return null;

    if (!pending) {
      pending = {
        pathname: location.pathname,
        baseSearch: normalizeSearch(location.search),
        desiredSearch: nextSearch,
        issued: new Set(),
        leftBase: false,
      };
      this.pending = pending;
    } else {
      pending.desiredSearch = nextSearch;
    }
    pending.issued.add(nextSearch);
    return nextSearch
      ? `${location.pathname}?${nextSearch}`
      : location.pathname;
  }

  clearPending(): boolean {
    if (!this.pending) return false;
    this.pending = null;
    return true;
  }
}
