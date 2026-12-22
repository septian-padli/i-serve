export interface CleanupSequenceEffects {
  label: string;
  runRecordPath: string;
  childGone: boolean;
  databaseCreated: boolean;
  databaseName: string;
  recordWritten: boolean;
  dropDatabase(): Promise<void>;
  closeSmtp?: () => Promise<void>;
  closeAdmin(): Promise<void>;
  /**
   * Releases the run's managed E2E ephemeral port reservation after process
   * and database cleanup are verified, before clearing the run record/lease.
   * Returning false or throwing keeps the record and lease for recovery.
   */
  releasePortReservation?: () => boolean | Promise<boolean>;
  clearRunRecord(): boolean;
  releaseLease(): Promise<boolean>;
  report(message: string): void;
}

export interface CleanupSequenceOutcome {
  databaseDropped: boolean;
  portReservationReleased: boolean;
  recordCleared: boolean;
  leaseReleased: boolean;
  cleanupFailed: boolean;
  steps: string[];
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Runs post-child cleanup in the required order: optional database drop,
 * auxiliary resource close, token-verified run-record clear, then lease
 * release. A failed child verification, drop, record clear or lease release
 * keeps the lease/record for next-run recovery and is reported as a cleanup
 * failure.
 */
export async function runCleanupSequence(
  effects: CleanupSequenceEffects,
): Promise<CleanupSequenceOutcome> {
  const steps: string[] = [];
  let cleanupFailed = false;
  let databaseDropped = !effects.databaseCreated;
  let portReservationReleased = effects.releasePortReservation === undefined;

  if (effects.databaseCreated) {
    steps.push('drop-database');
    if (!effects.childGone) {
      databaseDropped = false;
      cleanupFailed = true;
      effects.report(
        `${effects.label}: skipped drop of ephemeral database ${effects.databaseName} because the test child is not verified gone; keeping lease and run record ${effects.runRecordPath}`,
      );
    } else {
      try {
        await effects.dropDatabase();
        databaseDropped = true;
      } catch (error) {
        databaseDropped = false;
        cleanupFailed = true;
        effects.report(
          `${effects.label}: failed to drop ephemeral database ${effects.databaseName}: ${messageOf(error)}; keeping lease and run record ${effects.runRecordPath} for recovery`,
        );
      }
    }
  }

  if (effects.closeSmtp !== undefined) {
    steps.push('close-smtp');
    try {
      await effects.closeSmtp();
    } catch (error) {
      cleanupFailed = true;
      effects.report(
        `${effects.label}: failed to close test SMTP server: ${messageOf(error)}`,
      );
    }
  }

  steps.push('close-admin');
  try {
    await effects.closeAdmin();
  } catch (error) {
    cleanupFailed = true;
    effects.report(
      `${effects.label}: failed to close maintenance SQL connection: ${messageOf(error)}`,
    );
  }

  if (effects.releasePortReservation !== undefined) {
    steps.push('release-port-reservation');
    if (!effects.childGone || !databaseDropped) {
      portReservationReleased = false;
      cleanupFailed = true;
      effects.report(
        `${effects.label}: skipped release of the managed port reservation because cleanup is not verified safe; keeping the reservation with run record ${effects.runRecordPath}`,
      );
    } else {
      try {
        const released = await effects.releasePortReservation();
        if (!released) {
          throw new Error('port reservation release was not confirmed');
        }
        portReservationReleased = true;
      } catch (error) {
        portReservationReleased = false;
        cleanupFailed = true;
        effects.report(
          `${effects.label}: failed to release the managed port reservation: ${messageOf(error)}; keeping run record ${effects.runRecordPath} and lease for recovery`,
        );
      }
    }
  }

  let recordCleared = !effects.recordWritten;
  if (
    effects.recordWritten &&
    effects.childGone &&
    databaseDropped &&
    portReservationReleased
  ) {
    steps.push('clear-run-record');
    try {
      const cleared = effects.clearRunRecord();
      if (!cleared) {
        cleanupFailed = true;
        effects.report(
          `${effects.label}: run record ${effects.runRecordPath} was not cleared (already absent or lease token changed); keeping lease and record for inspection`,
        );
      } else {
        recordCleared = true;
      }
    } catch (error) {
      cleanupFailed = true;
      effects.report(
        `${effects.label}: failed to clear run record ${effects.runRecordPath}: ${messageOf(error)}; keeping lease`,
      );
    }
  }

  let leaseReleased = false;
  if (
    effects.childGone &&
    databaseDropped &&
    recordCleared &&
    portReservationReleased
  ) {
    steps.push('release-lease');
    try {
      const released = await effects.releaseLease();
      if (!released) {
        throw new Error('lease was not held or could not be released');
      }
      leaseReleased = true;
    } catch (error) {
      cleanupFailed = true;
      effects.report(
        `${effects.label}: failed to release test environment lease: ${messageOf(error)}`,
      );
    }
  }
  if (!leaseReleased && effects.childGone && databaseDropped) {
    cleanupFailed = true;
    effects.report(
      `${effects.label}: lease was retained because cleanup did not complete; inspect ${effects.runRecordPath} before retrying`,
    );
  }

  return {
    databaseDropped,
    portReservationReleased,
    recordCleared,
    leaseReleased,
    cleanupFailed,
    steps,
  };
}
