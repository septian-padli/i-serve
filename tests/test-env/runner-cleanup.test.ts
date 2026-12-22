import { describe, expect, test } from 'bun:test';
import { runCleanupSequence } from '../../scripts/test/runner-cleanup';

function effects(
  overrides: Partial<Parameters<typeof runCleanupSequence>[0]> = {},
) {
  const calls: string[] = [];
  const reports: string[] = [];
  const base: Parameters<typeof runCleanupSequence>[0] = {
    label: 'run-suite unit',
    runRecordPath: '/state/runs/t1.json',
    childGone: true,
    databaseCreated: true,
    databaseName: 'iserve_qa_unit_abc_test',
    recordWritten: true,
    dropDatabase: async () => {
      calls.push('drop-database');
    },
    closeSmtp: async () => {
      calls.push('close-smtp');
    },
    closeAdmin: async () => {
      calls.push('close-admin');
    },
    clearRunRecord: () => {
      calls.push('clear-record');
      return true;
    },
    releaseLease: async () => {
      calls.push('release-lease');
      return true;
    },
    report: (message) => reports.push(message),
  };
  return {
    calls,
    reports,
    effects: { ...base, ...overrides },
  };
}

describe('runner cleanup sequence', () => {
  test('drops DB, clears record, then releases lease in order', async () => {
    const fixture = effects();
    const outcome = await runCleanupSequence(fixture.effects);

    expect(fixture.calls).toEqual([
      'drop-database',
      'close-smtp',
      'close-admin',
      'clear-record',
      'release-lease',
    ]);
    expect(outcome).toMatchObject({
      databaseDropped: true,
      recordCleared: true,
      leaseReleased: true,
      cleanupFailed: false,
    });
  });

  test('does not drop, clear or release when the child is not verified gone', async () => {
    const fixture = effects({ childGone: false });
    const outcome = await runCleanupSequence(fixture.effects);

    expect(fixture.calls).toEqual(['close-smtp', 'close-admin']);
    expect(outcome.databaseDropped).toBe(false);
    expect(outcome.recordCleared).toBe(false);
    expect(outcome.leaseReleased).toBe(false);
    expect(outcome.cleanupFailed).toBe(true);
    expect(fixture.reports.join('\n')).toMatch(/not verified gone/);
  });

  test('drop failure keeps record and lease and remains visible', async () => {
    const fixture = effects({
      dropDatabase: async () => {
        fixture.calls.push('drop-database');
        throw new Error('drop failed');
      },
    });
    const outcome = await runCleanupSequence(fixture.effects);

    expect(fixture.calls).toEqual([
      'drop-database',
      'close-smtp',
      'close-admin',
    ]);
    expect(fixture.calls).not.toContain('clear-record');
    expect(fixture.calls).not.toContain('release-lease');
    expect(outcome.cleanupFailed).toBe(true);
    expect(fixture.reports.join('\n')).toMatch(
      /failed to drop ephemeral database/,
    );
  });

  test('record clear failure blocks lease release', async () => {
    const fixture = effects({ clearRunRecord: () => false });
    const outcome = await runCleanupSequence(fixture.effects);

    expect(fixture.calls).toEqual([
      'drop-database',
      'close-smtp',
      'close-admin',
    ]);
    expect(outcome.recordCleared).toBe(false);
    expect(outcome.leaseReleased).toBe(false);
    expect(outcome.cleanupFailed).toBe(true);
  });

  test('lease release failure is reported and fails cleanup', async () => {
    const fixture = effects({
      releaseLease: async () => {
        fixture.calls.push('release-lease');
        return false;
      },
    });
    const outcome = await runCleanupSequence(fixture.effects);

    expect(fixture.calls).toEqual([
      'drop-database',
      'close-smtp',
      'close-admin',
      'clear-record',
      'release-lease',
    ]);
    expect(outcome.leaseReleased).toBe(false);
    expect(outcome.cleanupFailed).toBe(true);
    expect(fixture.reports.join('\n')).toMatch(/lease was retained/);
  });

  test('no database or record still releases the lease', async () => {
    const fixture = effects({
      databaseCreated: false,
      recordWritten: false,
      closeSmtp: undefined,
    });
    const outcome = await runCleanupSequence(fixture.effects);

    expect(fixture.calls).toEqual(['close-admin', 'release-lease']);
    expect(outcome.cleanupFailed).toBe(false);
  });
});
