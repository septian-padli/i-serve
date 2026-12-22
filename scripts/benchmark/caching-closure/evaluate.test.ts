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
