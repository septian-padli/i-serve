import { describe, expect, test } from 'bun:test';
import type { AccessSnapshot } from '@/contracts/dto';
import {
  ACCESS_BATCH_LIMITS,
  AccessBatchCoordinator,
  AccessSnapshotValidationError,
  buildAccessQuery,
  filterAccessSnapshot,
  normalizeAccessRequest,
  parseAccessSnapshot,
  splitAccessRequest,
  validateChunkSnapshot,
  type AccessRequest,
} from './access-batch';
import { allRequestedAvailable, fetchAccessSnapshot } from './access-client';
import type { AccessValidationContext } from './access-batch-context';
import {
  resolveAuthorizedValidationState,
  validationDependencySignal,
} from './scoped-queries';

const BANNER_A = '01900000-0000-7000-8000-000000000001';
const BANNER_B = '01900000-0000-7000-8000-000000000002';
const RESULT_A = 'ses-aaaaaaaaaaaaaaaaaaaaaa';
const RESULT_B = 'ses-bbbbbbbbbbbbbbbbbbbbbb';
const scope = {
  profileSlug: 'usr-aaaaaaaaaaaaaaaaaaaaaa',
  role: 'student' as const,
};
const context: AccessValidationContext = {
  profileSlug: 'usr-aaaaaaaaaaaaaaaaaaaaaa',
  role: 'student',
  sessionGeneration: 'session-test',
  navigationKey: '/app/learning#0',
  trigger: 0,
};

function snapshotForQuery(
  query: string,
  requestScope: AccessSnapshot['scope'] = scope,
): AccessSnapshot {
  const params = new URLSearchParams(
    query.startsWith('?') ? query.slice(1) : query,
  );
  return {
    scope: requestScope,
    units: (params.get('unitSlugs')?.split(',') ?? [])
      .filter(Boolean)
      .map((slug) => ({ slug, available: true, revision: `rev-unit-${slug}` })),
    scenarios: (params.get('scenarioRefs')?.split(',') ?? [])
      .filter(Boolean)
      .map((ref) => {
        const [unitSlug, slug] = ref.split('/');
        return {
          unitSlug: unitSlug ?? '',
          slug: slug ?? '',
          available: true,
          revision: `rev-scenario-${ref}`,
        };
      }),
    banners: (params.get('bannerIds')?.split(',') ?? [])
      .filter(Boolean)
      .map((id) => ({ id, available: true })),
    results: (params.get('resultSlugs')?.split(',') ?? [])
      .filter(Boolean)
      .map((sessionSlug) => ({
        sessionSlug,
        available: true,
        finalized: true,
        revision: `rev-result-${sessionSlug}`,
      })),
  };
}

function deferred<T>() {
  return Promise.withResolvers<T>();
}

async function flushMicrotasks() {
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
}

describe('access request normalization and splitting', () => {
  test('deduplicates and sorts typed identifiers deterministically', () => {
    const normalized = normalizeAccessRequest({
      unitSlugs: ['menu-talk', 'alpha-unit', 'menu-talk', ''],
      scenarioRefs: [
        { unitSlug: 'menu-talk', scenarioSlug: 'ordering' },
        { unitSlug: 'alpha-unit', scenarioSlug: 'welcome' },
        { unitSlug: 'menu-talk', scenarioSlug: 'ordering' },
      ],
      bannerIds: [BANNER_B, BANNER_A, BANNER_A],
      resultSlugs: [RESULT_B, RESULT_A, RESULT_A],
    });
    expect(normalized.units).toEqual(['alpha-unit', 'menu-talk']);
    expect(normalized.scenarios).toEqual([
      { unitSlug: 'alpha-unit', scenarioSlug: 'welcome' },
      { unitSlug: 'menu-talk', scenarioSlug: 'ordering' },
    ]);
    expect(normalized.banners).toEqual([BANNER_A, BANNER_B]);
    expect(normalized.results).toEqual([RESULT_A, RESULT_B]);
    expect(
      buildAccessQuery({
        unitSlugs: normalized.units,
        scenarioRefs: normalized.scenarios,
        bannerIds: normalized.banners,
        resultSlugs: normalized.results,
      }),
    ).toContain('unitSlugs=alpha-unit%2Cmenu-talk');
  });

  test('splits over-limit categories without dropping identifiers and respects URL caps', () => {
    const units = Array.from(
      { length: 45 },
      (_, i) => `unit-${String(i).padStart(2, '0')}`,
    );
    const chunks = splitAccessRequest({ unitSlugs: units });
    expect(chunks.length).toBeGreaterThanOrEqual(3);
    const flattened = chunks.flatMap((chunk) => chunk.request.units);
    expect(flattened).toEqual(units);
    for (const chunk of chunks) {
      expect(chunk.request.units.length).toBeLessThanOrEqual(
        ACCESS_BATCH_LIMITS.maxIdentifiersPerCategory,
      );
      const url = new URL(`http://127.0.0.1${chunk.query}`);
      expect(
        (url.searchParams.get('unitSlugs') ?? '').length,
      ).toBeLessThanOrEqual(ACCESS_BATCH_LIMITS.maxEncodedCategoryChars);
      expect(chunk.query.length - 1).toBeLessThanOrEqual(
        ACCESS_BATCH_LIMITS.maxEncodedQueryChars,
      );
    }
  });

  test('packs multiple categories, enforces 512 encoded chars and keeps an oversized single identifier explicit', () => {
    const longBannerIds = Array.from(
      { length: 15 },
      (_, i) => `01900000-0000-7000-8000-${String(i).padStart(12, '0')}`,
    );
    const chunks = splitAccessRequest({
      unitSlugs: ['menu-talk'],
      bannerIds: longBannerIds,
      resultSlugs: [RESULT_A],
    });
    expect(chunks.flatMap((chunk) => chunk.request.units)).toEqual([
      'menu-talk',
    ]);
    expect(chunks.flatMap((chunk) => chunk.request.banners)).toEqual(
      [...longBannerIds].sort(),
    );
    expect(chunks.flatMap((chunk) => chunk.request.results)).toEqual([
      RESULT_A,
    ]);
    for (const chunk of chunks) {
      expect(chunk.query.length - 1).toBeLessThanOrEqual(
        ACCESS_BATCH_LIMITS.maxEncodedQueryChars,
      );
    }
    const oversize = 'a'.repeat(600);
    const explicit = splitAccessRequest({ unitSlugs: [oversize] });
    expect(explicit).toHaveLength(1);
    expect(explicit[0]?.request.units).toEqual([oversize]);
  });

  test('empty request produces one explicit empty validation chunk', () => {
    const chunks = splitAccessRequest({});
    expect(chunks).toHaveLength(1);
    expect(chunks[0]?.query).toBe('');
  });
});

describe('snapshot validation and filtering', () => {
  test('rejects malformed, wrong-scope, missing, extra and revisionless entries', () => {
    const good = snapshotForQuery('?unitSlugs=unit-a');
    expect(parseAccessSnapshot(good, context).units[0]?.slug).toBe('unit-a');
    expect(() =>
      parseAccessSnapshot({ ...good, scope: undefined }, context),
    ).toThrow(AccessSnapshotValidationError);
    expect(() =>
      parseAccessSnapshot(
        { ...good, scope: { profileSlug: 'student-b', role: 'student' } },
        context,
      ),
    ).toThrow();
    expect(() =>
      validateChunkSnapshot(
        snapshotForQuery('?unitSlugs=other-unit'),
        normalizeAccessRequest({ unitSlugs: ['unit-a'] }),
        context,
      ),
    ).toThrow(AccessSnapshotValidationError);
    expect(() =>
      validateChunkSnapshot(
        snapshotForQuery('?unitSlugs=unit-a,unit-b'),
        normalizeAccessRequest({ unitSlugs: ['unit-a'] }),
        context,
      ),
    ).toThrow(AccessSnapshotValidationError);
    expect(() =>
      validateChunkSnapshot(
        {
          ...good,
          units: [{ slug: 'unit-a', available: true, revision: null }],
        },
        normalizeAccessRequest({ unitSlugs: ['unit-a'] }),
        context,
      ),
    ).toThrow(AccessSnapshotValidationError);
  });

  test('filters a validated union snapshot to each subscriber exact typed identifiers', () => {
    const union = snapshotForQuery(
      `?unitSlugs=unit-a,unit-b&scenarioRefs=unit-a/ordering&bannerIds=${BANNER_A}&resultSlugs=${RESULT_A}`,
    );
    const left = filterAccessSnapshot(
      union,
      normalizeAccessRequest({ unitSlugs: ['unit-a'], bannerIds: [BANNER_A] }),
    );
    expect(left.units.map((entry) => entry.slug)).toEqual(['unit-a']);
    expect(left.scenarios).toEqual([]);
    expect(left.banners.map((entry) => entry.id)).toEqual([BANNER_A]);
    expect(left.results).toEqual([]);
    const right = filterAccessSnapshot(
      union,
      normalizeAccessRequest({
        unitSlugs: ['unit-b'],
        scenarioRefs: [{ unitSlug: 'unit-a', scenarioSlug: 'ordering' }],
        resultSlugs: [RESULT_A],
      }),
    );
    expect(right.units.map((entry) => entry.slug)).toEqual(['unit-b']);
    expect(right.scenarios).toHaveLength(1);
    expect(right.banners).toEqual([]);
    expect(right.results).toHaveLength(1);
  });

  test('mixed permitted and denied members never false-grant and remain fail-closed', () => {
    const mixed = snapshotForQuery('?unitSlugs=unit-a,unit-b');
    mixed.units[1] = { slug: 'unit-b', available: false, revision: null };
    const request = { unitSlugs: ['unit-a', 'unit-b'] };
    expect(allRequestedAvailable(mixed, request)).toBe(false);
    expect(allRequestedAvailable(mixed, { unitSlugs: ['unit-a'] })).toBe(true);
    const onlyA = filterAccessSnapshot(
      mixed,
      normalizeAccessRequest({ unitSlugs: ['unit-a'] }),
    );
    expect(onlyA.units).toEqual([
      { slug: 'unit-a', available: true, revision: 'rev-unit-unit-a' },
    ]);
  });
});

describe('AccessBatchCoordinator', () => {
  test('coalesces disjoint multi-category subscribers in one context and demultiplexes typed results', async () => {
    const calls: string[] = [];
    const coordinator = new AccessBatchCoordinator({
      transport: async (query) => {
        calls.push(query);
        return snapshotForQuery(query);
      },
    });
    const first = coordinator.fetch(
      {
        unitSlugs: ['unit-a'],
        scenarioRefs: [{ unitSlug: 'unit-a', scenarioSlug: 'ordering' }],
      },
      { context },
    );
    const second = coordinator.fetch(
      { unitSlugs: ['unit-a', 'unit-b'], bannerIds: [BANNER_A] },
      { context },
    );
    const [left, right] = await Promise.all([first, second]);
    expect(calls).toHaveLength(1);
    expect(new URL(`http://x${calls[0]}`).searchParams.get('unitSlugs')).toBe(
      'unit-a,unit-b',
    );
    expect(left.units.map((entry) => entry.slug)).toEqual(['unit-a']);
    expect(left.scenarios).toHaveLength(1);
    expect(left.banners).toEqual([]);
    expect(right.units.map((entry) => entry.slug)).toEqual([
      'unit-a',
      'unit-b',
    ]);
    expect(right.scenarios).toEqual([]);
    expect(right.banners.map((entry) => entry.id)).toEqual([BANNER_A]);
    expect(coordinator.pendingBatchCount).toBe(0);
    expect(coordinator.activeBatchCount).toBe(0);
  });

  test('never shares batches across account, role, session, navigation or trigger contexts', async () => {
    const calls: string[] = [];
    const coordinator = new AccessBatchCoordinator({
      transport: async (query) => {
        calls.push(query);
        if (query.includes('unit-a')) {
          return snapshotForQuery(query, {
            profileSlug: 'usr-aaaaaaaaaaaaaaaaaaaaaa',
            role: 'student',
          });
        }
        if (query.includes('unit-b')) {
          return snapshotForQuery(query, {
            profileSlug: 'usr-bbbbbbbbbbbbbbbbbbbbbb',
            role: 'student',
          });
        }
        return snapshotForQuery(query, {
          profileSlug: 'usr-aaaaaaaaaaaaaaaaaaaaaa',
          role: 'lecturer',
        });
      },
    });
    const contexts: Array<[AccessRequest, AccessValidationContext]> = [
      [{ unitSlugs: ['unit-a'] }, context],
      [
        { unitSlugs: ['unit-b'] },
        { ...context, profileSlug: 'usr-bbbbbbbbbbbbbbbbbbbbbb' },
      ],
      [{ unitSlugs: ['unit-c'] }, { ...context, role: 'lecturer' }],
      [
        { unitSlugs: ['unit-a'] },
        { ...context, sessionGeneration: 'other-session' },
      ],
      [
        { unitSlugs: ['unit-a'] },
        { ...context, navigationKey: '/app/other#1' },
      ],
      [{ unitSlugs: ['unit-a'] }, { ...context, trigger: 1 }],
    ];
    const results = await Promise.all(
      contexts.map(([request, ctx]) =>
        coordinator.fetch(request, { context: ctx }),
      ),
    );
    expect(calls).toHaveLength(contexts.length);
    expect(results).toHaveLength(contexts.length);
    expect(coordinator.activeBatchCount).toBe(0);
  });

  test('joins an in-flight batch only within the exact same fresh context', async () => {
    const gate = deferred<void>();
    const calls: string[] = [];
    const coordinator = new AccessBatchCoordinator({
      transport: async (query) => {
        calls.push(query);
        await gate.promise;
        return snapshotForQuery(query);
      },
    });
    const first = coordinator.fetch({ unitSlugs: ['unit-a'] }, { context });
    await flushMicrotasks();
    expect(calls).toHaveLength(1);
    const sameUnit = coordinator.fetch({ unitSlugs: ['unit-a'] }, { context });
    const emptyRevisit = coordinator.fetch({}, { context });
    await flushMicrotasks();
    expect(calls).toHaveLength(1);
    const differentEpoch = coordinator.fetch(
      { unitSlugs: ['unit-a'] },
      { context: { ...context, navigationKey: '/app/learning#1' } },
    );
    const disjoint = coordinator.fetch({ unitSlugs: ['unit-b'] }, { context });
    await flushMicrotasks();
    expect(calls).toHaveLength(3);
    gate.resolve();
    const [a, b, c, d, e] = await Promise.all([
      first,
      sameUnit,
      emptyRevisit,
      differentEpoch,
      disjoint,
    ]);
    expect(a.units.map((entry) => entry.slug)).toEqual(['unit-a']);
    expect(b.units.map((entry) => entry.slug)).toEqual(['unit-a']);
    expect(c.units).toEqual([]);
    expect(d.units.map((entry) => entry.slug)).toEqual(['unit-a']);
    expect(e.units.map((entry) => entry.slug)).toEqual(['unit-b']);
    expect(coordinator.activeBatchCount).toBe(0);
  });

  test('merges multiple chunks and returns every requested identifier', async () => {
    const units = Array.from(
      { length: 45 },
      (_, i) => `unit-${String(i).padStart(2, '0')}`,
    );
    const calls: string[] = [];
    const coordinator = new AccessBatchCoordinator({
      transport: async (query) => {
        calls.push(query);
        return snapshotForQuery(query);
      },
    });
    const snapshot = await coordinator.fetch({ unitSlugs: units }, { context });
    expect(calls.length).toBeGreaterThanOrEqual(3);
    expect(snapshot.units.map((entry) => entry.slug)).toEqual(units);
  });

  test('empty request validates scope in one explicit call and returns empty arrays', async () => {
    const calls: string[] = [];
    const coordinator = new AccessBatchCoordinator({
      transport: async (query) => {
        calls.push(query);
        return snapshotForQuery(query);
      },
    });
    const snapshot = await coordinator.fetch({}, { context });
    expect(calls).toEqual(['']);
    expect(snapshot.units).toEqual([]);
    expect(snapshot.scenarios).toEqual([]);
    expect(snapshot.banners).toEqual([]);
    expect(snapshot.results).toEqual([]);
    expect(snapshot.scope).toEqual(scope);
  });

  test('rejects a subscriber whose response is missing or malformed without granting it', async () => {
    const coordinator = new AccessBatchCoordinator({
      transport: async (query) => {
        const snapshot = snapshotForQuery(query);
        return { ...snapshot, units: [] };
      },
    });
    await expect(
      coordinator.fetch({ unitSlugs: ['unit-a'] }, { context }),
    ).rejects.toBeInstanceOf(AccessSnapshotValidationError);
    expect(coordinator.activeBatchCount).toBe(0);
  });

  test('aborting one queued subscriber does not poison another subscriber', async () => {
    const calls: string[] = [];
    const coordinator = new AccessBatchCoordinator({
      transport: async (query) => {
        calls.push(query);
        return snapshotForQuery(query);
      },
    });
    const controller = new AbortController();
    const aborted = coordinator.fetch(
      { unitSlugs: ['unit-a'] },
      { context, signal: controller.signal },
    );
    controller.abort();
    const survivor = coordinator.fetch({ unitSlugs: ['unit-b'] }, { context });
    await expect(aborted).rejects.toMatchObject({ name: 'AbortError' });
    const result = await survivor;
    expect(calls).toHaveLength(1);
    expect(new URL(`http://x${calls[0]}`).searchParams.get('unitSlugs')).toBe(
      'unit-b',
    );
    expect(result.units.map((entry) => entry.slug)).toEqual(['unit-b']);
  });

  test('aborting one in-flight subscriber keeps a shared chunk alive for another subscriber', async () => {
    const started = deferred<void>();
    const response = deferred<unknown>();
    let calls = 0;
    let transportSignal: AbortSignal | undefined;
    const coordinator = new AccessBatchCoordinator({
      transport: async (query, signal) => {
        calls += 1;
        transportSignal = signal;
        started.resolve();
        const payload = await response.promise;
        return payload || snapshotForQuery(query);
      },
    });
    const controller = new AbortController();
    const first = coordinator.fetch(
      { unitSlugs: ['unit-a'] },
      { context, signal: controller.signal },
    );
    const second = coordinator.fetch({ unitSlugs: ['unit-b'] }, { context });
    await started.promise;
    expect(calls).toBe(1);
    controller.abort();
    await expect(first).rejects.toMatchObject({ name: 'AbortError' });
    expect(transportSignal?.aborted).toBe(false);
    response.resolve(undefined);
    const result = await second;
    expect(result.units.map((entry) => entry.slug)).toEqual(['unit-b']);
    expect(coordinator.activeBatchCount).toBe(0);
  });

  test('a fresh subscriber does not inherit an aborted chunk while its transport settles', async () => {
    const started = deferred<void>();
    const response = deferred<unknown>();
    let calls = 0;
    const coordinator = new AccessBatchCoordinator({
      transport: async (query) => {
        calls += 1;
        if (calls === 1) {
          started.resolve();
          return response.promise;
        }
        return snapshotForQuery(query);
      },
    });
    const controller = new AbortController();
    const first = coordinator.fetch(
      { unitSlugs: ['unit-a'] },
      { context, signal: controller.signal },
    );
    await started.promise;
    controller.abort();
    await expect(first).rejects.toMatchObject({ name: 'AbortError' });
    const second = await coordinator.fetch(
      { unitSlugs: ['unit-b'] },
      { context },
    );
    expect(calls).toBe(2);
    expect(second.units.map((entry) => entry.slug)).toEqual(['unit-b']);
    response.resolve(snapshotForQuery('?unitSlugs=unit-a'));
    await flushMicrotasks();
    expect(coordinator.activeBatchCount).toBe(0);
  });
  test('aborting all subscribers aborts the underlying chunk and cleans up', async () => {
    const started = deferred<void>();
    let transportSignal: AbortSignal | undefined;
    const coordinator = new AccessBatchCoordinator({
      transport: (_query, signal) => {
        transportSignal = signal;
        started.resolve();
        return new Promise((_resolve, reject) => {
          signal?.addEventListener('abort', () =>
            reject(new DOMException('Aborted', 'AbortError')),
          );
        });
      },
    });
    const firstController = new AbortController();
    const secondController = new AbortController();
    const first = coordinator.fetch(
      { unitSlugs: ['unit-a'] },
      { context, signal: firstController.signal },
    );
    const second = coordinator.fetch(
      { unitSlugs: ['unit-b'] },
      { context, signal: secondController.signal },
    );
    await started.promise;
    firstController.abort();
    expect(transportSignal?.aborted).toBe(false);
    secondController.abort();
    expect(transportSignal?.aborted).toBe(true);
    await expect(first).rejects.toMatchObject({ name: 'AbortError' });
    await expect(second).rejects.toMatchObject({ name: 'AbortError' });
    await flushMicrotasks();
    expect(coordinator.activeBatchCount).toBe(0);
  });

  test('previous-visit abort cannot apply a late response to the next visit', async () => {
    const firstResponse = deferred<unknown>();
    let calls = 0;
    const coordinator = new AccessBatchCoordinator({
      transport: async (query, signal) => {
        calls += 1;
        if (calls === 1) {
          const payload = await firstResponse.promise;
          if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
          return payload;
        }
        return snapshotForQuery(query);
      },
    });
    const firstController = new AbortController();
    const first = coordinator.fetch(
      { unitSlugs: ['unit-a'] },
      { context, signal: firstController.signal },
    );
    await flushMicrotasks();
    firstController.abort();
    await expect(first).rejects.toMatchObject({ name: 'AbortError' });
    const second = await coordinator.fetch(
      { unitSlugs: ['unit-b'] },
      { context: { ...context, navigationKey: '/app/learning#1' } },
    );
    expect(second.units.map((entry) => entry.slug)).toEqual(['unit-b']);
    firstResponse.resolve(snapshotForQuery('?unitSlugs=unit-a'));
    await flushMicrotasks();
    expect(calls).toBe(2);
    expect(coordinator.activeBatchCount).toBe(0);
  });

  test('queued entries are bounded: the 32nd subscriber flushes synchronously without dropping anyone', async () => {
    const calls: string[] = [];
    const coordinator = new AccessBatchCoordinator({
      transport: async (query) => {
        calls.push(query);
        return snapshotForQuery(query);
      },
    });
    const subscribers = Array.from({ length: 32 }, (_, i) =>
      coordinator.fetch(
        { unitSlugs: [`unit-${String(i).padStart(2, '0')}`] },
        { context: { ...context, sessionGeneration: `cap-${i}` } },
      ),
    );
    // Each unique session context has one subscriber; use the same context
    // again in a second assertion below for actual cap behavior.
    await Promise.all(subscribers);
    expect(calls).toHaveLength(32);

    calls.length = 0;
    const capped: Promise<AccessSnapshot>[] = [];
    for (let i = 0; i < 31; i += 1) {
      capped.push(
        coordinator.fetch(
          { unitSlugs: [`capped-${String(i).padStart(2, '0')}`] },
          { context: { ...context, sessionGeneration: 'cap-shared' } },
        ),
      );
    }
    expect(calls).toHaveLength(0);
    capped.push(
      coordinator.fetch(
        { unitSlugs: ['capped-31'] },
        { context: { ...context, sessionGeneration: 'cap-shared' } },
      ),
    );
    // 32 union identifiers exceed the 20-per-category limit, so the immediate
    // flush starts two bounded chunks without waiting for a microtask.
    expect(calls).toHaveLength(2);
    const result = await Promise.all(capped);
    expect(result).toHaveLength(32);
    expect(result[0]?.units[0]?.slug).toBe('capped-00');
    expect(result[31]?.units[0]?.slug).toBe('capped-31');
  });

  test('flushes immediately at the queue cap and bounds in-flight chunk concurrency', async () => {
    const calls: string[] = [];
    const pending: Array<() => void> = [];
    const coordinator = new AccessBatchCoordinator({
      limits: { maxInFlightChunks: 2 },
      transport: (query) => {
        calls.push(query);
        const gate = deferred<void>();
        pending.push(() => gate.resolve());
        return gate.promise.then(() => snapshotForQuery(query));
      },
    });
    const units = Array.from(
      { length: 60 },
      (_, i) => `unit-${String(i).padStart(2, '0')}`,
    );
    const result = coordinator.fetch({ unitSlugs: units }, { context });
    await flushMicrotasks();
    expect(calls).toHaveLength(2);
    pending.shift()?.();
    await flushMicrotasks();
    expect(calls).toHaveLength(3);
    while (pending.length > 0) {
      pending.shift()?.();
      await flushMicrotasks();
    }
    const snapshot = await result;
    expect(snapshot.units).toHaveLength(60);
    expect(coordinator.activeBatchCount).toBe(0);
  });
});

describe('fetchAccessSnapshot with validation context', () => {
  test('retries one transient access failure with context and validates response', async () => {
    const originalFetch = globalThis.fetch;
    let calls = 0;
    const retrySnapshot = snapshotForQuery('?unitSlugs=unit-a');
    try {
      globalThis.fetch = (async () => {
        calls += 1;
        if (calls === 1) {
          return new Response(
            JSON.stringify({
              status: 503,
              code: 'TECHNICAL_FAILURE',
              detail: 'busy',
            }),
            {
              status: 503,
              headers: {
                'content-type': 'application/problem+json',
                'retry-after': '0',
              },
            },
          );
        }
        return new Response(JSON.stringify(retrySnapshot), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }) as unknown as typeof fetch;
      const result = await fetchAccessSnapshot(
        { unitSlugs: ['unit-a'] },
        { context: { ...context, sessionGeneration: 'retry-session' } },
      );
      expect(calls).toBe(2);
      expect(result.units[0]?.slug).toBe('unit-a');
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  test('abort during transient retry rejects promptly without a second request', async () => {
    const originalFetch = globalThis.fetch;
    let calls = 0;
    const fetchStarted = deferred<void>();
    try {
      globalThis.fetch = (async () => {
        calls += 1;
        fetchStarted.resolve();
        return new Response(
          JSON.stringify({
            status: 503,
            code: 'TECHNICAL_FAILURE',
            detail: 'busy',
          }),
          {
            status: 503,
            headers: {
              'content-type': 'application/problem+json',
              'retry-after': '30',
            },
          },
        );
      }) as unknown as typeof fetch;
      const controller = new AbortController();
      const request = fetchAccessSnapshot(
        { unitSlugs: ['unit-a'] },
        {
          context: { ...context, sessionGeneration: 'retry-abort-session' },
          signal: controller.signal,
        },
      );
      await fetchStarted.promise;
      controller.abort();
      await expect(request).rejects.toMatchObject({ name: 'AbortError' });
      expect(calls).toBe(1);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});

describe('validation dependency signal', () => {
  test('is stable for equivalent canonical dependencies and changes on filter changes', () => {
    expect(validationDependencySignal([])).toBe('[]');
    expect(validationDependencySignal([undefined, null])).toBe(
      validationDependencySignal([undefined, null]),
    );
    expect(validationDependencySignal(['a', 1])).not.toBe(
      validationDependencySignal(['a', 2]),
    );
  });
});

describe('authorized validation state resolution', () => {
  const scopeKey = '["lecturer","dashboard"]\u0000[]';

  test('keeps validated content mounted in background when trigger increments for the same scope', () => {
    const resolved = resolveAuthorizedValidationState({
      validation: { state: 'ok', key: scopeKey, trigger: 0 },
      validationScopeKey: scopeKey,
      validationTrigger: 1,
      hasCachedEnvelope: true,
    });
    expect(resolved).toEqual({
      currentValidation: { state: 'ok', key: scopeKey, trigger: 1 },
      isBackgroundRevalidating: true,
    });
  });

  test('hides cached content until validated on scope changes, fresh mounts or prior errors', () => {
    const onScopeChange = resolveAuthorizedValidationState({
      validation: { state: 'ok', key: 'previous-scope', trigger: 0 },
      validationScopeKey: scopeKey,
      validationTrigger: 0,
      hasCachedEnvelope: true,
    });
    expect(onScopeChange.isBackgroundRevalidating).toBe(false);
    expect(onScopeChange.currentValidation.state).toBe('pending');

    const afterBfcacheReset = resolveAuthorizedValidationState({
      validation: { state: 'idle', key: '', trigger: -1 },
      validationScopeKey: scopeKey,
      validationTrigger: 1,
      hasCachedEnvelope: true,
    });
    expect(afterBfcacheReset.isBackgroundRevalidating).toBe(false);
    expect(afterBfcacheReset.currentValidation.state).toBe('pending');

    const afterErrorRetry = resolveAuthorizedValidationState({
      validation: {
        state: 'error',
        key: scopeKey,
        trigger: 0,
        error: new Error('offline'),
      },
      validationScopeKey: scopeKey,
      validationTrigger: 1,
      hasCachedEnvelope: true,
    });
    expect(afterErrorRetry.isBackgroundRevalidating).toBe(false);
    expect(afterErrorRetry.currentValidation.state).toBe('pending');
  });
});
