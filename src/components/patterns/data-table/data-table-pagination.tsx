'use client';

import * as React from 'react';
import {
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
} from 'lucide-react';
import { getUiCopy } from '@/lib/ui/i18n';
import type { UiLocale } from '@/lib/ui/types';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Pagination } from '@/components/patterns/pagination';
import {
  DEFAULT_PAGE_SIZE,
  PAGE_SIZE_OPTIONS,
  formatTableTemplate,
  type DataTablePagination,
} from './data-table-types';

export interface DataTablePaginationBarProps {
  pagination: DataTablePagination;
  locale: UiLocale;
  pageIndex: number;
  pageSize: number;
  totalItems: number;
  pageCount: number;
  canPrevious: boolean;
  canNext: boolean;
  onPageChange: (pageIndex: number) => void;
  onPageSizeChange: (pageSize: number) => void;
  centerCursorOnMobile?: boolean;
}

export function DataTablePaginationBar({
  pagination,
  locale,
  pageIndex,
  pageSize,
  totalItems,
  pageCount,
  canPrevious,
  canNext,
  onPageChange,
  onPageSizeChange,
  centerCursorOnMobile = false,
}: DataTablePaginationBarProps) {
  const copy = getUiCopy(locale).patterns.pagination;

  if (pagination.mode === 'cursor') {
    return (
      <div className="space-y-2">
        {pagination.error ? (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-md)] border border-destructive/30 bg-destructive-subtle px-3 py-2 text-sm text-destructive-subtle-foreground"
          >
            <span>{pagination.error}</span>
            {pagination.onRetry ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={pagination.onRetry}
              >
                {copy.retry}
              </Button>
            ) : null}
          </div>
        ) : null}
        <Pagination
          mode="cursor"
          hasMore={pagination.hasMore}
          onLoadMore={pagination.onLoadMore}
          loadingMore={pagination.loadingMore}
          loadedCount={pagination.loadedCount}
          totalCount={pagination.totalCount}
          locale={locale}
          className={
            centerCursorOnMobile
              ? pagination.loadedCount !== undefined
                ? 'justify-center md:justify-between'
                : 'justify-center md:justify-end'
              : undefined
          }
        />
      </div>
    );
  }

  const safePageCount = Math.max(1, pageCount);
  const currentPage = Math.min(Math.max(1, pageIndex + 1), safePageCount);
  const safeTotal = Math.max(0, totalItems);
  const rangeFrom = safeTotal === 0 ? 0 : (currentPage - 1) * pageSize + 1;
  const rangeTo = Math.min(safeTotal, currentPage * pageSize);
  const pageSizeOptions =
    pagination.mode === 'server'
      ? (pagination.pageSizeOptions ?? PAGE_SIZE_OPTIONS)
      : (pagination.pageSizeOptions ?? PAGE_SIZE_OPTIONS);
  const canChangePageSize =
    pagination.mode === 'server' ? Boolean(pagination.onPageSizeChange) : true;

  return (
    <nav
      aria-label={copy.label}
      className="flex max-w-full min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-3 border-t border-border pt-4"
    >
      <div
        aria-live="polite"
        className="flex min-w-0 flex-wrap items-center gap-2 text-sm font-medium text-muted-foreground"
      >
        <span className="tabular-nums text-foreground">
          {formatTableTemplate(copy.pageOf, {
            page: currentPage,
            totalPages: safePageCount,
          })}
        </span>
        <span className="tabular-nums">
          ({formatTableTemplate(copy.itemsTotal, { total: safeTotal })})
        </span>
        {safeTotal > 0 ? (
          <span className="tabular-nums">
            {formatTableTemplate(copy.rangeOf, {
              from: rangeFrom,
              to: rangeTo,
              total: safeTotal,
            })}
          </span>
        ) : null}
      </div>

      <div className="flex min-w-0 flex-wrap items-center gap-2">
        {canChangePageSize ? (
          <div className="flex items-center gap-2">
            <span className="text-xs font-medium text-muted-foreground">
              {copy.pageSize}
            </span>
            <Select
              value={String(pageSize)}
              onValueChange={(value: string) =>
                onPageSizeChange(Number(value) || DEFAULT_PAGE_SIZE)
              }
            >
              <SelectTrigger
                aria-label={copy.pageSize}
                size="sm"
                className="w-[6.5rem] sm:py-1"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  {pageSizeOptions.map((option) => (
                    <SelectItem key={option} value={String(option)}>
                      {option}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          </div>
        ) : null}
        <Button
          type="button"
          variant="outline"
          className="min-h-11 px-3 sm:min-h-9"
          aria-label={copy.first}
          disabled={!canPrevious}
          onClick={() => onPageChange(0)}
        >
          <ChevronsLeft className="size-4" aria-hidden="true" />
          <span className="hidden sm:inline">{copy.first}</span>
        </Button>
        <Button
          type="button"
          variant="outline"
          className="min-h-11 px-3 sm:min-h-9"
          disabled={!canPrevious}
          onClick={() => onPageChange(currentPage - 2)}
        >
          <ChevronLeft className="size-4" aria-hidden="true" />
          <span>{copy.previous}</span>
        </Button>
        <Button
          type="button"
          variant="outline"
          className="min-h-11 px-3 sm:min-h-9"
          disabled={!canNext}
          onClick={() => onPageChange(currentPage)}
        >
          <span>{copy.next}</span>
          <ChevronRight className="size-4" aria-hidden="true" />
        </Button>
        <Button
          type="button"
          variant="outline"
          className="min-h-11 px-3 sm:min-h-9"
          aria-label={copy.last}
          disabled={!canNext}
          onClick={() => onPageChange(safePageCount - 1)}
        >
          <span className="hidden sm:inline">{copy.last}</span>
          <ChevronsRight className="size-4" aria-hidden="true" />
        </Button>
      </div>
    </nav>
  );
}
