import { describe, expect, test } from 'bun:test';
import type { SQL } from 'bun';
import {
  DEFAULT_QUEUE_BOSS_STARTUP_TIMEOUT_MS,
  QueueBossStartupTimeoutError,
  startQueueBoss,
  withQueueBossStartupTimeout,
} from '../../src/infrastructure/queue/boss';

describe('withQueueBossStartupTimeout', () => {
  test('resolves with the bootstrap result inside the budget', async () => {
    await expect(
      withQueueBossStartupTimeout(Promise.resolve('ready'), 1_000),
    ).resolves.toBe('ready');
  });

  test('propagates a bootstrap failure before the deadline', async () => {
    const failure = new Error('migration failed');
    await expect(
      withQueueBossStartupTimeout(Promise.reject(failure), 1_000),
    ).rejects.toBe(failure);
  });

  test('rejects with the timeout error once the budget expires', async () => {
    const never = new Promise<string>(() => undefined);
    try {
      await withQueueBossStartupTimeout(never, 20);
      throw new Error('expected the bootstrap to time out');
    } catch (error) {
      expect(error).toBeInstanceOf(QueueBossStartupTimeoutError);
      expect((error as Error).message).toContain('20ms');
    }
  });

  test('a late bootstrap rejection stays handled', async () => {
    const late = new Promise<string>((_resolve, reject) => {
      setTimeout(() => reject(new Error('arrived after the deadline')), 30);
    });
    await expect(withQueueBossStartupTimeout(late, 10)).rejects.toBeInstanceOf(
      QueueBossStartupTimeoutError,
    );
    // Give the loser enough time to reject; an unhandled rejection would fail
    // the test process rather than this assertion.
    await new Promise((resolve) => setTimeout(resolve, 50));
  });

  test('rejects a non-positive or fractional budget', () => {
    const sql = null as unknown as SQL;
    expect(() => startQueueBoss(sql, { startupTimeoutMs: 0 })).toThrow(
      /positive integer/,
    );
    expect(() => startQueueBoss(sql, { startupTimeoutMs: 1.5 })).toThrow(
      /positive integer/,
    );
  });

  test('defaults to a bounded budget', () => {
    expect(DEFAULT_QUEUE_BOSS_STARTUP_TIMEOUT_MS).toBeGreaterThan(0);
    expect(DEFAULT_QUEUE_BOSS_STARTUP_TIMEOUT_MS).toBeLessThanOrEqual(60_000);
  });
});
