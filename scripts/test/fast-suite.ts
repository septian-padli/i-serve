import { existsSync, readdirSync, realpathSync, statSync } from 'node:fs';
import { isAbsolute, relative, resolve, sep } from 'node:path';

export const REPO_ROOT = resolve(import.meta.dir, '../..');

const TEST_FILE_PATTERN = /^(?:tests|src)\/.+\.(?:test|spec)\.[cm]?[jt]sx?$/;
const TEST_NAME_PATTERN = /\.(?:test|spec)\.[cm]?[jt]sx?$/;

/**
 * Files that may run in `test:fast`. Selection is an explicit allowlist so a
 * new or unclassified test never enters the fast suite by directory accident.
 * Keep this synchronized with the R02 inventory and docs/TEST_STRATEGY.md.
 */
export const FAST_TEST_FILES = [
  'src/components/layout/shell-spacing.test.tsx',
  'src/components/patterns/audio-player/audio-player.test.tsx',
  'src/components/patterns/conversation-transcript.test.tsx',
  'src/components/patterns/data-table/data-table.test.tsx',
  'src/components/patterns/responsive-nav.test.tsx',
  'src/components/patterns/rich-text-content.test.tsx',
  'src/components/patterns/section-header.test.tsx',
  'src/components/patterns/stat-card.test.tsx',
  'src/components/ui/button.test.tsx',
  'src/components/ui/orb.test.tsx',
  'src/components/ui/segmented-switch.test.tsx',
  'src/components/ui/select.test.tsx',
  'src/components/ui/sheet.test.tsx',
  'src/features/activity/audio-validation.test.ts',
  'src/features/application/protected-access-denied.test.tsx',
  'src/features/banners/use-banners.test.ts',
  'src/features/conversation/reconnect.test.ts',
  'src/features/landing/landing.test.tsx',
  'src/features/legal/legal.test.tsx',
  'src/features/learning-content/media-reuse.test.ts',
  'src/features/lecturer/activity-settings.test.ts',
  'src/features/lecturer/banner-draft-state.test.ts',
  'src/features/lecturer/banner-image-field.test.tsx',
  'src/features/lecturer/banner-repeater-item.test.tsx',
  'src/features/lecturer/lecturer-dashboard-data.test.ts',
  'src/features/lecturer/lecturer-dashboard-preview-data.test.ts',
  'src/features/lecturer/lookup-pagination.test.ts',
  'src/features/lecturer/query-helpers.test.ts',
  'src/features/lecturer/question-bank-state.test.ts',
  'src/features/lecturer/result-detail.test.tsx',
  'src/features/lecturer/result-monitoring.test.tsx',
  'src/features/lecturer/scenario-create.test.ts',
  'src/features/lecturer/shared.test.tsx',
  'src/features/lecturer/vocab-settings.test.ts',
  'src/features/lecturer/xlsx-export-menu.test.tsx',
  'src/features/prototype/adapters.test.ts',
  'src/features/prototype/boundaries.test.tsx',
  'src/features/prototype/fixtures.test.ts',
  'src/features/prototype/store.test.ts',
  'src/features/results/lecturer-xlsx-download.test.ts',
  'src/features/student/activity-practice.test.tsx',
  'src/features/student/activity-recording.test.ts',
  'src/features/student/conversation-leave-guard.test.ts',
  'src/features/student/history-query.test.ts',
  'src/features/student/learning-catalog.test.tsx',
  'src/features/student/result-detail-helpers.test.ts',
  'src/features/student/result-summary-cache.test.ts',
  'src/features/student/student-cache.test.ts',
  'src/features/student/student-data.test.ts',
  'src/features/student/student-views.test.tsx',
  'src/features/student/unit-cache.test.ts',
  'src/features/student/unit-detail-view.test.tsx',
  'src/lib/query/access-batch-context.test.ts',
  'src/lib/query/access-batch.test.ts',
  'src/lib/query/assessment-polling.test.ts',
  'src/lib/query/keys.test.ts',
  'src/lib/query/query-client.test.ts',
  'src/lib/time-zone.test.ts',
  'src/lib/ui/navigation.test.ts',
  'tests/auth/email-unavailable-copy.test.ts',
  'tests/auth/google-oauth-policy.test.ts',
  'tests/banners/banner-dto.test.ts',
  'tests/banners/banner-image.test.ts',
  'tests/banners/banner-mappers.test.ts',
  'tests/contracts/canonical-fixtures.test.ts',
  'tests/contracts/contract-annotations.test.ts',
  'tests/assessment/scoring-parity.test.ts',
  'tests/assessment/withheld-outcomes.test.ts',
  'tests/contracts/dto-parity.test.ts',
  'tests/contracts/dto-source.test.ts',
  'tests/contracts/generated-drift.test.ts',
  'tests/conversation/history-search-scope.test.ts',
  'tests/conversation/mock-live-wav.test.ts',
  'tests/conversation/prompt-assembler.test.ts',
  'tests/conversation/scoring.test.ts',
  'tests/conversation/session-etag.test.ts',
  'tests/conversation/speech-pronunciation-policy.test.ts',
  'tests/database/guard.test.ts',
  'tests/database/practice-fixtures.test.ts',
  'tests/database/recompute-statistics.test.ts',
  'tests/database/seed-full-guard.test.ts',
  'tests/database/seed-profile-guard.test.ts',
  'tests/database/staging-init.test.ts',
  'tests/database/staging-reset.test.ts',
  'tests/results/lecturer-xlsx-acceptance.test.ts',
  'tests/results/lecturer-xlsx-policy.test.ts',
  'tests/results/lecturer-xlsx-workbook.test.ts',
  'tests/fixtures/r02-catalog-fixtures.test.ts',
  'tests/infrastructure/ai/evaluator/gemini-evaluator-adapter.test.ts',
  'tests/infrastructure/ai/evaluator/gemini-vocab-feedback.test.ts',
  'tests/infrastructure/ai/speech/azure-speech-adapter.test.ts',
  'tests/infrastructure/ai/tts/gemini-tts-generator.test.ts',
  'tests/infrastructure/ai/tts/tts-quota-gate.test.ts',
  'tests/vocab-focus/vocab-scoring.test.ts',
  'tests/infrastructure/deploy-ai-preflight.test.ts',
  'tests/infrastructure/fast-suite.test.ts',
  'tests/infrastructure/preflight-root.test.ts',
  'tests/infrastructure/provider-identity.test.ts',
  'tests/infrastructure/test-smtp-preload.test.ts',
  'tests/integration/observability/logging.test.ts',
  'tests/learning-content/academic-parity.test.ts',
  'tests/learning-content/catalog-contract.test.ts',
  'tests/policy/legacy-policy.test.ts',
  'tests/realtime/binary-frame.test.ts',
  'tests/realtime/objective-evaluator.test.ts',
  'tests/test-env/build-freshness.test.ts',
  'tests/test-env/compose.test.ts',
  'tests/test-env/config-metadata.test.ts',
  'tests/test-env/e2e-managed.test.ts',
  'tests/test-env/config.test.ts',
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
  'tests/validation/capacity/capacity-readiness.test.ts',
  'tests/validation/cost/accounting.test.ts',
  'tests/validation/cost/oracle-agreement.test.ts',
  'tests/validation/cost/policies.test.ts',
  'tests/validation/cost/scenarios.test.ts',
  'tests/validation/shared/offline-isolation.test.ts',
  'tests/validation/speech/adapter-contract.test.ts',
  'tests/validation/speech/cancellation-contract.test.ts',
  'tests/validation/speech/cross-domain.test.ts',
  'tests/validation/speech/determinism.test.ts',
  'tests/validation/speech/response-contract.test.ts',
  'tests/validation/speech/worker-abort-contract.test.ts',
  'tests/validation/uat/coverage.test.ts',
  'tests/validation/uat/journeys.test.ts',
  'tests/validation/uat/render.test.ts',
  'tests/validation/uat/validate-package.test.ts',
  'tests/activity/activity-inactivity.test.ts',
  'tests/verification/artifact-boundary.test.ts',
  'tests/verification/docker-image-packaging.test.ts',
  'tests/verification/select-tests.test.ts',
] as const;

/**
 * Current non-E2E tests that intentionally stay outside `test:fast`. This list
 * only distinguishes known exclusions from newly added, unclassified files so
 * the runner can warn without loading the historical audit CSV at runtime.
 */
export const KNOWN_EXCLUDED_TEST_FILES = [
  'src/components/patterns/data-table/use-data-table-url-state.test.ts',
  'src/lib/query/cache-sync.test.ts',
  'src/lib/query/foundation.test.ts',
  'src/lib/query/intent-prefetch.test.ts',
  'tests/activity/activity-api.test.ts',
  'tests/activity/p04-mixed-answer-assessment.test.ts',
  'tests/activity/assess-activity.test.ts',
  'tests/activity/b04-catch-the-point.test.ts',
  'tests/activity/p12-contextual-selection.test.ts',
  'tests/activity/p12-hardening.test.ts',
  'tests/auth/account-security-email.test.ts',
  'tests/auth/auth-email-lifecycle-integration.test.ts',
  'tests/auth/auth.test.ts',
  'tests/auth/email-delivery-honesty.test.ts',
  'tests/auth/email-verification-email.test.ts',
  'tests/auth/email-verification-flow.test.ts',
  'tests/auth/email-verification-guard.test.ts',
  'tests/auth/email-verification-resend.test.ts',
  'tests/auth/identity-management.test.ts',
  'tests/auth/invitations-concurrency.test.ts',
  'tests/auth/invitations-delivery.test.ts',
  'tests/auth/invitations-email-template.test.ts',
  'tests/auth/invitations-onboarding.test.ts',
  'tests/auth/invitations-routes.test.ts',
  'tests/auth/invitations-service.test.ts',
  'tests/auth/password-recovery-concurrency.test.ts',
  'tests/auth/password-recovery-email.test.ts',
  'tests/auth/password-recovery-flow.test.ts',
  'tests/auth/password-recovery-guard.test.ts',
  'tests/auth/passwordless-recovery.test.ts',
  'tests/auth/run-5-auth-lifecycle.test.ts',
  'tests/auth/seed-accounts.test.ts',
  'tests/auth/sign-in-methods-routes.test.ts',
  'tests/banners/banner-image-service.test.ts',
  'tests/banners/banners-api.test.ts',
  'tests/banners/banners-service.test.ts',
  'tests/legal/legal-documents-api.test.ts',
  'tests/calibration/compare.test.ts',
  'tests/calibration/oracle.test.ts',
  'tests/conversation/client-helpers.test.ts',
  'tests/conversation/cross-process-stores.test.ts',
  'tests/conversation/run-5-resilience.test.ts',
  'tests/conversation/sessions-api.test.ts',
  'tests/database/accounts-uniqueness.test.ts',
  'tests/database/assessment-fixtures.test.ts',
  'tests/database/banners.test.ts',
  'tests/database/database.test.ts',
  'tests/database/fk-indexes.test.ts',
  'tests/database/full-seed-integrity.test.ts',
  'tests/database/reset.test.ts',
  'tests/database/seed-anchor.test.ts',
  'tests/database/seed-audio.test.ts',
  'tests/database/seed-banners.test.ts',
  'tests/database/seed-legal-documents.test.ts',
  'tests/database/seed-profile.test.ts',
  'tests/database/seed-statistics-integrity.test.ts',
  'tests/database/seed.test.ts',
  'tests/database/staging-content.test.ts',
  'tests/garage/audio-pipeline.test.ts',
  'tests/garage/lifecycle.test.ts',
  'tests/health/capabilities.test.ts',
  'tests/health/readiness.test.ts',
  'tests/health/run-5-operational-diagnostics.test.ts',
  'tests/infrastructure/ai-config.test.ts',
  'tests/infrastructure/ai/live/gemini-live-adapter.test.ts',
  'tests/infrastructure/auth-client-ip.test.ts',
  'tests/infrastructure/auth-rate-limit.test.ts',
  'tests/infrastructure/config/development-loopback.test.ts',
  'tests/infrastructure/config/tts-provider-config.test.ts',
  'tests/infrastructure/queue-boss-startup-timeout.test.ts',
  'tests/infrastructure/queue-boss.test.ts',
  'tests/integration/access-api.test.ts',
  'tests/integration/catalog-api.test.ts',
  'tests/integration/health.test.ts',
  'tests/auth/sign-in-limit.test.ts',
  'tests/integration/ordinary-student-activities.test.ts',
  'tests/integration/pg-boss-concurrency.test.ts',
  'tests/integration/pg-boss.test.ts',
  'tests/integration/ws-loopback.test.ts',
  'tests/learning-content/activities-assets-api.test.ts',
  'tests/learning-content/ai-config-publication.test.ts',
  'tests/learning-content/audio-generation-pipeline.test.ts',
  'tests/learning-content/gemini-tts-integration.test.ts',
  'tests/learning-content/historical-schema-upgrade.test.ts',
  'tests/learning-content/p12-contextual-eligibility.test.ts',
  'tests/learning-content/question-academic-metadata.test.ts',
  'tests/learning-content/storage-driver.test.ts',
  'tests/learning-content/student-answer-key-confidentiality.test.ts',
  'tests/learning-content/student-catalog-view.test.ts',
  'tests/learning-content/units-scenarios-api.test.ts',
  'tests/privacy/evidence-cleanup-minimization.test.ts',
  'tests/realtime/gateway.test.ts',
  'tests/realtime/run-5-resilience.test.ts',
  'tests/results/dashboard-aggregates-api.test.ts',
  'tests/results/export-concurrency.test.ts',
  'tests/results/export-security.test.ts',
  'tests/results/lecturer-monitoring-filters-r41.test.ts',
  'tests/results/lecturer-monitoring-r41.test.ts',
  'tests/results/lecturer-monitoring-reconciliation.test.ts',
  'tests/results/lecturer-results-search.test.ts',
  'tests/results/results-statistics-api.test.ts',
  'tests/results/student-result-refresh-policy.test.ts',
  'tests/results/student-result-refresh.test.tsx',
  'tests/results/student-results-states.test.ts',
  'tests/run-3-residuals/r21-01-02-abort-stale.test.ts',
  'tests/run-3-residuals/r21-03-04-withheld-statistics.test.ts',
  'tests/run-3-residuals/r21-05-assessed-at-ordering.test.ts',
  'tests/run-3-residuals/r21-05-statistics-ordering-h2.test.ts',
  'tests/run-3-residuals/r21-06-synthetic-label.test.ts',
  'tests/storage/backup-garage-assets.test.ts',
  'tests/storage/backup-object.test.ts',
  'tests/storage/purge-staging-guard.test.ts',
  'tests/student/run-5-ux-a11y.test.tsx',
  'tests/test-env/e2e-fixtures.test.ts',
  'tests/test-env/postgres.test.ts',
  'tests/test-env/runner-descendant-recovery.test.ts',
  'tests/test-env/scheduler-admission.test.ts',
  'tests/test-env/scheduler-inventory.test.ts',
  'tests/test-env/scheduler-orchestrate.test.ts',
  'tests/test-env/scheduler-plan.test.ts',
  'tests/verification/audio-inventory.test.ts',
  'tests/verification/backup-restore-drill.test.ts',
  'tests/verification/deploy-scripts.test.ts',
  'tests/vocab-focus/assess-vocab.test.ts',
  'tests/vocab-focus/p05-hardening.test.ts',
  'tests/vocab-focus/p05-policy.test.ts',
  'tests/vocab-focus/vocab-api.test.ts',
  'tests/worker/assess-conversation.test.ts',
  'tests/worker/assess-recovery.test.ts',
] as const;

export class FastSelectionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'FastSelectionError';
  }
}

function assertManifestPath(file: string): void {
  const segments = file.split('/');
  if (
    file.includes('\\') ||
    segments.includes('..') ||
    !TEST_FILE_PATTERN.test(file)
  ) {
    throw new Error(`invalid manifest test path: ${file}`);
  }
}

export function assertManifestValid(
  fastFiles: readonly string[] = FAST_TEST_FILES,
  excludedFiles: readonly string[] = KNOWN_EXCLUDED_TEST_FILES,
): void {
  if (fastFiles.length === 0) {
    throw new Error('FAST_TEST_FILES must not be empty');
  }
  const seen = new Set<string>();
  for (const file of fastFiles) {
    assertManifestPath(file);
    if (seen.has(file)) throw new Error(`duplicate fast test file: ${file}`);
    seen.add(file);
  }
  const excluded = new Set<string>();
  for (const file of excludedFiles) {
    assertManifestPath(file);
    if (excluded.has(file)) {
      throw new Error(`duplicate known excluded test file: ${file}`);
    }
    if (seen.has(file)) {
      throw new Error(`test file is both fast and excluded: ${file}`);
    }
    excluded.add(file);
  }
}

function verifyContainedFile(root: string, rel: string): string {
  const abs = resolve(root, rel);
  if (!existsSync(abs)) {
    throw new FastSelectionError(`test file does not exist: ${rel}`);
  }
  if (!statSync(abs).isFile()) {
    throw new FastSelectionError(`not a test file: ${rel}`);
  }
  const realRoot = realpathSync(root);
  const realAbs = realpathSync(abs);
  const realRel = relative(realRoot, realAbs).split(sep).join('/');
  if (realRel === '..' || realRel.startsWith('../') || isAbsolute(realRel)) {
    throw new FastSelectionError(
      `test path resolves outside repository boundary: ${rel}`,
    );
  }
  if (realRel !== rel) {
    throw new FastSelectionError(
      `test path must resolve to its repo-relative path (symlinks are not accepted): ${rel}`,
    );
  }
  return realRel;
}

function normalizeExplicitPath(input: string, root: string): string {
  if (input.trim() === '' || input.includes('\0')) {
    throw new FastSelectionError(
      'test path must be a non-empty repository-relative path',
    );
  }
  if (isAbsolute(input)) {
    throw new FastSelectionError(`test path must be repo-relative: ${input}`);
  }
  const abs = resolve(root, input);
  const rel = relative(root, abs).split(sep).join('/');
  if (rel === '' || rel === '..' || rel.startsWith('../') || isAbsolute(rel)) {
    throw new FastSelectionError(
      `test path escapes repository boundary: ${input}`,
    );
  }
  return verifyContainedFile(root, rel);
}

export interface FastSelectionOptions {
  root?: string;
  fastFiles?: readonly string[];
}

/**
 * Select explicit repo-relative eligible files, or the full fast allowlist when
 * no path is supplied. An empty allowlist and invalid paths fail closed.
 */
export function selectFastFiles(
  args: string[],
  options: FastSelectionOptions = {},
): string[] {
  const root = options.root ?? REPO_ROOT;
  const fastFiles = options.fastFiles ?? FAST_TEST_FILES;
  if (fastFiles.length === 0) {
    throw new FastSelectionError('fast suite allowlist is empty');
  }
  const rawArgs = args[0] === '--' ? args.slice(1) : args;
  const fastSet = new Set(fastFiles);

  if (rawArgs.length === 0) {
    for (const file of fastFiles) {
      try {
        const realRel = verifyContainedFile(root, file);
        if (!fastSet.has(realRel)) {
          throw new FastSelectionError(
            `resolved target is not in FAST_TEST_FILES: ${realRel}`,
          );
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        throw new Error(`invalid fast suite allowlist (${file}): ${message}`);
      }
    }
    return [...fastFiles];
  }

  const selected: string[] = [];
  const selectedSet = new Set<string>();
  for (const arg of rawArgs) {
    if (arg.startsWith('-')) {
      throw new FastSelectionError(
        `unsupported argument "${arg}"; pass only repo-relative eligible test files`,
      );
    }
    const rel = normalizeExplicitPath(arg, root);
    if (!fastSet.has(rel)) {
      throw new FastSelectionError(
        `not eligible for test:fast: ${rel}\nSee scripts/test/fast-suite.ts or docs/chore/test-optimization/runs/R02/03-command-policy.md; use test:unit for excluded coverage.`,
      );
    }
    if (!selectedSet.has(rel)) {
      selectedSet.add(rel);
      selected.push(rel);
    }
  }
  return selected;
}

function collectTestFiles(root: string, directory: string, files: string[]) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const full = resolve(directory, entry.name);
    if (entry.isDirectory()) {
      collectTestFiles(root, full, files);
    } else if (entry.isFile() && TEST_NAME_PATTERN.test(entry.name)) {
      files.push(relative(root, full).split(sep).join('/'));
    }
  }
}

/** Discover all current test files covered by the full unit wrapper. */
export function discoverTestFiles(root: string = REPO_ROOT): string[] {
  const files: string[] = [];
  for (const top of ['tests', 'src']) {
    const directory = resolve(root, top);
    if (existsSync(directory)) collectTestFiles(root, directory, files);
  }
  return files.sort();
}

export function findUnclassifiedTestFiles(
  discovered: readonly string[],
  fastFiles: readonly string[] = FAST_TEST_FILES,
  excludedFiles: readonly string[] = KNOWN_EXCLUDED_TEST_FILES,
): string[] {
  const known = new Set([...fastFiles, ...excludedFiles]);
  return discovered.filter((file) => !known.has(file));
}
