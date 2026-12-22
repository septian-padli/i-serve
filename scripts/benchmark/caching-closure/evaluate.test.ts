import { describe, expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { evaluateManifest } from './evaluate';
const SHA_A = 'a'.repeat(40);
const SHA_B = 'b'.repeat(40);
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
    },
    meta: { sha: SHA_A },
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
          pointer: '/meta/sha',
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
          pointer: '/meta/sha',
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
      const result = evaluateManifest(baseManifest(), { root: dir });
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
      const result = evaluateManifest(manifest, { root: dir });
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
      const result = evaluateManifest(manifest, { root: dir });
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
      const result = evaluateManifest(manifest, { root: dir });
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
      const result = evaluateManifest(manifest, { root: dir });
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
      const result = evaluateManifest(manifest, { root: dir });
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
      const result = evaluateManifest(manifest, { root: dir });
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
      const result = evaluateManifest(manifest, { root: dir });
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
      const result = evaluateManifest(manifest, { root: dir });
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
      const result = evaluateManifest(manifest, { root: dir });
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
      const mismatch = evaluateManifest(wrongManifest, { root: dir });
      expect(mismatch.evidenceIntegrity.status).toBe('FAIL');
      expect(mismatch.strictVerdict).not.toBe('PASS');

      const missingChecksum = evaluateManifest(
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

      const badArtifact = evaluateManifest(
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

      const malformedEntry = evaluateManifest(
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
      const unreadable = evaluateManifest(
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
      const result = evaluateManifest(baseManifest(), { root: dir });
      expect(result.evidenceIntegrity.status).toBe('FAIL');
      expect(result.historicalOptimization.metrics[0]!.verdict).toBe(
        'UNRESOLVED',
      );
      expect(result.strictVerdict).not.toBe('PASS');
    });
    withFixture(
      (dir) => {
        const result = evaluateManifest(baseManifest(), { root: dir });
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
      const result = evaluateManifest(manifest, { root: dir });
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
      const result = evaluateManifest(manifest, { root: dir });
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
      const result = evaluateManifest(manifest, { root: dir });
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
      const result = evaluateManifest(manifest, { root: dir });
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
      const result = evaluateManifest(manifest, { root: dir });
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
      const result = evaluateManifest(manifest, { root: dir });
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
      const result = evaluateManifest(manifest, { root: dir });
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
      const result = evaluateManifest(manifest, { root: dir });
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
      const result = evaluateManifest(manifest, { root: dir });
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
      const result = evaluateManifest(manifest, { root: dir });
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
      const result = evaluateManifest(manifest, { root: dir });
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
      const result = evaluateManifest(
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
      const result = evaluateManifest(baseManifest(), { root: dir });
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
      const result = evaluateManifest(manifest, { root: dir });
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
      const result = evaluateManifest(manifest, { root: dir });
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
      const result = evaluateManifest(manifest, { root: dir });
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
      const result = evaluateManifest(manifest, { root: dir });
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
      const unresolved = evaluateManifest(
        v2Manifest({ performanceRegressionChecks: [base] }),
        { root: dir },
      );
      expect(unresolved.performanceRegression.status).toBe('INVESTIGATE');
      expect(unresolved.strictVerdict).not.toBe('PASS');

      const invalidDisposition = evaluateManifest(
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

      const resolved = evaluateManifest(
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
      const result = evaluateManifest(manifest, { root: dir });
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
      const missingSource = evaluateManifest(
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

      const unknownKind = evaluateManifest(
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
      const result = evaluateManifest(manifest, { root: dir });
      const metric = result.performanceRegression.metrics[0]!;
      expect(metric.verdict).toBe('UNRESOLVED');
      expect(metric.reasons).toContain('scope-mismatch');
      expect(result.strictVerdict).not.toBe('PASS');
    });
  });
});
