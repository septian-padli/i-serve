import { describe, expect, test } from 'bun:test';
import { QueryClient } from '@tanstack/react-query';
import {
  CACHE_SYNC_CHANNEL,
  CACHE_SYNC_KEY,
  broadcastCacheInvalidation,
  getCacheSyncSourceId,
  parseCacheInvalidation,
} from './cache-sync';
import { applyInvalidationTargets } from './invalidation';
import { createQueryClientForScope } from './query-client';
import { keys } from './keys';

const scope = { profileSlug: 'student-a', role: 'student' as const };

function message(overrides: Record<string, unknown> = {}) {
  return {
    version: 1,
    sourceId: 'other-tab',
    scope,
    targets: [{ resource: 'result', sessionSlug: 'session-1' }],
    ...overrides,
  };
}

describe('cross-tab cache invalidation signal', () => {
  test('accepts only minimal identifier payloads from other tabs', () => {
    const parsed = parseCacheInvalidation(
      JSON.stringify(message()),
      'this-tab',
    );
    expect(parsed).toEqual({
      version: 1,
      sourceId: 'other-tab',
      scope,
      targets: [{ resource: 'result', sessionSlug: 'session-1' }],
    });

    expect(parseCacheInvalidation(message(), 'other-tab')).toBeNull();
    expect(parseCacheInvalidation(message({ version: 2 }), 'this-tab')).toBeNull();
    expect(parseCacheInvalidation('not-json', 'this-tab')).toBeNull();
    expect(
      parseCacheInvalidation(
        message({ targets: [{ resource: 'unknown' }] }),
        'this-tab',
      ),
    ).toBeNull();
    expect(
      parseCacheInvalidation(
        message({
          targets: [{ resource: 'result', sessionSlug: 'x'.repeat(201) }],
        }),
        'this-tab',
      ),
    ).toBeNull();
    expect(
      parseCacheInvalidation(
        message({ scope: { profileSlug: 'student-a', role: 'admin' } }),
        'this-tab',
      ),
    ).toBeNull();
    expect(parseCacheInvalidation(message({ targets: [] }), 'this-tab')).toBeNull();
  });

  test('broadcasts via BroadcastChannel without payload data', () => {
    const sent: unknown[] = [];
    // Test-only globals; the browser runtime supplies these in production.
    const testGlobals = globalThis as unknown as {
      window?: unknown;
      BroadcastChannel?: unknown;
    };
    const originalWindow = testGlobals.window;
    const originalChannel = testGlobals.BroadcastChannel;
    try {
      testGlobals.window = {};
      testGlobals.BroadcastChannel = class {
        postMessage(value: unknown) {
          sent.push(value);
        }
        close() {}
      };
      broadcastCacheInvalidation(scope, [
        { resource: 'result', sessionSlug: 'session-1' },
      ]);
      expect(sent).toEqual([
        {
          version: 1,
          sourceId: getCacheSyncSourceId(),
          scope,
          targets: [{ resource: 'result', sessionSlug: 'session-1' }],
        },
      ]);
      expect(CACHE_SYNC_CHANNEL).toBe('iserve:cache-sync');
    } finally {
      testGlobals.window = originalWindow;
      testGlobals.BroadcastChannel = originalChannel;
    }
  });

  test('applies received targets to the matching scope only', async () => {
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const targetKey = keys.studentResultSummary('student-a', 'session-1');
    const otherAccountKey = keys.studentResultSummary('student-b', 'session-1');
    const otherResourceKey = keys.byResource('student-a', 'student', 'history');
    client.setQueryData(targetKey, { stale: true });
    client.setQueryData(otherAccountKey, { stale: true });
    client.setQueryData(otherResourceKey, { stale: true });

    await applyInvalidationTargets(client, scope, [
      { resource: 'result', sessionSlug: 'session-1' },
    ]);

    expect(client.getQueryState(targetKey)?.isInvalidated).toBe(true);
    expect(client.getQueryState(otherResourceKey)?.isInvalidated).toBe(true);
    expect(client.getQueryState(otherAccountKey)?.isInvalidated).toBe(false);
  });

  test('cancels an in-flight dependent refetch before invalidating', async () => {
    const client = createQueryClientForScope(scope);
    const targetKey = keys.studentResultSummary('student-a', 'session-1');
    let aborted = false;
    const resolvers: Array<() => void> = [];
    const pending = client.fetchQuery({
      queryKey: targetKey,
      queryFn: ({ signal }) =>
        new Promise<{ value: string }>((resolve) => {
          resolvers.push(() => resolve({ value: 'stale' }));
          signal.addEventListener('abort', () => {
            aborted = true;
          });
        }),
    });
    await Promise.resolve();
    await applyInvalidationTargets(client, scope, [
      { resource: 'result', sessionSlug: 'session-1' },
    ]);
    resolvers[0]?.();
    await pending.catch(() => undefined);
    expect(aborted).toBe(true);
    expect(client.getQueryData(targetKey)).toBeUndefined();
    expect(client.getQueryState(targetKey)?.isInvalidated).toBe(true);
  });

  test('falls back to localStorage when BroadcastChannel is unavailable', () => {
    const stored = new Map<string, string>();
    // Test-only globals; the browser runtime supplies these in production.
    const testGlobals = globalThis as unknown as {
      window?: unknown;
      BroadcastChannel?: unknown;
    };
    const originalWindow = testGlobals.window;
    const originalChannel = testGlobals.BroadcastChannel;
    try {
      testGlobals.window = {
        localStorage: {
          setItem: (key: string, value: string) => {
            stored.set(key, value);
          },
        },
      };
      testGlobals.BroadcastChannel = undefined;
      broadcastCacheInvalidation(scope, [
        { resource: 'result', sessionSlug: 'session-1' },
      ]);
      expect(stored.size).toBe(1);
      const raw = stored.get(CACHE_SYNC_KEY);
      expect(raw).toBeDefined();
      expect(parseCacheInvalidation(raw, 'this-tab')).toEqual({
        version: 1,
        sourceId: getCacheSyncSourceId(),
        scope,
        targets: [{ resource: 'result', sessionSlug: 'session-1' }],
      });
    } finally {
      testGlobals.window = originalWindow;
      testGlobals.BroadcastChannel = originalChannel;
    }
  });
});
