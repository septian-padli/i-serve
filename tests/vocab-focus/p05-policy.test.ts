import { describe, expect, test } from 'bun:test';
import type { NormalizedSpeechEvidence } from '../../src/contracts/dto';
import {
  VOCAB_AGGREGATION_MODES,
  VOCAB_POLICY_VERSION,
  aggregateVocabScores,
  classifyVocabItemOutcome,
  decideVocabAssessment,
  formatVocabDecimal,
  roundDecimalHalfUp,
  validateVocabAssessmentPolicy,
  type VocabConfigPolicySource,
} from '../../src/features/vocab-focus/vocab-scoring';

function validPolicy() {
  return {
    version: VOCAB_POLICY_VERSION,
    approvalState: 'synthetic_fixture',
    scope: 'synthetic_only',
    itemCount: 3,
    minimumScore: '80',
    maxAcademicAttempts: 2,
    retryThreshold: '80',
    aggregation: 'best',
    roundingDecimals: 2,
    textKinds: ['word', 'phrase'],
  };
}

function validConfig(
  overrides: Partial<VocabConfigPolicySource> = {},
): VocabConfigPolicySource {
  return {
    itemCount: 3,
    minimumScore: '80',
    maxAcademicAttempts: 2,
    selectionPolicy: {
      policyKey: 'synthetic-v1',
      assessmentPolicy: validPolicy(),
    },
    progressionPolicy: { policyKey: 'synthetic-v1' },
    ...overrides,
  };
}

describe('P05 synthetic-only vocabulary assessment policy', () => {
  test('A04 validates a coherent synthetic policy and refuses invalid combinations', () => {
    const ok = validateVocabAssessmentPolicy(validConfig());
    expect(ok.ok).toBe(true);
    if (ok.ok) expect(ok.policy?.aggregation).toBe('best');

    const invalidCases: Array<Partial<VocabConfigPolicySource> | undefined> = [
      {
        selectionPolicy: {
          policyKey: 'x',
          assessmentPolicy: { ...validPolicy(), version: 99 },
        },
      },
      {
        selectionPolicy: {
          policyKey: 'x',
          assessmentPolicy: { ...validPolicy(), approvalState: 'approved' },
        },
      },
      {
        selectionPolicy: {
          policyKey: 'x',
          assessmentPolicy: { ...validPolicy(), scope: 'real_participants' },
        },
      },
      {
        selectionPolicy: {
          policyKey: 'x',
          assessmentPolicy: { ...validPolicy(), aggregation: 'median' },
        },
      },
      {
        selectionPolicy: {
          policyKey: 'x',
          assessmentPolicy: { ...validPolicy(), maxAcademicAttempts: 0 },
        },
      },
      {
        selectionPolicy: {
          policyKey: 'x',
          assessmentPolicy: { ...validPolicy(), retryThreshold: '101' },
        },
      },
      {
        selectionPolicy: {
          policyKey: 'x',
          assessmentPolicy: { ...validPolicy(), retryThreshold: '90' },
        },
      },
      {
        selectionPolicy: {
          policyKey: 'x',
          assessmentPolicy: { ...validPolicy(), roundingDecimals: 7 },
        },
      },
      {
        selectionPolicy: {
          policyKey: 'x',
          assessmentPolicy: { ...validPolicy(), textKinds: ['word', 'word'] },
        },
      },
      {
        selectionPolicy: {
          policyKey: 'x',
          assessmentPolicy: { ...validPolicy(), minimumScore: '90' },
        },
      },
      {
        selectionPolicy: {
          policyKey: 'x',
          assessmentPolicy: { ...validPolicy(), extra: true },
        },
      },
      { progressionPolicy: { unknownField: 1 } },
      { selectionPolicy: ['not-an-object'] },
    ];
    for (const overrides of invalidCases) {
      const result = validateVocabAssessmentPolicy(
        overrides ? validConfig(overrides) : validConfig(),
      );
      expect(result.ok, JSON.stringify(overrides)).toBe(false);
    }
    expect(VOCAB_AGGREGATION_MODES).toEqual([
      'best',
      'latest',
      'average',
      'first',
    ]);
  });

  test('A17 rounds half-up at explicit decimals without float drift', () => {
    expect(roundDecimalHalfUp('84.125', 2)).toBe('84.13');
    expect(roundDecimalHalfUp('84.124', 2)).toBe('84.12');
    expect(roundDecimalHalfUp('99.995', 2)).toBe('100.00');
    expect(roundDecimalHalfUp('0.5', 0)).toBe('1');
    expect(formatVocabDecimal('90.00')).toBe('90');
    expect(formatVocabDecimal(84.5)).toBe('84.5');
  });

  test('A03/A17 aggregate configured item scores by best, latest, first and average', () => {
    const scores = ['72.5', '85.125', '90'];
    expect(
      aggregateVocabScores(scores, {
        aggregation: 'best',
        roundingDecimals: 2,
      }),
    ).toBe('90.00');
    expect(
      aggregateVocabScores(scores, {
        aggregation: 'latest',
        roundingDecimals: 1,
      }),
    ).toBe('90.0');
    expect(
      aggregateVocabScores(scores, {
        aggregation: 'first',
        roundingDecimals: 0,
      }),
    ).toBe('73');
    expect(
      aggregateVocabScores(scores, {
        aggregation: 'average',
        roundingDecimals: 2,
      }),
    ).toBe('82.54');
    expect(
      aggregateVocabScores([], { aggregation: 'average', roundingDecimals: 2 }),
    ).toBeNull();
    expect(
      aggregateVocabScores(['84.125'], {
        aggregation: 'best',
        roundingDecimals: 2,
      }),
    ).toBe('84.13');
    expect(
      aggregateVocabScores(['0.005'], {
        aggregation: 'latest',
        roundingDecimals: 2,
      }),
    ).toBe('0.01');
    expect(
      aggregateVocabScores(['72.5'], {
        aggregation: 'first',
        roundingDecimals: 0,
      }),
    ).toBe('73');
  });
  test('A03/A04 accepts threshold below minimum, equivalence forms and rejects null config minimum', () => {
    expect(
      validateVocabAssessmentPolicy(
        validConfig({
          selectionPolicy: {
            policyKey: 'x',
            assessmentPolicy: { ...validPolicy(), retryThreshold: '70' },
          },
        }),
      ).ok,
    ).toBe(true);
    expect(
      validateVocabAssessmentPolicy(validConfig({ minimumScore: '80.00' })).ok,
    ).toBe(true);
    expect(
      validateVocabAssessmentPolicy(
        validConfig({
          minimumScore: null,
          itemCount: null,
          maxAcademicAttempts: null,
        }),
      ).ok,
    ).toBe(false);
  });

  test('A07 retry/pass/exhaust boundaries for a configured threshold', () => {
    const base = {
      minimumScore: 80,
      retryThreshold: 70,
      maxAcademicAttempts: 3,
    };
    expect(
      classifyVocabItemOutcome({ ...base, score: 80, nextAcademicNo: 1 }),
    ).toBe('passed');
    expect(
      classifyVocabItemOutcome({ ...base, score: 79.99, nextAcademicNo: 1 }),
    ).toBe('in_progress');
    expect(
      classifyVocabItemOutcome({ ...base, score: 70, nextAcademicNo: 1 }),
    ).toBe('in_progress');
    expect(
      classifyVocabItemOutcome({ ...base, score: 69.99, nextAcademicNo: 1 }),
    ).toBe('exhausted');
    expect(
      classifyVocabItemOutcome({ ...base, score: 75, nextAcademicNo: 3 }),
    ).toBe('exhausted');
  });
  test('A02/A11/A12 normalize speech evidence without turning failures into zero', () => {
    const base = {
      locale: 'en-US',
      assessmentMode: 'vocab_focus',
      audioDurationMs: 400,
      metrics: null,
    };
    const evidence = (
      overrides: Record<string, unknown>,
    ): NormalizedSpeechEvidence =>
      ({ ...base, ...overrides }) as unknown as NormalizedSpeechEvidence;
    expect(
      decideVocabAssessment(
        evidence({
          status: 'technical_failed',
          failureCode: 'PROVIDER_TIMEOUT',
        }),
      ),
    ).toEqual({
      kind: 'technical_failed',
      failureCode: 'PROVIDER_TIMEOUT',
      academicAttemptNo: null,
      score: null,
    });
    expect(
      decideVocabAssessment(
        evidence({
          status: 'insufficient',
          failureCode: 'NO_SPEECH_DETECTED',
        }),
      ),
    ).toEqual({
      kind: 'insufficient',
      failureCode: 'NO_SPEECH_DETECTED',
      academicAttemptNo: null,
      score: null,
    });
    expect(
      decideVocabAssessment(
        evidence({ status: 'valid', metrics: { pronunciationScore: null } }),
      ).kind,
    ).toBe('insufficient');
    expect(
      decideVocabAssessment(
        evidence({
          status: 'valid',
          metrics: {
            accuracyScore: null,
            fluencyScore: null,
            completenessScore: null,
            prosodyScore: null,
            pronunciationScore: '87.5',
            words: [],
          },
        }),
      ),
    ).toEqual({ kind: 'assessed', failureCode: null, score: 87.5 });
  });
});
