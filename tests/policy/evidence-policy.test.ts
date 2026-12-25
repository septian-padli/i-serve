import { describe, expect, test } from 'bun:test';
import {
  classifyProviderEvidence,
  evaluateEvidencePolicy,
  type EvidencePolicyInput,
} from '../../src/features/policy/evidence-policy';

const AUTHORIZED = {
  status: 'authorized',
  synthetic: true,
  rowId: 'prov-1',
} as const;
const UNKNOWN = { status: 'unknown', synthetic: false } as const;
const CONTRADICTORY = { status: 'contradictory', synthetic: false } as const;

function input(
  overrides: Partial<EvidencePolicyInput> = {},
): EvidencePolicyInput {
  return {
    provenance: AUTHORIZED,
    sessionSynthetic: true,
    rubricApproved: true,
    privacyApproved: true,
    consent: { state: 'active', recorded: true },
    providers: ['mock-google', 'mock-azure'],
    assessmentStatus: 'completed',
    ...overrides,
  };
}

describe('evidence policy decision table', () => {
  test('authorized synthetic QA allows practice/processing/reporting and stays isolated from research', () => {
    const decision = evaluateEvidencePolicy(input());
    expect(decision.origin).toBe('synthetic_qa');
    expect(decision.providerEvidence).toBe('all_mock');
    expect(decision.practice).toEqual({
      allowed: true,
      reason: 'synthetic_authorized',
    });
    expect(decision.processing).toEqual({
      allowed: true,
      withholdReason: null,
    });
    expect(decision.result).toEqual({ scoreReleasable: true, reason: 'ok' });
    expect(decision.reporting).toEqual({
      scope: 'internal_qa',
      eligible: true,
      requiresReview: false,
      reason: 'synthetic_authorized',
    });
    expect(decision.export).toEqual({
      qaPreviewEligible: true,
      researchEligible: false,
      reason: 'synthetic_authorized',
    });
  });

  test('contradictory provenance fails closed for every purpose', () => {
    const decision = evaluateEvidencePolicy(
      input({ provenance: CONTRADICTORY, sessionSynthetic: false }),
    );
    expect(decision.origin).toBe('contradictory');
    expect(decision.practice.allowed).toBe(false);
    expect(decision.processing.allowed).toBe(false);
    expect(decision.result.scoreReleasable).toBe(false);
    expect(decision.reporting.eligible).toBe(false);
    expect(decision.export.qaPreviewEligible).toBe(false);
  });

  test('synthetic flag without trusted provenance is legacy_unknown and requires review', () => {
    const decision = evaluateEvidencePolicy(
      input({ provenance: UNKNOWN, sessionSynthetic: true }),
    );
    expect(decision.origin).toBe('legacy_unknown');
    expect(decision.processing.allowed).toBe(true);
    expect(decision.reporting).toMatchObject({
      scope: 'internal_qa',
      eligible: true,
      requiresReview: true,
    });
    expect(decision.export.researchEligible).toBe(false);
  });

  test('participant with active consent is allowed and reportable but not research exportable', () => {
    const decision = evaluateEvidencePolicy(
      input({
        provenance: UNKNOWN,
        sessionSynthetic: false,
        providers: ['google', 'azure'],
      }),
    );
    expect(decision.origin).toBe('participant');
    expect(decision.providerEvidence).toBe('all_real');
    expect(decision.practice.allowed).toBe(true);
    expect(decision.processing.allowed).toBe(true);
    expect(decision.reporting.scope).toBe('participant');
    expect(decision.export).toEqual({
      qaPreviewEligible: false,
      researchEligible: false,
      reason: 'research_policy_unapproved',
    });
  });

  test('revoked consent withholds queued processing and excludes reporting', () => {
    const decision = evaluateEvidencePolicy(
      input({
        provenance: UNKNOWN,
        sessionSynthetic: false,
        consent: { state: 'withdrawn', recorded: true },
        providers: [],
      }),
    );
    expect(decision.practice).toEqual({
      allowed: false,
      reason: 'consent_withdrawn',
    });
    expect(decision.processing).toEqual({
      allowed: false,
      withholdReason: 'consent_withdrawn',
    });
    expect(decision.result.scoreReleasable).toBe(false);
    expect(decision.reporting.eligible).toBe(false);
  });

  test('stale policy, scope mismatch and invalid consent fail closed', () => {
    for (const state of [
      'stale_policy',
      'scope_mismatch',
      'invalid',
      'missing',
    ] as const) {
      const decision = evaluateEvidencePolicy(
        input({
          provenance: UNKNOWN,
          sessionSynthetic: false,
          consent: { state, recorded: state !== 'missing' },
          providers: [],
        }),
      );
      expect(decision.processing.allowed).toBe(false);
      expect(decision.reporting.eligible).toBe(false);
    }
  });

  test('mixed provider evidence is flagged and excluded from research output', () => {
    expect(classifyProviderEvidence(['mock-azure', 'google'])).toBe('mixed');
    expect(classifyProviderEvidence(['mock-google', 'mock-azure'])).toBe(
      'all_mock',
    );
    expect(classifyProviderEvidence(['google', 'azure'])).toBe('all_real');
    expect(classifyProviderEvidence(['future-provider'])).toBe('unknown');
    const decision = evaluateEvidencePolicy(
      input({
        provenance: UNKNOWN,
        sessionSynthetic: false,
        providers: ['mock-azure', 'google'],
        researchPolicyApproved: true,
      }),
    );
    expect(decision.providerEvidence).toBe('mixed');
    expect(decision.export.researchEligible).toBe(false);
    expect(decision.export.reason).toBe('mixed_provider_evidence');
  });

  test('missing privacy approval or rubric approval blocks processing and reports reason', () => {
    const noPrivacy = evaluateEvidencePolicy(
      input({
        provenance: UNKNOWN,
        sessionSynthetic: false,
        privacyApproved: false,
      }),
    );
    expect(noPrivacy.processing.withholdReason).toBe(
      'privacy_approval_required',
    );
    const noRubric = evaluateEvidencePolicy(
      input({
        provenance: UNKNOWN,
        sessionSynthetic: false,
        rubricApproved: false,
      }),
    );
    expect(noRubric.processing.withholdReason).toBe('rubric_unapproved');
  });

  test('unknown provider evidence remains unverified', () => {
    const decision = evaluateEvidencePolicy(
      input({
        provenance: UNKNOWN,
        sessionSynthetic: false,
        providers: ['odd-provider'],
      }),
    );
    expect(decision.providerEvidence).toBe('unknown');
  });
});
