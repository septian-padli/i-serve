import type { ProblemCode } from '../../contracts/dto';
import type { ProblemStatus } from '../../infrastructure/auth/problem';
import { evaluateEvidencePolicy } from '../policy/evidence-policy';
export type { SyntheticProvenanceState } from './synthetic-provenance';
import type { SyntheticProvenanceState } from './synthetic-provenance';

export interface DomainFailure {
  status: ProblemStatus;
  code: ProblemCode;
  detail: string;
  issues?: Array<{ path: string; code: string; message: string }>;
  headers?: Record<string, string>;
}

export interface PolicyCheckInput {
  /** Server-resolved provenance for the exact sealed session version tuple. */
  provenance: SyntheticProvenanceState;
  rubricApprovedAt: Date | null;
}

export type PolicyCheckResult =
  | {
      ok: true;
      synthetic: boolean;
      provenanceStatus: 'authorized' | 'unknown';
    }
  | {
      ok: false;
      failure: DomainFailure;
      provenanceStatus: 'contradictory' | 'unknown';
    };

/**
 * Authorizes session creation from server-owned provenance only. Mutable
 * titles, rubric source prefixes, AI key prefixes, capabilities JSON and
 * client flags never grant synthetic status. Contradictory provenance fails
 * closed before privacy/rubric checks so it can never route to a real provider.
 *
 * The decision comes from the shared evidence policy so practice, processing,
 * reporting and export cannot drift into separate rules.
 */
export function assertConversationCreationAllowed(
  input: PolicyCheckInput,
): PolicyCheckResult {
  const decision = evaluateEvidencePolicy({
    provenance: input.provenance,
    sessionSynthetic: input.provenance.status === 'authorized',
    rubricApproved: input.rubricApprovedAt !== null,
    privacyApproved: process.env.ISERVE_PRIVACY_APPROVED === 'true',
    // Consent is verified by the lifecycle transaction after this gate; the
    // gate's purpose is provenance, privacy approval and rubric readiness.
    consent: { state: 'active', recorded: true },
    providers: [],
  });

  if (decision.practice.reason === 'provenance_contradictory') {
    return {
      ok: false,
      provenanceStatus: 'contradictory',
      failure: {
        status: 409,
        code: 'READINESS_FAILED',
        detail:
          'Contradictory synthetic provenance for the sealed content version tuple; synthetic behavior is not authorized',
      },
    };
  }
  if (decision.origin === 'synthetic_qa') {
    return {
      ok: true,
      synthetic: true,
      provenanceStatus: 'authorized',
    };
  }
  if (decision.practice.reason === 'privacy_approval_required') {
    return {
      ok: false,
      provenanceStatus: 'unknown',
      failure: {
        status: 403,
        code: 'PRIVACY_APPROVAL_REQUIRED',
        detail:
          'Real-participant conversation sessions require approved privacy and retention policies (O-07)',
      },
    };
  }
  if (decision.practice.reason === 'rubric_unapproved') {
    return {
      ok: false,
      provenanceStatus: 'unknown',
      failure: {
        status: 409,
        code: 'ACADEMIC_POLICY_REQUIRED',
        detail:
          'Conversation session requires an approved rubric configuration (O-03)',
      },
    };
  }
  if (!decision.practice.allowed) {
    return {
      ok: false,
      provenanceStatus: 'unknown',
      failure: {
        status: 403,
        code: 'PRIVACY_APPROVAL_REQUIRED',
        detail:
          'Real-participant conversation sessions require approved privacy and retention policies (O-07)',
      },
    };
  }
  return {
    ok: true,
    synthetic: false,
    provenanceStatus: 'unknown',
  };
}
