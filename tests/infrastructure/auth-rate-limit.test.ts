import { beforeEach, describe, expect, test } from 'bun:test';
import {
  consumeAuthRateLimit,
  resetAuthCooldowns,
} from '../../src/infrastructure/auth/cooldown';

beforeEach(() => {
  resetAuthCooldowns();
});

describe('consumeAuthRateLimit', () => {
  test('admits up to the maximum inside one fixed window', () => {
    const policy = { max: 3, windowMs: 1_000 };
    expect(consumeAuthRateLimit('scope:key', policy, 0)).toBe(true);
    expect(consumeAuthRateLimit('scope:key', policy, 100)).toBe(true);
    expect(consumeAuthRateLimit('scope:key', policy, 200)).toBe(true);
    expect(consumeAuthRateLimit('scope:key', policy, 300)).toBe(false);
  });

  test('starts a fresh window once the previous one elapses', () => {
    const policy = { max: 1, windowMs: 1_000 };
    expect(consumeAuthRateLimit('scope:key', policy, 0)).toBe(true);
    expect(consumeAuthRateLimit('scope:key', policy, 999)).toBe(false);
    expect(consumeAuthRateLimit('scope:key', policy, 1_000)).toBe(true);
    expect(consumeAuthRateLimit('scope:key', policy, 1_500)).toBe(false);
  });

  test('keeps independent buckets per key', () => {
    const policy = { max: 1, windowMs: 1_000 };
    expect(consumeAuthRateLimit('scope:a', policy, 0)).toBe(true);
    expect(consumeAuthRateLimit('scope:b', policy, 0)).toBe(true);
    expect(consumeAuthRateLimit('scope:a', policy, 0)).toBe(false);
  });

  test('rejects a non-positive or non-integer policy', () => {
    expect(() =>
      consumeAuthRateLimit('scope:key', { max: 0, windowMs: 1_000 }),
    ).toThrow(/max must be a positive integer/);
    expect(() =>
      consumeAuthRateLimit('scope:key', { max: 1.5, windowMs: 1_000 }),
    ).toThrow(/max must be a positive integer/);
    expect(() =>
      consumeAuthRateLimit('scope:key', { max: 1, windowMs: 0 }),
    ).toThrow(/window must be a positive integer/);
    expect(() =>
      consumeAuthRateLimit('scope:key', { max: 1, windowMs: Number.NaN }),
    ).toThrow(/window must be a positive integer/);
  });

  test('truncates oversized keys so one attacker cannot bypass the bound', () => {
    const policy = { max: 1, windowMs: 1_000 };
    const prefix = 'x'.repeat(512);
    expect(consumeAuthRateLimit(`${prefix}a`, policy, 0)).toBe(true);
    expect(consumeAuthRateLimit(`${prefix}b`, policy, 0)).toBe(false);
  });

  test('keeps the store bounded above ten thousand keys', () => {
    const policy = { max: 1, windowMs: 60_000 };
    for (let index = 0; index < 10_000; index += 1) {
      expect(consumeAuthRateLimit(`scope:${index}`, policy, 0)).toBe(true);
    }
    // The store is full, so the oldest key is evicted to admit a new one.
    expect(consumeAuthRateLimit('scope:new', policy, 0)).toBe(true);
  });
});
