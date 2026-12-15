import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import {
  assertConversationCreationAllowed,
  isSyntheticFixture,
} from '../../src/features/conversation/policy-gate';

const SYNTHETIC_INPUT = {
  unitTitle: '[SYNTHETIC] Menu Talk and Order Taking',
  rubricSourceReference: 'synthetic:dev-fixture',
  rubricApprovedAt: null,
};

const REAL_INPUT = {
  unitTitle: 'Menu Talk and Order Taking',
  rubricSourceReference: 'researcher-rubric-v1',
  rubricApprovedAt: new Date('2026-12-01T00:00:00.000Z'),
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

describe('isSyntheticFixture', () => {
  test('requires both the synthetic title marker and a synthetic rubric source', () => {
    expect(isSyntheticFixture(SYNTHETIC_INPUT)).toBe(true);
    expect(
      isSyntheticFixture({ ...SYNTHETIC_INPUT, unitTitle: 'Menu Talk' }),
    ).toBe(false);
    expect(
      isSyntheticFixture({
        ...SYNTHETIC_INPUT,
        rubricSourceReference: 'researcher-rubric-v1',
      }),
    ).toBe(false);
    expect(
      isSyntheticFixture({ ...SYNTHETIC_INPUT, rubricSourceReference: null }),
    ).toBe(false);
  });
});

describe('assertConversationCreationAllowed', () => {
  test('allows explicitly labeled synthetic fixtures without privacy approval', () => {
    const result = assertConversationCreationAllowed(SYNTHETIC_INPUT);
    expect(result).toEqual({ ok: true, synthetic: true });
  });

  test('blocks real-participant sessions until privacy approval is ratified', () => {
    const result = assertConversationCreationAllowed(REAL_INPUT);
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected failure');
    expect(result.failure.status).toBe(403);
    expect(result.failure.code).toBe('PRIVACY_APPROVAL_REQUIRED');
  });

  test('blocks real sessions without an approved rubric even when privacy is approved', () => {
    process.env.ISERVE_PRIVACY_APPROVED = 'true';
    const result = assertConversationCreationAllowed({
      ...REAL_INPUT,
      rubricApprovedAt: null,
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected failure');
    expect(result.failure.status).toBe(409);
    expect(result.failure.code).toBe('ACADEMIC_POLICY_REQUIRED');
  });

  test('allows real sessions only with privacy approval and an approved rubric', () => {
    process.env.ISERVE_PRIVACY_APPROVED = 'true';
    const result = assertConversationCreationAllowed(REAL_INPUT);
    expect(result).toEqual({ ok: true, synthetic: false });
  });

  test('does not treat a privacy flag alone as synthetic approval', () => {
    process.env.ISERVE_PRIVACY_APPROVED = 'true';
    const result = assertConversationCreationAllowed({
      ...SYNTHETIC_INPUT,
      unitTitle: 'Menu Talk and Order Taking',
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected failure');
    expect(result.failure.code).toBe('ACADEMIC_POLICY_REQUIRED');
  });
});
