import { createHash } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';
import {
  canonicalJson,
  FH061_ACCEPTANCE_CONTRACT,
  FH061_ACCEPTANCE_CONTRACT_VERSION,
  HISTORICAL_OWNER_DISPOSITION_DECISION,
  validateAcceptanceContract,
  type AcceptanceContract,
  type ContractValidationIssue,
  type HistoricalOwnerDisposition,
} from './acceptance-contract';
import {
  metricPointerFamily,
  validateMetricPointer,
} from './measurement-pointers';
import {
  evaluateSupplementaryHardGates,
  type SupplementaryPerformanceResult,
} from './supplementary';
import {
  deriveR04CohortIdentity,
  validateR04CohortMetadata,
} from '../r04/cohort';

export type Verdict = 'PASS' | 'FAIL' | 'UNRESOLVED' | 'INVESTIGATE';
export type Comparability =
  | 'COMPARABLE'
  | 'PARTIALLY_COMPARABLE'
  | 'NOT_COMPARABLE'
  | 'INSUFFICIENT_EVIDENCE';
export type TargetClassification =
  'REQUIRED' | 'HISTORICAL_ONLY' | 'DIAGNOSTIC' | 'SUPERSEDED';
export type RegressionPolicyKind =
  'max-increase' | 'authorization-get' | 'sql-calls';
export interface InvestigateDisposition {
  outcome: 'PASS' | 'FAIL';
  ownerApproval: string;
  evidence: string;
}

export interface FrozenSourceEquivalence {
  measuredSha: string;
  changedPaths: string[];
}

export interface EvaluationOptions {
  root: string;
  inputPath?: string | null;
  acceptanceContract?: AcceptanceContract;
  expectedCandidateSha?: string | null;
  frozenSourceEquivalence?: FrozenSourceEquivalence | null;
}

interface MetricRef {
  evidencePath: string;
  pointer: string;
  sha: string | null;
  scope: unknown;
  role: string | null;
  cohort: string | null;
}

interface HistoricalTarget {
  id: string;
  label: string | null;
  group: string | null;
  phase: string | null;
  origin: string | null;
  scope: unknown;
  baseline: MetricRef;
  candidate: MetricRef;
  thresholdMinReduction: number | null;
  thresholdSource: string | null;
  comparability: Comparability | null;
  comparabilityRationale: string | null;
  originalVerdict: Verdict | null;
  classification: TargetClassification | null;
  classificationSource: string | null;
  classificationRaw: string | null;
  ownerDisposition: HistoricalOwnerDisposition | null;
  ownerDispositionInvalid: boolean;
}

interface RegressionCheck {
  id: string;
  label: string | null;
  scope: unknown;
  baseline: MetricRef;
  candidate: MetricRef;
  policyKind: RegressionPolicyKind;
  policyKindInvalid: boolean;
  policyMaxIncreasePct: number | null;
  policyInvestigateMaxIncreasePct: number | null;
  policyOnExceed: 'FAIL' | 'INVESTIGATE';
  policySource: string | null;
  disposition: InvestigateDisposition | null;
  dispositionInvalid: boolean;
}

interface EvidenceIntegrityInput {
  required: boolean;
  checksumManifests: Array<{
    path: string;
    baseDir: string | null;
  }>;
  artifacts: Array<{
    path: string;
    expectedSha256: string | null;
  }>;
  shaBindings: Array<{
    evidencePath: string;
    pointer: string;
    expectedSha: string;
  }>;
  malformed: string[];
}

interface CurrentCandidateInput {
  sha: string | null;
  measured: boolean;
  measuredSha: string | null;
  comparability: Comparability | null;
  rationale: string | null;
}

interface Manifest {
  schemaVersion: number;
  provenance: unknown;
  targets: HistoricalTarget[];
  regressions: RegressionCheck[];
  integrity: EvidenceIntegrityInput | null;
  currentCandidate: CurrentCandidateInput | null;
  contractVersion: string | null;
  contractVersionDeclared: boolean;
  contractVersionRaw: string | null;
}

export interface HistoricalMetricResult {
  id: string;
  label: string | null;
  group: string | null;
  phase: string | null;
  origin: string | null;
  scope: unknown;
  baselineSha: string | null;
  candidateSha: string | null;
  baselineValue: number | null;
  candidateValue: number | null;
  reduction: number | null;
  reductionPct: number | null;
  thresholdMinReduction: number | null;
  thresholdSource: string | null;
  comparability: Comparability | null;
  comparabilityRationale: string | null;
  verdict: Verdict;
  originalVerdict: Verdict | null;
  matchesOriginalVerdict: boolean | null;
  strictPassEligible: boolean;
  classification: TargetClassification | null;
  classificationSource: string | null;
  ownerDisposition: HistoricalOwnerDisposition | null;
  ownerDispositionApplied: boolean;
  blocking: boolean;
  reasons: string[];
}

export interface RegressionMetricResult {
  id: string;
  label: string | null;
  scope: unknown;
  baselineSha: string | null;
  candidateSha: string | null;
  baselineValue: number | null;
  candidateValue: number | null;
  delta: number | null;
  deltaPct: number | null;
  policyKind: RegressionPolicyKind;
  policyMaxIncreasePct: number | null;
  policyInvestigateMaxIncreasePct: number | null;
  policyOnExceed: 'FAIL' | 'INVESTIGATE';
  policySource: string | null;
  disposition: InvestigateDisposition | null;
  effectiveVerdict: Verdict;
  investigateBlocking: boolean;
  verdict: Verdict;
  mandatory: boolean;
  measurementBinding: 'BOUND' | 'UNBOUND' | 'NOT_REQUIRED';
  reasons: string[];
}

export interface EvidenceIssue {
  kind: string;
  path?: string;
  detail: string;
}

export interface EvidenceCheck {
  kind: string;
  path: string;
  status: 'PASS' | 'FAIL';
  detail: string;
}

export interface EvaluationResult {
  schemaVersion: 2;
  evaluator: { name: string; version: string };
  input: {
    path: string | null;
    sha256: string | null;
    schemaVersion: number | null;
    provenance: unknown;
  };
  historicalOptimization: {
    status: Verdict;
    counts: {
      total: number;
      pass: number;
      fail: number;
      unresolved: number;
      strictPassEligible: number;
      requiredTotal: number;
      requiredPass: number;
      requiredFail: number;
      requiredUnresolved: number;
      historicalFail: number;
    };
    requiredSetEmpty: boolean;
    metrics: HistoricalMetricResult[];
  };
  performanceRegression: {
    status: Verdict;
    counts: {
      total: number;
      pass: number;
      fail: number;
      unresolved: number;
      investigate: number;
      investigateResolved: number;
      mandatoryTotal: number;
      mandatoryPass: number;
      mandatoryFail: number;
      mandatoryUnresolved: number;
      mandatoryInvestigate: number;
    };
    metrics: RegressionMetricResult[];
  };
  acceptanceContract: {
    version: string;
    status: Verdict;
    issues: EvidenceIssue[];
  };
  evidenceIntegrity: {
    status: Verdict;
    checks: EvidenceCheck[];
    issues: EvidenceIssue[];
  };
  supplementaryPerformance: SupplementaryPerformanceResult;
  currentCandidateApplicability: {
    status: 'APPLICABLE' | 'REVALIDATION_REQUIRED';
    sha: string | null;
    measuredSha: string | null;
    measurementSha: string | null;
    measurementMode: 'CURRENT' | 'FROZEN_SOURCE_EQUIVALENT' | 'NONE';
    comparability: Comparability | null;
    rationale: string | null;
    reasons: string[];
  };
  strictVerdict: Verdict;
  strictPass: boolean;
}

const COMMIT_SHA = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/;
const SHA64 = /^[0-9a-f]{64}$/;
const COMPARABILITY_VALUES: readonly Comparability[] = [
  'COMPARABLE',
  'PARTIALLY_COMPARABLE',
  'NOT_COMPARABLE',
  'INSUFFICIENT_EVIDENCE',
];
const VERDICTS: readonly Verdict[] = [
  'PASS',
  'FAIL',
  'UNRESOLVED',
  'INVESTIGATE',
];
const TARGET_CLASSIFICATIONS: readonly TargetClassification[] = [
  'REQUIRED',
  'HISTORICAL_ONLY',
  'DIAGNOSTIC',
  'SUPERSEDED',
];
const POLICY_KINDS: readonly RegressionPolicyKind[] = [
  'max-increase',
  'authorization-get',
  'sql-calls',
];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function asString(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null;
}

function asNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function asBoolean(value: unknown): boolean | null {
  return typeof value === 'boolean' ? value : null;
}

function asVerdict(value: unknown): Verdict | null {
  return typeof value === 'string' &&
    (VERDICTS as readonly string[]).includes(value)
    ? (value as Verdict)
    : null;
}

function asComparability(value: unknown): Comparability | null {
  return typeof value === 'string' &&
    (COMPARABILITY_VALUES as readonly string[]).includes(value)
    ? (value as Comparability)
    : null;
}

function asTargetClassification(value: unknown): TargetClassification | null {
  return typeof value === 'string' &&
    (TARGET_CLASSIFICATIONS as readonly string[]).includes(value)
    ? (value as TargetClassification)
    : null;
}

function asPolicyKind(value: unknown): RegressionPolicyKind | null {
  return typeof value === 'string' &&
    (POLICY_KINDS as readonly string[]).includes(value)
    ? (value as RegressionPolicyKind)
    : null;
}

function safeResolve(root: string, relativePath: string): string | null {
  if (path.isAbsolute(relativePath)) return null;
  const resolved = path.resolve(root, relativePath);
  const rootWithSep = root.endsWith(path.sep) ? root : `${root}${path.sep}`;
  if (resolved !== root && !resolved.startsWith(rootWithSep)) return null;
  if (existsSync(resolved)) {
    try {
      const realRoot = realpathSync(root);
      const realResolved = realpathSync(resolved);
      const realRootWithSep = realRoot.endsWith(path.sep)
        ? realRoot
        : `${realRoot}${path.sep}`;
      if (
        realResolved !== realRoot &&
        !realResolved.startsWith(realRootWithSep)
      ) {
        return null;
      }
    } catch {
      return null;
    }
  }
  return resolved;
}

function sha256(buffer: Buffer | string): string {
  return createHash('sha256').update(buffer).digest('hex');
}

function parsePointer(pointer: string): string[] | null {
  if (pointer === '') return [];
  if (!pointer.startsWith('/')) return null;
  return pointer
    .slice(1)
    .split('/')
    .map((part) => part.replace(/~1/g, '/').replace(/~0/g, '~'));
}

function resolvePointer(
  value: unknown,
  pointer: string,
): { found: boolean; value: unknown } {
  const parts = parsePointer(pointer);
  if (parts === null) return { found: false, value: undefined };
  let current: unknown = value;
  for (const part of parts) {
    if (Array.isArray(current)) {
      if (!/^(0|[1-9][0-9]*)$/.test(part))
        return { found: false, value: undefined };
      const index = Number(part);
      if (index >= current.length) return { found: false, value: undefined };
      current = current[index];
      continue;
    }
    if (isRecord(current)) {
      if (!Object.prototype.hasOwnProperty.call(current, part)) {
        return { found: false, value: undefined };
      }
      current = current[part];
      continue;
    }
    return { found: false, value: undefined };
  }
  return { found: true, value: current };
}

class EvidenceLoader {
  private readonly cache = new Map<
    string,
    { ok: true; value: unknown } | { ok: false; detail: string }
  >();

  constructor(private readonly root: string) {}

  readJson(
    relativePath: string,
  ): { ok: true; value: unknown } | { ok: false; detail: string } {
    const cached = this.cache.get(relativePath);
    if (cached) return cached;
    const full = safeResolve(this.root, relativePath);
    if (full === null) {
      const result = {
        ok: false as const,
        detail: 'path escapes root or is absolute',
      };
      this.cache.set(relativePath, result);
      return result;
    }
    if (!existsSync(full)) {
      const result = { ok: false as const, detail: 'file missing' };
      this.cache.set(relativePath, result);
      return result;
    }
    try {
      const raw = readFileSync(full, 'utf8');
      const parsed: unknown = JSON.parse(raw);
      const result = { ok: true as const, value: parsed };
      this.cache.set(relativePath, result);
      return result;
    } catch (error) {
      const result = {
        ok: false as const,
        detail: `malformed JSON: ${error instanceof Error ? error.message : String(error)}`,
      };
      this.cache.set(relativePath, result);
      return result;
    }
  }
}

function parseMetricRef(value: unknown): MetricRef | null {
  if (!isRecord(value)) return null;
  const evidencePath = asString(value.evidencePath);
  const pointer = asString(value.pointer);
  if (evidencePath === null || pointer === null) return null;
  const shaValue = value.sha;
  return {
    evidencePath,
    pointer,
    sha: typeof shaValue === 'string' ? shaValue : null,
    scope: value.scope,
    role: asString(value.role) ?? asString(value.measurementRole),
    cohort: asString(value.cohort),
  };
}

function parseManifest(raw: unknown): Manifest {
  const root = isRecord(raw) ? raw : {};
  const schemaVersion = asNumber(root.schemaVersion) ?? 1;
  const targetsRaw = Array.isArray(root.historicalTargets)
    ? root.historicalTargets
    : [];
  const regressionsRaw = Array.isArray(root.performanceRegressionChecks)
    ? root.performanceRegressionChecks
    : [];
  const targets: HistoricalTarget[] = targetsRaw.map((entry) => {
    const item = isRecord(entry) ? entry : {};
    const baseline = parseMetricRef(item.baseline);
    const candidate = parseMetricRef(item.candidate);
    const threshold = isRecord(item.threshold) ? item.threshold : null;
    const minReduction = threshold
      ? asNumber(threshold.minReduction)
      : asNumber(item.thresholdMinReduction);
    const policy =
      isRecord(item.policy) && asNumber(item.policy.minReduction) !== null
        ? item.policy
        : null;
    const classificationRaw =
      typeof item.classification === 'string' ? item.classification : null;
    const explicitClassification = asTargetClassification(item.classification);
    let classification: TargetClassification | null = explicitClassification;
    let classificationSource: string | null =
      explicitClassification === null ? null : 'manifest';
    if (item.classification === undefined && schemaVersion < 2) {
      // Legacy manifests: conservative default, cannot exclude a requirement.
      classification = 'REQUIRED';
      classificationSource = 'legacy-default';
    }
    const dispositionRaw = isRecord(item.ownerDisposition)
      ? item.ownerDisposition
      : null;
    const dispositionEvidence =
      dispositionRaw === null ? null : asString(dispositionRaw.evidence);
    const ownerDisposition: HistoricalOwnerDisposition | null =
      dispositionRaw !== null &&
      asString(dispositionRaw.outcome) === 'ACCEPTED' &&
      asString(dispositionRaw.decision) ===
        HISTORICAL_OWNER_DISPOSITION_DECISION &&
      dispositionEvidence !== null &&
      dispositionEvidence.trim().length > 0
        ? {
            outcome: 'ACCEPTED',
            decision: HISTORICAL_OWNER_DISPOSITION_DECISION,
            evidence: dispositionEvidence,
          }
        : null;
    return {
      id: asString(item.id) ?? '(missing-id)',
      label: asString(item.label),
      group: asString(item.group),
      phase: asString(item.phase),
      origin: asString(item.origin),
      scope: item.scope,
      baseline: baseline ?? {
        evidencePath: '',
        pointer: '',
        sha: null,
        scope: undefined,
        role: null,
        cohort: null,
      },
      candidate: candidate ?? {
        evidencePath: '',
        pointer: '',
        sha: null,
        scope: undefined,
        role: null,
        cohort: null,
      },
      thresholdMinReduction:
        asNumber(item.thresholdMinReduction) ?? minReduction,
      thresholdSource:
        asString(item.thresholdSource) ??
        asString(threshold?.source) ??
        asString(policy?.source),
      comparability: asComparability(item.comparability),
      comparabilityRationale: asString(item.comparabilityRationale),
      originalVerdict: asVerdict(item.originalVerdict),
      classification,
      classificationSource,
      classificationRaw:
        classificationRaw ??
        (item.classification === undefined
          ? null
          : JSON.stringify(item.classification ?? null)),
      ownerDisposition,
      ownerDispositionInvalid:
        item.ownerDisposition !== undefined && ownerDisposition === null,
    };
  });
  const regressions: RegressionCheck[] = regressionsRaw.map((entry) => {
    const item = isRecord(entry) ? entry : {};
    const baseline = parseMetricRef(item.baseline);
    const candidate = parseMetricRef(item.candidate);
    const policy = isRecord(item.policy) ? item.policy : null;
    const onExceedRaw = policy ? asString(policy.onExceed) : null;
    const kindRaw = policy ? policy.kind : undefined;
    const explicitKind = asPolicyKind(kindRaw);
    const policyKindInvalid = kindRaw !== undefined && explicitKind === null;
    const dispositionRaw = isRecord(item.disposition) ? item.disposition : null;
    const dispositionOutcome =
      dispositionRaw && asString(dispositionRaw.outcome);
    const disposition: InvestigateDisposition | null =
      dispositionRaw !== null &&
      (dispositionOutcome === 'PASS' || dispositionOutcome === 'FAIL') &&
      asString(dispositionRaw.ownerApproval) !== null &&
      asString(dispositionRaw.evidence) !== null
        ? {
            outcome: dispositionOutcome,
            ownerApproval: asString(dispositionRaw.ownerApproval)!,
            evidence: asString(dispositionRaw.evidence)!,
          }
        : null;
    return {
      id: asString(item.id) ?? '(missing-id)',
      label: asString(item.label),
      scope: item.scope,
      baseline: baseline ?? {
        evidencePath: '',
        pointer: '',
        sha: null,
        scope: undefined,
        role: null,
        cohort: null,
      },
      candidate: candidate ?? {
        evidencePath: '',
        pointer: '',
        sha: null,
        scope: undefined,
        role: null,
        cohort: null,
      },
      policyKind: explicitKind ?? 'max-increase',
      policyKindInvalid,
      policyMaxIncreasePct: policy ? asNumber(policy.maxIncreasePct) : null,
      policyInvestigateMaxIncreasePct:
        policy && asNumber(policy.investigateMaxIncreasePct) !== null
          ? (asNumber(policy.investigateMaxIncreasePct) as number)
          : asNumber(item.policyInvestigateMaxIncreasePct),
      policyOnExceed: onExceedRaw === 'INVESTIGATE' ? 'INVESTIGATE' : 'FAIL',
      policySource: policy ? asString(policy.source) : null,
      disposition,
      dispositionInvalid:
        item.disposition !== undefined && disposition === null,
    };
  });

  const integrityRaw = isRecord(root.evidenceIntegrity)
    ? root.evidenceIntegrity
    : null;
  let integrity: EvidenceIntegrityInput | null = null;
  if (integrityRaw !== null) {
    const malformed: string[] = [];
    const arrayOrMalformed = (value: unknown, name: string): unknown[] => {
      if (value === undefined) return [];
      if (!Array.isArray(value)) {
        malformed.push(`${name} must be an array`);
        return [];
      }
      return value;
    };
    if (
      integrityRaw.checksumManifests !== undefined &&
      !Array.isArray(integrityRaw.checksumManifests)
    ) {
      malformed.push('checksumManifests must be an array');
    }
    const checksumManifestsRaw = Array.isArray(integrityRaw.checksumManifests)
      ? integrityRaw.checksumManifests
      : integrityRaw.checksumManifest !== undefined
        ? [integrityRaw.checksumManifest]
        : [];
    const artifactsRaw = arrayOrMalformed(integrityRaw.artifacts, 'artifacts');
    const shaBindingsRaw = arrayOrMalformed(
      integrityRaw.shaBindings,
      'shaBindings',
    );
    const checksumManifests: EvidenceIntegrityInput['checksumManifests'] = [];
    checksumManifestsRaw.forEach((entry, index) => {
      if (!isRecord(entry) || asString(entry.path) === null) {
        malformed.push(`checksumManifests[${index}] requires a string path`);
        return;
      }
      checksumManifests.push({
        path: asString(entry.path)!,
        baseDir: asString(entry.baseDir),
      });
    });
    const artifacts: EvidenceIntegrityInput['artifacts'] = [];
    artifactsRaw.forEach((entry, index) => {
      if (!isRecord(entry) || asString(entry.path) === null) {
        malformed.push(`artifacts[${index}] requires a string path`);
        return;
      }
      artifacts.push({
        path: asString(entry.path)!,
        expectedSha256:
          typeof entry.expectedSha256 === 'string'
            ? entry.expectedSha256
            : null,
      });
    });
    const shaBindings: EvidenceIntegrityInput['shaBindings'] = [];
    shaBindingsRaw.forEach((entry, index) => {
      if (
        !isRecord(entry) ||
        asString(entry.evidencePath) === null ||
        asString(entry.pointer) === null ||
        asString(entry.expectedSha) === null
      ) {
        malformed.push(
          `shaBindings[${index}] requires evidencePath, pointer, and expectedSha`,
        );
        return;
      }
      shaBindings.push({
        evidencePath: asString(entry.evidencePath)!,
        pointer: asString(entry.pointer)!,
        expectedSha: asString(entry.expectedSha)!,
      });
    });
    integrity = {
      required: asBoolean(integrityRaw.required) ?? true,
      checksumManifests,
      artifacts,
      shaBindings,
      malformed,
    };
  }

  const candidateRaw = isRecord(root.currentCandidate)
    ? root.currentCandidate
    : null;
  const currentCandidate: CurrentCandidateInput | null =
    candidateRaw === null
      ? null
      : {
          sha: asString(candidateRaw.sha),
          measured: asBoolean(candidateRaw.measured) ?? false,
          measuredSha: asString(candidateRaw.measuredSha),
          comparability: asComparability(candidateRaw.comparability),
          rationale: asString(candidateRaw.rationale),
        };

  const contractVersionValue =
    root.acceptanceContractVersion ??
    (isRecord(root.acceptanceContract)
      ? root.acceptanceContract.version
      : undefined);
  const contractVersionDeclared = contractVersionValue !== undefined;
  const contractVersion = asString(contractVersionValue);

  return {
    schemaVersion,
    provenance: root.provenance ?? null,
    targets,
    regressions,
    integrity,
    currentCandidate,
    contractVersion,
    contractVersionDeclared,
    contractVersionRaw:
      contractVersionDeclared && contractVersion === null
        ? JSON.stringify(contractVersionValue ?? null)
        : contractVersion,
  };
}

function validateScope(
  expected: unknown,
  actual: unknown,
): { ok: boolean; detail: string } {
  if (!isRecord(expected)) {
    return { ok: false, detail: 'target scope is missing' };
  }
  if (!isRecord(actual)) {
    return { ok: false, detail: 'baseline/candidate scope is missing' };
  }
  if (canonicalJson(expected) !== canonicalJson(actual)) {
    return {
      ok: false,
      detail: 'baseline/candidate scope differs from target scope',
    };
  }
  return { ok: true, detail: '' };
}

function resolveTrustedScope(
  contract: AcceptanceContract,
  id: string,
  kind: 'historical' | 'regression',
): unknown | null {
  const historical = (candidateId: string) =>
    contract.historicalRequirements.find(
      (requirement) => requirement.id === candidateId,
    )?.scope ?? null;
  const regression = (candidateId: string) =>
    contract.requiredRegressionChecks.find(
      (requirement) => requirement.id === candidateId,
    )?.scope ?? null;
  if (kind === 'historical') {
    if (historical(id) !== null) return historical(id);
    if (id.startsWith('fix_')) return historical(id.slice('fix_'.length));
    return null;
  }
  if (regression(id) !== null) return regression(id);
  if (id.startsWith('regression_')) {
    const withoutPrefix = id.slice('regression_'.length);
    if (regression(withoutPrefix) !== null) return regression(withoutPrefix);
    if (historical(withoutPrefix) !== null) return historical(withoutPrefix);
    if (withoutPrefix.startsWith('fix_')) {
      return historical(withoutPrefix.slice('fix_'.length));
    }
  }
  return null;
}

function readMetric(
  loader: EvidenceLoader,
  issues: EvidenceIssue[],
  ref: MetricRef,
  id: string,
  side: 'baseline' | 'candidate',
  requireShaBinding: boolean,
  bindings: ReadonlySet<string>,
  trustedScope: unknown | null,
  enforceTrustedPointer: boolean,
): { value: number | null; sha: string | null; reasons: string[] } {
  const reasons: string[] = [];
  let sha: string | null = null;
  if (ref.sha === null || !COMMIT_SHA.test(ref.sha)) {
    if (requireShaBinding) {
      reasons.push('missing-or-invalid-sha-binding');
      issues.push({
        kind: 'sha-binding',
        path: ref.evidencePath,
        detail: `${id} ${side} sha is missing or not a valid commit SHA`,
      });
    }
  } else {
    sha = ref.sha;
    if (
      requireShaBinding &&
      !bindings.has(`${ref.evidencePath}\u0000${ref.sha}`)
    ) {
      reasons.push('sha-binding-uncovered');
      issues.push({
        kind: 'sha-binding',
        path: ref.evidencePath,
        detail: `${id} ${side} sha ${ref.sha} has no matching manifest shaBinding`,
      });
    }
  }
  if (ref.evidencePath === '' || ref.pointer === '') {
    reasons.push('missing-evidence-reference');
    issues.push({
      kind: 'evidence-reference',
      detail: `${id} ${side} reference is missing evidencePath or pointer`,
    });
    return { value: null, sha, reasons };
  }
  const loaded = loader.readJson(ref.evidencePath);
  if (!loaded.ok) {
    reasons.push('evidence-unreadable');
    issues.push({
      kind: 'evidence-read',
      path: ref.evidencePath,
      detail: `${id} ${side}: ${loaded.detail}`,
    });
    return { value: null, sha, reasons };
  }
  if (enforceTrustedPointer) {
    if (ref.role !== null) {
      const allowedRoles =
        side === 'baseline' ? ['baseline'] : ['candidate', 'current-candidate'];
      if (!allowedRoles.includes(ref.role)) {
        reasons.push('measurement-role-mismatch');
        issues.push({
          kind: 'measurement-role',
          path: ref.evidencePath,
          detail: `${id} ${side}: role ${JSON.stringify(ref.role)} does not match expected side`,
        });
        return { value: null, sha, reasons };
      }
    }
    const pointerCheck =
      trustedScope === null
        ? { ok: false as const, reason: 'metric-identity-untrusted' }
        : validateMetricPointer({
            scope: trustedScope,
            role: side,
            pointer: ref.pointer,
            artifact: loaded.value,
          });
    if (!pointerCheck.ok) {
      reasons.push('metric-pointer-untrusted');
      issues.push({
        kind: 'metric-pointer-identity',
        path: ref.evidencePath,
        detail: `${id} ${side}: pointer ${ref.pointer} rejected (${pointerCheck.reason ?? 'untrusted'})`,
      });
      return { value: null, sha, reasons };
    }
    if (ref.cohort !== null) {
      const artifactCohort = resolvePointer(loaded.value, '/metadata/cohort');
      if (
        !artifactCohort.found ||
        typeof artifactCohort.value !== 'string' ||
        artifactCohort.value !== ref.cohort
      ) {
        reasons.push('measurement-cohort-mismatch');
        issues.push({
          kind: 'metric-pointer-identity',
          path: ref.evidencePath,
          detail: `${id} ${side}: reference cohort ${ref.cohort} does not match authoritative artifact metadata cohort`,
        });
        return { value: null, sha, reasons };
      }
    }
  }
  const resolved = resolvePointer(loaded.value, ref.pointer);
  if (!resolved.found) {
    reasons.push('metric-pointer-missing');
    issues.push({
      kind: 'metric-pointer',
      path: ref.evidencePath,
      detail: `${id} ${side}: pointer ${ref.pointer} not found`,
    });
    return { value: null, sha, reasons };
  }
  const numeric = asNumber(resolved.value);
  if (numeric === null || numeric < 0) {
    reasons.push('invalid-numeric-value');
    issues.push({
      kind: 'invalid-number',
      path: ref.evidencePath,
      detail: `${id} ${side}: value at ${ref.pointer} is not a finite non-negative number`,
    });
    return { value: null, sha, reasons };
  }
  return { value: numeric, sha, reasons };
}

function evaluateHistoricalTargets(
  manifest: Manifest,
  loader: EvidenceLoader,
  issues: EvidenceIssue[],
  requireShaBinding: boolean,
  bindings: ReadonlySet<string>,
  contract: AcceptanceContract,
  enforceTrustedPointers: boolean,
): EvaluationResult['historicalOptimization'] {
  const metrics: HistoricalMetricResult[] = [];
  let pass = 0;
  let fail = 0;
  let unresolved = 0;
  let strictPassEligible = 0;
  let requiredTotal = 0;
  let requiredPass = 0;
  let requiredFail = 0;
  let requiredUnresolved = 0;
  let historicalFail = 0;
  for (const target of manifest.targets) {
    const reasons: string[] = [];
    const targetIssues: EvidenceIssue[] = [];
    let integrityBlocked = false;
    const classificationInvalid = target.classification === null;
    const classification: TargetClassification =
      target.classification ?? 'REQUIRED';
    const blocking = classification === 'REQUIRED';
    if (classificationInvalid) {
      reasons.push('classification-invalid');
      targetIssues.push({
        kind: 'classification-invalid',
        detail: `${target.id} has ${
          target.classificationRaw === null
            ? 'a missing'
            : `an unrecognized (${target.classificationRaw})`
        } target classification; treated as blocking REQUIRED`,
      });
      integrityBlocked = true;
    }
    const trustedScope = enforceTrustedPointers
      ? resolveTrustedScope(contract, target.id, 'historical')
      : null;
    if (enforceTrustedPointers) {
      if (trustedScope === null) {
        reasons.push('metric-identity-untrusted');
        targetIssues.push({
          kind: 'metric-identity',
          detail: `${target.id} has no trusted acceptance-contract metric identity`,
        });
        integrityBlocked = true;
      } else {
        const trustedTargetScope = validateScope(trustedScope, target.scope);
        if (!trustedTargetScope.ok) {
          reasons.push('scope-mismatch');
          targetIssues.push({
            kind: 'scope-mismatch',
            detail: `${target.id} scope differs from the trusted acceptance-contract scope`,
          });
          integrityBlocked = true;
        }
      }
    }
    const baseline = readMetric(
      loader,
      targetIssues,
      target.baseline,
      target.id,
      'baseline',
      requireShaBinding,
      bindings,
      trustedScope,
      enforceTrustedPointers,
    );
    const candidate = readMetric(
      loader,
      targetIssues,
      target.candidate,
      target.id,
      'candidate',
      requireShaBinding,
      bindings,
      trustedScope,
      enforceTrustedPointers,
    );
    reasons.push(...baseline.reasons, ...candidate.reasons);
    if (
      enforceTrustedPointers &&
      metricPointerFamily(target.baseline.pointer, 'baseline') !==
        metricPointerFamily(target.candidate.pointer, 'candidate')
    ) {
      reasons.push('metric-pointer-source-mismatch');
      targetIssues.push({
        kind: 'metric-pointer-family',
        path: target.candidate.evidencePath,
        detail: `${target.id}: baseline pointer ${target.baseline.pointer} and candidate pointer ${target.candidate.pointer} use different metric sources`,
      });
    }
    if (reasons.length > 0) {
      integrityBlocked = true;
    }

    const expectedScope = enforceTrustedPointers ? trustedScope : target.scope;
    if (expectedScope !== null) {
      const scopeExpected = validateScope(expectedScope, target.baseline.scope);
      const scopeCandidate = validateScope(
        expectedScope,
        target.candidate.scope,
      );
      if (!scopeExpected.ok) {
        reasons.push('scope-mismatch');
        integrityBlocked = true;
      } else if (!scopeCandidate.ok) {
        reasons.push('scope-mismatch');
        integrityBlocked = true;
      }
    }

    if (target.comparability === null) {
      reasons.push('comparability-missing');
    } else if (
      target.comparability === 'NOT_COMPARABLE' ||
      target.comparability === 'INSUFFICIENT_EVIDENCE'
    ) {
      reasons.push(`comparability-${target.comparability.toLowerCase()}`);
    }

    let ownerDispositionApplied = false;
    if (target.ownerDispositionInvalid) {
      reasons.push('owner-disposition-invalid');
      targetIssues.push({
        kind: 'owner-disposition-invalid',
        detail: `${target.id} owner disposition must record outcome ACCEPTED, decision ${HISTORICAL_OWNER_DISPOSITION_DECISION}, and non-empty evidence`,
      });
      integrityBlocked = true;
    } else if (target.ownerDisposition !== null) {
      const applicable =
        contract.historicalRequirements.some(
          (requirement) => requirement.id === target.id,
        ) &&
        target.comparability === 'PARTIALLY_COMPARABLE' &&
        target.originalVerdict === 'PASS' &&
        target.thresholdSource !== null &&
        target.thresholdSource.trim().length > 0 &&
        target.phase !== null &&
        target.phase.trim().length > 0 &&
        target.origin !== null &&
        target.origin.trim().length > 0;
      if (!applicable) {
        reasons.push('owner-disposition-inapplicable');
        targetIssues.push({
          kind: 'owner-disposition-inapplicable',
          detail: `${target.id} owner disposition applies only to a PARTIALLY_COMPARABLE historical target with original PASS, recorded phase/origin/threshold provenance`,
        });
        integrityBlocked = true;
      } else {
        ownerDispositionApplied = true;
      }
    }

    const baselineValue = baseline.value;
    const candidateValue = candidate.value;
    let reduction: number | null = null;
    let reductionPct: number | null = null;
    if (baselineValue !== null && candidateValue !== null) {
      if (baselineValue === 0) {
        reasons.push('baseline-zero');
      } else {
        reduction = (baselineValue - candidateValue) / baselineValue;
        reductionPct = reduction * 100;
      }
    }

    let verdict: Verdict;
    if (integrityBlocked) {
      verdict = 'UNRESOLVED';
    } else if (baselineValue === null || candidateValue === null) {
      verdict = 'UNRESOLVED';
    } else if (baselineValue === 0 || reduction === null) {
      verdict = 'UNRESOLVED';
    } else if (
      target.thresholdMinReduction === null ||
      target.thresholdMinReduction < 0 ||
      target.thresholdMinReduction > 1
    ) {
      reasons.push(
        target.thresholdMinReduction === null
          ? 'threshold-missing'
          : 'threshold-out-of-range',
      );
      verdict = 'UNRESOLVED';
    } else if (
      target.comparability === null ||
      target.comparability === 'NOT_COMPARABLE' ||
      target.comparability === 'INSUFFICIENT_EVIDENCE'
    ) {
      verdict = 'UNRESOLVED';
    } else {
      verdict =
        reduction + Number.EPSILON >= target.thresholdMinReduction
          ? 'PASS'
          : 'FAIL';
    }

    if (blocking) {
      issues.push(...targetIssues);
    }
    const eligible =
      verdict === 'PASS' &&
      (target.comparability === 'COMPARABLE' || ownerDispositionApplied) &&
      !classificationInvalid;
    if (verdict === 'PASS') pass += 1;
    else if (verdict === 'FAIL') fail += 1;
    else unresolved += 1;
    if (verdict === 'FAIL' && !blocking) historicalFail += 1;
    if (eligible) strictPassEligible += 1;
    if (blocking) {
      requiredTotal += 1;
      if (verdict === 'PASS') requiredPass += 1;
      else if (verdict === 'FAIL') requiredFail += 1;
      else requiredUnresolved += 1;
    }

    metrics.push({
      id: target.id,
      label: target.label,
      group: target.group,
      phase: target.phase,
      origin: target.origin,
      scope: target.scope,
      baselineSha: baseline.sha ?? target.baseline.sha,
      candidateSha: candidate.sha ?? target.candidate.sha,
      baselineValue,
      candidateValue,
      reduction,
      reductionPct,
      thresholdMinReduction: target.thresholdMinReduction,
      thresholdSource: target.thresholdSource,
      comparability: target.comparability,
      comparabilityRationale: target.comparabilityRationale,
      verdict,
      originalVerdict: target.originalVerdict,
      matchesOriginalVerdict:
        target.originalVerdict === null
          ? null
          : target.originalVerdict === verdict,
      strictPassEligible: eligible,
      classification: target.classification,
      classificationSource: target.classificationSource,
      ownerDisposition: target.ownerDisposition,
      ownerDispositionApplied: ownerDispositionApplied && verdict === 'PASS',
      blocking,
      reasons,
    });
  }
  const requiredMetrics = metrics.filter((metric) => metric.blocking);
  const requiredSetEmpty = requiredMetrics.length === 0;
  const status: Verdict =
    requiredFail > 0
      ? 'FAIL'
      : requiredUnresolved > 0 ||
          requiredMetrics.some(
            (metric) => metric.verdict === 'PASS' && !metric.strictPassEligible,
          )
        ? 'UNRESOLVED'
        : requiredSetEmpty
          ? 'UNRESOLVED'
          : 'PASS';
  return {
    status,
    counts: {
      total: metrics.length,
      pass,
      fail,
      unresolved,
      strictPassEligible,
      requiredTotal,
      requiredPass,
      requiredFail,
      requiredUnresolved,
      historicalFail,
    },
    requiredSetEmpty,
    metrics,
  };
}

interface CandidateBindingContext {
  candidateSha: string | null;
  measurementSha: string | null;
  claimsMeasured: boolean;
  frozenEquivalence: boolean;
  measurementMode: 'CURRENT' | 'FROZEN_SOURCE_EQUIVALENT' | 'NONE';
  trustedErrors: string[];
  frozenErrors: string[];
  requiredRegressionIds: ReadonlySet<string>;
  integrity: EvidenceIntegrityInput | null;
  checksumCoverage: ReadonlySet<string>;
  cohortValidation: Map<string, string[]>;
  productionContract: boolean;
}

interface MeasurementBindingResult {
  ok: boolean;
  reasons: string[];
  contradiction: boolean;
}

function normalizeArtifactPath(relativePath: string): string {
  return path.normalize(relativePath);
}

function collectChecksumCoverage(
  integrity: EvidenceIntegrityInput | null,
  root: string,
): Set<string> {
  const covered = new Set<string>();
  if (integrity === null) return covered;
  for (const artifact of integrity.artifacts) {
    if (
      artifact.expectedSha256 !== null &&
      SHA64.test(artifact.expectedSha256)
    ) {
      covered.add(normalizeArtifactPath(artifact.path));
    }
  }
  for (const manifestEntry of integrity.checksumManifests) {
    const full = safeResolve(root, manifestEntry.path);
    if (full === null || !existsSync(full)) continue;
    let text: string;
    try {
      text = readFileSync(full, 'utf8');
    } catch {
      continue;
    }
    for (const line of text.split(/\r?\n/)) {
      const match = /^([0-9a-f]{64})  (.+)$/.exec(line);
      if (!match || !SHA64.test(match[1]!)) continue;
      const joined = manifestEntry.baseDir
        ? path.join(manifestEntry.baseDir, match[2]!)
        : match[2]!;
      if (safeResolve(root, joined) !== null) {
        covered.add(normalizeArtifactPath(joined));
      }
    }
  }
  return covered;
}

function isDocumentationOnlyPath(relativePath: string): boolean {
  const normalized = relativePath.replace(/\\/g, '/');
  return (
    normalized.startsWith('docs/') ||
    normalized.endsWith('.md') ||
    normalized.endsWith('.mdx') ||
    normalized.endsWith('.txt')
  );
}

function resolveCandidateBindingContext(
  manifest: Manifest,
  worktreeHead: string | null,
  options: EvaluationOptions,
  contract: AcceptanceContract,
): CandidateBindingContext {
  const candidate = manifest.currentCandidate;
  const trustedErrors: string[] = [];
  const frozenErrors: string[] = [];
  const candidateSha =
    candidate?.sha !== null &&
    candidate?.sha !== undefined &&
    COMMIT_SHA.test(candidate.sha)
      ? candidate.sha
      : null;
  const expected = options.expectedCandidateSha ?? null;
  if (expected !== null) {
    if (!COMMIT_SHA.test(expected)) {
      trustedErrors.push('trusted expected candidate SHA is invalid');
    } else {
      if (candidateSha !== expected) {
        trustedErrors.push(
          'current candidate SHA differs from trusted expected candidate SHA',
        );
      }
      if (worktreeHead !== expected) {
        trustedErrors.push(
          'manifest worktreeHead differs from trusted expected candidate SHA',
        );
      }
    }
  }

  const claimsMeasured = candidate?.measured === true;
  let measurementSha: string | null = claimsMeasured ? candidateSha : null;
  let frozenEquivalence = false;
  let measurementMode: CandidateBindingContext['measurementMode'] =
    claimsMeasured ? 'CURRENT' : 'NONE';
  if (candidate !== null) {
    const measuredSha =
      candidate.measuredSha !== null && COMMIT_SHA.test(candidate.measuredSha)
        ? candidate.measuredSha
        : null;
    if (claimsMeasured) {
      if (measuredSha === null) {
        measurementSha = null;
      } else if (measuredSha !== candidateSha) {
        const equivalence = options.frozenSourceEquivalence ?? null;
        const validEquivalence =
          equivalence !== null &&
          equivalence.measuredSha === measuredSha &&
          equivalence.changedPaths.length > 0 &&
          equivalence.changedPaths.every(
            (changedPath) =>
              typeof changedPath === 'string' &&
              changedPath.length > 0 &&
              isDocumentationOnlyPath(changedPath),
          );
        if (validEquivalence) {
          measurementSha = measuredSha;
          frozenEquivalence = true;
          measurementMode = 'FROZEN_SOURCE_EQUIVALENT';
        } else {
          measurementSha = null;
          measurementMode = 'NONE';
          if (equivalence !== null) {
            frozenErrors.push(
              'frozen source equivalence requires matching measuredSha and non-empty documentation-only changed paths',
            );
          }
        }
      }
    }
  }
  if (trustedErrors.length > 0 || frozenErrors.length > 0) {
    measurementSha = null;
    measurementMode = 'NONE';
  }

  return {
    candidateSha,
    measurementSha,
    claimsMeasured,
    frozenEquivalence,
    measurementMode,
    trustedErrors,
    frozenErrors,
    requiredRegressionIds: new Set(
      contract.requiredRegressionChecks.map((check) => check.id),
    ),
    integrity: manifest.integrity,
    checksumCoverage: collectChecksumCoverage(manifest.integrity, options.root),
    cohortValidation: new Map(),
    productionContract: contract.version === FH061_ACCEPTANCE_CONTRACT_VERSION,
  };
}

function reconstructR04CohortInput(identity: unknown): {
  beforeRun: Record<string, unknown>;
  afterRun: Record<string, unknown>;
  beforeFixture: unknown;
  afterFixture: unknown;
  environment: unknown;
} | null {
  if (!isRecord(identity)) return null;
  const side = (
    value: unknown,
  ): {
    run: Record<string, unknown>;
    fixture: unknown;
    runtime: unknown;
  } | null => {
    if (!isRecord(value) || !isRecord(value.conditions)) return null;
    const conditions = value.conditions;
    return {
      run: {
        protocol: conditions.measurementProtocol,
        repetitions: conditions.repetitions,
        extraColdRepetitions: conditions.extraColdRepetitions,
        targetedRepetitions: conditions.targetedRepetitions,
        browserVersion: conditions.browserVersion,
      },
      fixture: conditions.fixture,
      runtime: conditions.runtime,
    };
  };
  const before = side(identity.before);
  const after = side(identity.after);
  if (before === null || after === null) return null;
  if (canonicalJson(before.runtime) !== canonicalJson(after.runtime)) {
    return null;
  }
  return {
    beforeRun: before.run,
    afterRun: after.run,
    beforeFixture: before.fixture,
    afterFixture: after.fixture,
    environment: isRecord(before.runtime) ? before.runtime : undefined,
  };
}

function checkR04CohortArtifact(
  artifact: unknown,
  evidencePath: string,
  context: CandidateBindingContext,
): string[] {
  if (!context.productionContract) return [];
  const metadata = isRecord(artifact) ? artifact.metadata : undefined;
  const isR04Aggregate =
    isRecord(artifact) &&
    (isRecord(artifact.r04HardGates) || isRecord(metadata));
  if (!isR04Aggregate) return ['r04-cohort-metadata'];
  const cached = context.cohortValidation.get(evidencePath);
  if (cached !== undefined) return cached;
  const reasons: string[] = [];
  for (const reason of validateR04CohortMetadata(metadata).reasons) {
    reasons.push(`r04-cohort-${reason}`);
  }
  if (isRecord(metadata)) {
    const reconstructed = reconstructR04CohortInput(metadata.cohortIdentity);
    if (reconstructed === null) {
      reasons.push('r04-cohort-recompute-unavailable');
    } else {
      const recomputed = deriveR04CohortIdentity(reconstructed);
      if (
        canonicalJson(recomputed) !== canonicalJson(metadata.cohortIdentity)
      ) {
        reasons.push('r04-cohort-recompute-mismatch');
      }
      if (recomputed.cohort !== metadata.cohort) {
        reasons.push('r04-cohort-digest-mismatch');
      }
      if (!recomputed.comparable) {
        reasons.push('r04-cohort-not-comparable');
      }
    }
  }
  const unique = [...new Set(reasons)];
  context.cohortValidation.set(evidencePath, unique);
  return unique;
}

function checkMeasurementBinding(
  ref: MetricRef,
  expectedRole: string,
  expectedSha: string | null,
  commitPointer: '/metadata/after/commit' | '/metadata/before/commit',
  loader: EvidenceLoader,
  context: CandidateBindingContext,
): MeasurementBindingResult {
  const reasons: string[] = [];
  let contradiction = false;
  if (ref.role !== expectedRole) {
    reasons.push('measurement-role-mismatch');
    contradiction = true;
  }
  if (ref.cohort === null) {
    reasons.push('measurement-cohort-missing');
    contradiction = true;
  }
  if (ref.sha === null || !COMMIT_SHA.test(ref.sha)) {
    reasons.push('measurement-sha-missing-or-invalid');
    contradiction = true;
  } else if (
    expectedRole !== 'baseline' &&
    (expectedSha === null || ref.sha !== expectedSha)
  ) {
    reasons.push('current-regression-sha-mismatch');
  }
  if (ref.evidencePath === '') {
    reasons.push('measurement-evidence-missing');
    contradiction = true;
    return { ok: false, reasons, contradiction };
  }
  if (!context.checksumCoverage.has(normalizeArtifactPath(ref.evidencePath))) {
    reasons.push('measurement-evidence-checksum-uncovered');
  }
  const loaded = loader.readJson(ref.evidencePath);
  if (!loaded.ok) {
    reasons.push('measurement-evidence-unreadable');
    contradiction = true;
    return { ok: false, reasons, contradiction };
  }
  const commitValue = resolvePointer(loaded.value, commitPointer);
  if (!commitValue.found || typeof commitValue.value !== 'string') {
    reasons.push('authoritative-commit-metadata-missing');
    contradiction = true;
  } else if (ref.sha !== null && commitValue.value !== ref.sha) {
    reasons.push('authoritative-commit-mismatch');
    contradiction = true;
  }
  const cohortValue = resolvePointer(loaded.value, '/metadata/cohort');
  if (
    ref.cohort !== null &&
    (!cohortValue.found ||
      typeof cohortValue.value !== 'string' ||
      cohortValue.value !== ref.cohort)
  ) {
    reasons.push('measurement-cohort-mismatch');
    contradiction = true;
  }
  const cohortReasons = checkR04CohortArtifact(
    loaded.value,
    ref.evidencePath,
    context,
  );
  if (cohortReasons.length > 0) {
    reasons.push(...cohortReasons);
    contradiction = true;
  }
  const binding = context.integrity
    ? context.integrity.shaBindings.find(
        (entry) =>
          entry.evidencePath === ref.evidencePath &&
          entry.pointer === commitPointer,
      )
    : undefined;
  if (
    binding === undefined ||
    ref.sha === null ||
    binding.expectedSha !== ref.sha
  ) {
    reasons.push('authoritative-sha-binding-missing');
    contradiction = true;
  }
  return { ok: reasons.length === 0, reasons, contradiction };
}

function evaluateRegressions(
  manifest: Manifest,
  loader: EvidenceLoader,
  issues: EvidenceIssue[],
  requireShaBinding: boolean,
  bindings: ReadonlySet<string>,
  contract: AcceptanceContract,
  bindingContext: CandidateBindingContext,
  enforceTrustedPointers: boolean,
): EvaluationResult['performanceRegression'] {
  const metrics: RegressionMetricResult[] = [];
  let pass = 0;
  let fail = 0;
  let unresolved = 0;
  let investigate = 0;
  let investigateResolved = 0;
  let mandatoryPass = 0;
  let mandatoryFail = 0;
  let mandatoryUnresolved = 0;
  let mandatoryInvestigate = 0;
  for (const check of manifest.regressions) {
    const reasons: string[] = [];
    const mandatory = bindingContext.requiredRegressionIds.has(check.id);
    const trustedScope = enforceTrustedPointers
      ? resolveTrustedScope(contract, check.id, 'regression')
      : null;
    if (enforceTrustedPointers) {
      if (trustedScope === null) {
        reasons.push('metric-identity-untrusted');
        issues.push({
          kind: 'metric-identity',
          detail: `${check.id} has no trusted acceptance-contract metric identity`,
        });
      } else {
        const trustedCheckScope = validateScope(trustedScope, check.scope);
        if (!trustedCheckScope.ok) {
          reasons.push('scope-mismatch');
          issues.push({
            kind: 'scope-mismatch',
            detail: `${check.id} scope differs from the trusted acceptance-contract scope`,
          });
        }
      }
    }
    const baseline = readMetric(
      loader,
      issues,
      check.baseline,
      check.id,
      'baseline',
      requireShaBinding,
      bindings,
      trustedScope,
      enforceTrustedPointers,
    );
    const candidate = readMetric(
      loader,
      issues,
      check.candidate,
      check.id,
      'candidate',
      requireShaBinding,
      bindings,
      trustedScope,
      enforceTrustedPointers,
    );
    reasons.push(...baseline.reasons, ...candidate.reasons);
    const pointerFamilyMismatch =
      enforceTrustedPointers &&
      metricPointerFamily(check.baseline.pointer, 'baseline') !==
        metricPointerFamily(check.candidate.pointer, 'candidate');
    if (pointerFamilyMismatch) {
      reasons.push('metric-pointer-source-mismatch');
      issues.push({
        kind: 'metric-pointer-family',
        path: check.candidate.evidencePath,
        detail: `${check.id}: baseline pointer ${check.baseline.pointer} and candidate pointer ${check.candidate.pointer} use different metric sources`,
      });
    }
    const expectedScope = enforceTrustedPointers ? trustedScope : check.scope;
    const scopeExpected =
      expectedScope === null
        ? { ok: false, detail: 'trusted scope missing' }
        : validateScope(expectedScope, check.baseline.scope);
    const scopeCandidate =
      expectedScope === null
        ? { ok: false, detail: 'trusted scope missing' }
        : validateScope(expectedScope, check.candidate.scope);
    if (!scopeExpected.ok || !scopeCandidate.ok) {
      reasons.push('scope-mismatch');
    }
    if (check.policyKindInvalid) {
      reasons.push('policy-kind-unrecognized');
      issues.push({
        kind: 'policy-invalid',
        detail: `${check.id} regression policy kind is not recognized; policy cannot be applied`,
      });
    }
    if (check.dispositionInvalid) {
      reasons.push('disposition-invalid');
    }
    let measurementBinding: RegressionMetricResult['measurementBinding'] =
      'NOT_REQUIRED';
    if (mandatory) {
      const baselineBinding = checkMeasurementBinding(
        check.baseline,
        'baseline',
        null,
        '/metadata/before/commit',
        loader,
        bindingContext,
      );
      const candidateBinding = checkMeasurementBinding(
        check.candidate,
        'current-candidate',
        bindingContext.measurementSha,
        '/metadata/after/commit',
        loader,
        bindingContext,
      );
      const bindingReasons = [
        ...baselineBinding.reasons,
        ...candidateBinding.reasons,
      ];
      if (
        check.baseline.cohort !== null &&
        check.candidate.cohort !== null &&
        check.baseline.cohort !== check.candidate.cohort
      ) {
        bindingReasons.push('measurement-cohort-mismatch');
      }
      if (bindingReasons.length > 0) {
        reasons.push(...new Set(bindingReasons));
        measurementBinding = 'UNBOUND';
        if (bindingContext.claimsMeasured) {
          issues.push({
            kind: 'candidate-evidence-binding',
            path: check.candidate.evidencePath,
            detail: `${check.id}: ${[...new Set(bindingReasons)].join(', ')}`,
          });
        }
      } else {
        measurementBinding = 'BOUND';
      }
    }
    const inputsUsable =
      baseline.value !== null &&
      candidate.value !== null &&
      scopeExpected.ok &&
      scopeCandidate.ok &&
      baseline.reasons.length === 0 &&
      candidate.reasons.length === 0 &&
      !pointerFamilyMismatch &&
      !check.policyKindInvalid &&
      (!mandatory || measurementBinding === 'BOUND');
    let delta: number | null = null;
    let deltaPct: number | null = null;
    if (baseline.value !== null && candidate.value !== null) {
      delta = candidate.value - baseline.value;
      deltaPct = baseline.value === 0 ? null : (delta / baseline.value) * 100;
    }
    let verdict: Verdict = 'UNRESOLVED';
    if (inputsUsable) {
      const baseValue = baseline.value as number;
      const candValue = candidate.value as number;
      if (check.policySource === null) {
        reasons.push(
          check.policyMaxIncreasePct === null &&
            check.policyInvestigateMaxIncreasePct === null
            ? 'policy-unresolved'
            : 'policy-source-missing',
        );
        verdict = 'UNRESOLVED';
      } else if (check.policyKind === 'authorization-get') {
        if (candValue <= baseValue) {
          verdict = 'PASS';
        } else {
          verdict = 'FAIL';
          if (baseValue === 0) reasons.push('authorization-get-zero-increase');
          else reasons.push('authorization-get-increase');
        }
      } else if (baseValue === 0) {
        if (candValue === 0) {
          reasons.push('baseline-zero-unchanged');
          verdict = 'PASS';
        } else {
          reasons.push('baseline-zero-positive-candidate');
          verdict = 'UNRESOLVED';
        }
      } else if (check.policyKind === 'sql-calls') {
        if (
          check.policyInvestigateMaxIncreasePct === null ||
          check.policyInvestigateMaxIncreasePct < 0 ||
          check.policyInvestigateMaxIncreasePct > 100
        ) {
          reasons.push('policy-unresolved');
          verdict = 'UNRESOLVED';
        } else if (candValue <= baseValue) {
          verdict = 'PASS';
        } else if (
          deltaPct !== null &&
          deltaPct > check.policyInvestigateMaxIncreasePct
        ) {
          verdict = 'FAIL';
        } else {
          verdict = 'INVESTIGATE';
        }
      } else if (
        check.policyMaxIncreasePct === null ||
        check.policyMaxIncreasePct < 0
      ) {
        reasons.push('policy-unresolved');
        verdict = 'UNRESOLVED';
      } else if (deltaPct !== null && deltaPct > check.policyMaxIncreasePct) {
        verdict =
          check.policyOnExceed === 'INVESTIGATE' ? 'INVESTIGATE' : 'FAIL';
      } else {
        verdict = 'PASS';
      }
    }
    let effectiveVerdict: Verdict = verdict;
    let investigateBlocking = false;
    if (verdict === 'INVESTIGATE') {
      if (check.disposition !== null) {
        effectiveVerdict = check.disposition.outcome;
        investigateResolved += 1;
        reasons.push(
          `investigate-resolved-${check.disposition.outcome.toLowerCase()}`,
        );
      } else {
        investigateBlocking = true;
        reasons.push('investigate-disposition-required');
      }
    }
    if (effectiveVerdict === 'PASS') pass += 1;
    else if (effectiveVerdict === 'FAIL') fail += 1;
    else if (effectiveVerdict === 'INVESTIGATE') investigate += 1;
    else unresolved += 1;
    if (mandatory) {
      if (effectiveVerdict === 'PASS') mandatoryPass += 1;
      else if (effectiveVerdict === 'FAIL') mandatoryFail += 1;
      else if (effectiveVerdict === 'INVESTIGATE') mandatoryInvestigate += 1;
      else mandatoryUnresolved += 1;
    }
    metrics.push({
      id: check.id,
      label: check.label,
      scope: check.scope,
      baselineSha: baseline.sha ?? check.baseline.sha,
      candidateSha: candidate.sha ?? check.candidate.sha,
      baselineValue: baseline.value,
      candidateValue: candidate.value,
      delta,
      deltaPct,
      policyKind: check.policyKind,
      policyMaxIncreasePct: check.policyMaxIncreasePct,
      policyInvestigateMaxIncreasePct: check.policyInvestigateMaxIncreasePct,
      policyOnExceed: check.policyOnExceed,
      policySource: check.policySource,
      disposition: check.disposition,
      effectiveVerdict,
      investigateBlocking,
      verdict,
      mandatory,
      measurementBinding,
      reasons,
    });
  }
  const mandatoryTotal =
    mandatoryPass + mandatoryFail + mandatoryUnresolved + mandatoryInvestigate;
  const status: Verdict =
    mandatoryFail > 0
      ? 'FAIL'
      : mandatoryUnresolved > 0 || mandatoryTotal === 0
        ? 'UNRESOLVED'
        : mandatoryInvestigate > 0
          ? 'INVESTIGATE'
          : 'PASS';
  return {
    status,
    counts: {
      total: metrics.length,
      pass,
      fail,
      unresolved,
      investigate,
      investigateResolved,
      mandatoryTotal,
      mandatoryPass,
      mandatoryFail,
      mandatoryUnresolved,
      mandatoryInvestigate,
    },
    metrics,
  };
}

function evaluateIntegrity(
  integrity: EvidenceIntegrityInput | null,
  loader: EvidenceLoader,
  root: string,
  issues: EvidenceIssue[],
): EvaluationResult['evidenceIntegrity'] {
  const checks: EvidenceCheck[] = [];
  const allIssues = [...issues];
  if (integrity === null) {
    allIssues.push({
      kind: 'integrity-input-missing',
      detail: 'evidenceIntegrity block is missing; cannot claim integrity PASS',
    });
    return { status: 'UNRESOLVED', checks, issues: allIssues };
  }
  if (
    integrity.required &&
    integrity.checksumManifests.length === 0 &&
    integrity.artifacts.length === 0 &&
    integrity.shaBindings.length === 0
  ) {
    allIssues.push({
      kind: 'integrity-checks-missing',
      detail: 'evidence integrity is required but no checks are configured',
    });
  }
  for (const malformed of integrity.malformed) {
    allIssues.push({
      kind: 'integrity-entry-malformed',
      detail: malformed,
    });
    checks.push({
      kind: 'integrity-entry',
      path: '(manifest)',
      status: 'FAIL',
      detail: malformed,
    });
  }
  for (const manifestEntry of integrity.checksumManifests) {
    const full = safeResolve(root, manifestEntry.path);
    if (full === null || !existsSync(full)) {
      const detail = 'checksum manifest missing or outside root';
      allIssues.push({
        kind: 'checksum-manifest',
        path: manifestEntry.path,
        detail,
      });
      checks.push({
        kind: 'checksum-manifest',
        path: manifestEntry.path,
        status: 'FAIL',
        detail,
      });
      continue;
    }
    let manifestText: string;
    try {
      manifestText = readFileSync(full, 'utf8');
    } catch (error) {
      const detail = `checksum manifest unreadable: ${error instanceof Error ? error.message : String(error)}`;
      allIssues.push({
        kind: 'checksum-manifest',
        path: manifestEntry.path,
        detail,
      });
      checks.push({
        kind: 'checksum-manifest',
        path: manifestEntry.path,
        status: 'FAIL',
        detail,
      });
      continue;
    }
    const lines = manifestText.split(/\r?\n/).filter((line) => line.length > 0);
    if (lines.length === 0) {
      allIssues.push({
        kind: 'checksum-manifest',
        path: manifestEntry.path,
        detail: 'checksum manifest is empty',
      });
      checks.push({
        kind: 'checksum-manifest',
        path: manifestEntry.path,
        status: 'FAIL',
        detail: 'empty',
      });
      continue;
    }
    let failed = 0;
    for (const line of lines) {
      const match = /^([0-9a-f]{64})  (.+)$/.exec(line);
      if (!match) {
        failed += 1;
        allIssues.push({
          kind: 'checksum-manifest-line',
          path: manifestEntry.path,
          detail: `malformed line: ${line.slice(0, 80)}`,
        });
        continue;
      }
      const expectedHash = match[1]!;
      const artifactPath = match[2]!;
      const joined = manifestEntry.baseDir
        ? path.join(manifestEntry.baseDir, artifactPath)
        : artifactPath;
      const artifactFull = safeResolve(root, joined);
      if (artifactFull === null || !existsSync(artifactFull)) {
        failed += 1;
        allIssues.push({
          kind: 'artifact-missing',
          path: artifactPath,
          detail: 'listed in checksum manifest but missing',
        });
        continue;
      }
      let artifactBytes: Buffer;
      try {
        artifactBytes = readFileSync(artifactFull);
      } catch (error) {
        failed += 1;
        allIssues.push({
          kind: 'artifact-unreadable',
          path: artifactPath,
          detail: error instanceof Error ? error.message : String(error),
        });
        continue;
      }
      const actual = sha256(artifactBytes);
      if (actual !== expectedHash) {
        failed += 1;
        allIssues.push({
          kind: 'artifact-checksum',
          path: artifactPath,
          detail: `expected ${expectedHash}, got ${actual}`,
        });
      }
    }
    checks.push({
      kind: 'checksum-manifest',
      path: manifestEntry.path,
      status: failed === 0 ? 'PASS' : 'FAIL',
      detail:
        failed === 0
          ? `${lines.length} files verified`
          : `${failed}/${lines.length} entries failed`,
    });
  }
  for (const artifact of integrity.artifacts) {
    const full = safeResolve(root, artifact.path);
    if (full === null || !existsSync(full)) {
      const detail = 'artifact missing or outside root';
      allIssues.push({ kind: 'artifact-missing', path: artifact.path, detail });
      checks.push({
        kind: 'artifact',
        path: artifact.path,
        status: 'FAIL',
        detail,
      });
      continue;
    }
    if (artifact.expectedSha256 === null) {
      if (integrity.required) {
        const detail = 'required artifact has no expected checksum';
        allIssues.push({
          kind: 'artifact-checksum-missing',
          path: artifact.path,
          detail,
        });
        checks.push({
          kind: 'artifact',
          path: artifact.path,
          status: 'FAIL',
          detail,
        });
        continue;
      }
      checks.push({
        kind: 'artifact',
        path: artifact.path,
        status: 'PASS',
        detail: 'exists (no checksum required)',
      });
      continue;
    }
    if (!SHA64.test(artifact.expectedSha256)) {
      const detail = 'expected checksum is not a 64-hex sha256';
      allIssues.push({
        kind: 'artifact-checksum-format',
        path: artifact.path,
        detail,
      });
      checks.push({
        kind: 'artifact',
        path: artifact.path,
        status: 'FAIL',
        detail,
      });
      continue;
    }
    let artifactBytes: Buffer;
    try {
      artifactBytes = readFileSync(full);
    } catch (error) {
      const detail = `artifact unreadable: ${error instanceof Error ? error.message : String(error)}`;
      allIssues.push({
        kind: 'artifact-unreadable',
        path: artifact.path,
        detail,
      });
      checks.push({
        kind: 'artifact',
        path: artifact.path,
        status: 'FAIL',
        detail,
      });
      continue;
    }
    const actual = sha256(artifactBytes);
    const ok = actual === artifact.expectedSha256;
    if (!ok) {
      allIssues.push({
        kind: 'artifact-checksum',
        path: artifact.path,
        detail: `expected ${artifact.expectedSha256}, got ${actual}`,
      });
    }
    checks.push({
      kind: 'artifact',
      path: artifact.path,
      status: ok ? 'PASS' : 'FAIL',
      detail: ok ? 'sha256 verified' : 'sha256 mismatch',
    });
  }
  for (const binding of integrity.shaBindings) {
    if (!COMMIT_SHA.test(binding.expectedSha)) {
      const detail = 'expected SHA is not a 40-hex commit';
      allIssues.push({
        kind: 'sha-binding-format',
        path: binding.evidencePath,
        detail,
      });
      checks.push({
        kind: 'sha-binding',
        path: binding.evidencePath,
        status: 'FAIL',
        detail,
      });
      continue;
    }
    const loaded = loader.readJson(binding.evidencePath);
    if (!loaded.ok) {
      allIssues.push({
        kind: 'sha-binding-read',
        path: binding.evidencePath,
        detail: loaded.detail,
      });
      checks.push({
        kind: 'sha-binding',
        path: binding.evidencePath,
        status: 'FAIL',
        detail: loaded.detail,
      });
      continue;
    }
    const resolved = resolvePointer(loaded.value, binding.pointer);
    if (!resolved.found || typeof resolved.value !== 'string') {
      const detail = `pointer ${binding.pointer} did not resolve to a string`;
      allIssues.push({
        kind: 'sha-binding-pointer',
        path: binding.evidencePath,
        detail,
      });
      checks.push({
        kind: 'sha-binding',
        path: binding.evidencePath,
        status: 'FAIL',
        detail,
      });
      continue;
    }
    const ok = resolved.value === binding.expectedSha;
    if (!ok) {
      allIssues.push({
        kind: 'sha-binding-mismatch',
        path: binding.evidencePath,
        detail: `expected ${binding.expectedSha}, got ${resolved.value}`,
      });
    }
    checks.push({
      kind: 'sha-binding',
      path: binding.evidencePath,
      status: ok ? 'PASS' : 'FAIL',
      detail: ok ? 'commit binding verified' : 'commit binding mismatch',
    });
  }
  return {
    status: allIssues.length > 0 ? 'FAIL' : 'PASS',
    checks,
    issues: allIssues,
  };
}

function evaluateCurrentCandidate(
  candidate: CurrentCandidateInput | null,
  worktreeHead: string | null,
  contract: AcceptanceContract,
  contractStatus: Verdict,
  evidenceIntegrityStatus: Verdict,
  performanceRegression: EvaluationResult['performanceRegression'],
  bindingContext: CandidateBindingContext,
): EvaluationResult['currentCandidateApplicability'] {
  if (candidate === null) {
    return {
      status: 'REVALIDATION_REQUIRED',
      sha: null,
      measuredSha: null,
      measurementSha: null,
      measurementMode: 'NONE',
      comparability: null,
      rationale: null,
      reasons: ['currentCandidate block missing'],
    };
  }
  const reasons: string[] = [];
  if (candidate.sha === null || !COMMIT_SHA.test(candidate.sha)) {
    reasons.push('current candidate SHA missing or invalid');
  }
  if (worktreeHead === null || !COMMIT_SHA.test(worktreeHead)) {
    reasons.push('manifest worktreeHead missing or invalid');
  } else if (candidate.sha !== null && candidate.sha !== worktreeHead) {
    reasons.push('current candidate SHA differs from manifest worktreeHead');
  }
  reasons.push(...bindingContext.trustedErrors, ...bindingContext.frozenErrors);
  if (!candidate.measured) {
    reasons.push('current candidate has not been measured');
  }
  if (
    candidate.measuredSha === null ||
    !COMMIT_SHA.test(candidate.measuredSha)
  ) {
    reasons.push('measured candidate SHA missing or invalid');
  } else if (
    candidate.sha !== null &&
    candidate.measuredSha !== candidate.sha &&
    !bindingContext.frozenEquivalence
  ) {
    reasons.push('measured SHA differs from current candidate SHA');
  }
  if (candidate.comparability !== 'COMPARABLE') {
    reasons.push(
      `measurement comparability is ${candidate.comparability ?? 'missing'}`,
    );
  }
  if (contractStatus !== 'PASS') {
    reasons.push('acceptance contract validation failed');
  }
  if (evidenceIntegrityStatus !== 'PASS') {
    reasons.push(`evidence integrity is ${evidenceIntegrityStatus}`);
  }
  const unboundRequired = contract.requiredRegressionChecks
    .filter((requirement) => {
      const metric = performanceRegression.metrics.find(
        (entry) => entry.id === requirement.id,
      );
      return (
        metric === undefined ||
        !metric.mandatory ||
        metric.measurementBinding !== 'BOUND'
      );
    })
    .map((requirement) => requirement.id);
  if (unboundRequired.length > 0) {
    reasons.push(
      `required current measurement evidence not bound to candidate SHA (${unboundRequired.length}): ${unboundRequired.join(', ')}`,
    );
  }
  if (reasons.length === 0) {
    return {
      status: 'APPLICABLE',
      sha: candidate.sha,
      measuredSha: candidate.measuredSha,
      measurementSha: bindingContext.measurementSha,
      measurementMode: bindingContext.measurementMode,
      comparability: candidate.comparability,
      rationale: candidate.rationale,
      reasons: [],
    };
  }
  return {
    status: 'REVALIDATION_REQUIRED',
    sha: candidate.sha,
    measuredSha: candidate.measuredSha,
    measurementSha: bindingContext.measurementSha,
    measurementMode: bindingContext.measurementMode,
    comparability: candidate.comparability,
    rationale: candidate.rationale,
    reasons,
  };
}

export function evaluateManifest(
  rawManifest: unknown,
  options: EvaluationOptions = { root: process.cwd() },
): EvaluationResult {
  const root = path.resolve(options.root);
  const resolvedOptions: EvaluationOptions = { ...options, root };
  const manifest = parseManifest(rawManifest);
  const contract = options.acceptanceContract ?? FH061_ACCEPTANCE_CONTRACT;
  const loader = new EvidenceLoader(root);
  const issues: EvidenceIssue[] = [];
  const contractValidation: ContractValidationIssue[] =
    validateAcceptanceContract(
      {
        contractVersion: manifest.contractVersion,
        contractVersionDeclared: manifest.contractVersionDeclared,
        targets: manifest.targets.map((target) => ({
          id: target.id,
          classification: target.classification,
          scope: target.scope,
          thresholdMinReduction: target.thresholdMinReduction,
        })),
        regressions: manifest.regressions.map((regression) => ({
          id: regression.id,
          scope: regression.scope,
          policyKind: regression.policyKind,
          policyMaxIncreasePct: regression.policyMaxIncreasePct,
          policyInvestigateMaxIncreasePct:
            regression.policyInvestigateMaxIncreasePct,
          policyOnExceed: regression.policyOnExceed,
          policySource: regression.policySource,
        })),
      },
      contract,
    );
  const contractIssues: EvidenceIssue[] = contractValidation.map((issue) => ({
    kind: issue.kind,
    detail: issue.detail,
  }));
  issues.push(...contractIssues);
  const provenanceRecord = isRecord(manifest.provenance)
    ? manifest.provenance
    : null;
  const worktreeHead = provenanceRecord
    ? asString(provenanceRecord.worktreeHead)
    : null;
  const bindingContext = resolveCandidateBindingContext(
    manifest,
    worktreeHead,
    resolvedOptions,
    contract,
  );
  if (bindingContext.trustedErrors.length > 0) {
    issues.push({
      kind: 'candidate-binding-trusted-mismatch',
      detail: bindingContext.trustedErrors.join('; '),
    });
  }
  if (bindingContext.frozenErrors.length > 0) {
    issues.push({
      kind: 'frozen-source-equivalence-invalid',
      detail: bindingContext.frozenErrors.join('; '),
    });
  }
  const requireShaBinding = manifest.integrity
    ? manifest.integrity.required
    : false;
  const bindings = new Set<string>();
  if (manifest.integrity) {
    for (const binding of manifest.integrity.shaBindings) {
      bindings.add(`${binding.evidencePath}\u0000${binding.expectedSha}`);
    }
  }
  const enforceTrustedPointers =
    contract.version === FH061_ACCEPTANCE_CONTRACT_VERSION;
  const historicalOptimization = evaluateHistoricalTargets(
    manifest,
    loader,
    issues,
    requireShaBinding,
    bindings,
    contract,
    enforceTrustedPointers,
  );
  const historicalIntegrityIssues = issues.splice(0, issues.length);
  const performanceRegression = evaluateRegressions(
    manifest,
    loader,
    issues,
    requireShaBinding,
    bindings,
    contract,
    bindingContext,
    enforceTrustedPointers,
  );
  const regressionIntegrityIssues = issues.splice(0, issues.length);
  const combinedIssues = [
    ...contractIssues,
    ...historicalIntegrityIssues,
    ...regressionIntegrityIssues,
  ];
  const evidenceIntegrity = evaluateIntegrity(
    manifest.integrity,
    loader,
    root,
    combinedIssues,
  );
  const contractStatus: Verdict =
    contractValidation.length === 0 ? 'PASS' : 'FAIL';
  const supplementaryPaths = [
    ...new Set(
      manifest.regressions
        .map((check) => check.candidate.evidencePath)
        .filter((evidencePath) => evidencePath !== ''),
    ),
  ];
  const supplementaryChecks: SupplementaryPerformanceResult['checks'] = [];
  const supplementaryIssues: string[] = [];
  let supplementaryApplicable = false;
  let supplementaryUnreadable = false;
  for (const evidencePath of supplementaryPaths) {
    const loaded = loader.readJson(evidencePath);
    if (!loaded.ok) {
      supplementaryUnreadable = true;
      supplementaryIssues.push(`${evidencePath}: ${loaded.detail}`);
      continue;
    }
    const result = evaluateSupplementaryHardGates(loaded.value);
    if (result.status === 'NOT_APPLICABLE') continue;
    supplementaryApplicable = true;
    supplementaryChecks.push(...result.checks);
    supplementaryIssues.push(
      ...result.issues.map((issue) => `${evidencePath}: ${issue}`),
    );
  }
  const supplementaryPerformance: SupplementaryPerformanceResult =
    supplementaryUnreadable || supplementaryApplicable
      ? {
          status:
            !supplementaryUnreadable &&
            supplementaryChecks.length > 0 &&
            supplementaryChecks.every((check) => check.status === 'PASS')
              ? 'PASS'
              : 'FAIL',
          checks: supplementaryChecks,
          issues: supplementaryIssues,
        }
      : { status: 'NOT_APPLICABLE', checks: [], issues: [] };
  const supplementaryStatus: Verdict =
    supplementaryPerformance.status === 'NOT_APPLICABLE'
      ? 'PASS'
      : supplementaryPerformance.status;
  const currentCandidateApplicability = evaluateCurrentCandidate(
    manifest.currentCandidate,
    worktreeHead,
    contract,
    contractStatus,
    evidenceIntegrity.status,
    performanceRegression,
    bindingContext,
  );

  const mandatoryCheckCount =
    historicalOptimization.counts.requiredTotal +
    performanceRegression.counts.mandatoryTotal;
  const hasFail =
    historicalOptimization.status === 'FAIL' ||
    performanceRegression.status === 'FAIL' ||
    evidenceIntegrity.status === 'FAIL' ||
    contractStatus === 'FAIL' ||
    supplementaryStatus === 'FAIL';
  const allPass =
    mandatoryCheckCount > 0 &&
    contractStatus === 'PASS' &&
    historicalOptimization.status === 'PASS' &&
    performanceRegression.status === 'PASS' &&
    evidenceIntegrity.status === 'PASS' &&
    supplementaryStatus === 'PASS' &&
    currentCandidateApplicability.status === 'APPLICABLE';
  const strictVerdict: Verdict = hasFail
    ? 'FAIL'
    : allPass
      ? 'PASS'
      : 'UNRESOLVED';

  let inputSha: string | null = null;
  const inputPath: string | null = options.inputPath ?? null;
  if (inputPath !== null) {
    const full = safeResolve(root, inputPath);
    if (full !== null && existsSync(full)) {
      inputSha = sha256(readFileSync(full));
    }
  }
  return {
    schemaVersion: 2,
    evaluator: { name: 'caching-closure-semantic-gate', version: '1.2.1' },
    input: {
      path: inputPath,
      sha256: inputSha,
      schemaVersion: manifest.schemaVersion,
      provenance: manifest.provenance,
    },
    historicalOptimization,
    performanceRegression,
    acceptanceContract: {
      version: contract.version,
      status: contractStatus,
      issues: contractIssues,
    },
    evidenceIntegrity: {
      status: evidenceIntegrity.status,
      checks: evidenceIntegrity.checks,
      issues: evidenceIntegrity.issues,
    },
    supplementaryPerformance,
    currentCandidateApplicability,
    strictVerdict,
    strictPass: strictVerdict === 'PASS',
  };
}

function formatPercent(value: number | null): string {
  return value === null ? 'n/a' : `${value.toFixed(2)}%`;
}

export function formatHuman(result: EvaluationResult): string {
  const lines: string[] = [];
  lines.push(
    `caching-closure semantic gate: ${result.strictVerdict} (strict=${result.strictPass})`,
  );
  lines.push(
    `supplementaryPerformance: ${result.supplementaryPerformance.status} (${result.supplementaryPerformance.checks.map((check) => `${check.id}=${check.status}`).join(', ') || 'none'})`,
  );
  lines.push(
    `supplementaryPerformance: ${result.supplementaryPerformance.status} (${result.supplementaryPerformance.checks.map((check) => `${check.id}=${check.status}`).join(', ') || 'none'})`,
  );
  lines.push(
    `historicalOptimization: ${result.historicalOptimization.status} (requiredTotal=${result.historicalOptimization.counts.requiredTotal}, requiredPass=${result.historicalOptimization.counts.requiredPass}, requiredFail=${result.historicalOptimization.counts.requiredFail}, requiredUnresolved=${result.historicalOptimization.counts.requiredUnresolved}, historicalFail=${result.historicalOptimization.counts.historicalFail}, pass=${result.historicalOptimization.counts.pass}, fail=${result.historicalOptimization.counts.fail}, unresolved=${result.historicalOptimization.counts.unresolved})`,
  );
  for (const metric of result.historicalOptimization.metrics) {
    lines.push(
      `- ${metric.id} [${metric.classification ?? 'invalid'}${metric.blocking ? '' : ' non-blocking'}]: ${metric.verdict} ${metric.baselineValue ?? 'n/a'} -> ${metric.candidateValue ?? 'n/a'} (${formatPercent(metric.reductionPct)} reduction, threshold >=${metric.thresholdMinReduction === null ? 'n/a' : `${(metric.thresholdMinReduction * 100).toFixed(0)}%`}) [${metric.comparability ?? 'missing'}]${metric.originalVerdict ? ` original=${metric.originalVerdict}` : ''}`,
    );
  }
  lines.push(
    `performanceRegression: ${result.performanceRegression.status} (pass=${result.performanceRegression.counts.pass}, fail=${result.performanceRegression.counts.fail}, unresolved=${result.performanceRegression.counts.unresolved}, investigate=${result.performanceRegression.counts.investigate}, investigateResolved=${result.performanceRegression.counts.investigateResolved}, mandatory=${result.performanceRegression.counts.mandatoryTotal}, mandatoryPass=${result.performanceRegression.counts.mandatoryPass}, mandatoryFail=${result.performanceRegression.counts.mandatoryFail}, mandatoryUnresolved=${result.performanceRegression.counts.mandatoryUnresolved}, mandatoryInvestigate=${result.performanceRegression.counts.mandatoryInvestigate})`,
  );
  for (const metric of result.performanceRegression.metrics) {
    lines.push(
      `- ${metric.id} [${metric.policyKind}]: ${metric.verdict} ${metric.baselineValue ?? 'n/a'} -> ${metric.candidateValue ?? 'n/a'} (${metric.deltaPct === null ? 'n/a' : `${metric.deltaPct >= 0 ? '+' : ''}${metric.deltaPct.toFixed(2)}%`}) policy=${metric.policyMaxIncreasePct ?? 'n/a'}${metric.policyInvestigateMaxIncreasePct === null ? '' : ` investigate<=${metric.policyInvestigateMaxIncreasePct}%`}${metric.investigateBlocking ? ' blocking' : ''}`,
    );
  }
  lines.push(
    `evidenceIntegrity: ${result.evidenceIntegrity.status} (checks=${result.evidenceIntegrity.checks.length}, issues=${result.evidenceIntegrity.issues.length})`,
  );
  for (const issue of result.evidenceIntegrity.issues) {
    lines.push(
      `! ${issue.kind}${issue.path ? ` ${issue.path}` : ''}: ${issue.detail}`,
    );
  }
  lines.push(
    `acceptanceContract: ${result.acceptanceContract.status} (${result.acceptanceContract.version}, issues=${result.acceptanceContract.issues.length})`,
  );
  for (const issue of result.acceptanceContract.issues) {
    lines.push(`! ${issue.kind}: ${issue.detail}`);
  }
  lines.push(
    `currentCandidateApplicability: ${result.currentCandidateApplicability.status} (mode=${result.currentCandidateApplicability.measurementMode}, measurementSha=${result.currentCandidateApplicability.measurementSha ?? 'n/a'})${result.currentCandidateApplicability.reasons.length > 0 ? ` (${result.currentCandidateApplicability.reasons.join('; ')})` : ''}`,
  );
  return lines.join('\n');
}

function parseArgs(argv: string[]): {
  root: string;
  input: string;
  jsonOut: string | null;
  jsonOnly: boolean;
  expectedCandidateSha: string | null;
  frozenEquivalencePath: string | null;
} {
  let root = process.cwd();
  let input =
    'docs/chore/caching-refinement/final-housekeeping/benchmark-inputs.json';
  let jsonOut: string | null = null;
  let jsonOnly = false;
  let expectedCandidateSha: string | null = null;
  let frozenEquivalencePath: string | null = null;
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]!;
    if (arg === '--root') {
      root = argv[++index] ?? root;
    } else if (arg === '--input') {
      input = argv[++index] ?? input;
    } else if (arg === '--json-out') {
      jsonOut = argv[++index] ?? null;
    } else if (arg === '--json') {
      jsonOnly = true;
    } else if (arg === '--expected-candidate') {
      expectedCandidateSha = argv[++index] ?? null;
      if (expectedCandidateSha === null) {
        console.error('semantic-gate: --expected-candidate requires a SHA');
        process.exit(2);
      }
    } else if (arg === '--frozen-equivalence') {
      frozenEquivalencePath = argv[++index] ?? null;
      if (frozenEquivalencePath === null) {
        console.error(
          'semantic-gate: --frozen-equivalence requires a JSON file',
        );
        process.exit(2);
      }
    } else if (arg === '--help' || arg === '-h') {
      console.log(
        'Usage: bun scripts/benchmark/caching-closure/evaluate.ts --input <manifest.json> [--json-out <result.json>] [--json] [--root <dir>] [--expected-candidate <sha>] [--frozen-equivalence <trusted-equivalence.json>]',
      );
      process.exit(0);
    }
  }
  return {
    root,
    input,
    jsonOut,
    jsonOnly,
    expectedCandidateSha,
    frozenEquivalencePath,
  };
}

async function main(): Promise<number> {
  const args = parseArgs(process.argv.slice(2));
  const root = path.resolve(args.root);
  const inputFull = safeResolve(root, args.input);
  if (inputFull === null || !existsSync(inputFull)) {
    console.error(`semantic-gate: input manifest missing: ${args.input}`);
    return 2;
  }
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(inputFull, 'utf8'));
  } catch (error) {
    console.error(
      `semantic-gate: malformed input manifest: ${error instanceof Error ? error.message : String(error)}`,
    );
    return 2;
  }
  let frozenSourceEquivalence: FrozenSourceEquivalence | null = null;
  if (args.frozenEquivalencePath !== null) {
    const equivalenceFull = safeResolve(root, args.frozenEquivalencePath);
    if (equivalenceFull === null || !existsSync(equivalenceFull)) {
      console.error(
        `semantic-gate: frozen equivalence file missing: ${args.frozenEquivalencePath}`,
      );
      return 2;
    }
    try {
      const parsed: unknown = JSON.parse(readFileSync(equivalenceFull, 'utf8'));
      if (
        !isRecord(parsed) ||
        asString(parsed.measuredSha) === null ||
        !Array.isArray(parsed.changedPaths) ||
        !parsed.changedPaths.every((entry) => typeof entry === 'string')
      ) {
        console.error(
          'semantic-gate: frozen equivalence requires measuredSha string and changedPaths string array',
        );
        return 2;
      }
      frozenSourceEquivalence = {
        measuredSha: parsed.measuredSha as string,
        changedPaths: parsed.changedPaths as string[],
      };
    } catch (error) {
      console.error(
        `semantic-gate: malformed frozen equivalence: ${error instanceof Error ? error.message : String(error)}`,
      );
      return 2;
    }
  }
  const result = evaluateManifest(raw, {
    root,
    inputPath: args.input,
    expectedCandidateSha: args.expectedCandidateSha,
    frozenSourceEquivalence,
  });
  if (args.jsonOut !== null) {
    const outputFull = safeResolve(root, args.jsonOut);
    if (outputFull === null) {
      console.error(`semantic-gate: json output escapes root: ${args.jsonOut}`);
      return 2;
    }
    mkdirSync(path.dirname(outputFull), { recursive: true });
    writeFileSync(outputFull, `${JSON.stringify(result, null, 2)}\n`, 'utf8');
  }
  if (args.jsonOnly) {
    console.log(JSON.stringify(result, null, 2));
  } else {
    console.log(formatHuman(result));
  }
  return result.strictPass ? 0 : 1;
}

if (import.meta.main) {
  process.exit(await main());
}
