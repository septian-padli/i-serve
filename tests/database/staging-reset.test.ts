import { describe, expect, test } from 'bun:test';
import {
  buildSeedTarget,
  formatDatabaseOwnershipMarker,
  formatStorageOwnershipMarker,
  type SeedEnvironment,
} from '../../scripts/database/seed-profile-guard';
import {
  STAGING_RESET_AUTHORIZED_ENV,
  STAGING_RESET_BACKUP_OBJECT_KEY_ENV,
  STAGING_RESET_BACKUP_VERIFIED_ENV,
  STAGING_RESET_BACKUP_VERIFIED_TOKEN,
  STAGING_RESET_STORAGE_PURGE_ENV,
  StagingResetRefusal,
  evaluateStagingResetPlan,
  runStagingReset,
  type StagingResetBucket,
  type StagingResetStore,
} from '../../scripts/database/staging-reset';

const BACKUP_KEY = 'db-backups/staging/20261225T000000Z.dump.enc';
const STAGING_ENV: SeedEnvironment = {
  NODE_ENV: 'production',
  ISERVE_DEPLOYMENT_PROFILE: 'client',
  DATABASE_URL: 'postgresql://iserve:secret-db-pass@db:5432/iserve_staging',
  ASSET_STORAGE_DRIVER: 's3',
  S3_ENDPOINT: 'http://garage:3900',
  S3_BUCKET: 'iserve-staging-assets',
  S3_ACCESS_KEY_ID: 'staging-access-key',
  S3_SECRET_ACCESS_KEY: 'staging-secret-key',
  [STAGING_RESET_AUTHORIZED_ENV]: '1',
  [STAGING_RESET_BACKUP_OBJECT_KEY_ENV]: BACKUP_KEY,
  [STAGING_RESET_BACKUP_VERIFIED_ENV]: STAGING_RESET_BACKUP_VERIFIED_TOKEN,
};

function resetEnv(
  overrides: Record<string, string | undefined> = {},
): SeedEnvironment {
  return { ...STAGING_ENV, ...overrides };
}

class FakeResetWorld {
  databaseComment: string | null = formatDatabaseOwnershipMarker('live');
  storageMarker: string | null = formatStorageOwnershipMarker('live');
  calls: string[] = [];
  storagePurgeCalls = 0;
  deleted = 0;
  readonly cache = new Map<string, unknown>();
  failMarkerClear = false;
  readonly store: StagingResetStore = {
    readDatabaseComment: async () => this.databaseComment,
    clearDatabaseMarker: async () => {
      this.calls.push('clear-database-marker');
      if (this.failMarkerClear) throw new Error('simulated clear failure');
      this.databaseComment = null;
    },
    resetDatabase: async (databaseUrl) => {
      this.calls.push(`reset-database:${databaseUrl}`);
      this.databaseComment = null;
      return ['app', 'drizzle', 'pgboss'];
    },
  };
  readonly bucket: StagingResetBucket = {
    readMarker: async () => this.storageMarker,
    writeMarker: async (marker) => {
      this.storageMarker = marker;
    },
    deleteMarker: async () => {
      this.calls.push('delete-storage-marker');
      this.storageMarker = null;
    },
  };
  readonly purgeStorage = async () => {
    this.calls.push('purge-storage');
    this.storagePurgeCalls += 1;
    return { deleted: this.deleted };
  };
  readonly resetDatabase = async (databaseUrl: string) => {
    this.calls.push(`reset-database:${databaseUrl}`);
    this.databaseComment = null;
    return ['app', 'drizzle', 'pgboss'];
  };
}

describe('staging reset guards', () => {
  test('missing authorization refuses before any destructive action', async () => {
    const world = new FakeResetWorld();
    let caught: unknown;
    try {
      await runStagingReset({
        env: resetEnv({ [STAGING_RESET_AUTHORIZED_ENV]: undefined }),
        confirmFingerprint: buildSeedTarget(STAGING_ENV).fingerprint,
        deps: {
          store: world.store,
          bucket: world.bucket,
          purgeStorage: world.purgeStorage,
        },
      });
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(StagingResetRefusal);
    expect((caught as Error).message).toMatch(/STAGING_RESET_AUTHORIZED=1/);
    expect(world.calls).toEqual([]);
    expect(world.databaseComment).not.toBeNull();
    expect(world.storageMarker).not.toBeNull();
  });

  test.each([
    [
      { [STAGING_RESET_BACKUP_OBJECT_KEY_ENV]: undefined },
      /STAGING_RESET_BACKUP_OBJECT_KEY/,
    ],
    [
      {
        [STAGING_RESET_BACKUP_OBJECT_KEY_ENV]:
          'db-backups/production/x.dump.enc',
      },
      /STAGING_RESET_BACKUP_OBJECT_KEY/,
    ],
    [
      { [STAGING_RESET_BACKUP_OBJECT_KEY_ENV]: '/tmp/untrusted.dump.enc' },
      /STAGING_RESET_BACKUP_OBJECT_KEY/,
    ],
    [
      { [STAGING_RESET_BACKUP_VERIFIED_ENV]: '1' },
      /STAGING_RESET_BACKUP_VERIFIED=RESTORE_DRILL_PASS/,
    ],
    [
      { [STAGING_RESET_BACKUP_VERIFIED_ENV]: undefined },
      /STAGING_RESET_BACKUP_VERIFIED=RESTORE_DRILL_PASS/,
    ],
  ])(
    'missing or unverified backup prerequisite refuses before destructive action (%j)',
    async (overrides, pattern) => {
      const world = new FakeResetWorld();
      let caught: unknown;
      try {
        await runStagingReset({
          env: resetEnv(overrides),
          confirmFingerprint: buildSeedTarget(STAGING_ENV).fingerprint,
          deps: {
            store: world.store,
            bucket: world.bucket,
            purgeStorage: world.purgeStorage,
          },
        });
      } catch (error) {
        caught = error;
      }
      expect(caught).toBeInstanceOf(StagingResetRefusal);
      expect((caught as Error).message).toMatch(pattern);
      expect(world.calls).toEqual([]);
      expect(world.databaseComment).not.toBeNull();
      expect(world.storageMarker).not.toBeNull();
    },
  );

  test.each([
    [{ NODE_ENV: 'development' }, /NODE_ENV=production/],
    [
      { ISERVE_DEPLOYMENT_PROFILE: undefined },
      /ISERVE_DEPLOYMENT_PROFILE=client/,
    ],
    [{ ISERVE_DEPLOYMENT_PROFILE: 'demo' }, /ISERVE_DEPLOYMENT_PROFILE=client/],
    [
      { DATABASE_URL: 'postgresql://u:p@db:5432/iserve' },
      /refuse target|iserve_staging/,
    ],
    [
      { DATABASE_URL: 'postgresql://u:p@other:5432/iserve_staging' },
      /refuse target/,
    ],
    [
      { DATABASE_URL: 'postgresql://u:p@db:5433/iserve_staging' },
      /refuse target/,
    ],
    [{ ASSET_STORAGE_DRIVER: 'mock' }, /s3 asset storage|persistent/],
    [{ S3_ENDPOINT: 'http://127.0.0.1:3900' }, /non-loopback/],
  ])(
    'wrong or unsafe reset target refuses before destructive action (%j)',
    async (overrides, pattern) => {
      const world = new FakeResetWorld();
      let caught: unknown;
      try {
        await runStagingReset({
          env: resetEnv(overrides),
          confirmFingerprint: buildSeedTarget(STAGING_ENV).fingerprint,
          deps: {
            store: world.store,
            bucket: world.bucket,
            purgeStorage: world.purgeStorage,
          },
        });
      } catch (error) {
        caught = error;
      }
      expect(caught).toBeInstanceOf(StagingResetRefusal);
      expect((caught as Error).message).toMatch(pattern);
      expect(world.calls).toEqual([]);
    },
  );

  test('requires matching explicit fingerprint', async () => {
    const world = new FakeResetWorld();
    for (const confirmFingerprint of [undefined, '0'.repeat(24)]) {
      let caught: unknown;
      try {
        await runStagingReset({
          env: resetEnv(),
          confirmFingerprint,
          deps: {
            store: world.store,
            bucket: world.bucket,
            purgeStorage: world.purgeStorage,
          },
        });
      } catch (error) {
        caught = error;
      }
      expect(caught).toBeInstanceOf(StagingResetRefusal);
      expect((caught as Error).message).toMatch(
        /--confirm-fingerprint|Fingerprint mismatch/,
      );
    }
    expect(world.calls).toEqual([]);
  });

  test.each([
    [
      {
        databaseComment: formatDatabaseOwnershipMarker('live'),
        storageMarker: formatStorageOwnershipMarker('mock'),
      },
      /mismatch/,
    ],
    [
      {
        databaseComment: formatDatabaseOwnershipMarker('live'),
        storageMarker: null,
      },
      /Incomplete ownership markers/,
    ],
    [
      {
        databaseComment: formatDatabaseOwnershipMarker('mock'),
        storageMarker: formatStorageOwnershipMarker('mock'),
      },
      /contaminated target with the mock ownership marker/,
    ],
    [
      { databaseComment: null, storageMarker: null },
      /verified live database and storage ownership markers/,
    ],
    [
      {
        databaseComment: 'iserve.seed-owner/v1:bogus',
        storageMarker: formatStorageOwnershipMarker('live'),
      },
      /unrecognized/,
    ],
  ])(
    'mismatched or unverified ownership markers refuse before destructive action',
    async (markers, pattern) => {
      const world = new FakeResetWorld();
      world.databaseComment = markers.databaseComment;
      world.storageMarker = markers.storageMarker;
      let caught: unknown;
      try {
        await runStagingReset({
          env: resetEnv(),
          confirmFingerprint: buildSeedTarget(STAGING_ENV).fingerprint,
          deps: {
            store: world.store,
            bucket: world.bucket,
            purgeStorage: world.purgeStorage,
          },
        });
      } catch (error) {
        caught = error;
      }
      expect(caught).toBeInstanceOf(StagingResetRefusal);
      expect((caught as Error).message).toMatch(pattern);
      expect(world.calls).toEqual([]);
      expect(world.databaseComment).toBe(markers.databaseComment);
      expect(world.storageMarker).toBe(markers.storageMarker);
    },
  );

  test('plan reports missing authorization/backup without throwing when markers are owned live', () => {
    const world = new FakeResetWorld();
    const plan = evaluateStagingResetPlan({
      env: resetEnv({
        [STAGING_RESET_AUTHORIZED_ENV]: undefined,
        [STAGING_RESET_BACKUP_OBJECT_KEY_ENV]: undefined,
        [STAGING_RESET_BACKUP_VERIFIED_ENV]: undefined,
      }),
      databaseComment: world.databaseComment,
      storageMarker: world.storageMarker,
    });
    expect(plan.executable).toBe(false);
    expect(plan.blockers.join(' ')).toMatch(/authorization-missing/);
    expect(plan.blockers.join(' ')).toMatch(/backup-missing/);
    expect(plan.blockers.join(' ')).toMatch(/backup-unverified/);
    expect(plan.ownership).toEqual({
      status: 'owned',
      profile: 'live',
      database: 'live',
      storage: 'live',
    });
    expect(JSON.stringify(plan)).not.toContain('secret-db-pass');
    expect(JSON.stringify(plan)).not.toContain('staging-secret-key');
  });
});

describe('staging reset execution', () => {
  test('clears verified markers, resets through reset.ts staging mode and verifies cleared markers', async () => {
    const world = new FakeResetWorld();
    const report = await runStagingReset({
      env: resetEnv(),
      confirmFingerprint: buildSeedTarget(STAGING_ENV).fingerprint,
      deps: {
        store: world.store,
        bucket: world.bucket,
        purgeStorage: world.purgeStorage,
        resetDatabase: world.resetDatabase,
      },
    });
    expect(world.calls).toEqual([
      'clear-database-marker',
      'delete-storage-marker',
      `reset-database:${STAGING_ENV.DATABASE_URL}`,
    ]);
    expect(world.databaseComment).toBeNull();
    expect(world.storageMarker).toBeNull();
    expect(world.storagePurgeCalls).toBe(0);
    expect(report.mode).toBe('execute');
    expect(report.status).toBe('reset');
    expect(report.markers).toEqual({
      database: 'cleared',
      storage: 'cleared',
    });
    expect(report.storagePurge).toEqual({
      requested: false,
      executed: false,
    });
    expect(report.reset.schemas).toEqual(['app', 'drizzle', 'pgboss']);
    expect(report.verification.markersCleared).toBe(true);
    const serialized = JSON.stringify(report);
    expect(serialized).not.toContain('secret-db-pass');
    expect(serialized).not.toContain('staging-secret-key');
  });

  test('purges storage only with explicit acknowledgement and verified live ownership', async () => {
    const world = new FakeResetWorld();
    world.deleted = 9;
    const report = await runStagingReset({
      env: resetEnv({ [STAGING_RESET_STORAGE_PURGE_ENV]: '1' }),
      confirmFingerprint: buildSeedTarget(STAGING_ENV).fingerprint,
      deps: {
        store: world.store,
        bucket: world.bucket,
        purgeStorage: world.purgeStorage,
        resetDatabase: world.resetDatabase,
      },
    });
    expect(world.storagePurgeCalls).toBe(1);
    expect(world.calls).toEqual([
      'clear-database-marker',
      'delete-storage-marker',
      'purge-storage',
      `reset-database:${STAGING_ENV.DATABASE_URL}`,
    ]);
    expect(report.storagePurge).toEqual({
      requested: true,
      executed: true,
      deleted: 9,
    });
  });

  test('storage purge acknowledgement is refused without verified live ownership', async () => {
    const world = new FakeResetWorld();
    world.databaseComment = formatDatabaseOwnershipMarker('mock');
    world.storageMarker = formatStorageOwnershipMarker('mock');
    let caught: unknown;
    try {
      await runStagingReset({
        env: resetEnv({ [STAGING_RESET_STORAGE_PURGE_ENV]: '1' }),
        confirmFingerprint: buildSeedTarget(STAGING_ENV).fingerprint,
        deps: {
          store: world.store,
          bucket: world.bucket,
          purgeStorage: world.purgeStorage,
        },
      });
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(StagingResetRefusal);
    expect((caught as Error).message).toMatch(/mock ownership marker/);
    expect(world.storagePurgeCalls).toBe(0);
    expect(world.calls).toEqual([]);
  });

  test('storage purge acknowledgement without a purge implementation refuses before marker changes', async () => {
    const world = new FakeResetWorld();
    let caught: unknown;
    try {
      await runStagingReset({
        env: resetEnv({ [STAGING_RESET_STORAGE_PURGE_ENV]: '1' }),
        confirmFingerprint: buildSeedTarget(STAGING_ENV).fingerprint,
        deps: { store: world.store, bucket: world.bucket },
      });
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(StagingResetRefusal);
    expect((caught as Error).message).toMatch(/no purge implementation/);
    expect(world.calls).toEqual([]);
    expect(world.databaseComment).not.toBeNull();
    expect(world.storageMarker).not.toBeNull();
  });

  test('fails closed if marker cleanup did not persist after reset', async () => {
    const world = new FakeResetWorld();
    const bucket: StagingResetBucket = {
      ...world.bucket,
      readMarker: async () => formatStorageOwnershipMarker('live'),
    };
    let caught: unknown;
    try {
      await runStagingReset({
        env: resetEnv(),
        confirmFingerprint: buildSeedTarget(STAGING_ENV).fingerprint,
        deps: {
          store: world.store,
          bucket,
          purgeStorage: world.purgeStorage,
          resetDatabase: world.resetDatabase,
        },
      });
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(StagingResetRefusal);
    expect((caught as Error).message).toMatch(/marker verification failed/);
  });
});
