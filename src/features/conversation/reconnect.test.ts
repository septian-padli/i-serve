import { describe, expect, test } from 'bun:test';
import { createReconnectController } from './reconnect';

function setup(attempt: () => Promise<void> = async () => {}) {
  const log = { attempts: [] as number[], giveUps: 0 };
  const controller = createReconnectController({
    attempt,
    onAttempt: (n) => log.attempts.push(n),
    onGiveUp: () => {
      log.giveUps += 1;
    },
    delaysMs: [5, 5, 5],
    readyTimeoutMs: 20,
  });
  return { controller, log };
}

describe('createReconnectController', () => {
  test('rejected attempts stop after the limit and give up once', async () => {
    const { controller, log } = setup(() => Promise.reject(new Error('no')));
    controller.connectionLost();
    await Bun.sleep(80);
    controller.connectionLost();
    await Bun.sleep(20);
    expect(log).toEqual({ attempts: [1, 2, 3], giveUps: 1 });
  });

  test('duplicate connectionLost while waiting does not burn attempts', async () => {
    const { controller, log } = setup();
    controller.connectionLost();
    controller.connectionLost();
    controller.connectionLost();
    await Bun.sleep(12);
    expect(log.attempts).toEqual([1]);
    controller.stop();
  });

  test('a drop before connected fails the attempt; connected resets', async () => {
    const { controller, log } = setup();
    controller.connectionLost();
    await Bun.sleep(12);
    controller.connectionLost();
    await Bun.sleep(12);
    expect(log.attempts).toEqual([1, 2]);
    controller.connected();
    await Bun.sleep(40);
    expect(log.attempts).toEqual([1, 2]);
    controller.connectionLost();
    await Bun.sleep(12);
    expect(log.attempts).toEqual([1, 2, 1]);
    controller.stop();
  });

  test('ready timeout fails attempts until it gives up', async () => {
    const { controller, log } = setup();
    controller.connectionLost();
    await Bun.sleep(130);
    expect(log).toEqual({ attempts: [1, 2, 3], giveUps: 1 });
  });

  test('stop cancels and ignores later drops until retry', async () => {
    const { controller, log } = setup();
    controller.connectionLost();
    controller.stop();
    controller.connectionLost();
    await Bun.sleep(20);
    expect(log.attempts).toEqual([]);
    controller.retry();
    await Bun.sleep(12);
    expect(log.attempts).toEqual([1]);
    controller.stop();
    await Bun.sleep(40);
    expect(log).toEqual({ attempts: [1], giveUps: 0 });
  });
});
