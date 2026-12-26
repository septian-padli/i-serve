'use client';

import * as React from 'react';
import {
  ChevronDown,
  ChevronRight,
  ChevronsUpDown,
  ChevronUp,
} from 'lucide-react';
import {
  type ColumnDef,
  type ExpandedState,
  type PaginationState,
  type Row as TanStackRow,
  type RowData,
  type RowSelectionState,
  type SortingState,
  type Updater,
  type ColumnVisibilityState,
  useTable,
} from '@tanstack/react-table';
import { cn } from '@/lib/ui/cn';
import { getUiCopy } from '@/lib/ui/i18n';
import type { UiLocale } from '@/lib/ui/types';
import {
  EmptyState,
  ErrorState,
  LoadingState,
} from '@/components/ui/state-feedback';
import { Button } from '@/components/ui/button';
import {
  dataTableFeatures,
  type DataTableFeatures,
} from './data-table-features';
import {
  DEFAULT_PAGE_SIZE,
  formatTableTemplate,
  type DataTableColumn,
  type DataTableProps,
} from './data-table-types';
import { DataTablePaginationBar } from './data-table-pagination';
import { DataTableToolbar } from './data-table-toolbar';
import { useDataTablePreferences } from './use-data-table-preferences';

const ALIGN_CLASSES: Record<'left' | 'right' | 'center', string> = {
  left: 'text-left',
  right: 'text-right',
  center: 'text-center',
};

function tableUpdater<T>(updater: Updater<T>, current: T): T {
  return typeof updater === 'function'
    ? (updater as (old: T) => T)(current)
    : updater;
}

export function DataTable<T>({
  columns,
  rows,
  getRowKey,
  getRowClassName,
  caption,
  showCaption = false,
  variant = 'management',
  state = 'ready',
  refreshing = false,
  loadingState,
  emptyState,
  noResultsState,
  errorState,
  onRetry,
  mobileLayout = 'scroll',
  mobileRender,
  locale = 'en',
  className,
  sorting,
  initialSort,
  pagination,
  toolbar,
  selection,
  expansion,
  preferences,
  columnVisibility: controlledVisibility,
  onColumnVisibilityChange,
  stickyHeader = false,
  tableClassName,
}: DataTableProps<T>) {
  const copy = getUiCopy(locale as UiLocale);
  const tableCopy = copy.patterns.table;
  const captionId = React.useId();

  const serverSorting = Boolean(sorting);
  const serverPagination = pagination?.mode === 'server' ? pagination : null;
  const clientPagination = pagination?.mode === 'client' ? pagination : null;
  const serverProcessed = serverSorting || Boolean(serverPagination);

  const [clientSorting, setClientSorting] = React.useState<SortingState>(() =>
    initialSort ? [{ id: initialSort.id, desc: initialSort.desc }] : [],
  );

  const sortedColumn = sorting?.sort
    ? columns.find((column) => (column.sortKey ?? column.id) === sorting.sort)
    : undefined;
  const serverSortingState = React.useMemo<SortingState>(
    () =>
      sortedColumn
        ? [{ id: sortedColumn.id, desc: sorting?.direction === 'desc' }]
        : [],
    [sortedColumn, sorting?.direction],
  );

  const [clientPaginationState, setClientPaginationState] =
    React.useState<PaginationState>({
      pageIndex: 0,
      pageSize:
        clientPagination?.initialPageSize ??
        (pagination?.mode === 'server'
          ? pagination.pageSize
          : DEFAULT_PAGE_SIZE),
    });

  const paginationState = React.useMemo<PaginationState>(
    () =>
      serverPagination
        ? {
            pageIndex: Math.max(0, serverPagination.page - 1),
            pageSize: serverPagination.pageSize,
          }
        : clientPagination
          ? clientPaginationState
          : { pageIndex: 0, pageSize: Math.max(1, rows.length) },
    [clientPagination, clientPaginationState, rows.length, serverPagination],
  );

  const [internalVisibility, setInternalVisibility] =
    React.useState<ColumnVisibilityState>({});

  const hideableColumnIds = React.useMemo(
    () =>
      columns
        .filter((column) => column.hideable !== false)
        .map((column) => column.id),
    [columns],
  );
  const requiredColumnIds = React.useMemo(() => [], []);
  const preferenceState = useDataTablePreferences({
    tableId: preferences?.tableId ?? '',
    version: preferences?.version ?? 1,
    hideableColumnIds,
    requiredColumnIds,
  });

  const columnVisibility: ColumnVisibilityState =
    controlledVisibility ??
    (preferences ? preferenceState.columnVisibility : internalVisibility);

  const setColumnVisibility = React.useCallback(
    (next: ColumnVisibilityState) => {
      if (controlledVisibility !== undefined && onColumnVisibilityChange) {
        onColumnVisibilityChange(next);
        return;
      }
      if (preferences) {
        preferenceState.setColumnVisibility(next);
        return;
      }
      setInternalVisibility(next);
    },
    [
      controlledVisibility,
      onColumnVisibilityChange,
      preferenceState,
      preferences,
    ],
  );

  const [internalExpanded, setInternalExpanded] = React.useState<ExpandedState>(
    () =>
      expansion?.expandedIds !== undefined
        ? Object.fromEntries(expansion.expandedIds.map((id) => [id, true]))
        : expansion?.initiallyExpanded
          ? true
          : {},
  );
  const expandedState: ExpandedState =
    expansion?.expandedIds !== undefined
      ? Object.fromEntries(expansion.expandedIds.map((id) => [id, true]))
      : internalExpanded;
  const [internalSelection, setInternalSelection] =
    React.useState<RowSelectionState>(() =>
      selection?.selectedIds !== undefined
        ? Object.fromEntries(selection.selectedIds.map((id) => [id, true]))
        : {},
    );
  const rowSelectionState: RowSelectionState =
    selection?.selectedIds !== undefined
      ? Object.fromEntries(selection.selectedIds.map((id) => [id, true]))
      : internalSelection;

  const searchValue = toolbar?.search?.value ?? '';
  const clientGlobalFilter = !serverProcessed ? searchValue : '';

  const globalFilterFn = React.useMemo(
    () =>
      (
        row: TanStackRow<DataTableFeatures, RowData>,
        _columnId: string,
        filterValue: unknown,
      ): boolean => {
        const query = String(filterValue ?? '')
          .trim()
          .toLowerCase();
        if (!query) return true;
        const original = row.original as T;
        return columns.some((column) => {
          const value =
            column.filterValue?.(original) ?? column.sortValue?.(original);
          if (value === null || value === undefined) return false;
          return String(value).toLowerCase().includes(query);
        });
      },
    [columns],
  );

  const columnDefs = React.useMemo<
    ColumnDef<DataTableFeatures, RowData, unknown>[]
  >(() => {
    const defs: ColumnDef<DataTableFeatures, RowData, unknown>[] = [];
    if (selection?.enabled) {
      defs.push({
        id: '__select',
        header: '',
        enableSorting: false,
        enableHiding: false,
      });
    }
    if (expansion) {
      defs.push({
        id: '__expand',
        header: '',
        enableSorting: false,
        enableHiding: false,
      });
    }
    for (const column of columns) {
      const canSort =
        column.enableSorting ??
        (serverSorting ? Boolean(column.sortKey) : Boolean(column.sortValue));
      defs.push({
        id: column.id,
        accessorFn: (row) => {
          const original = row as T;
          if (column.sortValue) return column.sortValue(original) ?? '';
          if (column.filterValue) return column.filterValue(original) ?? '';
          return '';
        },
        header: column.header,
        enableSorting: canSort,
        enableHiding: column.hideable !== false,
        enableColumnFilter: false,
        cell: ({ row }) => column.cell(row.original as T),
      });
    }
    return defs;
  }, [columns, expansion, selection, serverSorting]);

  const onSortingChange = React.useCallback(
    (updater: Updater<SortingState>) => {
      const current = serverSorting ? serverSortingState : clientSorting;
      const next = tableUpdater(updater, current);
      if (serverSorting && sorting) {
        if (next.length === 0) {
          const fallback = sorting.defaultSort;
          sorting.onChange({
            sort: fallback?.sort,
            direction: fallback?.direction,
          });
          return;
        }
        const column = columns.find((item) => item.id === next[0]?.id);
        if (!column) return;
        sorting.onChange({
          sort: column.sortKey ?? column.id,
          direction: next[0]?.desc ? 'desc' : 'asc',
        });
        return;
      }
      setClientSorting(next);
    },
    [clientSorting, columns, serverSorting, serverSortingState, sorting],
  );

  const onPaginationChange = React.useCallback(
    (updater: Updater<PaginationState>) => {
      if (serverPagination) {
        const next = tableUpdater(updater, paginationState);
        if (next.pageSize !== serverPagination.pageSize) {
          serverPagination.onPageSizeChange?.(next.pageSize);
          return;
        }
        serverPagination.onPageChange(next.pageIndex + 1);
        return;
      }
      if (clientPagination) {
        setClientPaginationState((previous) => {
          const next = tableUpdater(updater, previous);
          const safe: PaginationState = {
            pageIndex:
              next.pageSize !== previous.pageSize
                ? 0
                : Math.max(0, next.pageIndex),
            pageSize: next.pageSize,
          };
          clientPagination.onStateChange?.({
            page: safe.pageIndex + 1,
            pageSize: safe.pageSize,
          });
          return safe;
        });
      }
    },
    [
      clientPagination,
      paginationState,
      serverPagination,
      setClientPaginationState,
    ],
  );

  const onExpandedChange = React.useCallback(
    (updater: Updater<ExpandedState>) => {
      const next = tableUpdater(updater, expandedState);
      if (expansion?.expandedIds !== undefined && expansion.onExpandedChange) {
        expansion.onExpandedChange(
          next === true
            ? rows.map((row, index) => getRowKey(row, index))
            : Object.entries(next)
                .filter(([, value]) => value)
                .map(([id]) => id),
        );
        return;
      }
      setInternalExpanded(next);
    },
    [expandedState, expansion, getRowKey, rows],
  );

  const onRowSelectionChange = React.useCallback(
    (updater: Updater<RowSelectionState>) => {
      const next = tableUpdater(updater, rowSelectionState);
      const ids = Object.entries(next)
        .filter(([, value]) => value)
        .map(([id]) => id);
      if (selection?.selectedIds !== undefined && selection.onSelectionChange) {
        selection.onSelectionChange(ids);
        return;
      }
      setInternalSelection(next);
    },
    [rowSelectionState, selection],
  );

  const table = useTable({
    features: dataTableFeatures,
    data: rows as unknown as ReadonlyArray<RowData>,
    columns: columnDefs,
    getRowId: (row, index) => getRowKey(row as unknown as T, index),
    state: {
      sorting: serverSorting ? serverSortingState : clientSorting,
      pagination: paginationState,
      columnVisibility,
      expanded: expandedState,
      rowSelection: rowSelectionState,
      globalFilter: clientGlobalFilter,
    },
    onSortingChange,
    onPaginationChange,
    onColumnVisibilityChange: (updater) => {
      setColumnVisibility(tableUpdater(updater, columnVisibility));
    },
    onExpandedChange,
    onRowSelectionChange,
    onGlobalFilterChange: () => undefined,
    enableSorting: true,
    enableSortingRemoval: true,
    manualSorting: serverSorting,
    manualFiltering: serverProcessed,
    manualPagination: !clientPagination,
    pageCount: serverPagination
      ? Math.max(
          1,
          Math.ceil(
            serverPagination.totalItems /
              Math.max(1, serverPagination.pageSize),
          ),
        )
      : undefined,
    rowCount: serverPagination?.totalItems,
    enableHiding: true,
    enableExpanding: Boolean(expansion),
    getRowCanExpand: () => Boolean(expansion),
    enableRowSelection: (row: TanStackRow<DataTableFeatures, RowData>) =>
      selection?.enabled
        ? (selection.getRowCanSelect?.(row.original as unknown as T) ?? true)
        : false,
    globalFilterFn,
    // TanStack treats every new `rows` array as new data, so its automatic
    // resets would collapse an open row and leave the page on each keystroke of
    // an inline editor. The page is reset below, on query changes only.
    autoResetExpanded: false,
    autoResetPageIndex: false,
  });

  const queryKey = JSON.stringify([
    searchValue,
    toolbar?.filters?.map((filter) => filter.value),
    clientSorting,
  ]);
  const previousQueryKey = React.useRef(queryKey);
  const lastPageIndex = clientPagination
    ? Math.max(0, table.getPageCount() - 1)
    : 0;
  React.useEffect(() => {
    if (!clientPagination) return;
    if (previousQueryKey.current !== queryKey) {
      previousQueryKey.current = queryKey;
      table.setPageIndex(0);
    } else if (
      rows.length > 0 &&
      clientPaginationState.pageIndex > lastPageIndex
    ) {
      table.setPageIndex(lastPageIndex);
    }
  }, [
    clientPagination,
    clientPaginationState.pageIndex,
    lastPageIndex,
    queryKey,
    rows.length,
    table,
  ]);

  const tableRows = table.getRowModel().rows;
  const visibleLeafColumns = table.getVisibleLeafColumns();

  const toolbarNode = toolbar ? (
    <DataTableToolbar
      toolbar={toolbar}
      locale={locale as UiLocale}
      columns={columns as readonly DataTableColumn<unknown>[]}
      columnVisibility={columnVisibility}
      onColumnVisibilityChange={(next) =>
        setColumnVisibility(next as ColumnVisibilityState)
      }
      hideColumnVisibility={columns.every(
        (column) => column.hideable === false,
      )}
      hideColumnsOnMobile={mobileLayout === 'cards'}
    />
  ) : null;

  if (state === 'loading') {
    return (
      <div className={cn('max-w-full min-w-0 space-y-3', className)}>
        {toolbarNode}
        {loadingState ?? <LoadingState label={tableCopy.loadingLabel} />}
      </div>
    );
  }

  if (state === 'error') {
    return (
      <div className={cn('max-w-full min-w-0 space-y-3', className)}>
        {toolbarNode}
        {errorState ?? (
          <ErrorState
            title={tableCopy.errorTitle}
            description={tableCopy.errorDescription}
            onRetry={onRetry}
            retryLabel={copy.actions.retry}
          />
        )}
      </div>
    );
  }

  if (state === 'empty' || rows.length === 0) {
    const hasActiveFilters = Boolean(toolbar?.hasActiveFilters);
    return (
      <div className={cn('max-w-full min-w-0 space-y-3', className)}>
        {toolbarNode}
        {hasActiveFilters && noResultsState
          ? noResultsState
          : (emptyState ?? (
              <EmptyState
                title={tableCopy.emptyTitle}
                description={tableCopy.emptyDescription}
              />
            ))}
      </div>
    );
  }

  const isCompact = variant === 'compact';
  const isEditable = variant === 'editable';
  const cellPadding = isCompact ? 'px-3 py-2.5' : 'px-4 py-3.5';
  const headerPadding = isCompact ? 'px-3 py-2' : 'px-4 py-3';
  const rowCount = clientPagination
    ? table.getFilteredRowModel().rows.length
    : serverPagination
      ? serverPagination.totalItems
      : rows.length;
  const pageCount = clientPagination
    ? Math.max(1, table.getPageCount())
    : serverPagination
      ? Math.max(
          1,
          Math.ceil(
            serverPagination.totalItems /
              Math.max(1, serverPagination.pageSize),
          ),
        )
      : 1;
  const currentPageIndex = serverPagination
    ? Math.max(0, serverPagination.page - 1)
    : clientPagination
      ? clientPaginationState.pageIndex
      : 0;
  const currentPageSize = serverPagination
    ? serverPagination.pageSize
    : clientPagination
      ? clientPaginationState.pageSize
      : rows.length;
  const canPrevious = currentPageIndex > 0;
  const canNext = currentPageIndex < pageCount - 1;

  const renderCell = (
    cell: ReturnType<
      TanStackRow<DataTableFeatures, RowData>['getVisibleCells']
    >[number],
  ) => {
    const columnId = cell.column.id;
    const row = cell.row as TanStackRow<DataTableFeatures, RowData>;
    if (columnId === '__select' && selection?.enabled) {
      return (
        <input
          type="checkbox"
          checked={row.getIsSelected()}
          disabled={!row.getCanSelect()}
          aria-label={tableCopy.selectRow}
          onChange={row.getToggleSelectedHandler()}
          className="size-4 cursor-pointer rounded border border-input accent-[var(--primary)]"
        />
      );
    }
    if (columnId === '__expand' && expansion) {
      const isExpanded = row.getIsExpanded();
      return (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="size-9 min-h-9 px-0"
          aria-expanded={isExpanded}
          aria-label={isExpanded ? tableCopy.collapseRow : tableCopy.expandRow}
          onClick={() => row.toggleExpanded()}
        >
          {isExpanded ? (
            <ChevronDown className="size-4" aria-hidden="true" />
          ) : (
            <ChevronRight className="size-4" aria-hidden="true" />
          )}
        </Button>
      );
    }
    return <table.FlexRender cell={cell} />;
  };

  return (
    <div className={cn('max-w-full min-w-0 space-y-3', className)}>
      {toolbarNode}

      {refreshing ? (
        <p role="status" aria-live="polite" className="sr-only">
          {tableCopy.refreshing}
        </p>
      ) : null}

      {mobileLayout === 'cards' ? (
        <div
          className={cn('space-y-3 md:hidden', refreshing && 'opacity-70')}
          aria-busy={refreshing || undefined}
        >
          {tableRows.map((row) => {
            const original = row.original as unknown as T;
            const key = row.id;
            if (mobileRender) {
              return (
                <React.Fragment key={key}>
                  {mobileRender(original)}
                </React.Fragment>
              );
            }
            return (
              <div
                key={key}
                className="rounded-[var(--radius-card)] border border-border bg-card p-4 shadow-[var(--shadow-surface)]"
              >
                <dl className="space-y-3 text-sm">
                  {columns
                    .filter((column) => !column.hideOnMobileCard)
                    .map((column) => (
                      <div
                        key={column.id}
                        className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-border/60 pb-2.5 last:border-b-0 last:pb-0"
                      >
                        <dt className="text-sm leading-snug font-medium text-muted-foreground">
                          {column.header}
                        </dt>
                        <dd className="min-w-0 text-right leading-snug font-medium break-words text-foreground">
                          {column.cell(original)}
                        </dd>
                      </div>
                    ))}
                </dl>
              </div>
            );
          })}
        </div>
      ) : null}

      <div
        tabIndex={0}
        role="region"
        aria-labelledby={captionId}
        aria-busy={refreshing || undefined}
        className={cn(
          'w-full max-w-full min-w-0 overflow-x-auto overscroll-x-contain rounded-[var(--radius-card)] border border-border bg-card',
          'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
          mobileLayout === 'cards' && 'hidden md:block',
          refreshing && 'opacity-70',
        )}
      >
        <table
          className={cn(
            'w-full min-w-[36rem] border-collapse text-left text-sm',
            tableClassName,
          )}
        >
          <caption
            id={captionId}
            className={
              showCaption
                ? 'border-b border-border bg-muted/40 px-4 py-3 text-left text-sm font-semibold text-foreground'
                : 'sr-only'
            }
          >
            {caption}
          </caption>
          <thead
            className={cn(
              stickyHeader &&
                'sticky top-0 z-10 bg-card shadow-[0_1px_0_0_var(--border)]',
            )}
          >
            {table.getHeaderGroups().map((headerGroup) => (
              <tr
                key={headerGroup.id}
                className="border-b border-border bg-muted/60 text-sm font-semibold text-muted-foreground"
              >
                {headerGroup.headers.map((header) => {
                  const columnId = header.column.id;
                  const column = columns.find((item) => item.id === columnId);
                  if (columnId === '__select' && selection?.enabled) {
                    return (
                      <th
                        key={header.id}
                        scope="col"
                        className={cn(headerPadding, 'w-10')}
                      >
                        <input
                          type="checkbox"
                          checked={table.getIsAllPageRowsSelected()}
                          ref={(element) => {
                            if (element) {
                              element.indeterminate =
                                table.getIsSomePageRowsSelected() &&
                                !table.getIsAllPageRowsSelected();
                            }
                          }}
                          aria-label={tableCopy.selectAllRows}
                          onChange={table.getToggleAllPageRowsSelectedHandler()}
                          className="size-4 cursor-pointer rounded border border-input accent-[var(--primary)]"
                        />
                      </th>
                    );
                  }
                  if (columnId === '__expand' && expansion) {
                    return (
                      <th
                        key={header.id}
                        scope="col"
                        className={cn(headerPadding, 'w-10')}
                      >
                        <span className="sr-only">{tableCopy.expandRow}</span>
                      </th>
                    );
                  }
                  const canSort = header.column.getCanSort();
                  const sortState = header.column.getIsSorted();
                  const ariaSort =
                    sortState === 'asc'
                      ? 'ascending'
                      : sortState === 'desc'
                        ? 'descending'
                        : undefined;
                  const align = column?.align ?? 'left';
                  return (
                    <th
                      key={header.id}
                      scope="col"
                      aria-sort={ariaSort}
                      className={cn(
                        headerPadding,
                        'leading-5 whitespace-nowrap',
                        ALIGN_CLASSES[align],
                        align === 'right' && 'tabular-nums',
                        column?.headerClassName,
                      )}
                    >
                      {header.isPlaceholder ? null : canSort ? (
                        <button
                          type="button"
                          className={cn(
                            'inline-flex min-h-9 items-center gap-1.5 rounded-sm text-left font-semibold text-muted-foreground underline-offset-4 hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
                            align === 'right' && 'justify-end',
                          )}
                          aria-label={
                            sortState === 'asc'
                              ? formatTableTemplate(tableCopy.sortedAscending, {
                                  column: column?.header ?? '',
                                })
                              : sortState === 'desc'
                                ? formatTableTemplate(
                                    tableCopy.sortedDescending,
                                    { column: column?.header ?? '' },
                                  )
                                : formatTableTemplate(tableCopy.sortAscending, {
                                    column: column?.header ?? '',
                                  })
                          }
                          onClick={header.column.getToggleSortingHandler()}
                        >
                          <table.FlexRender header={header} />
                          {sortState === 'asc' ? (
                            <ChevronUp
                              className="size-3.5"
                              aria-hidden="true"
                            />
                          ) : sortState === 'desc' ? (
                            <ChevronDown
                              className="size-3.5"
                              aria-hidden="true"
                            />
                          ) : (
                            <ChevronsUpDown
                              className="size-3.5 opacity-60"
                              aria-hidden="true"
                            />
                          )}
                        </button>
                      ) : (
                        <table.FlexRender header={header} />
                      )}
                    </th>
                  );
                })}
              </tr>
            ))}
          </thead>
          <tbody className="divide-y divide-border">
            {tableRows.map((row) => {
              const original = row.original as unknown as T;
              const isExpanded = expansion ? row.getIsExpanded() : false;
              return (
                <React.Fragment key={row.id}>
                  <tr
                    data-row-id={row.id}
                    className={cn(
                      'transition-colors hover:bg-muted/30 focus-within:bg-muted/30',
                      isEditable && 'align-top',
                      row.getIsSelected() && 'bg-primary-subtle/40',
                      getRowClassName?.(original, row.index),
                    )}
                  >
                    {row.getVisibleCells().map((cell) => {
                      const columnId = cell.column.id;
                      if (columnId === '__select' || columnId === '__expand') {
                        return (
                          <td
                            key={cell.id}
                            className={cn(cellPadding, 'align-middle')}
                          >
                            {renderCell(cell)}
                          </td>
                        );
                      }
                      const column = columns.find(
                        (item) => item.id === columnId,
                      );
                      const CellTag = column?.isRowHeader ? 'th' : 'td';
                      const align = column?.align ?? 'left';
                      return (
                        <CellTag
                          key={cell.id}
                          scope={column?.isRowHeader ? 'row' : undefined}
                          className={cn(
                            cellPadding,
                            'align-middle break-words text-foreground',
                            column?.isRowHeader && 'font-medium',
                            align === 'right' && 'tabular-nums',
                            ALIGN_CLASSES[align],
                            column?.cellClassName,
                          )}
                        >
                          {renderCell(cell)}
                        </CellTag>
                      );
                    })}
                  </tr>
                  {isExpanded && expansion ? (
                    <tr data-expanded-for={row.id} className="bg-muted/20">
                      <td
                        colSpan={visibleLeafColumns.length}
                        className="px-3 py-4 sm:px-4"
                      >
                        {expansion.renderExpandedRow(original)}
                      </td>
                    </tr>
                  ) : null}
                </React.Fragment>
              );
            })}
          </tbody>
        </table>
      </div>

      {pagination ? (
        <DataTablePaginationBar
          pagination={pagination}
          locale={locale as UiLocale}
          centerCursorOnMobile={mobileLayout === 'cards'}
          pageIndex={currentPageIndex}
          pageSize={currentPageSize}
          totalItems={rowCount}
          pageCount={pageCount}
          canPrevious={canPrevious}
          canNext={canNext}
          onPageChange={(nextIndex) => {
            if (serverPagination) {
              serverPagination.onPageChange(nextIndex + 1);
            } else if (clientPagination) {
              setClientPaginationState((previous) => ({
                ...previous,
                pageIndex: nextIndex,
              }));
            }
          }}
          onPageSizeChange={(nextSize) => {
            if (serverPagination) {
              serverPagination.onPageSizeChange?.(nextSize);
            } else if (clientPagination) {
              setClientPaginationState({
                pageIndex: 0,
                pageSize: nextSize,
              });
            }
          }}
        />
      ) : null}
    </div>
  );
}
