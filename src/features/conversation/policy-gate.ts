import type { ProblemCode } from '../../contracts/dto';
import type { ProblemStatus } from '../../infrastructure/auth/problem';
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
 */
export function assertConversationCreationAllowed(
  input: PolicyCheckInput,
): PolicyCheckResult {
  if (input.provenance.status === 'contradictory') {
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
  if (input.provenance.status === 'authorized' && input.provenance.synthetic) {
    return {
      ok: true,
      synthetic: true,
      provenanceStatus: 'authorized',
    };
  }

  // Real-participant processing is gated behind O-07 privacy/consent approval.
  if (process.env.ISERVE_PRIVACY_APPROVED !== 'true') {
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

  if (input.rubricApprovedAt === null) {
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

  return {
    ok: true,
    synthetic: false,
    provenanceStatus: 'unknown',
  };
}
