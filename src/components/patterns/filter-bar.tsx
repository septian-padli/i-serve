'use client';

import * as React from 'react';
import { RotateCcw, Search } from 'lucide-react';
import { cn } from '@/lib/ui/cn';
import { getUiCopy } from '@/lib/ui/i18n';
import type { UiLocale } from '@/lib/ui/types';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

export interface FilterOption {
  value: string;
  label: string;
}

export interface FilterSelectConfig {
  id: string;
  label: string;
  value: string;
  options: readonly FilterOption[];
  onChange: (value: string) => void;
}

export interface FilterSearchConfig {
  value: string;
  onChange: (value: string) => void;
  label?: string;
  placeholder?: string;
}

export interface FilterBarProps {
  search?: FilterSearchConfig;
  filters?: readonly FilterSelectConfig[];
  extraFilters?: React.ReactNode;
  helperText?: React.ReactNode;
  onReset?: () => void;
  resetLabel?: string;
  hasActiveFilters?: boolean;
  actions?: React.ReactNode;
  variant?: 'default' | 'embedded';
  locale?: UiLocale;
  className?: string;
}

/**
 * Accessible search, select-filter, and reset bar for catalogs, history, and tables.
 */
export function FilterBar({
  search,
  filters = [],
  extraFilters,
  helperText,
  onReset,
  resetLabel,
  hasActiveFilters,
  actions,
  variant = 'default',
  locale = 'en',
  className,
}: FilterBarProps) {
  const copy = getUiCopy(locale).patterns.filterBar;
  const idPrefix = React.useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const searchId = `${idPrefix}-search`;
  const isStructuredGrid = filters.length > 3 || Boolean(extraFilters);
  const singleRowFromSm = !isStructuredGrid && filters.length <= 1;

  const showReset =
    Boolean(onReset) &&
    (hasActiveFilters ??
      Boolean(
        (search && search.value.trim().length > 0) ||
        filters.some((filter) => filter.value !== '' && filter.value !== 'all'),
      ));

  const renderFilterControl = (filter: FilterSelectConfig) => {
    const selectId = `${idPrefix}-filter-${filter.id}`;
    const selectedOption = filter.options.find(
      (option) => option.value === filter.value,
    );
    return (
      <div
        key={filter.id}
        className={cn(
          'min-w-0',
          singleRowFromSm
            ? 'sm:w-48'
            : isStructuredGrid
              ? undefined
              : 'lg:min-w-44',
        )}
      >
        <Label
          htmlFor={selectId}
          className="mb-1.5 block text-sm leading-5 font-medium"
        >
          {filter.label}
        </Label>
        <Select value={filter.value} onValueChange={filter.onChange}>
          <SelectTrigger id={selectId} size="sm" className="sm:py-1">
            <SelectValue>{selectedOption?.label}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              {filter.options.map((option) => (
                <SelectItem
                  key={option.value}
                  value={option.value}
                  className="min-h-11 sm:min-h-11"
                >
                  {option.label}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
      </div>
    );
  };

  const searchField = search ? (
    <div
      className={cn(
        'min-w-0',
        isStructuredGrid
          ? 'flex-1 basis-52'
          : singleRowFromSm
            ? 'sm:min-w-52 sm:flex-1'
            : 'sm:col-span-2 lg:min-w-60 lg:flex-1',
      )}
    >
      <Label
        htmlFor={searchId}
        className="mb-1.5 block text-sm leading-5 font-medium"
      >
        {search.label ?? copy.searchLabel}
      </Label>
      <div className="relative flex items-center">
        <Search
          className="pointer-events-none absolute left-3 size-4 text-muted-foreground"
          aria-hidden="true"
        />
        <Input
          id={searchId}
          type="search"
          value={search.value}
          onChange={(event) => search.onChange(event.target.value)}
          placeholder={search.placeholder ?? copy.searchPlaceholder}
          className="pl-9 sm:min-h-9 sm:py-1"
        />
      </div>
    </div>
  ) : null;

  if (isStructuredGrid) {
    return (
      <div
        className={cn(
          'flex max-w-full min-w-0 flex-col gap-3.5',
          variant === 'embedded'
            ? 'border-b border-border pb-4'
            : 'rounded-[var(--radius-card)] border border-border bg-card p-4',
          className,
        )}
      >
        {searchField || showReset || actions ? (
          <div className="flex flex-wrap items-end gap-3 sm:flex-nowrap">
            {searchField}
            {showReset && onReset ? (
              <div
                className={cn(
                  'order-last flex w-full min-w-0 items-end sm:order-none sm:w-auto sm:shrink-0',
                  !searchField && 'sm:ml-auto',
                )}
              >
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="w-full sm:w-auto"
                  onClick={onReset}
                >
                  <RotateCcw className="size-4" aria-hidden="true" />
                  <span>{resetLabel ?? copy.reset}</span>
                </Button>
              </div>
            ) : null}
            {actions ? (
              <div
                className={cn(
                  'flex shrink-0 items-end gap-2',
                  !searchField && !(showReset && onReset) && 'ml-auto',
                )}
              >
                {actions}
              </div>
            ) : null}
          </div>
        ) : null}

        <div className="border-t border-border/60 pt-3.5">
          <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {filters.map(renderFilterControl)}
            {extraFilters}
          </div>
          {helperText ? (
            <div className="pt-2.5 text-xs leading-relaxed text-muted-foreground">
              {helperText}
            </div>
          ) : null}
        </div>
      </div>
    );
  }

  return (
    <div
      className={cn(
        'flex max-w-full min-w-0 flex-col gap-3',
        variant === 'embedded'
          ? 'border-b border-border pb-4'
          : 'rounded-[var(--radius-card)] border border-border bg-card p-4',
        className,
      )}
    >
      <div
        className={cn(
          singleRowFromSm
            ? 'flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end'
            : 'grid grid-cols-1 items-end gap-3 sm:grid-cols-2 lg:flex lg:flex-wrap lg:items-end',
        )}
      >
        {searchField}

        {filters.map(renderFilterControl)}

        {showReset && onReset ? (
          <div
            className={cn(
              'flex min-w-0 items-end',
              singleRowFromSm && 'sm:shrink-0',
            )}
          >
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="w-full sm:w-auto"
              onClick={onReset}
            >
              <RotateCcw className="size-4" aria-hidden="true" />
              <span>{resetLabel ?? copy.reset}</span>
            </Button>
          </div>
        ) : null}

        {actions ? (
          <div
            className={cn(
              'flex min-w-0 flex-wrap items-end gap-2',
              singleRowFromSm
                ? 'sm:ml-auto'
                : 'sm:col-span-2 lg:col-span-1 lg:ml-auto',
            )}
          >
            {actions}
          </div>
        ) : null}
      </div>
      {helperText ? (
        <div className="text-xs leading-relaxed text-muted-foreground">
          {helperText}
        </div>
      ) : null}
    </div>
  );
}
