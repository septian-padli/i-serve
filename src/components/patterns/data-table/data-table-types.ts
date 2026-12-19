import * as React from 'react';

export type DataTableVariant = 'management' | 'compact' | 'editable';

export interface DataTableColumn<T> {
  id: string;
  header: string;
  cell: (row: T) => React.ReactNode;
  align?: 'left' | 'right' | 'center';
  isRowHeader?: boolean;
  hideOnMobileCard?: boolean;
  headerClassName?: string;
  cellClassName?: string;
  /** Enable sorting for this column. Server tables also need `sortKey`. */
  enableSorting?: boolean;
  /** Backend sort field for server-processed tables. */
  sortKey?: string;
  /** Client-side sort value. Required for client sorting without `sortKey`. */
  sortValue?: (row: T) => string | number | null | undefined;
  /** Client-side search value. Falls back to `sortValue` when omitted. */
  filterValue?: (row: T) => string | number | null | undefined;
  /** Prevent hiding essential columns from the visibility menu. */
  hideable?: boolean;
}

export interface DataTableSorting {
  sort?: string;
  direction?: 'asc' | 'desc';
  defaultSort?: { sort: string; direction: 'asc' | 'desc' };
  onChange: (next: { sort?: string; direction?: 'asc' | 'desc' }) => void;
}

export interface DataTableServerPagination {
  mode: 'server';
  page: number;
  pageSize: number;
  totalItems: number;
  onPageChange: (page: number) => void;
  onPageSizeChange?: (pageSize: number) => void;
  pageSizeOptions?: readonly number[];
}

export interface DataTableClientPagination {
  mode: 'client';
  initialPageSize?: number;
  pageSizeOptions?: readonly number[];
  onStateChange?: (state: { page: number; pageSize: number }) => void;
}

export interface DataTableCursorPagination {
  mode: 'cursor';
  hasMore: boolean;
  onLoadMore: () => void;
  loadingMore?: boolean;
  loadedCount?: number;
  totalCount?: number;
  error?: string | null;
  onRetry?: () => void;
}

export type DataTablePagination =
  | DataTableServerPagination
  | DataTableClientPagination
  | DataTableCursorPagination;

export interface DataTableToolbar {
  search?: {
    value: string;
    onChange: (value: string) => void;
    label?: string;
    placeholder?: string;
    debounceMs?: number;
  };
  filters?: readonly {
    id: string;
    label: string;
    value: string;
    options: readonly { value: string; label: string }[];
    onChange: (value: string) => void;
  }[];
  onReset?: () => void;
  resetLabel?: string;
  hasActiveFilters?: boolean;
  extraFilters?: React.ReactNode;
  helperText?: React.ReactNode;
  actions?: React.ReactNode;
  variant?: 'default' | 'embedded';
  mobileCollapsible?: boolean;
  className?: string;
}

export interface DataTableSelection<T> {
  enabled: boolean;
  selectedIds?: readonly string[];
  onSelectionChange?: (ids: string[]) => void;
  getRowId: (row: T) => string;
  getRowCanSelect?: (row: T) => boolean;
}

export interface DataTableExpansion<T> {
  renderExpandedRow: (row: T) => React.ReactNode;
  /** Start with every visible row expanded. */
  initiallyExpanded?: boolean;
  expandedIds?: readonly string[];
  onExpandedChange?: (ids: string[]) => void;
}

export interface DataTablePreferences {
  /** Stable per-table identifier used to persist column visibility locally. */
  tableId: string;
  version?: number;
}

export interface DataTableProps<T> {
  columns: readonly DataTableColumn<T>[];
  rows: readonly T[];
  getRowKey: (row: T, index: number) => string;
  getRowClassName?: (row: T, index: number) => string | undefined;
  caption: string;
  showCaption?: boolean;
  variant?: DataTableVariant;
  state?: 'ready' | 'loading' | 'empty' | 'error';
  refreshing?: boolean;
  loadingState?: React.ReactNode;
  emptyState?: React.ReactNode;
  noResultsState?: React.ReactNode;
  errorState?: React.ReactNode;
  onRetry?: () => void;
  mobileLayout?: 'scroll' | 'cards';
  mobileRender?: (row: T) => React.ReactNode;
  locale?: 'en' | 'id';
  className?: string;
  sorting?: DataTableSorting;
  initialSort?: { id: string; desc: boolean };
  pagination?: DataTablePagination;
  toolbar?: DataTableToolbar;
  selection?: DataTableSelection<T>;
  expansion?: DataTableExpansion<T>;
  preferences?: DataTablePreferences;
  columnVisibility?: Record<string, boolean>;
  onColumnVisibilityChange?: (visibility: Record<string, boolean>) => void;
  stickyHeader?: boolean;
  tableClassName?: string;
}

export const DEFAULT_PAGE_SIZE = 10;
export const PAGE_SIZE_OPTIONS = [10, 25, 50, 100] as const;

export function formatTableTemplate(
  template: string,
  values: Record<string, string | number>,
): string {
  return Object.entries(values).reduce(
    (result, [key, value]) => result.replace(`{${key}}`, String(value)),
    template,
  );
}
