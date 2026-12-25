import { afterEach, describe, expect, test } from 'bun:test';
import {
  RESEARCH_CONSENT_POLICY_TEXT_EN_ENV,
  RESEARCH_CONSENT_POLICY_TEXT_ID_ENV,
  RESEARCH_CONSENT_POLICY_VERSION_ENV,
  PROTECTED_PROCESSING_CONSENT_SCOPE,
  currentResearchConsentPolicyVersion,
  evaluateResearchConsent,
  type ResearchConsentSubjectRecord,
} from '../../src/features/privacy/research-consent';

const SCOPE = PROTECTED_PROCESSING_CONSENT_SCOPE;
const POLICY = '2026-12-01-v1';

function record(
  overrides: Partial<ResearchConsentSubjectRecord> = {},
): ResearchConsentSubjectRecord {
  return {
    id: 'consent-1',
    policyVersion: POLICY,
    scope: SCOPE,
    decision: 'granted',
    recordedAt: new Date('2026-12-01T10:00:00.000Z'),
    ...overrides,
  };
}

const originalEnv = {
  version: process.env[RESEARCH_CONSENT_POLICY_VERSION_ENV],
  en: process.env[RESEARCH_CONSENT_POLICY_TEXT_EN_ENV],
  id: process.env[RESEARCH_CONSENT_POLICY_TEXT_ID_ENV],
};

afterEach(() => {
  for (const [key, value] of [
    [RESEARCH_CONSENT_POLICY_VERSION_ENV, originalEnv.version],
    [RESEARCH_CONSENT_POLICY_TEXT_EN_ENV, originalEnv.en],
    [RESEARCH_CONSENT_POLICY_TEXT_ID_ENV, originalEnv.id],
  ] as const) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

describe('P10 research consent evaluation', () => {
  test('latest decision for the exact scope and policy version wins', () => {
    const granted = evaluateResearchConsent({
      records: [record()],
      policyVersion: POLICY,
      scope: SCOPE,
    });
    expect(granted).toEqual({
      active: true,
      state: 'active',
      effectiveRecordId: 'consent-1',
    });

    const withdrawn = evaluateResearchConsent({
      records: [
        record(),
        record({
          id: 'consent-2',
          decision: 'withdrawn',
          recordedAt: new Date('2026-12-02T10:00:00.000Z'),
        }),
      ],
      policyVersion: POLICY,
      scope: SCOPE,
    });
    expect(withdrawn).toEqual({
      active: false,
      state: 'withdrawn',
      effectiveRecordId: 'consent-2',
    });

    const regranted = evaluateResearchConsent({
      records: [
        record(),
        record({
          id: 'consent-2',
          decision: 'withdrawn',
          recordedAt: new Date('2026-12-02T10:00:00.000Z'),
        }),
        record({
          id: 'consent-3',
          decision: 'granted',
          recordedAt: new Date('2026-12-03T10:00:00.000Z'),
        }),
      ],
      policyVersion: POLICY,
      scope: SCOPE,
    });
    expect(regranted.state).toBe('active');
    expect(regranted.effectiveRecordId).toBe('consent-3');
  });

  test('equal timestamps use a deterministic record id tie-break', () => {
    const at = new Date('2026-12-01T10:00:00.000Z');
    const evaluation = evaluateResearchConsent({
      records: [
        record({ id: 'consent-a', decision: 'granted', recordedAt: at }),
        record({ id: 'consent-b', decision: 'withdrawn', recordedAt: at }),
      ],
      policyVersion: POLICY,
      scope: SCOPE,
    });
    expect(evaluation.state).toBe('withdrawn');
    expect(evaluation.effectiveRecordId).toBe('consent-b');
  });

  test('fails closed for missing, stale-policy and scope-mismatch records', () => {
    expect(
      evaluateResearchConsent({
        records: [],
        policyVersion: POLICY,
        scope: SCOPE,
      }),
    ).toEqual({ active: false, state: 'missing', effectiveRecordId: null });

    expect(
      evaluateResearchConsent({
        records: [record({ policyVersion: '2026-11-01-v0' })],
        policyVersion: POLICY,
        scope: SCOPE,
      }),
    ).toEqual({
      active: false,
      state: 'stale_policy',
      effectiveRecordId: null,
    });

    expect(
      evaluateResearchConsent({
        records: [record({ scope: 'other_scope' })],
        policyVersion: POLICY,
        scope: SCOPE,
      }),
    ).toEqual({
      active: false,
      state: 'scope_mismatch',
      effectiveRecordId: null,
    });

    const newerOtherPolicy = evaluateResearchConsent({
      records: [
        record(),
        record({
          id: 'consent-newer-other',
          policyVersion: '2027-01-01-v2',
          decision: 'withdrawn',
          recordedAt: new Date('2026-12-20T10:00:00.000Z'),
        }),
      ],
      policyVersion: POLICY,
      scope: SCOPE,
    });
    expect(newerOtherPolicy.active).toBe(true);
  });

  test('rejects invalid policy configuration and malformed records', () => {
    expect(
      evaluateResearchConsent({
        records: [record()],
        policyVersion: '   ',
        scope: SCOPE,
      }).state,
    ).toBe('invalid');
    expect(
      evaluateResearchConsent({
        records: [record()],
        policyVersion: POLICY,
        scope: '',
      }).state,
    ).toBe('invalid');
    expect(
      evaluateResearchConsent({
        records: [record({ decision: 'maybe' })],
        policyVersion: POLICY,
        scope: SCOPE,
      }).state,
    ).toBe('invalid');
    expect(
      evaluateResearchConsent({
        records: [
          record({
            recordedAt: new Date(Number.NaN),
          }),
        ],
        policyVersion: POLICY,
        scope: SCOPE,
      }).state,
    ).toBe('invalid');
    expect(
      evaluateResearchConsent({
        records: [record({ id: '' })],
        policyVersion: POLICY,
        scope: SCOPE,
      }).state,
    ).toBe('invalid');
  });

  test('reads the configured policy version fail-closed', () => {
    delete process.env[RESEARCH_CONSENT_POLICY_VERSION_ENV];
    delete process.env[RESEARCH_CONSENT_POLICY_TEXT_EN_ENV];
    delete process.env[RESEARCH_CONSENT_POLICY_TEXT_ID_ENV];
    expect(currentResearchConsentPolicyVersion()).toBeNull();
    process.env[RESEARCH_CONSENT_POLICY_VERSION_ENV] = '  v-current  ';
    expect(currentResearchConsentPolicyVersion()).toBeNull();
    process.env[RESEARCH_CONSENT_POLICY_TEXT_EN_ENV] = 'Approved EN text';
    expect(currentResearchConsentPolicyVersion()).toBeNull();
    process.env[RESEARCH_CONSENT_POLICY_TEXT_ID_ENV] = 'Approved ID text';
    expect(currentResearchConsentPolicyVersion()).toBe('v-current');
    delete process.env[RESEARCH_CONSENT_POLICY_TEXT_EN_ENV];
    expect(currentResearchConsentPolicyVersion()).toBeNull();
    process.env[RESEARCH_CONSENT_POLICY_TEXT_EN_ENV] = 'Approved EN text';
    delete process.env[RESEARCH_CONSENT_POLICY_TEXT_ID_ENV];
    expect(currentResearchConsentPolicyVersion()).toBeNull();
    process.env[RESEARCH_CONSENT_POLICY_TEXT_ID_ENV] = 'Approved ID text';
    process.env[RESEARCH_CONSENT_POLICY_VERSION_ENV] = '   ';
    expect(currentResearchConsentPolicyVersion()).toBeNull();
    process.env[RESEARCH_CONSENT_POLICY_VERSION_ENV] = 'x'.repeat(121);
    expect(currentResearchConsentPolicyVersion()).toBeNull();
  });
});
