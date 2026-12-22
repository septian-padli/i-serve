import { describe, expect, test } from 'bun:test';
import { QueryClient } from '@tanstack/react-query';
import {
  CACHE_SYNC_CHANNEL,
  CACHE_SYNC_KEY,
  SESSION_SYNC_KEY,
  broadcastCacheInvalidation,
  createCacheSignalDeduplicator,
  getCacheSyncSourceId,
  parseCacheInvalidation,
  parseSessionEndedSignal,
  publishSessionEnded,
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
    expect(
      parseCacheInvalidation(message({ version: 2 }), 'this-tab'),
    ).toBeNull();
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
    expect(
      parseCacheInvalidation(message({ targets: [] }), 'this-tab'),
    ).toBeNull();
    expect(
      parseCacheInvalidation(message({ eventId: 'short' }), 'this-tab'),
    ).toBeNull();
    expect(
      parseCacheInvalidation(
        message({ eventId: 'bad event id with spaces' }),
        'this-tab',
      ),
    ).toBeNull();
    expect(
      parseCacheInvalidation(message({ payload: 'secret' }), 'this-tab'),
    ).toBeNull();
    expect(
      parseCacheInvalidation(
        message({
          targets: [
            { resource: 'result', sessionSlug: 'session-1', extra: 'secret' },
          ],
        }),
        'this-tab',
      ),
    ).toBeNull();
    expect(
      parseCacheInvalidation(
        message({
          scope: { profileSlug: 'student-a', role: 'student', extra: 1 },
        }),
        'this-tab',
      ),
    ).toBeNull();
    expect(
      parseCacheInvalidation(message({ eventId: 'event-0001' }), 'this-tab'),
    ).toEqual({
      version: 1,
      sourceId: 'other-tab',
      eventId: 'event-0001',
      scope,
      targets: [{ resource: 'result', sessionSlug: 'session-1' }],
    });
  });

  test('deduplicates repeated delivery by eventId but keeps distinct events', () => {
    const dedupe = createCacheSignalDeduplicator();
    const first = parseCacheInvalidation(
      message({ eventId: 'event-0001' }),
      'this-tab',
    );
    const duplicate = parseCacheInvalidation(
      message({ eventId: 'event-0001' }),
      'this-tab',
    );
    const second = parseCacheInvalidation(
      message({ eventId: 'event-0002' }),
      'this-tab',
    );
    const legacy = parseCacheInvalidation(message(), 'this-tab');
    expect(first).not.toBeNull();
    expect(duplicate).not.toBeNull();
    expect(second).not.toBeNull();
    expect(legacy).not.toBeNull();
    expect(dedupe(first!)).toBe(true);
    expect(dedupe(duplicate!)).toBe(false);
    expect(dedupe(second!)).toBe(true);
    expect(dedupe(legacy!)).toBe(true);
    expect(dedupe(legacy!)).toBe(true);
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
      broadcastCacheInvalidation(scope, [
        { resource: 'result', sessionSlug: 'session-1' },
      ]);
      expect(sent).toHaveLength(2);
      const [first, second] = sent as Array<Record<string, unknown>>;
      expect(first).toEqual({
        version: 1,
        sourceId: getCacheSyncSourceId(),
        eventId: expect.any(String),
        scope,
        targets: [{ resource: 'result', sessionSlug: 'session-1' }],
      });
      expect(second).toEqual({
        version: 1,
        sourceId: getCacheSyncSourceId(),
        eventId: expect.any(String),
        scope,
        targets: [{ resource: 'result', sessionSlug: 'session-1' }],
      });
      expect(first?.eventId).not.toBe(second?.eventId);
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
    const writes: string[] = [];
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
            writes.push(value);
          },
        },
      };
      testGlobals.BroadcastChannel = undefined;
      broadcastCacheInvalidation(scope, [
        { resource: 'result', sessionSlug: 'session-1' },
      ]);
      broadcastCacheInvalidation(scope, [
        { resource: 'result', sessionSlug: 'session-1' },
      ]);
      expect(stored.size).toBe(1);
      expect(writes).toHaveLength(2);
      expect(writes[0]).not.toBe(writes[1]);
      const raw = stored.get(CACHE_SYNC_KEY);
      expect(raw).toBeDefined();
      const parsed = parseCacheInvalidation(raw, 'this-tab');
      expect(parsed).toEqual({
        version: 1,
        sourceId: getCacheSyncSourceId(),
        eventId: expect.any(String),
        scope,
        targets: [{ resource: 'result', sessionSlug: 'session-1' }],
      });
      const first = parseCacheInvalidation(writes[0], 'this-tab');
      const second = parseCacheInvalidation(writes[1], 'this-tab');
      expect(first?.eventId).toBeDefined();
      expect(second?.eventId).toBeDefined();
      expect(first?.eventId).not.toBe(second?.eventId);
    } finally {
      testGlobals.window = originalWindow;
      testGlobals.BroadcastChannel = originalChannel;
    }
  });
  test('publishes session-ended marker for other tabs across sign-out paths', () => {
    const stored = new Map<string, string>();
    const testGlobals = globalThis as unknown as { window?: unknown };
    const originalWindow = testGlobals.window;
    try {
      testGlobals.window = {
        localStorage: {
          setItem: (key: string, value: string) => {
            stored.set(key, value);
          },
        },
      };
      publishSessionEnded();
      const raw = stored.get(SESSION_SYNC_KEY);
      expect(raw).toBeDefined();
      const parsed = JSON.parse(raw ?? '{}') as {
        version?: unknown;
        type?: unknown;
        eventId?: unknown;
        at?: unknown;
      };
      expect(parsed).toMatchObject({
        version: 1,
        type: 'logout',
        eventId: expect.any(String),
        at: expect.any(Number),
      });
      expect(parseSessionEndedSignal(raw)).toBe(true);
    } finally {
      testGlobals.window = originalWindow;
    }
  });
  test('emits distinct session-ended markers within the same millisecond', () => {
    const writes: string[] = [];
    const testGlobals = globalThis as unknown as { window?: unknown };
    const originalWindow = testGlobals.window;
    try {
      testGlobals.window = {
        localStorage: {
          setItem: (_key: string, value: string) => {
            writes.push(value);
          },
        },
      };
      publishSessionEnded();
      publishSessionEnded();
      expect(writes).toHaveLength(2);
      expect(writes[0]).not.toBe(writes[1]);
      expect(parseSessionEndedSignal(writes[0])).toBe(true);
      expect(parseSessionEndedSignal(writes[1])).toBe(true);
    } finally {
      testGlobals.window = originalWindow;
    }
  });
  test('rejects malformed, unknown, oversized and legacy session-ended markers', () => {
    for (const raw of [
      'not-json',
      '{}',
      JSON.stringify({
        version: 2,
        type: 'logout',
        eventId: 'event-1234',
        at: 1,
      }),
      JSON.stringify({
        version: 1,
        type: 'admin',
        eventId: 'event-1234',
        at: 1,
      }),
      JSON.stringify({ version: 1, type: 'logout', eventId: 'short', at: 1 }),
      JSON.stringify({
        version: 1,
        type: 'logout',
        eventId: 'event-1234',
        at: 'now',
      }),
      JSON.stringify({ type: 'logout', at: 1 }),
      JSON.stringify({
        version: 1,
        type: 'logout',
        eventId: 'event-1234',
        at: 1,
        extra: 'x'.repeat(201),
      }),
    ]) {
      expect(parseSessionEndedSignal(raw)).toBe(false);
    }
  });
});
