import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import {
  assertConversationCreationAllowed,
  type SyntheticProvenanceState,
} from '../../src/features/conversation/policy-gate';

function input(
  provenance: SyntheticProvenanceState,
  rubricApprovedAt: Date | null = null,
) {
  return { provenance, rubricApprovedAt };
}

const AUTHORIZED: SyntheticProvenanceState = {
  status: 'authorized',
  synthetic: true,
  rowId: 'provenance-row-1',
};
const UNKNOWN: SyntheticProvenanceState = {
  status: 'unknown',
  synthetic: false,
};
const CONTRADICTORY: SyntheticProvenanceState = {
  status: 'contradictory',
  synthetic: false,
};

let originalPrivacyFlag: string | undefined;

beforeEach(() => {
  originalPrivacyFlag = process.env.ISERVE_PRIVACY_APPROVED;
  delete process.env.ISERVE_PRIVACY_APPROVED;
});

afterEach(() => {
  if (originalPrivacyFlag === undefined) {
    delete process.env.ISERVE_PRIVACY_APPROVED;
  } else {
    process.env.ISERVE_PRIVACY_APPROVED = originalPrivacyFlag;
  }
});

describe('assertConversationCreationAllowed', () => {
  test('allows sessions only with authorized server-owned synthetic provenance', () => {
    expect(assertConversationCreationAllowed(input(AUTHORIZED))).toEqual({
      ok: true,
      synthetic: true,
      provenanceStatus: 'authorized',
    });
  });

  test('unknown provenance withholds real sessions and never grants synthetic status', () => {
    process.env.ISERVE_PRIVACY_APPROVED = 'true';
    const result = assertConversationCreationAllowed(
      input(UNKNOWN, new Date('2026-12-01T00:00:00.000Z')),
    );
    expect(result).toEqual({
      ok: true,
      synthetic: false,
      provenanceStatus: 'unknown',
    });
  });

  test('contradictory provenance fails closed before privacy or rubric checks', () => {
    process.env.ISERVE_PRIVACY_APPROVED = 'true';
    const result = assertConversationCreationAllowed(
      input(CONTRADICTORY, new Date('2026-12-01T00:00:00.000Z')),
    );
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected failure');
    expect(result.provenanceStatus).toBe('contradictory');
    expect(result.failure.code).toBe('READINESS_FAILED');
  });

  test('blocks real-participant sessions until privacy approval is ratified', () => {
    const result = assertConversationCreationAllowed(input(UNKNOWN));
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected failure');
    expect(result.failure.status).toBe(403);
    expect(result.failure.code).toBe('PRIVACY_APPROVAL_REQUIRED');
  });

  test('blocks real sessions without an approved rubric even when privacy is approved', () => {
    process.env.ISERVE_PRIVACY_APPROVED = 'true';
    const result = assertConversationCreationAllowed(input(UNKNOWN));
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected failure');
    expect(result.failure.status).toBe(409);
    expect(result.failure.code).toBe('ACADEMIC_POLICY_REQUIRED');
  });

  test('allows real sessions only with privacy approval and an approved rubric', () => {
    process.env.ISERVE_PRIVACY_APPROVED = 'true';
    expect(
      assertConversationCreationAllowed(
        input(UNKNOWN, new Date('2026-12-01T00:00:00.000Z')),
      ),
    ).toEqual({
      ok: true,
      synthetic: false,
      provenanceStatus: 'unknown',
    });
  });

  test('does not treat a privacy flag alone as synthetic approval', () => {
    process.env.ISERVE_PRIVACY_APPROVED = 'true';
    const result = assertConversationCreationAllowed(input(UNKNOWN));
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected failure');
    expect(result.failure.code).toBe('ACADEMIC_POLICY_REQUIRED');
  });
});
