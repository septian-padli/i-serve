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
  onReset?: () => void;
  resetLabel?: string;
  hasActiveFilters?: boolean;
  actions?: React.ReactNode;
  locale?: UiLocale;
  className?: string;
}

/**
 * Accessible search, select-filter, and reset bar for catalogs, history, and tables.
 */
export function FilterBar({
  search,
  filters = [],
  onReset,
  resetLabel,
  hasActiveFilters,
  actions,
  locale = 'en',
  className,
}: FilterBarProps) {
  const copy = getUiCopy(locale).patterns.filterBar;
  const idPrefix = React.useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const searchId = `${idPrefix}-search`;

  const showReset =
    Boolean(onReset) &&
    (hasActiveFilters ??
      Boolean(
        (search && search.value.trim().length > 0) ||
        filters.some((filter) => filter.value !== '' && filter.value !== 'all'),
      ));

  return (
    <div
      className={cn(
        'flex max-w-full min-w-0 flex-col gap-3 rounded-[var(--radius-card)] border border-border bg-card p-4',
        className,
      )}
    >
      <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-2 lg:flex lg:flex-wrap lg:items-end">
        {search ? (
          <div className="min-w-0 sm:col-span-2 lg:min-w-60 lg:flex-1">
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
                className="pl-9"
              />
            </div>
          </div>
        ) : null}

        {filters.map((filter) => {
          const selectId = `${idPrefix}-filter-${filter.id}`;
          const selectedOption = filter.options.find(
            (option) => option.value === filter.value,
          );
          return (
            <div key={filter.id} className="min-w-0 lg:min-w-44">
              <Label
                htmlFor={selectId}
                className="mb-1.5 block text-sm leading-5 font-medium"
              >
                {filter.label}
              </Label>
              <Select value={filter.value} onValueChange={filter.onChange}>
                <SelectTrigger id={selectId}>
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
        })}

        {showReset && onReset ? (
          <div className="flex min-w-0 items-end">
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              onClick={onReset}
            >
              <RotateCcw className="size-4" aria-hidden="true" />
              <span>{resetLabel ?? copy.reset}</span>
            </Button>
          </div>
        ) : null}

        {actions ? (
          <div className="flex min-w-0 flex-wrap items-center gap-2 sm:col-span-2 lg:col-span-1 lg:ml-auto">
            {actions}
          </div>
        ) : null}
      </div>
    </div>
  );
}
