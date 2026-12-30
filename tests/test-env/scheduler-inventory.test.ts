import { afterEach, describe, expect, test } from 'bun:test';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import {
  SelectionError,
  discoverTestFiles,
  normalizeSelection,
  reconcileManifest,
} from '../../scripts/test/scheduler/inventory';
import {
  MANIFEST,
  MANIFEST_BY_FILE,
  REVIEWED_FAST_MARKER_OVERRIDES,
  SCHEDULER_TEST_FILES,
  detectMarkers,
  markerContradictions,
  parseClassificationCsv,
  validateManifest,
  type ManifestEntry,
} from '../../scripts/test/auto-suite';

const roots: string[] = [];
const REPO_ROOT = resolve(import.meta.dir, '../..');

function tempRoot(prefix = 'iserve-scheduler-inventory-'): string {
  const root = realpathSync(mkdtempSync(join(tmpdir(), prefix)));
  roots.push(root);
  return root;
}

function writeTestFile(
  root: string,
  rel: string,
  content = 'export {};\n',
): string {
  const full = join(root, rel);
  mkdirSync(join(full, '..'), { recursive: true });
  writeFileSync(full, content);
  return full;
}

function fixtureEntry(
  file: string,
  overrides: Partial<ManifestEntry> = {},
): ManifestEntry {
  return {
    file,
    suite: 'fixture',
    executionCategory: 'pure_unit',
    parallelSafety: 'conservative_serial',
    requiredResources: 'none',
    databaseRequired: false,
    databaseExclusive: false,
    garageRequired: false,
    realtimeRequired: false,
    applicationRequired: false,
    processIsolation: 'required',
    artifactExclusive: false,
    mutableGlobalState: false,
    fixtureProfile: 'none',
    compatibleLane: 't1_or_t2',
    evidenceReference: 'fixture',
    confidence: 'medium',
    unresolvedReason: '',
    backend: 'unsupported',
    weight: 0,
    groupable: false,
    needsSlot: true,
    effectiveRealtime: false,
    specialQa: false,
    ports: 'none',
    ...overrides,
  };
}

function genericEntry(file: string): ManifestEntry {
  return fixtureEntry(file, {
    backend: 'unit',
    executionCategory: 'pure_unit',
    parallelSafety: 'conservative_serial',
    weight: 2,
    needsSlot: true,
  });
}

afterEach(() => {
  while (roots.length > 0) {
    rmSync(roots.pop() as string, { recursive: true, force: true });
  }
});

describe('scheduler inventory normalization', () => {
  test('normalizes repo-relative, inside-root absolute and alias paths once', () => {
    const root = tempRoot();
    const a = writeTestFile(root, 'tests/a.test.ts');
    writeTestFile(root, 'tests/b.test.tsx');
    writeTestFile(root, 'tests/nested/c.test.ts');
    writeTestFile(root, 'e2e/flow.spec.ts');
    writeTestFile(root, 'e2e/support/helper.ts');
    writeTestFile(root, 'src/lib/helper.ts');
    symlinkSync(a, join(root, 'tests/alias.test.ts'));

    const entries = [
      genericEntry('tests/a.test.ts'),
      genericEntry('tests/b.test.tsx'),
      genericEntry('tests/nested/c.test.ts'),
      genericEntry('e2e/flow.spec.ts'),
    ];
    const result = normalizeSelection(
      ['./tests/a.test.ts', a, 'tests/alias.test.ts', 'tests', 'e2e', 'tests'],
      { root, manifest: entries },
    );
    expect(result.files).toEqual([
      'e2e/flow.spec.ts',
      'tests/a.test.ts',
      'tests/b.test.tsx',
      'tests/nested/c.test.ts',
    ]);
    expect(result.excluded).toEqual([]);
    expect(discoverTestFiles(root)).toEqual(result.files);
  });

  test('rejects unsafe inputs, escapes, symlinks and non-test files', () => {
    const root = tempRoot();
    const outside = tempRoot('iserve-scheduler-outside-');
    writeTestFile(root, 'tests/a.test.ts');
    mkdirSync(join(root, 'tests/empty'), { recursive: true });
    writeTestFile(root, 'tests/helper.ts');
    writeTestFile(root, 'tests/new.test.ts');
    writeTestFile(root, 'docs/other.ts');
    const outsideFile = writeTestFile(outside, 'outside.test.ts');
    symlinkSync(outsideFile, join(root, 'tests/escape.test.ts'));
    symlinkSync(outside, join(root, 'tests/linked'));

    const entries = [genericEntry('tests/a.test.ts')];
    const expectCode = (inputs: string[], code: SelectionError['code']) => {
      try {
        normalizeSelection(inputs, { root, manifest: entries });
        throw new Error('expected SelectionError');
      } catch (error) {
        expect(error).toBeInstanceOf(SelectionError);
        expect((error as SelectionError).code).toBe(code);
        expect((error as SelectionError).exitCode).toBe(2);
      }
    };

    expectCode(['../outside.test.ts'], 'outside-root');
    expectCode(['tests/escape.test.ts'], 'outside-root');
    expectCode(['tests/linked/outside.test.ts'], 'outside-root');
    expectCode(['.'], 'invalid-path');
    expectCode(['tests/../tests/a.test.ts'], 'invalid-path');
    expectCode(['docs'], 'invalid-path');
    expect(discoverTestFiles(root)).not.toContain(
      'tests/linked/outside.test.ts',
    );
    expectCode(['--changed'], 'unsupported-selector');
    expectCode(['--grep', 'foo'], 'unsupported-selector');
    expectCode(['tests/a.test.ts:12'], 'unsupported-selector');
    expectCode(['tests/*.test.ts'], 'unsupported-selector');
    expectCode(['tests/helper.ts'], 'not-test-file');
    expectCode(['tests/empty'], 'no-tests');
    expectCode(['tests/new.test.ts'], 'unknown-classification');
    expectCode([], 'no-tests');
  });

  test('refuses special QA explicitly and reports exclusions from directory expansion', () => {
    expect(() =>
      normalizeSelection(['tests/database/full-seed-integrity.test.ts']),
    ).toThrow(/special QA|SEED_INTEGRITY_QA/);
    const result = normalizeSelection(['tests/database']);
    expect(result.files).not.toContain(
      'tests/database/full-seed-integrity.test.ts',
    );
    expect(result.excluded).toEqual([
      {
        file: 'tests/database/full-seed-integrity.test.ts',
        reason: expect.stringContaining('SEED_INTEGRITY_QA'),
        safeCommand:
          'SEED_INTEGRITY_QA=1 bun test tests/database/full-seed-integrity.test.ts',
        explicit: false,
      },
    ]);
  });

  test('rejects invalid custom manifests before selection', () => {
    const root = tempRoot();
    writeTestFile(root, 'tests/a.test.ts');
    const duplicate = [
      genericEntry('tests/a.test.ts'),
      genericEntry('tests/a.test.ts'),
    ];
    expect(() =>
      normalizeSelection(['tests/a.test.ts'], {
        root,
        manifest: duplicate,
      }),
    ).toThrow(/duplicate manifest entry/);
  });
});

describe('scheduler manifest validation and CSV reconciliation', () => {
  test('default manifest is valid and covers all 233 CSV rows plus scheduler, FH closure and run-specific regression tests', () => {
    expect(validateManifest()).toEqual([]);
    const csvText = readFileSync(
      join(
        REPO_ROOT,
        'docs/chore/test-optimization/runs/R08.0/02-test-classification.csv',
      ),
      'utf8',
    );
    const allRows = parseClassificationCsv(csvText);
    expect(allRows).toHaveLength(233);
    // Removed with the gates they covered (ADR-118); the CSV is a historical
    // snapshot and keeps their rows.
    const retiredFiles = new Set([
      'tests/conversation/policy-gate.test.ts',
      'tests/privacy/consent-api-db.test.ts',
      'tests/privacy/research-consent-lifecycle.test.ts',
      'tests/privacy/research-consent-subject.test.ts',
      'tests/privacy/research-consent.test.ts',
    ]);
    const rows = allRows.filter(
      (row) => !retiredFiles.has(row.file_path ?? ''),
    );
    const csvFiles = rows.map((row) => row.file_path ?? '');
    expect(new Set(csvFiles).size).toBe(228);
    expect(MANIFEST).toHaveLength(314);
    const lifecycleDrift: Record<string, true> = {
      'tests/test-env/locking-concurrency.test.ts': true,
      'tests/test-env/runner-shutdown.test.ts': true,
    };
    for (const row of rows) {
      const file = row.file_path ?? '';
      const entry = MANIFEST_BY_FILE.get(file);
      expect(entry).toBeDefined();
      if (!entry) continue;
      const drift = lifecycleDrift[file] === true;
      expect(entry.suite).toBe(row.suite);
      expect<string>(entry.executionCategory).toBe(
        drift ? 'lifecycle_exclusive' : row.execution_category,
      );
      expect<string>(entry.parallelSafety).toBe(
        drift ? 'conservative_serial' : row.parallel_safety,
      );
      const tempRoot =
        /^tests\/test-env\/(config|config-metadata|postgres)\.test\.ts$/.test(
          file,
        );
      expect(entry.requiredResources).toBe(
        tempRoot ? 'filesystem_temp' : row.required_resources,
      );
      expect(entry.databaseRequired).toBe(row.database_required === 'true');
      expect(String(entry.databaseExclusive)).toBe(row.database_exclusive);
      expect(entry.garageRequired).toBe(row.garage_required === 'true');
      expect(entry.realtimeRequired).toBe(row.realtime_required === 'true');
      expect(entry.applicationRequired).toBe(
        row.application_required === 'true',
      );
      expect<string>(entry.processIsolation).toBe(
        drift ? 'required' : row.process_isolation,
      );
      expect(entry.artifactExclusive).toBe(row.artifact_exclusive === 'true');
      expect(entry.mutableGlobalState).toBe(
        row.mutable_global_state === 'true',
      );
      expect(entry.fixtureProfile).toBe(row.fixture_profile);
      expect(entry.compatibleLane).toBe(row.compatible_lane);
    }
    for (const file of Object.keys(lifecycleDrift)) {
      const row = rows.find((item) => item.file_path === file);
      expect(row?.parallel_safety).toBe('proven_safe');
      expect(MANIFEST_BY_FILE.get(file)?.parallelSafety).toBe(
        'conservative_serial',
      );
    }
    const csvSet = new Set(csvFiles);
    expect(
      MANIFEST.map((entry) => entry.file)
        .filter((file) => !csvSet.has(file))
        .sort(),
    ).toEqual(
      [
        ...SCHEDULER_TEST_FILES,
        'src/components/ui/button.test.tsx',
        'e2e/fh13-banner-refresh.spec.ts',
        'e2e/fh14-session-isolation.spec.ts',
        'e2e/run-3-1-browser.spec.ts',
        'e2e/run-4-1-browser-acceptance.spec.ts',
        'e2e/run-4-1-contextual-browser.spec.ts',
        'e2e/run-4-1-lecturer-monitoring.spec.ts',
        'e2e/run-7-1-browser-lifecycle.spec.ts',
        'e2e/unified-qa-disclosure.spec.ts',
        'src/features/legal/legal.test.tsx',
        'tests/activity/p04-mixed-answer-assessment.test.ts',
        'tests/activity/p12-contextual-selection.test.ts',
        'tests/activity/p12-hardening.test.ts',
        'tests/auth/run-5-auth-lifecycle.test.ts',
        'tests/calibration/compare.test.ts',
        'tests/calibration/oracle.test.ts',
        'tests/conversation/run-5-resilience.test.ts',
        'tests/database/recompute-statistics.test.ts',
        'tests/database/seed-legal-documents.test.ts',
        'tests/database/staging-content.test.ts',
        'tests/database/staging-init.test.ts',
        'tests/database/staging-reset.test.ts',
        'tests/health/run-5-operational-diagnostics.test.ts',
        'tests/infrastructure/ai/evaluator/evaluator-retry-policy.test.ts',
        'tests/infrastructure/ai/evaluator/gemini-evaluator-adapter-retry.test.ts',
        'tests/infrastructure/deploy-ai-preflight.test.ts',
        'tests/infrastructure/provider-identity.test.ts',
        'tests/auth/sign-in-limit.test.ts',
        'tests/integration/ordinary-student-activities.test.ts',
        'src/lib/query/keys.test.ts',
        'tests/assessment/scoring-parity.test.ts',
        'tests/assessment/withheld-outcomes.test.ts',
        'tests/database/seed-profile-guard.test.ts',
        'tests/database/seed-profile.test.ts',
        'tests/policy/legacy-policy.test.ts',
        'tests/learning-content/p12-contextual-eligibility.test.ts',
        'tests/legal/legal-documents-api.test.ts',
        'tests/realtime/run-5-resilience.test.ts',
        'tests/run-3-residuals/r21-01-02-abort-stale.test.ts',
        'tests/run-3-residuals/r21-03-04-withheld-statistics.test.ts',
        'tests/run-3-residuals/r21-05-assessed-at-ordering.test.ts',
        'tests/run-3-residuals/r21-05-statistics-ordering-h2.test.ts',
        'tests/run-3-residuals/r21-06-synthetic-label.test.ts',
        'tests/storage/backup-garage-assets.test.ts',
        'tests/student/run-5-ux-a11y.test.tsx',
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
        'tests/verification/audio-inventory.test.ts',
        'tests/verification/backup-restore-drill.test.ts',
        'tests/verification/deploy-scripts.test.ts',
        'tests/vocab-focus/p05-hardening.test.ts',
        'e2e/lecturer-publish-notices.spec.ts',
        'e2e/lecturer-table-editing.spec.ts',
        'e2e/lecturer-xlsx-export.spec.ts',
        'src/features/conversation/reconnect.test.ts',
        'src/features/lecturer/result-monitoring.test.tsx',
        'src/features/lecturer/xlsx-export-menu.test.tsx',
        'src/features/results/lecturer-xlsx-download.test.ts',
        'src/lib/time-zone.test.ts',
        'tests/activity/activity-inactivity.test.ts',
        'tests/results/lecturer-xlsx-acceptance.test.ts',
        'tests/results/lecturer-xlsx-export.test.ts',
        'tests/results/lecturer-xlsx-independent-http.test.ts',
        'tests/results/lecturer-xlsx-policy.test.ts',
        'tests/results/lecturer-xlsx-workbook.test.ts',
        'tests/verification/select-tests.test.ts',
        'tests/vocab-focus/vocab-scoring.test.ts',
        'tests/vocab-focus/p05-policy.test.ts',
      ].sort(),
    );
    expect(
      SCHEDULER_TEST_FILES.every((file) => MANIFEST_BY_FILE.has(file)),
    ).toBe(true);
  });

  test('current repository inventory reconciles without drift or marker contradictions', () => {
    const reconciliation = reconcileManifest();
    expect(reconciliation.discovered).toHaveLength(314);
    expect(reconciliation.unknown).toEqual([]);
    expect(reconciliation.stale).toEqual([]);
    expect(reconciliation.duplicateFiles).toEqual([]);
    expect(reconciliation.manifestIssues).toEqual([]);
    expect(reconciliation.markerIssues).toEqual([]);
    expect(reconciliation.specialQaFiles).toEqual([
      'tests/database/full-seed-integrity.test.ts',
    ]);
  });

  test('14 full E2E profiles and 5 realtime profiles reserve effective realtime', () => {
    const e2eEntries = MANIFEST.filter((entry) => entry.backend === 'e2e');
    expect(e2eEntries).toHaveLength(37);
    const full = e2eEntries.filter(
      (entry) => entry.fixtureProfile === 'e2e_full',
    );
    expect(full).toHaveLength(14);
    expect(full.every((entry) => entry.effectiveRealtime)).toBe(true);
    const realtime = e2eEntries.filter(
      (entry) => entry.executionCategory === 'e2e_realtime',
    );
    expect(realtime).toHaveLength(5);
    expect(realtime.every((entry) => entry.effectiveRealtime)).toBe(true);
    expect(e2eEntries.filter((entry) => entry.realtimeRequired)).toHaveLength(
      5,
    );
    expect(e2eEntries.filter((entry) => entry.effectiveRealtime)).toHaveLength(
      19,
    );
    expect(
      e2eEntries
        .filter((entry) => !entry.effectiveRealtime)
        .every((entry) => entry.garageRequired === false),
    ).toBe(true);
  });

  test('45 non-DB non-fast pure/component files route to a slot backend', () => {
    const routed = MANIFEST.filter(
      (entry) =>
        entry.backend !== 'fast' &&
        entry.backend !== 'e2e' &&
        entry.backend !== 'unsupported' &&
        !entry.databaseRequired &&
        (entry.executionCategory === 'pure_unit' ||
          entry.executionCategory === 'component'),
    );
    expect(
      routed.filter(
        ({ file }) => !SCHEDULER_TEST_FILES.some((path) => path === file),
      ),
    ).toHaveLength(45);
    expect(routed).toHaveLength(45 + SCHEDULER_TEST_FILES.length);
    expect(routed.every((entry) => entry.needsSlot)).toBe(true);
    expect(
      routed.every(
        (entry) => entry.backend === 'unit' || entry.backend === 'integration',
      ),
    ).toBe(true);
  });

  test('reviewed fast overrides and marker contradictions are explicit', () => {
    expect([...Object.keys(REVIEWED_FAST_MARKER_OVERRIDES)].sort()).toEqual([
      'tests/test-env/e2e-managed.test.ts',
      'tests/test-env/ports.test.ts',
    ]);
    for (const file of Object.keys(REVIEWED_FAST_MARKER_OVERRIDES)) {
      const entry = MANIFEST_BY_FILE.get(file);
      expect(entry?.parallelSafety).toBe('proven_safe');
      expect(entry?.processIsolation).toBe('not_required');
      expect(entry?.mutableGlobalState).toBe(false);
      expect(entry?.ports).toBe('ephemeral');
    }
    for (const file of [
      'tests/test-env/locking-concurrency.test.ts',
      'tests/test-env/runner-shutdown.test.ts',
    ]) {
      const entry = MANIFEST_BY_FILE.get(file);
      expect(entry?.backend).toBe('fast');
      expect(entry?.executionCategory).toBe('lifecycle_exclusive');
      expect(entry?.parallelSafety).toBe('conservative_serial');
      expect(entry?.groupable).toBe(false);
      expect(entry?.needsSlot).toBe(false);
      expect(entry?.processIsolation).toBe('required');
      expect(entry?.requiredResources).toContain('subprocess');
      expect(entry?.fixtureProfile).toBe('test_env_state');
      expect(entry?.ports).toBe('ephemeral');
      expect(
        markerContradictions(entry as ManifestEntry, [
          'temp-filesystem',
          'subprocess',
        ]),
      ).toEqual([]);
    }
    expect(
      detectMarkers(
        "process.env.FOO = 'x';\nBun.spawn(['true']);\nmkdtempSync('/x');\nDROP SCHEMA app;",
      ),
    ).toEqual([
      'destructive-database',
      'process-env-write',
      'subprocess',
      'temp-filesystem',
    ]);
    const safe = fixtureEntry('tests/test-env/override.test.ts', {
      backend: 'fast',
      executionCategory: 'pure_unit',
      parallelSafety: 'proven_safe',
      requiredResources: 'filesystem_temp;subprocess',
      needsSlot: false,
      weight: 1,
      groupable: true,
      processIsolation: 'not_required',
    });
    expect(
      markerContradictions(safe, [
        'temp-filesystem',
        'subprocess',
        'process-env-write',
        'real-garage',
      ]),
    ).toEqual([
      'real Garage marker contradicts garageRequired=false',
      'real-garage marker contradicts proven_safe without a reviewed override',
      'process-env-write marker contradicts proven_safe without a reviewed override',
      'subprocess marker contradicts proven_safe without a reviewed override',
    ]);
    const risky = fixtureEntry('tests/risky.test.ts', {
      databaseExclusive: false,
      garageRequired: false,
      backend: 'unit',
    });
    expect(
      markerContradictions(risky, ['destructive-database', 'real-garage']),
    ).toEqual([
      'destructive database marker contradicts databaseExclusive=false',
      'real Garage marker contradicts garageRequired=false',
    ]);
    const invalidProven = fixtureEntry('tests/not-fast.test.ts', {
      backend: 'unit',
      parallelSafety: 'proven_safe',
      executionCategory: 'pure_unit',
      mutableGlobalState: true,
    });
    expect(
      validateManifest([invalidProven], []).map((issue) => issue.message),
    ).toEqual(
      expect.arrayContaining([
        'proven_safe is only allowed for FAST_TEST_FILES members',
        'proven_safe cannot carry mutable-global state',
      ]),
    );
    const lockEntry = MANIFEST_BY_FILE.get(
      'tests/test-env/locking-concurrency.test.ts',
    ) as ManifestEntry;
    const driftedLifecycle: ManifestEntry = {
      ...lockEntry,
      executionCategory: 'pure_unit',
      parallelSafety: 'proven_safe',
      groupable: true,
      processIsolation: 'not_required',
    };
    expect(
      validateManifest([driftedLifecycle], [driftedLifecycle.file]).map(
        (issue) => issue.message,
      ),
    ).toEqual(
      expect.arrayContaining([
        'fast subprocess entries must use lifecycle_exclusive category',
        'fast lifecycle entries must be conservative_serial',
        'fast lifecycle entries must not be groupable',
        'fast lifecycle entries must require process isolation',
      ]),
    );
  });
});
