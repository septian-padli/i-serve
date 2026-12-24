import { describe, expect, test } from 'bun:test';
import type {
  NormalizedSpeechEvidence,
  ProviderJudgment,
} from '../../src/contracts/dto';
import {
  evaluateMixedAnswerAssessment,
  type ComprehensionSlotInput,
  type MixedAnswerInput,
} from '../../src/features/activity/mixed-answer-assessment';
import {
  enforceSpeechPronunciationPolicy,
  validateProviderJudgment,
  validateSpeechEvidence,
} from '../../src/features/conversation/judgment-validator';
import {
  computeConversationScore,
  type CefrLevel,
  type ConversationScoreOutcome,
  type RubricCriterionSpec,
} from '../../src/features/conversation/scoring';
import {
  aggregateVocabScores,
  decideVocabAssessment,
  PROVISIONAL_VOCAB_SCORING_POLICY,
  VOCAB_POLICY_VERSION,
  type VocabAssessmentDecision,
  type VocabAssessmentPolicy,
} from '../../src/features/vocab-focus/vocab-scoring';
import { MockGeminiEvaluatorAdapter } from '../../src/infrastructure/ai/evaluator/mock-gemini-evaluator-adapter';
import {
  classifyEvaluatorFailure,
  runEvaluatorAttempts,
  type EvaluatorAttemptOutcome,
} from '../../src/infrastructure/ai/evaluator/retry-policy';
import type {
  ConversationEvaluationInput,
  ConversationEvaluatorAdapter,
} from '../../src/infrastructure/ai/evaluator/types';
import { MockAzureSpeechAdapter } from '../../src/infrastructure/ai/speech/mock-azure-speech-adapter';
import type {
  SpeechAssessmentAdapter,
  SpeechAssessmentCallResult,
  SpeechSegmentInput,
} from '../../src/infrastructure/ai/speech/types';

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

const EVALUATION_INPUT: ConversationEvaluationInput = {
  sessionId: IDS.sessionId,
  rubricVersionId: IDS.rubricVersionId,
  aiConfigurationVersionId: IDS.aiConfigurationVersionId,
  scenarioTitle: 'Equivalent-evidence scenario',
  scenarioContext: {},
  studentRole: 'student',
  meaning: null,
  rules: [],
  objectiveOutcomes: null,
  timeline: [
    {
      turnNo: 1,
      speaker: 'student',
      text: 'Good evening, I have a reservation.',
      startedAtMs: 0,
      endedAtMs: 900,
    },
  ],
  speechEvidence: [],
  criteria: CRITERIA,
};

const CONVERSATION_SPEECH_INPUT: SpeechSegmentInput = {
  sessionId: IDS.sessionId,
  aiConfigurationVersionId: IDS.aiConfigurationVersionId,
  source: {
    kind: 'conversation',
    conversationSessionId: IDS.sessionId,
  },
  segmentNo: 1,
  startMs: 0,
  endMs: 1200,
  sampleRateHz: 16_000,
  channels: 1,
  pcmBytes: new Uint8Array(3200),
};

const VOCAB_ATTEMPT_ID = '0195b6f0-7c1a-7000-8000-000000000404';

function equivalentRawJudgment(
  ratings: Record<string, string>,
  prose: string,
): unknown {
  return {
    sessionId: IDS.sessionId,
    rubricVersionId: IDS.rubricVersionId,
    aiConfigurationVersionId: IDS.aiConfigurationVersionId,
    judgments: CRITERIA.map((criterion) => ({
      criterionKey: criterion.criterionKey,
      evidenceStatus: 'rated',
      rating: ratings[criterion.criterionKey] ?? '4',
      feedback: `${prose} (${criterion.criterionKey})`,
      supportingReferences: ['turn:1'],
    })),
    feedback: prose,
  };
}

function equivalentEvaluatorDouble(options: {
  ratings: Record<string, string>;
  prose: string;
  failFirstErrorCode?: string;
}): ConversationEvaluatorAdapter {
  let callCount = 0;
  return {
    async evaluate() {
      callCount += 1;
      if (callCount === 1 && options.failFirstErrorCode !== undefined) {
        throw new Error(options.failFirstErrorCode);
      }
      return {
        rawJudgment: equivalentRawJudgment(options.ratings, options.prose),
        providerRequestId: `live-equivalent-req-${callCount}`,
        actualModel: 'equivalent-evaluator-model',
        providerKind: 'live',
        usageMetrics: { inputTokens: 640, outputTokens: 210 },
      };
    },
  };
}

function equivalentSpeechDouble(
  base: SpeechAssessmentAdapter,
  providerKind: 'mock' | 'live',
  label: string,
): SpeechAssessmentAdapter {
  return {
    async assessSegment(input) {
      const result = await base.assessSegment({ ...input, signal: undefined });
      return {
        ...result,
        evidence: {
          ...result.evidence,
          actualModel: `${label}-speech-model`,
        },
        providerRequestId: `${label}-speech-req-${input.segmentNo}`,
        actualModel: `${label}-speech-model`,
        providerKind,
        usageMetrics: {
          ...result.usageMetrics,
          billed: providerKind === 'live',
        },
      };
    },
  };
}

function validateConversationSpeech(
  adapterResult: SpeechAssessmentCallResult,
  segmentNo = CONVERSATION_SPEECH_INPUT.segmentNo,
): NormalizedSpeechEvidence {
  const validation = validateSpeechEvidence(adapterResult.evidence, {
    sessionId: IDS.sessionId,
    aiConfigurationVersionId: IDS.aiConfigurationVersionId,
    segmentNo,
    source: CONVERSATION_SPEECH_INPUT.source,
  });
  if (!validation.ok) {
    throw new Error(`Speech validation failed: ${validation.code}`);
  }
  return validation.evidence;
}

function validatedJudgment(rawJudgment: unknown): ProviderJudgment {
  const validation = validateProviderJudgment(rawJudgment, {
    sessionId: IDS.sessionId,
    rubricVersionId: IDS.rubricVersionId,
    aiConfigurationVersionId: IDS.aiConfigurationVersionId,
    criteria: CRITERIA,
  });
  if (!validation.ok) {
    throw new Error(`Judgment validation failed: ${validation.code}`);
  }
  return validation.judgment;
}

function scoringCore(score: ConversationScoreOutcome) {
  return {
    status: score.status,
    finalScore: score.finalScore,
    weightedMean: score.weightedMean,
    cefrLevel: score.cefrLevel,
    exactRational: score.exactRational,
    dimensions: score.dimensionScores.map((dimension) => ({
      criterionId: dimension.criterionId,
      criterionKey: dimension.criterionKey,
      evidenceStatus: dimension.evidenceStatus,
      rating: dimension.rating,
      weightedScore: dimension.weightedScore,
    })),
  };
}

async function runConversationPipeline(params: {
  evaluator: ConversationEvaluatorAdapter;
  speech: SpeechAssessmentAdapter;
}) {
  const speechCall = await params.speech.assessSegment(
    CONVERSATION_SPEECH_INPUT,
  );
  const speechEvidence = validateConversationSpeech(speechCall);
  const evalCall = await params.evaluator.evaluate(EVALUATION_INPUT);
  const validated = validatedJudgment(evalCall.rawJudgment);
  const policyJudgment = enforceSpeechPronunciationPolicy(validated, CRITERIA, [
    speechEvidence,
  ]);
  const score = computeConversationScore(CRITERIA, policyJudgment.judgments);
  return { speechCall, evalCall, score, judgment: policyJudgment };
}

const PARITY_CASES: Array<{
  name: string;
  ratings: Record<string, string>;
  finalScore: string;
  weightedMean: string;
  cefrLevel: CefrLevel;
}> = [
  {
    name: 'worked example with repeating decimal rounding',
    ratings: {
      coherence: '4',
      fluency: '3',
      pronunciation: '4',
      grammar: '3',
      vocabulary: '4',
      interaction: '4',
    },
    finalScore: '60.833333333333',
    weightedMean: '3.65',
    cefrLevel: 'B2',
  },
  {
    name: 'exact A2 lower boundary',
    ratings: {
      coherence: '1',
      fluency: '1',
      pronunciation: '2',
      grammar: '1',
      vocabulary: '2',
      interaction: '2',
    },
    finalScore: '25',
    weightedMean: '1.5',
    cefrLevel: 'A2',
  },
  {
    name: 'exact C2 lower boundary',
    ratings: {
      coherence: '6',
      fluency: '5',
      pronunciation: '6',
      grammar: '5',
      vocabulary: '5',
      interaction: '6',
    },
    finalScore: '91.666666666667',
    weightedMean: '5.5',
    cefrLevel: 'C2',
  },
];

describe('V10 equivalent evidence scoring parity', () => {
  test('conversation path scores identically through two evaluator and speech adapter doubles', async () => {
    for (const parityCase of PARITY_CASES) {
      const mockEvaluator = new MockGeminiEvaluatorAdapter({
        actualModel: 'mock-evaluator-model',
        defaultStep: {
          mode: 'ratings',
          ratings: parityCase.ratings,
          feedback: 'Mock evaluator prose for the same normalized evidence.',
        },
      });
      const liveEquivalentEvaluator = equivalentEvaluatorDouble({
        ratings: parityCase.ratings,
        prose:
          'Different provider prose describing the same normalized evidence.',
      });

      const mockSpeech = equivalentSpeechDouble(
        new MockAzureSpeechAdapter({ defaultPronunciationScore: 82 }),
        'mock',
        'mock',
      );
      const liveSpeech = equivalentSpeechDouble(
        new MockAzureSpeechAdapter({ defaultPronunciationScore: 82 }),
        'live',
        'live',
      );

      const mockOutcome = await runConversationPipeline({
        evaluator: mockEvaluator,
        speech: mockSpeech,
      });
      const liveOutcome = await runConversationPipeline({
        evaluator: liveEquivalentEvaluator,
        speech: liveSpeech,
      });

      expect(mockOutcome.evalCall.providerKind, parityCase.name).toBe('mock');
      expect(liveOutcome.evalCall.providerKind, parityCase.name).toBe('live');
      expect(mockOutcome.speechCall.providerKind, parityCase.name).toBe('mock');
      expect(liveOutcome.speechCall.providerKind, parityCase.name).toBe('live');
      expect(mockOutcome.evalCall.providerRequestId, parityCase.name).not.toBe(
        liveOutcome.evalCall.providerRequestId,
      );
      expect(mockOutcome.evalCall.usageMetrics, parityCase.name).not.toEqual(
        liveOutcome.evalCall.usageMetrics,
      );

      expect(scoringCore(liveOutcome.score), parityCase.name).toEqual(
        scoringCore(mockOutcome.score),
      );
      expect(mockOutcome.score.status, parityCase.name).toBe('completed');
      expect(mockOutcome.score.finalScore, parityCase.name).toBe(
        parityCase.finalScore,
      );
      expect(mockOutcome.score.weightedMean, parityCase.name).toBe(
        parityCase.weightedMean,
      );
      expect(mockOutcome.score.cefrLevel, parityCase.name).toBe(
        parityCase.cefrLevel,
      );
    }
  });

  test('activity shared scoring and mixed-answer evidence preserve parity across adapter doubles', async () => {
    const ratings = PARITY_CASES[0]!.ratings;
    const mockEvaluator = new MockGeminiEvaluatorAdapter({
      defaultStep: { mode: 'ratings', ratings },
    });
    const liveEquivalentEvaluator = equivalentEvaluatorDouble({
      ratings,
      prose: 'Equivalent live-style evaluator output.',
    });
    const mockOutcome = await runConversationPipeline({
      evaluator: mockEvaluator,
      speech: equivalentSpeechDouble(
        new MockAzureSpeechAdapter({ defaultPronunciationScore: 82 }),
        'mock',
        'mock',
      ),
    });
    const liveOutcome = await runConversationPipeline({
      evaluator: liveEquivalentEvaluator,
      speech: equivalentSpeechDouble(
        new MockAzureSpeechAdapter({ defaultPronunciationScore: 82 }),
        'live',
        'live',
      ),
    });

    // Activity full-answer scoring imports the same computeConversationScore
    // function, so equivalent validated judgments must produce equal scores.
    expect(scoringCore(liveOutcome.score)).toEqual(
      scoringCore(mockOutcome.score),
    );
    expect(
      scoringCore(
        computeConversationScore(CRITERIA, liveOutcome.judgment.judgments),
      ),
    ).toEqual(
      scoringCore(
        computeConversationScore(CRITERIA, mockOutcome.judgment.judgments),
      ),
    );

    const mixedInput = (speechEvidenceCount: number): MixedAnswerInput => {
      const slots: ComprehensionSlotInput[] = [
        {
          position: 1,
          questionId: 'q-1',
          questionType: 'true_false',
          configurationVersionId: 'cfg-1',
          referenceAnswer:
            'False — she prefers something light and cannot tolerate spicy food.',
          answerType: 'boolean',
          status: 'accepted',
          booleanValue: false,
        },
        ...[2, 3, 4, 5].map((position) => ({
          position,
          questionId: `q-${position}`,
          questionType: 'case_study',
          configurationVersionId: 'cfg-1',
          referenceAnswer: null,
          answerType: 'audio',
          status: 'accepted',
          booleanValue: null,
        })),
      ];
      return {
        synthetic: true,
        policyCheck: {
          provenance: {
            status: 'authorized',
            synthetic: true,
            rowId: 'prov-mixed-parity',
          },
          rubricApprovedAt: null,
        },
        interactionStatus: 'finished',
        endReason: 'all_answers',
        slots,
        speechEvidenceCount,
      };
    };

    const countValidSpeech = async (adapter: SpeechAssessmentAdapter) => {
      let valid = 0;
      for (let segmentNo = 1; segmentNo <= 4; segmentNo += 1) {
        const call = await adapter.assessSegment({
          ...CONVERSATION_SPEECH_INPUT,
          segmentNo,
        });
        const evidence = validateConversationSpeech(call, segmentNo);
        if (evidence.status === 'valid') valid += 1;
      }
      return valid;
    };

    const mockSpeechCount = await countValidSpeech(
      new MockAzureSpeechAdapter({ defaultPronunciationScore: 82 }),
    );
    const liveSpeechCount = await countValidSpeech(
      equivalentSpeechDouble(
        new MockAzureSpeechAdapter({ defaultPronunciationScore: 82 }),
        'live',
        'live',
      ),
    );
    expect(mockSpeechCount).toBe(4);
    expect(liveSpeechCount).toBe(4);

    const mockMixed = evaluateMixedAnswerAssessment(
      mixedInput(mockSpeechCount),
    );
    const liveMixed = evaluateMixedAnswerAssessment(
      mixedInput(liveSpeechCount),
    );
    expect(liveMixed).toEqual(mockMixed);
    expect(mockMixed.kind).toBe('synthetic_provisional');
    if (mockMixed.kind === 'synthetic_provisional') {
      expect(mockMixed.finalScore).toBe('100');
      expect(mockMixed.scoreDetails.speaking.assessedAudioSlotCount).toBe(4);
    }

    const realMixed = evaluateMixedAnswerAssessment({
      ...mixedInput(liveSpeechCount),
      synthetic: false,
    });
    expect(realMixed.kind).toBe('withheld');
    expect(realMixed.scoreDetails.withheldReason).toBe(
      'mixed_answer_final_formula_unapproved_v1',
    );
    if (realMixed.kind === 'withheld') {
      expect(realMixed.scoreDetails).not.toHaveProperty(
        'provisionalSyntheticFinalScore',
      );
    }
  });

  test('vocab shared scoring policy produces identical normalized evidence outcomes and rounded aggregates', async () => {
    const baseInput = (): SpeechSegmentInput => ({
      sessionId: IDS.sessionId,
      aiConfigurationVersionId: IDS.aiConfigurationVersionId,
      source: { kind: 'vocab_attempt', vocabAttemptId: VOCAB_ATTEMPT_ID },
      segmentNo: 1,
      startMs: 0,
      endMs: 800,
      sampleRateHz: 16_000,
      channels: 1,
      pcmBytes: new Uint8Array(1600),
      assessmentMode: 'scripted',
      referenceText: 'Reservation',
    });
    const validateVocabSpeech = (
      call: SpeechAssessmentCallResult,
      expectedSource: NonNullable<SpeechSegmentInput['source']>,
    ) => {
      const validation = validateSpeechEvidence(call.evidence, {
        sessionId: IDS.sessionId,
        aiConfigurationVersionId: IDS.aiConfigurationVersionId,
        segmentNo: 1,
        source: expectedSource,
      });
      if (!validation.ok) {
        throw new Error(`Vocab speech validation failed: ${validation.code}`);
      }
      return validation.evidence;
    };

    const mockSpeech = new MockAzureSpeechAdapter({
      defaultPronunciationScore: 87.5,
    });
    const liveSpeech = equivalentSpeechDouble(
      new MockAzureSpeechAdapter({ defaultPronunciationScore: 87.5 }),
      'live',
      'live',
    );
    const mockInput = baseInput();
    const liveInput = baseInput();
    const mockEvidence = validateVocabSpeech(
      await mockSpeech.assessSegment(mockInput),
      mockInput.source!,
    );
    const liveEvidence = validateVocabSpeech(
      await liveSpeech.assessSegment(liveInput),
      liveInput.source!,
    );
    expect(liveEvidence.actualModel).not.toBe(mockEvidence.actualModel);
    expect(liveEvidence.metrics).toEqual(mockEvidence.metrics);

    const mockDecision = decideVocabAssessment(mockEvidence);
    const liveDecision = decideVocabAssessment(liveEvidence);
    expect(liveDecision).toEqual(mockDecision);
    expect(mockDecision).toEqual({
      kind: 'assessed',
      failureCode: null,
      score: 87.5,
    });

    const policy: Pick<
      VocabAssessmentPolicy,
      'aggregation' | 'roundingDecimals'
    > = {
      aggregation: 'average',
      roundingDecimals: 2,
    };
    const scoresFor = (decision: VocabAssessmentDecision) => {
      if (decision.kind !== 'assessed') {
        throw new Error('Expected assessed vocab decision');
      }
      return [decision.score, 72.5, 90];
    };
    const modes = ['best', 'latest', 'first', 'average'] as const;
    const expected: Record<(typeof modes)[number], string> = {
      best: '90.00',
      latest: '90.00',
      first: '87.50',
      average: '83.33',
    };
    for (const aggregation of modes) {
      const currentPolicy = { ...policy, aggregation };
      const mockAggregate = aggregateVocabScores(
        scoresFor(mockDecision),
        currentPolicy,
      );
      const liveAggregate = aggregateVocabScores(
        scoresFor(liveDecision),
        currentPolicy,
      );
      expect(liveAggregate, aggregation).toBe(mockAggregate);
      expect(mockAggregate, aggregation).toBe(expected[aggregation]);
    }
    expect(VOCAB_POLICY_VERSION).toBe(1);
    expect(PROVISIONAL_VOCAB_SCORING_POLICY.approvedForRealParticipants).toBe(
      false,
    );
  });

  test('bounded retry attempt handling is identical across evaluator doubles with the same script', async () => {
    const ratings = PARITY_CASES[0]!.ratings;
    const runAttempts = async (adapter: ConversationEvaluatorAdapter) => {
      const attemptLog: Array<{
        attempt: number;
        status: 'failed' | 'succeeded';
      }> = [];
      const sleeps: number[] = [];
      const result = await runEvaluatorAttempts<ProviderJudgment>({
        maxAttempts: 3,
        operationDeadlineMs: 60_000,
        now: () => 1_000,
        sleep: async (ms) => {
          sleeps.push(ms);
        },
        attempt: async ({
          attempt,
        }): Promise<EvaluatorAttemptOutcome<ProviderJudgment>> => {
          try {
            const call = await adapter.evaluate(EVALUATION_INPUT);
            const validation = validateProviderJudgment(call.rawJudgment, {
              sessionId: IDS.sessionId,
              rubricVersionId: IDS.rubricVersionId,
              aiConfigurationVersionId: IDS.aiConfigurationVersionId,
              criteria: CRITERIA,
            });
            if (!validation.ok) {
              attemptLog.push({ attempt, status: 'failed' });
              return {
                ok: false,
                failure: {
                  failureClass: 'malformed',
                  failureCode: validation.code,
                },
              };
            }
            attemptLog.push({ attempt, status: 'succeeded' });
            return { ok: true, value: validation.judgment };
          } catch (error) {
            const classified = classifyEvaluatorFailure(error);
            attemptLog.push({ attempt, status: 'failed' });
            return {
              ok: false,
              failure: {
                failureClass: classified.failureClass,
                failureCode: 'EVALUATOR_PROVIDER_ERROR',
                ...(classified.retryAfterMs === undefined
                  ? {}
                  : { retryAfterMs: classified.retryAfterMs }),
              },
            };
          }
        },
      });
      return { attemptLog, sleeps, result };
    };

    const mockAdapter = new MockGeminiEvaluatorAdapter({
      defaultStep: { mode: 'ratings', ratings },
    });
    mockAdapter.enqueueSteps({
      mode: 'throw',
      errorCode: 'EVALUATOR_UNAVAILABLE',
    });
    const liveEquivalentAdapter = equivalentEvaluatorDouble({
      ratings,
      prose: 'Equivalent provider output after a transient failure.',
      failFirstErrorCode: 'EVALUATOR_UNAVAILABLE',
    });

    const mockRun = await runAttempts(mockAdapter);
    const liveRun = await runAttempts(liveEquivalentAdapter);

    expect(liveRun.result.ok).toBe(mockRun.result.ok);
    expect(liveRun.result.attempts).toBe(mockRun.result.attempts);
    expect(liveRun.attemptLog).toEqual(mockRun.attemptLog);
    expect(liveRun.sleeps).toEqual(mockRun.sleeps);
    expect(mockRun.result.ok).toBe(true);
    if (mockRun.result.ok && liveRun.result.ok) {
      expect(mockRun.result.attempts).toBe(2);
      const judgmentScoring = (judgment: ProviderJudgment) =>
        judgment.judgments.map(({ criterionKey, evidenceStatus, rating }) => ({
          criterionKey,
          evidenceStatus,
          rating,
        }));
      expect(judgmentScoring(liveRun.result.value)).toEqual(
        judgmentScoring(mockRun.result.value),
      );
    }
    expect(mockRun.sleeps).toEqual([500]);
    expect(mockRun.attemptLog).toEqual([
      { attempt: 1, status: 'failed' },
      { attempt: 2, status: 'succeeded' },
    ]);
  });
});
