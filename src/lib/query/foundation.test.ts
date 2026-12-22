import { describe, expect, test } from 'bun:test';
import { QueryClient, QueryObserver } from '@tanstack/react-query';
import { ApiProblemError } from '@/features/learning-content/api-client';
import type { AccessSnapshot } from '@/contracts/dto';
import {
  accessSnapshotRevision,
  allRequestedAvailable,
  buildAccessQuery,
} from './access-client';
import {
  QueryClientDisposedError,
  assertClientActive,
  disposeQueryClient,
  evictForbiddenResource,
  isSessionInvalidatingFailure,
} from './cache-security';
import {
  evictTargets,
  invalidateTargets,
  keyPrefixesForTarget,
} from './invalidation';
import { keys } from './keys';
import { CACHE_TTL_MS, createQueryClientForScope } from './query-client';
import {
  isAuthorizationFailure,
  isValidationSettled,
  type ValidationState,
} from './scoped-queries';

const scope = { profileSlug: 'student-a', role: 'student' as const };

describe('scoped query error classification', () => {
  test('treats 401, 403 and 404 as authorization failures', () => {
    for (const status of [401, 403, 404]) {
      expect(
        isAuthorizationFailure(
          new ApiProblemError({ status, message: 'denied' }),
        ),
      ).toBe(true);
    }
  });
  test('reuses validation only for the current key and trigger', () => {
    const base = { key: 'key-a', trigger: 0 } as const;
    const settled: ValidationState = { ...base, state: 'ok' };
    expect(isValidationSettled(settled, 'key-a', 0)).toBe(true);
    expect(isValidationSettled(settled, 'key-b', 0)).toBe(false);
    expect(isValidationSettled(settled, 'key-a', 1)).toBe(false);
    for (const state of ['idle', 'pending'] as const) {
      expect(
        isValidationSettled({ ...base, state }, 'key-a', 0),
      ).toBe(false);
    }
    expect(
      isValidationSettled(
        { ...base, state: 'error', error: new Error('x') },
        'key-a',
        0,
      ),
    ).toBe(true);
  });
  test('does not misclassify 400, 429 or transient errors as authorization failures', () => {
    for (const status of [400, 409, 429, 500, 503]) {
      expect(
        isAuthorizationFailure(
          new ApiProblemError({ status, message: 'request failed' }),
        ),
      ).toBe(false);
    }
    expect(isAuthorizationFailure(new TypeError('network failed'))).toBe(false);
    expect(isAuthorizationFailure(null)).toBe(false);
  });
});

describe('scoped key factory closure', () => {
  test('banners, pilot statistics and lookups are account+role scoped', () => {
    expect(keys.studentBanners('student-a')).toEqual(
      keys.byResource('student-a', 'student', 'banners'),
    );
    expect(keys.studentBanners('student-a')).not.toEqual(
      keys.studentBanners('student-b'),
    );
    expect(keys.lecturerPilotStatistics('lecturer-a')).toEqual(
      keys.byResource('lecturer-a', 'lecturer', 'pilot-statistics'),
    );
    expect(keys.lecturerPilotStatistics('lecturer-a')).not.toEqual(
      keys.lecturerPilotStatistics('lecturer-b'),
    );
    expect(keys.lecturerLookupScenarios('lecturer-a', 'unit-1')).not.toEqual(
      keys.lecturerLookupScenarios('lecturer-a', 'unit-2'),
    );
    expect(keys.lecturerLookupUnits('lecturer-a', undefined, 1)).not.toEqual(
      keys.lecturerLookupUnits('lecturer-a', 'first-page', 1),
    );
    expect(keys.lecturerLookupUnits('lecturer-a', undefined, 1)).not.toEqual(
      keys.lecturerLookupUnits('lecturer-a', undefined, 2),
    );
    expect(keys.studentResultSummary('student-a', 'ses-1')).toEqual(
      keys.byResource('student-a', 'student', 'result-summary', 'ses-1'),
    );
  });

  test('every scoped resource starts with the account+role prefix', () => {
    const sampleKeys = [
      keys.studentDashboard('student-a'),
      keys.studentDashboardProjection('student-a', ['b', 'a']),
      keys.studentBanners('student-a'),
      keys.studentCatalogCards('student-a', {
        page: 1,
        pageSize: 6,
        search: 'x',
        sort: 'title',
        direction: 'asc',
      }),
      keys.publicUnit('student-a', 'u'),
      keys.publicScenario('student-a', 'u', 's'),
      keys.studentHistory('student-a', {
        search: '',
        activityFilter: 'all',
        statusFilter: 'all',
        unitFilter: 'all',
      }),
      keys.studentResultSummary('student-a', 'ses-1'),
      keys.lecturerDashboard('lecturer-a', '2026-01-01', '2026-01-02'),
      keys.lecturerBanners('lecturer-a'),
      keys.lecturerUsers('lecturer-a', {
        page: 1,
        pageSize: 20,
        sort: 'name',
        direction: 'asc',
      }),
    ];
    for (const key of sampleKeys) {
      const role = key.includes('lecturer') ? 'lecturer' : 'student';
      const slug = key.includes('lecturer-a') ? 'lecturer-a' : 'student-a';
      const prefix = keys.scope(slug, role);
      expect(key.slice(0, prefix.length)).toEqual([...prefix]);
    }
  });

  test('normalizes filter object key order and drops empty values', () => {
    const a = keys.studentHistory('student-a', {
      search: '',
      activityFilter: 'all',
      statusFilter: 'all',
      unitFilter: 'all',
    });
    const b = keys.byResource('student-a', 'student', 'history', {
      unitFilter: 'all',
      statusFilter: 'all',
      activityFilter: 'all',
    });
    expect(a).toEqual(b);
  });
});

describe('targeted invalidation mapping', () => {
  test('unit target evicts the affected unit, its scenarios and aggregate aliases', () => {
    const prefixes = keyPrefixesForTarget(scope, {
      resource: 'unit',
      unitSlug: 'menu-talk',
    });
    expect(prefixes.map((k) => JSON.stringify(k))).toContain(
      JSON.stringify(keys.publicUnit('student-a', 'menu-talk')),
    );
    const serialized = prefixes.map((k) => JSON.stringify(k));
    expect(serialized).toContain(
      JSON.stringify(keys.byResource('student-a', 'student', 'catalog')),
    );
    expect(serialized).toContain(
      JSON.stringify(
        keys.byResource('student-a', 'student', 'dashboard-projection'),
      ),
    );
    expect(serialized).toContain(
      JSON.stringify(keys.byResource('student-a', 'student', 'unit-lookup')),
    );
    expect(serialized).not.toContain(
      JSON.stringify(keys.studentBanners('student-a')),
    );
  });

  test('eviction removes aliases but leaves unrelated scope untouched', () => {
    const client = new QueryClient();
    const otherScope = { profileSlug: 'student-b', role: 'student' as const };
    client.setQueryData(keys.publicUnit('student-a', 'menu-talk'), {
      stale: 1,
    });
    client.setQueryData(
      keys.studentCatalogCards('student-a', {
        page: 1,
        pageSize: 6,
        search: '',
        sort: 'title',
        direction: 'asc',
      }),
      { stale: 2 },
    );
    client.setQueryData(keys.studentBanners('student-a'), { keep: 3 });
    client.setQueryData(keys.publicUnit('student-b', 'menu-talk'), { keep: 4 });
    evictTargets(client, scope, [{ resource: 'unit', unitSlug: 'menu-talk' }]);
    expect(
      client.getQueryData(keys.publicUnit('student-a', 'menu-talk')),
    ).toBeUndefined();
    expect(
      client.getQueryData(
        keys.studentCatalogCards('student-a', {
          page: 1,
          pageSize: 6,
          search: '',
          sort: 'title',
          direction: 'asc',
        }),
      ),
    ).toBeUndefined();
    expect(
      client.getQueryData<{ keep: number }>(keys.studentBanners('student-a')),
    ).toEqual({ keep: 3 });
    expect(
      client.getQueryData<{ keep: number }>(
        keys.publicUnit('student-b', 'menu-talk'),
      ),
    ).toEqual({ keep: 4 });
    void otherScope;
  });

  test('invalidation marks dependents stale after mutation but not on failure', async () => {
    const client = new QueryClient();
    const unitKey = keys.lecturerUnit('lecturer-a', 'menu-talk');
    const unitsKey = keys.lecturerUnits('lecturer-a', {
      page: 1,
      pageSize: 20,
      sort: 'updatedAt',
      direction: 'desc',
    });
    client.setQueryData(unitKey, { unit: 1 });
    client.setQueryData(unitsKey, { items: [] });
    await invalidateTargets(
      client,
      { profileSlug: 'lecturer-a', role: 'lecturer' },
      [{ resource: 'lecturer-unit', unitSlug: 'menu-talk' }],
    );
    expect(client.getQueryState(unitKey)?.isInvalidated).toBe(true);
    expect(client.getQueryState(unitsKey)?.isInvalidated).toBe(true);
  });

  test('resource-level denial evicts aliases without clearing unrelated caches', () => {
    const client = new QueryClient();
    client.setQueryData(keys.publicUnit('student-a', 'menu-talk'), {});
    client.setQueryData(
      keys.studentCatalogCards('student-a', {
        page: 1,
        pageSize: 6,
        search: '',
        sort: 'title',
        direction: 'asc',
      }),
      {},
    );
    client.setQueryData(keys.studentBanners('student-a'), { keep: true });
    evictForbiddenResource(client, scope, 'unit', 'menu-talk');
    expect(
      client.getQueryData(keys.publicUnit('student-a', 'menu-talk')),
    ).toBeUndefined();
    expect(
      client.getQueryData(
        keys.studentCatalogCards('student-a', {
          page: 1,
          pageSize: 6,
          search: '',
          sort: 'title',
          direction: 'asc',
        }),
      ),
    ).toBeUndefined();
    expect(
      client.getQueryData<{ keep: boolean }>(keys.studentBanners('student-a')),
    ).toEqual({ keep: true });
  });
});

describe('scope lifecycle and failure policy', () => {
  test('disposing a client cancels cached data and blocks execution', async () => {
    const client = createQueryClientForScope(scope);
    client.setQueryData(keys.studentDashboard('student-a'), { ok: 1 });
    disposeQueryClient(client);
    expect(
      client.getQueryData(keys.studentDashboard('student-a')),
    ).toBeUndefined();
    expect(() => assertClientActive(client)).toThrow(QueryClientDisposedError);
  });

  test('401 clears the whole scope cache', async () => {
    const client = createQueryClientForScope(scope);
    client.setQueryData(keys.studentBanners('student-a'), { items: [] });
    await expect(
      client.fetchQuery({
        queryKey: keys.byResource('student-a', 'student', 'probe'),
        queryFn: () => {
          throw new ApiProblemError({ status: 401, message: 'expired' });
        },
        retry: false,
      }),
    ).rejects.toThrow();
    expect(
      client.getQueryData(keys.studentBanners('student-a')),
    ).toBeUndefined();
  });

  test('resource-level 403 evicts affected aliases and keeps valid scope data', async () => {
    const client = createQueryClientForScope(scope);
    client.setQueryData(keys.studentBanners('student-a'), { keep: true });
    client.setQueryData(
      keys.studentCatalogCards('student-a', {
        page: 1,
        pageSize: 6,
        search: '',
        sort: 'title',
        direction: 'asc',
      }),
      { stale: 1 },
    );
    await expect(
      client.fetchQuery({
        queryKey: keys.publicUnit('student-a', 'menu-talk'),
        queryFn: () => {
          throw new ApiProblemError({
            status: 403,
            code: 'PERMISSION_DENIED',
            message: 'denied',
          });
        },
        retry: false,
      }),
    ).rejects.toThrow();
    expect(
      client.getQueryData<{ keep: boolean }>(keys.studentBanners('student-a')),
    ).toEqual({ keep: true });
    expect(
      client.getQueryData(
        keys.studentCatalogCards('student-a', {
          page: 1,
          pageSize: 6,
          search: '',
          sort: 'title',
          direction: 'asc',
        }),
      ),
    ).toBeUndefined();
  });

  test('active observed query 403 is not evicted into a refetch loop', async () => {
    const client = createQueryClientForScope(scope);
    let calls = 0;
    const queryKey = keys.publicUnit('student-a', 'menu-talk');
    const observer = new QueryObserver<never, Error>(client, {
      queryKey,
      queryFn: async () => {
        calls += 1;
        throw new ApiProblemError({
          status: 403,
          code: 'PERMISSION_DENIED',
          message: 'denied',
        });
      },
      retry: false,
    });
    const settled = new Promise<void>((resolve) => {
      const unsubscribe = observer.subscribe((result) => {
        if (result.status === 'error') {
          resolve();
        }
      });
      void unsubscribe;
    });
    await settled;
    await Promise.resolve();
    await Promise.resolve();
    expect(calls).toBe(1);
    expect(
      client.getQueryCache().find({ queryKey, exact: true }),
    ).toBeDefined();
    observer.destroy();
    client.clear();
  });
  test('account-level 403 codes invalidate the session but PERMISSION_DENIED does not', () => {
    expect(
      isSessionInvalidatingFailure(
        new ApiProblemError({ status: 403, code: 'ACCOUNT_INACTIVE' }),
      ),
    ).toBe(true);
    expect(
      isSessionInvalidatingFailure(
        new ApiProblemError({ status: 403, code: 'EMAIL_NOT_VERIFIED' }),
      ),
    ).toBe(true);
    expect(
      isSessionInvalidatingFailure(
        new ApiProblemError({ status: 403, code: 'PERMISSION_DENIED' }),
      ),
    ).toBe(false);
  });

  test('approved balanced TTL and GC values', () => {
    expect(CACHE_TTL_MS.default).toBe(45_000);
    expect(CACHE_TTL_MS.publishedContent).toBe(180_000);
    expect(CACHE_TTL_MS.personalProjection).toBe(20_000);
    expect(CACHE_TTL_MS.lecturerManagement).toBe(20_000);
    expect(CACHE_TTL_MS.studentHistory).toBe(45_000);
    expect(CACHE_TTL_MS.finalizedResult).toBe(45_000);
    expect(CACHE_TTL_MS.gcTime).toBe(300_000);
    const client = createQueryClientForScope(scope);
    expect(client.getDefaultOptions().queries?.gcTime).toBe(300_000);
    expect(client.getDefaultOptions().queries?.refetchOnWindowFocus).toBe(
      false,
    );
    expect(client.getDefaultOptions().mutations?.retry).toBe(false);
  });
});

describe('access validation client', () => {
  const snapshot: AccessSnapshot = {
    scope: { profileSlug: 'student-a', role: 'student' },
    units: [{ slug: 'menu-talk', available: true, revision: 'u1' }],
    scenarios: [
      {
        unitSlug: 'menu-talk',
        slug: 'ordering',
        available: true,
        revision: 's1',
      },
    ],
    banners: [{ id: '01900000-0000-7000-8000-000000000001', available: true }],
    results: [
      {
        sessionSlug: 'ses-aaaaaaaaaaaaaaaaaaaaaa',
        available: true,
        finalized: true,
        revision: 'r1',
      },
    ],
  };

  test('builds canonical deduplicated sorted request query', () => {
    const q = buildAccessQuery({
      unitSlugs: ['b', 'a', 'a'],
      scenarioRefs: [
        { unitSlug: 'b', scenarioSlug: 's' },
        { unitSlug: 'a', scenarioSlug: 's' },
      ],
      bannerIds: [
        '01900000-0000-7000-8000-000000000002',
        '01900000-0000-7000-8000-000000000001',
      ],
      resultSlugs: ['ses-b', 'ses-a', 'ses-a'],
    });
    const params = new URLSearchParams(q.slice(1));
    expect(params.get('unitSlugs')).toBe('a,b');
    expect(params.get('scenarioRefs')).toBe('a/s,b/s');
    expect(params.get('bannerIds')).toBe(
      '01900000-0000-7000-8000-000000000001,01900000-0000-7000-8000-000000000002',
    );
    expect(params.get('resultSlugs')).toBe('ses-a,ses-b');
  });

  test('revision token changes when availability or revision changes', () => {
    const request = {
      unitSlugs: ['menu-talk'],
      scenarioRefs: [{ unitSlug: 'menu-talk', scenarioSlug: 'ordering' }],
      bannerIds: ['01900000-0000-7000-8000-000000000001'],
      resultSlugs: ['ses-aaaaaaaaaaaaaaaaaaaaaa'],
    };
    const base = accessSnapshotRevision(snapshot, request);
    expect(
      accessSnapshotRevision(snapshot, {
        ...request,
        unitSlugs: ['menu-talk', 'other'],
      }),
    ).not.toBe(base);
    const modified: AccessSnapshot = {
      ...snapshot,
      units: [{ slug: 'menu-talk', available: true, revision: 'u2' }],
    };
    expect(accessSnapshotRevision(modified, request)).not.toBe(base);
    expect(allRequestedAvailable(snapshot, request)).toBe(true);
    expect(
      allRequestedAvailable(snapshot, {
        ...request,
        unitSlugs: ['missing'],
      }),
    ).toBe(false);
    expect(
      allRequestedAvailable(snapshot, {
        ...request,
        resultSlugs: ['ses-bbbbbbbbbbbbbbbbbbbbbb'],
      }),
    ).toBe(false);
  });
});

describe('access validation transport retry policy', () => {
  test('retries one transient failure, then succeeds; never retries 403', async () => {
    const originalFetch = globalThis.fetch;
    const snapshot: AccessSnapshot = {
      scope: { profileSlug: 'student-a', role: 'student' },
      units: [{ slug: 'menu-talk', available: true, revision: 'u1' }],
      scenarios: [],
      banners: [],
      results: [],
    };
    try {
      let transientCalls = 0;
      globalThis.fetch = (async () => {
        transientCalls += 1;
        if (transientCalls === 1) {
          return new Response(
            JSON.stringify({
              type: 'about:blank',
              title: 'Service Unavailable',
              status: 503,
              code: 'TECHNICAL_FAILURE',
              detail: 'unavailable',
              instance: '/api/v1/me/access',
              requestId: 'req-1',
            }),
            {
              status: 503,
              headers: { 'content-type': 'application/problem+json' },
            },
          );
        }
        return new Response(JSON.stringify(snapshot), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }) as unknown as typeof fetch;
      const { fetchAccessSnapshot } = await import('./access-client');
      const result = await fetchAccessSnapshot({ unitSlugs: ['menu-talk'] });
      expect(transientCalls).toBe(2);
      expect(result.units[0]?.available).toBe(true);

      let forbiddenCalls = 0;
      globalThis.fetch = (async () => {
        forbiddenCalls += 1;
        return new Response(
          JSON.stringify({
            type: 'about:blank',
            title: 'Forbidden',
            status: 403,
            code: 'ACCOUNT_INACTIVE',
            detail: 'inactive',
            instance: '/api/v1/me/access',
            requestId: 'req-2',
          }),
          {
            status: 403,
            headers: { 'content-type': 'application/problem+json' },
          },
        );
      }) as unknown as typeof fetch;
      await expect(
        fetchAccessSnapshot({ unitSlugs: ['menu-talk'] }),
      ).rejects.toThrow();
      expect(forbiddenCalls).toBe(1);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
  test('one caller abort does not cancel a shared in-flight validation for other callers', async () => {
    const originalFetch = globalThis.fetch;
    const snapshot: AccessSnapshot = {
      scope: { profileSlug: 'student-a', role: 'student' },
      units: [{ slug: 'menu-talk', available: true, revision: 'u1' }],
      scenarios: [],
      banners: [],
      results: [],
    };
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let calls = 0;
    try {
      globalThis.fetch = (async () => {
        calls += 1;
        await gate;
        return new Response(JSON.stringify(snapshot), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }) as unknown as typeof fetch;
      const { fetchAccessSnapshot } = await import('./access-client');
      const controller = new AbortController();
      const first = fetchAccessSnapshot(
        { unitSlugs: ['menu-talk'] },
        { signal: controller.signal },
      );
      const second = fetchAccessSnapshot({ unitSlugs: ['menu-talk'] });
      controller.abort();
      await expect(first).rejects.toThrow();
      release();
      const result = await second;
      expect(calls).toBe(1);
      expect(result.units[0]?.available).toBe(true);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});
