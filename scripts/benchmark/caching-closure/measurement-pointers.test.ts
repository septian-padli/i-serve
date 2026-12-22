import { describe, expect, test } from 'bun:test';
import {
  deriveTrustedMetricPointer,
  metricPointerFamily,
  validateMetricPointer,
  type TrustedMetricPointerResult,
} from './measurement-pointers';

const journey = 'student_catalog_flow';
const warmKey = `${journey}|warm`;

const hardGate = (overrides: Record<string, unknown> = {}) => ({
  journey,
  condition: 'warm',
  baselineAccessGetMean: 5,
  candidateAccessGetMean: 2,
  baselineAccessGetCount: 0,
  baselineSqlCallsMean: 6,
  candidateSqlCallsMean: 3,
  ...overrides,
});

const mainJourneyTotals = {
  [warmKey]: {
    before: {
      counts: { json_access: { mean: 4 } },
      sqlCalls: { mean: 7 },
      contentReadyMs: { p50: 120, p95: 340 },
    },
    after: {
      counts: { json_access: { mean: 2 } },
      sqlCalls: { mean: 3 },
      contentReadyMs: { p50: 80, p95: 210 },
    },
  },
};

const r04Artifact = {
  r04HardGates: { coldTotalSql: { beforeMean: 11, afterMean: 9 } },
  mainJourneyTotals,
  hardGates: [hardGate(), hardGate({ journey: 'other_flow' })],
};

const r02Artifact = {
  r02HardGates: {
    coldTotalSql: { beforeMean: 11, afterMean: 9, beforeCount: 0 },
  },
  hardGates: [hardGate()],
  mainJourneyTotals,
};

const r011Artifact = {
  hardGates: [hardGate()],
  mainJourneyTotals,
};

type Scope = Record<string, unknown>;

const meanScope = (
  condition: 'cold' | 'warm',
  step: string,
  metric: string,
): Scope => ({ journey, condition, step, metric, aggregation: 'mean' });

const coldSqlScope = meanScope('cold', 'catalog', 'sqlCalls');
const jsonAccessScope = meanScope('warm', 'journey_total', 'json_access');
const sqlCallsWarmScope = meanScope('warm', 'journey_total', 'sqlCalls');
const percentileScope = (
  percentile: 'p50' | 'p95',
  targetJourney = journey,
): Scope => ({
  journey: targetJourney,
  condition: 'warm',
  step: 'journey_total',
  metric: 'contentReadyMs',
  percentile,
});

const expectedPointers = (result: TrustedMetricPointerResult): string[] => {
  if (!result.ok) throw new Error(`expected ok, got ${result.reason}`);
  return result.expectedPointers;
};

describe('deriveTrustedMetricPointer', () => {
  test('cold sqlCalls mean derives r02 before/after pointers by role', () => {
    expect(
      deriveTrustedMetricPointer({
        scope: coldSqlScope,
        role: 'baseline',
        artifact: r02Artifact,
      }),
    ).toEqual({
      ok: true,
      layout: 'r02-aggregate-v1',
      expectedPointers: ['/r02HardGates/coldTotalSql/beforeMean'],
    });
    expect(
      deriveTrustedMetricPointer({
        scope: coldSqlScope,
        role: 'candidate',
        artifact: r02Artifact,
      }),
    ).toEqual({
      ok: true,
      layout: 'r02-aggregate-v1',
      expectedPointers: ['/r02HardGates/coldTotalSql/afterMean'],
    });
  });

  test('cold sqlCalls mean derives r04 before/after pointers by role', () => {
    expect(
      deriveTrustedMetricPointer({
        scope: coldSqlScope,
        role: 'baseline',
        artifact: r04Artifact,
      }),
    ).toEqual({
      ok: true,
      layout: 'r04-aggregate-v1',
      expectedPointers: ['/r04HardGates/coldTotalSql/beforeMean'],
    });
    expect(
      deriveTrustedMetricPointer({
        scope: coldSqlScope,
        role: 'candidate',
        artifact: r04Artifact,
      }),
    ).toEqual({
      ok: true,
      layout: 'r04-aggregate-v1',
      expectedPointers: ['/r04HardGates/coldTotalSql/afterMean'],
    });
  });

  test('cold sqlCalls mean is unsupported on r01.1 layout', () => {
    expect(
      deriveTrustedMetricPointer({
        scope: coldSqlScope,
        role: 'baseline',
        artifact: r011Artifact,
      }),
    ).toEqual({ ok: false, reason: 'unsupported-metric' });
  });

  test('warm json_access mean derives hardGate pointers by role', () => {
    expect(
      expectedPointers(
        deriveTrustedMetricPointer({
          scope: jsonAccessScope,
          role: 'baseline',
          artifact: r02Artifact,
        }),
      ),
    ).toEqual(['/hardGates/0/baselineAccessGetMean']);
    expect(
      expectedPointers(
        deriveTrustedMetricPointer({
          scope: jsonAccessScope,
          role: 'candidate',
          artifact: r02Artifact,
        }),
      ),
    ).toEqual(['/hardGates/0/candidateAccessGetMean']);
  });

  test('warm json_access on r04 also allows mainJourneyTotals counts pointer', () => {
    expect(
      deriveTrustedMetricPointer({
        scope: jsonAccessScope,
        role: 'baseline',
        artifact: r04Artifact,
      }),
    ).toEqual({
      ok: true,
      layout: 'r04-aggregate-v1',
      expectedPointers: [
        '/hardGates/0/baselineAccessGetMean',
        `/mainJourneyTotals/${journey}|warm/before/counts/json_access/mean`,
      ],
    });
  });

  test('warm sqlCalls mean derives hardGate and r04 totals pointers', () => {
    expect(
      expectedPointers(
        deriveTrustedMetricPointer({
          scope: sqlCallsWarmScope,
          role: 'candidate',
          artifact: r04Artifact,
        }),
      ),
    ).toEqual([
      '/hardGates/0/candidateSqlCallsMean',
      `/mainJourneyTotals/${journey}|warm/after/sqlCalls/mean`,
    ]);
    expect(
      expectedPointers(
        deriveTrustedMetricPointer({
          scope: sqlCallsWarmScope,
          role: 'baseline',
          artifact: r02Artifact,
        }),
      ),
    ).toEqual(['/hardGates/0/baselineSqlCallsMean']);
  });

  test('contentReadyMs percentiles derive totals pointers by role', () => {
    expect(
      expectedPointers(
        deriveTrustedMetricPointer({
          scope: percentileScope('p50'),
          role: 'baseline',
          artifact: r04Artifact,
        }),
      ),
    ).toEqual([`/mainJourneyTotals/${journey}|warm/before/contentReadyMs/p50`]);
    expect(
      expectedPointers(
        deriveTrustedMetricPointer({
          scope: percentileScope('p95'),
          role: 'candidate',
          artifact: r04Artifact,
        }),
      ),
    ).toEqual([`/mainJourneyTotals/${journey}|warm/after/contentReadyMs/p95`]);
  });

  test('escapes JSON pointer tokens in journey segments', () => {
    const tricky = 'student~/catalog';
    expect(
      expectedPointers(
        deriveTrustedMetricPointer({
          scope: { ...jsonAccessScope, journey: tricky },
          role: 'baseline',
          artifact: {
            ...r04Artifact,
            hardGates: [hardGate({ journey: tricky })],
          },
        }),
      ),
    ).toEqual([
      '/hardGates/0/baselineAccessGetMean',
      '/mainJourneyTotals/student~0~1catalog|warm/before/counts/json_access/mean',
    ]);
  });
});

describe('validateMetricPointer', () => {
  test('accepts every derived pointer for the trusted role', () => {
    expect(
      validateMetricPointer({
        scope: jsonAccessScope,
        role: 'baseline',
        pointer: '/hardGates/0/baselineAccessGetMean',
        artifact: r04Artifact,
      }),
    ).toEqual({
      ok: true,
      layout: 'r04-aggregate-v1',
      reason: null,
      expectedPointers: [
        '/hardGates/0/baselineAccessGetMean',
        `/mainJourneyTotals/${journey}|warm/before/counts/json_access/mean`,
      ],
    });
    expect(
      validateMetricPointer({
        scope: percentileScope('p95'),
        role: 'candidate',
        pointer: `/mainJourneyTotals/${journey}|warm/after/contentReadyMs/p95`,
        artifact: r04Artifact,
      }).ok,
    ).toBe(true);
  });

  test('rejects baseline/candidate pointer swaps', () => {
    expect(
      validateMetricPointer({
        scope: jsonAccessScope,
        role: 'baseline',
        pointer: '/hardGates/0/candidateAccessGetMean',
        artifact: r02Artifact,
      }),
    ).toMatchObject({ ok: false, reason: 'metric-pointer-untrusted' });
    expect(
      validateMetricPointer({
        scope: jsonAccessScope,
        role: 'candidate',
        pointer: '/hardGates/0/baselineAccessGetMean',
        artifact: r02Artifact,
      }),
    ).toMatchObject({ ok: false, reason: 'metric-pointer-untrusted' });
    expect(
      validateMetricPointer({
        scope: coldSqlScope,
        role: 'baseline',
        pointer: '/r02HardGates/coldTotalSql/afterMean',
        artifact: r02Artifact,
      }),
    ).toMatchObject({ ok: false, reason: 'metric-pointer-untrusted' });
  });

  test('rejects a pointer for a different journey', () => {
    expect(
      validateMetricPointer({
        scope: { ...jsonAccessScope, journey: 'unknown_flow' },
        role: 'baseline',
        pointer: '/hardGates/0/baselineAccessGetMean',
        artifact: r02Artifact,
      }),
    ).toEqual({
      ok: false,
      layout: null,
      reason: 'missing-hard-gate-entry',
      expectedPointers: [],
    });
  });

  test('rejects a different journey for cold catalog SQL', () => {
    expect(
      validateMetricPointer({
        scope: { ...coldSqlScope, journey: 'other_flow' },
        role: 'baseline',
        pointer: '/r02HardGates/coldTotalSql/beforeMean',
        artifact: r02Artifact,
      }),
    ).toEqual({
      ok: false,
      layout: null,
      reason: 'unsupported-metric',
      expectedPointers: [],
    });
  });

  test('rejects cold/warm condition mismatches', () => {
    expect(
      validateMetricPointer({
        scope: { ...jsonAccessScope, condition: 'cold' },
        role: 'baseline',
        pointer: '/hardGates/0/baselineAccessGetMean',
        artifact: r02Artifact,
      }),
    ).toMatchObject({ ok: false, reason: 'unsupported-metric' });
    expect(
      validateMetricPointer({
        scope: { ...coldSqlScope, condition: 'warm' },
        role: 'baseline',
        pointer: '/r02HardGates/coldTotalSql/beforeMean',
        artifact: r02Artifact,
      }),
    ).toMatchObject({ ok: false, reason: 'unsupported-metric' });
  });

  test('rejects mean/percentile substitutions', () => {
    expect(
      validateMetricPointer({
        scope: {
          journey,
          condition: 'warm',
          step: 'journey_total',
          metric: 'json_access',
          percentile: 'p50',
        },
        role: 'baseline',
        pointer: '/hardGates/0/baselineAccessGetMean',
        artifact: r02Artifact,
      }),
    ).toMatchObject({ ok: false, reason: 'unsupported-metric' });
    expect(
      validateMetricPointer({
        scope: {
          ...percentileScope('p50'),
          percentile: undefined,
          aggregation: 'mean',
        },
        role: 'baseline',
        pointer: `/mainJourneyTotals/${journey}|warm/before/contentReadyMs/p50`,
        artifact: r02Artifact,
      }),
    ).toMatchObject({ ok: false, reason: 'unsupported-metric' });
    expect(
      validateMetricPointer({
        scope: percentileScope('p95'),
        role: 'baseline',
        pointer: `/mainJourneyTotals/${journey}|warm/before/contentReadyMs/p50`,
        artifact: r04Artifact,
      }),
    ).toMatchObject({ ok: false, reason: 'metric-pointer-untrusted' });
  });

  test('rejects access GET, data GET and fs json_data paths', () => {
    for (const pointer of [
      '/hardGates/0/baselineDataGetMean',
      '/hardGates/0/candidateDataGetMean',
      '/fs/json_data',
      `/fs/json_data/${journey}`,
    ]) {
      expect(
        validateMetricPointer({
          scope: jsonAccessScope,
          role: 'baseline',
          pointer,
          artifact: r02Artifact,
        }),
      ).toMatchObject({ ok: false, reason: 'metric-pointer-untrusted' });
    }
  });

  test('rejects unrelated existing fields even when zero', () => {
    expect(
      validateMetricPointer({
        scope: jsonAccessScope,
        role: 'baseline',
        pointer: '/hardGates/0/baselineAccessGetCount',
        artifact: r02Artifact,
      }),
    ).toMatchObject({ ok: false, reason: 'metric-pointer-untrusted' });
    expect(
      validateMetricPointer({
        scope: coldSqlScope,
        role: 'baseline',
        pointer: '/r02HardGates/coldTotalSql/beforeCount',
        artifact: r02Artifact,
      }),
    ).toMatchObject({ ok: false, reason: 'metric-pointer-untrusted' });
  });

  test('rejects malformed pointers', () => {
    for (const pointer of [
      '',
      'hardGates/0/baselineAccessGetMean',
      '/hardGates/0//baselineAccessGetMean',
      '/hardGates/0/baselineAccessGetMean/',
    ]) {
      expect(
        validateMetricPointer({
          scope: jsonAccessScope,
          role: 'baseline',
          pointer,
          artifact: r02Artifact,
        }),
      ).toEqual({
        ok: false,
        layout: 'r02-aggregate-v1',
        reason: 'metric-pointer-untrusted',
        expectedPointers: ['/hardGates/0/baselineAccessGetMean'],
      });
    }
  });

  test('rejects artifacts with an unsupported layout', () => {
    for (const artifact of [{}, { hardGates: [] }, { mainJourneyTotals }]) {
      expect(
        validateMetricPointer({
          scope: jsonAccessScope,
          role: 'baseline',
          pointer: '/hardGates/0/baselineAccessGetMean',
          artifact,
        }),
      ).toEqual({
        ok: false,
        layout: null,
        reason: 'unsupported-layout',
        expectedPointers: [],
      });
    }
  });

  test('reports missing hardGate entries', () => {
    expect(
      validateMetricPointer({
        scope: jsonAccessScope,
        role: 'baseline',
        pointer: '/hardGates/0/baselineAccessGetMean',
        artifact: { ...r02Artifact, hardGates: undefined },
      }),
    ).toMatchObject({ ok: false, reason: 'unsupported-metric' });
    expect(
      validateMetricPointer({
        scope: jsonAccessScope,
        role: 'baseline',
        pointer: '/hardGates/0/baselineAccessGetMean',
        artifact: {
          ...r02Artifact,
          hardGates: [hardGate({ journey: 'other_flow' })],
        },
      }),
    ).toMatchObject({ ok: false, reason: 'missing-hard-gate-entry' });
  });

  test('reports ambiguous duplicate hardGate entries', () => {
    expect(
      validateMetricPointer({
        scope: jsonAccessScope,
        role: 'baseline',
        pointer: '/hardGates/0/baselineAccessGetMean',
        artifact: { ...r02Artifact, hardGates: [hardGate(), hardGate()] },
      }),
    ).toEqual({
      ok: false,
      layout: null,
      reason: 'ambiguous-hard-gate-entry',
      expectedPointers: [],
    });
  });

  test('normalizes baseline and candidate pointers into the same source family', () => {
    expect(
      metricPointerFamily('/hardGates/0/baselineAccessGetMean', 'baseline'),
    ).toBe(
      metricPointerFamily('/hardGates/0/candidateAccessGetMean', 'candidate'),
    );
    expect(
      metricPointerFamily(
        `/mainJourneyTotals/${journey}|warm/before/counts/json_access/mean`,
        'baseline',
      ),
    ).toBe(
      metricPointerFamily(
        `/mainJourneyTotals/${journey}|warm/after/counts/json_access/mean`,
        'candidate',
      ),
    );
    expect(
      metricPointerFamily('/r04HardGates/coldTotalSql/beforeMean', 'baseline'),
    ).toBe(
      metricPointerFamily('/r04HardGates/coldTotalSql/afterMean', 'candidate'),
    );
  });

  test('keeps hard-gate and journey-total pointer families distinct', () => {
    expect(
      metricPointerFamily('/hardGates/0/baselineAccessGetMean', 'baseline'),
    ).not.toBe(
      metricPointerFamily(
        `/mainJourneyTotals/${journey}|warm/after/counts/json_access/mean`,
        'candidate',
      ),
    );
  });
});
