import { describe, expect, test } from 'bun:test';
import { syntheticServerEnv } from '../../scripts/validation/shared/offline-isolation';
import {
  evaluateAiSessionAccess,
  resolveAiAccessPolicy,
  type AiAccessPolicyEnvironment,
} from '../../src/features/access/ai-access-policy';
import { evaluateEvidencePolicy } from '../../src/features/policy/evidence-policy';
import {
  AiConfigurationError,
  resolveAiProviderConfig,
} from '../../src/infrastructure/ai/config';
import { parseServerEnvironment } from '../../src/infrastructure/config/env';

const QA_SLUG = 'usr-abcdefghijklmnopqrstuv';
const OTHER_SLUG = 'usr-zyxwvutsrqponmlkjihgfe';

const REAL_CREDENTIALS = {
  AI_PROVIDER_MODE: 'real',
  GEMINI_API_KEY: 'test-gemini-key',
  GEMINI_LIVE_MODEL: 'test-live-model',
  GEMINI_EVALUATOR_MODEL: 'test-evaluator-model',
  GEMINI_TTS_MODEL: 'test-tts-model',
  AZURE_SPEECH_KEY: 'test-azure-key',
  AZURE_SPEECH_REGION: 'southeastasia',
} as const;

const CLIENT_QA_ENV = {
  ISERVE_DEPLOYMENT_PROFILE: 'client',
  ISERVE_AI_ACCESS_POLICY: 'internal_qa_only',
  ISERVE_INTERNAL_QA_PROFILE_SLUGS: QA_SLUG,
} as const;

function clientEnvironment(overrides: Record<string, string> = {}) {
  return parseServerEnvironment(
    syntheticServerEnv({
      ...CLIENT_QA_ENV,
      // The offline test base pins per-capability overrides to mock. Clear
      // them here so the global mode under test selects every capability.
      AI_LIVE_MODE: '',
      AI_EVALUATOR_MODE: '',
      AI_SPEECH_MODE: '',
      AI_TTS_MODE: '',
      ...overrides,
    }),
  );
}

function policyEnvironment(
  overrides: Partial<AiAccessPolicyEnvironment> = {},
): AiAccessPolicyEnvironment {
  return {
    ISERVE_DEPLOYMENT_PROFILE: 'client',
    ISERVE_AI_ACCESS_POLICY: 'internal_qa_only',
    ISERVE_INTERNAL_QA_PROFILE_SLUGS: QA_SLUG,
    ...overrides,
  };
}

describe('internal QA policy against real provider configuration', () => {
  test('real providers with authorized synthetic provenance stay authorized and never become mock', () => {
    const environment = clientEnvironment(REAL_CREDENTIALS);
    const configuration = resolveAiProviderConfig(environment, 'test');
    expect(configuration.live.mode).toBe('real');
    expect(configuration.evaluator.mode).toBe('real');
    expect(configuration.speech.mode).toBe('real');
    expect(configuration.tts.mode).toBe('real');
    expect(configuration.live.apiKey).toBe(REAL_CREDENTIALS.GEMINI_API_KEY);
    expect(configuration.speech.key).toBe(REAL_CREDENTIALS.AZURE_SPEECH_KEY);

    const policy = resolveAiAccessPolicy(environment);
    expect(
      evaluateAiSessionAccess({ slug: QA_SLUG, status: 'active' }, policy),
    ).toEqual({ ok: true, mode: 'internal_qa_only' });

    const providers = [
      configuration.live.mode === 'real' ? 'google' : 'mock-google',
      configuration.speech.mode === 'real' ? 'azure' : 'mock-azure',
    ];
    const decision = evaluateEvidencePolicy({
      provenance: { status: 'authorized', synthetic: true, rowId: 'sp-1' },
      sessionSynthetic: true,
      rubricApproved: true,
      privacyApproved: false,
      consent: { state: 'missing', recorded: false },
      providers,
      assessmentStatus: 'completed',
    });
    expect(providers).toEqual(['google', 'azure']);
    expect(decision.origin).toBe('synthetic_qa');
    expect(decision.providerEvidence).toBe('all_real');
    expect(decision.practice.allowed).toBe(true);
    expect(decision.processing.allowed).toBe(true);
    expect(decision.result).toEqual({ scoreReleasable: true, reason: 'ok' });
    expect(decision.reporting).toMatchObject({
      scope: 'internal_qa',
      eligible: true,
      requiresReview: false,
    });
    expect(decision.export).toEqual({
      qaPreviewEligible: true,
      researchEligible: false,
      reason: 'synthetic_authorized',
    });
  });

  test('client profile refuses mock even for an allowlisted QA account', () => {
    expect(() =>
      resolveAiProviderConfig(
        clientEnvironment({ AI_PROVIDER_MODE: 'mock' }),
        'test',
      ),
    ).toThrow(AiConfigurationError);
    expect(() =>
      resolveAiProviderConfig(
        clientEnvironment({ AI_PROVIDER_MODE: 'mock' }),
        'test',
      ),
    ).toThrow(/Client deployment profile refuses synthetic AI/);
  });

  test('real mode without complete credentials fails closed before access is granted', () => {
    expect(() =>
      resolveAiProviderConfig(
        clientEnvironment({ AI_PROVIDER_MODE: 'real' }),
        'test',
      ),
    ).toThrow(/GEMINI_API_KEY is required for real live mode/);
    expect(() =>
      resolveAiProviderConfig(
        clientEnvironment({
          ...REAL_CREDENTIALS,
          AZURE_SPEECH_REGION: '',
        }),
        'test',
      ),
    ).toThrow(/AZURE_SPEECH_REGION is required for real speech mode/);
  });

  test('QA policy still denies non-allowlisted client spoof fields', () => {
    const policy = resolveAiAccessPolicy(policyEnvironment());
    const spoofedProfile = {
      slug: OTHER_SLUG,
      status: 'active',
      email: 'dosen@example.com',
      role: 'lecturer',
      synthetic: true,
      provenance: 'authorized',
    };
    expect(evaluateAiSessionAccess(spoofedProfile, policy)).toMatchObject({
      ok: false,
      failure: { status: 403, code: 'PERMISSION_DENIED' },
    });
  });
});

describe('QA classification and participant eligibility boundaries', () => {
  test('a synthetic session flag without trusted provenance never becomes QA', () => {
    const decision = evaluateEvidencePolicy({
      provenance: { status: 'unknown', synthetic: false },
      sessionSynthetic: true,
      rubricApproved: true,
      privacyApproved: true,
      consent: { state: 'active', recorded: true },
      providers: ['mock-google', 'mock-azure'],
      assessmentStatus: 'completed',
    });
    expect(decision.origin).toBe('legacy_unknown');
    expect(decision.origin).not.toBe('synthetic_qa');
    expect(decision.reporting).toMatchObject({
      scope: 'internal_qa',
      requiresReview: true,
    });
    expect(decision.export.researchEligible).toBe(false);
  });

  test('mock provider names without trusted provenance do not grant QA access', () => {
    const decision = evaluateEvidencePolicy({
      provenance: { status: 'unknown', synthetic: false },
      sessionSynthetic: false,
      rubricApproved: true,
      privacyApproved: true,
      consent: { state: 'missing', recorded: false },
      providers: ['mock-google', 'mock-azure'],
      assessmentStatus: 'completed',
    });
    expect(decision.origin).toBe('participant');
    expect(decision.practice.allowed).toBe(false);
    expect(decision.processing.allowed).toBe(false);
    expect(decision.result.scoreReleasable).toBe(false);
  });

  test('unapproved participant privacy blocks practice and withholds completed results', () => {
    const decision = evaluateEvidencePolicy({
      provenance: { status: 'unknown', synthetic: false },
      sessionSynthetic: false,
      rubricApproved: true,
      privacyApproved: false,
      consent: { state: 'active', recorded: true },
      providers: ['google', 'azure'],
      assessmentStatus: 'completed',
    });
    expect(decision.origin).toBe('participant');
    expect(decision.providerEvidence).toBe('all_real');
    expect(decision.practice).toEqual({
      allowed: false,
      reason: 'privacy_approval_required',
    });
    expect(decision.processing).toEqual({
      allowed: false,
      withholdReason: 'privacy_approval_required',
    });
    expect(decision.result).toEqual({
      scoreReleasable: false,
      reason: 'privacy_approval_required',
    });
    expect(decision.reporting.eligible).toBe(false);
    expect(decision.export.researchEligible).toBe(false);
  });

  test('withdrawn or stale consent removes a completed result from reporting and export', () => {
    for (const state of ['withdrawn', 'stale_policy'] as const) {
      const decision = evaluateEvidencePolicy({
        provenance: { status: 'unknown', synthetic: false },
        sessionSynthetic: false,
        rubricApproved: true,
        privacyApproved: true,
        consent: { state, recorded: true },
        providers: ['google', 'azure'],
        assessmentStatus: 'completed',
        researchPolicyApproved: true,
      });
      expect(decision.origin).toBe('participant');
      expect(decision.processing.allowed).toBe(false);
      expect(decision.result.scoreReleasable).toBe(false);
      expect(decision.reporting.eligible).toBe(false);
      expect(decision.export).toEqual({
        qaPreviewEligible: false,
        researchEligible: false,
        reason: 'excluded',
      });
    }
  });
});
