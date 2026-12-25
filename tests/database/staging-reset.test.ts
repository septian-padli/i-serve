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
  STAGING_RESET_RECOVERY_MODE_ENV,
  STAGING_RESET_STORAGE_PURGE_ENV,
  StagingResetRefusal,
  evaluateStagingResetPlan,
  parseStagingResetArgs,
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

function disposableEnv(
  overrides: Record<string, string | undefined> = {},
): SeedEnvironment {
  return {
    ...STAGING_ENV,
    [STAGING_RESET_RECOVERY_MODE_ENV]: 'disposable',
    [STAGING_RESET_STORAGE_PURGE_ENV]: '1',
    [STAGING_RESET_BACKUP_OBJECT_KEY_ENV]: undefined,
    [STAGING_RESET_BACKUP_VERIFIED_ENV]: undefined,
    ...overrides,
  };
}

const LOCAL_REHEARSAL_ENV: SeedEnvironment = {
  NODE_ENV: 'test',
  ISERVE_DEPLOYMENT_PROFILE: 'local',
  ISERVE_LOCAL_REHEARSAL_ACK: '1',
  DATABASE_URL: 'postgresql://local:secret-db-pass@127.0.0.1:5434/iserve_test',
  ASSET_STORAGE_DRIVER: 's3',
  S3_ENDPOINT: 'http://127.0.0.1:3900',
  S3_BUCKET: 'iserve-test-assets',
  S3_ACCESS_KEY_ID: 'test-access-key',
  S3_SECRET_ACCESS_KEY: 'test-secret-key',
  [STAGING_RESET_AUTHORIZED_ENV]: '1',
  [STAGING_RESET_BACKUP_OBJECT_KEY_ENV]: BACKUP_KEY,
  [STAGING_RESET_BACKUP_VERIFIED_ENV]: STAGING_RESET_BACKUP_VERIFIED_TOKEN,
};

function localResetEnv(
  overrides: Record<string, string | undefined> = {},
): SeedEnvironment {
  return { ...LOCAL_REHEARSAL_ENV, ...overrides };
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

describe('disposable staging reset recovery mode', () => {
  test('succeeds without backup variables and accepts matched live markers', async () => {
    const world = new FakeResetWorld();
    const env = disposableEnv();
    const report = await runStagingReset({
      env,
      confirmFingerprint: buildSeedTarget(env).fingerprint,
      deps: {
        store: world.store,
        bucket: world.bucket,
        purgeStorage: world.purgeStorage,
        resetDatabase: world.resetDatabase,
      },
    });
    expect(report.prerequisites).toEqual({
      recoveryMode: 'disposable',
      authorized: true,
      backupObjectKey: null,
      backupVerified: false,
      storagePurgeRequested: true,
    });
    expect(report.ownership).toEqual({
      status: 'owned',
      profile: 'live',
      database: 'live',
      storage: 'live',
    });
    expect(report.storagePurge).toEqual({
      requested: true,
      executed: true,
      deleted: 0,
    });
    expect(world.calls).toEqual([
      'clear-database-marker',
      'delete-storage-marker',
      'purge-storage',
      `reset-database:${env.DATABASE_URL}`,
    ]);
  });

  test.each([
    [null, null, 'unowned'],
    ['', '   ', 'unowned'],
    [
      formatDatabaseOwnershipMarker('live'),
      formatStorageOwnershipMarker('live'),
      'owned',
    ],
  ])(
    'accepts paired absent or matched live markers (%j, %j)',
    async (databaseComment, storageMarker, status) => {
      const world = new FakeResetWorld();
      world.databaseComment = databaseComment;
      world.storageMarker = storageMarker;
      const env = disposableEnv();
      const report = await runStagingReset({
        env,
        confirmFingerprint: buildSeedTarget(env).fingerprint,
        deps: {
          store: world.store,
          bucket: world.bucket,
          purgeStorage: world.purgeStorage,
          resetDatabase: world.resetDatabase,
        },
      });
      expect(report.ownership.status).toBe(status as 'owned' | 'unowned');
      expect(report.prerequisites.backupObjectKey).toBeNull();
      expect(report.prerequisites.backupVerified).toBe(false);
      expect(world.calls).toContain('purge-storage');
    },
  );

  test.each(['', 'bogus', ' backup'])(
    'rejects invalid explicit recovery mode %j',
    async (mode) => {
      const world = new FakeResetWorld();
      const env = resetEnv({ [STAGING_RESET_RECOVERY_MODE_ENV]: mode });
      let caught: unknown;
      try {
        await runStagingReset({
          env,
          confirmFingerprint: buildSeedTarget(env).fingerprint,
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
      expect((caught as Error).message).toBe(
        'STAGING_RESET_RECOVERY_MODE must be backup or disposable',
      );
      expect(world.calls).toEqual([]);
    },
  );

  test.each([
    [
      { [STAGING_RESET_AUTHORIZED_ENV]: undefined },
      /STAGING_RESET_AUTHORIZED=1/,
    ],
    [
      { [STAGING_RESET_STORAGE_PURGE_ENV]: undefined },
      /storage-purge-required/,
    ],
    [{ NODE_ENV: 'development' }, /NODE_ENV=production/],
    [{ ISERVE_DEPLOYMENT_PROFILE: 'demo' }, /ISERVE_DEPLOYMENT_PROFILE=client/],
    [
      { DATABASE_URL: 'postgresql://u:p@db:5433/iserve_staging' },
      /refuse target/,
    ],
    [{ S3_ENDPOINT: 'http://other:3900' }, /built-in Garage endpoint/],
    [{ S3_ENDPOINT: 'http://garage:3900/other' }, /built-in Garage endpoint/],
    [{ S3_BUCKET: 'iserve-other-assets' }, /built-in Garage endpoint/],
  ])(
    'disposable reset refuses missing guards or unsafe target (%j)',
    async (overrides, pattern) => {
      const world = new FakeResetWorld();
      const env = disposableEnv(overrides);
      let caught: unknown;
      try {
        await runStagingReset({
          env,
          confirmFingerprint: buildSeedTarget(env).fingerprint,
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

  test('disposable reset requires matching explicit fingerprint', async () => {
    const world = new FakeResetWorld();
    const env = disposableEnv();
    for (const confirmFingerprint of [undefined, '0'.repeat(24)]) {
      let caught: unknown;
      try {
        await runStagingReset({
          env,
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

  test('disposable reset never runs in local rehearsal', async () => {
    const env = localResetEnv({
      [STAGING_RESET_RECOVERY_MODE_ENV]: 'disposable',
      [STAGING_RESET_STORAGE_PURGE_ENV]: '1',
    });
    const world = new FakeResetWorld();
    let caught: unknown;
    try {
      await runStagingReset({
        env,
        localRehearsal: true,
        confirmFingerprint: buildSeedTarget(env).fingerprint,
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
      /not supported in local rehearsal/,
    );
    expect(world.calls).toEqual([]);
  });

  test.each([
    [
      formatDatabaseOwnershipMarker('live'),
      formatStorageOwnershipMarker('mock'),
      /mismatch/,
    ],
    [
      formatDatabaseOwnershipMarker('mock'),
      formatStorageOwnershipMarker('mock'),
      /mock ownership marker/,
    ],
    [
      formatDatabaseOwnershipMarker('live'),
      null,
      /Incomplete ownership markers/,
    ],
    [
      null,
      formatStorageOwnershipMarker('live'),
      /Incomplete ownership markers/,
    ],
    [
      'iserve.seed-owner/v1:bogus',
      formatStorageOwnershipMarker('live'),
      /unrecognized/,
    ],
    [null, 'not-valid-json', /unrecognized/],
    [
      'unrelated legacy database comment',
      null,
      /genuinely absent paired markers/,
    ],
  ])(
    'disposable reset refuses invalid, partial, mock or non-absent markers',
    async (databaseComment, storageMarker, pattern) => {
      const world = new FakeResetWorld();
      world.databaseComment = databaseComment;
      world.storageMarker = storageMarker;
      const env = disposableEnv();
      let caught: unknown;
      try {
        await runStagingReset({
          env,
          confirmFingerprint: buildSeedTarget(env).fingerprint,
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
      expect(world.databaseComment).toBe(databaseComment);
      expect(world.storageMarker).toBe(storageMarker);
      expect(world.calls).toEqual([]);
    },
  );

  test('disposable reset refuses when purge implementation is unavailable', async () => {
    const world = new FakeResetWorld();
    const env = disposableEnv();
    let caught: unknown;
    try {
      await runStagingReset({
        env,
        confirmFingerprint: buildSeedTarget(env).fingerprint,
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

  test('disposable plan reports missing authorization without adding backup blockers', () => {
    const plan = evaluateStagingResetPlan({
      env: disposableEnv({ [STAGING_RESET_AUTHORIZED_ENV]: undefined }),
      databaseComment: null,
      storageMarker: null,
    });
    expect(plan.prerequisites).toEqual({
      recoveryMode: 'disposable',
      authorized: false,
      backupObjectKey: null,
      backupVerified: false,
      storagePurgeRequested: true,
    });
    expect(plan.blockers).toEqual([
      'authorization-missing:STAGING_RESET_AUTHORIZED=1',
    ]);
    expect(plan.executable).toBe(false);
    expect(plan.ownership.status).toBe('unowned');
  });

  test('disposable reset fails closed when a marker persists after reset', async () => {
    const world = new FakeResetWorld();
    const bucket: StagingResetBucket = {
      ...world.bucket,
      readMarker: async () => formatStorageOwnershipMarker('live'),
    };
    const env = disposableEnv();
    let caught: unknown;
    try {
      await runStagingReset({
        env,
        confirmFingerprint: buildSeedTarget(env).fingerprint,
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

describe('local rehearsal reset guards', () => {
  test('requires --local-rehearsal and explicit acknowledgement for loopback targets', async () => {
    const world = new FakeResetWorld();
    const target = buildSeedTarget(LOCAL_REHEARSAL_ENV);
    expect(target.isolated).toBe(true);

    let caught: unknown;
    try {
      await runStagingReset({
        env: LOCAL_REHEARSAL_ENV,
        confirmFingerprint: target.fingerprint,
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
    expect((caught as Error).message).toMatch(/NODE_ENV=production/);
    expect(world.calls).toEqual([]);

    caught = undefined;
    try {
      await runStagingReset({
        env: localResetEnv({ ISERVE_LOCAL_REHEARSAL_ACK: undefined }),
        localRehearsal: true,
        confirmFingerprint: target.fingerprint,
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
    expect((caught as Error).message).toMatch(/ISERVE_LOCAL_REHEARSAL_ACK/);
    expect(world.calls).toEqual([]);
  });

  test('real staging target never accepts local rehearsal mode', async () => {
    const target = buildSeedTarget(STAGING_ENV);
    const world = new FakeResetWorld();
    let caught: unknown;
    try {
      await runStagingReset({
        env: STAGING_ENV,
        localRehearsal: true,
        confirmFingerprint: target.fingerprint,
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
    expect((caught as Error).message).toMatch(/production/);
    expect(world.calls).toEqual([]);
  });

  test.each([
    [
      {
        DATABASE_URL: 'postgresql://local:secret-db-pass@127.0.0.1:5434/iserve',
      },
      /test-named/,
    ],
    [
      { DATABASE_URL: 'postgresql://local:secret-db-pass@db:5432/iserve_test' },
      /loopback/,
    ],
    [{ S3_ENDPOINT: 'http://garage:3900' }, /loopback/],
  ])(
    'local rehearsal refuses non-loopback or non-test targets (%j)',
    async (overrides, pattern) => {
      const env = localResetEnv(overrides);
      const world = new FakeResetWorld();
      let caught: unknown;
      try {
        await runStagingReset({
          env,
          localRehearsal: true,
          confirmFingerprint: buildSeedTarget(env).fingerprint,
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

  test('executes local rehearsal reset with the same marker, fingerprint and authorization guards', async () => {
    const env = localResetEnv();
    const world = new FakeResetWorld();
    const target = buildSeedTarget(env);
    const report = await runStagingReset({
      env,
      localRehearsal: true,
      confirmFingerprint: target.fingerprint,
      deps: {
        store: world.store,
        bucket: world.bucket,
        purgeStorage: world.purgeStorage,
        resetDatabase: world.resetDatabase,
      },
    });
    expect(report.localRehearsal).toBe(true);
    expect(report.target.isolated).toBe(true);
    expect(report.target.display).toContain('loopback:5434/iserve_test');
    expect(report.markers).toEqual({
      database: 'cleared',
      storage: 'cleared',
    });
    expect(report.storagePurge).toEqual({
      requested: false,
      executed: false,
    });
    expect(world.calls).toEqual([
      'clear-database-marker',
      'delete-storage-marker',
      `reset-database:${env.DATABASE_URL}`,
    ]);
  });

  test('refuses local rehearsal storage purge before clearing ownership markers', async () => {
    const env = localResetEnv({ [STAGING_RESET_STORAGE_PURGE_ENV]: '1' });
    const world = new FakeResetWorld();
    let caught: unknown;
    try {
      await runStagingReset({
        env,
        localRehearsal: true,
        confirmFingerprint: buildSeedTarget(env).fingerprint,
        deps: {
          store: world.store,
          bucket: world.bucket,
          purgeStorage: world.purgeStorage,
          resetDatabase: world.resetDatabase,
        },
      });
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(StagingResetRefusal);
    expect((caught as Error).message).toMatch(
      /storage-purge:local-rehearsal-unsupported/,
    );
    expect(world.storagePurgeCalls).toBe(0);
    expect(world.calls).toEqual([]);
  });

  test('local rehearsal refuses storage purge when ownership markers mismatch', async () => {
    const env = localResetEnv({ [STAGING_RESET_STORAGE_PURGE_ENV]: '1' });
    const world = new FakeResetWorld();
    world.databaseComment = formatDatabaseOwnershipMarker('live');
    world.storageMarker = formatStorageOwnershipMarker('mock');
    let caught: unknown;
    try {
      await runStagingReset({
        env,
        localRehearsal: true,
        confirmFingerprint: buildSeedTarget(env).fingerprint,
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
    expect((caught as Error).message).toMatch(/mismatch/);
    expect(world.storagePurgeCalls).toBe(0);
    expect(world.calls).toEqual([]);
  });

  test('parseStagingResetArgs accepts --local-rehearsal for plan and execute', () => {
    expect(parseStagingResetArgs(['--local-rehearsal'])).toEqual({
      execute: false,
      localRehearsal: true,
      confirmFingerprint: undefined,
    });
    expect(
      parseStagingResetArgs([
        '--execute',
        '--local-rehearsal',
        '--confirm-fingerprint',
        'a'.repeat(24),
      ]),
    ).toEqual({
      execute: true,
      localRehearsal: true,
      confirmFingerprint: 'a'.repeat(24),
    });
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
