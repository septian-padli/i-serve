import { and, eq } from 'drizzle-orm';
import type { DatabaseClient } from '../../infrastructure/database/client';
import {
  activityConfigurationVersions,
  aiConfigurationVersions,
  aiUsageRecords,
  assessmentResults,
  practiceSessions,
  rubricVersions,
} from '../../infrastructure/database/client';
import {
  PROTECTED_PROCESSING_CONSENT_SCOPE,
  evaluateResearchConsent,
  readResearchConsentPolicyConfig,
  readResearchConsentRecords,
  type ResearchConsentState,
} from '../privacy/research-consent';
import { resolveSyntheticProvenance } from '../conversation/synthetic-provenance';
import type { SyntheticProvenanceState } from '../conversation/synthetic-provenance';
import type { ActivityType } from '../learning-content/synthetic-ai-config';

/**
 * Server-owned evidence policy. One pure decision function returns separate
 * answers for practice creation, protected processing, result release,
 * ordinary reporting and research/export scope. A single boolean cannot
 * represent those purposes safely.
 */
export type EvidenceOrigin =
  'synthetic_qa' | 'participant' | 'legacy_unknown' | 'contradictory';

export type ProviderEvidence =
  'none' | 'all_mock' | 'all_real' | 'mixed' | 'unknown';

export type PolicyReason =
  | 'ok'
  | 'synthetic_authorized'
  | 'provenance_contradictory'
  | 'provenance_unverified'
  | 'legacy_review_required'
  | 'privacy_approval_required'
  | 'rubric_unapproved'
  | 'consent_required'
  | 'consent_withdrawn'
  | 'consent_stale_policy'
  | 'consent_scope_mismatch'
  | 'consent_invalid'
  | 'assessment_not_released'
  | 'research_policy_unapproved'
  | 'mixed_provider_evidence'
  | 'excluded';

export interface ConsentEvidence {
  state: ResearchConsentState;
  /** True when any ledger row exists for the subject and scope. */
  recorded: boolean;
}

export interface EvidencePolicyInput {
  provenance: SyntheticProvenanceState;
  /** Persisted trusted session flag set at creation from provenance. */
  sessionSynthetic: boolean;
  rubricApproved: boolean;
  privacyApproved: boolean;
  consent: ConsentEvidence;
  providers: readonly string[];
  assessmentStatus?: string | null;
  /** Research output remains disabled until an approved policy exists. */
  researchPolicyApproved?: boolean;
}

export interface EvidencePolicyDecision {
  origin: EvidenceOrigin;
  providerEvidence: ProviderEvidence;
  practice: { allowed: boolean; reason: PolicyReason };
  processing: { allowed: boolean; withholdReason: PolicyReason | null };
  result: { scoreReleasable: boolean; reason: PolicyReason };
  reporting: {
    scope: 'internal_qa' | 'participant' | 'excluded';
    eligible: boolean;
    requiresReview: boolean;
    reason: PolicyReason;
  };
  export: {
    qaPreviewEligible: boolean;
    researchEligible: boolean;
    reason: PolicyReason;
  };
}

function consentFailureReason(state: ResearchConsentState): PolicyReason {
  switch (state) {
    case 'active':
      return 'ok';
    case 'withdrawn':
      return 'consent_withdrawn';
    case 'stale_policy':
      return 'consent_stale_policy';
    case 'scope_mismatch':
      return 'consent_scope_mismatch';
    case 'invalid':
      return 'consent_invalid';
    case 'missing':
    default:
      return 'consent_required';
  }
}

export function classifyProviderEvidence(
  providers: readonly string[],
): ProviderEvidence {
  if (providers.length === 0) return 'none';
  let mock = 0;
  let real = 0;
  let unknown = 0;
  for (const raw of providers) {
    const provider = raw.trim().toLowerCase();
    if (provider.startsWith('mock-') || provider === 'mock') mock += 1;
    else if (provider === 'google' || provider === 'azure') real += 1;
    else unknown += 1;
  }
  if (unknown > 0) return 'unknown';
  if (mock > 0 && real > 0) return 'mixed';
  return mock > 0 ? 'all_mock' : 'all_real';
}

export function classifyEvidenceOrigin(
  input: Pick<
    EvidencePolicyInput,
    'provenance' | 'sessionSynthetic' | 'consent' | 'providers'
  >,
): EvidenceOrigin {
  const { provenance, sessionSynthetic } = input;
  if (provenance.status === 'contradictory') return 'contradictory';
  if (provenance.status === 'authorized') {
    if (sessionSynthetic && provenance.synthetic) return 'synthetic_qa';
    // Either a trusted synthetic tuple marked as participant or a participant
    // session marked as synthetic is a contradiction.
    return 'contradictory';
  }
  if (sessionSynthetic) return 'legacy_unknown';
  if (!input.consent.recorded && input.providers.length === 0) {
    return 'legacy_unknown';
  }
  return 'participant';
}

export function evaluateEvidencePolicy(
  input: EvidencePolicyInput,
): EvidencePolicyDecision {
  const origin = classifyEvidenceOrigin(input);
  const providerEvidence = classifyProviderEvidence(input.providers);
  const consentReason = consentFailureReason(input.consent.state);
  const syntheticAuthorized = origin === 'synthetic_qa';
  const syntheticLegacy = origin === 'legacy_unknown' && input.sessionSynthetic;

  // 1. Practice creation/continuation (mirrors policy-gate + creation consent).
  let practice: EvidencePolicyDecision['practice'];
  if (
    origin === 'contradictory' ||
    input.provenance.status === 'contradictory'
  ) {
    practice = { allowed: false, reason: 'provenance_contradictory' };
  } else if (syntheticAuthorized || syntheticLegacy) {
    practice = { allowed: true, reason: 'synthetic_authorized' };
  } else if (!input.privacyApproved) {
    practice = { allowed: false, reason: 'privacy_approval_required' };
  } else if (!input.rubricApproved) {
    practice = { allowed: false, reason: 'rubric_unapproved' };
  } else if (input.consent.state !== 'active') {
    practice = { allowed: false, reason: consentReason };
  } else {
    practice = { allowed: true, reason: 'ok' };
  }

  // 2. Protected processing in workers (before any provider call and release).
  let processing: EvidencePolicyDecision['processing'];
  if (
    origin === 'contradictory' ||
    input.provenance.status === 'contradictory'
  ) {
    processing = { allowed: false, withholdReason: 'provenance_contradictory' };
  } else if (syntheticAuthorized || syntheticLegacy) {
    processing = { allowed: true, withholdReason: null };
  } else if (!input.privacyApproved) {
    processing = {
      allowed: false,
      withholdReason: 'privacy_approval_required',
    };
  } else if (!input.rubricApproved) {
    processing = { allowed: false, withholdReason: 'rubric_unapproved' };
  } else if (input.consent.state !== 'active') {
    processing = { allowed: false, withholdReason: consentReason };
  } else {
    processing = { allowed: true, withholdReason: null };
  }

  // 3. Result release. Missing approval or withdrawn evidence never becomes a
  // zero score; only a completed assessment is releasable.
  const result: EvidencePolicyDecision['result'] =
    input.assessmentStatus === 'completed' && processing.allowed
      ? { scoreReleasable: true, reason: 'ok' }
      : input.assessmentStatus === 'completed' && !processing.allowed
        ? {
            scoreReleasable: false,
            reason: processing.withholdReason ?? 'consent_required',
          }
        : {
            scoreReleasable: false,
            reason:
              input.assessmentStatus === 'withheld'
                ? 'assessment_not_released'
                : 'assessment_not_released',
          };

  // 4. Ordinary reporting. Internal QA rows are reportable for the operator;
  // participant rows require active, current consent and approved policy.
  let reporting: EvidencePolicyDecision['reporting'];
  if (origin === 'contradictory') {
    reporting = {
      scope: 'excluded',
      eligible: false,
      requiresReview: true,
      reason: 'provenance_contradictory',
    };
  } else if (syntheticAuthorized) {
    reporting = {
      scope: 'internal_qa',
      eligible: true,
      requiresReview: false,
      reason: 'synthetic_authorized',
    };
  } else if (syntheticLegacy) {
    reporting = {
      scope: 'internal_qa',
      eligible: true,
      requiresReview: true,
      reason: 'legacy_review_required',
    };
  } else if (
    input.privacyApproved &&
    input.rubricApproved &&
    input.consent.state === 'active'
  ) {
    reporting = {
      scope: 'participant',
      eligible: true,
      requiresReview: false,
      reason: 'ok',
    };
  } else {
    reporting = {
      scope: 'excluded',
      eligible: false,
      requiresReview: origin === 'legacy_unknown',
      reason: !input.privacyApproved
        ? 'privacy_approval_required'
        : !input.rubricApproved
          ? 'rubric_unapproved'
          : input.consent.recorded
            ? consentReason
            : 'consent_required',
    };
  }

  // 5. Export scope. The existing synthetic-only CSV preview stays isolated;
  // participant research export stays disabled until an approved policy exists.
  const qaPreviewEligible = origin === 'synthetic_qa' || syntheticLegacy;
  const researchEligible =
    input.researchPolicyApproved === true &&
    origin === 'participant' &&
    reporting.eligible &&
    providerEvidence !== 'mixed' &&
    providerEvidence !== 'unknown';
  const exportDecision: EvidencePolicyDecision['export'] = qaPreviewEligible
    ? {
        qaPreviewEligible: true,
        researchEligible,
        reason: 'synthetic_authorized',
      }
    : researchEligible
      ? {
          qaPreviewEligible: false,
          researchEligible: true,
          reason: 'ok',
        }
      : {
          qaPreviewEligible: false,
          researchEligible: false,
          reason:
            origin === 'participant' && !input.researchPolicyApproved
              ? 'research_policy_unapproved'
              : providerEvidence === 'mixed' || providerEvidence === 'unknown'
                ? 'mixed_provider_evidence'
                : origin === 'contradictory'
                  ? 'provenance_contradictory'
                  : 'excluded',
        };

  return {
    origin,
    providerEvidence,
    practice,
    processing,
    result,
    reporting,
    export: exportDecision,
  };
}

export interface ResolvedEvidencePolicy {
  decision: EvidencePolicyDecision;
  studentId: string;
  sessionSynthetic: boolean;
}

type PolicyDb = Pick<DatabaseClient['db'], 'select'>;

/**
 * Resolves the complete server-owned policy inputs for one persisted session
 * inside the current transaction or database handle. Never accepts client
 * flags, titles or provider mode claims.
 */
export async function resolveSessionEvidencePolicy(
  db: PolicyDb,
  sessionId: string,
): Promise<ResolvedEvidencePolicy | null> {
  const [session] = await db
    .select({
      studentId: practiceSessions.studentId,
      synthetic: practiceSessions.synthetic,
      activityType: practiceSessions.activityType,
      unitVersionId: practiceSessions.unitVersionId,
      scenarioVersionId: practiceSessions.scenarioVersionId,
      configurationVersionId: practiceSessions.activityConfigurationVersionId,
      aiConfigurationVersionId: practiceSessions.aiConfigurationVersionId,
    })
    .from(practiceSessions)
    .where(eq(practiceSessions.id, sessionId))
    .limit(1);
  if (!session) return null;

  const [bundle] = await db
    .select({
      rubricVersionId: aiConfigurationVersions.rubricVersionId,
      rubricApprovedAt: rubricVersions.approvedAt,
    })
    .from(aiConfigurationVersions)
    .leftJoin(
      rubricVersions,
      eq(rubricVersions.id, aiConfigurationVersions.rubricVersionId),
    )
    .where(eq(aiConfigurationVersions.id, session.aiConfigurationVersionId))
    .limit(1);

  const [configRow] = await db
    .select({ sealedAt: activityConfigurationVersions.sealedAt })
    .from(activityConfigurationVersions)
    .where(eq(activityConfigurationVersions.id, session.configurationVersionId))
    .limit(1);

  const provenance: SyntheticProvenanceState =
    bundle?.rubricVersionId && configRow?.sealedAt
      ? await resolveSyntheticProvenance(db, {
          activityType: session.activityType as ActivityType,
          unitVersionId: session.unitVersionId,
          scenarioVersionId: session.scenarioVersionId,
          configurationVersionId: session.configurationVersionId,
          aiConfigurationVersionId: session.aiConfigurationVersionId,
          rubricVersionId: bundle.rubricVersionId,
        })
      : { status: 'unknown', synthetic: false };

  const policy = readResearchConsentPolicyConfig();
  const records = await readResearchConsentRecords(db, {
    subjectProfileId: session.studentId,
    scope: PROTECTED_PROCESSING_CONSENT_SCOPE,
  });
  const consentState: ResearchConsentState =
    policy.configured && policy.version
      ? evaluateResearchConsent({
          records,
          policyVersion: policy.version,
          scope: PROTECTED_PROCESSING_CONSENT_SCOPE,
        }).state
      : records.length > 0
        ? 'invalid'
        : 'missing';

  const providerRows = await db
    .select({ provider: aiUsageRecords.provider })
    .from(aiUsageRecords)
    .where(eq(aiUsageRecords.sessionId, sessionId));
  const [assessment] = await db
    .select({ status: assessmentResults.status })
    .from(assessmentResults)
    .where(eq(assessmentResults.sessionId, sessionId))
    .limit(1);

  const decision = evaluateEvidencePolicy({
    provenance,
    sessionSynthetic: session.synthetic,
    rubricApproved: bundle?.rubricApprovedAt != null,
    privacyApproved: process.env.ISERVE_PRIVACY_APPROVED === 'true',
    consent: {
      state: consentState,
      recorded: records.length > 0,
    },
    providers: providerRows.map((row) => row.provider),
    assessmentStatus: assessment?.status ?? null,
  });

  return {
    decision,
    studentId: session.studentId,
    sessionSynthetic: session.synthetic,
  };
}
