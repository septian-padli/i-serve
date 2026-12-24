export type SupplementaryStatus = 'PASS' | 'FAIL' | 'NOT_APPLICABLE';

export interface SupplementaryCheck {
  id: string;
  status: 'PASS' | 'FAIL';
  detail: string;
}

export interface SupplementaryPerformanceResult {
  status: SupplementaryStatus;
  checks: SupplementaryCheck[];
  issues: string[];
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const finiteNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

/**
 * Additive individual checks for aggregate-only R04 hard gates that the frozen
 * `fh06.1-v1` contract does not encode separately. Existing contract checks
 * stay unchanged; this gate only applies when the bound aggregate exposes the
 * `r04HardGates` object. Malformed or incomplete gate data fails closed.
 */
export function evaluateSupplementaryHardGates(
  artifact: unknown,
): SupplementaryPerformanceResult {
  if (!isRecord(artifact) || !Object.hasOwn(artifact, 'r04HardGates')) {
    return { status: 'NOT_APPLICABLE', checks: [], issues: [] };
  }
  if (!isRecord(artifact.r04HardGates)) {
    return {
      status: 'FAIL',
      checks: [
        {
          id: 'supplementary_r04_hard_gates_shape',
          status: 'FAIL',
          detail: 'r04HardGates must be an object',
        },
      ],
      issues: ['r04HardGates must be an object'],
    };
  }
  const gates = artifact.r04HardGates;
  const checks: SupplementaryCheck[] = [];
  const issues: string[] = [];

  const warmFresh = gates.warmFreshDataGet;
  if (!isRecord(warmFresh)) {
    issues.push('r04HardGates.warmFreshDataGet missing');
    checks.push({
      id: 'supplementary_warm_fresh_data_get',
      status: 'FAIL',
      detail: 'missing metric',
    });
  } else {
    const afterMean = warmFresh.afterMean;
    const afterMax = warmFresh.afterMax;
    const afterFailed = warmFresh.afterFailed;
    const pass =
      finiteNumber(afterMean) &&
      afterMean === 0 &&
      finiteNumber(afterMax) &&
      afterMax === 0 &&
      finiteNumber(afterFailed) &&
      afterFailed === 0;
    const detail = pass
      ? `afterMean=${afterMean}, afterMax=${afterMax}, afterFailed=${afterFailed}`
      : `expected zero fresh data GETs (mean=${String(afterMean)}, max=${String(afterMax)}, failed=${String(afterFailed)})`;
    if (!pass) issues.push(detail);
    checks.push({
      id: 'supplementary_warm_fresh_data_get',
      status: pass ? 'PASS' : 'FAIL',
      detail,
    });
  }

  const coldData = gates.coldDataGet;
  if (!isRecord(coldData)) {
    issues.push('r04HardGates.coldDataGet missing');
    checks.push({
      id: 'supplementary_cold_data_get',
      status: 'FAIL',
      detail: 'missing metric',
    });
  } else {
    const afterMean = coldData.afterMean;
    const afterMax = coldData.afterMax;
    const cohort50AfterMax = coldData.cohort50AfterMax;
    const afterFailed = coldData.afterFailed;
    const pass =
      finiteNumber(afterMean) &&
      afterMean <= 2 &&
      finiteNumber(afterMax) &&
      afterMax <= 2 &&
      finiteNumber(cohort50AfterMax) &&
      cohort50AfterMax <= 2 &&
      finiteNumber(afterFailed) &&
      afterFailed === 0;
    const detail = pass
      ? `afterMean=${afterMean}, afterMax=${afterMax}, cohort50AfterMax=${cohort50AfterMax}, afterFailed=${afterFailed}`
      : `expected <=2 cold data GETs (mean=${String(afterMean)}, max=${String(afterMax)}, cohort50Max=${String(cohort50AfterMax)}, failed=${String(afterFailed)})`;
    if (!pass) issues.push(detail);
    checks.push({
      id: 'supplementary_cold_data_get',
      status: pass ? 'PASS' : 'FAIL',
      detail,
    });
  }

  const authorization = gates.authorizationGet;
  if (!isRecord(authorization)) {
    issues.push('r04HardGates.authorizationGet missing');
    checks.push({
      id: 'supplementary_authorization_get',
      status: 'FAIL',
      detail: 'missing metric',
    });
  } else {
    const coldBeforeMean = authorization.coldBeforeMean;
    const coldAfterMean = authorization.coldAfterMean;
    const warmBeforeMean = authorization.warmBeforeMean;
    const warmAfterMean = authorization.warmAfterMean;
    const coldPass = authorization.coldPass;
    const warmPass = authorization.warmPass;
    const pass =
      finiteNumber(coldBeforeMean) &&
      finiteNumber(coldAfterMean) &&
      coldAfterMean <= coldBeforeMean &&
      finiteNumber(warmBeforeMean) &&
      finiteNumber(warmAfterMean) &&
      warmAfterMean <= warmBeforeMean &&
      coldPass === true &&
      warmPass === true;
    const detail = pass
      ? `cold ${coldBeforeMean}->${coldAfterMean}, warm ${warmBeforeMean}->${warmAfterMean}`
      : `authorization GET increased or unverified (cold=${String(coldBeforeMean)}->${String(coldAfterMean)} pass=${String(coldPass)}, warm=${String(warmBeforeMean)}->${String(warmAfterMean)} pass=${String(warmPass)})`;
    if (!pass) issues.push(detail);
    checks.push({
      id: 'supplementary_authorization_get',
      status: pass ? 'PASS' : 'FAIL',
      detail,
    });
  }

  return {
    status: checks.every((check) => check.status === 'PASS') ? 'PASS' : 'FAIL',
    checks,
    issues,
  };
}
