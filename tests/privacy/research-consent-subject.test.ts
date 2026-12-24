import { afterEach, describe, expect, test } from 'bun:test';
import {
  PROTECTED_PROCESSING_CONSENT_SCOPE,
  RESEARCH_CONSENT_POLICY_TEXT_EN_ENV,
  RESEARCH_CONSENT_POLICY_TEXT_ID_ENV,
  RESEARCH_CONSENT_POLICY_VERSION_ENV,
  isValidResearchConsentSubject,
  readResearchConsentPolicyConfig,
  requireActiveResearchConsent,
} from '../../src/features/privacy/research-consent';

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

describe('research consent subject syntax guard', () => {
  const validSubject = '019b1c2d-3e4f-7a8b-9c0d-1e2f3a4b5c6d';

  test('accepts canonical UUID v7 and rejects malformed identifiers', () => {
    expect(isValidResearchConsentSubject(validSubject)).toBe(true);
    for (const bad of [
      '',
      'not-a-uuid',
      `'; ${['DROP', 'TABLE', 'app.research_consents'].join(' ')}; --`,
      '019b1c2d-3e4f-1a8b-9c0d-1e2f3a4b5c6d',
      '019b1c2d-3e4f-7a8b-0c0d-1e2f3a4b5c6d',
      null,
      undefined,
      123,
      {},
    ]) {
      expect(isValidResearchConsentSubject(bad)).toBe(false);
    }
  });

  test('requireActiveResearchConsent fails closed before any DB query on malformed subject', async () => {
    const query = () => {
      throw new Error('DB must not be queried for a malformed subject');
    };
    const stubDb = { select: query } as never;
    for (const bad of [
      'not-a-uuid',
      "019b1c2d' OR 1=1--",
      '019b1c2d-3e4f-7a8b-9c0d-1e2f3a4b5c6',
    ]) {
      process.env[RESEARCH_CONSENT_POLICY_VERSION_ENV] = '2026-12-01-v1';
      process.env[RESEARCH_CONSENT_POLICY_TEXT_EN_ENV] = 'Approved EN text';
      process.env[RESEARCH_CONSENT_POLICY_TEXT_ID_ENV] = 'Approved ID text';
      const outcome = await requireActiveResearchConsent(stubDb, {
        subjectProfileId: bad,
      });
      expect(outcome.ok).toBe(false);
      if (!outcome.ok) {
        expect(outcome.failure).toMatchObject({
          status: 422,
          code: 'VALIDATION_FAILED',
        });
        expect(outcome.failure.detail).not.toMatch(/postgres|uuid|cast|sql/i);
      }
    }
  });

  test('requireActiveResearchConsent fails closed when policy config is incomplete despite a granted record', async () => {
    const subjectProfileId = '019b1c2d-3e4f-7a8b-9c0d-1e2f3a4b5c6d';
    const policyVersion = '2026-12-01-v1';
    const chain = {
      from: () => chain,
      where: () => chain,
      orderBy: () =>
        Promise.resolve([
          {
            id: 'consent-1',
            policyVersion,
            scope: PROTECTED_PROCESSING_CONSENT_SCOPE,
            decision: 'granted',
            recordedAt: new Date('2026-12-01T10:00:00.000Z'),
          },
        ]),
    };
    const stubDb = { select: () => chain } as never;
    for (const setup of [
      () => {
        process.env[RESEARCH_CONSENT_POLICY_VERSION_ENV] = policyVersion;
        delete process.env[RESEARCH_CONSENT_POLICY_TEXT_EN_ENV];
        delete process.env[RESEARCH_CONSENT_POLICY_TEXT_ID_ENV];
      },
      () => {
        process.env[RESEARCH_CONSENT_POLICY_VERSION_ENV] = policyVersion;
        process.env[RESEARCH_CONSENT_POLICY_TEXT_EN_ENV] = 'Approved EN text';
        delete process.env[RESEARCH_CONSENT_POLICY_TEXT_ID_ENV];
      },
      () => {
        process.env[RESEARCH_CONSENT_POLICY_VERSION_ENV] = policyVersion;
        delete process.env[RESEARCH_CONSENT_POLICY_TEXT_EN_ENV];
        process.env[RESEARCH_CONSENT_POLICY_TEXT_ID_ENV] = 'Approved ID text';
      },
    ]) {
      setup();
      const outcome = await requireActiveResearchConsent(stubDb, {
        subjectProfileId,
      });
      expect(outcome.ok).toBe(false);
      if (!outcome.ok) {
        expect(outcome.failure).toMatchObject({
          status: 403,
          code: 'PRIVACY_APPROVAL_REQUIRED',
        });
      }
    }
  });

  test('requireActiveResearchConsent authorizes with complete policy config and a matching granted record', async () => {
    const subjectProfileId = '019b1c2d-3e4f-7a8b-9c0d-1e2f3a4b5c6d';
    const policyVersion = '2026-12-01-v1';
    process.env[RESEARCH_CONSENT_POLICY_VERSION_ENV] = policyVersion;
    process.env[RESEARCH_CONSENT_POLICY_TEXT_EN_ENV] = 'Approved EN text';
    process.env[RESEARCH_CONSENT_POLICY_TEXT_ID_ENV] = 'Approved ID text';
    const chain = {
      from: () => chain,
      where: () => chain,
      orderBy: () =>
        Promise.resolve([
          {
            id: 'consent-1',
            policyVersion,
            scope: PROTECTED_PROCESSING_CONSENT_SCOPE,
            decision: 'granted',
            recordedAt: new Date('2026-12-01T10:00:00.000Z'),
          },
        ]),
    };
    const stubDb = { select: () => chain } as never;
    const outcome = await requireActiveResearchConsent(stubDb, {
      subjectProfileId,
    });
    expect(outcome.ok).toBe(true);
    if (outcome.ok) {
      expect(outcome.evaluation).toEqual({
        active: true,
        state: 'active',
        effectiveRecordId: 'consent-1',
      });
    }
  });

  test('policy config is complete only when version and both texts are configured', () => {
    delete process.env[RESEARCH_CONSENT_POLICY_VERSION_ENV];
    delete process.env[RESEARCH_CONSENT_POLICY_TEXT_EN_ENV];
    delete process.env[RESEARCH_CONSENT_POLICY_TEXT_ID_ENV];
    expect(readResearchConsentPolicyConfig()).toEqual({
      configured: false,
      version: null,
      scope: PROTECTED_PROCESSING_CONSENT_SCOPE,
      text: null,
    });
    process.env[RESEARCH_CONSENT_POLICY_VERSION_ENV] = '2026-12-01-v1';
    expect(readResearchConsentPolicyConfig().configured).toBe(false);
    process.env[RESEARCH_CONSENT_POLICY_TEXT_EN_ENV] = '  Approved EN policy  ';
    expect(readResearchConsentPolicyConfig().configured).toBe(false);
    process.env[RESEARCH_CONSENT_POLICY_TEXT_ID_ENV] = '  Kebijakan ID  ';
    expect(readResearchConsentPolicyConfig()).toEqual({
      configured: true,
      version: '2026-12-01-v1',
      scope: PROTECTED_PROCESSING_CONSENT_SCOPE,
      text: { en: 'Approved EN policy', id: 'Kebijakan ID' },
    });
  });
});
