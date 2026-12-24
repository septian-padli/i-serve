import { describe, expect, test } from 'bun:test';
import type { HistoryPage, SessionSummary } from '@/contracts/dto';
import type { HistoryFilters } from '@/lib/query/keys';
import {
  canUseInitialHistoryPage,
  historyHasMore,
  historySummaryFromPages,
  mergeHistoryPages,
} from './history-query';

function session(
  slug: string,
  overrides: Partial<SessionSummary['status']> = {},
): SessionSummary {
  return {
    status: {
      sessionSlug: slug,
      activityType: 'conversation',
      interactionStatus: 'finished',
      endReason: 'manual_finish',
      assessmentStatus: 'completed',
      feedbackStatus: 'completed',
      stateRevision: '1',
      startedAt: '2026-12-18T08:00:00.000Z',
      endedAt: '2026-12-18T08:05:00.000Z',
      createdAt: '2026-12-18T08:00:00.000Z',
      updatedAt: '2026-12-18T08:05:00.000Z',
      pollAfterMs: null,
      ...overrides,
    },
    unitSlug: 'unit-a',
    scenarioSlug: 'scenario-a',
    unitTitle: 'Unit A',
    scenarioTitle: 'Scenario A',
    finalScore: '88',
  };
}

function page(
  items: SessionSummary[],
  hasMore: boolean,
  nextCursor: string | null,
): HistoryPage {
  return {
    items,
    pagination: { nextCursor, hasMore },
    summary: {
      total: items.length,
      scored: items.length,
      pendingOrWithheld: 0,
      failedOrCancelled: 0,
    },
  };
}

const DEFAULT_FILTERS: HistoryFilters = {
  search: '',
  activityFilter: 'all',
  statusFilter: 'all',
  unitFilter: 'all',
};

describe('history cursor merge', () => {
  test('deduplicates by session slug and keeps first-page order', () => {
    const merged = mergeHistoryPages([
      page([session('ses-1'), session('ses-2')], true, 'cursor-2'),
      page([session('ses-2'), session('ses-3')], false, null),
    ]);
    expect(merged.map((item) => item.status.sessionSlug)).toEqual([
      'ses-1',
      'ses-2',
      'ses-3',
    ]);
  });

  test('has-more follows the last page, never a stale earlier cursor', () => {
    const first = page([session('ses-1')], true, 'cursor-2');
    expect(historyHasMore([first])).toBe(true);
    const second = page([session('ses-2')], false, null);
    expect(historyHasMore([first, second])).toBe(false);
    expect(historyHasMore([])).toBe(false);
  });
});

describe('history filter binding', () => {
  test('initial server page is usable only for the default filter set', () => {
    expect(canUseInitialHistoryPage(DEFAULT_FILTERS)).toBe(true);
    expect(
      canUseInitialHistoryPage({ ...DEFAULT_FILTERS, search: ' guest ' }),
    ).toBe(false);
    expect(
      canUseInitialHistoryPage({
        ...DEFAULT_FILTERS,
        activityFilter: 'activity',
      }),
    ).toBe(false);
    expect(
      canUseInitialHistoryPage({ ...DEFAULT_FILTERS, statusFilter: 'pending' }),
    ).toBe(false);
    expect(
      canUseInitialHistoryPage({ ...DEFAULT_FILTERS, unitFilter: 'unit-a' }),
    ).toBe(false);
  });

  test('summary prefers the server aggregate and falls back to row counts', () => {
    const withSummary = page([session('ses-1')], false, null);
    expect(historySummaryFromPages([withSummary], withSummary.items)).toEqual({
      total: 1,
      scored: 1,
      pendingOrWithheld: 0,
      failedOrCancelled: 0,
    });

    const rows = [
      session('ses-scored'),
      session('ses-pending', {
        assessmentStatus: 'pending',
        feedbackStatus: null,
      }),
      session('ses-withheld', { assessmentStatus: 'withheld' }),
      session('ses-failed', {
        interactionStatus: 'failed',
        endReason: 'technical_failure',
      }),
      session('ses-cancelled', {
        interactionStatus: 'cancelled',
        endReason: 'cancelled',
        assessmentStatus: 'not_applicable',
      }),
    ];
    expect(historySummaryFromPages([], rows)).toEqual({
      total: 5,
      scored: 1,
      pendingOrWithheld: 2,
      failedOrCancelled: 2,
    });
  });
});
