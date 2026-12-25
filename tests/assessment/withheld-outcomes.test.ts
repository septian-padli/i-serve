import { describe, expect, test } from 'bun:test';
import type {
  CriterionJudgment,
  NormalizedSpeechEvidence,
  ProviderJudgment,
} from '../../src/contracts/dto';
import { evaluateEvidencePolicy } from '../../src/features/policy/evidence-policy';
import {
  enforceSpeechPronunciationPolicy,
  validateProviderJudgment,
  validateSpeechEvidence,
} from '../../src/features/conversation/judgment-validator';
import {
  computeConversationScore,
  type RubricCriterionSpec,
} from '../../src/features/conversation/scoring';
import {
  aggregateVocabScores,
  assertVocabScoringAllowed,
  decideVocabAssessment,
  validateVocabAssessmentPolicy,
} from '../../src/features/vocab-focus/vocab-scoring';
import { MockGeminiEvaluatorAdapter } from '../../src/infrastructure/ai/evaluator/mock-gemini-evaluator-adapter';
import { MockAzureSpeechAdapter } from '../../src/infrastructure/ai/speech/mock-azure-speech-adapter';
import type { SpeechSegmentInput } from '../../src/infrastructure/ai/speech/types';

const IDS = {
  sessionId: '0195b6f0-7c1a-7000-8000-000000000001',
  rubricVersionId: '0195b6f0-7c1a-7000-8000-000000000002',
  aiConfigurationVersionId: '0195b6f0-7c1a-7000-8000-000000000003',
};

const CRITERIA: RubricCriterionSpec[] = [
  {
    id: '0195b6f0-7c1a-7000-8000-000000000011',
    criterionKey: 'coherence',
    required: true,
    ratingMin: '1',
    ratingMax: '6',
    ratingStep: '1',
    weight: '15',
  },
  {
    id: '0195b6f0-7c1a-7000-8000-000000000012',
    criterionKey: 'fluency',
    required: true,
    ratingMin: '1',
    ratingMax: '6',
    ratingStep: '1',
    weight: '20',
  },
  {
    id: '0195b6f0-7c1a-7000-8000-000000000013',
    criterionKey: 'pronunciation',
    required: true,
    ratingMin: '1',
    ratingMax: '6',
    ratingStep: '1',
    weight: '15',
  },
  {
    id: '0195b6f0-7c1a-7000-8000-000000000014',
    criterionKey: 'grammar',
    required: true,
    ratingMin: '1',
    ratingMax: '6',
    ratingStep: '1',
    weight: '15',
  },
  {
    id: '0195b6f0-7c1a-7000-8000-000000000015',
    criterionKey: 'vocabulary',
    required: true,
    ratingMin: '1',
    ratingMax: '6',
    ratingStep: '1',
    weight: '15',
  },
  {
    id: '0195b6f0-7c1a-7000-8000-000000000016',
    criterionKey: 'interaction',
    required: true,
    ratingMin: '1',
    ratingMax: '6',
    ratingStep: '1',
    weight: '20',
  },
];

function ratedJudgment(): ProviderJudgment {
  return {
    ...IDS,
    feedback: 'Rated evidence.',
    judgments: CRITERIA.map((criterion): CriterionJudgment => ({
      criterionKey: criterion.criterionKey,
      evidenceStatus: 'rated',
      rating: '4',
      feedback: `Rated ${criterion.criterionKey}.`,
      supportingReferences: ['turn:1'],
    })),
  };
}

function speechEvidence(
  overrides: Partial<NormalizedSpeechEvidence> = {},
): NormalizedSpeechEvidence {
  return {
    sessionId: IDS.sessionId,
    aiConfigurationVersionId: IDS.aiConfigurationVersionId,
    source: {
      kind: 'conversation',
      conversationSessionId: IDS.sessionId,
    },
    segmentNo: 1,
    status: 'valid',
    provider: 'azure',
    actualModel: 'mock-speech-model',
    locale: 'en-US',
    assessmentMode: 'unscripted',
    metrics: {
      accuracyScore: '82',
      fluencyScore: '81',
      completenessScore: '92',
      prosodyScore: '79.5',
      pronunciationScore: '82',
      words: [],
    },
    audioDurationMs: '1200',
    failureCode: null,
    ...overrides,
  };
}

describe('V11 typed withheld outcomes without fabricated grades', () => {
  test('missing rubric approval blocks protected processing and score release for participants', () => {
    const decision = evaluateEvidencePolicy({
      provenance: { status: 'unknown', synthetic: false },
      sessionSynthetic: false,
      rubricApproved: false,
      privacyApproved: true,
      consent: { state: 'active', recorded: true },
      providers: [],
      assessmentStatus: 'completed',
    });
    expect(decision.processing).toEqual({
      allowed: false,
      withholdReason: 'rubric_unapproved',
    });
    expect(decision.result).toEqual({
      scoreReleasable: false,
      reason: 'rubric_unapproved',
    });
  });

  test('pronunciation criterion without valid speech evidence withholds aggregate null instead of zero', () => {
    const judgment = ratedJudgment();
    const noSpeech = speechEvidence({
      status: 'technical_failed',
      metrics: null,
      failureCode: 'SPEECH_PROVIDER_TIMEOUT',
    });
    const speechValidation = validateSpeechEvidence(noSpeech, {
      sessionId: IDS.sessionId,
      aiConfigurationVersionId: IDS.aiConfigurationVersionId,
      segmentNo: 1,
      source: noSpeech.source,
    });
    expect(speechValidation.ok).toBe(true);
    if (!speechValidation.ok) return;

    const policyJudgment = enforceSpeechPronunciationPolicy(
      judgment,
      CRITERIA,
      [speechValidation.evidence],
    );
    const pronunciation = policyJudgment.judgments.find(
      (item) => item.criterionKey === 'pronunciation',
    );
    expect(pronunciation?.evidenceStatus).toBe('ne');
    expect(pronunciation?.rating).toBeNull();

    const outcome = computeConversationScore(
      CRITERIA,
      policyJudgment.judgments,
    );
    expect(outcome.status).toBe('withheld');
    expect(outcome.finalScore).toBeNull();
    expect(outcome.weightedMean).toBeNull();
    expect(outcome.cefrLevel).toBeNull();
    expect(outcome.exactRational).toBeNull();
    expect(outcome.finalScore).not.toBe('0');

    const withValidSpeech = enforceSpeechPronunciationPolicy(
      judgment,
      CRITERIA,
      [speechEvidence()],
    );
    expect(
      computeConversationScore(CRITERIA, withValidSpeech.judgments).status,
    ).toBe('completed');
  });

  test('malformed provider output yields typed validation failure rather than a score', async () => {
    const malformedInputs: unknown[] = [
      null,
      'not-a-json-object',
      {},
      {
        ...IDS,
        judgments: [],
        feedback: null,
      },
    ];
    for (const raw of malformedInputs) {
      const validation = validateProviderJudgment(raw, {
        sessionId: IDS.sessionId,
        rubricVersionId: IDS.rubricVersionId,
        aiConfigurationVersionId: IDS.aiConfigurationVersionId,
        criteria: CRITERIA,
      });
      expect(validation.ok).toBe(false);
      if (!validation.ok) {
        expect(validation.code).toBe('INVALID_PROVIDER_JUDGMENT');
        expect(validation.reasons.length).toBeGreaterThan(0);
      }
    }

    const malformedAdapter = new MockGeminiEvaluatorAdapter();
    malformedAdapter.enqueueSteps({ mode: 'malformed' });
    const adapterResult = await malformedAdapter.evaluate({
      sessionId: IDS.sessionId,
      rubricVersionId: IDS.rubricVersionId,
      aiConfigurationVersionId: IDS.aiConfigurationVersionId,
      scenarioTitle: 'Malformed provider check',
      scenarioContext: {},
      studentRole: 'student',
      meaning: null,
      rules: [],
      objectiveOutcomes: null,
      timeline: [],
      speechEvidence: [],
      criteria: CRITERIA,
    });
    const adapterValidation = validateProviderJudgment(
      adapterResult.rawJudgment,
      {
        sessionId: IDS.sessionId,
        rubricVersionId: IDS.rubricVersionId,
        aiConfigurationVersionId: IDS.aiConfigurationVersionId,
        criteria: CRITERIA,
      },
    );
    expect(adapterValidation).toMatchObject({
      ok: false,
      code: 'INVALID_PROVIDER_JUDGMENT',
    });

    const malformedSpeech = validateSpeechEvidence(
      { status: 'valid', metrics: { pronunciationScore: '82' } },
      {
        sessionId: IDS.sessionId,
        aiConfigurationVersionId: IDS.aiConfigurationVersionId,
        segmentNo: 1,
      },
    );
    expect(malformedSpeech).toMatchObject({
      ok: false,
      code: 'INVALID_SPEECH_EVIDENCE',
    });
  });

  test('unresolved vocab policy fails closed while genuine zero stays distinct from null', async () => {
    const unresolved = validateVocabAssessmentPolicy({
      itemCount: 3,
      minimumScore: '80',
      maxAcademicAttempts: 2,
      selectionPolicy: null,
      progressionPolicy: null,
    });
    expect(unresolved).toEqual({ ok: true, policy: null });

    const malformed = validateVocabAssessmentPolicy({
      itemCount: 3,
      minimumScore: '80',
      maxAcademicAttempts: 2,
      selectionPolicy: {
        policyKey: 'synthetic-v1',
        assessmentPolicy: { version: 1 },
      },
      progressionPolicy: { policyKey: 'synthetic-v1' },
    });
    expect(malformed.ok).toBe(false);
    if (!malformed.ok) {
      expect(malformed.failure.code).toBe('ACADEMIC_POLICY_REQUIRED');
    }

    const realGate = assertVocabScoringAllowed({ synthetic: false });
    expect(realGate.ok).toBe(false);
    if (!realGate.ok) {
      expect(realGate.failure.code).toBe('ACADEMIC_POLICY_REQUIRED');
    }
    const syntheticGate = assertVocabScoringAllowed({ synthetic: true });
    expect(syntheticGate).toMatchObject({
      ok: true,
      provisional: true,
      policyId: 'synthetic-provisional-v0',
    });

    expect(
      aggregateVocabScores([], { aggregation: 'average', roundingDecimals: 2 }),
    ).toBeNull();
    expect(
      aggregateVocabScores(['0'], {
        aggregation: 'average',
        roundingDecimals: 2,
      }),
    ).toBe('0.00');
    expect(
      aggregateVocabScores(['0'], { aggregation: 'best', roundingDecimals: 0 }),
    ).toBe('0');

    const speechInput: SpeechSegmentInput = {
      sessionId: IDS.sessionId,
      aiConfigurationVersionId: IDS.aiConfigurationVersionId,
      source: {
        kind: 'vocab_attempt',
        vocabAttemptId: '0195b6f0-7c1a-7000-8000-000000000404',
      },
      segmentNo: 1,
      startMs: 0,
      endMs: 400,
      sampleRateHz: 16_000,
      channels: 1,
      pcmBytes: new Uint8Array(800),
      assessmentMode: 'scripted',
      referenceText: 'Reservation',
    };
    const zeroSpeech = new MockAzureSpeechAdapter({
      defaultPronunciationScore: 0,
    });
    const zeroCall = await zeroSpeech.assessSegment(speechInput);
    expect(decideVocabAssessment(zeroCall.evidence)).toEqual({
      kind: 'assessed',
      failureCode: null,
      score: 0,
    });

    const insufficientSpeech = new MockAzureSpeechAdapter({
      defaultMode: 'insufficient',
    });
    const insufficientCall =
      await insufficientSpeech.assessSegment(speechInput);
    expect(decideVocabAssessment(insufficientCall.evidence)).toEqual({
      kind: 'insufficient',
      failureCode: 'INSUFFICIENT_SPEECH',
      academicAttemptNo: null,
      score: null,
    });

    expect(
      decideVocabAssessment(
        speechEvidence({
          source: speechInput.source!,
          metrics: {
            accuracyScore: null,
            fluencyScore: null,
            completenessScore: null,
            prosodyScore: null,
            pronunciationScore: null,
            words: [],
          },
        }),
      ),
    ).toEqual({
      kind: 'insufficient',
      failureCode: 'PRONUNCIATION_METRIC_UNAVAILABLE',
      academicAttemptNo: null,
      score: null,
    });
  });
});
