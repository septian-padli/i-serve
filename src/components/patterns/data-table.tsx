import * as React from 'react';
import { cn } from '@/lib/ui/cn';
import { getUiCopy } from '@/lib/ui/i18n';
import type { UiLocale } from '@/lib/ui/types';
import {
  EmptyState,
  ErrorState,
  LoadingState,
} from '@/components/ui/state-feedback';

export interface DataTableColumn<T> {
  id: string;
  header: string;
  cell: (row: T) => React.ReactNode;
  align?: 'left' | 'right' | 'center';
  isRowHeader?: boolean;
  hideOnMobileCard?: boolean;
  headerClassName?: string;
  cellClassName?: string;
}

export interface DataTableProps<T> {
  columns: readonly DataTableColumn<T>[];
  rows: readonly T[];
  getRowKey: (row: T, index: number) => string;
  getRowClassName?: (row: T, index: number) => string | undefined;
  caption: string;
  showCaption?: boolean;
  state?: 'ready' | 'loading' | 'empty' | 'error';
  loadingState?: React.ReactNode;
  emptyState?: React.ReactNode;
  errorState?: React.ReactNode;
  onRetry?: () => void;
  mobileLayout?: 'scroll' | 'cards';
  mobileRender?: (row: T) => React.ReactNode;
  locale?: UiLocale;
  className?: string;
}

const ALIGN_CLASSES: Record<'left' | 'right' | 'center', string> = {
  left: 'text-left',
  right: 'text-right',
  center: 'text-center',
};

/**
 * Semantic data table with accessible scrolling region, optional mobile card
 * view, and built-in loading, empty, and error states.
 */
export function DataTable<T>({
  columns,
  rows,
  getRowKey,
  getRowClassName,
  caption,
  showCaption = false,
  state = 'ready',
  loadingState,
  emptyState,
  errorState,
  onRetry,
  mobileLayout = 'scroll',
  mobileRender,
  locale = 'en',
  className,
}: DataTableProps<T>) {
  const copy = getUiCopy(locale);
  const tableCopy = copy.patterns.table;
  const captionId = React.useId();

  if (state === 'loading') {
    return (
      <>{loadingState ?? <LoadingState label={tableCopy.loadingLabel} />}</>
    );
  }

  if (state === 'error') {
    return (
      <>
        {errorState ?? (
          <ErrorState
            title={tableCopy.errorTitle}
            description={tableCopy.errorDescription}
            onRetry={onRetry}
            retryLabel={copy.actions.retry}
          />
        )}
      </>
    );
  }

  if (state === 'empty' || rows.length === 0) {
    return (
      <>
        {emptyState ?? (
          <EmptyState
            title={tableCopy.emptyTitle}
            description={tableCopy.emptyDescription}
          />
        )}
      </>
    );
  }

  return (
    <div className={cn('max-w-full min-w-0 space-y-3', className)}>
      {mobileLayout === 'cards' ? (
        <div className="space-y-3 md:hidden">
          {rows.map((row, index) => {
            const key = getRowKey(row, index);
            if (mobileRender) {
              return (
                <React.Fragment key={key}>{mobileRender(row)}</React.Fragment>
              );
            }
            return (
              <div
                key={key}
                className="rounded-[var(--radius-card)] border border-border bg-card shadow-[var(--shadow-surface)] p-4"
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
                          {column.cell(row)}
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
        className={cn(
          'w-full max-w-full min-w-0 overflow-x-auto overscroll-x-contain rounded-[var(--radius-card)] border border-border bg-card',
          'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
          mobileLayout === 'cards' && 'hidden md:block',
        )}
      >
        <table className="w-full min-w-[36rem] border-collapse text-left text-sm">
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
          <thead>
            <tr className="border-b border-border bg-muted/60 text-sm font-semibold text-muted-foreground">
              {columns.map((column) => (
                <th
                  key={column.id}
                  scope="col"
                  className={cn(
                    'px-4 py-3 leading-5 whitespace-nowrap',
                    ALIGN_CLASSES[column.align ?? 'left'],
                    column.align === 'right' && 'tabular-nums',
                    column.headerClassName,
                  )}
                >
                  {column.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {rows.map((row, index) => (
              <tr
                key={getRowKey(row, index)}
                className={cn(
                  'transition-colors hover:bg-muted/30 focus-within:bg-muted/30',
                  getRowClassName?.(row, index),
                )}
              >
                {columns.map((column) => {
                  const CellTag = column.isRowHeader ? 'th' : 'td';
                  return (
                    <CellTag
                      key={column.id}
                      scope={column.isRowHeader ? 'row' : undefined}
                      className={cn(
                        'px-4 py-3.5 align-middle break-words text-foreground',
                        column.isRowHeader && 'font-medium',
                        column.align === 'right' && 'tabular-nums',
                        ALIGN_CLASSES[column.align ?? 'left'],
                        column.cellClassName,
                      )}
                    >
                      {column.cell(row)}
                    </CellTag>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
