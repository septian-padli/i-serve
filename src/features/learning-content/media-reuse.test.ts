import { describe, expect, test } from 'bun:test';
import {
  computeTtsReuseFingerprint,
  metadataMatchesTtsReuse,
} from '../../infrastructure/ai/tts/reuse';
import {
  SignedReadUrlResolver,
  buildSignedReadUrlKey,
} from './signed-audio-url-resolver';
import { isSignedReadUrlUsable } from '../../lib/media/signed-read-url';

const identity = {
  provider: 'mock-tts',
  model: 'mock-tts-v1',
  voiceKey: 'en-us-reference',
  locale: 'en-US',
  format: 'audio/wav',
  revision: 'v1',
  settings: { sampleRate: 24000 },
};

describe('reference TTS reuse identity', () => {
  const metadata = {
    reuseFingerprint: computeTtsReuseFingerprint({
      text: 'Reservation',
      scopeUnitSlug: 'unit-a',
      identity,
    }),
    scopeUnitSlug: 'unit-a',
    synthesisIdentity: identity,
  };

  test('matches only exact text, unit, and synthesis identity', () => {
    expect(
      metadataMatchesTtsReuse({
        metadata,
        text: 'Reservation',
        scopeUnitSlug: 'unit-a',
      }),
    ).toBe(true);
    expect(
      metadataMatchesTtsReuse({
        metadata,
        text: 'Reservations',
        scopeUnitSlug: 'unit-a',
      }),
    ).toBe(false);
    expect(
      metadataMatchesTtsReuse({
        metadata,
        text: 'Reservation',
        scopeUnitSlug: 'unit-b',
      }),
    ).toBe(false);
  });

  test('rejects legacy or partial metadata and changed settings', () => {
    expect(
      metadataMatchesTtsReuse({
        metadata: { provider: 'mock-tts' },
        text: 'Reservation',
        scopeUnitSlug: 'unit-a',
      }),
    ).toBe(false);
    expect(
      metadataMatchesTtsReuse({
        metadata: {
          ...metadata,
          synthesisIdentity: { ...identity, voiceKey: 'other' },
        },
        text: 'Reservation',
        scopeUnitSlug: 'unit-a',
      }),
    ).toBe(false);
    expect(
      computeTtsReuseFingerprint({
        text: 'Reservation',
        scopeUnitSlug: 'unit-a',
        identity: { ...identity, settings: { sampleRate: 16000 } },
      }),
    ).not.toBe(metadata.reuseFingerprint);
  });
});

describe('signed read URL reuse', () => {
  test('reuses within expiry margin and misses after expiry or key change', async () => {
    let now = 1_000_000;
    const resolver = new SignedReadUrlResolver({
      now: () => now,
      safetyMarginMs: 60_000,
    });
    let signCalls = 0;
    const sign = async () => {
      signCalls += 1;
      return {
        url: `https://storage.local/obj?expires=${now + 15 * 60_000}`,
        expiresAt: new Date(now + 15 * 60_000),
        contentType: 'audio/wav',
      };
    };
    const key = buildSignedReadUrlKey({
      policyVersion: 'v1',
      scope: 'activity:session-1:1',
      studentId: 'student-a',
      assetId: 'asset-1',
      objectKey: 'key-1',
      contentType: 'audio/wav',
    });
    const first = await resolver.resolve(key, sign);
    now += 10 * 60_000;
    const second = await resolver.resolve(key, sign);
    expect(signCalls).toBe(1);
    expect(second.url).toBe(first.url);
    const otherScope = await resolver.resolve(
      buildSignedReadUrlKey({
        policyVersion: 'v1',
        scope: 'activity:session-2:1',
        studentId: 'student-a',
        assetId: 'asset-1',
        objectKey: 'key-1',
        contentType: 'audio/wav',
      }),
      sign,
    );
    expect(signCalls).toBe(2);
    expect(otherScope.url).not.toBe(first.url);
    now += 4 * 60_000;
    await resolver.resolve(key, sign);
    expect(signCalls).toBe(3);
  });

  test('dedupes concurrent misses and never reuses near-expiry URLs', async () => {
    let now = 2_000_000;
    const resolver = new SignedReadUrlResolver({
      now: () => now,
      safetyMarginMs: 60_000,
    });
    let signCalls = 0;
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const sign = async () => {
      signCalls += 1;
      await gate;
      return {
        url: 'https://storage.local/obj',
        expiresAt: new Date(now + 15 * 60_000),
        contentType: 'audio/wav',
      };
    };
    const first = resolver.resolve('key', sign);
    const second = resolver.resolve('key', sign);
    release();
    const [a, b] = await Promise.all([first, second]);
    expect(signCalls).toBe(1);
    expect(a.url).toBe(b.url);
    now += 14 * 60_000 + 1;
    await resolver.resolve('key', sign);
    expect(signCalls).toBe(2);
  });

  test('client rejects expired, mismatched, and malformed signed URLs', () => {
    const now = Date.parse('2026-12-21T00:00:00.000Z');
    const goodExpiry = new Date(now + 5 * 60_000).toISOString();
    const goodMs = now + 5 * 60_000;
    expect(
      isSignedReadUrlUsable({
        url: `https://storage.local/audio?expires=${goodMs}`,
        expiresAt: goodExpiry,
        now,
      }),
    ).toBe(true);
    expect(
      isSignedReadUrlUsable({
        url: `https://storage.local/audio?expires=${goodMs + 1}`,
        expiresAt: goodExpiry,
        now,
      }),
    ).toBe(false);
    expect(
      isSignedReadUrlUsable({
        url: 'https://storage.local/audio',
        expiresAt: new Date(now + 30_000).toISOString(),
        now,
      }),
    ).toBe(false);
    expect(
      isSignedReadUrlUsable({
        url: 'javascript:alert(1)',
        expiresAt: goodExpiry,
        now,
      }),
    ).toBe(false);
  });
});
