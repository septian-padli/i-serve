import { fileURLToPath } from 'node:url';
import {
  createDatabaseClient,
  type DatabaseClient,
} from '../../src/infrastructure/database/client';
import { getAssetStorage } from '../../src/infrastructure/storage';
import {
  clearDatabaseOwnershipMarker,
  readDatabaseOwnershipComment,
} from './ownership-marker';
import { resetDatabase } from './reset';
import { createAssetStorageMarkerBucket } from './seed-profile';
import {
  parseDatabaseOwnershipMarker,
  parseStorageOwnershipMarker,
  resolveOwnership,
  type OwnershipResolution,
  type SeedEnvironment,
  type SeedProfileBucket,
  type SeedProfileTarget,
} from './seed-profile-guard';
import {
  assertStagingFingerprint,
  assertStagingTargetEnvironment,
} from './staging-target';

/**
 * Guarded staging reset orchestration.
 *
 * The host-side remote script (deploy/scripts/db-reset-staging-remote.sh)
 * verifies the staging host/Compose identity, prompts for confirmation, stops
 * writers, takes a fresh encrypted backup, runs `restore-drill.sh --key` and
 * only then invokes this module with the verified backup object key. This
 * module re-verifies the exact staging target, live ownership markers,
 * authorization token and backup verification marker before clearing markers,
 * optionally purging the asset bucket, and running `reset.ts --staging`.
 * It never touches global Docker resources, service processes, or passwords;
 * the remote script restarts and health-checks services afterwards.
 */

export const STAGING_RESET_AUTHORIZED_ENV = 'STAGING_RESET_AUTHORIZED';
export const STAGING_RESET_RECOVERY_MODE_ENV = 'STAGING_RESET_RECOVERY_MODE';
export const STAGING_RESET_BACKUP_OBJECT_KEY_ENV =
  'STAGING_RESET_BACKUP_OBJECT_KEY';
export const STAGING_RESET_BACKUP_VERIFIED_ENV =
  'STAGING_RESET_BACKUP_VERIFIED';
export const STAGING_RESET_BACKUP_VERIFIED_TOKEN = 'RESTORE_DRILL_PASS';
export const STAGING_RESET_STORAGE_PURGE_ENV = 'STAGING_RESET_STORAGE_PURGE';
export type StagingResetRecoveryMode = 'backup' | 'disposable';
const STAGING_BACKUP_KEY_PATTERN =
  /^db-backups\/staging\/[A-Za-z0-9._-]+\.dump\.enc$/;
const DISPOSABLE_S3_ENDPOINT = 'http://garage:3900/';
const DISPOSABLE_S3_BUCKET = 'iserve-staging-assets';

export class StagingResetRefusal extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'StagingResetRefusal';
  }
}

function refusalMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function resolveRecoveryMode(env: SeedEnvironment): StagingResetRecoveryMode {
  const raw = env[STAGING_RESET_RECOVERY_MODE_ENV];
  if (raw === undefined) return 'backup';
  if (raw === 'backup' || raw === 'disposable') return raw;
  throw new StagingResetRefusal(
    `${STAGING_RESET_RECOVERY_MODE_ENV} must be backup or disposable`,
  );
}

function ownershipAllowsStoragePurge(
  recoveryMode: StagingResetRecoveryMode,
  ownership: OwnershipResolution,
): boolean {
  if (ownership.status === 'owned' && ownership.profile === 'live') return true;
  return recoveryMode === 'disposable' && ownership.status === 'unowned';
}

function assertDisposableStorageTarget(
  env: SeedEnvironment,
  target: SeedProfileTarget,
): void {
  let endpointHref: string | null = null;
  try {
    endpointHref = new URL(env.S3_ENDPOINT ?? '').href;
  } catch {
    endpointHref = null;
  }
  if (
    target.storage.driver !== 's3' ||
    target.storage.endpoint !== 'http://garage:3900' ||
    target.storage.bucket !== DISPOSABLE_S3_BUCKET ||
    endpointHref !== DISPOSABLE_S3_ENDPOINT
  ) {
    throw new StagingResetRefusal(
      `Staging disposable reset requires the built-in Garage endpoint ${DISPOSABLE_S3_ENDPOINT} and bucket ${DISPOSABLE_S3_BUCKET}`,
    );
  }
}

export interface StagingResetPrerequisites {
  recoveryMode: StagingResetRecoveryMode;
  authorized: boolean;
  backupObjectKey: string | null;
  backupVerified: boolean;
  storagePurgeRequested: boolean;
}

export interface StagingResetPlan {
  localRehearsal: boolean;
  target: SeedProfileTarget;
  ownership: OwnershipResolution;
  prerequisites: StagingResetPrerequisites;
  blockers: string[];
  executable: boolean;
}

export function resolveStagingResetTarget(
  env: SeedEnvironment = process.env,
  options: { localRehearsal?: boolean } = {},
): SeedProfileTarget {
  try {
    return assertStagingTargetEnvironment(env, {
      localRehearsal: options.localRehearsal === true,
    });
  } catch (error) {
    throw new StagingResetRefusal(refusalMessage(error));
  }
}

export function assertStagingResetFingerprint(
  target: SeedProfileTarget,
  confirmFingerprint: string | undefined,
): void {
  try {
    assertStagingFingerprint(target, confirmFingerprint, true);
  } catch (error) {
    throw new StagingResetRefusal(refusalMessage(error));
  }
}

/**
 * Read-only reset plan. Target, fingerprint (when supplied) and verified live
 * ownership markers must pass; missing authorization or backup verification
 * are reported as blockers instead of granting a reset.
 */
export function evaluateStagingResetPlan(input: {
  env: SeedEnvironment;
  databaseComment: string | null;
  storageMarker: string | null;
  confirmFingerprint?: string;
  localRehearsal?: boolean;
}): StagingResetPlan {
  const { env, databaseComment, storageMarker } = input;
  const localRehearsal = input.localRehearsal === true;
  const target = resolveStagingResetTarget(env, { localRehearsal });
  const recoveryMode = resolveRecoveryMode(env);
  if (recoveryMode === 'disposable') {
    if (localRehearsal) {
      throw new StagingResetRefusal(
        'Staging disposable reset is not supported in local rehearsal',
      );
    }
    assertDisposableStorageTarget(env, target);
  }
  if (input.confirmFingerprint !== undefined) {
    assertStagingResetFingerprint(target, input.confirmFingerprint);
  }
  let ownership: OwnershipResolution;
  try {
    ownership = resolveOwnership(databaseComment, storageMarker, 'live');
  } catch (error) {
    throw new StagingResetRefusal(refusalMessage(error));
  }
  const eligibleOwnership =
    ownership.status === 'owned' && ownership.profile === 'live'
      ? true
      : recoveryMode === 'disposable' &&
        ownership.status === 'unowned' &&
        (databaseComment === null || databaseComment.trim() === '') &&
        (storageMarker === null || storageMarker.trim() === '');
  if (!eligibleOwnership) {
    throw new StagingResetRefusal(
      recoveryMode === 'backup'
        ? 'Staging reset requires verified live database and storage ownership markers; refusing unowned or mismatched target'
        : 'Staging disposable reset requires verified live database and storage ownership markers or genuinely absent paired markers; refusing unowned or mismatched target',
    );
  }
  const authorized = env[STAGING_RESET_AUTHORIZED_ENV] === '1';
  let backupObjectKey: string | null = null;
  let backupVerified = false;
  if (recoveryMode === 'backup') {
    const rawBackupKey = env[STAGING_RESET_BACKUP_OBJECT_KEY_ENV]?.trim() ?? '';
    backupObjectKey = STAGING_BACKUP_KEY_PATTERN.test(rawBackupKey)
      ? rawBackupKey
      : null;
    backupVerified =
      env[STAGING_RESET_BACKUP_VERIFIED_ENV] ===
      STAGING_RESET_BACKUP_VERIFIED_TOKEN;
  }
  const storagePurgeRequested = env[STAGING_RESET_STORAGE_PURGE_ENV] === '1';
  const blockers: string[] = [];
  if (!authorized) {
    blockers.push(`authorization-missing:${STAGING_RESET_AUTHORIZED_ENV}=1`);
  }
  if (recoveryMode === 'backup') {
    if (!backupObjectKey) {
      blockers.push(
        `backup-missing:${STAGING_RESET_BACKUP_OBJECT_KEY_ENV} must name db-backups/staging/*.dump.enc`,
      );
    }
    if (!backupVerified) {
      blockers.push(
        `backup-unverified:${STAGING_RESET_BACKUP_VERIFIED_ENV}=${STAGING_RESET_BACKUP_VERIFIED_TOKEN}`,
      );
    }
  } else if (!storagePurgeRequested) {
    blockers.push(
      `storage-purge-required:${STAGING_RESET_STORAGE_PURGE_ENV}=1`,
    );
  }
  if (
    storagePurgeRequested &&
    !ownershipAllowsStoragePurge(recoveryMode, ownership)
  ) {
    blockers.push('storage-purge-unverified:live ownership marker required');
  }
  if (storagePurgeRequested && localRehearsal) {
    blockers.push(
      'storage-purge:local-rehearsal-unsupported (purge script refuses loopback targets; reset without purge or use staging)',
    );
  }
  return {
    localRehearsal,
    target,
    ownership,
    prerequisites: {
      recoveryMode,
      authorized,
      backupObjectKey,
      backupVerified,
      storagePurgeRequested,
    },
    blockers,
    executable: blockers.length === 0,
  };
}

export interface StagingResetMarkersSnapshot {
  databaseComment: string | null;
  storageMarker: string | null;
}

export interface StagingResetStore {
  readDatabaseComment(): Promise<string | null>;
  clearDatabaseMarker(): Promise<void>;
  resetDatabase(databaseUrl: string): Promise<string[]>;
}

export interface StagingResetBucket extends SeedProfileBucket {
  deleteMarker(): Promise<void>;
}

export interface StagingResetReport {
  mode: 'execute';
  status: 'reset';
  localRehearsal: boolean;
  target: SeedProfileTarget;
  ownership: OwnershipResolution;
  prerequisites: StagingResetPrerequisites;
  markers: {
    database: 'cleared';
    storage: 'cleared';
  };
  storagePurge: {
    requested: boolean;
    executed: boolean;
    deleted?: number;
  };
  reset: {
    schemas: string[];
  };
  verification: {
    markersCleared: boolean;
  };
}

export interface RunStagingResetInput {
  env: SeedEnvironment;
  confirmFingerprint?: string;
  localRehearsal?: boolean;
  deps: {
    store: StagingResetStore;
    bucket: StagingResetBucket;
    purgeStorage?: () => Promise<{ deleted: number }>;
    resetDatabase?: (databaseUrl: string) => Promise<string[]>;
  };
}

export async function runStagingReset(
  input: RunStagingResetInput,
): Promise<StagingResetReport> {
  const { env, deps } = input;
  const localRehearsal = input.localRehearsal === true;
  const target = resolveStagingResetTarget(env, { localRehearsal });
  assertStagingResetFingerprint(target, input.confirmFingerprint);
  const databaseComment = await deps.store.readDatabaseComment();
  const storageMarker = await deps.bucket.readMarker();
  const plan = evaluateStagingResetPlan({
    env,
    databaseComment,
    storageMarker,
    confirmFingerprint: input.confirmFingerprint,
    localRehearsal,
  });
  if (!plan.executable) {
    throw new StagingResetRefusal(
      `Staging reset refused: ${plan.blockers.join('; ')}`,
    );
  }
  if (plan.prerequisites.storagePurgeRequested && !deps.purgeStorage) {
    throw new StagingResetRefusal(
      'Staging reset storage purge was acknowledged but no purge implementation is available',
    );
  }
  if (plan.prerequisites.storagePurgeRequested) {
    if (
      !ownershipAllowsStoragePurge(
        plan.prerequisites.recoveryMode,
        plan.ownership,
      )
    ) {
      throw new StagingResetRefusal(
        'Staging storage purge requires verified live ownership markers or explicit disposable legacy markers',
      );
    }
  }

  await deps.store.clearDatabaseMarker();
  await deps.bucket.deleteMarker();
  let deleted: number | undefined;
  if (plan.prerequisites.storagePurgeRequested) {
    const purgeResult = await deps.purgeStorage!();
    deleted = purgeResult.deleted;
  }
  const schemas = await (
    deps.resetDatabase ??
    ((databaseUrl: string) =>
      resetDatabase(
        databaseUrl,
        localRehearsal ? 'local-rehearsal' : 'staging',
        env.NODE_ENV,
      ))
  )(env.DATABASE_URL!);

  const [commentAfter, markerAfter] = await Promise.all([
    deps.store.readDatabaseComment(),
    deps.bucket.readMarker(),
  ]);
  const databaseState = parseDatabaseOwnershipMarker(commentAfter);
  const storageState = parseStorageOwnershipMarker(markerAfter);
  if (databaseState.state !== 'none' || storageState.state !== 'none') {
    throw new StagingResetRefusal(
      `Staging reset marker verification failed: database=${databaseState.state}, storage=${storageState.state}`,
    );
  }
  return {
    mode: 'execute',
    status: 'reset',
    localRehearsal,
    target,
    ownership: plan.ownership,
    prerequisites: plan.prerequisites,
    markers: { database: 'cleared', storage: 'cleared' },
    storagePurge: {
      requested: plan.prerequisites.storagePurgeRequested,
      executed: plan.prerequisites.storagePurgeRequested,
      ...(deleted === undefined ? {} : { deleted }),
    },
    reset: { schemas },
    verification: { markersCleared: true },
  };
}

export function createStagingResetStore(
  client: DatabaseClient,
  options: { localRehearsal?: boolean } = {},
): StagingResetStore {
  return {
    async readDatabaseComment() {
      return readDatabaseOwnershipComment(client);
    },
    async clearDatabaseMarker() {
      await clearDatabaseOwnershipMarker(client);
    },
    async resetDatabase(databaseUrl) {
      return resetDatabase(
        databaseUrl,
        options.localRehearsal === true ? 'local-rehearsal' : 'staging',
      );
    },
  };
}

export interface StagingResetCliOptions {
  execute: boolean;
  localRehearsal: boolean;
  confirmFingerprint?: string;
}

const STAGING_RESET_USAGE =
  'Usage: bun scripts/database/staging-reset.ts [--plan|--execute] [--local-rehearsal] [--confirm-fingerprint <24hex>]';

export function parseStagingResetArgs(
  argv: readonly string[],
): StagingResetCliOptions {
  let execute = false;
  let plan = false;
  let localRehearsal = false;
  let confirmFingerprint: string | undefined;
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]!;
    if (arg === '--execute') {
      execute = true;
    } else if (arg === '--plan') {
      plan = true;
    } else if (arg === '--local-rehearsal') {
      localRehearsal = true;
    } else if (
      arg === '--confirm-fingerprint' ||
      arg.startsWith('--confirm-fingerprint=')
    ) {
      const value =
        arg === '--confirm-fingerprint'
          ? argv[++index]
          : arg.slice('--confirm-fingerprint='.length);
      if (!value) {
        throw new StagingResetRefusal(
          `Missing --confirm-fingerprint value\n${STAGING_RESET_USAGE}`,
        );
      }
      confirmFingerprint = value;
    } else if (arg === '--help' || arg === '-h') {
      throw new StagingResetRefusal(STAGING_RESET_USAGE);
    } else {
      throw new StagingResetRefusal(
        `Unknown argument: ${arg}\n${STAGING_RESET_USAGE}`,
      );
    }
  }
  if (execute && plan) {
    throw new StagingResetRefusal(
      `Choose either --plan or --execute\n${STAGING_RESET_USAGE}`,
    );
  }
  return { execute, localRehearsal, confirmFingerprint };
}

const PURGE_SCRIPT_PATH = fileURLToPath(
  new URL('../storage/purge-staging-bucket.ts', import.meta.url),
);

async function purgeStagingStorageFromEnvironment(): Promise<{
  deleted: number;
}> {
  const result = Bun.spawnSync({
    cmd: ['bun', PURGE_SCRIPT_PATH],
    env: { ...process.env, ISERVE_STAGING_STORAGE_PURGE: '1' },
    stdout: 'pipe',
    stderr: 'pipe',
  });
  const stdout = new TextDecoder().decode(result.stdout);
  const stderr = new TextDecoder().decode(result.stderr);
  if (result.exitCode !== 0) {
    throw new StagingResetRefusal(
      `Staging storage purge refused: ${stderr.trim() || stdout.trim() || 'unknown failure'}`,
    );
  }
  const match = stdout.match(/Purged (\d+) object/);
  return { deleted: match ? Number(match[1]) : 0 };
}

if (import.meta.main) {
  let client: DatabaseClient | null = null;
  try {
    const options = parseStagingResetArgs(Bun.argv.slice(2));
    const env = process.env;
    const target = resolveStagingResetTarget(env, {
      localRehearsal: options.localRehearsal,
    });
    if (options.execute) {
      assertStagingResetFingerprint(target, options.confirmFingerprint);
    } else if (options.confirmFingerprint !== undefined) {
      assertStagingResetFingerprint(target, options.confirmFingerprint);
    }
    client = createDatabaseClient(env.DATABASE_URL!);
    const store = createStagingResetStore(client, {
      localRehearsal: options.localRehearsal,
    });
    const bucket = createAssetStorageMarkerBucket(getAssetStorage());
    if (!options.execute) {
      const databaseComment = await store.readDatabaseComment();
      const storageMarker = await bucket.readMarker();
      const plan = evaluateStagingResetPlan({
        env,
        databaseComment,
        storageMarker,
        localRehearsal: options.localRehearsal,
        ...(options.confirmFingerprint
          ? { confirmFingerprint: options.confirmFingerprint }
          : {}),
      });
      console.log(
        JSON.stringify(
          {
            mode: 'plan',
            status: 'planned',
            localRehearsal: plan.localRehearsal,
            target: plan.target,
            ownership: plan.ownership,
            prerequisites: plan.prerequisites,
            blockers: plan.blockers,
            executable: plan.executable,
          },
          null,
          2,
        ),
      );
    } else {
      const report = await runStagingReset({
        env,
        confirmFingerprint: options.confirmFingerprint,
        localRehearsal: options.localRehearsal,
        deps: {
          store,
          bucket,
          purgeStorage: purgeStagingStorageFromEnvironment,
        },
      });
      console.log(JSON.stringify(report, null, 2));
    }
  } catch (error) {
    console.error(
      error instanceof Error ? error.message : 'Staging reset failed',
    );
    process.exitCode = 1;
  } finally {
    if (client) await client.close();
  }
}
