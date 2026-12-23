import { describe, expect, test } from 'bun:test';
import type {
  NormalizedSpeechEvidence,
  ProviderJudgment,
} from '../../src/contracts/dto';
import { enforceSpeechPronunciationPolicy } from '../../src/features/conversation/judgment-validator';
import type { RubricCriterionSpec } from '../../src/features/conversation/scoring';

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
    criterionKey: 'pronunciation',
    required: true,
    ratingMin: '1',
    ratingMax: '6',
    ratingStep: '1',
    weight: '15',
  },
];

function judgment(): ProviderJudgment {
  return {
    ...IDS,
    feedback: 'Feedback.',
    judgments: [
      {
        criterionKey: 'coherence',
        evidenceStatus: 'rated',
        rating: '4',
        feedback: 'Clear.',
        supportingReferences: ['turn-1'],
      },
      {
        criterionKey: 'pronunciation',
        evidenceStatus: 'rated',
        rating: '4',
        feedback: 'Clear speech.',
        supportingReferences: ['turn-1'],
      },
    ],
  };
}

function speech(
  status: NormalizedSpeechEvidence['status'],
  pronunciationScore: string | null,
): NormalizedSpeechEvidence {
  return {
    sessionId: IDS.sessionId,
    aiConfigurationVersionId: IDS.aiConfigurationVersionId,
    source: {
      kind: 'conversation',
      conversationSessionId: IDS.sessionId,
    },
    segmentNo: 1,
    status,
    provider: 'azure',
    actualModel: 'mock',
    locale: 'en-US',
    assessmentMode: 'unscripted',
    metrics:
      status === 'technical_failed'
        ? null
        : {
            accuracyScore: pronunciationScore,
            fluencyScore: pronunciationScore,
            completenessScore: pronunciationScore,
            prosodyScore: pronunciationScore,
            pronunciationScore,
            words: [],
          },
    audioDurationMs: '1200',
    failureCode:
      status === 'technical_failed'
        ? 'SPEECH_PROVIDER_TIMEOUT'
        : status === 'insufficient'
          ? 'INSUFFICIENT_SPEECH'
          : null,
  };
}

describe('P02 pronunciation speech-evidence policy', () => {
  test('keeps a provider rating when a valid speech segment carries pronunciation evidence', () => {
    const result = enforceSpeechPronunciationPolicy(
      judgment(),
      CRITERIA,
      [speech('valid', '82')],
    );
    expect(result.judgments[1]?.evidenceStatus).toBe('rated');
    expect(result.judgments[1]?.rating).toBe('4');
  });

  test('withholds pronunciation as ne when speech evidence is technical_failed or insufficient', () => {
    for (const evidence of [
      speech('technical_failed', null),
      speech('insufficient', null),
    ]) {
      const result = enforceSpeechPronunciationPolicy(
        judgment(),
        CRITERIA,
        [evidence],
      );
      const pronunciation = result.judgments.find(
        (item) => item.criterionKey === 'pronunciation',
      );
      expect(pronunciation?.evidenceStatus).toBe('ne');
      expect(pronunciation?.rating).toBeNull();
      expect(pronunciation?.feedback).toContain('usable speech');
      expect(result.judgments[0]?.evidenceStatus).toBe('rated');
    }
  });

  test('withholds pronunciation when no speech evidence exists at all', () => {
    const result = enforceSpeechPronunciationPolicy(judgment(), CRITERIA, []);
    const pronunciation = result.judgments.find(
      (item) => item.criterionKey === 'pronunciation',
    );
    expect(pronunciation?.evidenceStatus).toBe('ne');
    expect(pronunciation?.rating).toBeNull();
  });

  test('does not upgrade an already-NE pronunciation judgment', () => {
    const input = judgment();
    input.judgments[1] = {
      ...input.judgments[1]!,
      evidenceStatus: 'ne',
      rating: null,
      feedback: 'Insufficient audio.',
      supportingReferences: [],
    };
    const result = enforceSpeechPronunciationPolicy(
      input,
      CRITERIA,
      [speech('valid', '82')],
    );
    expect(result.judgments[1]?.evidenceStatus).toBe('ne');
    expect(result.judgments[1]?.feedback).toBe('Insufficient audio.');
  });
});
