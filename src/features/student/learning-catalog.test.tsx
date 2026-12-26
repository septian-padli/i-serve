import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import {
  PathnameContext,
  SearchParamsContext,
} from 'next/dist/shared/lib/hooks-client-context.shared-runtime';
import type { AccessSnapshot, UnitCard, UnitCardPage } from '@/contracts/dto';
import type { Profile } from '@/contracts/dto/profile';
import { StudentProtectedDashboard } from '@/features/application/student-protected-dashboard';
import { m02Client } from '@/features/learning-content/api-client';
import {
  accessSnapshotRevision,
  allRequestedAvailable,
} from '@/lib/query/access-client';
import { keys } from '@/lib/query/keys';
import { getStudentUiCopy } from './student-copy';
import {
  CATALOG_SEARCH_DEBOUNCE_MS,
  LearningCatalog,
  catalogAccessRequest,
  catalogProjectionInput,
  catalogQueryContext,
  catalogRevisionMatches,
  catalogSearchInputChange,
  fetchCatalogCardPage,
  orderAvailableActivities,
  scheduleCatalogSearch,
} from './learning-catalog';
import type { AuthorizedQueryEnvelope } from './unit-cache';

const PROFILE = 'usr-catalog-ui-test';

const PROFILE_FIXTURE: Profile = {
  slug: PROFILE,
  name: 'Catalog Student',
  email: 'catalog-student@example.test',
  image: null,
  role: 'student',
  status: 'active',
  preferredLocale: 'en',
  preferredTheme: 'dark',
  preferredTimeZone: 'Asia/Jakarta',
  createdAt: '2026-12-01T00:00:00Z',
  updatedAt: '2026-12-09T00:00:00Z',
};

const MOCK_APP_ROUTER = {
  back: () => {},
  forward: () => {},
  refresh: () => {},
  push: () => {},
  replace: () => {},
  prefetch: () => {},
  bfcacheId: 'test-bfcache',
};

function renderCatalog(node: React.ReactNode): string {
  return renderToStaticMarkup(
    <AppRouterContext.Provider value={MOCK_APP_ROUTER}>
      <PathnameContext.Provider value="/app/learning">
        <SearchParamsContext.Provider value={new URLSearchParams()}>
          <StudentProtectedDashboard
            profile={PROFILE_FIXTURE}
            preferredLocale="en"
          >
            {node}
          </StudentProtectedDashboard>
        </SearchParamsContext.Provider>
      </PathnameContext.Provider>
    </AppRouterContext.Provider>,
  );
}

function card(overrides: Partial<UnitCard> & { slug: string }): UnitCard {
  return {
    title: `Unit ${overrides.slug}`,
    summary: null,
    objectives: [],
    objectiveCount: 0,
    scenarioCount: 0,
    availableActivities: [],
    version: 1,
    ...overrides,
  };
}

function cardPage(
  items: UnitCard[],
  revision = 'page-r1',
  total = items.length,
): UnitCardPage {
  return {
    items,
    pagination: { page: 1, pageSize: 6, total: String(total) },
    revision,
  };
}

function snapshot(overrides: Partial<AccessSnapshot> = {}): AccessSnapshot {
  return {
    scope: { profileSlug: PROFILE, role: 'student' },
    units: [],
    scenarios: [],
    banners: [],
    results: [],
    ...overrides,
  };
}

function fakeTimers() {
  let nextId = 0;
  const pending = new Map<
    number,
    { readonly handler: () => void; readonly ms: number }
  >();
  return {
    pending,
    timers: {
      setTimeout: (handler: () => void, ms: number) => {
        nextId += 1;
        pending.set(nextId, { handler, ms });
        return nextId;
      },
      clearTimeout: (handle: number) => {
        pending.delete(handle);
      },
    },
    runAll() {
      const entries = [...pending.values()];
      pending.clear();
      for (const entry of entries) entry.handler();
    },
  };
}

describe('catalog card request', () => {
  test('requests only the card view with canonical page context and forwards cancellation', async () => {
    const page = cardPage([card({ slug: 'menu-talk' })]);
    const calls: Array<{
      params?: Parameters<typeof m02Client.listPublicUnitCards>[0];
      signal?: AbortSignal;
    }> = [];
    const client: Pick<typeof m02Client, 'listPublicUnitCards'> = {
      listPublicUnitCards: async (params, init) => {
        calls.push({ params, signal: init?.signal });
        return page;
      },
    };
    const controller = new AbortController();

    const result = await fetchCatalogCardPage(
      catalogQueryContext({ page: 2, search: '  Room Service ' }),
      { signal: controller.signal, client },
    );

    expect(result).toBe(page);
    expect(calls).toHaveLength(1);
    expect(calls[0]?.params).toEqual({
      page: 2,
      pageSize: 6,
      sort: 'title',
      direction: 'asc',
      search: 'room service',
    });
    expect(calls[0]?.signal).toBe(controller.signal);

    await fetchCatalogCardPage(
      catalogQueryContext({ page: 1, search: '   ' }),
      {
        client,
      },
    );
    expect(calls[1]?.params?.search).toBeUndefined();

    controller.abort();
    expect(calls[0]?.signal?.aborted).toBe(true);
  });

  test('catalog source prefetches unit detail only on intent and never seeds the detail cache', () => {
    const source = readFileSync(
      new URL('./learning-catalog.tsx', import.meta.url),
      'utf8',
    );
    expect(source).toContain('listPublicUnitCards');
    expect(source).toContain('useIntentPrefetch');
    expect(source).not.toContain('Promise.all');
    expect(source).not.toContain('seedPublicUnitEnvelope');
    expect(source).not.toContain('setQueryData');
  });
});

describe('catalog access context and revision', () => {
  const context = catalogQueryContext({ page: 2, search: ' Menu Talk ' });
  const data = cardPage(
    [card({ slug: 'menu-talk' }), card({ slug: 'room-service' })],
    'page-r1',
  );

  test('binds the exact page context and listed slugs', () => {
    expect(context).toEqual({
      page: 2,
      pageSize: 6,
      search: 'menu talk',
      sort: 'title',
      direction: 'asc',
    });
    expect(catalogAccessRequest(data, context)).toEqual({
      unitSlugs: ['menu-talk', 'room-service'],
      catalog: context,
    });
  });

  test('accepts only the matching revision and fails closed otherwise', () => {
    const request = catalogAccessRequest(data, context);
    const matching = snapshot({
      units: [
        { slug: 'menu-talk', available: true, revision: 'u1' },
        { slug: 'room-service', available: true, revision: 'u2' },
      ],
      catalog: { revision: 'page-r1' },
    });

    expect(catalogRevisionMatches(data, matching)).toBe(true);
    expect(
      catalogRevisionMatches(data, {
        ...matching,
        catalog: { revision: 'page-r2' },
      }),
    ).toBe(false);
    expect(
      catalogRevisionMatches(data, { ...matching, catalog: undefined }),
    ).toBe(false);

    expect(allRequestedAvailable(matching, request)).toBe(true);
    expect(
      allRequestedAvailable({ ...matching, catalog: undefined }, request),
    ).toBe(false);
  });

  test('a changed collection revision or context changes the validation token', () => {
    const request = catalogAccessRequest(data, context);
    const matching = snapshot({ catalog: { revision: 'page-r1' } });
    const base = accessSnapshotRevision(matching, request);
    expect(
      accessSnapshotRevision(
        { ...matching, catalog: { revision: 'page-r2' } },
        request,
      ),
    ).not.toBe(base);
    expect(
      accessSnapshotRevision(
        matching,
        catalogAccessRequest(
          data,
          catalogQueryContext({ page: 1, search: '' }),
        ),
      ),
    ).not.toBe(base);
  });
});

describe('catalog projection input', () => {
  const first = card({ slug: 'menu-talk' });
  const second = card({ slug: 'room-service' });

  test('requests the projection only for an existing validated page', () => {
    expect(catalogProjectionInput({ catalogError: false }, 'student')).toEqual({
      slugs: [],
      revision: undefined,
      enabled: false,
    });
    expect(
      catalogProjectionInput(
        { catalogError: false, data: cardPage([first, second], 'page-r1') },
        'student',
      ),
    ).toEqual({
      slugs: ['menu-talk', 'room-service'],
      revision: 'page-r1',
      enabled: true,
    });
  });

  test('reuses the warm envelope but never an errored catalog', () => {
    const envelope: AuthorizedQueryEnvelope<UnitCardPage> = {
      value: cardPage([first], 'page-r1'),
      accessRequest: { catalog: catalogQueryContext({ page: 1, search: '' }) },
      revision: 'access-r1',
    };
    expect(
      catalogProjectionInput(
        { catalogError: false, data: null, cachedEnvelope: envelope },
        'student',
      ),
    ).toEqual({ slugs: ['menu-talk'], revision: 'page-r1', enabled: true });
    expect(
      catalogProjectionInput(
        { catalogError: true, data: null, cachedEnvelope: envelope },
        'student',
      ),
    ).toEqual({ slugs: [], revision: undefined, enabled: false });
    expect(
      catalogProjectionInput(
        { catalogError: false, data: cardPage([first], 'page-r1') },
        'lecturer',
      ).enabled,
    ).toBe(false);
  });

  test('the projection key is bound to the collection revision', () => {
    const base = keys.studentDashboardProjection(
      PROFILE,
      ['b', 'a'],
      'page-r1',
    );
    expect(
      keys.studentDashboardProjection(PROFILE, ['a', 'b'], 'page-r1'),
    ).toEqual(base);
    expect(
      keys.studentDashboardProjection(PROFILE, ['a', 'b'], 'page-r2'),
    ).not.toEqual(base);
    expect(keys.studentDashboardProjection(PROFILE, ['a', 'b'])).not.toEqual(
      base,
    );
  });
});

describe('catalog search settling', () => {
  test('debounces for 300 ms, resets the page and cancels stale timers', () => {
    const clock = fakeTimers();
    const settled: Array<{ search: string; page: number }> = [];
    const apply = (next: { search: string; page: 1 }) => settled.push(next);

    const cancel = scheduleCatalogSearch('  Menu ', apply, clock.timers);
    expect([...clock.pending.values()].map((entry) => entry.ms)).toEqual([
      CATALOG_SEARCH_DEBOUNCE_MS,
    ]);
    cancel();
    expect(clock.pending.size).toBe(0);
    expect(settled).toEqual([]);

    const cancelFirst = scheduleCatalogSearch('a', apply, clock.timers);
    cancelFirst();
    scheduleCatalogSearch('ab', apply, clock.timers);
    clock.runAll();
    expect(settled).toEqual([{ search: 'ab', page: 1 }]);
  });
  test('does not schedule an empty-search timer that can reset pagination', () => {
    const clock = fakeTimers();
    const settled: Array<{ search: string; page: number }> = [];
    const cancel = scheduleCatalogSearch(
      '',
      (next) => settled.push(next),
      clock.timers,
    );
    expect(clock.pending.size).toBe(0);
    cancel();
    expect(settled).toEqual([]);
  });

  test('clearing the input clears the settled query immediately', () => {
    expect(catalogSearchInputChange('')).toEqual({
      input: '',
      settled: '',
      page: 1,
    });
    expect(catalogSearchInputChange('menu')).toEqual({
      input: 'menu',
      settled: null,
      page: 1,
    });
  });
});

describe('catalog card rendering', () => {
  test('renders card fields, activity badges, scenario count and CTA', () => {
    const displayed: UnitCard = {
      slug: 'handling-complaint',
      title: '[SYNTHETIC] Handling Complaint',
      summary: 'Resolve a guest complaint calmly.',
      objectives: [
        { key: 'obj-1', text: 'Listen attentively to the guest.' },
        { key: 'obj-2', text: 'Acknowledge concerns with empathy.' },
      ],
      objectiveCount: 3,
      scenarioCount: 2,
      availableActivities: ['vocab_focus', 'conversation'],
      version: 7,
    };
    const html = renderCatalog(<LearningCatalog initialCards={[displayed]} />);
    const copy = getStudentUiCopy('en');

    expect(html).toContain('>Handling Complaint<');
    expect(html).not.toContain('[SYNTHETIC]');
    expect(html).not.toContain('Synthetic');
    expect(html).toContain('Resolve a guest complaint calmly.');
    expect(html).toContain('Listen attentively to the guest.');
    expect(html).toContain('Acknowledge concerns with empathy.');
    expect(html).toContain(copy.learning.moreObjectivesCount(1));
    expect(html).toContain(copy.learning.objectivesCount(3));
    expect(html).toContain(copy.learning.unitScenariosCount(2));
    expect(html).toContain('bg-[var(--activity-conversation-soft)]');
    expect(html).toContain('bg-[var(--activity-vocab-soft)]');
    expect(html).not.toContain('bg-[var(--activity-ai-soft)]');
    expect(html).toContain(copy.common.openUnit);
    expect(html).toContain('href="/app/learning/handling-complaint');
    expect(html).not.toContain(copy.learning.unitVersionPrefix);
    expect(html).toContain(copy.learning.unitIndexLabel(1));
    expect(html).toContain(copy.learning.searchPlaceholder);
    expect(html).toContain('aria-pressed="true"');
  });

  test('keeps the canonical activity display order and drops duplicates', () => {
    expect(
      orderAvailableActivities(['vocab_focus', 'conversation', 'conversation']),
    ).toEqual(['conversation', 'vocab_focus']);
    expect(orderAvailableActivities([])).toEqual([]);
  });
});
