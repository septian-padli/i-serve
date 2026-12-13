import { beforeEach, describe, expect, test } from 'bun:test';
import {
  consumeAuthCooldown,
  resetAuthCooldowns,
} from '../../src/infrastructure/auth/cooldown';

const WINDOW_MS = 60_000;

describe('consumeAuthCooldown', () => {
  beforeEach(() => {
    resetAuthCooldowns();
  });

  test('allows the first call, blocks a repeat, then allows after the window', () => {
    expect(consumeAuthCooldown('key', WINDOW_MS, 1_000)).toBe(true);
    expect(consumeAuthCooldown('key', WINDOW_MS, 1_000)).toBe(false);
    expect(consumeAuthCooldown('key', WINDOW_MS, 1_000 + WINDOW_MS - 1)).toBe(
      false,
    );
    expect(consumeAuthCooldown('key', WINDOW_MS, 1_000 + WINDOW_MS)).toBe(true);
  });

  test('tracks distinct keys independently', () => {
    expect(consumeAuthCooldown('a', WINDOW_MS, 5_000)).toBe(true);
    expect(consumeAuthCooldown('b', WINDOW_MS, 5_000)).toBe(true);
    expect(consumeAuthCooldown('a', WINDOW_MS, 5_000)).toBe(false);
    expect(consumeAuthCooldown('b', WINDOW_MS, 5_000)).toBe(false);
  });

  test('treats the exact window boundary as elapsed', () => {
    const start = 20_000;
    expect(consumeAuthCooldown('boundary', WINDOW_MS, start)).toBe(true);
    expect(consumeAuthCooldown('boundary', WINDOW_MS, start + WINDOW_MS)).toBe(
      true,
    );
  });

  test('measures the window from the last allowed call', () => {
    expect(consumeAuthCooldown('refresh', WINDOW_MS, 0)).toBe(true);
    expect(consumeAuthCooldown('refresh', WINDOW_MS, 30_000)).toBe(false);
    expect(consumeAuthCooldown('refresh', WINDOW_MS, WINDOW_MS)).toBe(true);
    expect(consumeAuthCooldown('refresh', WINDOW_MS, WINDOW_MS + 1)).toBe(
      false,
    );
  });
});

describe('resetAuthCooldowns', () => {
  beforeEach(() => {
    resetAuthCooldowns();
  });

  test('clears every recorded key', () => {
    expect(consumeAuthCooldown('one', WINDOW_MS, 10)).toBe(true);
    expect(consumeAuthCooldown('two', WINDOW_MS, 10)).toBe(true);

    resetAuthCooldowns();

    expect(consumeAuthCooldown('one', WINDOW_MS, 10)).toBe(true);
    expect(consumeAuthCooldown('two', WINDOW_MS, 10)).toBe(true);
  });
});
