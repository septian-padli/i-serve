import type { ProblemCode } from '../../contracts/dto';
import type { ProblemStatus } from '../../infrastructure/auth/problem';

export interface DomainFailure {
  status: ProblemStatus;
  code: ProblemCode;
  detail: string;
  issues?: Array<{ path: string; code: string; message: string }>;
  headers?: Record<string, string>;
}

export interface PolicyCheckInput {
  unitTitle: string;
  rubricSourceReference: string | null;
  rubricApprovedAt: Date | null;
}

export type PolicyCheckResult =
  { ok: true; synthetic: boolean } | { ok: false; failure: DomainFailure };

/**
 * Identifies explicitly labeled synthetic development/test fixtures.
 * Real participant sessions remain blocked until O-01, O-03, O-04, and O-07
 * privacy/academic approvals are formally ratified.
 */
export function isSyntheticFixture(input: PolicyCheckInput): boolean {
  const titleSynthetic = input.unitTitle.startsWith('[SYNTHETIC]');
  const rubricSynthetic =
    input.rubricSourceReference !== null &&
    input.rubricSourceReference.startsWith('synthetic');
  return titleSynthetic && rubricSynthetic;
}

export function assertConversationCreationAllowed(
  input: PolicyCheckInput,
): PolicyCheckResult {
  if (isSyntheticFixture(input)) {
    return { ok: true, synthetic: true };
  }

  // Real-participant processing is gated behind O-07 privacy/consent approval.
  if (process.env.ISERVE_PRIVACY_APPROVED !== 'true') {
    return {
      ok: false,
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
      failure: {
        status: 409,
        code: 'ACADEMIC_POLICY_REQUIRED',
        detail:
          'Conversation session requires an approved rubric configuration (O-03)',
      },
    };
  }

  return { ok: true, synthetic: false };
}
