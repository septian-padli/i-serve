import { afterEach, describe, expect, test } from 'bun:test';
import { QueryClient } from '@tanstack/react-query';
import {
  INTENT_PREFETCH_MAX_AGE_MS,
  cancelIntentPrefetch,
  consumeIntentPrefetch,
  isCachedQueryFresh,
  isIntentPrefetchAllowed,
  startIntentPrefetch,
} from './intent-prefetch';

const originalNow = Date.now;
afterEach(() => {
  Date.now = originalNow;
});

describe('intent prefetch safety', () => {
  test('skips hidden tabs, offline, save-data, reduced-data and slow networks', () => {
    expect(
      isIntentPrefetchAllowed({
        visibilityState: 'visible',
        online: true,
        effectiveType: '4g',
      }),
    ).toBe(true);
    expect(
      isIntentPrefetchAllowed({ visibilityState: 'hidden', online: true }),
    ).toBe(false);
    expect(
      isIntentPrefetchAllowed({ visibilityState: 'visible', online: false }),
    ).toBe(false);
    expect(
      isIntentPrefetchAllowed({ visibilityState: 'visible', saveData: true }),
    ).toBe(false);
    expect(
      isIntentPrefetchAllowed({
        visibilityState: 'visible',
        prefersReducedData: true,
      }),
    ).toBe(false);
    expect(
      isIntentPrefetchAllowed({
        visibilityState: 'visible',
        effectiveType: '3g',
      }),
    ).toBe(false);
    expect(
      isIntentPrefetchAllowed({
        visibilityState: 'visible',
        effectiveType: '2g',
      }),
    ).toBe(false);
  });

  test('deduplicates identical in-flight prefetches and hands data to one consumer', async () => {
    const client = new QueryClient();
    let calls = 0;
    let release: (value: string) => void = () => undefined;
    const gate = new Promise<string>((resolve) => {
      release = resolve;
    });
    const fetcher = ({ signal }: { signal: AbortSignal }) => {
      calls += 1;
      signal.addEventListener('abort', () => undefined);
      return gate;
    };
    const key = ['intent', 'unit-a'];
    startIntentPrefetch(client, key, fetcher);
    startIntentPrefetch(client, key, fetcher);
    expect(calls).toBe(1);
    const consumed = consumeIntentPrefetch<string>(client, key);
    expect(consumed).not.toBeNull();
    release('payload');
    expect(await consumed).toBe('payload');
    expect(consumeIntentPrefetch<string>(client, key)).toBeNull();
  });

  test('keeps at most one unconsumed speculative fetch per QueryClient', () => {
    const client = new QueryClient();
    const keyA = ['intent', 'active-a'];
    const keyB = ['intent', 'active-b'];
    let abortedA = false;
    startIntentPrefetch(client, keyA, ({ signal }) => {
      signal.addEventListener('abort', () => {
        abortedA = true;
      });
      return new Promise<string>(() => undefined);
    });
    startIntentPrefetch(client, keyB, async () => 'b');
    expect(abortedA).toBe(true);
    expect(consumeIntentPrefetch(client, keyA)).toBeNull();
    expect(consumeIntentPrefetch(client, keyB)).not.toBeNull();
  });

  test('does not abort a prefetch already handed to a consumer', async () => {
    const client = new QueryClient();
    const keyA = ['intent', 'consumed-a'];
    const keyB = ['intent', 'consumed-b'];
    let abortedA = false;
    const { promise: promiseA, resolve: releaseA } =
      Promise.withResolvers<string>();
    startIntentPrefetch(client, keyA, ({ signal }) => {
      signal.addEventListener('abort', () => {
        abortedA = true;
      });
      return promiseA;
    });
    const consumedA = consumeIntentPrefetch<string>(client, keyA);
    expect(consumedA).not.toBeNull();
    startIntentPrefetch(client, keyB, async () => 'b');
    expect(abortedA).toBe(false);
    releaseA('a');
    expect(await consumedA).toBe('a');
  });

  test('cancels an unconsumed in-flight request and never reuses it', async () => {
    const client = new QueryClient();
    let aborted = false;
    let calls = 0;
    const fetcher = ({ signal }: { signal: AbortSignal }) => {
      calls += 1;
      return new Promise<string>((_resolve, reject) => {
        signal.addEventListener('abort', () => {
          aborted = true;
          reject(new DOMException('Aborted', 'AbortError'));
        });
      });
    };
    const key = ['intent', 'unit-b'];
    startIntentPrefetch(client, key, fetcher);
    cancelIntentPrefetch(client, key);
    expect(aborted).toBe(true);
    expect(calls).toBe(1);
    expect(consumeIntentPrefetch(client, key)).toBeNull();
  });

  test('discards expired prefetched data instead of serving it', async () => {
    const client = new QueryClient();
    let aborted = false;
    const key = ['intent', 'unit-c'];
    startIntentPrefetch(client, key, async ({ signal }) => {
      signal.addEventListener('abort', () => {
        aborted = true;
      });
      return 'stale';
    });
    Date.now = () => originalNow() + INTENT_PREFETCH_MAX_AGE_MS + 1;
    expect(consumeIntentPrefetch(client, key)).toBeNull();
    expect(aborted).toBe(true);
  });

  test('failed prefetch is removed so the destination can retry once', async () => {
    const client = new QueryClient();
    let calls = 0;
    const key = ['intent', 'unit-d'];
    const fetcher = async () => {
      calls += 1;
      throw new Error('temporary');
    };
    startIntentPrefetch(client, key, fetcher);
    const consumed = consumeIntentPrefetch(client, key);
    expect(consumed).not.toBeNull();
    await expect(consumed).rejects.toThrow('temporary');
    await Promise.resolve();
    expect(consumeIntentPrefetch(client, key)).toBeNull();
    startIntentPrefetch(client, key, async () => 'recovered');
    expect(calls).toBe(1);
    expect(await consumeIntentPrefetch<string>(client, key)).toBe('recovered');
  });

  test('fresh validated cache entries suppress duplicate prefetch', async () => {
    const client = new QueryClient();
    const key = ['intent', 'unit-e'];
    expect(isCachedQueryFresh(client, key, 'publishedContent')).toBe(false);
    client.setQueryData(key, { value: { slug: 'unit-e' } });
    expect(isCachedQueryFresh(client, key, 'publishedContent')).toBe(true);
    await client.invalidateQueries({ queryKey: key });
    expect(isCachedQueryFresh(client, key, 'publishedContent')).toBe(false);
  });
});
