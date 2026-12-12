import { describe, expect, test } from 'bun:test';
import type { CriterionJudgment } from '../../src/contracts/dto';
import {
  validateProviderJudgment,
  validateSpeechEvidence,
} from '../../src/features/conversation/judgment-validator';
import {
  classifyCefrLevel,
  computeConversationScore,
  parseDecimalToRational,
  type RubricCriterionSpec,
} from '../../src/features/conversation/scoring';

const SAMPLE_IDS = {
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

function makeJudgments(ratings: string[]): CriterionJudgment[] {
  return CRITERIA.map((criterion, index) => ({
    criterionKey: criterion.criterionKey,
    evidenceStatus: 'rated',
    rating: ratings[index],
    feedback: `Feedback for ${criterion.criterionKey}`,
    supportingReferences: [`turn:${index + 1}`],
  }));
}

describe('deterministic CEFR rational scoring (AI_ARCHITECTURE §6.1)', () => {
  test('computes the exact worked example (4, 3, 4, 3, 4, 4)', () => {
    const outcome = computeConversationScore(
      CRITERIA,
      makeJudgments(['4', '3', '4', '3', '4', '4']),
    );

    expect(outcome.status).toBe('completed');
    if (outcome.status === 'completed') {
      expect(outcome.exactRational.finalScore).toEqual({
        num: '365',
        den: '6',
      });
      expect(outcome.exactRational.weightedMean).toEqual({
        num: '73',
        den: '20',
      });
      expect(outcome.finalScore).toBe('60.833333333333');
      expect(outcome.weightedMean).toBe('3.65');
      expect(outcome.cefrLevel).toBe('B2');
    }
  });

  test('computes minimum fully rated score (1, 1, 1, 1, 1, 1) as 100/6 and A1', () => {
    const outcome = computeConversationScore(
      CRITERIA,
      makeJudgments(['1', '1', '1', '1', '1', '1']),
    );

    expect(outcome.status).toBe('completed');
    if (outcome.status === 'completed') {
      expect(outcome.exactRational.finalScore).toEqual({ num: '50', den: '3' });
      expect(outcome.exactRational.weightedMean).toEqual({
        num: '1',
        den: '1',
      });
      expect(outcome.finalScore).toBe('16.666666666667');
      expect(outcome.weightedMean).toBe('1');
      expect(outcome.cefrLevel).toBe('A1');
    }
  });

  test('classifies exact unrounded rational CEFR boundaries', () => {
    expect(classifyCefrLevel(parseDecimalToRational('1'))).toBe('A1');
    expect(classifyCefrLevel(parseDecimalToRational('1.499999999'))).toBe('A1');
    expect(classifyCefrLevel(parseDecimalToRational('1.5'))).toBe('A2');
    expect(classifyCefrLevel(parseDecimalToRational('2.499999999'))).toBe('A2');
    expect(classifyCefrLevel(parseDecimalToRational('2.5'))).toBe('B1');
    expect(classifyCefrLevel(parseDecimalToRational('3.499999999'))).toBe('B1');
    expect(classifyCefrLevel(parseDecimalToRational('3.5'))).toBe('B2');
    expect(classifyCefrLevel(parseDecimalToRational('4.499999999'))).toBe('B2');
    expect(classifyCefrLevel(parseDecimalToRational('4.5'))).toBe('C1');
    expect(classifyCefrLevel(parseDecimalToRational('5.499999999'))).toBe('C1');
    expect(classifyCefrLevel(parseDecimalToRational('5.5'))).toBe('C2');
    expect(classifyCefrLevel(parseDecimalToRational('6'))).toBe('C2');
  });

  test('withholds aggregate score and CEFR when any required criterion is NE without imputing', () => {
    const judgments = makeJudgments(['4', '3', '4', '3', '4', '4']);
    judgments[1] = {
      criterionKey: 'fluency',
      evidenceStatus: 'ne',
      rating: null,
      feedback: 'Too few audible words to rate fluency.',
      supportingReferences: [],
    };

    const outcome = computeConversationScore(CRITERIA, judgments);
    expect(outcome.status).toBe('withheld');
    expect(outcome.finalScore).toBeNull();
    expect(outcome.weightedMean).toBeNull();
    expect(outcome.cefrLevel).toBeNull();

    const fluencyDim = outcome.dimensionScores.find(
      (d) => d.criterionKey === 'fluency',
    );
    const coherenceDim = outcome.dimensionScores.find(
      (d) => d.criterionKey === 'coherence',
    );
    expect(fluencyDim?.evidenceStatus).toBe('ne');
    expect(fluencyDim?.rating).toBeNull();
    expect(fluencyDim?.weightedScore).toBeNull();
    expect(coherenceDim?.evidenceStatus).toBe('rated');
    expect(coherenceDim?.rating).toBe('4');
    expect(coherenceDim?.weightedScore).toBe('10');
  });
});

describe('semantic validation of ProviderJudgment & NormalizedSpeechEvidence', () => {
  test('rejects unknown, duplicate, missing criteria, version mismatches, illegal steps, and missing references', () => {
    const validPayload = {
      ...SAMPLE_IDS,
      judgments: makeJudgments(['4', '3', '4', '3', '4', '4']),
      feedback: 'Good clarity.',
    };
    expect(
      validateProviderJudgment(validPayload, {
        ...SAMPLE_IDS,
        criteria: CRITERIA,
      }).ok,
    ).toBe(true);

    // Mismatched rubricVersionId
    const wrongRubric = validateProviderJudgment(
      {
        ...validPayload,
        rubricVersionId: '0195b6f0-7c1a-7000-8000-000000000099',
      },
      { ...SAMPLE_IDS, criteria: CRITERIA },
    );
    expect(wrongRubric.ok).toBe(false);

    // Out-of-range rating (7) and non-step rating (2.5)
    const badRatings = structuredClone(validPayload);
    badRatings.judgments[0].rating = '7';
    badRatings.judgments[1].rating = '2.5';
    expect(
      validateProviderJudgment(badRatings, {
        ...SAMPLE_IDS,
        criteria: CRITERIA,
      }).ok,
    ).toBe(false);

    // Empty supportingReferences on rated criterion
    const missingRefs = structuredClone(validPayload);
    missingRefs.judgments[0].supportingReferences = [];
    expect(
      validateProviderJudgment(missingRefs, {
        ...SAMPLE_IDS,
        criteria: CRITERIA,
      }).ok,
    ).toBe(false);

    // Duplicate + missing criterion
    const dupCriterion = structuredClone(validPayload);
    dupCriterion.judgments[5] = { ...dupCriterion.judgments[0] };
    expect(
      validateProviderJudgment(dupCriterion, {
        ...SAMPLE_IDS,
        criteria: CRITERIA,
      }).ok,
    ).toBe(false);

    // Required criterion marked not_applicable
    const requiredNa = structuredClone(validPayload);
    requiredNa.judgments[0] = {
      criterionKey: 'coherence',
      evidenceStatus: 'not_applicable',
      rating: null,
      feedback: null,
      supportingReferences: [],
    };
    expect(
      validateProviderJudgment(requiredNa, {
        ...SAMPLE_IDS,
        criteria: CRITERIA,
      }).ok,
    ).toBe(false);
  });

  test('validates NormalizedSpeechEvidence source alignment and [0, 100] bounds', () => {
    const validEvidence = {
      sessionId: SAMPLE_IDS.sessionId,
      aiConfigurationVersionId: SAMPLE_IDS.aiConfigurationVersionId,
      source: {
        kind: 'conversation',
        conversationSessionId: SAMPLE_IDS.sessionId,
      },
      segmentNo: 1,
      status: 'valid',
      provider: 'azure',
      actualModel: 'azure-mock',
      locale: 'en-US',
      assessmentMode: 'unscripted',
      metrics: {
        accuracyScore: '85',
        fluencyScore: '80',
        completenessScore: '90',
        prosodyScore: '78',
        pronunciationScore: '83',
        words: [],
      },
      audioDurationMs: '1200',
      failureCode: null,
    };

    expect(
      validateSpeechEvidence(validEvidence, {
        sessionId: SAMPLE_IDS.sessionId,
        aiConfigurationVersionId: SAMPLE_IDS.aiConfigurationVersionId,
        segmentNo: 1,
      }).ok,
    ).toBe(true);

    const outOfRange = structuredClone(validEvidence);
    outOfRange.metrics.accuracyScore = '105';
    expect(
      validateSpeechEvidence(outOfRange, {
        sessionId: SAMPLE_IDS.sessionId,
        aiConfigurationVersionId: SAMPLE_IDS.aiConfigurationVersionId,
        segmentNo: 1,
      }).ok,
    ).toBe(false);

    const badTechnical = {
      ...validEvidence,
      status: 'technical_failed',
      failureCode: 'ERR',
    };
    expect(
      validateSpeechEvidence(badTechnical, {
        sessionId: SAMPLE_IDS.sessionId,
        aiConfigurationVersionId: SAMPLE_IDS.aiConfigurationVersionId,
        segmentNo: 1,
      }).ok,
    ).toBe(false);
  });
});
