import type {
  HistoryPage,
  HistorySummary,
  SessionSummary,
} from '@/contracts/dto';
import type { HistoryFilters } from '@/lib/query/keys';

/**
 * Flattens cursor pages into one row list, de-duplicating by session slug.
 * A page can only ever add rows after the cursor it was requested with, so a
 * stale cursor response can never prepend or duplicate rows here.
 */
export function mergeHistoryPages(
  pages: readonly HistoryPage[],
): SessionSummary[] {
  const seen = new Set<string>();
  const merged: SessionSummary[] = [];
  for (const page of pages) {
    for (const item of page.items) {
      const slug = item.status.sessionSlug;
      if (seen.has(slug)) continue;
      seen.add(slug);
      merged.push(item);
    }
  }
  return merged;
}

export function lastHistoryPage(
  pages: readonly HistoryPage[],
): HistoryPage | null {
  return pages.length > 0 ? pages[pages.length - 1] : null;
}

export function historyHasMore(pages: readonly HistoryPage[]): boolean {
  return lastHistoryPage(pages)?.pagination.hasMore ?? false;
}

/**
 * Initial server-rendered rows belong to the default filter set only; any
 * active filter must start from a clean cursor so rows never cross filters.
 */
export function canUseInitialHistoryPage(filters: HistoryFilters): boolean {
  return (
    filters.search.trim() === '' &&
    filters.activityFilter === 'all' &&
    filters.statusFilter === 'all' &&
    filters.unitFilter === 'all'
  );
}

export function historySummaryFromPages(
  pages: readonly HistoryPage[],
  items: readonly SessionSummary[],
): HistorySummary {
  const summary = pages[0]?.summary;
  if (summary) return summary;
  let scored = 0;
  let pendingOrWithheld = 0;
  let failedOrCancelled = 0;
  for (const item of items) {
    const { interactionStatus, assessmentStatus } = item.status;
    if (interactionStatus === 'failed' || interactionStatus === 'cancelled') {
      failedOrCancelled += 1;
    } else if (
      assessmentStatus === 'pending' ||
      assessmentStatus === 'processing' ||
      assessmentStatus === 'withheld'
    ) {
      pendingOrWithheld += 1;
    } else if (assessmentStatus === 'completed') {
      scored += 1;
    }
  }
  return {
    total: items.length,
    scored,
    pendingOrWithheld,
    failedOrCancelled,
  };
}
