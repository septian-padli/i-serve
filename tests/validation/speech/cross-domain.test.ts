import { describe, expect, test } from 'bun:test';
import {
  computeConversationScore,
  type RubricCriterionSpec,
} from '../../../src/features/conversation/scoring';
import type { CriterionJudgment } from '../../../src/contracts/dto';
import { checkCrossDomainJourneys } from '../../../scripts/validation/speech/cross-domain';
import {
  validateUploadInput,
  VALID_AUDIO_FIXTURES,
} from '../../../scripts/validation/speech/fixtures-cases';
import { assessWithFixture } from '../../../scripts/validation/speech/fake-provider';
import { enforceSpeechPronunciationPolicy } from '../../../src/features/conversation/judgment-validator';

describe('P03 offline speech cross-domain journeys J6-01..J6-04 (A09-A12)', () => {
  test('J6-01: insufficient speech withholds conversation aggregate without fabricated rating', async () => {
    const criteria: RubricCriterionSpec[] = [
      {
        id: 'c1',
        criterionKey: 'fluency',
        required: true,
        ratingMin: '1',
        ratingMax: '6',
        ratingStep: '0.5',
        weight: '1',
      },
    ];
    const judgments: CriterionJudgment[] = [
      {
        criterionKey: 'fluency',
        evidenceStatus: 'ne',
        rating: null,
        feedback: 'INSUFFICIENT_SPEECH (synthetic)',
        supportingReferences: [],
      },
    ];
    const score = computeConversationScore(criteria, judgments);
    const speech = await assessWithFixture('no-match');
    expect(score.status).toBe('withheld');
    expect(score.finalScore).toBeNull();
    expect(speech.result.evidence.status).toBe('insufficient');
    expect(speech.result.evidence.failureCode).toBe('INSUFFICIENT_SPEECH');
  });

  test('J6-02: spoken slot validates PCM WAV while boolean answer has no audio segment', () => {
    const spoken = VALID_AUDIO_FIXTURES[0];
    expect(validateUploadInput(spoken.bytes(), spoken.mime).accepted).toBe(
      true,
    );
    const booleanAnswer: { answer: boolean; audio?: Uint8Array } = {
      answer: true,
    };
    expect(booleanAnswer.audio).toBeUndefined();
  });

  test('J6-03: Vocab scripted pronunciation uses reference text without inventing numeric threshold', async () => {
    const { result, fetch } = await assessWithFixture('valid-nested', {
      assessmentMode: 'scripted',
      referenceText: 'Could I have the bill, please?',
      source: {
        kind: 'vocab_attempt',
        vocabAttemptId: '01950000-0000-7000-8000-000000000404',
      },
    });
    expect(result.evidence.status).toBe('valid');
    expect(result.evidence.assessmentMode).toBe('scripted');
    expect(result.evidence.source.kind).toBe('vocab_attempt');
    expect(fetch.calls[0].assessmentHeader?.ReferenceText).toBe(
      'Could I have the bill, please?',
    );
  });

  test('out-of-range pronunciation score is withheld as ne by P02 policy', async () => {
    const { result } = await assessWithFixture('out-of-range-metric');
    expect(result.evidence.status).toBe('valid');
    expect(result.evidence.metrics?.pronunciationScore).toBeNull();
    const criteria: RubricCriterionSpec[] = [
      {
        id: 'c1',
        criterionKey: 'pronunciation',
        required: true,
        ratingMin: '1',
        ratingMax: '6',
        ratingStep: '0.5',
        weight: '1',
      },
    ];
    const judgment = {
      sessionId: '01950000-0000-7000-8000-000000000101',
      rubricVersionId: '01950000-0000-7000-8000-000000000202',
      aiConfigurationVersionId: '01950000-0000-7000-8000-000000000303',
      judgments: [
        {
          criterionKey: 'pronunciation' as const,
          evidenceStatus: 'rated' as const,
          rating: '4',
          feedback: 'synthetic provisional rating',
          supportingReferences: [],
        },
      ],
      feedback: 'synthetic provisional feedback',
    };
    const enforced = enforceSpeechPronunciationPolicy(judgment, criteria, [
      result.evidence,
    ]);
    expect(enforced.judgments[0]?.evidenceStatus).toBe('ne');
    expect(enforced.judgments[0]?.rating).toBeNull();
    const score = computeConversationScore(criteria, enforced.judgments);
    expect(score.finalScore).toBeNull();
  });
  test('J6-04: technical speech failure yields no score metrics and no billed usage', async () => {
    const { result } = await assessWithFixture('http-503');
    expect(result.evidence.status).toBe('technical_failed');
    expect(result.evidence.metrics).toBeNull();
    expect(result.usageMetrics.billed).toBe(false);
  });

  test('journey evidence strings report PASS_OFFLINE for all four journeys', async () => {
    const journeys = await checkCrossDomainJourneys();
    for (const [key, evidence] of Object.entries(journeys)) {
      if (key === 'retryOk') {
        expect(evidence).toBe('true');
      } else {
        expect(evidence).toContain('PASS_OFFLINE');
      }
    }
  });
});
