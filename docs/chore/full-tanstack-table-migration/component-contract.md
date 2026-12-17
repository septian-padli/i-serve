# Component Contract — Shared TanStack DataTable V9

## Version and feature tree
- Package: `@tanstack/react-table@9.3.1`.
- Features are declared once in `src/components/patterns/data-table/data-table-features.ts` via `tableFeatures(...)`: `rowSortingFeature`, `columnFilteringFeature`, `globalFilteringFeature`, `columnVisibilityFeature`, `rowPaginationFeature`, `rowExpandingFeature`, `rowSelectionFeature`, plus explicit row models (`sortedRowModel`, `filteredRowModel`, `paginatedRowModel`, `expandedRowModel`) and registered `includesString` filter / `alphanumeric` and `text` sort functions.
- Every table uses `useTable` from V9. No V8 API or legacy table engine remains.

## Column definition
`DataTableColumn<T>` owns presentation and capability metadata:
- `id`, `header`, `cell(row)`, `align`, `isRowHeader`, `hideOnMobileCard`, `headerClassName`, `cellClassName`.
- `enableSorting`, `sortKey` (server backend field), `sortValue(row)` (client sort), `filterValue(row)` (client search), `hideable`.
- Server tables must set `sortKey` for sortable columns; actions are never sortable.
- Row identity is always supplied by `getRowKey(row, index)` and forwarded to V9 `getRowId`.

## Processing modes
1. **Server** — `sorting` prop with `defaultSort` and `onChange`, `pagination.mode = 'server'`. The table enables `manualSorting`, `manualFiltering`, `manualPagination`, forwards 1-based page state to the one-based API through the central conversion in the component, and resets page state in the URL hook when search, filters, sorting or page size change.
2. **Client** — complete dataset loaded first (full question/vocab banks, all unit scenarios, bounded dashboard summaries). V9 sorting, global search, pagination, expansion and visibility run locally. Client pagination options are 10/25/50/100 with automatic reset on filtered/sorted data.
3. **Cursor** — Student History passes `pagination.mode = 'cursor'` with `hasMore`, `onLoadMore`, `loadingMore`, `loadedCount`, error and retry. No total-page or last-page UI is fabricated. Cursor tokens stay out of URL state; changing search/filter scope reloads first page with a new cursor scope.

## State architecture
- Controlled state slices: `sorting`, `pagination`, `columnVisibility`, `expanded`, `rowSelection`, `globalFilter` (client search).
- URL state: `useDataTableUrlState({ namespace, allowedSorts, defaultSort, filterDefaults, debounceMs })` stores search, filters, sort, direction, page and pageSize. Unrelated query parameters (including `locale`) are preserved. Invalid values normalize to defaults. Search input is debounced before URL writes. Multiple tables on one page use separate namespaces (`users_*`, `invitations_*`).
- Column preferences: `useDataTablePreferences({ tableId, version, hideableColumnIds, requiredColumnIds })` stores only hidden column IDs in `iserve:table-prefs:<tableId>`. Invalid JSON, stale versions, removed columns, required columns and unavailable storage recover to all-visible defaults. No row data is stored. Load is deferred after mount for hydration consistency.
- Editable draft state remains in domain component state keyed by `questionKey` / `referenceKey`, not in table row objects. Sorting, filtering, searching, pagination, collapsing and layout changes never discard drafts. Canonical order is untouched by visual sorting; position edits remain explicit domain data.
- Stale response protection uses request cancellation flags in consumer effects; mutations preserve existing ETag/`If-Match`, confirmation and dirty-state rules.

## Variants
- **management**: full toolbar, pagination, mobile cards or scroll, column visibility.
- **compact**: reduced cell padding for bounded dashboard summaries; toolbar and pagination omitted unless supplied; sorting applies only to the loaded summary.
- **editable**: compact authoring rows, expandable row editors, client pagination, draft indicators and row actions.

## Rendering and accessibility
- Semantic `<table>`/`<caption>`/`<thead>`/`<tbody>`, `scope="col"` / `scope="row"`, `aria-sort` on sorted headers, accessible sort labels, focus-visible scroll region, localized labels in EN/ID, screen-reader status for refresh and empty/error states.
- Column visibility menu only lists hideable columns; required/action columns are protected with `hideable: false`.
- Row selection is disabled by default and enabled only through an explicit `selection` prop; no bulk administrative operation was introduced.
- Expansion uses `row.toggleExpanded()` and accessible expand/collapse labels; expanded content renders directly after its row and is keyed by stable row ID.
- Mobile cards use `mobileRender`; editable banks and dashboard unit summary use horizontal scrolling where card layout would lose relationships.

## Consumer example
```tsx
import {
  DataTable,
  useDataTableUrlState,
  type DataTableColumn,
} from '@/components/patterns';

const url = useDataTableUrlState({
  namespace: 'users',
  allowedSorts: ['createdAt', 'name', 'email', 'status'],
  defaultSort: { sort: 'createdAt', direction: 'desc' },
  filterDefaults: { role: 'all', status: 'all' },
});

const columns: DataTableColumn<Profile>[] = [
  {
    id: 'name',
    header: 'Name',
    isRowHeader: true,
    enableSorting: true,
    sortKey: 'name',
    cell: (row) => row.name,
  },
  {
    id: 'action',
    header: 'Actions',
    align: 'right',
    hideable: false,
    cell: (row) => <RowActions row={row} />,
  },
];

<DataTable
  columns={columns}
  rows={items}
  getRowKey={(row) => row.slug}
  caption="Users"
  state={viewState}
  locale={locale}
  preferences={{ tableId: 'lecturer-users' }}
  sorting={{
    sort: url.sorting.sort,
    direction: url.sorting.direction,
    defaultSort: { sort: 'createdAt', direction: 'desc' },
    onChange: url.setSorting,
  }}
  pagination={{
    mode: 'server',
    page: url.page,
    pageSize: url.pageSize,
    totalItems,
    onPageChange: url.setPage,
    onPageSizeChange: url.setPageSize,
  }}
  toolbar={{
    search: {
      value: url.searchInput,
      onChange: url.setSearchInput,
      placeholder: 'Search users...',
    },
    filters: [
      {
        id: 'role',
        label: 'Role',
        value: url.filters.role ?? 'all',
        options: [
          { value: 'all', label: 'All roles' },
          { value: 'student', label: 'Student' },
          { value: 'lecturer', label: 'Lecturer' },
        ],
        onChange: (value) => url.setFilter('role', value),
      },
    ],
    hasActiveFilters: url.hasActiveFilters,
    onReset: url.reset,
  }}
/>;
```
