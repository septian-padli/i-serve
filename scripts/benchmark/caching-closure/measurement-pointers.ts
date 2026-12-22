export type TrustedPointerRole = 'baseline' | 'candidate';

export type TrustedMetricPointerResult =
  | { ok: true; layout: string; expectedPointers: string[] }
  | { ok: false; reason: string };

export interface MetricPointerValidation {
  ok: boolean;
  layout: string | null;
  reason: string | null;
  expectedPointers: string[];
}

type Layout = 'r04-aggregate-v1' | 'r02-aggregate-v1' | 'r01.1-aggregate-v1';

type HardGateLookup =
  { index: number; reason: null } | { index: null; reason: string };

interface TrustedScope {
  journey: string;
  condition: 'cold' | 'warm';
  step: string;
  metric: string;
  aggregation: 'mean' | null;
  percentile: 'p50' | 'p95' | null;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const pointer = (...segments: Array<string | number>): string =>
  '/' +
  segments
    .map((s) => String(s).replace(/~/g, '~0').replace(/\//g, '~1'))
    .join('/');

function detectArtifactLayout(
  artifact: Record<string, unknown>,
): Layout | null {
  const mainJourneyTotals = isRecord(artifact.mainJourneyTotals);
  if (isRecord(artifact.r04HardGates) && mainJourneyTotals) {
    return 'r04-aggregate-v1';
  }
  if (isRecord(artifact.r02HardGates)) return 'r02-aggregate-v1';
  if (
    Array.isArray(artifact.hardGates) &&
    mainJourneyTotals &&
    !isRecord(artifact.r04HardGates) &&
    !isRecord(artifact.r02HardGates)
  ) {
    return 'r01.1-aggregate-v1';
  }
  return null;
}

function readScope(scope: unknown): TrustedScope | null {
  if (!isRecord(scope)) return null;
  const { journey, condition, step, metric, aggregation, percentile } = scope;
  if (typeof journey !== 'string' || journey === '') return null;
  if (condition !== 'cold' && condition !== 'warm') return null;
  if (typeof step !== 'string' || step === '') return null;
  if (typeof metric !== 'string' || metric === '') return null;
  if (aggregation !== undefined && aggregation !== 'mean') return null;
  if (
    percentile !== undefined &&
    percentile !== 'p50' &&
    percentile !== 'p95'
  ) {
    return null;
  }
  if (aggregation === 'mean' && percentile !== undefined) return null;
  return {
    journey,
    condition,
    step,
    metric,
    aggregation: aggregation === 'mean' ? 'mean' : null,
    percentile:
      percentile === 'p50' || percentile === 'p95' ? percentile : null,
  };
}

function findHardGate(
  artifact: Record<string, unknown>,
  scope: TrustedScope,
): HardGateLookup {
  const hardGates = artifact.hardGates;
  if (!Array.isArray(hardGates)) {
    return { index: null, reason: 'unsupported-metric' };
  }
  const matches: number[] = [];
  hardGates.forEach((entry, index) => {
    if (
      isRecord(entry) &&
      entry.journey === scope.journey &&
      entry.condition === 'warm'
    ) {
      matches.push(index);
    }
  });
  if (matches.length === 0) {
    return { index: null, reason: 'missing-hard-gate-entry' };
  }
  if (matches.length > 1) {
    return { index: null, reason: 'ambiguous-hard-gate-entry' };
  }
  return { index: matches[0], reason: null };
}

interface Derivation {
  ok: boolean;
  reason: string | null;
  expectedPointers: string[];
}

function deriveExpectedPointers(
  layout: Layout,
  artifact: Record<string, unknown>,
  scope: TrustedScope,
  role: TrustedPointerRole,
): Derivation {
  const fail = (reason: string): Derivation => ({
    ok: false,
    reason,
    expectedPointers: [],
  });
  const baseline = role === 'baseline';

  if (
    scope.condition === 'cold' &&
    scope.step === 'catalog' &&
    scope.metric === 'sqlCalls' &&
    scope.aggregation === 'mean'
  ) {
    if (scope.journey !== 'student_catalog_flow') {
      return fail('unsupported-metric');
    }
    if (layout === 'r01.1-aggregate-v1') return fail('unsupported-metric');
    const gate =
      layout === 'r04-aggregate-v1' ? 'r04HardGates' : 'r02HardGates';
    return {
      ok: true,
      reason: null,
      expectedPointers: [
        pointer(gate, 'coldTotalSql', baseline ? 'beforeMean' : 'afterMean'),
      ],
    };
  }

  if (
    scope.condition === 'warm' &&
    scope.step === 'journey_total' &&
    scope.aggregation === 'mean' &&
    (scope.metric === 'json_access' || scope.metric === 'sqlCalls')
  ) {
    const lookup = findHardGate(artifact, scope);
    if (lookup.reason !== null) return fail(lookup.reason);
    const index = lookup.index;
    const expectedPointers = [
      scope.metric === 'json_access'
        ? pointer(
            'hardGates',
            index,
            baseline ? 'baselineAccessGetMean' : 'candidateAccessGetMean',
          )
        : pointer(
            'hardGates',
            index,
            baseline ? 'baselineSqlCallsMean' : 'candidateSqlCallsMean',
          ),
    ];
    if (layout === 'r04-aggregate-v1' && isRecord(artifact.mainJourneyTotals)) {
      const side = baseline ? 'before' : 'after';
      expectedPointers.push(
        scope.metric === 'json_access'
          ? pointer(
              'mainJourneyTotals',
              `${scope.journey}|warm`,
              side,
              'counts',
              'json_access',
              'mean',
            )
          : pointer(
              'mainJourneyTotals',
              `${scope.journey}|warm`,
              side,
              'sqlCalls',
              'mean',
            ),
      );
    }
    return { ok: true, reason: null, expectedPointers };
  }

  if (
    scope.condition === 'warm' &&
    scope.step === 'journey_total' &&
    scope.metric === 'contentReadyMs' &&
    scope.percentile !== null &&
    isRecord(artifact.mainJourneyTotals)
  ) {
    return {
      ok: true,
      reason: null,
      expectedPointers: [
        pointer(
          'mainJourneyTotals',
          `${scope.journey}|warm`,
          baseline ? 'before' : 'after',
          'contentReadyMs',
          scope.percentile,
        ),
      ],
    };
  }

  return fail('unsupported-metric');
}

export function deriveTrustedMetricPointer(input: {
  scope: unknown;
  role: TrustedPointerRole;
  artifact: unknown;
}): TrustedMetricPointerResult {
  if (!isRecord(input.artifact)) {
    return { ok: false, reason: 'unsupported-layout' };
  }
  const artifact = input.artifact;
  const layout = detectArtifactLayout(artifact);
  if (layout === null) return { ok: false, reason: 'unsupported-layout' };
  const scope = readScope(input.scope);
  const derivation =
    scope === null
      ? { ok: false, reason: 'unsupported-metric', expectedPointers: [] }
      : deriveExpectedPointers(layout, artifact, scope, input.role);
  if (!derivation.ok || derivation.reason !== null) {
    return { ok: false, reason: derivation.reason ?? 'unsupported-metric' };
  }
  return {
    ok: true,
    layout,
    expectedPointers: derivation.expectedPointers,
  };
}

/**
 * Normalizes role-specific path segments so a baseline pointer and a candidate
 * pointer can be compared for membership in the same metric source family.
 * A journey-total pointer must never be mixed with a whole-gate pointer.
 */
export function metricPointerFamily(
  pointer: string,
  role: TrustedPointerRole,
): string {
  const sideSegment = role === 'baseline' ? 'before' : 'after';
  const meanSegment = role === 'baseline' ? 'beforeMean' : 'afterMean';
  const rolePrefix = role === 'baseline' ? 'baseline' : 'candidate';
  return pointer
    .split('/')
    .map((token) => {
      if (token === sideSegment) return 'side';
      if (token === meanSegment) return 'sideMean';
      if (token.startsWith(rolePrefix) && token.length > rolePrefix.length) {
        return `side${token.slice(rolePrefix.length)}`;
      }
      return token;
    })
    .join('/');
}
export function validateMetricPointer(input: {
  scope: unknown;
  role: TrustedPointerRole;
  pointer: string;
  artifact: unknown;
}): MetricPointerValidation {
  const derived = deriveTrustedMetricPointer(input);
  if (!derived.ok) {
    return {
      ok: false,
      layout: null,
      reason: derived.reason,
      expectedPointers: [],
    };
  }
  const ok = derived.expectedPointers.includes(input.pointer);
  return {
    ok,
    layout: derived.layout,
    reason: ok ? null : 'metric-pointer-untrusted',
    expectedPointers: derived.expectedPointers,
  };
}
