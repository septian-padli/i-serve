import type { NormalizedSpeechEvidence } from '../../contracts/dto';
import type { DomainFailure } from '../conversation/policy-gate';

/**
 * Authoritative scoring-policy metadata. A09 final scoring formulas and
 * best-attempt aggregation remain unapproved, so only explicitly synthetic
 * sessions may use this provisional item-decision policy.
 */
export const PROVISIONAL_VOCAB_SCORING_POLICY = {
  id: 'synthetic-provisional-v0',
  scope: 'synthetic_only',
  approvedForRealParticipants: false,
} as const;

export type VocabScoringPolicyGate =
  | {
      ok: true;
      provisional: true;
      policyId: typeof PROVISIONAL_VOCAB_SCORING_POLICY.id;
    }
  | { ok: false; failure: DomainFailure };

/**
 * Runtime policy gate rechecked at session creation, attempt submission and
 * worker boundaries. Privacy/rubric approval and configured thresholds are not
 * substitutes for the missing A09 scoring-policy approval.
 */
export function assertVocabScoringAllowed(input: {
  synthetic: boolean;
}): VocabScoringPolicyGate {
  if (input.synthetic) {
    return {
      ok: true,
      provisional: true,
      policyId: PROVISIONAL_VOCAB_SCORING_POLICY.id,
    };
  }
  return {
    ok: false,
    failure: {
      status: 409,
      code: 'ACADEMIC_POLICY_REQUIRED',
      detail:
        'Real-participant Language Boost assessment requires an approved A09 scoring policy and real speech provider integration',
    },
  };
}

export type VocabAssessmentDecision =
  | {
      kind: 'technical_failed';
      failureCode: string;
      academicAttemptNo: null;
      score: null;
    }
  | {
      kind: 'insufficient';
      failureCode: string;
      academicAttemptNo: null;
      score: null;
    }
  | {
      kind: 'assessed';
      failureCode: null;
      score: number;
    };

/**
 * Minimal B05 speech-to-item boundary. This is deliberately not the final A09
 * scoring formula: it only normalizes raw provider evidence, preserves technical
 * and insufficient responses as non-academic outcomes, and requires the
 * pronunciation metric instead of silently substituting an arbitrary metric.
 * Threshold comparison and translation to item progression remain in the
 * lifecycle until A09 approves the final formula.
 */
export function decideVocabAssessment(
  evidence: NormalizedSpeechEvidence,
): VocabAssessmentDecision {
  if (evidence.status === 'technical_failed') {
    return {
      kind: 'technical_failed',
      failureCode: evidence.failureCode ?? 'SPEECH_PROVIDER_ERROR',
      academicAttemptNo: null,
      score: null,
    };
  }
  if (evidence.status === 'insufficient') {
    return {
      kind: 'insufficient',
      failureCode: evidence.failureCode ?? 'INSUFFICIENT_SPEECH',
      academicAttemptNo: null,
      score: null,
    };
  }
  const raw = evidence.metrics?.pronunciationScore ?? null;
  if (raw === null) {
    return {
      kind: 'insufficient',
      failureCode: 'PRONUNCIATION_METRIC_UNAVAILABLE',
      academicAttemptNo: null,
      score: null,
    };
  }
  const score = Number(raw);
  if (!Number.isFinite(score) || score < 0 || score > 100) {
    return {
      kind: 'insufficient',
      failureCode: 'PRONUNCIATION_METRIC_UNAVAILABLE',
      academicAttemptNo: null,
      score: null,
    };
  }
  return { kind: 'assessed', failureCode: null, score };
}
