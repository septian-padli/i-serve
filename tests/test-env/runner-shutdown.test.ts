import { describe, expect, test } from 'bun:test';
import {
  cleanupFailureExitCode,
  createRunnerShutdownController,
  signalExitCode,
  type RunnerChildProcess,
  type RunnerInterruptSignal,
} from '../../scripts/test/runner-shutdown';

function fakeChild(options: { ignoreSignals?: boolean } = {}) {
  const { promise: exited, resolve, reject } = Promise.withResolvers<number>();
  const kills: Array<RunnerInterruptSignal | 'SIGKILL'> = [];
  const child: RunnerChildProcess = {
    pid: 4242,
    kill(signal) {
      kills.push(signal);
      if (signal === 'SIGKILL' || !options.ignoreSignals) {
        resolve(0);
      }
    },
    exited,
  };
  return { child, kills, resolve, reject };
}

describe('runner shutdown controller', () => {
  test('maps signals and cleanup failures to stable exit codes', () => {
    expect(signalExitCode('SIGINT')).toBe(130);
    expect(signalExitCode('SIGTERM')).toBe(143);
    expect(cleanupFailureExitCode(0, false)).toBe(0);
    expect(cleanupFailureExitCode(0, true)).toBe(1);
    expect(cleanupFailureExitCode(2, true)).toBe(2);
    expect(cleanupFailureExitCode(130, true)).toBe(130);
  });

  test('forwards the first signal and keeps the original interruption', async () => {
    const fake = fakeChild();
    const controller = createRunnerShutdownController({ graceMs: 1_000 });
    controller.attach(fake.child);

    controller.signal('SIGINT');
    const result = await controller.ensureExited();

    expect(fake.kills).toEqual(['SIGINT']);
    expect(result).toEqual({
      exited: true,
      rejected: false,
      requiredSigkill: false,
    });
    expect(controller.interruptedSignal).toBe('SIGINT');
  });

  test('repeated signals do not duplicate shutdown and escalate once after grace', async () => {
    const fake = fakeChild({ ignoreSignals: true });
    // Bounded real grace is the behavior under test: 20ms keeps the check
    // deterministic without relying on a wall-clock race.
    const controller = createRunnerShutdownController({ graceMs: 20 });
    controller.attach(fake.child);

    controller.signal('SIGINT');
    controller.signal('SIGTERM');
    controller.signal('SIGINT');
    const result = await controller.ensureExited();

    expect(fake.kills).toEqual(['SIGINT', 'SIGINT', 'SIGKILL']);
    expect(result).toEqual({
      exited: true,
      rejected: false,
      requiredSigkill: true,
    });
    expect(controller.interruptedSignal).toBe('SIGINT');
    expect(controller.sigkillSent).toBe(true);
  });

  test('a child that already exited needs no signal', async () => {
    const fake = fakeChild({ ignoreSignals: true });
    fake.resolve(0);
    const controller = createRunnerShutdownController({ graceMs: 20 });
    controller.attach(fake.child);
    await Bun.sleep(0);

    const result = await controller.ensureExited();

    expect(fake.kills).toEqual([]);
    expect(result.exited).toBe(true);
  });

  test('a rejected child exit is reported and blocks verified cleanup', async () => {
    const fake = fakeChild({ ignoreSignals: true });
    fake.reject(new Error('spawn exit failed'));
    const controller = createRunnerShutdownController({ graceMs: 20 });
    controller.attach(fake.child);
    await Bun.sleep(0);

    const result = await controller.ensureExited();

    expect(result.rejected).toBe(true);
    expect(controller.childExitRejected).toBe(true);
  });

  test('kills an unresponsive real child after the bounded grace', async () => {
    const child = Bun.spawn(
      [
        process.execPath,
        '-e',
        "process.on('SIGTERM', () => {}); process.on('SIGINT', () => {}); process.stdout.write('ready\\n'); setInterval(() => {}, 1000);",
      ],
      { stdout: 'pipe', stderr: 'ignore', stdin: 'ignore' },
    );
    const controller = createRunnerShutdownController({ graceMs: 100 });
    controller.attach(child);
    try {
      const reader = child.stdout.getReader();
      await reader.read();
      reader.releaseLock();
      controller.signal('SIGTERM');
      const result = await controller.ensureExited();
      expect(result).toEqual({
        exited: true,
        rejected: false,
        requiredSigkill: true,
      });
      expect(() => process.kill(child.pid, 0)).toThrow();
    } finally {
      if (controller.childExited === false) {
        try {
          child.kill('SIGKILL');
        } catch {
          // Best-effort cleanup for the disposable test child.
        }
        await child.exited.catch(() => {});
      }
    }
  });
});
