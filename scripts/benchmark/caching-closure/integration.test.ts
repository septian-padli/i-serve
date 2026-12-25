import { describe, expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
  deriveR04CohortIdentity,
  buildR04AggregateCohortMetadata,
  validateR04CohortMetadata,
} from '../r04/cohort';
import {
  FH061_ACCEPTANCE_CONTRACT,
  HISTORICAL_OWNER_DISPOSITION_DECISION,
  type AcceptanceContract,
} from './acceptance-contract';
import { evaluateManifest, type EvaluationResult } from './evaluate';

const SHA_A = 'a'.repeat(40);
const SHA_B = 'b'.repeat(40);
const catalog = 'student_catalog_flow';
const practice = 'student_practice_reuse';

const sha256 = (value: string) =>
  createHash('sha256').update(value).digest('hex');

function cohortFixture(
  overrides: {
    beforeRun?: Record<string, unknown>;
    afterRun?: Record<string, unknown>;
    beforeFixture?: Record<string, unknown>;
    afterFixture?: Record<string, unknown>;
  } = {},
) {
  const protocol = {
    settleIdleMs: 200,
    settleMaxMs: 1500,
    stepTimeoutMs: 15000,
    throttling: {
      latencyMs: 300,
      downloadThroughputBytesPerSec: 250000,
      uploadThroughputBytesPerSec: 250000,
    },
    byteSource: 'CDP Network.loadingFinished.encodedDataLength (wire bytes)',
    sqlSource: 'pg_stat_statements delta filtered by target database oid',
    cpuMemorySource: 'ps RSS delta; postgres cgroup v2 every 1s',
  };
  const baseRun = {
    protocol,
    repetitions: 20,
    extraColdRepetitions: 30,
    targetedRepetitions: 5,
    browserVersion: '159.0.8154.6',
    commit: SHA_A,
    runStartedAt: '2026-12-22T00:00:00.000Z',
    runFinishedAt: '2026-12-22T00:10:00.000Z',
    database: 'postgresql://***@127.0.0.1:5548/iserve_e2e_r04_before_test',
  };
  const baseFixture = {
    label: 'before',
    generatedAt: '2026-12-22T00:00:00.000Z',
    banner: 'R04 Synthetic Banner',
    publishedUnits: [
      { slug: 'unit-a', title: 'Unit A' },
      { slug: 'unit-b', title: 'Unit B' },
    ],
    publishedScenarios: [
      { slug: 'scenario-a', title: 'Scenario A' },
      { slug: 'scenario-b', title: 'Scenario B' },
    ],
    accounts: [
      { email: 'student@example.test', role: 'student', status: 'active' },
      { email: 'lecturer@example.test', role: 'lecturer', status: 'active' },
    ],
    tables: { learning_units: { rows: 2 }, scenarios: { rows: 2 } },
    fixtureSets: { pollingSlugs: ['poll-a'], completedSession: 'ses-stable' },
  };
  const beforeRun = { ...baseRun, ...overrides.beforeRun };
  const afterRun = {
    ...baseRun,
    commit: SHA_B,
    runStartedAt: '2026-12-22T01:00:00.000Z',
    runFinishedAt: '2026-12-22T01:10:00.000Z',
    ...overrides.afterRun,
  };
  const beforeFixture = {
    ...baseFixture,
    ...overrides.beforeFixture,
  };
  const afterFixture = {
    ...baseFixture,
    label: 'after',
    generatedAt: '2026-12-22T01:00:00.000Z',
    ...overrides.afterFixture,
  };
  const environment = {
    host: {
      os: '25.6.0',
      cpu: 'Apple M1 Pro',
      memoryBytes: 17179869184,
      bun: '1.3.14',
      node: 'v26.13.0',
      playwrightPackage: '1.65.2',
      nextVersion: '16.5.1',
    },
    postgres: {
      image: 'postgres:18.3-trixie',
      serverVersion: '18.3 (Debian 18.3-1.pgdg13+1)',
      sharedPreloadLibraries: 'pg_stat_statements',
    },
    safeMocks: { aiProviderMode: 'mock', queueDispatch: false },
  };
  const identity = deriveR04CohortIdentity({
    beforeRun,
    afterRun,
    beforeFixture,
    afterFixture,
    environment,
  });
  return { identity };
}

function makeAggregate(
  identity: ReturnType<typeof cohortFixture>['identity'],
  overrides: { dropCohort?: boolean } = {},
) {
  const cohortMetadata = buildR04AggregateCohortMetadata(identity);
  const metadata: Record<string, unknown> = {
    before: { commit: SHA_A, startedAt: '2026-12-22T00:00:00.000Z' },
    after: { commit: SHA_B, startedAt: '2026-12-22T01:00:00.000Z' },
    ...(overrides.dropCohort
      ? {}
      : {
          cohort: cohortMetadata.cohort,
          cohortIdentity: cohortMetadata.cohortIdentity,
        }),
  };
  return {
    metadata,
    hardGates: [
      {
        journey: catalog,
        condition: 'warm',
        baselineAccessGetMean: 10,
        candidateAccessGetMean: 5,
        baselineSqlCallsMean: 100,
        candidateSqlCallsMean: 60,
      },
      {
        journey: practice,
        condition: 'warm',
        baselineAccessGetMean: 10,
        candidateAccessGetMean: 5,
        baselineSqlCallsMean: 100,
        candidateSqlCallsMean: 60,
      },
    ],
    r04HardGates: {
      coldTotalSql: { beforeMean: 100, afterMean: 40 },
      coldDataGet: {
        beforeMean: 2,
        afterMean: 2,
        afterMax: 2,
        cohort50AfterMax: 2,
        afterFailed: 0,
      },
      warmFreshDataGet: {
        beforeMean: 0,
        afterMean: 0,
        afterMax: 0,
        afterFailed: 0,
      },
      authorizationGet: {
        coldBeforeMean: 2,
        coldAfterMean: 2,
        warmBeforeMean: 1,
        warmAfterMean: 1,
        coldPass: true,
        warmPass: true,
      },
    },
    mainJourneyTotals: {
      [`${catalog}|warm`]: {
        before: {
          contentReadyMs: { p50: 100, p95: 100 },
          sqlCalls: { mean: 100 },
          counts: { json_access: { mean: 10 }, json_data: { mean: 50 } },
        },
        after: {
          contentReadyMs: { p50: 90, p95: 90 },
          sqlCalls: { mean: 60 },
          counts: { json_access: { mean: 5 }, json_data: { mean: 0 } },
        },
      },
      [`${practice}|warm`]: {
        before: {
          contentReadyMs: { p50: 100, p95: 100 },
          sqlCalls: { mean: 100 },
          counts: { json_access: { mean: 10 }, json_data: { mean: 50 } },
        },
        after: {
          contentReadyMs: { p50: 90, p95: 90 },
          sqlCalls: { mean: 60 },
          counts: { json_access: { mean: 5 }, json_data: { mean: 0 } },
        },
      },
    },
  };
}

type Scope = {
  journey: string;
  condition: string;
  step: string;
  metric: string;
  aggregation?: string;
  percentile?: string;
};

function journeyTotalPointer(scope: Scope, side: 'baseline' | 'candidate') {
  const phase = side === 'baseline' ? 'before' : 'after';
  if (scope.metric === 'json_access') {
    return `/mainJourneyTotals/${scope.journey}|warm/${phase}/counts/json_access/mean`;
  }
  if (scope.metric === 'sqlCalls') {
    return `/mainJourneyTotals/${scope.journey}|warm/${phase}/sqlCalls/mean`;
  }
  return `/mainJourneyTotals/${scope.journey}|warm/${phase}/contentReadyMs/${scope.percentile}`;
}

function regressionPointer(scope: Scope, side: 'baseline' | 'candidate') {
  const phase = side === 'baseline' ? 'before' : 'after';
  if (scope.metric === 'contentReadyMs') {
    return `/mainJourneyTotals/${scope.journey}|warm/${phase}/contentReadyMs/${scope.percentile}`;
  }
  if (scope.metric === 'sqlCalls' && scope.condition === 'cold') {
    return `/r04HardGates/coldTotalSql/${side === 'baseline' ? 'beforeMean' : 'afterMean'}`;
  }
  const index = scope.journey === catalog ? 0 : 1;
  if (scope.metric === 'json_access') {
    return `/hardGates/${index}/${side === 'baseline' ? 'baselineAccessGetMean' : 'candidateAccessGetMean'}`;
  }
  return `/hardGates/${index}/${side === 'baseline' ? 'baselineSqlCallsMean' : 'candidateSqlCallsMean'}`;
}

function makeManifest(
  aggregate: ReturnType<typeof makeAggregate>,
  contract: AcceptanceContract = FH061_ACCEPTANCE_CONTRACT,
) {
  const cohort = (aggregate.metadata as Record<string, unknown>).cohort;
  const historicalTargets = contract.historicalRequirements.map((req) => {
    const scope = req.scope as Scope;
    return {
      id: req.id,
      classification: 'REQUIRED',
      thresholdMinReduction: req.thresholdMinReduction,
      thresholdSource: `contract threshold for ${req.id}`,
      phase: req.id === 'cold_catalog_sql' ? 'R02' : 'R01.1',
      origin: 'original_target',
      comparability: 'COMPARABLE',
      originalVerdict: 'PASS',
      scope,
      baseline: {
        sha: SHA_A,
        evidencePath: 'aggregate.json',
        pointer:
          scope.condition === 'cold'
            ? '/r04HardGates/coldTotalSql/beforeMean'
            : journeyTotalPointer(scope, 'baseline'),
        scope,
      },
      candidate: {
        sha: SHA_B,
        evidencePath: 'aggregate.json',
        pointer:
          scope.condition === 'cold'
            ? '/r04HardGates/coldTotalSql/afterMean'
            : journeyTotalPointer(scope, 'candidate'),
        scope,
      },
    };
  });
  const performanceRegressionChecks = contract.requiredRegressionChecks.map(
    (req) => {
      const scope = req.scope as Scope;
      return {
        id: req.id,
        scope,
        baseline: {
          sha: SHA_A,
          evidencePath: 'aggregate.json',
          pointer: regressionPointer(scope, 'baseline'),
          scope,
          role: 'baseline',
          cohort: typeof cohort === 'string' ? cohort : null,
        },
        candidate: {
          sha: SHA_B,
          evidencePath: 'aggregate.json',
          pointer: regressionPointer(scope, 'candidate'),
          scope,
          role: 'current-candidate',
          cohort: typeof cohort === 'string' ? cohort : null,
        },
        policy: {
          kind: req.policyKind,
          ...(req.policyMaxIncreasePct !== null
            ? { maxIncreasePct: req.policyMaxIncreasePct }
            : {}),
          ...(req.policyInvestigateMaxIncreasePct !== null
            ? {
                investigateMaxIncreasePct: req.policyInvestigateMaxIncreasePct,
              }
            : {}),
          onExceed: req.policyOnExceed,
          source: 'FH-06 owner decision (D02 regression policy)',
        },
      };
    },
  );
  return {
    schemaVersion: 2,
    acceptanceContractVersion: contract.version,
    provenance: {
      generatedAt: '2026-12-22T00:00:00.000Z',
      worktreeHead: SHA_B,
    },
    historicalTargets,
    performanceRegressionChecks,
    evidenceIntegrity: {
      required: true,
      checksumManifest: { path: 'checksums.txt' },
      shaBindings: [
        {
          evidencePath: 'aggregate.json',
          pointer: '/metadata/before/commit',
          expectedSha: SHA_A,
        },
        {
          evidencePath: 'aggregate.json',
          pointer: '/metadata/after/commit',
          expectedSha: SHA_B,
        },
      ],
    },
    currentCandidate: {
      sha: SHA_B,
      measured: true,
      measuredSha: SHA_B,
      comparability: 'COMPARABLE',
      rationale: 'synthetic matched producer-to-evaluator fixture',
    },
  };
}

interface MutableAggregate {
  metadata: Record<string, unknown>;
  [key: string]: unknown;
}

function withSynthetic(
  run: (
    dir: string,
    aggregate: ReturnType<typeof makeAggregate>,
    manifest: ReturnType<typeof makeManifest>,
  ) => void,
  options: {
    dropCohort?: boolean;
    cohortOverrides?: Parameters<typeof cohortFixture>[0];
    mutateAggregate?: (aggregate: MutableAggregate) => void;
  } = {},
): void {
  const dir = mkdtempSync(path.join(tmpdir(), 'caching-closure-integration-'));
  try {
    const { identity } = cohortFixture(options.cohortOverrides);
    const aggregate = makeAggregate(identity, {
      dropCohort: options.dropCohort,
    });
    options.mutateAggregate?.(aggregate);
    const manifest = makeManifest(aggregate);
    writeArtifacts(dir, aggregate);
    run(dir, aggregate, manifest);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function writeArtifacts(dir: string, aggregate: unknown): void {
  const text = JSON.stringify(aggregate);
  writeFileSync(path.join(dir, 'aggregate.json'), text, 'utf8');
  writeFileSync(
    path.join(dir, 'checksums.txt'),
    `${sha256(text)}  aggregate.json\n`,
    'utf8',
  );
}

function evaluate(manifest: unknown, dir: string): EvaluationResult {
  return evaluateManifest(manifest, { root: dir });
}

type Manifest = ReturnType<typeof makeManifest>;
type MutableManifest = Omit<Manifest, 'provenance'> & {
  provenance: unknown;
  historicalTargets: Array<Record<string, unknown>>;
  performanceRegressionChecks: Array<Record<string, unknown>>;
  evidenceIntegrity: Record<string, unknown>;
  currentCandidate: Record<string, unknown>;
};

function cloneManifest(manifest: Manifest): MutableManifest {
  return structuredClone(manifest) as unknown as MutableManifest;
}

function regression(manifest: MutableManifest, id: string) {
  return manifest.performanceRegressionChecks.find(
    (check) => check.id === id,
  ) as {
    id: string;
    scope: Scope;
    baseline: Record<string, unknown>;
    candidate: Record<string, unknown>;
  };
}

function historical(manifest: MutableManifest, id: string) {
  return manifest.historicalTargets.find((target) => target.id === id) as {
    id: string;
    scope: Scope;
    comparability: string;
    originalVerdict: string;
    ownerDisposition?: Record<string, unknown>;
    thresholdMinReduction: number;
    thresholdSource: string;
    phase: string;
    origin: string;
    baseline: Record<string, unknown>;
    candidate: Record<string, unknown>;
  };
}

describe('FH-09 synthetic producer-to-evaluator integration', () => {
  test('1. known-good matched synthetic measurements exercise full production contract and strict PASS', () => {
    withSynthetic((dir, _aggregate, manifest) => {
      const result = evaluate(manifest, dir);
      expect(FH061_ACCEPTANCE_CONTRACT.version).toBe('fh06.1-v1');
      expect(FH061_ACCEPTANCE_CONTRACT.historicalRequirements).toHaveLength(5);
      expect(FH061_ACCEPTANCE_CONTRACT.requiredRegressionChecks).toHaveLength(
        16,
      );
      expect(result.acceptanceContract.status).toBe('PASS');
      expect(result.acceptanceContract.version).toBe('fh06.1-v1');
      expect(result.historicalOptimization.status).toBe('PASS');
      expect(result.historicalOptimization.counts.requiredTotal).toBe(5);
      expect(result.historicalOptimization.counts.requiredPass).toBe(5);
      expect(result.performanceRegression.status).toBe('PASS');
      expect(result.performanceRegression.counts.mandatoryTotal).toBe(16);
      expect(result.performanceRegression.counts.mandatoryPass).toBe(16);
      expect(result.evidenceIntegrity.status).toBe('PASS');
      expect(result.currentCandidateApplicability.status).toBe('APPLICABLE');
      expect(result.strictVerdict).toBe('PASS');
      expect(result.strictPass).toBe(true);
    });
  });

  test('1b. supplementary aggregate hard-gate failure flips strict verdict', () => {
    withSynthetic(
      (dir, _aggregate, manifest) => {
        const result = evaluate(manifest, dir);
        expect(result.supplementaryPerformance.status).toBe('FAIL');
        expect(result.supplementaryPerformance.checks).toContainEqual(
          expect.objectContaining({
            id: 'supplementary_warm_fresh_data_get',
            status: 'FAIL',
          }),
        );
        expect(result.strictVerdict).toBe('FAIL');
        expect(result.strictPass).toBe(false);
      },
      {
        mutateAggregate: (aggregate) => {
          // Synthetic aggregate fixture shape mirrors the R04 producer.
          const hardGates = aggregate.r04HardGates as {
            warmFreshDataGet: { afterMean: number };
          };
          hardGates.warmFreshDataGet.afterMean = 1;
        },
      },
    );
  });

  test('2. unrelated zero-valued pointer cannot substitute a required metric', () => {
    withSynthetic((dir, _aggregate, baseManifest) => {
      const tampered = cloneManifest(baseManifest);
      const check = regression(tampered, 'regression_warm_catalog_access_get');
      check.candidate.pointer = journeyTotalPointer(
        check.scope,
        'candidate',
      ).replace('json_access', 'json_data');
      const result = evaluate(tampered, dir);
      const metric = result.performanceRegression.metrics.find(
        (entry) => entry.id === 'regression_warm_catalog_access_get',
      )!;
      expect(metric.verdict).not.toBe('PASS');
      expect(metric.candidateValue).toBeNull();
      expect(metric.reasons).toContain('metric-pointer-untrusted');
      expect(result.strictVerdict).not.toBe('PASS');
      expect(result.strictPass).toBe(false);
      expect(
        result.evidenceIntegrity.issues.some(
          (issue) => issue.kind === 'metric-pointer-identity',
        ),
      ).toBe(true);
    });
  });

  test('2b. increased authorization GET FAIL remains FAIL and pointer tamper to zero is rejected', () => {
    withSynthetic((dir, aggregate, baseManifest) => {
      const increased = structuredClone(aggregate);
      increased.hardGates[0]!.candidateAccessGetMean = 15;
      writeArtifacts(dir, increased);
      const failing = evaluate(baseManifest, dir);
      expect(failing.performanceRegression.status).toBe('FAIL');
      expect(failing.strictVerdict).toBe('FAIL');
      const tampered = cloneManifest(baseManifest);
      const check = regression(tampered, 'regression_warm_catalog_access_get');
      check.candidate.pointer = journeyTotalPointer(
        check.scope,
        'candidate',
      ).replace('json_access', 'json_data');
      const result = evaluate(tampered, dir);
      expect(result.strictVerdict).toBe('FAIL');
      const metric = result.performanceRegression.metrics.find(
        (entry) => entry.id === 'regression_warm_catalog_access_get',
      )!;
      expect(metric.verdict).toBe('UNRESOLVED');
      expect(metric.candidateValue).toBeNull();
      expect(metric.reasons).toContain('metric-pointer-untrusted');
    });
  });

  test('2c. baseline and candidate pointers from different metric sources are rejected', () => {
    withSynthetic((dir, _aggregate, baseManifest) => {
      const manifest = cloneManifest(baseManifest);
      const check = regression(manifest, 'regression_warm_catalog_access_get');
      check.candidate.pointer = `/mainJourneyTotals/${catalog}|warm/after/counts/json_access/mean`;
      const result = evaluate(manifest, dir);
      expect(result.strictVerdict).not.toBe('PASS');
      expect(result.strictPass).toBe(false);
      const metric = result.performanceRegression.metrics.find(
        (entry) => entry.id === 'regression_warm_catalog_access_get',
      )!;
      expect(metric.verdict).toBe('UNRESOLVED');
      expect(metric.reasons).toContain('metric-pointer-source-mismatch');
      expect(
        result.evidenceIntegrity.issues.some(
          (issue) => issue.kind === 'metric-pointer-family',
        ),
      ).toBe(true);
    });
  });

  test('2d. historical baseline and candidate pointers from different metric sources are rejected', () => {
    withSynthetic((dir, _aggregate, baseManifest) => {
      const manifest = cloneManifest(baseManifest);
      const target = historical(manifest, 'warm_catalog_access_get');
      target.candidate.pointer = '/hardGates/0/candidateAccessGetMean';
      const result = evaluate(manifest, dir);
      expect(result.strictVerdict).not.toBe('PASS');
      expect(result.strictPass).toBe(false);
      const metric = result.historicalOptimization.metrics.find(
        (entry) => entry.id === 'warm_catalog_access_get',
      )!;
      expect(metric.verdict).toBe('UNRESOLVED');
      expect(metric.reasons).toContain('metric-pointer-source-mismatch');
    });
  });

  test('3. baseline and candidate pointer swap is rejected', () => {
    withSynthetic((dir, _aggregate, baseManifest) => {
      const manifest = cloneManifest(baseManifest);
      const check = regression(manifest, 'regression_warm_catalog_access_get');
      const baselinePointer = check.baseline.pointer;
      check.baseline.pointer = check.candidate.pointer;
      check.candidate.pointer = baselinePointer;
      const result = evaluate(manifest, dir);
      expect(result.strictVerdict).not.toBe('PASS');
      expect(
        result.performanceRegression.metrics.find(
          (entry) => entry.id === 'regression_warm_catalog_access_get',
        )!.reasons,
      ).toContain('metric-pointer-untrusted');
    });
  });

  test('4. wrong journey, cold/warm, aggregation and access/data substitutions are rejected', () => {
    const mutations: Array<{
      label: string;
      mutate: (manifest: MutableManifest) => void;
    }> = [
      {
        label: 'wrong journey',
        mutate: (manifest) => {
          const check = regression(
            manifest,
            'regression_warm_catalog_access_get',
          );
          check.candidate.pointer = '/hardGates/1/candidateAccessGetMean';
        },
      },
      {
        label: 'wrong cold/warm',
        mutate: (manifest) => {
          const check = regression(
            manifest,
            'regression_warm_catalog_access_get',
          );
          check.candidate.pointer = '/r04HardGates/coldTotalSql/afterMean';
        },
      },
      {
        label: 'mean/percentile substitution',
        mutate: (manifest) => {
          const check = regression(manifest, 'warm_catalog_content_ready_p50');
          check.candidate.pointer = `/mainJourneyTotals/${catalog}|warm/after/contentReadyMs/p95`;
        },
      },
      {
        label: 'access GET replaced by data GET',
        mutate: (manifest) => {
          const check = regression(
            manifest,
            'regression_warm_catalog_access_get',
          );
          check.candidate.pointer = `/mainJourneyTotals/${catalog}|warm/after/counts/json_data/mean`;
        },
      },
      {
        label: 'historical wrong condition pointer',
        mutate: (manifest) => {
          const target = historical(manifest, 'cold_catalog_sql');
          target.candidate.pointer = `/mainJourneyTotals/${catalog}|warm/after/sqlCalls/mean`;
        },
      },
    ];
    for (const { label, mutate } of mutations) {
      withSynthetic((dir, _aggregate, baseManifest) => {
        const manifest = cloneManifest(baseManifest);
        mutate(manifest);
        const result = evaluate(manifest, dir);
        expect(result.strictVerdict, label).not.toBe('PASS');
        expect(result.strictPass, label).toBe(false);
      });
    }
  });

  test('5. missing cohort metadata is rejected and never defaulted', () => {
    withSynthetic(
      (dir) => {
        const { identity } = cohortFixture();
        const aggregate = makeAggregate(identity, { dropCohort: true });
        const manifest = makeManifest(aggregate);
        writeArtifacts(dir, aggregate);
        const result = evaluate(manifest, dir);
        expect(result.strictVerdict).not.toBe('PASS');
        expect(result.currentCandidateApplicability.status).not.toBe(
          'APPLICABLE',
        );
        expect(
          result.performanceRegression.metrics.every(
            (metric) => metric.measurementBinding !== 'BOUND',
          ),
        ).toBe(true);
      },
      { dropCohort: true },
    );
  });

  test('6. different baseline and candidate cohorts are rejected', () => {
    withSynthetic((dir, _aggregate, baseManifest) => {
      const manifest = cloneManifest(baseManifest);
      const check = regression(manifest, 'regression_warm_catalog_access_get');
      check.candidate.cohort = 'different-cohort';
      const result = evaluate(manifest, dir);
      expect(result.strictVerdict).not.toBe('PASS');
      expect(
        result.performanceRegression.metrics.find(
          (entry) => entry.id === 'regression_warm_catalog_access_get',
        )!.reasons,
      ).toContain('measurement-cohort-mismatch');
    });
  });

  test('6b. deleting cohortIdentity while keeping metadata.cohort and regenerated checksums is rejected', () => {
    withSynthetic(
      (dir, _aggregate, manifest) => {
        const result = evaluate(manifest, dir);
        expect(result.strictVerdict).not.toBe('PASS');
        const mandatory = result.performanceRegression.metrics.filter(
          (metric) => metric.mandatory,
        );
        expect(mandatory.length).toBe(16);
        expect(
          mandatory.every((metric) => metric.measurementBinding === 'UNBOUND'),
        ).toBe(true);
        expect(mandatory[0]!.reasons).toContain('r04-cohort-cohortIdentity');
      },
      {
        mutateAggregate: (aggregate) => {
          delete aggregate.metadata.cohortIdentity;
        },
      },
    );
  });

  test('6h. R04 aggregate with metadata only (no r04HardGates or cohortIdentity) is rejected', () => {
    withSynthetic(
      (dir, _aggregate, manifest) => {
        const result = evaluate(manifest, dir);
        expect(result.strictVerdict).not.toBe('PASS');
        const mandatory = result.performanceRegression.metrics.filter(
          (metric) => metric.mandatory,
        );
        expect(mandatory.length).toBe(16);
        expect(
          mandatory.some((metric) =>
            metric.reasons.includes('r04-cohort-cohortIdentity'),
          ),
        ).toBe(true);
      },
      {
        mutateAggregate: (aggregate) => {
          delete aggregate['r04HardGates'];
          delete aggregate.metadata.cohortIdentity;
        },
      },
    );
  });
  test('6c. comparable=false with matching cohort text and checksums is rejected', () => {
    withSynthetic(
      (dir, _aggregate, manifest) => {
        const result = evaluate(manifest, dir);
        expect(result.strictVerdict).not.toBe('PASS');
        expect(
          result.performanceRegression.metrics.find(
            (metric) => metric.id === 'regression_warm_catalog_access_get',
          )!.reasons,
        ).toEqual(
          expect.arrayContaining([
            'r04-cohort-comparable',
            'r04-cohort-recompute-mismatch',
          ]),
        );
      },
      {
        mutateAggregate: (aggregate) => {
          const identity = aggregate.metadata.cohortIdentity as {
            comparable: boolean;
          };
          identity.comparable = false;
        },
      },
    );
  });

  test('6d. mutated fixture scale with unchanged IDs is rejected', () => {
    withSynthetic(
      (dir, _aggregate, manifest) => {
        const result = evaluate(manifest, dir);
        expect(result.strictVerdict).not.toBe('PASS');
        expect(
          result.performanceRegression.metrics.find(
            (metric) => metric.id === 'regression_warm_catalog_access_get',
          )!.reasons,
        ).toEqual(
          expect.arrayContaining([
            'r04-cohort-conditions',
            'r04-cohort-cohort.digest',
            'r04-cohort-recompute-mismatch',
          ]),
        );
      },
      {
        mutateAggregate: (aggregate) => {
          const identity = aggregate.metadata.cohortIdentity as {
            before: { conditions: { fixture: Record<string, unknown> } };
          };
          identity.before.conditions.fixture.tables = {
            learning_units: { rows: 99 },
          };
        },
      },
    );
  });

  test('6e. mutated repetitions on both sides with unchanged IDs is rejected', () => {
    withSynthetic(
      (dir, _aggregate, manifest) => {
        const result = evaluate(manifest, dir);
        expect(result.strictVerdict).not.toBe('PASS');
        expect(
          result.performanceRegression.metrics.find(
            (metric) => metric.id === 'regression_warm_catalog_access_get',
          )!.reasons,
        ).toEqual(
          expect.arrayContaining([
            'r04-cohort-cohort.digest',
            'r04-cohort-recompute-mismatch',
          ]),
        );
      },
      {
        mutateAggregate: (aggregate) => {
          const identity = aggregate.metadata.cohortIdentity as {
            before: { conditions: Record<string, unknown> };
            after: { conditions: Record<string, unknown> };
          };
          identity.before.conditions.repetitions = 30;
          identity.after.conditions.repetitions = 30;
        },
      },
    );
  });

  test('6f. mismatched commit metadata is rejected', () => {
    withSynthetic(
      (dir, _aggregate, manifest) => {
        const result = evaluate(manifest, dir);
        expect(result.strictVerdict).not.toBe('PASS');
        expect(
          result.performanceRegression.metrics.find(
            (metric) => metric.id === 'regression_warm_catalog_access_get',
          )!.reasons,
        ).toContain('authoritative-commit-mismatch');
      },
      {
        mutateAggregate: (aggregate) => {
          (aggregate.metadata.after as Record<string, unknown>).commit = SHA_A;
        },
      },
    );
  });

  test('6g. wrong reference role is rejected', () => {
    withSynthetic((dir, _aggregate, baseManifest) => {
      const manifest = cloneManifest(baseManifest);
      const check = regression(manifest, 'regression_warm_catalog_access_get');
      check.baseline.role = 'current-candidate';
      const result = evaluate(manifest, dir);
      expect(result.strictVerdict).not.toBe('PASS');
      expect(
        result.performanceRegression.metrics.find(
          (metric) => metric.id === 'regression_warm_catalog_access_get',
        )!.reasons,
      ).toContain('measurement-role-mismatch');
    });
  });

  test('7. identical conditions with different timestamps and commits share a cohort', () => {
    const base = cohortFixture();
    const variant = cohortFixture({
      beforeRun: {
        commit: 'c'.repeat(40),
        runStartedAt: '2027-01-01T00:00:00.000Z',
        runFinishedAt: '2027-01-01T00:10:00.000Z',
        executionId: 'exec-1',
      },
      afterRun: {
        commit: 'd'.repeat(40),
        runStartedAt: '2027-01-01T01:00:00.000Z',
        runFinishedAt: '2027-01-01T01:10:00.000Z',
        executionId: 'exec-2',
      },
      beforeFixture: { generatedAt: '2027-01-01T00:00:00.000Z' },
      afterFixture: { generatedAt: '2027-01-01T01:00:00.000Z' },
    });
    expect(variant.identity.comparable).toBe(true);
    expect(variant.identity.cohort).toBe(base.identity.cohort);
    expect(variant.identity.before.id).toBe(base.identity.before.id);
    expect(
      validateR04CohortMetadata(
        buildR04AggregateCohortMetadata(variant.identity),
      ),
    ).toEqual({ ok: true, reasons: [] });
  });

  test('8. different fixture scale, journey configuration or measurement protocol is incompatible', () => {
    const variants = [
      {
        label: 'fixture scale',
        overrides: {
          afterFixture: { tables: { learning_units: { rows: 7 } } },
        },
      },
      {
        label: 'journey configuration',
        overrides: {
          afterFixture: {
            publishedScenarios: [{ slug: 'scenario-c', title: 'Scenario C' }],
          },
        },
      },
      {
        label: 'measurement protocol',
        overrides: {
          afterRun: {
            protocol: {
              settleIdleMs: 500,
              settleMaxMs: 1500,
              stepTimeoutMs: 15000,
            },
          },
        },
      },
      {
        label: 'extra cold repetitions',
        overrides: { afterRun: { extraColdRepetitions: 0 } },
      },
    ];
    for (const variant of variants) {
      const fixture = cohortFixture(variant.overrides);
      expect(fixture.identity.comparable, variant.label).toBe(false);
      expect(fixture.identity.cohort, variant.label).toBeNull();
      expect(
        fixture.identity.mismatchReasons.length,
        variant.label,
      ).toBeGreaterThan(0);
      const metadata = buildR04AggregateCohortMetadata(fixture.identity);
      expect(validateR04CohortMetadata(metadata).ok, variant.label).toBe(false);
    }
  });

  test('9. missing required fixture metadata yields explicit missing disposition', () => {
    const fixture = cohortFixture({
      beforeFixture: { tables: undefined },
      afterFixture: { tables: undefined },
    });
    expect(fixture.identity.comparable).toBe(false);
    expect(fixture.identity.cohort).toBeNull();
    expect(fixture.identity.before.missing).toContain('fixture.tables');
    expect(fixture.identity.after.missing).toContain('fixture.tables');
  });

  test('10. missing candidate SHA and candidate SHA mismatch are rejected', () => {
    withSynthetic((dir, _aggregate, baseManifest) => {
      const missing = cloneManifest(baseManifest);
      missing.currentCandidate.sha = null as unknown as string;
      const result = evaluate(missing, dir);
      expect(result.strictVerdict).not.toBe('PASS');
      expect(result.currentCandidateApplicability.status).toBe(
        'REVALIDATION_REQUIRED',
      );
    });
    withSynthetic((dir, _aggregate, baseManifest) => {
      const mismatch = cloneManifest(baseManifest);
      mismatch.currentCandidate.measuredSha = SHA_A;
      const result = evaluate(mismatch, dir);
      expect(result.strictVerdict).not.toBe('PASS');
      expect(result.currentCandidateApplicability.status).toBe(
        'REVALIDATION_REQUIRED',
      );
    });
  });

  test('11. missing required measurements or acceptance IDs fail the contract', () => {
    withSynthetic((dir, _aggregate, baseManifest) => {
      const missingRegression = cloneManifest(baseManifest);
      missingRegression.performanceRegressionChecks =
        missingRegression.performanceRegressionChecks.filter(
          (check) => check.id !== 'warm_catalog_sql_unchanged',
        );
      const result = evaluate(missingRegression, dir);
      expect(result.acceptanceContract.status).toBe('FAIL');
      expect(
        result.acceptanceContract.issues.some(
          (issue) => issue.kind === 'contract-required-regression-missing',
        ),
      ).toBe(true);
      expect(result.strictVerdict).not.toBe('PASS');
    });
    withSynthetic((dir, _aggregate, baseManifest) => {
      const missingTarget = cloneManifest(baseManifest);
      missingTarget.historicalTargets = missingTarget.historicalTargets.filter(
        (target) => target.id !== 'warm_practice_sql',
      );
      const result = evaluate(missingTarget, dir);
      expect(result.acceptanceContract.status).toBe('FAIL');
      expect(
        result.acceptanceContract.issues.some(
          (issue) => issue.kind === 'contract-required-target-missing',
        ),
      ).toBe(true);
      expect(result.strictVerdict).not.toBe('PASS');
    });
  });

  test('12. invalid artifact checksum fails integrity', () => {
    withSynthetic((dir, _aggregate, baseManifest) => {
      writeFileSync(
        path.join(dir, 'checksums.txt'),
        `${'0'.repeat(64)}  aggregate.json\n`,
        'utf8',
      );
      const result = evaluate(baseManifest, dir);
      expect(result.evidenceIntegrity.status).toBe('FAIL');
      expect(result.strictVerdict).not.toBe('PASS');
      expect(
        result.evidenceIntegrity.issues.some(
          (issue) => issue.kind === 'artifact-checksum',
        ),
      ).toBe(true);
    });
  });

  test('13. invalid contract version and malformed measurement values are rejected', () => {
    withSynthetic((dir, _aggregate, baseManifest) => {
      const invalidVersion = cloneManifest(baseManifest);
      invalidVersion.acceptanceContractVersion = 'unknown-v99';
      const result = evaluate(invalidVersion, dir);
      expect(result.acceptanceContract.status).toBe('FAIL');
      expect(
        result.acceptanceContract.issues.some(
          (issue) => issue.kind === 'contract-version-unsupported',
        ),
      ).toBe(true);
      expect(result.strictVerdict).not.toBe('PASS');
    });
    withSynthetic((dir, aggregate, baseManifest) => {
      const malformed = structuredClone(aggregate);
      malformed.r04HardGates.coldTotalSql.afterMean =
        'forty' as unknown as number;
      writeArtifacts(dir, malformed);
      const result = evaluate(baseManifest, dir);
      expect(result.strictVerdict).not.toBe('PASS');
      const metric = result.historicalOptimization.metrics.find(
        (entry) => entry.id === 'cold_catalog_sql',
      )!;
      expect(metric.reasons).toContain('invalid-numeric-value');
      expect(
        result.historicalOptimization.metrics.some(
          (entry) =>
            entry.id === 'cold_catalog_sql' && entry.verdict !== 'PASS',
        ),
      ).toBe(true);
    });
  });

  test('14. missing provenance and missing historical provenance are rejected', () => {
    withSynthetic((dir, _aggregate, baseManifest) => {
      const missingProvenance = cloneManifest(baseManifest);
      missingProvenance.provenance = {
        generatedAt: '2026-12-22T00:00:00.000Z',
      };
      const result = evaluate(missingProvenance, dir);
      expect(result.strictVerdict).not.toBe('PASS');
      expect(result.currentCandidateApplicability.status).toBe(
        'REVALIDATION_REQUIRED',
      );
    });
    withSynthetic((dir, _aggregate, baseManifest) => {
      const manifest = cloneManifest(baseManifest);
      const target = historical(manifest, 'warm_catalog_sql');
      target.comparability = 'PARTIALLY_COMPARABLE';
      target.originalVerdict = 'PASS';
      target.ownerDisposition = {
        outcome: 'ACCEPTED',
        decision: HISTORICAL_OWNER_DISPOSITION_DECISION,
        evidence: 'FH-07–FH-12 D01 test',
      };
      target.thresholdSource = '';
      const result = evaluate(manifest, dir);
      expect(result.strictVerdict).not.toBe('PASS');
      expect(
        result.historicalOptimization.metrics.find(
          (entry) => entry.id === 'warm_catalog_sql',
        )!.reasons,
      ).toContain('owner-disposition-inapplicable');
    });
  });

  test('15. preserved historical-only FAIL remains visible and non-blocking', () => {
    withSynthetic((dir, _aggregate, baseManifest) => {
      const manifest = cloneManifest(baseManifest);
      const scope = historical(manifest, 'warm_catalog_access_get').scope;
      manifest.historicalTargets.push({
        id: 'fix_warm_catalog_access_get',
        classification: 'HISTORICAL_ONLY',
        thresholdMinReduction: 0.9,
        thresholdSource: 'historical threshold',
        phase: 'FIX',
        origin: 'repeated_fix',
        comparability: 'PARTIALLY_COMPARABLE',
        originalVerdict: 'FAIL',
        scope,
        baseline: {
          sha: SHA_A,
          evidencePath: 'aggregate.json',
          pointer: journeyTotalPointer(scope, 'baseline'),
          scope,
        },
        candidate: {
          sha: SHA_B,
          evidencePath: 'aggregate.json',
          pointer: journeyTotalPointer(scope, 'candidate'),
          scope,
        },
      });
      const result = evaluate(manifest, dir);
      const fix = result.historicalOptimization.metrics.find(
        (entry) => entry.id === 'fix_warm_catalog_access_get',
      )!;
      expect(fix.verdict).toBe('FAIL');
      expect(fix.originalVerdict).toBe('FAIL');
      expect(fix.blocking).toBe(false);
      expect(result.historicalOptimization.counts.historicalFail).toBe(1);
      expect(result.strictVerdict).toBe('PASS');
    });
  });

  test('16. D01 owner disposition applies only to valid PARTIALLY_COMPARABLE historical PASS', () => {
    withSynthetic((dir, _aggregate, baseManifest) => {
      const manifest = cloneManifest(baseManifest);
      for (const target of manifest.historicalTargets) {
        target.comparability = 'PARTIALLY_COMPARABLE';
        target.originalVerdict = 'PASS';
        target.ownerDisposition = {
          outcome: 'ACCEPTED',
          decision: HISTORICAL_OWNER_DISPOSITION_DECISION,
          evidence: 'FH-07–FH-12 D01 owner decision',
        };
      }
      const accepted = evaluate(manifest, dir);
      expect(accepted.historicalOptimization.status).toBe('PASS');
      expect(accepted.historicalOptimization.counts.requiredPass).toBe(5);
      expect(accepted.historicalOptimization.counts.strictPassEligible).toBe(5);
      expect(accepted.strictVerdict).toBe('PASS');
      for (const target of accepted.historicalOptimization.metrics) {
        expect(target.comparability).toBe('PARTIALLY_COMPARABLE');
        expect(target.ownerDispositionApplied).toBe(true);
      }
    });
    withSynthetic((dir, _aggregate, baseManifest) => {
      const manifest = cloneManifest(baseManifest);
      for (const target of manifest.historicalTargets) {
        target.comparability = 'PARTIALLY_COMPARABLE';
        target.originalVerdict = 'PASS';
      }
      const withoutDisposition = evaluate(manifest, dir);
      expect(withoutDisposition.historicalOptimization.status).toBe(
        'UNRESOLVED',
      );
      expect(withoutDisposition.strictVerdict).not.toBe('PASS');
    });
    withSynthetic((dir, _aggregate, baseManifest) => {
      const invalid = cloneManifest(baseManifest);
      const target = historical(invalid, 'warm_catalog_sql');
      target.comparability = 'PARTIALLY_COMPARABLE';
      target.originalVerdict = 'PASS';
      target.ownerDisposition = {
        outcome: 'ACCEPTED',
        decision: 'wrong-decision',
        evidence: 'invalid',
      };
      const result = evaluate(invalid, dir);
      expect(result.strictVerdict).not.toBe('PASS');
      expect(
        result.historicalOptimization.metrics.find(
          (entry) => entry.id === 'warm_catalog_sql',
        )!.reasons,
      ).toContain('owner-disposition-invalid');
    });
    withSynthetic((dir, _aggregate, baseManifest) => {
      const notComparable = cloneManifest(baseManifest);
      const target = historical(notComparable, 'cold_catalog_sql');
      target.comparability = 'NOT_COMPARABLE';
      target.originalVerdict = 'PASS';
      target.ownerDisposition = {
        outcome: 'ACCEPTED',
        decision: HISTORICAL_OWNER_DISPOSITION_DECISION,
        evidence: 'should not waive',
      };
      const result = evaluate(notComparable, dir);
      expect(result.strictVerdict).not.toBe('PASS');
      expect(
        result.historicalOptimization.metrics.find(
          (entry) => entry.id === 'cold_catalog_sql',
        )!.reasons,
      ).toContain('owner-disposition-inapplicable');
    });
  });

  test('17. valid historical achievement with current evidence absent remains non-PASS', () => {
    withSynthetic((dir, _aggregate, baseManifest) => {
      const manifest = cloneManifest(baseManifest);
      for (const target of manifest.historicalTargets) {
        target.comparability = 'PARTIALLY_COMPARABLE';
        target.originalVerdict = 'PASS';
        target.ownerDisposition = {
          outcome: 'ACCEPTED',
          decision: HISTORICAL_OWNER_DISPOSITION_DECISION,
          evidence: 'FH-07–FH-12 D01 owner decision',
        };
      }
      manifest.currentCandidate.measured = false;
      const result = evaluate(manifest, dir);
      expect(result.historicalOptimization.status).toBe('PASS');
      expect(result.currentCandidateApplicability.status).toBe(
        'REVALIDATION_REQUIRED',
      );
      expect(result.currentCandidateApplicability.reasons).toEqual(
        expect.arrayContaining(['current candidate has not been measured']),
      );
      expect(result.strictVerdict).not.toBe('PASS');
      expect(result.strictPass).toBe(false);
    });
  });
});
