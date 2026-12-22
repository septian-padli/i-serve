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

  test('record clear error blocks lease release and stays visible', async () => {
    const fixture = effects({
      runRecordPath: '/state/runs/t2.json',
      clearRunRecord: () => {
        fixture.calls.push('clear-record');
        throw new Error(
          'run record /state/runs/t2.json does not match configured slot t2',
        );
      },
    });
    const outcome = await runCleanupSequence(fixture.effects);

    expect(fixture.calls).toEqual([
      'drop-database',
      'close-smtp',
      'close-admin',
      'clear-record',
    ]);
    expect(outcome.recordCleared).toBe(false);
    expect(outcome.leaseReleased).toBe(false);
    expect(outcome.cleanupFailed).toBe(true);
    expect(fixture.reports.join('\n')).toMatch(
      /failed to clear run record .*does not match configured slot t2/,
    );
    expect(fixture.reports.join('\n')).toMatch(/lease was retained/);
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

  test('releases managed port reservation before clearing record and lease', async () => {
    const fixture = effects({
      clearRunRecord: () => {
        fixture.calls.push('clear-record');
        return true;
      },
      releasePortReservation: () => {
        fixture.calls.push('release-reservation');
        return true;
      },
    });
    const outcome = await runCleanupSequence(fixture.effects);

    expect(fixture.calls).toEqual([
      'drop-database',
      'close-smtp',
      'close-admin',
      'release-reservation',
      'clear-record',
      'release-lease',
    ]);
    expect(outcome.portReservationReleased).toBe(true);
    expect(outcome.cleanupFailed).toBe(false);
  });

  test('keeps reservation, record and lease when child is not verified gone', async () => {
    const fixture = effects({
      childGone: false,
      releasePortReservation: () => {
        fixture.calls.push('release-reservation');
        return true;
      },
    });
    const outcome = await runCleanupSequence(fixture.effects);

    expect(fixture.calls).toEqual(['close-smtp', 'close-admin']);
    expect(outcome.portReservationReleased).toBe(false);
    expect(outcome.recordCleared).toBe(false);
    expect(outcome.leaseReleased).toBe(false);
    expect(fixture.reports.join('\n')).toMatch(
      /skipped release of the managed port reservation/,
    );
  });

  test('keeps reservation, record and lease when database drop fails', async () => {
    const fixture = effects({
      dropDatabase: async () => {
        fixture.calls.push('drop-database');
        throw new Error('drop failed');
      },
      releasePortReservation: () => {
        fixture.calls.push('release-reservation');
        return true;
      },
    });
    const outcome = await runCleanupSequence(fixture.effects);

    expect(fixture.calls).toEqual([
      'drop-database',
      'close-smtp',
      'close-admin',
    ]);
    expect(outcome.portReservationReleased).toBe(false);
    expect(outcome.cleanupFailed).toBe(true);
  });

  test('record clear failure keeps record and lease after reservation release', async () => {
    const fixture = effects({
      clearRunRecord: () => {
        fixture.calls.push('clear-record');
        return false;
      },
      releasePortReservation: () => {
        fixture.calls.push('release-reservation');
        return true;
      },
    });
    const outcome = await runCleanupSequence(fixture.effects);

    expect(fixture.calls).toEqual([
      'drop-database',
      'close-smtp',
      'close-admin',
      'release-reservation',
      'clear-record',
    ]);
    expect(outcome.portReservationReleased).toBe(true);
    expect(outcome.recordCleared).toBe(false);
    expect(outcome.leaseReleased).toBe(false);
    expect(outcome.cleanupFailed).toBe(true);
    expect(fixture.reports.join('\n')).toMatch(/run record .* was not cleared/);
  });

  test('reservation release failure retains record and blocks lease release', async () => {
    const fixture = effects({
      clearRunRecord: () => {
        fixture.calls.push('clear-record');
        return true;
      },
      releasePortReservation: () => {
        fixture.calls.push('release-reservation');
        return false;
      },
    });
    const outcome = await runCleanupSequence(fixture.effects);

    expect(fixture.calls).toEqual([
      'drop-database',
      'close-smtp',
      'close-admin',
      'release-reservation',
    ]);
    expect(outcome.portReservationReleased).toBe(false);
    expect(outcome.recordCleared).toBe(false);
    expect(outcome.leaseReleased).toBe(false);
    expect(outcome.cleanupFailed).toBe(true);
    expect(fixture.reports.join('\n')).toMatch(
      /failed to release the managed port reservation/,
    );
  });
});
