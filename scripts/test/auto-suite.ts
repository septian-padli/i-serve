import { FAST_TEST_FILES } from './fast-suite';
/**
 * Reviewed classification manifest for `test:auto`.
 *
 * The historical CSV under docs/chore/test-optimization/runs/R08.0 is evidence
 * only. Runtime planning reads this module, never the CSV. Every discovered
 * test/spec file must have exactly one entry here; unlisted files fail closed
 * in scheduler/inventory.ts.
 */
export type ExecutionCategory =
  | 'pure_unit'
  | 'component'
  | 'database'
  | 'storage'
  | 'e2e'
  | 'e2e_realtime'
  | 'build_artifact'
  | 'lifecycle_exclusive'
  | 'unknown';

export type ParallelSafety =
  'proven_safe' | 'conservative_serial' | 'exclusive' | 'unknown';

export type ManifestBackend =
  'fast' | 'unit' | 'integration' | 'e2e' | 'unsupported';

export interface ManifestEntry {
  file: string;
  suite: string;
  executionCategory: ExecutionCategory;
  parallelSafety: ParallelSafety;
  requiredResources: string;
  databaseRequired: boolean;
  databaseExclusive: boolean | 'unknown';
  garageRequired: boolean;
  realtimeRequired: boolean;
  applicationRequired: boolean;
  processIsolation: 'required' | 'not_required';
  artifactExclusive: boolean;
  mutableGlobalState: boolean;
  fixtureProfile: string;
  compatibleLane: string;
  evidenceReference: string;
  confidence: 'high' | 'medium' | 'unknown';
  unresolvedReason: string;
  backend: ManifestBackend;
  weight: number;
  groupable: boolean;
  needsSlot: boolean;
  effectiveRealtime: boolean;
  specialQa: boolean;
  ports: 'none' | 'ephemeral' | 'managed_slot';
}

export type MarkerClass =
  | 'destructive-database'
  | 'real-garage'
  | 'process-env-write'
  | 'subprocess'
  | 'temp-filesystem';

/**
 * Explicitly reviewed false positives where a static marker token appears in
 * fixture text without exercising the corresponding external service.
 */
export const REVIEWED_MARKER_FALSE_POSITIVES: Record<
  string,
  readonly MarkerClass[]
> = {
  // The fake docker wrapper prints the production image name to assert deploy
  // script arguments; no live Garage container or SDK client is exercised.
  'tests/verification/deploy-scripts.test.ts': ['real-garage'],
};
export const REVIEWED_FAST_MARKER_OVERRIDES: Record<
  string,
  readonly MarkerClass[]
> = {
  'tests/test-env/e2e-managed.test.ts': ['temp-filesystem'],
  'tests/test-env/ports.test.ts': ['temp-filesystem'],
};

export const SCHEDULER_TEST_FILES = [
  'tests/test-env/scheduler-inventory.test.ts',
  'tests/test-env/scheduler-plan.test.ts',
  'tests/test-env/scheduler-admission.test.ts',
  'tests/test-env/scheduler-orchestrate.test.ts',
] as const;

const FAST_CONSERVATIVE: Record<string, string> = {
  'src/features/student/activity-practice.test.tsx': 'env_override',
  'src/lib/query/access-batch.test.ts': 'env_override',
  'src/lib/query/assessment-polling.test.ts': 'process_global_state',
};

const FAST_TEST_ENV_TEMP = new Set<string>([
  'tests/test-env/build-freshness.test.ts',
  'tests/test-env/e2e-managed.test.ts',
  'tests/test-env/garage.test.ts',
  'tests/test-env/lease.test.ts',
  'tests/test-env/lifecycle.test.ts',
  'tests/test-env/locking-concurrency.test.ts',
  'tests/test-env/locking.test.ts',
  'tests/test-env/metadata.test.ts',
  'tests/test-env/ownership.test.ts',
  'tests/test-env/ports.test.ts',
  'tests/test-env/regression-negative.test.ts',
  'tests/test-env/reset.test.ts',
  'tests/test-env/runner-cleanup.test.ts',
  'tests/test-env/runner-recovery.test.ts',
  'tests/test-env/runner-shutdown.test.ts',
  'tests/test-env/runner.test.ts',
]);

const FAST_TEMP_FILESYSTEM = new Set<string>([
  ...FAST_TEST_ENV_TEMP,
  'tests/test-env/config.test.ts',
  'tests/test-env/config-metadata.test.ts',
  'tests/infrastructure/fast-suite.test.ts',
  'tests/infrastructure/preflight-root.test.ts',
  'tests/validation/cost/oracle-agreement.test.ts',
  'tests/validation/uat/validate-package.test.ts',
  'tests/verification/artifact-boundary.test.ts',
]);

const FAST_LOOPBACK = new Set<string>([
  'tests/test-env/e2e-managed.test.ts',
  'tests/test-env/ports.test.ts',
]);

const FAST_SUBPROCESS = new Set<string>([
  'tests/test-env/locking-concurrency.test.ts',
  'tests/test-env/runner-shutdown.test.ts',
]);

function suiteFromPath(file: string): string {
  const parts = file.split('/');
  if (parts[0] === 'src') {
    if (parts[1] === 'lib' && parts[2] === 'query') return 'query';
    if (parts[1] === 'lib' && parts[2] === 'ui') return 'ui';
    return parts[1] ?? 'src';
  }
  if (parts[0] === 'tests' || parts[0] === 'e2e') return parts[1] ?? parts[0];
  return 'other';
}

function fastResources(file: string): string {
  if (FAST_LOOPBACK.has(file)) return 'filesystem_temp;loopback_port';
  if (FAST_SUBPROCESS.has(file)) return 'filesystem_temp;subprocess';
  if (FAST_TEMP_FILESYSTEM.has(file)) return 'filesystem_temp';
  return 'none';
}

function fastEntries(): ManifestEntry[] {
  return FAST_TEST_FILES.map((file): ManifestEntry => {
    const conservativeProfile = FAST_CONSERVATIVE[file];
    const conservative = conservativeProfile !== undefined;
    const lifecycle = FAST_SUBPROCESS.has(file);
    const serial = conservative || lifecycle;
    const testEnv = file.startsWith('tests/test-env/');
    return {
      file,
      suite: suiteFromPath(file),
      executionCategory: lifecycle
        ? 'lifecycle_exclusive'
        : file.endsWith('.tsx') ||
            (FAST_TEST_ENV_TEMP.has(file) &&
              file !== 'tests/test-env/ports.test.ts')
          ? 'component'
          : 'pure_unit',
      parallelSafety: serial ? 'conservative_serial' : 'proven_safe',
      requiredResources: fastResources(file),
      databaseRequired: false,
      databaseExclusive: false,
      garageRequired: false,
      realtimeRequired: false,
      applicationRequired: false,
      processIsolation: serial ? 'required' : 'not_required',
      artifactExclusive: false,
      mutableGlobalState: conservative,
      fixtureProfile:
        conservativeProfile ?? (testEnv ? 'test_env_state' : 'none'),
      compatibleLane: 'pure',
      evidenceReference: lifecycle
        ? `R08.1 lifecycle_exclusive override:${file}`
        : conservative
          ? `self:${file}`
          : 'scripts/test/fast-suite.ts',
      confidence: 'high',
      unresolvedReason: '',
      backend: 'fast',
      weight: 1,
      groupable: !serial,
      needsSlot: false,
      effectiveRealtime: false,
      specialQa: false,
      ports:
        file in REVIEWED_FAST_MARKER_OVERRIDES || lifecycle
          ? 'ephemeral'
          : 'none',
    };
  });
}

const E2E_FIXTURE_PROFILES: ReadonlyArray<readonly [string, string]> = [
  ['e2e/aa-dashboard-results.spec.ts', 'e2e_browser,dashboard'],
  ['e2e/audio-player.spec.ts', 'e2e_full'],
  ['e2e/auth-guards.spec.ts', 'e2e_full'],
  ['e2e/b10-b11-finalization.spec.ts', 'e2e_dashboard'],
  ['e2e/banners.spec.ts', 'e2e_base'],
  ['e2e/catch-the-point.spec.ts', 'e2e_full'],
  ['e2e/email-verification.spec.ts', 'e2e_full'],
  ['e2e/fh13-banner-refresh.spec.ts', 'e2e_base'],
  ['e2e/fh14-session-isolation.spec.ts', 'e2e_dashboard'],
  ['e2e/invitations-onboarding.spec.ts', 'e2e_full'],
  ['e2e/invitations.spec.ts', 'e2e_full'],
  ['e2e/landing.spec.ts', 'e2e_full'],
  ['e2e/lecturer-journeys.spec.ts', 'e2e_browser'],
  ['e2e/lecturer-publish-notices.spec.ts', 'e2e_base'],
  ['e2e/lecturer-table-editing.spec.ts', 'e2e_base'],
  ['e2e/lecturer-xlsx-export.spec.ts', 'e2e_dashboard'],
  ['e2e/lecturer.spec.ts', 'e2e_full'],
  ['e2e/lifecycle-strict-mode.spec.ts', 'e2e_full'],
  ['e2e/navigation-locale.spec.ts', 'e2e_realtime'],
  ['e2e/password-recovery.spec.ts', 'e2e_full'],
  ['e2e/r01-access-api.spec.ts', 'e2e_dashboard'],
  ['e2e/r01-caching.spec.ts', 'e2e_dashboard'],
  ['e2e/r02-catalog.spec.ts', 'e2e_dashboard'],
  ['e2e/remediation.spec.ts', 'e2e_browser,dashboard'],
  ['e2e/route-matrix.spec.ts', 'e2e_browser'],
  ['e2e/run-3-1-browser.spec.ts', 'e2e_browser,dashboard'],
  ['e2e/run-4-1-browser-acceptance.spec.ts', 'e2e_browser,realtime'],
  ['e2e/run-4-1-contextual-browser.spec.ts', 'e2e_browser'],
  ['e2e/run-4-1-lecturer-monitoring.spec.ts', 'e2e_browser'],
  ['e2e/run-7-1-browser-lifecycle.spec.ts', 'e2e_realtime'],
  ['e2e/sign-in-methods.spec.ts', 'e2e_full'],
  ['e2e/student-auth.spec.ts', 'e2e_full'],
  ['e2e/student-journeys.spec.ts', 'e2e_realtime'],
  ['e2e/ui-refinement.spec.ts', 'e2e_full'],
  ['e2e/unified-qa-disclosure.spec.ts', 'e2e_browser'],
  ['e2e/vocab-focus-b05.spec.ts', 'e2e_full'],
  ['e2e/zz-run-2-1-worker-result.spec.ts', 'e2e_realtime'],
];

function e2eEntries(): ManifestEntry[] {
  return E2E_FIXTURE_PROFILES.map(([file, fixtureProfile]): ManifestEntry => {
    const profiles = fixtureProfile.split(',');
    const realtimeCategory =
      profiles.includes('e2e_realtime') || profiles.includes('realtime');
    const effectiveRealtime = realtimeCategory || profiles.includes('e2e_full');
    return {
      file,
      suite: 'e2e',
      executionCategory: realtimeCategory ? 'e2e_realtime' : 'e2e',
      parallelSafety: 'exclusive',
      requiredResources: realtimeCategory
        ? 'application_server;browser;postgres;realtime_server'
        : 'application_server;browser;postgres',
      databaseRequired: true,
      databaseExclusive: true,
      garageRequired: false,
      realtimeRequired: realtimeCategory,
      applicationRequired: true,
      processIsolation: 'required',
      artifactExclusive: true,
      mutableGlobalState: true,
      fixtureProfile,
      compatibleLane: 'e2e_serial',
      evidenceReference: 'scripts/test/test-env-runner.ts:62',
      confidence: 'high',
      unresolvedReason: '',
      backend: 'e2e',
      weight: realtimeCategory ? 10 : 8,
      groupable: false,
      needsSlot: true,
      effectiveRealtime,
      specialQa: false,
      ports: 'managed_slot',
    };
  });
}

const DB_EXCLUSIVE_FILES = [
  'tests/activity/activity-api.test.ts',
  'tests/activity/assess-activity.test.ts',
  'tests/activity/b04-catch-the-point.test.ts',
  'tests/activity/p12-contextual-selection.test.ts',
  'tests/activity/p12-hardening.test.ts',
  'tests/run-3-residuals/r21-03-04-withheld-statistics.test.ts',
  'tests/run-3-residuals/r21-05-assessed-at-ordering.test.ts',
  'tests/run-3-residuals/r21-05-statistics-ordering-h2.test.ts',
  'tests/run-3-residuals/r21-06-synthetic-label.test.ts',
  'tests/vocab-focus/p05-hardening.test.ts',
  'tests/auth/account-security-email.test.ts',
  'tests/auth/auth-email-lifecycle-integration.test.ts',
  'tests/auth/auth.test.ts',
  'tests/auth/email-delivery-honesty.test.ts',
  'tests/auth/email-verification-flow.test.ts',
  'tests/auth/email-verification-guard.test.ts',
  'tests/auth/email-verification-resend.test.ts',
  'tests/auth/identity-management.test.ts',
  'tests/auth/invitations-concurrency.test.ts',
  'tests/auth/invitations-delivery.test.ts',
  'tests/auth/invitations-onboarding.test.ts',
  'tests/auth/invitations-routes.test.ts',
  'tests/auth/invitations-service.test.ts',
  'tests/auth/password-recovery-concurrency.test.ts',
  'tests/auth/password-recovery-flow.test.ts',
  'tests/auth/passwordless-recovery.test.ts',
  'tests/auth/seed-accounts.test.ts',
  'tests/auth/sign-in-limit.test.ts',
  'tests/auth/sign-in-methods-routes.test.ts',
  'tests/banners/banner-image-service.test.ts',
  'tests/banners/banners-api.test.ts',
  'tests/banners/banners-service.test.ts',
  'tests/legal/legal-documents-api.test.ts',
  'tests/conversation/cross-process-stores.test.ts',
  'tests/conversation/sessions-api.test.ts',
  'tests/database/accounts-uniqueness.test.ts',
  'tests/database/banners.test.ts',
  'tests/database/database.test.ts',
  'tests/database/seed-banners.test.ts',
  'tests/database/seed-legal-documents.test.ts',
  'tests/database/seed-profile.test.ts',
  'tests/database/seed.test.ts',
  'tests/database/staging-content.test.ts',
  'tests/infrastructure/queue-boss.test.ts',
  'tests/integration/access-api.test.ts',
  'tests/integration/catalog-api.test.ts',
  'tests/integration/ordinary-student-activities.test.ts',
  'tests/integration/pg-boss-concurrency.test.ts',
  'tests/integration/pg-boss.test.ts',
  'tests/learning-content/activities-assets-api.test.ts',
  'tests/learning-content/ai-config-publication.test.ts',
  'tests/learning-content/historical-schema-upgrade.test.ts',
  'tests/learning-content/question-academic-metadata.test.ts',
  'tests/learning-content/student-answer-key-confidentiality.test.ts',
  'tests/learning-content/units-scenarios-api.test.ts',
  'tests/privacy/evidence-cleanup-minimization.test.ts',
  'tests/results/dashboard-aggregates-api.test.ts',
  'tests/results/export-security.test.ts',
  'tests/results/export-concurrency.test.ts',
  'tests/results/lecturer-xlsx-export.test.ts',
  'tests/results/lecturer-xlsx-independent-http.test.ts',
  'tests/results/lecturer-monitoring-filters-r41.test.ts',
  'tests/results/lecturer-monitoring-r41.test.ts',
  'tests/results/lecturer-monitoring-reconciliation.test.ts',
  'tests/results/results-statistics-api.test.ts',
  'tests/results/student-results-states.test.ts',
  'tests/results/student-result-refresh.test.tsx',
  'tests/vocab-focus/assess-vocab.test.ts',
  'tests/vocab-focus/vocab-api.test.ts',
  'tests/worker/assess-conversation.test.ts',
  'tests/worker/assess-recovery.test.ts',
  'tests/realtime/gateway.test.ts',
  'tests/auth/run-5-auth-lifecycle.test.ts',
  'tests/realtime/run-5-resilience.test.ts',
] as const;

const DB_CONSERVATIVE_FILES = [
  'tests/database/fk-indexes.test.ts',
  'tests/health/capabilities.test.ts',
  'tests/health/readiness.test.ts',
  'tests/health/run-5-operational-diagnostics.test.ts',
  'tests/integration/health.test.ts',
  'tests/learning-content/audio-generation-pipeline.test.ts',
  'tests/learning-content/gemini-tts-integration.test.ts',
] as const;

const PURE_CONSERVATIVE_FILES = [
  'src/components/patterns/data-table/use-data-table-url-state.test.ts',
  'tests/activity/p04-mixed-answer-assessment.test.ts',
  'tests/auth/email-verification-email.test.ts',
  'tests/auth/invitations-email-template.test.ts',
  'tests/auth/password-recovery-email.test.ts',
  'tests/calibration/compare.test.ts',
  'tests/calibration/oracle.test.ts',
  'tests/database/assessment-fixtures.test.ts',
  'tests/database/reset.test.ts',
  'tests/database/seed-anchor.test.ts',
  'tests/database/seed-audio.test.ts',
  'tests/database/seed-statistics-integrity.test.ts',
  'tests/infrastructure/ai/live/gemini-live-adapter.test.ts',
  'tests/infrastructure/ai/evaluator/evaluator-retry-policy.test.ts',
  'tests/infrastructure/ai/evaluator/gemini-evaluator-adapter-retry.test.ts',
  'tests/infrastructure/config/tts-provider-config.test.ts',
  'tests/infrastructure/queue-boss-startup-timeout.test.ts',
  'tests/integration/ws-loopback.test.ts',
  'tests/learning-content/p12-contextual-eligibility.test.ts',
  'tests/learning-content/student-catalog-view.test.ts',
  'tests/results/lecturer-results-search.test.ts',
  'tests/results/student-result-refresh-policy.test.ts',
  'tests/run-3-residuals/r21-01-02-abort-stale.test.ts',
  'tests/storage/backup-garage-assets.test.ts',
  'tests/storage/backup-object.test.ts',
  'tests/storage/purge-staging-guard.test.ts',
  'tests/vocab-focus/p05-policy.test.ts',
  'tests/student/run-5-ux-a11y.test.tsx',
  'tests/verification/audio-inventory.test.ts',
  'tests/verification/backup-restore-drill.test.ts',
  'tests/verification/deploy-scripts.test.ts',
] as const;

const PURE_ENV_OVERRIDE_FILES = [
  'src/lib/query/foundation.test.ts',
  'src/lib/query/intent-prefetch.test.ts',
  'tests/conversation/client-helpers.test.ts',
  'tests/infrastructure/ai-config.test.ts',
  'tests/infrastructure/config/development-loopback.test.ts',
  'tests/learning-content/storage-driver.test.ts',
] as const;

const PURE_PROCESS_GLOBAL_FILES = [
  'src/lib/query/cache-sync.test.ts',
  'tests/auth/password-recovery-guard.test.ts',
  'tests/infrastructure/auth-client-ip.test.ts',
  'tests/infrastructure/auth-rate-limit.test.ts',
  'tests/conversation/run-5-resilience.test.ts',
] as const;

const PURE_TEST_ENV_FILES = [
  'tests/test-env/e2e-fixtures.test.ts',
  'tests/test-env/postgres.test.ts',
  'tests/test-env/runner-descendant-recovery.test.ts',
] as const;

function backendForSuiteFile(file: string): ManifestBackend {
  return file.startsWith('tests/integration/') ? 'integration' : 'unit';
}

function baseSuiteEntry(
  file: string,
  overrides: Partial<ManifestEntry> &
    Pick<
      ManifestEntry,
      'executionCategory' | 'parallelSafety' | 'fixtureProfile'
    >,
): ManifestEntry {
  return {
    file,
    suite: suiteFromPath(file),
    requiredResources: 'none',
    databaseRequired: false,
    databaseExclusive: false,
    garageRequired: false,
    realtimeRequired: false,
    applicationRequired: false,
    processIsolation: 'required',
    artifactExclusive: false,
    mutableGlobalState: false,
    compatibleLane: 't1_or_t2',
    evidenceReference: `self:${file}`,
    confidence: 'high',
    unresolvedReason: '',
    backend: backendForSuiteFile(file),
    weight: 2,
    groupable: false,
    needsSlot: true,
    effectiveRealtime: false,
    specialQa: false,
    ports: 'none',
    ...overrides,
  };
}

function dbExclusiveEntries(): ManifestEntry[] {
  return DB_EXCLUSIVE_FILES.map((file): ManifestEntry => {
    const gateway =
      file === 'tests/realtime/gateway.test.ts' ||
      file === 'tests/realtime/run-5-resilience.test.ts';
    const subprocess =
      file === 'tests/database/database.test.ts' ||
      file === 'tests/integration/pg-boss-concurrency.test.ts';
    return baseSuiteEntry(file, {
      executionCategory: 'database',
      parallelSafety: 'exclusive',
      requiredResources: gateway
        ? 'postgres;realtime_server'
        : subprocess
          ? 'postgres;subprocess'
          : 'postgres',
      databaseRequired: true,
      databaseExclusive: true,
      garageRequired: false,
      realtimeRequired: gateway,
      applicationRequired: false,
      processIsolation: 'required',
      artifactExclusive: false,
      mutableGlobalState: true,
      fixtureProfile: gateway
        ? 'postgres_schema+realtime_server'
        : 'postgres_schema',
      compatibleLane: 't1_or_t2',
      evidenceReference: `self:${file}`,
      confidence: 'high',
      effectiveRealtime: gateway,
    });
  });
}

function dbConservativeEntries(): ManifestEntry[] {
  return DB_CONSERVATIVE_FILES.map((file): ManifestEntry => {
    const loopback =
      file === 'tests/health/capabilities.test.ts' ||
      file === 'tests/health/readiness.test.ts';
    return baseSuiteEntry(file, {
      executionCategory: 'database',
      parallelSafety: 'conservative_serial',
      requiredResources: loopback ? 'postgres;loopback_port' : 'postgres',
      databaseRequired: true,
      databaseExclusive: false,
      garageRequired: false,
      realtimeRequired: false,
      applicationRequired: false,
      processIsolation: 'required',
      artifactExclusive: false,
      mutableGlobalState: true,
      fixtureProfile: 'postgres_schema',
      compatibleLane: 't1_or_t2',
      evidenceReference: `self:${file}`,
      confidence: 'medium',
    });
  });
}

function pureConservativeEntries(): ManifestEntry[] {
  const entries: ManifestEntry[] = [];
  for (const file of PURE_CONSERVATIVE_FILES) {
    entries.push(
      baseSuiteEntry(file, {
        executionCategory: file.endsWith('.tsx') ? 'component' : 'pure_unit',
        parallelSafety: 'conservative_serial',
        requiredResources:
          file === 'tests/integration/ws-loopback.test.ts'
            ? 'loopback_port'
            : 'none',
        fixtureProfile: 'none',
        compatibleLane: 't1_or_t2',
        mutableGlobalState: false,
        evidenceReference:
          file ===
          'src/components/patterns/data-table/use-data-table-url-state.test.ts'
            ? `self:${file}:1`
            : 'R02/02-fast-test-inventory.csv',
        confidence: 'medium',
      }),
    );
  }
  for (const file of PURE_ENV_OVERRIDE_FILES) {
    entries.push(
      baseSuiteEntry(file, {
        executionCategory: 'pure_unit',
        parallelSafety: 'conservative_serial',
        fixtureProfile: 'env_override',
        compatibleLane: 't1_or_t2',
        mutableGlobalState: true,
        evidenceReference: `self:${file}`,
        confidence: 'high',
      }),
    );
  }
  for (const file of PURE_PROCESS_GLOBAL_FILES) {
    entries.push(
      baseSuiteEntry(file, {
        executionCategory: 'pure_unit',
        parallelSafety: 'conservative_serial',
        fixtureProfile: 'process_global_state',
        compatibleLane: 't1_or_t2',
        mutableGlobalState: true,
        evidenceReference: `self:${file}`,
        confidence: 'high',
      }),
    );
  }
  for (const file of PURE_TEST_ENV_FILES) {
    const mutable = file === 'tests/test-env/e2e-fixtures.test.ts';
    entries.push(
      baseSuiteEntry(file, {
        executionCategory:
          file === 'tests/test-env/postgres.test.ts'
            ? 'pure_unit'
            : 'component',
        parallelSafety: 'conservative_serial',
        requiredResources: 'filesystem_temp',
        fixtureProfile: 'test_env_state',
        compatibleLane: 't1_or_t2',
        mutableGlobalState: mutable,
        evidenceReference: `self:${file}`,
        confidence: 'medium',
      }),
    );
  }
  return entries;
}

function storageEntries(): ManifestEntry[] {
  return [
    baseSuiteEntry('tests/garage/audio-pipeline.test.ts', {
      executionCategory: 'storage',
      parallelSafety: 'exclusive',
      requiredResources:
        'docker;garage_s3;network_loopback;filesystem_temp;postgres',
      databaseRequired: true,
      databaseExclusive: true,
      garageRequired: true,
      realtimeRequired: false,
      applicationRequired: false,
      processIsolation: 'required',
      artifactExclusive: false,
      mutableGlobalState: true,
      fixtureProfile: 'garage_container+postgres_schema',
      compatibleLane: 'exclusive',
      evidenceReference: 'self:tests/garage/audio-pipeline.test.ts:41',
      confidence: 'medium',
      weight: 4,
    }),
    baseSuiteEntry('tests/garage/lifecycle.test.ts', {
      executionCategory: 'storage',
      parallelSafety: 'exclusive',
      requiredResources: 'docker;garage_s3;network_loopback;filesystem_temp',
      databaseRequired: false,
      databaseExclusive: false,
      garageRequired: true,
      realtimeRequired: false,
      applicationRequired: false,
      processIsolation: 'required',
      artifactExclusive: false,
      mutableGlobalState: true,
      fixtureProfile: 'garage_container',
      compatibleLane: 'exclusive',
      evidenceReference: 'self:tests/garage/lifecycle.test.ts:18',
      confidence: 'medium',
      weight: 4,
    }),
  ];
}

function unknownEntries(): ManifestEntry[] {
  return [
    baseSuiteEntry('tests/database/full-seed-integrity.test.ts', {
      executionCategory: 'unknown',
      parallelSafety: 'unknown',
      requiredResources: 'postgres;docker;garage_s3',
      databaseRequired: true,
      databaseExclusive: 'unknown',
      garageRequired: true,
      realtimeRequired: false,
      applicationRequired: false,
      processIsolation: 'required',
      artifactExclusive: false,
      mutableGlobalState: true,
      fixtureProfile: 'special_qa_compose',
      compatibleLane: 'unknown',
      evidenceReference: 'self:tests/database/full-seed-integrity.test.ts:16',
      confidence: 'medium',
      unresolvedReason:
        'Requires SEED_INTEGRITY_QA=1, ambient DATABASE_URL, and the isolated iserve-seed-qa Compose project (postgres+Garage); not runnable via managed run-suite.',
      backend: 'unsupported',
      weight: 0,
      groupable: false,
      needsSlot: true,
      effectiveRealtime: false,
      specialQa: true,
      ports: 'none',
    }),
  ];
}

function schedulerEntries(): ManifestEntry[] {
  return SCHEDULER_TEST_FILES.map((file) =>
    baseSuiteEntry(file, {
      executionCategory: 'pure_unit',
      parallelSafety: 'conservative_serial',
      requiredResources: 'filesystem_temp',
      fixtureProfile: 'test_env_state',
      compatibleLane: 't1_or_t2',
      mutableGlobalState: false,
      evidenceReference: 'R08.1 reviewed scheduler test manifest',
      confidence: 'medium',
    }),
  );
}

export const MANIFEST: readonly ManifestEntry[] = [
  ...fastEntries(),
  ...e2eEntries(),
  ...dbExclusiveEntries(),
  ...dbConservativeEntries(),
  ...pureConservativeEntries(),
  ...storageEntries(),
  ...unknownEntries(),
  ...schedulerEntries(),
];

export const MANIFEST_BY_FILE: ReadonlyMap<string, ManifestEntry> = new Map(
  MANIFEST.map((entry) => [entry.file, entry]),
);

export interface ManifestIssue {
  file: string;
  message: string;
}

const EXACT_CATEGORIES: ReadonlySet<string> = new Set([
  'pure_unit',
  'component',
  'database',
  'storage',
  'e2e',
  'e2e_realtime',
  'build_artifact',
  'lifecycle_exclusive',
  'unknown',
]);

const EXACT_SAFETY: ReadonlySet<string> = new Set([
  'proven_safe',
  'conservative_serial',
  'exclusive',
  'unknown',
]);

const TEST_PATH_PATTERN =
  /^(?:(?:tests|src)\/.+\.(?:test|spec)\.[cm]?[jt]sx?|e2e\/.+\.spec\.ts)$/;

export function validateManifest(
  entries: readonly ManifestEntry[] = MANIFEST,
  fastFiles: readonly string[] = FAST_TEST_FILES,
): ManifestIssue[] {
  const issues: ManifestIssue[] = [];
  const fastSet = new Set(fastFiles);
  const seen = new Set<string>();
  for (const entry of entries) {
    if (seen.has(entry.file)) {
      issues.push({ file: entry.file, message: 'duplicate manifest entry' });
    }
    seen.add(entry.file);
    if (!TEST_PATH_PATTERN.test(entry.file)) {
      issues.push({
        file: entry.file,
        message: 'path is not a selectable test/spec file',
      });
    }
    if (entry.file.startsWith('/') || entry.file.includes('/../')) {
      issues.push({ file: entry.file, message: 'unsafe manifest path' });
    }
    if (!EXACT_CATEGORIES.has(entry.executionCategory)) {
      issues.push({
        file: entry.file,
        message: `invalid executionCategory: ${entry.executionCategory}`,
      });
    }
    if (!EXACT_SAFETY.has(entry.parallelSafety)) {
      issues.push({
        file: entry.file,
        message: `invalid parallelSafety: ${entry.parallelSafety}`,
      });
    }
    if (entry.parallelSafety === 'proven_safe') {
      if (!fastSet.has(entry.file)) {
        issues.push({
          file: entry.file,
          message: 'proven_safe is only allowed for FAST_TEST_FILES members',
        });
      }
      if (
        entry.executionCategory !== 'pure_unit' &&
        entry.executionCategory !== 'component'
      ) {
        issues.push({
          file: entry.file,
          message: 'proven_safe requires pure_unit or component',
        });
      }
      if (entry.mutableGlobalState) {
        issues.push({
          file: entry.file,
          message: 'proven_safe cannot carry mutable-global state',
        });
      }
      if (
        entry.databaseRequired ||
        entry.garageRequired ||
        entry.applicationRequired
      ) {
        issues.push({
          file: entry.file,
          message: 'proven_safe cannot require services',
        });
      }
    }
    if (fastSet.has(entry.file)) {
      if (entry.backend !== 'fast' || entry.needsSlot) {
        issues.push({
          file: entry.file,
          message: 'FAST_TEST_FILES members must route to fast without a slot',
        });
      }
      if (entry.weight !== 1) {
        issues.push({
          file: entry.file,
          message: 'fast workers must have weight 1',
        });
      }
    } else if (entry.backend === 'fast') {
      issues.push({
        file: entry.file,
        message: 'fast backend is reserved for FAST_TEST_FILES members',
      });
    }
    const fastSubprocess =
      entry.backend === 'fast' &&
      entry.requiredResources.split(';').includes('subprocess');
    const fastLifecycle =
      entry.backend === 'fast' &&
      entry.executionCategory === 'lifecycle_exclusive';
    if (fastSubprocess || fastLifecycle) {
      if (entry.executionCategory !== 'lifecycle_exclusive') {
        issues.push({
          file: entry.file,
          message:
            'fast subprocess entries must use lifecycle_exclusive category',
        });
      }
      if (entry.parallelSafety !== 'conservative_serial') {
        issues.push({
          file: entry.file,
          message: 'fast lifecycle entries must be conservative_serial',
        });
      }
      if (entry.groupable) {
        issues.push({
          file: entry.file,
          message: 'fast lifecycle entries must not be groupable',
        });
      }
      if (entry.processIsolation !== 'required') {
        issues.push({
          file: entry.file,
          message: 'fast lifecycle entries must require process isolation',
        });
      }
    }
    if (
      entry.executionCategory === 'e2e' ||
      entry.executionCategory === 'e2e_realtime'
    ) {
      if (entry.backend !== 'e2e') {
        issues.push({
          file: entry.file,
          message: 'E2E entries must use the e2e backend',
        });
      }
      if (!entry.needsSlot) {
        issues.push({
          file: entry.file,
          message: 'E2E entries must require a slot',
        });
      }
      if (entry.parallelSafety !== 'exclusive') {
        issues.push({
          file: entry.file,
          message: 'E2E entries must be exclusive',
        });
      }
      if (entry.garageRequired) {
        issues.push({
          file: entry.file,
          message: 'managed E2E must not require real Garage',
        });
      }
      if (
        entry.executionCategory === 'e2e_realtime' &&
        !entry.effectiveRealtime
      ) {
        issues.push({
          file: entry.file,
          message: 'e2e_realtime must reserve effective realtime',
        });
      }
    }
    if (entry.fixtureProfile === 'e2e_full' && !entry.effectiveRealtime) {
      issues.push({
        file: entry.file,
        message: 'e2e_full profile starts realtime and must reserve it',
      });
    }
    if (entry.parallelSafety === 'unknown') {
      if (!entry.specialQa || entry.backend !== 'unsupported') {
        issues.push({
          file: entry.file,
          message: 'unknown entries must be explicit special QA exclusions',
        });
      }
    } else if (entry.backend === 'unsupported') {
      issues.push({
        file: entry.file,
        message: 'schedulable entries need a concrete backend',
      });
    }
    if (entry.backend !== 'fast' && entry.backend !== 'unsupported') {
      if (!entry.needsSlot) {
        issues.push({
          file: entry.file,
          message: 'suite/E2E entries must require a slot',
        });
      }
    }
    if (
      entry.parallelSafety !== 'unknown' &&
      entry.backend !== 'unsupported' &&
      (!Number.isInteger(entry.weight) || entry.weight < 1 || entry.weight > 24)
    ) {
      issues.push({
        file: entry.file,
        message: `invalid weight: ${entry.weight}`,
      });
    }
    if (
      entry.executionCategory === 'database' &&
      entry.parallelSafety === 'proven_safe'
    ) {
      issues.push({
        file: entry.file,
        message: 'database work cannot be proven_safe',
      });
    }
  }
  for (const file of fastFiles) {
    if (!seen.has(file)) {
      issues.push({
        file,
        message: 'FAST_TEST_FILES member missing from manifest',
      });
    }
  }
  for (const file of SCHEDULER_TEST_FILES) {
    if (entries === MANIFEST && !seen.has(file)) {
      issues.push({
        file,
        message: 'scheduler test missing explicit manifest entry',
      });
    }
  }
  return issues;
}

export function detectMarkers(source: string): MarkerClass[] {
  const markers = new Set<MarkerClass>();
  if (/\bDROP\s+(?:SCHEMA|DATABASE|TABLE)\b|resetAndMigrate/.test(source)) {
    markers.add('destructive-database');
  }
  if (/dxflrs\/garage|@aws-sdk\/client-s3|\bS3Client\b/.test(source)) {
    markers.add('real-garage');
  }
  if (/process\.env(?:\.[A-Za-z0-9_]+|\[[^\]]+\])\s*=(?!=)/.test(source)) {
    markers.add('process-env-write');
  }
  if (
    /\bBun\.spawn(?:Sync)?\b|\bnode:child_process\b|\bexecFileSync\b|\bspawnSync\b/.test(
      source,
    )
  ) {
    markers.add('subprocess');
  }
  if (/\b(?:mkdtemp|mkdtempSync)\b/.test(source)) {
    markers.add('temp-filesystem');
  }
  return [...markers].sort();
}

export function markerContradictions(
  entry: ManifestEntry,
  markers: readonly MarkerClass[],
): string[] {
  const contradictions: string[] = [];
  const falsePositives = new Set(
    REVIEWED_MARKER_FALSE_POSITIVES[entry.file] ?? [],
  );
  const markerSet = new Set(
    markers.filter((marker) => !falsePositives.has(marker)),
  );
  if (
    entry.databaseExclusive === false &&
    markerSet.has('destructive-database')
  ) {
    contradictions.push(
      'destructive database marker contradicts databaseExclusive=false',
    );
  }
  if (!entry.garageRequired && markerSet.has('real-garage')) {
    contradictions.push('real Garage marker contradicts garageRequired=false');
  }
  if (entry.parallelSafety === 'proven_safe') {
    const allowed = new Set<MarkerClass>(
      REVIEWED_FAST_MARKER_OVERRIDES[entry.file] ?? [],
    );
    if (
      markerSet.has('temp-filesystem') &&
      !entry.requiredResources.includes('filesystem_temp')
    ) {
      contradictions.push(
        'temp-root marker on proven_safe entry lacks recorded temp override',
      );
    }
    for (const marker of [
      'destructive-database',
      'real-garage',
      'process-env-write',
      'subprocess',
    ] as const) {
      if (markerSet.has(marker) && !allowed.has(marker)) {
        contradictions.push(
          `${marker} marker contradicts proven_safe without a reviewed override`,
        );
      }
    }
  }
  return contradictions;
}

/** Parse the historical CSV only for deterministic reconciliation tests. */
export function parseClassificationCsv(
  csv: string,
): Array<Record<string, string>> {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let index = 0; index < csv.length; index += 1) {
    const char = csv[index] ?? '';
    if (quoted) {
      if (char === '"') {
        if (csv[index + 1] === '"') {
          field += '"';
          index += 1;
        } else {
          quoted = false;
        }
      } else {
        field += char;
      }
      continue;
    }
    if (char === '"') {
      quoted = true;
    } else if (char === ',') {
      row.push(field);
      field = '';
    } else if (char === '\n') {
      row.push(field);
      field = '';
      if (row.some((value) => value !== '')) rows.push(row);
      row = [];
    } else if (char !== '\r') {
      field += char;
    }
  }
  if (field !== '' || row.length > 0) {
    row.push(field);
    if (row.some((value) => value !== '')) rows.push(row);
  }
  const [header, ...body] = rows;
  if (!header) return [];
  return body.map((values) =>
    Object.fromEntries(
      header.map((key, index) => [key, values[index] ?? ''] as const),
    ),
  );
}

export function manifestByFile(
  entries: readonly ManifestEntry[] = MANIFEST,
): ReadonlyMap<string, ManifestEntry> {
  return new Map(entries.map((entry) => [entry.file, entry]));
}

export function isSpecialQa(entry: ManifestEntry): boolean {
  return (
    entry.specialQa ||
    entry.executionCategory === 'unknown' ||
    entry.parallelSafety === 'unknown'
  );
}

export function specialQaCommand(entry: ManifestEntry): string {
  if (entry.file === 'tests/database/full-seed-integrity.test.ts') {
    return 'SEED_INTEGRITY_QA=1 bun test tests/database/full-seed-integrity.test.ts';
  }
  return `bun test ${entry.file}`;
}
