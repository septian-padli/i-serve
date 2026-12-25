/**
 * Canonical student catalog query context shared by the list/card endpoint,
 * the fresh access validation path and the typed client. Keeping one parser
 * guarantees the collection revision is computed for exactly the page,
 * search, sort and direction the callers requested.
 */
export type CatalogSort = 'title' | 'slug';
export type CatalogDirection = 'asc' | 'desc';

export interface StudentCatalogQuery {
  readonly page: number;
  readonly pageSize: number;
  readonly sort: CatalogSort;
  readonly direction: CatalogDirection;
  readonly search: string;
}

export const DEFAULT_STUDENT_CATALOG_QUERY: StudentCatalogQuery = {
  page: 1,
  pageSize: 20,
  sort: 'title',
  direction: 'asc',
  search: '',
};

export function normalizeCatalogSearch(search: string): string {
  return search.trim().toLowerCase();
}

export function normalizeStudentCatalogQuery(
  input: Partial<StudentCatalogQuery>,
): StudentCatalogQuery {
  return {
    page: input.page ?? DEFAULT_STUDENT_CATALOG_QUERY.page,
    pageSize: input.pageSize ?? DEFAULT_STUDENT_CATALOG_QUERY.pageSize,
    sort: input.sort ?? DEFAULT_STUDENT_CATALOG_QUERY.sort,
    direction: input.direction ?? DEFAULT_STUDENT_CATALOG_QUERY.direction,
    search: normalizeCatalogSearch(input.search ?? ''),
  };
}

export type CatalogQueryParseResult =
  { ok: true; query: StudentCatalogQuery } | { ok: false; detail: string };

export function parseStudentCatalogQuery(
  searchParams: URLSearchParams,
): CatalogQueryParseResult {
  const rawPage = searchParams.get('page');
  let page = 1;
  if (rawPage !== null) {
    if (!/^[1-9][0-9]*$/.test(rawPage)) {
      return {
        ok: false,
        detail: 'page query parameter must be an integer >= 1',
      };
    }
    page = Number(rawPage);
  }
  const rawPageSize = searchParams.get('pageSize');
  let pageSize = 20;
  if (rawPageSize !== null) {
    if (!/^[1-9][0-9]*$/.test(rawPageSize)) {
      return {
        ok: false,
        detail: 'pageSize query parameter must be an integer between 1 and 100',
      };
    }
    pageSize = Number(rawPageSize);
    if (pageSize < 1 || pageSize > 100) {
      return {
        ok: false,
        detail: 'pageSize query parameter must be between 1 and 100',
      };
    }
  }
  const rawSort = searchParams.get('sort') ?? 'title';
  if (rawSort !== 'title' && rawSort !== 'slug') {
    return { ok: false, detail: 'sort must be one of: title, slug' };
  }
  const rawDirection = searchParams.get('direction') ?? 'asc';
  if (rawDirection !== 'asc' && rawDirection !== 'desc') {
    return { ok: false, detail: 'direction must be asc or desc' };
  }
  return {
    ok: true,
    query: {
      page,
      pageSize,
      sort: rawSort,
      direction: rawDirection,
      search: normalizeCatalogSearch(searchParams.get('search') ?? ''),
    },
  };
}

export function serializeStudentCatalogQuery(
  query: StudentCatalogQuery,
): string {
  const canonical = normalizeStudentCatalogQuery(query);
  const params = new URLSearchParams();
  params.set('page', String(canonical.page));
  params.set('pageSize', String(canonical.pageSize));
  params.set('sort', canonical.sort);
  params.set('direction', canonical.direction);
  params.set('search', canonical.search);
  return params.toString();
}

export function catalogQueryContextKey(query: StudentCatalogQuery): string {
  return serializeStudentCatalogQuery(query);
}

export function parseCatalogQueryParam(
  raw: string | null,
): CatalogQueryParseResult | { ok: true; query: null } {
  if (raw === null) return { ok: true, query: null };
  if (raw.length > 2048) {
    return { ok: false, detail: 'catalog exceeds 2048 characters' };
  }
  return parseStudentCatalogQuery(new URLSearchParams(raw));
}

export function catalogContextsEqual(
  left: StudentCatalogQuery,
  right: StudentCatalogQuery,
): boolean {
  return catalogQueryContextKey(left) === catalogQueryContextKey(right);
}
