import { describe, expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import {
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { evaluateManifest, type EvaluationResult } from './evaluate';
import {
  FH061_ACCEPTANCE_CONTRACT,
  type AcceptanceContract,
  type ContractPolicyKind,
} from './acceptance-contract';
const SHA_A = 'a'.repeat(40);
const SHA_B = 'b'.repeat(40);
const TEST_CONTRACT_VERSION = 'test-fixture-v1';
const SCOPE = {
  journey: 'student_catalog_flow',
  condition: 'warm',
  metric: 'accessGet',
};
function sha256(text: string): string {
  return createHash('sha256').update(text).digest('hex');
}
function withFixture(
  run: (dir: string) => void,
  evidence: Record<string, unknown> = {
    metrics: {
      baseline: 100,
      candidate: 50,
      same: 100,
      zero: 0,
      regressionBase: 100,
      regressionCandidate: 120,
      optimized: 31,
      unchangedOptimized: 31,
      boundaryCandidate: 50,
      sqlBase: 100,
      sqlBoundary: 70,
      sqlEqual: 100,
      sqlDecrease: 95,
      sqlUpUnder: 104.99,
      sqlUpBoundary: 105,
      sqlUpOver: 106,
      getEqual: 10,
      getIncrease: 11,
      getDecrease: 9,
      getSix: 6,
      getZero: 0,
      getFive: 5,
    },
    metadata: {
      before: { commit: SHA_A },
      after: { commit: SHA_A },
      cohort: 'primary',
    },
  },
): void {
  const dir = mkdtempSync(path.join(tmpdir(), 'caching-closure-eval-'));
  try {
    const evidenceText = JSON.stringify(evidence);
    writeFileSync(path.join(dir, 'evidence.json'), evidenceText, 'utf8');
    writeFileSync(
      path.join(dir, 'checksums.txt'),
      `${sha256(evidenceText)}  evidence.json\n`,
      'utf8',
    );
    run(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
function ref(valuePointer: string, overrides: Record<string, unknown> = {}) {
  return {
    evidencePath: 'evidence.json',
    pointer: valuePointer,
    sha: SHA_A,
    scope: SCOPE,
    ...overrides,
  };
}
function v2Target(
  id: string,
  classification: unknown,
  overrides: Record<string, unknown> = {},
) {
  return {
    id,
    classification,
    thresholdMinReduction: 0.5,
    comparability: 'COMPARABLE',
    scope: SCOPE,
    baseline: ref('/metrics/baseline'),
    candidate: ref('/metrics/candidate'),
    ...overrides,
  };
}
function regCheck(
  id: string,
  baselinePointer: string,
  candidatePointer: string,
  policy: Record<string, unknown> | null,
  overrides: Record<string, unknown> = {},
) {
  return {
    id,
    scope: SCOPE,
    baseline: ref(baselinePointer),
    candidate: ref(candidatePointer),
    ...(policy === null ? {} : { policy }),
    ...overrides,
  };
}
const FH06_POLICY_SOURCE = 'FH-06 owner decision (D02 regression policy)';
function createFixtureContract(
  raw: Record<string, unknown>,
): AcceptanceContract {
  const schemaVersion =
    typeof raw.schemaVersion === 'number' ? raw.schemaVersion : 1;
  const targets = Array.isArray(raw.historicalTargets)
    ? (raw.historicalTargets as Array<Record<string, unknown>>)
    : [];
  const regressions = Array.isArray(raw.performanceRegressionChecks)
    ? (raw.performanceRegressionChecks as Array<Record<string, unknown>>)
    : [];
  const requiredHistorical = targets
    .filter((target) => {
      const classification =
        target.classification === undefined
          ? schemaVersion < 2
            ? 'REQUIRED'
            : null
          : target.classification;
      return classification === 'REQUIRED';
    })
    .map((target) => {
      const threshold =
        typeof target.threshold === 'object' && target.threshold !== null
          ? (target.threshold as Record<string, unknown>).minReduction
          : undefined;
      const minReduction =
        typeof target.thresholdMinReduction === 'number'
          ? target.thresholdMinReduction
          : typeof threshold === 'number'
            ? threshold
            : 0;
      return {
        id: String(target.id),
        scope: target.scope,
        thresholdMinReduction: minReduction,
      };
    });
  const requiredRegressionChecks = regressions.map((check) => {
    const policy =
      typeof check.policy === 'object' && check.policy !== null
        ? (check.policy as Record<string, unknown>)
        : {};
    return {
      id: String(check.id),
      scope: check.scope,
      policyKind: (policy.kind === 'authorization-get' ||
      policy.kind === 'sql-calls'
        ? policy.kind
        : 'max-increase') as ContractPolicyKind,
      policyMaxIncreasePct:
        typeof policy.maxIncreasePct === 'number'
          ? policy.maxIncreasePct
          : null,
      policyInvestigateMaxIncreasePct:
        typeof policy.investigateMaxIncreasePct === 'number'
          ? policy.investigateMaxIncreasePct
          : null,
      policyOnExceed:
        policy.onExceed === 'INVESTIGATE'
          ? ('INVESTIGATE' as const)
          : ('FAIL' as const),
    };
  });
  return {
    version: TEST_CONTRACT_VERSION,
    historicalRequirements: requiredHistorical,
    requiredRegressionChecks,
  };
}

function withFixtureMeasurementMetadata(
  raw: Record<string, unknown>,
): Record<string, unknown> {
  const clone = structuredClone(raw);
  const regressions = Array.isArray(clone.performanceRegressionChecks)
    ? (clone.performanceRegressionChecks as Array<Record<string, unknown>>)
    : [];
  for (const check of regressions) {
    const baseline = check.baseline;
    const candidate = check.candidate;
    if (typeof baseline === 'object' && baseline !== null) {
      check.baseline = {
        ...(baseline as Record<string, unknown>),
        role: (baseline as Record<string, unknown>).role ?? 'baseline',
        cohort: (baseline as Record<string, unknown>).cohort ?? 'primary',
      };
    }
    if (typeof candidate === 'object' && candidate !== null) {
      check.candidate = {
        ...(candidate as Record<string, unknown>),
        role:
          (candidate as Record<string, unknown>).role ?? 'current-candidate',
        cohort: (candidate as Record<string, unknown>).cohort ?? 'primary',
      };
    }
  }
  return clone;
}

function evaluateFixture(
  raw: Record<string, unknown>,
  options: { root: string },
): EvaluationResult {
  return evaluateManifest(withFixtureMeasurementMetadata(raw), {
    ...options,
    acceptanceContract: createFixtureContract(raw),
  });
}

function v2Manifest(overrides: Record<string, unknown> = {}) {
  return {
    schemaVersion: 2,
    provenance: {
      generatedAt: '2026-12-22T00:00:00.000Z',
      worktreeHead: SHA_A,
    },
    historicalTargets: [
      {
        id: 'required_original',
        classification: 'REQUIRED',
        thresholdMinReduction: 0.5,
        comparability: 'COMPARABLE',
        scope: SCOPE,
        baseline: ref('/metrics/baseline'),
        candidate: ref('/metrics/candidate'),
      },
    ],
    performanceRegressionChecks: [
      regCheck('unchanged_check', '/metrics/same', '/metrics/same', {
        kind: 'authorization-get',
        source: FH06_POLICY_SOURCE,
      }),
    ],
    evidenceIntegrity: {
      required: true,
      checksumManifest: { path: 'checksums.txt' },
      shaBindings: [
        {
          evidencePath: 'evidence.json',
          pointer: '/metadata/before/commit',
          expectedSha: SHA_A,
        },
        {
          evidencePath: 'evidence.json',
          pointer: '/metadata/after/commit',
          expectedSha: SHA_A,
        },
      ],
    },
    currentCandidate: {
      sha: SHA_A,
      measured: true,
      measuredSha: SHA_A,
      comparability: 'COMPARABLE',
      rationale: 'test fixture',
    },
    ...overrides,
  };
}
function baseManifest(overrides: Record<string, unknown> = {}) {
  return {
    schemaVersion: 1,
    provenance: {
      generatedAt: '2026-12-22T00:00:00.000Z',
      worktreeHead: SHA_A,
    },
    historicalTargets: [
      {
        id: 'warm_catalog_access_get',
        label: 'Warm catalog access GET',
        thresholdMinReduction: 0.5,
        thresholdSource: 'R01.1 prompt §8',
        comparability: 'COMPARABLE',
        scope: SCOPE,
        baseline: ref('/metrics/baseline'),
        candidate: ref('/metrics/candidate'),
      },
    ],
    performanceRegressionChecks: [
      {
        id: 'unchanged_check',
        scope: SCOPE,
        baseline: ref('/metrics/same'),
        candidate: ref('/metrics/same'),
        policy: { maxIncreasePct: 0, source: 'test policy' },
      },
    ],
    evidenceIntegrity: {
      required: true,
      checksumManifest: { path: 'checksums.txt' },
      shaBindings: [
        {
          evidencePath: 'evidence.json',
          pointer: '/metadata/before/commit',
          expectedSha: SHA_A,
        },
        {
          evidencePath: 'evidence.json',
          pointer: '/metadata/after/commit',
          expectedSha: SHA_A,
        },
      ],
    },
    currentCandidate: {
      sha: SHA_A,
      measured: true,
      measuredSha: SHA_A,
      comparability: 'COMPARABLE',
      rationale: 'test fixture',
    },
    ...overrides,
  };
}
describe('caching-closure semantic gate evaluator', () => {
  test('1. historical target achieved', () => {
    withFixture((dir) => {
      const result = evaluateFixture(baseManifest(), { root: dir });
      expect(result.historicalOptimization.status).toBe('PASS');
      expect(result.historicalOptimization.metrics[0]!.verdict).toBe('PASS');
      expect(
        result.historicalOptimization.metrics[0]!.reductionPct,
      ).toBeCloseTo(50);
      expect(result.performanceRegression.status).toBe('PASS');
      expect(result.evidenceIntegrity.status).toBe('PASS');
      expect(result.currentCandidateApplicability.status).toBe('APPLICABLE');
      expect(result.strictVerdict).toBe('PASS');
      expect(result.strictPass).toBe(true);
    });
  });
  test('2. historical target missed', () => {
    withFixture((dir) => {
      const manifest = baseManifest({
        historicalTargets: [
          {
            id: 'missed',
            thresholdMinReduction: 0.5,
            comparability: 'COMPARABLE',
            scope: SCOPE,
            baseline: ref('/metrics/baseline'),
            candidate: ref('/metrics/sqlBoundary'),
          },
        ],
      });
      const result = evaluateFixture(manifest, { root: dir });
      expect(result.historicalOptimization.status).toBe('FAIL');
      expect(result.historicalOptimization.metrics[0]!.verdict).toBe('FAIL');
      expect(
        result.historicalOptimization.metrics[0]!.reductionPct,
      ).toBeCloseTo(30);
      expect(result.strictVerdict).toBe('FAIL');
    });
  });
  test('3. already-optimized baseline unchanged', () => {
    withFixture((dir) => {
      const manifest = baseManifest({
        historicalTargets: [
          {
            id: 'fix_cold_catalog_sql',
            thresholdMinReduction: 0.5,
            comparability: 'PARTIALLY_COMPARABLE',
            originalVerdict: 'FAIL',
            scope: SCOPE,
            baseline: ref('/metrics/optimized'),
            candidate: ref('/metrics/unchangedOptimized'),
          },
        ],
      });
      const result = evaluateFixture(manifest, { root: dir });
      const metric = result.historicalOptimization.metrics[0]!;
      expect(metric.verdict).toBe('FAIL');
      expect(metric.reduction).toBe(0);
      expect(metric.originalVerdict).toBe('FAIL');
      expect(metric.matchesOriginalVerdict).toBe(true);
      expect(result.historicalOptimization.status).toBe('FAIL');
    });
  });
  test('4. confirmed regression under an explicit policy', () => {
    withFixture((dir) => {
      const manifest = baseManifest({
        performanceRegressionChecks: [
          {
            id: 'latency_p50',
            scope: SCOPE,
            baseline: ref('/metrics/regressionBase'),
            candidate: ref('/metrics/regressionCandidate'),
            policy: {
              maxIncreasePct: 10,
              onExceed: 'FAIL',
              source: 'test explicit policy',
            },
          },
        ],
      });
      const result = evaluateFixture(manifest, { root: dir });
      expect(result.performanceRegression.status).toBe('FAIL');
      const metric = result.performanceRegression.metrics[0]!;
      expect(metric.verdict).toBe('FAIL');
      expect(metric.deltaPct).toBeCloseTo(20);
      expect(result.strictVerdict).toBe('FAIL');
    });
  });
  test('5. missing evidence', () => {
    withFixture((dir) => {
      const manifest = baseManifest({
        historicalTargets: [
          {
            id: 'missing',
            thresholdMinReduction: 0.5,
            comparability: 'COMPARABLE',
            scope: SCOPE,
            baseline: ref('/metrics/baseline', {
              evidencePath: 'missing.json',
            }),
            candidate: ref('/metrics/candidate'),
          },
        ],
      });
      const result = evaluateFixture(manifest, { root: dir });
      expect(result.evidenceIntegrity.status).toBe('FAIL');
      expect(
        result.evidenceIntegrity.issues.some(
          (issue) => issue.kind === 'evidence-read',
        ),
      ).toBe(true);
      expect(result.historicalOptimization.metrics[0]!.verdict).toBe(
        'UNRESOLVED',
      );
      expect(result.strictVerdict).toBe('FAIL');
    });
  });
  test('6. incompatible measurement scope', () => {
    withFixture((dir) => {
      const manifest = baseManifest({
        historicalTargets: [
          {
            id: 'scope_mismatch',
            thresholdMinReduction: 0.5,
            comparability: 'COMPARABLE',
            scope: SCOPE,
            baseline: ref('/metrics/baseline', {
              scope: { ...SCOPE, condition: 'cold' },
            }),
            candidate: ref('/metrics/candidate'),
          },
        ],
      });
      const result = evaluateFixture(manifest, { root: dir });
      expect(result.historicalOptimization.metrics[0]!.verdict).toBe(
        'UNRESOLVED',
      );
      expect(result.historicalOptimization.metrics[0]!.reasons).toContain(
        'scope-mismatch',
      );
      expect(result.strictVerdict).not.toBe('PASS');
    });
    withFixture((dir) => {
      const manifest = baseManifest({
        historicalTargets: [
          {
            id: 'not_comparable',
            thresholdMinReduction: 0.5,
            comparability: 'NOT_COMPARABLE',
            scope: SCOPE,
            baseline: ref('/metrics/baseline'),
            candidate: ref('/metrics/candidate'),
          },
        ],
      });
      const result = evaluateFixture(manifest, { root: dir });
      expect(result.historicalOptimization.metrics[0]!.verdict).toBe(
        'UNRESOLVED',
      );
      expect(result.strictVerdict).not.toBe('PASS');
    });
    withFixture((dir) => {
      const manifest = baseManifest({
        historicalTargets: [
          {
            id: 'scope_missing',
            thresholdMinReduction: 0.5,
            comparability: 'COMPARABLE',
            scope: SCOPE,
            baseline: ref('/metrics/baseline'),
            candidate: ref('/metrics/candidate', { scope: undefined }),
          },
        ],
      });
      const result = evaluateFixture(manifest, { root: dir });
      expect(result.historicalOptimization.metrics[0]!.verdict).toBe(
        'UNRESOLVED',
      );
      expect(result.historicalOptimization.metrics[0]!.reasons).toContain(
        'scope-mismatch',
      );
      expect(result.strictVerdict).not.toBe('PASS');
    });
  });
  test('7. invalid or missing SHA binding', () => {
    withFixture((dir) => {
      const manifest = baseManifest({
        historicalTargets: [
          {
            id: 'bad_sha',
            thresholdMinReduction: 0.5,
            comparability: 'COMPARABLE',
            scope: SCOPE,
            baseline: ref('/metrics/baseline', { sha: 'abc' }),
            candidate: ref('/metrics/candidate', { sha: null }),
          },
        ],
      });
      const result = evaluateFixture(manifest, { root: dir });
      expect(
        result.evidenceIntegrity.issues.filter(
          (issue) => issue.kind === 'sha-binding',
        ),
      ).toHaveLength(2);
      expect(result.evidenceIntegrity.status).toBe('FAIL');
      expect(result.historicalOptimization.metrics[0]!.verdict).toBe(
        'UNRESOLVED',
      );
      expect(result.strictVerdict).not.toBe('PASS');
    });
    withFixture((dir) => {
      const manifest = baseManifest({
        historicalTargets: [
          {
            id: 'unbound_sha',
            thresholdMinReduction: 0.5,
            comparability: 'COMPARABLE',
            scope: SCOPE,
            baseline: ref('/metrics/baseline', { sha: SHA_B }),
            candidate: ref('/metrics/candidate'),
          },
        ],
      });
      const result = evaluateFixture(manifest, { root: dir });
      expect(result.historicalOptimization.metrics[0]!.verdict).toBe(
        'UNRESOLVED',
      );
      expect(result.historicalOptimization.metrics[0]!.reasons).toContain(
        'sha-binding-uncovered',
      );
      expect(result.evidenceIntegrity.status).toBe('FAIL');
      expect(result.strictVerdict).not.toBe('PASS');
    });
  });
  test('8. missing checksum or invalid artifact when required', () => {
    withFixture((dir) => {
      const wrongManifest = baseManifest({
        evidenceIntegrity: {
          required: true,
          checksumManifest: { path: 'checksums.txt' },
        },
      });
      writeFileSync(
        path.join(dir, 'checksums.txt'),
        `${'0'.repeat(64)}  evidence.json\n`,
        'utf8',
      );
      const mismatch = evaluateFixture(wrongManifest, { root: dir });
      expect(mismatch.evidenceIntegrity.status).toBe('FAIL');
      expect(mismatch.strictVerdict).not.toBe('PASS');

      const missingChecksum = evaluateFixture(
        baseManifest({
          evidenceIntegrity: {
            required: true,
            artifacts: [{ path: 'evidence.json' }],
          },
        }),
        { root: dir },
      );
      expect(missingChecksum.evidenceIntegrity.status).toBe('FAIL');
      expect(
        missingChecksum.evidenceIntegrity.issues.some(
          (issue) => issue.kind === 'artifact-checksum-missing',
        ),
      ).toBe(true);

      const badArtifact = evaluateFixture(
        baseManifest({
          evidenceIntegrity: {
            required: true,
            artifacts: [
              { path: 'evidence.json', expectedSha256: '0'.repeat(64) },
            ],
          },
        }),
        { root: dir },
      );
      expect(badArtifact.evidenceIntegrity.status).toBe('FAIL');
      expect(
        badArtifact.evidenceIntegrity.issues.some(
          (issue) => issue.kind === 'artifact-checksum',
        ),
      ).toBe(true);

      const malformedEntry = evaluateFixture(
        baseManifest({
          evidenceIntegrity: {
            required: true,
            checksumManifest: { path: 'checksums.txt' },
            shaBindings: [{ evidencePath: 'evidence.json' }],
          },
        }),
        { root: dir },
      );
      expect(malformedEntry.evidenceIntegrity.status).toBe('FAIL');
      expect(
        malformedEntry.evidenceIntegrity.issues.some(
          (issue) => issue.kind === 'integrity-entry-malformed',
        ),
      ).toBe(true);

      mkdirSync(path.join(dir, 'artifact-dir'));
      const unreadable = evaluateFixture(
        baseManifest({
          evidenceIntegrity: {
            required: true,
            checksumManifest: { path: 'checksums.txt' },
            artifacts: [
              { path: 'artifact-dir', expectedSha256: '0'.repeat(64) },
            ],
          },
        }),
        { root: dir },
      );
      expect(unreadable.evidenceIntegrity.status).toBe('FAIL');
      expect(
        unreadable.evidenceIntegrity.issues.some(
          (issue) => issue.kind === 'artifact-unreadable',
        ),
      ).toBe(true);
    });
  });
  test('9. malformed input', () => {
    withFixture((dir) => {
      writeFileSync(path.join(dir, 'evidence.json'), '{not-json', 'utf8');
      const result = evaluateFixture(baseManifest(), { root: dir });
      expect(result.evidenceIntegrity.status).toBe('FAIL');
      expect(result.historicalOptimization.metrics[0]!.verdict).toBe(
        'UNRESOLVED',
      );
      expect(result.strictVerdict).not.toBe('PASS');
    });
    withFixture(
      (dir) => {
        const result = evaluateFixture(baseManifest(), { root: dir });
        expect(result.evidenceIntegrity.status).toBe('FAIL');
        expect(
          result.evidenceIntegrity.issues.some(
            (issue) => issue.kind === 'invalid-number',
          ),
        ).toBe(true);
        expect(result.historicalOptimization.metrics[0]!.verdict).toBe(
          'UNRESOLVED',
        );
        expect(result.strictVerdict).not.toBe('PASS');
      },
      { metrics: { baseline: '100', candidate: 50, same: 100 } },
    );
  });
  test('10. zero baseline', () => {
    withFixture((dir) => {
      const manifest = baseManifest({
        historicalTargets: [
          {
            id: 'zero_baseline',
            thresholdMinReduction: 0.5,
            comparability: 'COMPARABLE',
            scope: SCOPE,
            baseline: ref('/metrics/zero'),
            candidate: ref('/metrics/candidate'),
          },
        ],
      });
      const result = evaluateFixture(manifest, { root: dir });
      const metric = result.historicalOptimization.metrics[0]!;
      expect(metric.verdict).toBe('UNRESOLVED');
      expect(metric.reasons).toContain('baseline-zero');
      expect(metric.reductionPct).toBeNull();
      expect(result.strictPass).toBe(false);
    });
  });
  test('11. threshold-boundary equality', () => {
    withFixture((dir) => {
      const manifest = baseManifest({
        historicalTargets: [
          {
            id: 'boundary_50',
            thresholdMinReduction: 0.5,
            comparability: 'COMPARABLE',
            scope: SCOPE,
            baseline: ref('/metrics/baseline'),
            candidate: ref('/metrics/boundaryCandidate'),
          },
          {
            id: 'boundary_30',
            thresholdMinReduction: 0.3,
            comparability: 'COMPARABLE',
            scope: SCOPE,
            baseline: ref('/metrics/sqlBase'),
            candidate: ref('/metrics/sqlBoundary'),
          },
        ],
      });
      const result = evaluateFixture(manifest, { root: dir });
      expect(
        result.historicalOptimization.metrics.map((m) => m.verdict),
      ).toEqual(['PASS', 'PASS']);
      expect(result.historicalOptimization.status).toBe('PASS');
      expect(result.strictVerdict).toBe('PASS');
    });
  });
  test('12. historical FAIL preserved while current regression is unchanged', () => {
    withFixture((dir) => {
      const manifest = baseManifest({
        historicalTargets: [
          {
            id: 'historical_fail',
            thresholdMinReduction: 0.5,
            comparability: 'PARTIALLY_COMPARABLE',
            originalVerdict: 'FAIL',
            scope: SCOPE,
            baseline: ref('/metrics/optimized'),
            candidate: ref('/metrics/unchangedOptimized'),
          },
        ],
        performanceRegressionChecks: [
          {
            id: 'unchanged_policy',
            scope: SCOPE,
            baseline: ref('/metrics/same'),
            candidate: ref('/metrics/same'),
            policy: {
              maxIncreasePct: 0,
              source: 'explicit zero-tolerance test',
            },
          },
        ],
      });
      const result = evaluateFixture(manifest, { root: dir });
      expect(result.historicalOptimization.status).toBe('FAIL');
      expect(result.performanceRegression.status).toBe('PASS');
      expect(result.evidenceIntegrity.status).toBe('PASS');
      expect(result.historicalOptimization.metrics[0]!.originalVerdict).toBe(
        'FAIL',
      );
      expect(result.strictVerdict).toBe('FAIL');
    });
  });
  test('negative or out-of-range threshold is rejected', () => {
    withFixture((dir) => {
      const manifest = baseManifest({
        historicalTargets: [
          {
            id: 'negative_threshold',
            thresholdMinReduction: -0.1,
            comparability: 'COMPARABLE',
            scope: SCOPE,
            baseline: ref('/metrics/regressionBase'),
            candidate: ref('/metrics/regressionCandidate'),
          },
        ],
      });
      const result = evaluateFixture(manifest, { root: dir });
      const metric = result.historicalOptimization.metrics[0]!;
      expect(metric.verdict).toBe('UNRESOLVED');
      expect(metric.reasons).toContain('threshold-out-of-range');
      expect(result.strictVerdict).not.toBe('PASS');
    });
  });
  test('missing regression policy reports UNRESOLVED instead of PASS', () => {
    withFixture((dir) => {
      const manifest = baseManifest({
        performanceRegressionChecks: [
          {
            id: 'policy_missing',
            scope: SCOPE,
            baseline: ref('/metrics/regressionBase'),
            candidate: ref('/metrics/regressionCandidate'),
          },
        ],
      });
      const result = evaluateFixture(manifest, { root: dir });
      const metric = result.performanceRegression.metrics[0]!;
      expect(metric.verdict).toBe('UNRESOLVED');
      expect(metric.reasons).toContain('policy-unresolved');
      expect(result.performanceRegression.status).toBe('UNRESOLVED');
      expect(result.strictVerdict).not.toBe('PASS');
    });
  });
  test('current candidate without matching measurement cannot pass strictly', () => {
    withFixture((dir) => {
      const manifest = baseManifest({
        currentCandidate: {
          sha: SHA_B,
          measured: true,
          measuredSha: SHA_A,
          comparability: 'PARTIALLY_COMPARABLE',
          rationale: 'no measurement at current HEAD',
        },
      });
      const result = evaluateFixture(manifest, { root: dir });
      expect(result.currentCandidateApplicability.status).toBe(
        'REVALIDATION_REQUIRED',
      );
      expect(result.strictVerdict).not.toBe('PASS');
    });
  });
});

describe('FH-06 historical classification and acceptance separation', () => {
  test('non-blocking preserved historical FAIL does not block valid acceptance', () => {
    withFixture((dir) => {
      const manifest = v2Manifest({
        historicalTargets: [
          v2Target('required_original', 'REQUIRED'),
          v2Target('fix_recheck', 'HISTORICAL_ONLY', {
            baseline: ref('/metrics/optimized'),
            candidate: ref('/metrics/unchangedOptimized'),
            thresholdMinReduction: 0.5,
            comparability: 'PARTIALLY_COMPARABLE',
            originalVerdict: 'FAIL',
          }),
        ],
      });
      const result = evaluateFixture(manifest, { root: dir });
      const fix = result.historicalOptimization.metrics[1]!;
      expect(fix.verdict).toBe('FAIL');
      expect(fix.originalVerdict).toBe('FAIL');
      expect(fix.matchesOriginalVerdict).toBe(true);
      expect(fix.classification).toBe('HISTORICAL_ONLY');
      expect(fix.blocking).toBe(false);
      expect(result.historicalOptimization.counts.historicalFail).toBe(1);
      expect(result.historicalOptimization.counts.requiredFail).toBe(0);
      expect(result.historicalOptimization.status).toBe('PASS');
      expect(result.strictVerdict).toBe('PASS');
      expect(result.strictPass).toBe(true);
    });
  });
  test('required FAIL still blocks strict acceptance', () => {
    withFixture((dir) => {
      const manifest = v2Manifest({
        historicalTargets: [
          v2Target('required_fail', 'REQUIRED', {
            baseline: ref('/metrics/optimized'),
            candidate: ref('/metrics/unchangedOptimized'),
          }),
        ],
      });
      const result = evaluateFixture(manifest, { root: dir });
      expect(result.historicalOptimization.metrics[0]!.verdict).toBe('FAIL');
      expect(result.historicalOptimization.status).toBe('FAIL');
      expect(result.strictVerdict).toBe('FAIL');
      expect(result.strictPass).toBe(false);
    });
  });
  test('empty required historical set never produces PASS', () => {
    withFixture((dir) => {
      const manifest = v2Manifest({
        historicalTargets: [
          v2Target('historical_only', 'HISTORICAL_ONLY'),
          v2Target('diagnostic', 'DIAGNOSTIC'),
          v2Target('superseded', 'SUPERSEDED'),
        ],
      });
      const result = evaluateFixture(manifest, { root: dir });
      expect(result.historicalOptimization.requiredSetEmpty).toBe(true);
      expect(result.historicalOptimization.status).toBe('UNRESOLVED');
      expect(result.strictVerdict).not.toBe('PASS');
    });
  });
  test('missing mandatory check set never produces PASS', () => {
    withFixture((dir) => {
      const manifest = v2Manifest({
        historicalTargets: [v2Target('historical_only', 'HISTORICAL_ONLY')],
        performanceRegressionChecks: [],
      });
      const result = evaluateFixture(manifest, { root: dir });
      expect(result.performanceRegression.status).toBe('UNRESOLVED');
      expect(result.historicalOptimization.status).toBe('UNRESOLVED');
      expect(result.strictVerdict).not.toBe('PASS');
    });
  });
  test('unrecognized classification cannot bypass a gate', () => {
    withFixture((dir) => {
      const manifest = v2Manifest({
        historicalTargets: [
          v2Target('required_original', 'REQUIRED'),
          v2Target('unknown_class', 'NOT_A_CLASS', {
            baseline: ref('/metrics/optimized'),
            candidate: ref('/metrics/unchangedOptimized'),
          }),
        ],
      });
      const result = evaluateFixture(manifest, { root: dir });
      const metric = result.historicalOptimization.metrics[1]!;
      expect(metric.verdict).toBe('UNRESOLVED');
      expect(metric.reasons).toContain('classification-invalid');
      expect(metric.blocking).toBe(true);
      expect(
        result.evidenceIntegrity.issues.some(
          (issue) => issue.kind === 'classification-invalid',
        ),
      ).toBe(true);
      expect(result.evidenceIntegrity.status).toBe('FAIL');
      expect(result.strictVerdict).not.toBe('PASS');
    });
  });
  test('missing classification for a new v2 requirement cannot bypass a gate', () => {
    withFixture((dir) => {
      const target = v2Target('missing_class', 'REQUIRED');
      delete (target as Record<string, unknown>).classification;
      const result = evaluateFixture(
        v2Manifest({ historicalTargets: [target] }),
        { root: dir },
      );
      expect(result.historicalOptimization.metrics[0]!.reasons).toContain(
        'classification-invalid',
      );
      expect(result.evidenceIntegrity.status).toBe('FAIL');
      expect(result.strictVerdict).not.toBe('PASS');
    });
  });
  test('legacy v1 manifest defaults missing classification conservatively to REQUIRED', () => {
    withFixture((dir) => {
      const result = evaluateFixture(baseManifest(), { root: dir });
      const metric = result.historicalOptimization.metrics[0]!;
      expect(metric.classification).toBe('REQUIRED');
      expect(metric.classificationSource).toBe('legacy-default');
      expect(metric.blocking).toBe(true);
    });
  });
});

describe('FH-06 approved regression policy', () => {
  test('authorization GET equality and decrease PASS, increase FAIL', () => {
    withFixture((dir) => {
      const manifest = v2Manifest({
        performanceRegressionChecks: [
          regCheck('get_equal', '/metrics/getEqual', '/metrics/getEqual', {
            kind: 'authorization-get',
            source: FH06_POLICY_SOURCE,
          }),
          regCheck(
            'get_decrease',
            '/metrics/getEqual',
            '/metrics/getDecrease',
            {
              kind: 'authorization-get',
              source: FH06_POLICY_SOURCE,
            },
          ),
          regCheck(
            'get_increase',
            '/metrics/getEqual',
            '/metrics/getIncrease',
            {
              kind: 'authorization-get',
              source: FH06_POLICY_SOURCE,
            },
          ),
        ],
      });
      const result = evaluateFixture(manifest, { root: dir });
      expect(
        result.performanceRegression.metrics.map((m) => m.verdict),
      ).toEqual(['PASS', 'PASS', 'FAIL']);
      expect(result.performanceRegression.status).toBe('FAIL');
      expect(result.strictVerdict).toBe('FAIL');
    });
  });
  test('SQL equality and decrease PASS', () => {
    withFixture((dir) => {
      const manifest = v2Manifest({
        performanceRegressionChecks: [
          regCheck('sql_equal', '/metrics/sqlBase', '/metrics/sqlEqual', {
            kind: 'sql-calls',
            investigateMaxIncreasePct: 5,
            source: FH06_POLICY_SOURCE,
          }),
          regCheck('sql_decrease', '/metrics/sqlBase', '/metrics/sqlDecrease', {
            kind: 'sql-calls',
            investigateMaxIncreasePct: 5,
            source: FH06_POLICY_SOURCE,
          }),
        ],
      });
      const result = evaluateFixture(manifest, { root: dir });
      expect(
        result.performanceRegression.metrics.map((m) => m.verdict),
      ).toEqual(['PASS', 'PASS']);
      expect(result.performanceRegression.status).toBe('PASS');
      expect(result.strictVerdict).toBe('PASS');
    });
  });
  test('SQL increase when 0% < increase <= 5% requires blocking INVESTIGATE', () => {
    withFixture((dir) => {
      const manifest = v2Manifest({
        performanceRegressionChecks: [
          regCheck('sql_under_5', '/metrics/sqlBase', '/metrics/sqlUpUnder', {
            kind: 'sql-calls',
            investigateMaxIncreasePct: 5,
            source: FH06_POLICY_SOURCE,
          }),
          regCheck(
            'sql_exact_5',
            '/metrics/sqlBase',
            '/metrics/sqlUpBoundary',
            {
              kind: 'sql-calls',
              investigateMaxIncreasePct: 5,
              source: FH06_POLICY_SOURCE,
            },
          ),
        ],
      });
      const result = evaluateFixture(manifest, { root: dir });
      expect(
        result.performanceRegression.metrics.map((m) => m.verdict),
      ).toEqual(['INVESTIGATE', 'INVESTIGATE']);
      expect(
        result.performanceRegression.metrics.every(
          (m) => m.investigateBlocking,
        ),
      ).toBe(true);
      expect(result.performanceRegression.status).toBe('INVESTIGATE');
      expect(result.strictVerdict).not.toBe('PASS');
      expect(result.strictPass).toBe(false);
    });
  });
  test('SQL increase above 5% is FAIL, not INVESTIGATE', () => {
    withFixture((dir) => {
      const manifest = v2Manifest({
        performanceRegressionChecks: [
          regCheck('sql_over_5', '/metrics/sqlBase', '/metrics/sqlUpOver', {
            kind: 'sql-calls',
            investigateMaxIncreasePct: 5,
            source: FH06_POLICY_SOURCE,
          }),
        ],
      });
      const result = evaluateFixture(manifest, { root: dir });
      expect(result.performanceRegression.metrics[0]!.verdict).toBe('FAIL');
      expect(result.performanceRegression.status).toBe('FAIL');
      expect(result.strictVerdict).toBe('FAIL');
    });
  });
  test('INVESTIGATE requires owner-approved disposition before strict PASS', () => {
    withFixture((dir) => {
      const base = {
        id: 'sql_boundary',
        scope: SCOPE,
        baseline: ref('/metrics/sqlBase'),
        candidate: ref('/metrics/sqlUpBoundary'),
        policy: {
          kind: 'sql-calls',
          investigateMaxIncreasePct: 5,
          source: FH06_POLICY_SOURCE,
        },
      };
      const unresolved = evaluateFixture(
        v2Manifest({ performanceRegressionChecks: [base] }),
        { root: dir },
      );
      expect(unresolved.performanceRegression.status).toBe('INVESTIGATE');
      expect(unresolved.strictVerdict).not.toBe('PASS');

      const invalidDisposition = evaluateFixture(
        v2Manifest({
          performanceRegressionChecks: [
            { ...base, disposition: { outcome: 'PASS', ownerApproval: '' } },
          ],
        }),
        { root: dir },
      );
      expect(invalidDisposition.performanceRegression.metrics[0]!.verdict).toBe(
        'INVESTIGATE',
      );
      expect(
        invalidDisposition.performanceRegression.metrics[0]!.reasons,
      ).toContain('disposition-invalid');
      expect(invalidDisposition.strictVerdict).not.toBe('PASS');

      const resolved = evaluateFixture(
        v2Manifest({
          performanceRegressionChecks: [
            {
              ...base,
              disposition: {
                outcome: 'PASS',
                ownerApproval: 'FH-06 owner D02',
                evidence: 'review evidence placeholder',
              },
            },
          ],
        }),
        { root: dir },
      );
      expect(resolved.performanceRegression.metrics[0]!.verdict).toBe(
        'INVESTIGATE',
      );
      expect(resolved.performanceRegression.metrics[0]!.effectiveVerdict).toBe(
        'PASS',
      );
      expect(resolved.performanceRegression.status).toBe('PASS');
      expect(resolved.strictVerdict).toBe('PASS');
    });
  });
  test('zero baseline: zero to zero unchanged PASS; positive candidate never PASS', () => {
    withFixture((dir) => {
      const manifest = v2Manifest({
        performanceRegressionChecks: [
          regCheck('zero_equal', '/metrics/zero', '/metrics/zero', {
            kind: 'sql-calls',
            investigateMaxIncreasePct: 5,
            source: FH06_POLICY_SOURCE,
          }),
          regCheck('zero_positive', '/metrics/zero', '/metrics/getIncrease', {
            kind: 'sql-calls',
            investigateMaxIncreasePct: 5,
            source: FH06_POLICY_SOURCE,
          }),
        ],
      });
      const result = evaluateFixture(manifest, { root: dir });
      const [zeroEqual, zeroPositive] = result.performanceRegression.metrics;
      expect(zeroEqual!.verdict).toBe('PASS');
      expect(zeroEqual!.reasons).toContain('baseline-zero-unchanged');
      expect(zeroPositive!.verdict).toBe('UNRESOLVED');
      expect(zeroPositive!.reasons).toContain(
        'baseline-zero-positive-candidate',
      );
      expect(result.performanceRegression.status).toBe('UNRESOLVED');
      expect(result.strictVerdict).not.toBe('PASS');
    });
  });
  test('missing policy source or unrecognized policy kind cannot pass', () => {
    withFixture((dir) => {
      const missingSource = evaluateFixture(
        v2Manifest({
          performanceRegressionChecks: [
            regCheck('no_source', '/metrics/sqlBase', '/metrics/sqlEqual', {
              kind: 'sql-calls',
              investigateMaxIncreasePct: 5,
            }),
          ],
        }),
        { root: dir },
      );
      expect(missingSource.performanceRegression.metrics[0]!.verdict).toBe(
        'UNRESOLVED',
      );
      expect(missingSource.performanceRegression.metrics[0]!.reasons).toContain(
        'policy-source-missing',
      );
      expect(missingSource.strictVerdict).not.toBe('PASS');

      const unknownKind = evaluateFixture(
        v2Manifest({
          performanceRegressionChecks: [
            regCheck('bad_kind', '/metrics/sqlBase', '/metrics/sqlEqual', {
              kind: 'made-up',
              source: FH06_POLICY_SOURCE,
            }),
          ],
        }),
        { root: dir },
      );
      expect(unknownKind.performanceRegression.metrics[0]!.verdict).toBe(
        'UNRESOLVED',
      );
      expect(unknownKind.performanceRegression.metrics[0]!.reasons).toContain(
        'policy-kind-unrecognized',
      );
      expect(unknownKind.evidenceIntegrity.status).toBe('FAIL');
      expect(unknownKind.strictVerdict).not.toBe('PASS');
    });
  });
  test('incompatible regression scope is UNRESOLVED, not evaluated', () => {
    withFixture((dir) => {
      const manifest = v2Manifest({
        performanceRegressionChecks: [
          regCheck(
            'scope_incompatible',
            '/metrics/sqlBase',
            '/metrics/sqlUpOver',
            {
              kind: 'sql-calls',
              investigateMaxIncreasePct: 5,
              source: FH06_POLICY_SOURCE,
            },
            {
              candidate: ref('/metrics/sqlUpOver', {
                scope: { ...SCOPE, condition: 'cold' },
              }),
            },
          ),
        ],
      });
      const result = evaluateFixture(manifest, { root: dir });
      const metric = result.performanceRegression.metrics[0]!;
      expect(metric.verdict).toBe('UNRESOLVED');
      expect(metric.reasons).toContain('scope-mismatch');
      expect(result.strictVerdict).not.toBe('PASS');
    });
  });
});

const TEST_CONTRACT: AcceptanceContract = {
  version: TEST_CONTRACT_VERSION,
  historicalRequirements: [
    { id: 'mandatory_a', scope: SCOPE, thresholdMinReduction: 0.5 },
  ],
  requiredRegressionChecks: [
    {
      id: 'required_get',
      scope: SCOPE,
      policyKind: 'authorization-get',
      policyMaxIncreasePct: null,
      policyInvestigateMaxIncreasePct: null,
      policyOnExceed: 'FAIL',
    },
  ],
};

const MULTI_CONTRACT: AcceptanceContract = {
  version: 'multi-test-v1',
  historicalRequirements: [
    { id: 'mandatory_a', scope: SCOPE, thresholdMinReduction: 0.5 },
    { id: 'mandatory_b', scope: SCOPE, thresholdMinReduction: 0.5 },
  ],
  requiredRegressionChecks: TEST_CONTRACT.requiredRegressionChecks,
};

const ROLE_SCOPE = SCOPE;
function boundRef(
  pointer: string,
  role: 'baseline' | 'current-candidate',
  overrides: Record<string, unknown> = {},
) {
  return {
    evidencePath: 'evidence.json',
    pointer,
    sha: SHA_A,
    scope: ROLE_SCOPE,
    role,
    cohort: 'primary',
    ...overrides,
  };
}
function boundTarget(
  id: string,
  classification: string,
  baselinePointer: string,
  candidatePointer: string,
  overrides: Record<string, unknown> = {},
) {
  return {
    id,
    classification,
    thresholdMinReduction: 0.5,
    comparability: 'COMPARABLE',
    scope: SCOPE,
    baseline: boundRef(baselinePointer, 'baseline'),
    candidate: boundRef(candidatePointer, 'current-candidate'),
    ...overrides,
  };
}
function boundRegression(
  id: string,
  baselinePointer: string,
  candidatePointer: string,
  policy: Record<string, unknown>,
  overrides: Record<string, unknown> = {},
) {
  return {
    id,
    scope: SCOPE,
    baseline: boundRef(baselinePointer, 'baseline'),
    candidate: boundRef(candidatePointer, 'current-candidate'),
    policy: { source: FH06_POLICY_SOURCE, ...policy },
    ...overrides,
  };
}
function boundManifest(overrides: Record<string, unknown> = {}) {
  return {
    schemaVersion: 2,
    acceptanceContractVersion: TEST_CONTRACT_VERSION,
    provenance: { worktreeHead: SHA_A },
    historicalTargets: [
      boundTarget(
        'mandatory_a',
        'REQUIRED',
        '/metrics/baseline',
        '/metrics/candidate',
      ),
    ],
    performanceRegressionChecks: [
      boundRegression(
        'required_get',
        '/metrics/getEqual',
        '/metrics/getEqual',
        { kind: 'authorization-get' },
      ),
    ],
    evidenceIntegrity: {
      required: true,
      checksumManifest: { path: 'checksums.txt' },
      shaBindings: [
        {
          evidencePath: 'evidence.json',
          pointer: '/metadata/before/commit',
          expectedSha: SHA_A,
        },
        {
          evidencePath: 'evidence.json',
          pointer: '/metadata/after/commit',
          expectedSha: SHA_A,
        },
      ],
    },
    currentCandidate: {
      sha: SHA_A,
      measured: true,
      measuredSha: SHA_A,
      comparability: 'COMPARABLE',
      rationale: 'bound fixture',
    },
    ...overrides,
  };
}
function multiManifest(overrides: Record<string, unknown> = {}) {
  return {
    ...boundManifest(),
    acceptanceContractVersion: MULTI_CONTRACT.version,
    historicalTargets: [
      boundTarget(
        'mandatory_a',
        'REQUIRED',
        '/metrics/baseline',
        '/metrics/candidate',
      ),
      boundTarget(
        'mandatory_b',
        'REQUIRED',
        '/metrics/baseline',
        '/metrics/candidate',
      ),
    ],
    ...overrides,
  };
}

describe('CV-01 current candidate measurement evidence binding', () => {
  test('matching evidence, SHA, roles, cohort and checksum PASS strictly', () => {
    withFixture((dir) => {
      const result = evaluateManifest(boundManifest(), {
        root: dir,
        acceptanceContract: TEST_CONTRACT,
      });
      expect(result.acceptanceContract.status).toBe('PASS');
      expect(result.performanceRegression.status).toBe('PASS');
      expect(result.performanceRegression.metrics[0]!.mandatory).toBe(true);
      expect(result.performanceRegression.metrics[0]!.measurementBinding).toBe(
        'BOUND',
      );
      expect(result.evidenceIntegrity.status).toBe('PASS');
      expect(result.currentCandidateApplicability.status).toBe('APPLICABLE');
      expect(result.currentCandidateApplicability.measurementSha).toBe(SHA_A);
      expect(result.currentCandidateApplicability.measurementMode).toBe(
        'CURRENT',
      );
      expect(result.strictVerdict).toBe('PASS');
    });
  });
  test('GAP-01: self-declared candidate SHA_B cannot inherit SHA_A evidence', () => {
    withFixture((dir) => {
      const result = evaluateManifest(
        boundManifest({
          provenance: { worktreeHead: SHA_B },
          currentCandidate: {
            sha: SHA_B,
            measured: true,
            measuredSha: SHA_B,
            comparability: 'COMPARABLE',
            rationale: 'forged current candidate metadata',
          },
        }),
        { root: dir, acceptanceContract: TEST_CONTRACT },
      );
      expect(result.currentCandidateApplicability.status).toBe(
        'REVALIDATION_REQUIRED',
      );
      expect(result.performanceRegression.metrics[0]!.measurementBinding).toBe(
        'UNBOUND',
      );
      expect(result.evidenceIntegrity.status).toBe('FAIL');
      expect(
        result.evidenceIntegrity.issues.some(
          (issue) => issue.kind === 'candidate-evidence-binding',
        ),
      ).toBe(true);
      expect(result.strictVerdict).not.toBe('PASS');
      expect(result.strictPass).toBe(false);
    });
  });
  test('measuredSha differing from candidate SHA cannot pass strictly', () => {
    withFixture((dir) => {
      const result = evaluateManifest(
        boundManifest({
          currentCandidate: {
            sha: SHA_B,
            measured: true,
            measuredSha: SHA_A,
            comparability: 'COMPARABLE',
            rationale: 'mismatched measured SHA',
          },
          provenance: { worktreeHead: SHA_B },
        }),
        { root: dir, acceptanceContract: TEST_CONTRACT },
      );
      expect(result.currentCandidateApplicability.status).toBe(
        'REVALIDATION_REQUIRED',
      );
      expect(result.currentCandidateApplicability.reasons).toContain(
        'measured SHA differs from current candidate SHA',
      );
      expect(result.strictVerdict).not.toBe('PASS');
    });
  });
  test('trusted expected candidate mismatch with worktreeHead fails closed', () => {
    withFixture((dir) => {
      const result = evaluateManifest(boundManifest(), {
        root: dir,
        acceptanceContract: TEST_CONTRACT,
        expectedCandidateSha: SHA_B,
      });
      expect(result.currentCandidateApplicability.status).toBe(
        'REVALIDATION_REQUIRED',
      );
      expect(
        result.evidenceIntegrity.issues.some(
          (issue) => issue.kind === 'candidate-binding-trusted-mismatch',
        ),
      ).toBe(true);
      expect(result.strictVerdict).toBe('FAIL');
    });
  });
  test('missing current measurement artifact blocks applicability', () => {
    withFixture((dir) => {
      const manifest = boundManifest({
        performanceRegressionChecks: [
          boundRegression(
            'required_get',
            '/metrics/getEqual',
            '/metrics/getEqual',
            { kind: 'authorization-get' },
            {
              candidate: boundRef('/metrics/getEqual', 'current-candidate', {
                evidencePath: 'missing.json',
              }),
            },
          ),
        ],
      });
      const result = evaluateManifest(manifest, {
        root: dir,
        acceptanceContract: TEST_CONTRACT,
      });
      expect(result.evidenceIntegrity.status).toBe('FAIL');
      expect(
        result.evidenceIntegrity.issues.some(
          (issue) => issue.kind === 'evidence-read',
        ),
      ).toBe(true);
      expect(result.currentCandidateApplicability.status).toBe(
        'REVALIDATION_REQUIRED',
      );
      expect(result.strictVerdict).not.toBe('PASS');
    });
  });
  test('unrelated matching-SHA artifact cannot satisfy required metric', () => {
    withFixture((dir) => {
      const unrelated = JSON.stringify({
        value: { data: 10 },
        metadata: {
          before: { commit: SHA_A },
          after: { commit: SHA_A },
          cohort: 'primary',
        },
      });
      writeFileSync(path.join(dir, 'unrelated.json'), unrelated, 'utf8');
      const manifest = boundManifest({
        performanceRegressionChecks: [
          boundRegression(
            'required_get',
            '/metrics/getEqual',
            '/metrics/getEqual',
            { kind: 'authorization-get' },
            {
              candidate: boundRef('/value/data', 'current-candidate', {
                evidencePath: 'unrelated.json',
              }),
            },
          ),
        ],
      });
      const result = evaluateManifest(manifest, {
        root: dir,
        acceptanceContract: TEST_CONTRACT,
      });
      expect(result.performanceRegression.metrics[0]!.verdict).toBe(
        'UNRESOLVED',
      );
      expect(result.performanceRegression.metrics[0]!.reasons).toContain(
        'measurement-evidence-checksum-uncovered',
      );
      expect(result.evidenceIntegrity.status).toBe('FAIL');
      expect(result.currentCandidateApplicability.status).toBe(
        'REVALIDATION_REQUIRED',
      );
      expect(result.strictVerdict).not.toBe('PASS');
    });
  });
  test('invalid candidate evidence checksum blocks integrity and applicability', () => {
    withFixture((dir) => {
      writeFileSync(
        path.join(dir, 'checksums.txt'),
        `${'0'.repeat(64)}  evidence.json\n`,
        'utf8',
      );
      const result = evaluateManifest(boundManifest(), {
        root: dir,
        acceptanceContract: TEST_CONTRACT,
      });
      expect(result.evidenceIntegrity.status).toBe('FAIL');
      expect(
        result.evidenceIntegrity.issues.some(
          (issue) => issue.kind === 'artifact-checksum',
        ),
      ).toBe(true);
      expect(result.currentCandidateApplicability.status).toBe(
        'REVALIDATION_REQUIRED',
      );
      expect(result.strictVerdict).not.toBe('PASS');
    });
  });
  test('historical evidence stays valid without satisfying current applicability', () => {
    withFixture((dir) => {
      const manifest = boundManifest({
        historicalTargets: [
          boundTarget(
            'mandatory_a',
            'REQUIRED',
            '/metrics/baseline',
            '/metrics/candidate',
          ),
          boundTarget(
            'historical_only_fail',
            'HISTORICAL_ONLY',
            '/metrics/optimized',
            '/metrics/unchangedOptimized',
            { originalVerdict: 'FAIL' },
          ),
        ],
      });
      const result = evaluateManifest(manifest, {
        root: dir,
        acceptanceContract: TEST_CONTRACT,
        expectedCandidateSha: SHA_A,
      });
      expect(result.historicalOptimization.status).toBe('PASS');
      expect(result.historicalOptimization.counts.historicalFail).toBe(1);
      expect(result.currentCandidateApplicability.status).toBe('APPLICABLE');
      const unbound = evaluateManifest(
        boundManifest({
          historicalTargets: [
            boundTarget(
              'mandatory_a',
              'REQUIRED',
              '/metrics/baseline',
              '/metrics/candidate',
            ),
          ],
          provenance: { worktreeHead: SHA_B },
          currentCandidate: {
            sha: SHA_B,
            measured: true,
            measuredSha: SHA_B,
            comparability: 'COMPARABLE',
            rationale: 'new unmeasured candidate',
          },
        }),
        { root: dir, acceptanceContract: TEST_CONTRACT },
      );
      expect(unbound.historicalOptimization.status).toBe('PASS');
      expect(unbound.currentCandidateApplicability.status).toBe(
        'REVALIDATION_REQUIRED',
      );
      expect(unbound.strictVerdict).not.toBe('PASS');
    });
  });
  test('historical-only evidence issue does not independently block strict acceptance', () => {
    withFixture((dir) => {
      const result = evaluateManifest(
        boundManifest({
          historicalTargets: [
            boundTarget(
              'mandatory_a',
              'REQUIRED',
              '/metrics/baseline',
              '/metrics/candidate',
            ),
            boundTarget(
              'historical_only_missing',
              'HISTORICAL_ONLY',
              '/metrics/optimized',
              '/metrics/unchangedOptimized',
              {
                originalVerdict: 'FAIL',
                baseline: boundRef('/metrics/optimized', 'baseline', {
                  evidencePath: 'missing.json',
                }),
                candidate: boundRef(
                  '/metrics/unchangedOptimized',
                  'current-candidate',
                  { evidencePath: 'missing.json' },
                ),
              },
            ),
          ],
        }),
        { root: dir, acceptanceContract: TEST_CONTRACT },
      );
      const historical = result.historicalOptimization.metrics[1]!;
      expect(historical.verdict).toBe('UNRESOLVED');
      expect(historical.blocking).toBe(false);
      expect(result.evidenceIntegrity.status).toBe('PASS');
      expect(result.acceptanceContract.status).toBe('PASS');
      expect(result.strictVerdict).toBe('PASS');
    });
  });
  test('unmeasured candidate reports no measured SHA and cannot bind evidence', () => {
    withFixture((dir) => {
      const result = evaluateManifest(
        boundManifest({
          currentCandidate: {
            sha: SHA_A,
            measured: false,
            measuredSha: SHA_A,
            comparability: 'COMPARABLE',
            rationale: 'unmeasured',
          },
        }),
        { root: dir, acceptanceContract: TEST_CONTRACT },
      );
      expect(result.currentCandidateApplicability.status).toBe(
        'REVALIDATION_REQUIRED',
      );
      expect(result.currentCandidateApplicability.measurementSha).toBeNull();
      expect(result.currentCandidateApplicability.measurementMode).toBe('NONE');
      expect(result.performanceRegression.metrics[0]!.measurementBinding).toBe(
        'UNBOUND',
      );
      expect(result.strictVerdict).not.toBe('PASS');
    });
  });
  test('evidence paths escaping root or via symlink are rejected', () => {
    const outside = path.join(
      tmpdir(),
      `fh061-outside-${process.pid}-${Date.now()}.json`,
    );
    writeFileSync(
      outside,
      JSON.stringify({
        metrics: { getEqual: 10 },
        metadata: {
          before: { commit: SHA_A },
          after: { commit: SHA_A },
          cohort: 'primary',
        },
      }),
      'utf8',
    );
    try {
      withFixture((dir) => {
        symlinkSync(outside, path.join(dir, 'escape.json'));
        const viaSymlink = evaluateManifest(
          boundManifest({
            performanceRegressionChecks: [
              boundRegression(
                'required_get',
                '/metrics/getEqual',
                '/metrics/getEqual',
                { kind: 'authorization-get' },
                {
                  candidate: boundRef(
                    '/metrics/getEqual',
                    'current-candidate',
                    { evidencePath: 'escape.json' },
                  ),
                },
              ),
            ],
          }),
          { root: dir, acceptanceContract: TEST_CONTRACT },
        );
        expect(
          viaSymlink.evidenceIntegrity.issues.some(
            (issue) =>
              issue.kind === 'evidence-read' &&
              issue.detail.includes('escapes root'),
          ),
        ).toBe(true);
        expect(viaSymlink.strictVerdict).not.toBe('PASS');

        const viaAbsolute = evaluateManifest(
          boundManifest({
            performanceRegressionChecks: [
              boundRegression(
                'required_get',
                '/metrics/getEqual',
                '/metrics/getEqual',
                { kind: 'authorization-get' },
                {
                  candidate: boundRef(
                    '/metrics/getEqual',
                    'current-candidate',
                    { evidencePath: outside },
                  ),
                },
              ),
            ],
          }),
          { root: dir, acceptanceContract: TEST_CONTRACT },
        );
        expect(
          viaAbsolute.evidenceIntegrity.issues.some(
            (issue) =>
              issue.kind === 'evidence-read' &&
              issue.detail.includes('escapes root'),
          ),
        ).toBe(true);
        expect(viaAbsolute.strictVerdict).not.toBe('PASS');
      });
    } finally {
      rmSync(outside, { force: true });
    }
  });
  test('candidate measurement role or cohort mismatch fails closed', () => {
    withFixture((dir) => {
      const noRole = evaluateManifest(
        boundManifest({
          performanceRegressionChecks: [
            boundRegression(
              'required_get',
              '/metrics/getEqual',
              '/metrics/getEqual',
              { kind: 'authorization-get' },
              {
                candidate: boundRef('/metrics/getEqual', 'current-candidate', {
                  role: undefined,
                }),
              },
            ),
          ],
        }),
        { root: dir, acceptanceContract: TEST_CONTRACT },
      );
      expect(noRole.evidenceIntegrity.status).toBe('FAIL');
      expect(noRole.performanceRegression.metrics[0]!.reasons).toContain(
        'measurement-role-mismatch',
      );
      expect(noRole.strictVerdict).not.toBe('PASS');
      const wrongCohort = evaluateManifest(
        boundManifest({
          performanceRegressionChecks: [
            boundRegression(
              'required_get',
              '/metrics/getEqual',
              '/metrics/getEqual',
              { kind: 'authorization-get' },
              {
                candidate: boundRef('/metrics/getEqual', 'current-candidate', {
                  cohort: 'extra_cold',
                }),
              },
            ),
          ],
        }),
        { root: dir, acceptanceContract: TEST_CONTRACT },
      );
      expect(wrongCohort.performanceRegression.metrics[0]!.reasons).toContain(
        'measurement-cohort-mismatch',
      );
      expect(wrongCohort.strictVerdict).not.toBe('PASS');
    });
  });
  test('frozen candidate accepts documentation-only equivalence from trusted caller', () => {
    withFixture((dir) => {
      const candidateSha = 'c'.repeat(40);
      const frozenManifest = boundManifest({
        provenance: { worktreeHead: candidateSha },
        currentCandidate: {
          sha: candidateSha,
          measured: true,
          measuredSha: SHA_A,
          comparability: 'COMPARABLE',
          rationale: 'documentation-only closure commit',
        },
      });
      const withoutTrust = evaluateManifest(frozenManifest, {
        root: dir,
        acceptanceContract: TEST_CONTRACT,
      });
      expect(withoutTrust.currentCandidateApplicability.status).toBe(
        'REVALIDATION_REQUIRED',
      );
      expect(withoutTrust.strictVerdict).not.toBe('PASS');

      const withTrust = evaluateManifest(frozenManifest, {
        root: dir,
        acceptanceContract: TEST_CONTRACT,
        expectedCandidateSha: candidateSha,
        frozenSourceEquivalence: {
          measuredSha: SHA_A,
          changedPaths: ['docs/chore/caching-refinement/fh06/state.md'],
        },
      });
      expect(withTrust.currentCandidateApplicability.status).toBe('APPLICABLE');
      expect(withTrust.currentCandidateApplicability.measurementSha).toBe(
        SHA_A,
      );
      expect(withTrust.currentCandidateApplicability.measurementMode).toBe(
        'FROZEN_SOURCE_EQUIVALENT',
      );
      expect(withTrust.strictVerdict).toBe('PASS');

      const badEquivalence = evaluateManifest(frozenManifest, {
        root: dir,
        acceptanceContract: TEST_CONTRACT,
        expectedCandidateSha: candidateSha,
        frozenSourceEquivalence: {
          measuredSha: SHA_A,
          changedPaths: ['src/app.ts'],
        },
      });
      expect(badEquivalence.currentCandidateApplicability.status).toBe(
        'REVALIDATION_REQUIRED',
      );
      expect(badEquivalence.strictVerdict).not.toBe('PASS');
    });
  });
});

describe('CV-02 independent mandatory acceptance contract', () => {
  test('all mandatory requirements present and passing satisfy strict gate', () => {
    withFixture((dir) => {
      const result = evaluateManifest(multiManifest(), {
        root: dir,
        acceptanceContract: MULTI_CONTRACT,
      });
      expect(result.acceptanceContract.status).toBe('PASS');
      expect(result.historicalOptimization.counts.requiredTotal).toBe(2);
      expect(result.strictVerdict).toBe('PASS');
    });
  });
  test('removing a mandatory target or one that previously failed cannot PASS', () => {
    withFixture((dir) => {
      const missing = evaluateManifest(
        multiManifest({
          historicalTargets: [
            boundTarget(
              'mandatory_a',
              'REQUIRED',
              '/metrics/baseline',
              '/metrics/candidate',
            ),
          ],
        }),
        { root: dir, acceptanceContract: MULTI_CONTRACT },
      );
      expect(missing.acceptanceContract.status).toBe('FAIL');
      expect(
        missing.acceptanceContract.issues.some(
          (issue) => issue.kind === 'contract-required-target-missing',
        ),
      ).toBe(true);
      expect(missing.strictVerdict).not.toBe('PASS');

      const failingTwo = multiManifest({
        historicalTargets: [
          boundTarget(
            'mandatory_a',
            'REQUIRED',
            '/metrics/baseline',
            '/metrics/candidate',
          ),
          boundTarget(
            'mandatory_b',
            'REQUIRED',
            '/metrics/baseline',
            '/metrics/sqlBoundary',
          ),
        ],
      });
      const before = evaluateManifest(failingTwo, {
        root: dir,
        acceptanceContract: MULTI_CONTRACT,
      });
      expect(before.strictVerdict).toBe('FAIL');
      const afterRemoval = evaluateManifest(
        {
          ...failingTwo,
          historicalTargets: failingTwo.historicalTargets.slice(0, 1),
        },
        { root: dir, acceptanceContract: MULTI_CONTRACT },
      );
      expect(afterRemoval.strictVerdict).toBe('FAIL');
      expect(
        afterRemoval.acceptanceContract.issues.some(
          (issue) => issue.kind === 'contract-required-target-missing',
        ),
      ).toBe(true);
    });
  });
  test('duplicate mandatory target or regression IDs are rejected', () => {
    withFixture((dir) => {
      const duplicateTarget = evaluateManifest(
        multiManifest({
          historicalTargets: [
            boundTarget(
              'mandatory_a',
              'REQUIRED',
              '/metrics/baseline',
              '/metrics/candidate',
            ),
            boundTarget(
              'mandatory_a',
              'REQUIRED',
              '/metrics/baseline',
              '/metrics/candidate',
            ),
            boundTarget(
              'mandatory_b',
              'REQUIRED',
              '/metrics/baseline',
              '/metrics/candidate',
            ),
          ],
        }),
        { root: dir, acceptanceContract: MULTI_CONTRACT },
      );
      expect(
        duplicateTarget.acceptanceContract.issues.some(
          (issue) => issue.kind === 'contract-duplicate-id',
        ),
      ).toBe(true);
      expect(duplicateTarget.strictVerdict).not.toBe('PASS');

      const duplicateRegression = evaluateManifest(
        multiManifest({
          performanceRegressionChecks: [
            boundRegression(
              'required_get',
              '/metrics/getEqual',
              '/metrics/getEqual',
              { kind: 'authorization-get' },
            ),
            boundRegression(
              'required_get',
              '/metrics/getEqual',
              '/metrics/getEqual',
              { kind: 'authorization-get' },
            ),
          ],
        }),
        { root: dir, acceptanceContract: MULTI_CONTRACT },
      );
      expect(
        duplicateRegression.acceptanceContract.issues.some(
          (issue) => issue.kind === 'contract-duplicate-id',
        ),
      ).toBe(true);
      expect(duplicateRegression.strictVerdict).not.toBe('PASS');
    });
  });
  test('required target downgraded to historical-only or diagnostic is rejected', () => {
    withFixture((dir) => {
      for (const classification of [
        'HISTORICAL_ONLY',
        'DIAGNOSTIC',
        'SUPERSEDED',
      ]) {
        const result = evaluateManifest(
          multiManifest({
            historicalTargets: [
              boundTarget(
                'mandatory_a',
                'REQUIRED',
                '/metrics/baseline',
                '/metrics/candidate',
              ),
              boundTarget(
                'mandatory_b',
                classification,
                '/metrics/baseline',
                '/metrics/candidate',
              ),
            ],
          }),
          { root: dir, acceptanceContract: MULTI_CONTRACT },
        );
        expect(
          result.acceptanceContract.issues.some(
            (issue) => issue.kind === 'contract-required-target-downgraded',
          ),
        ).toBe(true);
        expect(result.strictVerdict).not.toBe('PASS');
      }
    });
  });
  test('unauthorized threshold reduction is rejected', () => {
    withFixture((dir) => {
      const result = evaluateManifest(
        multiManifest({
          historicalTargets: [
            boundTarget(
              'mandatory_a',
              'REQUIRED',
              '/metrics/baseline',
              '/metrics/candidate',
              { thresholdMinReduction: 0.1 },
            ),
            boundTarget(
              'mandatory_b',
              'REQUIRED',
              '/metrics/baseline',
              '/metrics/candidate',
            ),
          ],
        }),
        { root: dir, acceptanceContract: MULTI_CONTRACT },
      );
      expect(
        result.acceptanceContract.issues.some(
          (issue) => issue.kind === 'contract-threshold-mismatch',
        ),
      ).toBe(true);
      expect(result.strictVerdict).not.toBe('PASS');
    });
  });
  test('removing required regression check or changing policy is rejected', () => {
    withFixture((dir) => {
      const removed = evaluateManifest(
        multiManifest({ performanceRegressionChecks: [] }),
        { root: dir, acceptanceContract: MULTI_CONTRACT },
      );
      expect(
        removed.acceptanceContract.issues.some(
          (issue) => issue.kind === 'contract-required-regression-missing',
        ),
      ).toBe(true);
      expect(removed.strictVerdict).not.toBe('PASS');

      const changedPolicy = evaluateManifest(
        multiManifest({
          performanceRegressionChecks: [
            boundRegression(
              'required_get',
              '/metrics/getEqual',
              '/metrics/getEqual',
              {
                kind: 'max-increase',
                maxIncreasePct: 100,
              },
            ),
          ],
        }),
        { root: dir, acceptanceContract: MULTI_CONTRACT },
      );
      expect(
        changedPolicy.acceptanceContract.issues.filter(
          (issue) => issue.kind === 'contract-policy-mismatch',
        ).length,
      ).toBeGreaterThanOrEqual(1);
      expect(changedPolicy.strictVerdict).not.toBe('PASS');
    });
  });
  test('empty mandatory set or empty contract cannot PASS', () => {
    withFixture((dir) => {
      const emptyManifest = evaluateManifest(
        multiManifest({ historicalTargets: [] }),
        { root: dir, acceptanceContract: MULTI_CONTRACT },
      );
      expect(
        emptyManifest.acceptanceContract.issues.filter(
          (issue) => issue.kind === 'contract-required-target-missing',
        ),
      ).toHaveLength(2);
      expect(emptyManifest.strictVerdict).not.toBe('PASS');
      const emptyContract = evaluateManifest(boundManifest(), {
        root: dir,
        acceptanceContract: {
          version: 'empty-test',
          historicalRequirements: [],
          requiredRegressionChecks: [],
        },
      });
      expect(emptyContract.acceptanceContract.status).toBe('FAIL');
      expect(emptyContract.strictVerdict).not.toBe('PASS');
    });
  });
  test('incorrect historical scope or metric is rejected', () => {
    withFixture((dir) => {
      const coldScope = { ...SCOPE, condition: 'cold' };
      const result = evaluateManifest(
        multiManifest({
          historicalTargets: [
            boundTarget(
              'mandatory_a',
              'REQUIRED',
              '/metrics/baseline',
              '/metrics/candidate',
              {
                scope: coldScope,
                baseline: boundRef('/metrics/baseline', 'baseline', {
                  scope: coldScope,
                }),
                candidate: boundRef('/metrics/candidate', 'current-candidate', {
                  scope: coldScope,
                }),
              },
            ),
            boundTarget(
              'mandatory_b',
              'REQUIRED',
              '/metrics/baseline',
              '/metrics/candidate',
            ),
          ],
        }),
        { root: dir, acceptanceContract: MULTI_CONTRACT },
      );
      expect(
        result.acceptanceContract.issues.some(
          (issue) => issue.kind === 'contract-scope-mismatch',
        ),
      ).toBe(true);
      expect(result.strictVerdict).not.toBe('PASS');
    });
  });
  test('unknown contract version is rejected', () => {
    withFixture((dir) => {
      const result = evaluateManifest(
        boundManifest({ acceptanceContractVersion: 'unknown-v99' }),
        { root: dir, acceptanceContract: TEST_CONTRACT },
      );
      expect(
        result.acceptanceContract.issues.some(
          (issue) => issue.kind === 'contract-version-unsupported',
        ),
      ).toBe(true);
      expect(result.strictVerdict).toBe('FAIL');
    });
  });
  test('historical-only FAIL remains visible and non-blocking', () => {
    withFixture((dir) => {
      const result = evaluateManifest(
        boundManifest({
          historicalTargets: [
            boundTarget(
              'mandatory_a',
              'REQUIRED',
              '/metrics/baseline',
              '/metrics/candidate',
            ),
            boundTarget(
              'historical_only_fail',
              'HISTORICAL_ONLY',
              '/metrics/optimized',
              '/metrics/unchangedOptimized',
              { originalVerdict: 'FAIL' },
            ),
          ],
        }),
        { root: dir, acceptanceContract: TEST_CONTRACT },
      );
      const historical = result.historicalOptimization.metrics[1]!;
      expect(historical.verdict).toBe('FAIL');
      expect(historical.originalVerdict).toBe('FAIL');
      expect(historical.blocking).toBe(false);
      expect(result.historicalOptimization.counts.historicalFail).toBe(1);
      expect(result.acceptanceContract.status).toBe('PASS');
      expect(result.strictVerdict).toBe('PASS');
    });
  });
  test('production contract pins the five historical and sixteen regression requirements', () => {
    expect(FH061_ACCEPTANCE_CONTRACT.version).toBe('fh06.1-v1');
    expect(
      FH061_ACCEPTANCE_CONTRACT.historicalRequirements.map(
        (requirement) => requirement.id,
      ),
    ).toEqual([
      'cold_catalog_sql',
      'warm_catalog_access_get',
      'warm_catalog_sql',
      'warm_practice_access_get',
      'warm_practice_sql',
    ]);
    expect(
      FH061_ACCEPTANCE_CONTRACT.historicalRequirements.map(
        (requirement) => requirement.thresholdMinReduction,
      ),
    ).toEqual([0.5, 0.5, 0.3, 0.5, 0.3]);
    expect(
      FH061_ACCEPTANCE_CONTRACT.requiredRegressionChecks.map(
        (requirement) => requirement.id,
      ),
    ).toEqual([
      'warm_catalog_content_ready_p50',
      'warm_catalog_content_ready_p95',
      'warm_practice_content_ready_p50',
      'warm_practice_content_ready_p95',
      'warm_catalog_sql_unchanged',
      'warm_catalog_access_get_unchanged',
      'regression_cold_catalog_sql',
      'regression_warm_catalog_access_get',
      'regression_warm_catalog_sql',
      'regression_warm_practice_access_get',
      'regression_warm_practice_sql',
      'regression_fix_cold_catalog_sql',
      'regression_fix_warm_catalog_access_get',
      'regression_fix_warm_catalog_sql',
      'regression_fix_warm_practice_access_get',
      'regression_fix_warm_practice_sql',
    ]);
  });
});

describe('CV-03 authorization GET zero-baseline and numeric boundaries', () => {
  test('authorization GET matrix handles zero baseline before percentage logic', () => {
    withFixture((dir) => {
      const manifest = boundManifest({
        performanceRegressionChecks: [
          boundRegression(
            'zero_to_zero',
            '/metrics/getZero',
            '/metrics/getZero',
            { kind: 'authorization-get' },
          ),
          boundRegression(
            'zero_to_positive',
            '/metrics/getZero',
            '/metrics/getFive',
            { kind: 'authorization-get' },
          ),
          boundRegression(
            'positive_to_zero',
            '/metrics/getFive',
            '/metrics/getZero',
            { kind: 'authorization-get' },
          ),
          boundRegression(
            'positive_increase',
            '/metrics/getFive',
            '/metrics/getSix',
            { kind: 'authorization-get' },
          ),
        ],
      });
      const result = evaluateManifest(manifest, {
        root: dir,
        acceptanceContract: {
          ...TEST_CONTRACT,
          requiredRegressionChecks: [
            {
              id: 'zero_to_zero',
              scope: SCOPE,
              policyKind: 'authorization-get',
              policyMaxIncreasePct: null,
              policyInvestigateMaxIncreasePct: null,
              policyOnExceed: 'FAIL',
            },
            {
              id: 'zero_to_positive',
              scope: SCOPE,
              policyKind: 'authorization-get',
              policyMaxIncreasePct: null,
              policyInvestigateMaxIncreasePct: null,
              policyOnExceed: 'FAIL',
            },
            {
              id: 'positive_to_zero',
              scope: SCOPE,
              policyKind: 'authorization-get',
              policyMaxIncreasePct: null,
              policyInvestigateMaxIncreasePct: null,
              policyOnExceed: 'FAIL',
            },
            {
              id: 'positive_increase',
              scope: SCOPE,
              policyKind: 'authorization-get',
              policyMaxIncreasePct: null,
              policyInvestigateMaxIncreasePct: null,
              policyOnExceed: 'FAIL',
            },
          ],
        },
      });
      expect(
        result.performanceRegression.metrics.map((metric) => metric.verdict),
      ).toEqual(['PASS', 'FAIL', 'PASS', 'FAIL']);
      expect(result.performanceRegression.metrics[1]!.reasons).toContain(
        'authorization-get-zero-increase',
      );
      expect(result.performanceRegression.status).toBe('FAIL');
      expect(result.strictVerdict).toBe('FAIL');
    });
  });
  test('SQL zero baseline remains conservative and non-PASS', () => {
    withFixture((dir) => {
      const manifest = boundManifest({
        performanceRegressionChecks: [
          boundRegression(
            'sql_zero_positive',
            '/metrics/getZero',
            '/metrics/getFive',
            { kind: 'sql-calls', investigateMaxIncreasePct: 5 },
          ),
        ],
      });
      const result = evaluateManifest(manifest, {
        root: dir,
        acceptanceContract: {
          ...TEST_CONTRACT,
          requiredRegressionChecks: [
            {
              id: 'sql_zero_positive',
              scope: SCOPE,
              policyKind: 'sql-calls',
              policyMaxIncreasePct: null,
              policyInvestigateMaxIncreasePct: 5,
              policyOnExceed: 'FAIL',
            },
          ],
        },
      });
      expect(result.performanceRegression.metrics[0]!.verdict).toBe(
        'UNRESOLVED',
      );
      expect(result.performanceRegression.metrics[0]!.reasons).toContain(
        'baseline-zero-positive-candidate',
      );
      expect(result.strictVerdict).not.toBe('PASS');
    });
  });
  test('invalid numeric values and incompatible scope cannot PASS', () => {
    withFixture(
      (dir) => {
        const manifest = boundManifest({
          performanceRegressionChecks: [
            boundRegression(
              'required_get',
              '/metrics/getEqual',
              '/metrics/getEqual',
              { kind: 'authorization-get' },
              {
                candidate: boundRef('/metrics/bad', 'current-candidate'),
              },
            ),
          ],
        });
        const result = evaluateManifest(manifest, {
          root: dir,
          acceptanceContract: TEST_CONTRACT,
        });
        expect(result.performanceRegression.metrics[0]!.verdict).toBe(
          'UNRESOLVED',
        );
        expect(result.performanceRegression.metrics[0]!.reasons).toContain(
          'invalid-numeric-value',
        );
        expect(
          result.evidenceIntegrity.issues.some(
            (issue) => issue.kind === 'invalid-number',
          ),
        ).toBe(true);
        expect(result.strictVerdict).not.toBe('PASS');
      },
      {
        metrics: {
          baseline: 100,
          candidate: 50,
          getEqual: 10,
          bad: '10',
        },
        metadata: {
          before: { commit: SHA_A },
          after: { commit: SHA_A },
          cohort: 'primary',
        },
      },
    );
    withFixture((dir) => {
      const manifest = boundManifest({
        performanceRegressionChecks: [
          boundRegression(
            'required_get',
            '/metrics/getEqual',
            '/metrics/getEqual',
            { kind: 'authorization-get' },
            {
              candidate: boundRef('/metrics/getEqual', 'current-candidate', {
                scope: { ...SCOPE, journey: 'different_flow' },
              }),
            },
          ),
        ],
      });
      const result = evaluateManifest(manifest, {
        root: dir,
        acceptanceContract: TEST_CONTRACT,
      });
      expect(result.performanceRegression.metrics[0]!.verdict).toBe(
        'UNRESOLVED',
      );
      expect(result.performanceRegression.metrics[0]!.reasons).toContain(
        'scope-mismatch',
      );
      expect(result.strictVerdict).not.toBe('PASS');
    });
  });
});
