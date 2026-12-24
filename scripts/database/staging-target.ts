import {
  STAGING_DATABASE_TARGET,
  assertStagingTarget,
  isTestDatabaseName,
} from './guard';
import {
  buildSeedTarget,
  assertLiveSeedEnvironment,
  SeedProfileRefusal,
  type SeedEnvironment,
  type SeedProfileTarget,
} from './seed-profile-guard';

/** Staging deployments are client targets: no local/ci/demo fallback. */
export const STAGING_DEPLOYMENT_PROFILE = 'client';

/** Explicit acknowledgement for loopback rehearsal of staging initialization. */
export const LOCAL_REHEARSAL_ACK_ENV = 'ISERVE_LOCAL_REHEARSAL_ACK';

function refusalMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export interface StagingTargetOptions {
  localRehearsal?: boolean;
}

/**
 * Resolves a safe staging initialization/reset target.
 *
 * Real staging requires NODE_ENV=production, an explicit `client` deployment
 * profile, the exact Compose database `db:5432/iserve_staging` and persistent
 * non-loopback S3 storage. Loopback rehearsal is a separate, explicitly
 * acknowledged mode for a loopback test-named database and loopback S3 only;
 * it can never accept a production or non-test target.
 */
export function assertStagingTargetEnvironment(
  env: SeedEnvironment = process.env,
  options: StagingTargetOptions = {},
): SeedProfileTarget {
  const localRehearsal = options.localRehearsal === true;
  if (localRehearsal) {
    if (env.NODE_ENV === 'production') {
      throw new SeedProfileRefusal(
        'Local rehearsal refuses NODE_ENV=production',
      );
    }
    if (env[LOCAL_REHEARSAL_ACK_ENV] !== '1') {
      throw new SeedProfileRefusal(
        `Local rehearsal requires explicit ${LOCAL_REHEARSAL_ACK_ENV}=1 acknowledgement`,
      );
    }
    try {
      assertLiveSeedEnvironment(env);
    } catch (error) {
      throw new SeedProfileRefusal(refusalMessage(error));
    }
    const target = buildSeedTarget(env);
    if (
      !target.isolated ||
      target.storage.driver !== 's3' ||
      !target.storage.loopback ||
      target.database.host !== 'loopback' ||
      !isTestDatabaseName(target.database.database)
    ) {
      throw new SeedProfileRefusal(
        'Local rehearsal requires a loopback test-named database and loopback s3 storage',
      );
    }
    return target;
  }

  if (env.NODE_ENV !== 'production') {
    throw new SeedProfileRefusal(
      'Staging initialization/reset requires NODE_ENV=production',
    );
  }
  if (env.ISERVE_DEPLOYMENT_PROFILE !== STAGING_DEPLOYMENT_PROFILE) {
    throw new SeedProfileRefusal(
      `Staging initialization/reset requires ISERVE_DEPLOYMENT_PROFILE=${STAGING_DEPLOYMENT_PROFILE}`,
    );
  }
  try {
    assertStagingTarget(env.DATABASE_URL, env.NODE_ENV);
  } catch (error) {
    throw new SeedProfileRefusal(refusalMessage(error));
  }
  try {
    assertLiveSeedEnvironment(env);
  } catch (error) {
    throw new SeedProfileRefusal(refusalMessage(error));
  }
  const target = buildSeedTarget(env);
  if (
    target.database.host !== STAGING_DATABASE_TARGET.host ||
    target.database.port !== STAGING_DATABASE_TARGET.port ||
    target.database.database !== STAGING_DATABASE_TARGET.database
  ) {
    throw new SeedProfileRefusal(
      `Staging initialization/reset refuses target ${target.display}`,
    );
  }
  if (target.storage.driver !== 's3' || target.storage.loopback) {
    throw new SeedProfileRefusal(
      'Staging initialization/reset requires persistent non-loopback s3 storage',
    );
  }
  return target;
}

/** Enforces explicit fingerprint confirmation without exposing credentials. */
export function assertStagingFingerprint(
  target: SeedProfileTarget,
  confirmFingerprint: string | undefined,
  required: boolean,
): void {
  const value = confirmFingerprint?.trim();
  if (!value) {
    if (required) {
      throw new SeedProfileRefusal(
        `--confirm-fingerprint ${target.fingerprint} is required for execution`,
      );
    }
    return;
  }
  if (!/^[0-9a-f]{24}$/.test(value) || value !== target.fingerprint) {
    throw new SeedProfileRefusal(
      `Fingerprint mismatch; expected --confirm-fingerprint ${target.fingerprint} for ${target.display}`,
    );
  }
}
