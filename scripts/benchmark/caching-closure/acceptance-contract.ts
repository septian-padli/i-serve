export type ContractPolicyKind =
  'max-increase' | 'authorization-get' | 'sql-calls';

export interface RequiredHistoricalContract {
  id: string;
  scope: unknown;
  thresholdMinReduction: number;
}

export interface RequiredRegressionContract {
  id: string;
  scope: unknown;
  policyKind: ContractPolicyKind;
  policyMaxIncreasePct: number | null;
  policyInvestigateMaxIncreasePct: number | null;
  policyOnExceed: 'FAIL' | 'INVESTIGATE';
}

export interface AcceptanceContract {
  version: string;
  historicalRequirements: readonly RequiredHistoricalContract[];
  requiredRegressionChecks: readonly RequiredRegressionContract[];
}

export interface ContractSubjectTarget {
  id: string;
  classification: string | null;
  scope: unknown;
  thresholdMinReduction: number | null;
}

export interface ContractSubjectRegression {
  id: string;
  scope: unknown;
  policyKind: string;
  policyMaxIncreasePct: number | null;
  policyInvestigateMaxIncreasePct: number | null;
  policyOnExceed: string;
  policySource: string | null;
}

export interface ContractValidationIssue {
  kind: string;
  detail: string;
}

export const FH061_ACCEPTANCE_CONTRACT_VERSION = 'fh06.1-v1';

export const HISTORICAL_OWNER_DISPOSITION_DECISION = 'FH-07–FH-12 D01';

export interface HistoricalOwnerDisposition {
  outcome: 'ACCEPTED';
  decision: typeof HISTORICAL_OWNER_DISPOSITION_DECISION;
  evidence: string;
}

const catalog = 'student_catalog_flow';
const practice = 'student_practice_reuse';

const scope = (
  journey: string,
  condition: 'cold' | 'warm',
  step: string,
  metric: string,
  extra: Record<string, string>,
) => ({ journey, condition, step, metric, ...extra });

const meanScope = (
  journey: string,
  condition: 'cold' | 'warm',
  step: string,
  metric: string,
) => scope(journey, condition, step, metric, { aggregation: 'mean' });

const latencyScope = (journey: string, percentile: 'p50' | 'p95') =>
  scope(journey, 'warm', 'journey_total', 'contentReadyMs', { percentile });

const sqlPolicy: Pick<
  RequiredRegressionContract,
  | 'policyKind'
  | 'policyMaxIncreasePct'
  | 'policyInvestigateMaxIncreasePct'
  | 'policyOnExceed'
> = {
  policyKind: 'sql-calls',
  policyMaxIncreasePct: null,
  policyInvestigateMaxIncreasePct: 5,
  policyOnExceed: 'FAIL',
};

const authorizationGetPolicy: Pick<
  RequiredRegressionContract,
  | 'policyKind'
  | 'policyMaxIncreasePct'
  | 'policyInvestigateMaxIncreasePct'
  | 'policyOnExceed'
> = {
  policyKind: 'authorization-get',
  policyMaxIncreasePct: null,
  policyInvestigateMaxIncreasePct: null,
  policyOnExceed: 'FAIL',
};

const latencyPolicy = (
  maxIncreasePct: number,
): Pick<
  RequiredRegressionContract,
  | 'policyKind'
  | 'policyMaxIncreasePct'
  | 'policyInvestigateMaxIncreasePct'
  | 'policyOnExceed'
> => ({
  policyKind: 'max-increase',
  policyMaxIncreasePct: maxIncreasePct,
  policyInvestigateMaxIncreasePct: null,
  policyOnExceed: 'INVESTIGATE',
});

export const FH061_ACCEPTANCE_CONTRACT: AcceptanceContract = {
  version: FH061_ACCEPTANCE_CONTRACT_VERSION,
  historicalRequirements: [
    {
      id: 'cold_catalog_sql',
      scope: meanScope(catalog, 'cold', 'catalog', 'sqlCalls'),
      thresholdMinReduction: 0.5,
    },
    {
      id: 'warm_catalog_access_get',
      scope: meanScope(catalog, 'warm', 'journey_total', 'json_access'),
      thresholdMinReduction: 0.5,
    },
    {
      id: 'warm_catalog_sql',
      scope: meanScope(catalog, 'warm', 'journey_total', 'sqlCalls'),
      thresholdMinReduction: 0.3,
    },
    {
      id: 'warm_practice_access_get',
      scope: meanScope(practice, 'warm', 'journey_total', 'json_access'),
      thresholdMinReduction: 0.5,
    },
    {
      id: 'warm_practice_sql',
      scope: meanScope(practice, 'warm', 'journey_total', 'sqlCalls'),
      thresholdMinReduction: 0.3,
    },
  ],
  requiredRegressionChecks: [
    {
      id: 'warm_catalog_content_ready_p50',
      scope: latencyScope(catalog, 'p50'),
      ...latencyPolicy(10),
    },
    {
      id: 'warm_catalog_content_ready_p95',
      scope: latencyScope(catalog, 'p95'),
      ...latencyPolicy(15),
    },
    {
      id: 'warm_practice_content_ready_p50',
      scope: latencyScope(practice, 'p50'),
      ...latencyPolicy(10),
    },
    {
      id: 'warm_practice_content_ready_p95',
      scope: latencyScope(practice, 'p95'),
      ...latencyPolicy(15),
    },
    {
      id: 'warm_catalog_sql_unchanged',
      scope: meanScope(catalog, 'warm', 'journey_total', 'sqlCalls'),
      ...sqlPolicy,
    },
    {
      id: 'warm_catalog_access_get_unchanged',
      scope: meanScope(catalog, 'warm', 'journey_total', 'json_access'),
      ...authorizationGetPolicy,
    },
    {
      id: 'regression_cold_catalog_sql',
      scope: meanScope(catalog, 'cold', 'catalog', 'sqlCalls'),
      ...sqlPolicy,
    },
    {
      id: 'regression_warm_catalog_access_get',
      scope: meanScope(catalog, 'warm', 'journey_total', 'json_access'),
      ...authorizationGetPolicy,
    },
    {
      id: 'regression_warm_catalog_sql',
      scope: meanScope(catalog, 'warm', 'journey_total', 'sqlCalls'),
      ...sqlPolicy,
    },
    {
      id: 'regression_warm_practice_access_get',
      scope: meanScope(practice, 'warm', 'journey_total', 'json_access'),
      ...authorizationGetPolicy,
    },
    {
      id: 'regression_warm_practice_sql',
      scope: meanScope(practice, 'warm', 'journey_total', 'sqlCalls'),
      ...sqlPolicy,
    },
    {
      id: 'regression_fix_cold_catalog_sql',
      scope: meanScope(catalog, 'cold', 'catalog', 'sqlCalls'),
      ...sqlPolicy,
    },
    {
      id: 'regression_fix_warm_catalog_access_get',
      scope: meanScope(catalog, 'warm', 'journey_total', 'json_access'),
      ...authorizationGetPolicy,
    },
    {
      id: 'regression_fix_warm_catalog_sql',
      scope: meanScope(catalog, 'warm', 'journey_total', 'sqlCalls'),
      ...sqlPolicy,
    },
    {
      id: 'regression_fix_warm_practice_access_get',
      scope: meanScope(practice, 'warm', 'journey_total', 'json_access'),
      ...authorizationGetPolicy,
    },
    {
      id: 'regression_fix_warm_practice_sql',
      scope: meanScope(practice, 'warm', 'journey_total', 'sqlCalls'),
      ...sqlPolicy,
    },
  ],
};

export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map(canonicalJson).join(',')}]`;
  }
  if (typeof value === 'object' && value !== null) {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${canonicalJson(record[key])}`)
      .join(',')}}`;
  }
  return JSON.stringify(value ?? null);
}

function duplicateIds(ids: readonly string[]): string[] {
  const seen = new Set<string>();
  const duplicates = new Set<string>();
  for (const id of ids) {
    if (seen.has(id)) duplicates.add(id);
    seen.add(id);
  }
  return [...duplicates];
}

export function validateAcceptanceContract(
  subject: {
    contractVersion: string | null;
    contractVersionDeclared: boolean;
    targets: readonly ContractSubjectTarget[];
    regressions: readonly ContractSubjectRegression[];
  },
  contract: AcceptanceContract,
): ContractValidationIssue[] {
  const issues: ContractValidationIssue[] = [];
  if (typeof contract.version !== 'string' || contract.version.length === 0) {
    issues.push({
      kind: 'contract-invalid',
      detail: 'acceptance contract has no valid version',
    });
  }
  if (
    contract.historicalRequirements.length === 0 ||
    contract.requiredRegressionChecks.length === 0
  ) {
    issues.push({
      kind: 'contract-invalid',
      detail:
        'acceptance contract must define both mandatory historical requirements and mandatory regression checks',
    });
  }
  for (const id of duplicateIds(
    contract.historicalRequirements.map((requirement) => requirement.id),
  )) {
    issues.push({
      kind: 'contract-invalid',
      detail: `acceptance contract repeats mandatory historical id ${id}`,
    });
  }
  for (const id of duplicateIds(
    contract.requiredRegressionChecks.map((check) => check.id),
  )) {
    issues.push({
      kind: 'contract-invalid',
      detail: `acceptance contract repeats mandatory regression id ${id}`,
    });
  }
  if (
    subject.contractVersionDeclared &&
    (subject.contractVersion === null ||
      subject.contractVersion !== contract.version)
  ) {
    issues.push({
      kind: 'contract-version-unsupported',
      detail: `manifest declares acceptance contract version ${JSON.stringify(subject.contractVersion)}, evaluator enforces ${contract.version}`,
    });
  }

  for (const id of duplicateIds(subject.targets.map((target) => target.id))) {
    issues.push({
      kind: 'contract-duplicate-id',
      detail: `manifest repeats historical target id ${id}`,
    });
  }
  for (const id of duplicateIds(
    subject.regressions.map((regression) => regression.id),
  )) {
    issues.push({
      kind: 'contract-duplicate-id',
      detail: `manifest repeats regression check id ${id}`,
    });
  }
  const targetIds = new Set(subject.targets.map((target) => target.id));
  for (const id of new Set(
    subject.regressions
      .map((regression) => regression.id)
      .filter((id) => targetIds.has(id)),
  )) {
    issues.push({
      kind: 'contract-duplicate-id',
      detail: `manifest reuses historical target id ${id} as a regression check`,
    });
  }

  for (const requirement of contract.historicalRequirements) {
    const matches = subject.targets.filter(
      (target) => target.id === requirement.id,
    );
    if (matches.length === 0) {
      issues.push({
        kind: 'contract-required-target-missing',
        detail: `mandatory historical target ${requirement.id} is missing`,
      });
      continue;
    }
    const target = matches[0]!;
    if (target.classification !== 'REQUIRED') {
      issues.push({
        kind: 'contract-required-target-downgraded',
        detail: `mandatory historical target ${requirement.id} is classified ${target.classification ?? 'invalid'} instead of REQUIRED`,
      });
    }
    if (target.thresholdMinReduction !== requirement.thresholdMinReduction) {
      issues.push({
        kind: 'contract-threshold-mismatch',
        detail: `mandatory historical target ${requirement.id} threshold is ${target.thresholdMinReduction ?? 'missing'}, contract requires ${requirement.thresholdMinReduction}`,
      });
    }
    if (canonicalJson(target.scope) !== canonicalJson(requirement.scope)) {
      issues.push({
        kind: 'contract-scope-mismatch',
        detail: `mandatory historical target ${requirement.id} scope or metric identity differs from contract`,
      });
    }
  }

  for (const requirement of contract.requiredRegressionChecks) {
    const matches = subject.regressions.filter(
      (regression) => regression.id === requirement.id,
    );
    if (matches.length === 0) {
      issues.push({
        kind: 'contract-required-regression-missing',
        detail: `mandatory regression check ${requirement.id} is missing`,
      });
      continue;
    }
    const check = matches[0]!;
    if (canonicalJson(check.scope) !== canonicalJson(requirement.scope)) {
      issues.push({
        kind: 'contract-scope-mismatch',
        detail: `mandatory regression check ${requirement.id} scope or metric differs from contract`,
      });
    }
    if (check.policyKind !== requirement.policyKind) {
      issues.push({
        kind: 'contract-policy-mismatch',
        detail: `mandatory regression check ${requirement.id} policy kind is ${check.policyKind}, contract requires ${requirement.policyKind}`,
      });
    }
    if (check.policyMaxIncreasePct !== requirement.policyMaxIncreasePct) {
      issues.push({
        kind: 'contract-policy-mismatch',
        detail: `mandatory regression check ${requirement.id} maxIncreasePct is ${check.policyMaxIncreasePct ?? 'null'}, contract requires ${requirement.policyMaxIncreasePct ?? 'null'}`,
      });
    }
    if (
      check.policyInvestigateMaxIncreasePct !==
      requirement.policyInvestigateMaxIncreasePct
    ) {
      issues.push({
        kind: 'contract-policy-mismatch',
        detail: `mandatory regression check ${requirement.id} investigateMaxIncreasePct is ${check.policyInvestigateMaxIncreasePct ?? 'null'}, contract requires ${requirement.policyInvestigateMaxIncreasePct ?? 'null'}`,
      });
    }
    if (check.policyOnExceed !== requirement.policyOnExceed) {
      issues.push({
        kind: 'contract-policy-mismatch',
        detail: `mandatory regression check ${requirement.id} onExceed is ${check.policyOnExceed}, contract requires ${requirement.policyOnExceed}`,
      });
    }
    if (check.policySource === null) {
      issues.push({
        kind: 'policy-source-missing',
        detail: `mandatory regression check ${requirement.id} has no approved policy source`,
      });
    }
  }

  return issues;
}
