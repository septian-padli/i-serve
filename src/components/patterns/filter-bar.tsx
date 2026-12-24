'use client';

import * as React from 'react';
import { RotateCcw, Search, SlidersHorizontal, X } from 'lucide-react';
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
import { Sheet } from '@/components/ui/sheet';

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
  mobileCollapsible?: boolean;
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
  mobileCollapsible = false,
  locale = 'en',
  className,
}: FilterBarProps) {
  const copy = getUiCopy(locale).patterns.filterBar;
  const uiCopy = getUiCopy(locale).actions;
  const [mobileFiltersOpen, setMobileFiltersOpen] = React.useState(false);
  const idPrefix = React.useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const searchId = `${idPrefix}-search`;
  const mobileSearchId = `${idPrefix}-mobile-search`;
  const isStructuredGrid = filters.length > 3 || Boolean(extraFilters);
  const singleRowFromSm = !isStructuredGrid && filters.length <= 1;
  const useMobileSheet = mobileCollapsible && filters.length > 0;

  const activeFilterItems = filters.filter(
    (filter) => filter.value !== '' && filter.value !== 'all',
  );
  const activeFilterCount = activeFilterItems.length;

  const showReset =
    Boolean(onReset) &&
    (hasActiveFilters ??
      Boolean(
        (search && search.value.trim().length > 0) || activeFilterCount > 0,
      ));

  const renderFilterControl = (
    filter: FilterSelectConfig,
    scope: 'desktop' | 'mobile' = 'desktop',
  ) => {
    const selectId = `${idPrefix}-${scope}-filter-${filter.id}`;
    const selectedOption = filter.options.find(
      (option) => option.value === filter.value,
    );
    return (
      <div
        key={`${scope}-${filter.id}`}
        className={cn(
          'min-w-0',
          scope === 'desktop' &&
            (singleRowFromSm
              ? 'sm:w-48'
              : isStructuredGrid
                ? undefined
                : 'lg:min-w-44'),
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
            : 'flex-1 sm:min-w-52 lg:order-1 lg:min-w-60 lg:flex-1',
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

  const mobileCompactBar = useMobileSheet ? (
    <div
      className={cn(
        'flex max-w-full min-w-0 flex-col gap-2.5 md:hidden',
        variant === 'embedded'
          ? 'border-b border-border pb-3'
          : 'rounded-[var(--radius-card)] border border-border bg-card p-3',
        className,
      )}
    >
      <div className="flex items-center gap-2">
        {search ? (
          <div className="relative flex min-w-0 flex-1 items-center">
            <label htmlFor={mobileSearchId} className="sr-only">
              {search.label ?? copy.searchLabel}
            </label>
            <Search
              className="pointer-events-none absolute left-3 size-4 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              id={mobileSearchId}
              type="search"
              value={search.value}
              onChange={(event) => search.onChange(event.target.value)}
              placeholder={search.placeholder ?? copy.searchPlaceholder}
              className="pl-9"
            />
          </div>
        ) : null}

        <Button
          type="button"
          variant={activeFilterCount > 0 ? 'secondary' : 'outline'}
          size="sm"
          className={cn('relative w-11 shrink-0 px-0', !search && 'ml-auto')}
          aria-label={
            activeFilterCount > 0
              ? `${copy.filters} (${activeFilterCount})`
              : copy.filters
          }
          title={copy.filters}
          aria-expanded={mobileFiltersOpen}
          onClick={() => setMobileFiltersOpen(true)}
        >
          <SlidersHorizontal className="size-4" aria-hidden="true" />
          {activeFilterCount > 0 ? (
            <span
              aria-hidden="true"
              className="absolute -right-1 -top-1 inline-flex min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-semibold leading-4 text-primary-foreground tabular-nums"
            >
              {activeFilterCount}
            </span>
          ) : null}
        </Button>
      </div>

      {activeFilterItems.length > 0 ? (
        <div className="flex flex-wrap items-center gap-1.5">
          {activeFilterItems.map((filter) => {
            const selectedOption = filter.options.find(
              (option) => option.value === filter.value,
            );
            const defaultOption = filter.options.find(
              (option) => option.value === 'all' || option.value === '',
            );
            return (
              <button
                key={`chip-${filter.id}`}
                type="button"
                onClick={() => filter.onChange(defaultOption?.value ?? 'all')}
                aria-label={`${filter.label}: ${selectedOption?.label ?? filter.value}`}
                className="inline-flex min-h-8 items-center gap-1 rounded-full border border-border bg-muted/50 px-2.5 text-xs font-medium text-foreground transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                <span className="max-w-44 truncate">
                  {selectedOption?.label ?? filter.value}
                </span>
                <X
                  className="size-3.5 text-muted-foreground"
                  aria-hidden="true"
                />
              </button>
            );
          })}
        </div>
      ) : null}

      <Sheet
        open={mobileFiltersOpen}
        onOpenChange={setMobileFiltersOpen}
        title={copy.filters}
        closeLabel={uiCopy.close}
        side="right"
      >
        <div className="flex flex-col gap-4">
          {filters.map((filter) => renderFilterControl(filter, 'mobile'))}
          {extraFilters}
          <div className="flex items-center gap-2 border-t border-border pt-4">
            {showReset && onReset ? (
              <Button
                type="button"
                variant="outline"
                className="flex-1"
                onClick={() => {
                  onReset();
                  setMobileFiltersOpen(false);
                }}
              >
                <RotateCcw className="size-4" aria-hidden="true" />
                <span>{resetLabel ?? copy.reset}</span>
              </Button>
            ) : null}
            <Button
              type="button"
              className="flex-1"
              onClick={() => setMobileFiltersOpen(false)}
            >
              {copy.apply}
            </Button>
          </div>
        </div>
      </Sheet>
    </div>
  ) : null;

  if (isStructuredGrid) {
    return (
      <>
        {mobileCompactBar}
        <div
          className={cn(
            useMobileSheet ? 'hidden md:flex' : 'flex',
            'max-w-full min-w-0 flex-col gap-3.5',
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
            <div className="grid grid-cols-1 items-start gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {filters.map((filter) => renderFilterControl(filter, 'desktop'))}
              {extraFilters}
            </div>
            {helperText ? (
              <div className="pt-2.5 text-xs leading-relaxed text-muted-foreground">
                {helperText}
              </div>
            ) : null}
          </div>
        </div>
      </>
    );
  }

  return (
    <>
      {mobileCompactBar}
      <div
        className={cn(
          useMobileSheet ? 'hidden md:flex' : 'flex',
          'max-w-full min-w-0 flex-col gap-3',
          variant === 'embedded'
            ? 'border-b border-border pb-4'
            : 'rounded-[var(--radius-card)] border border-border bg-card p-4',
          className,
        )}
      >
        {singleRowFromSm ? (
          <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end">
            {searchField}

            {filters.map((filter) => renderFilterControl(filter, 'desktop'))}

            {showReset && onReset ? (
              <div className="flex min-w-0 items-end sm:shrink-0">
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
              <div className="flex min-w-0 flex-wrap items-end gap-2 sm:ml-auto">
                {actions}
              </div>
            ) : null}
          </div>
        ) : (
          <div className="flex flex-col gap-3 lg:flex-row lg:flex-wrap lg:items-end">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end lg:contents">
              {searchField}

              {showReset && onReset ? (
                <div className="flex min-w-0 items-end sm:shrink-0 lg:order-3">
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
                <div className="flex min-w-0 shrink-0 flex-wrap items-end gap-2 lg:order-4">
                  {actions}
                </div>
              ) : null}
            </div>

            {filters.length > 0 ? (
              <div
                className={cn(
                  'grid grid-cols-1 items-end gap-3 lg:order-2 lg:flex lg:flex-wrap lg:items-end',
                  filters.length === 3 ? 'sm:grid-cols-3' : 'sm:grid-cols-2',
                )}
              >
                {filters.map((filter) =>
                  renderFilterControl(filter, 'desktop'),
                )}
              </div>
            ) : null}
          </div>
        )}
        {helperText ? (
          <div className="text-xs leading-relaxed text-muted-foreground">
            {helperText}
          </div>
        ) : null}
      </div>
    </>
  );
}
