export interface LookupOption {
  readonly value: string;
  readonly label: string;
}

export interface LookupPageResult {
  readonly items: readonly LookupOption[];
  readonly hasMore: boolean;
}
export interface LookupPaginationState {
  readonly scopeKey: string;
  readonly searchKey: string | undefined;
  readonly page: number;
  readonly items: LookupOption[];
  readonly hasMore: boolean;
  readonly appliedResult: LookupPageResult | null;
}
export function createLookupPaginationState(
  scopeKey: string,
  searchKey: string | undefined,
): LookupPaginationState {
  return {
    scopeKey,
    searchKey,
    page: 1,
    items: [],
    hasMore: false,
    appliedResult: null,
  };
}
export function lookupStateForScope(
  state: LookupPaginationState,
  scopeKey: string,
  searchKey: string | undefined,
): LookupPaginationState {
  return state.scopeKey === scopeKey && state.searchKey === searchKey
    ? state
    : createLookupPaginationState(scopeKey, searchKey);
}
export function applyLookupPage(
  state: LookupPaginationState,
  scopeKey: string,
  searchKey: string | undefined,
  result: LookupPageResult,
): LookupPaginationState {
  const base = lookupStateForScope(state, scopeKey, searchKey);
  return {
    ...base,
    items: mergeLookupOptions(base.page === 1 ? [] : base.items, result.items),
    hasMore: result.hasMore,
    appliedResult: result,
  };
}
export function nextLookupPage(
  state: LookupPaginationState,
  scopeKey: string,
  searchKey: string | undefined,
): LookupPaginationState {
  const base = lookupStateForScope(state, scopeKey, searchKey);
  return { ...base, page: base.page + 1 };
}

/** Empty searches use the base key; literal terms such as "first-page" stay distinct. */
export function lookupSearchKey(search: string): string | undefined {
  const trimmed = search.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

export function mergeLookupOptions(
  existing: readonly LookupOption[],
  incoming: readonly LookupOption[],
): LookupOption[] {
  const indexByValue = new Map(
    existing.map((option, index) => [option.value, index]),
  );
  const merged = [...existing];
  for (const option of incoming) {
    const index = indexByValue.get(option.value);
    if (index === undefined) {
      indexByValue.set(option.value, merged.length);
      merged.push(option);
    } else {
      merged[index] = option;
    }
  }
  return merged;
}

export function lookupHasMore(pagination: {
  readonly page: number;
  readonly pageSize: number;
  readonly total: string;
}): boolean {
  const fetched = pagination.page * pagination.pageSize;
  const total = Number(pagination.total);
  if (!Number.isSafeInteger(total) || total < 0) return false;
  return fetched < total;
}
