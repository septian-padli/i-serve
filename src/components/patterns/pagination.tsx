'use client';

import { ChevronLeft, ChevronRight } from 'lucide-react';
import { cn } from '@/lib/ui/cn';
import { getUiCopy } from '@/lib/ui/i18n';
import type { UiLocale } from '@/lib/ui/types';
import { Button } from '@/components/ui/button';

export type PaginationProps =
  | {
      mode?: 'offset';
      page: number;
      totalPages: number;
      totalItems?: number;
      onPageChange: (page: number) => void;
      locale?: UiLocale;
      ariaLabel?: string;
      className?: string;
    }
  | {
      mode: 'cursor';
      hasMore: boolean;
      onLoadMore: () => void;
      loadingMore?: boolean;
      loadedCount?: number;
      totalCount?: number;
      locale?: UiLocale;
      ariaLabel?: string;
      className?: string;
    };

function formatTemplate(
  template: string,
  values: Record<string, string | number>,
): string {
  return Object.entries(values).reduce(
    (result, [key, value]) => result.replace(`{${key}}`, String(value)),
    template,
  );
}

/**
 * Supports both offset page controls and cursor-style load-more controls.
 */
export function Pagination(props: PaginationProps) {
  const locale = props.locale ?? 'en';
  const copy = getUiCopy(locale).patterns.pagination;

  if (props.mode === 'cursor') {
    const hasCount = props.loadedCount !== undefined;
    return (
      <nav
        aria-label={props.ariaLabel ?? copy.label}
        className={cn(
          'flex max-w-full min-w-0 flex-wrap items-center gap-3 pt-2',
          hasCount ? 'justify-between' : 'justify-end',
          props.className,
        )}
      >
        {hasCount ? (
          <p
            aria-live="polite"
            className="min-w-0 text-sm font-medium tabular-nums text-muted-foreground"
          >
            {props.totalCount !== undefined
              ? `${props.loadedCount} / ${props.totalCount}`
              : formatTemplate(copy.itemsTotal, { total: props.loadedCount! })}
          </p>
        ) : null}

        {props.hasMore ? (
          <Button
            type="button"
            variant="outline"
            className="w-fit"
            loading={props.loadingMore}
            loadingLabel={copy.loadingMore}
            onClick={props.onLoadMore}
          >
            {copy.loadMore}
          </Button>
        ) : (
          <span className="text-sm font-medium text-muted-foreground">
            {copy.allLoaded}
          </span>
        )}
      </nav>
    );
  }

  const safeTotalPages = Math.max(1, props.totalPages);
  const currentPage = Math.min(Math.max(1, props.page), safeTotalPages);
  const canPrev = currentPage > 1;
  const canNext = currentPage < safeTotalPages;

  return (
    <nav
      aria-label={props.ariaLabel ?? copy.label}
      className={cn(
        'flex max-w-full min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-3 border-t border-border pt-4',
        props.className,
      )}
    >
      <div
        aria-live="polite"
        className="flex min-w-0 flex-wrap items-center gap-2 text-sm font-medium text-muted-foreground"
      >
        <span className="tabular-nums text-foreground">
          {formatTemplate(copy.pageOf, {
            page: currentPage,
            totalPages: safeTotalPages,
          })}
        </span>
        {props.totalItems !== undefined ? (
          <span className="tabular-nums">
            ({formatTemplate(copy.itemsTotal, { total: props.totalItems })})
          </span>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant="outline"
          className="min-h-11 px-3"
          disabled={!canPrev}
          onClick={() => props.onPageChange(currentPage - 1)}
        >
          <ChevronLeft className="size-4" aria-hidden="true" />
          <span>{copy.previous}</span>
        </Button>
        <Button
          type="button"
          variant="outline"
          className="min-h-11 px-3"
          disabled={!canNext}
          onClick={() => props.onPageChange(currentPage + 1)}
        >
          <span>{copy.next}</span>
          <ChevronRight className="size-4" aria-hidden="true" />
        </Button>
      </div>
    </nav>
  );
}
