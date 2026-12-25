'use client';

import * as React from 'react';
import { Check, Columns3 } from 'lucide-react';
import { cn } from '@/lib/ui/cn';
import { getUiCopy } from '@/lib/ui/i18n';
import type { UiLocale } from '@/lib/ui/types';
import { FilterBar } from '@/components/patterns/filter-bar';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import type { DataTableColumn, DataTableToolbar } from './data-table-types';

export interface DataTableColumnVisibilityProps {
  locale: UiLocale;
  columns: readonly DataTableColumn<unknown>[];
  columnVisibility: Record<string, boolean>;
  onColumnVisibilityChange: (next: Record<string, boolean>) => void;
}
export function DataTableColumnVisibility({
  locale,
  columns,
  columnVisibility,
  onColumnVisibilityChange,
}: DataTableColumnVisibilityProps) {
  const copy = getUiCopy(locale).patterns.table;
  const hideableColumns = columns.filter((column) => column.hideable !== false);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="w-11 px-0 sm:w-auto sm:px-3"
          aria-label={copy.columns}
          title={copy.columns}
        >
          <Columns3 className="size-4" aria-hidden="true" />
          <span className="hidden sm:inline">{copy.columns}</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-52">
        <DropdownMenuLabel>{copy.columns}</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {hideableColumns.map((column) => {
          const visible = columnVisibility[column.id] !== false;
          return (
            <DropdownMenuItem
              key={column.id}
              onSelect={(event) => {
                event.preventDefault();
                onColumnVisibilityChange({
                  ...columnVisibility,
                  [column.id]: !visible,
                });
              }}
              aria-checked={visible}
              role="menuitemcheckbox"
            >
              <span
                className={cn(
                  'flex size-4 items-center justify-center rounded-sm border border-border',
                  visible && 'bg-primary text-primary-foreground',
                )}
                aria-hidden="true"
              >
                {visible ? <Check className="size-3" /> : null}
              </span>
              <span>{column.header}</span>
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
export interface DataTableToolbarProps {
  toolbar: DataTableToolbar;
  locale: UiLocale;
  columns: readonly DataTableColumn<unknown>[];
  columnVisibility: Record<string, boolean>;
  onColumnVisibilityChange: (next: Record<string, boolean>) => void;
  hideColumnVisibility?: boolean;
  hideColumnsOnMobile?: boolean;
}

export function DataTableToolbar({
  toolbar,
  locale,
  columns,
  columnVisibility,
  onColumnVisibilityChange,
  hideColumnVisibility = false,
  hideColumnsOnMobile = false,
}: DataTableToolbarProps) {
  const search = toolbar.search;
  const externalSearch = search?.value ?? '';
  const [searchDraftState, setSearchDraftState] = React.useState<{
    source: string;
    value: string;
  } | null>(null);
  const searchDraft =
    searchDraftState?.source === externalSearch
      ? searchDraftState.value
      : externalSearch;
  const searchTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(
    null,
  );
  React.useEffect(() => {
    const discardDraft = () => {
      clearTimeout(searchTimerRef.current ?? undefined);
      setSearchDraftState(null);
    };
    window.addEventListener('popstate', discardDraft);
    return () => {
      window.removeEventListener('popstate', discardDraft);
      clearTimeout(searchTimerRef.current ?? undefined);
    };
  }, []);
  const handleSearchChange = React.useCallback(
    (next: string) => {
      setSearchDraftState({ source: externalSearch, value: next });
      clearTimeout(searchTimerRef.current ?? undefined);
      if (!search) return;
      if (!next.trim()) {
        search.onChange('');
        return;
      }
      searchTimerRef.current = setTimeout(
        () => search.onChange(next),
        search.debounceMs ?? 250,
      );
    },
    [externalSearch, search],
  );

  const viewOptions = hideColumnVisibility ? null : (
    <div className={hideColumnsOnMobile ? 'hidden md:block' : undefined}>
      <DataTableColumnVisibility
        locale={locale}
        columns={columns}
        columnVisibility={columnVisibility}
        onColumnVisibilityChange={onColumnVisibilityChange}
      />
    </div>
  );

  const actionsNode =
    viewOptions || toolbar.actions ? (
      <>
        {toolbar.actions}
        {viewOptions}
      </>
    ) : undefined;

  return (
    <FilterBar
      locale={locale}
      variant={toolbar.variant}
      mobileCollapsible={toolbar.mobileCollapsible}
      className={toolbar.className}
      search={
        search
          ? {
              value: searchDraft,
              onChange: handleSearchChange,
              label: search.label,
              placeholder: search.placeholder,
            }
          : undefined
      }
      filters={toolbar.filters}
      extraFilters={toolbar.extraFilters}
      helperText={toolbar.helperText}
      onReset={toolbar.onReset}
      resetLabel={toolbar.resetLabel}
      hasActiveFilters={toolbar.hasActiveFilters}
      actions={actionsNode}
    />
  );
}
