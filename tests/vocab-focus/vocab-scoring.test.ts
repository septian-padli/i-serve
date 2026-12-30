import { describe, expect, test } from 'bun:test';
import type { NormalizedSpeechEvidence } from '../../src/contracts/dto';
import {
  computeLexicalSimilarity,
  computeVocabItemScore,
  decideVocabAssessment,
} from '../../src/features/vocab-focus/vocab-scoring';

const SESSION_ID = '01950000-0000-7000-8000-000000000101';
const CONFIG_ID = '01950000-0000-7000-8000-000000000202';
const ATTEMPT_ID = '01950000-0000-7000-8000-000000000404';

function makeValidEvidence(
  metrics: NonNullable<NormalizedSpeechEvidence['metrics']>,
): NormalizedSpeechEvidence {
  return {
    sessionId: SESSION_ID,
    aiConfigurationVersionId: CONFIG_ID,
    source: { kind: 'vocab_attempt', vocabAttemptId: ATTEMPT_ID },
    segmentNo: 1,
    status: 'valid',
    provider: 'azure',
    actualModel: 'azure-speech-pronunciation-v1',
    locale: 'en-US',
    assessmentMode: 'scripted',
    metrics,
    audioDurationMs: '1200',
    failureCode: null,
  };
}

describe('computeLexicalSimilarity', () => {
  test('scores disfashion vs dissatisfaction below the single-word guard threshold', () => {
    const similarity = computeLexicalSimilarity(
      'Disfashion',
      'Dissatisfaction',
    );
    expect(similarity).toBeLessThan(0.78);
  });

  test('ignores case and punctuation for identical text', () => {
    expect(
      computeLexicalSimilarity('Dissatisfaction!', 'dissatisfaction'),
    ).toBe(1);
  });
});

describe('computeVocabItemScore & decideVocabAssessment', () => {
  test('fails "Dissatisfaction" spoken as "Disfashion" even with inflated raw PronScore 82.6', () => {
    const evidence = makeValidEvidence({
      accuracyScore: '78',
      fluencyScore: '90',
      completenessScore: '100',
      prosodyScore: null,
      pronunciationScore: '82.6',
      recognizedText: 'Disfashion',
      words: [
        {
          word: 'Dissatisfaction',
          accuracyScore: '78',
          errorType: 'Mispronunciation',
          phonemes: [
            { phoneme: 'd', accuracyScore: '85' },
            { phoneme: 'ih', accuracyScore: '80' },
            { phoneme: 's', accuracyScore: '40' },
            { phoneme: 'ae', accuracyScore: '35' },
            { phoneme: 't', accuracyScore: '20' },
          ],
        },
      ],
    });

    const decision = decideVocabAssessment(evidence, {
      referenceText: 'Dissatisfaction',
    });

    expect(decision.kind).toBe('assessed');
    if (decision.kind !== 'assessed') return;
    expect(decision.score).toBeLessThan(60);
    expect(decision.diagnostics?.lexicalMismatch).toBe(true);
    expect(decision.diagnostics?.mispronouncedWords).toEqual([
      'Dissatisfaction',
    ]);
    expect(decision.diagnostics?.weakPhonemeRatio).toBeGreaterThanOrEqual(0.25);
  });

  test('passes clear Indonesian-accented pronunciation with minor stress variation', () => {
    const evidence = makeValidEvidence({
      accuracyScore: '84',
      fluencyScore: null,
      completenessScore: '100',
      prosodyScore: null,
      pronunciationScore: '84',
      recognizedText: 'dissatisfaction',
      words: [
        {
          word: 'Dissatisfaction',
          accuracyScore: '84',
          errorType: 'None',
          phonemes: [
            { phoneme: 'd', accuracyScore: '90' },
            { phoneme: 'ih', accuracyScore: '78' },
            { phoneme: 's', accuracyScore: '88' },
            { phoneme: 'ae', accuracyScore: '80' },
            { phoneme: 't', accuracyScore: '72' },
          ],
        },
      ],
    });

    const decision = decideVocabAssessment(evidence, {
      referenceText: 'Dissatisfaction',
    });
    expect(decision.kind).toBe('assessed');
    if (decision.kind !== 'assessed') return;
    // 0.80 * 84 + 0.20 * 100 = 87.2
    expect(decision.score).toBe(87.2);
    expect(decision.diagnostics?.lexicalMismatch).toBe(false);
    expect(decision.diagnostics?.mispronouncedWords).toEqual([]);
  });

  test('uses 2-word weights (0.65 accuracy + 0.35 completeness)', () => {
    const result = computeVocabItemScore({
      referenceText: 'check in',
      metrics: {
        accuracyScore: '80',
        fluencyScore: '10',
        completenessScore: '100',
        prosodyScore: '10',
        pronunciationScore: '50',
        recognizedText: 'check in',
        words: [],
      },
    });
    // 0.65 * 80 + 0.35 * 100 = 87
    expect(result?.score).toBe(87);
    expect(result?.diagnostics.wordCount).toBe(2);
  });

  test('uses >=3-word weights and re-normalizes cleanly when prosody is null', () => {
    const withProsody = computeVocabItemScore({
      referenceText: 'I apologize for the delay',
      metrics: {
        accuracyScore: '80',
        fluencyScore: '80',
        completenessScore: '100',
        prosodyScore: '60',
        pronunciationScore: '70',
        recognizedText: 'I apologize for the delay',
        words: [],
      },
    });
    // 0.45*80 + 0.25*100 + 0.15*80 + 0.15*60 = 36 + 25 + 12 + 9 = 82
    expect(withProsody?.score).toBe(82);

    const withoutProsody = computeVocabItemScore({
      referenceText: 'I apologize for the delay',
      metrics: {
        accuracyScore: '80',
        fluencyScore: '80',
        completenessScore: '100',
        prosodyScore: null,
        pronunciationScore: '70',
        recognizedText: 'I apologize for the delay',
        words: [],
      },
    });
    // (0.45*80 + 0.25*100 + 0.15*80) / 0.85 = 73 / 0.85 = 85.88
    expect(withoutProsody?.score).toBe(85.88);
  });

  test('fails omitted single-word utterance', () => {
    const result = computeVocabItemScore({
      referenceText: 'Empathy',
      metrics: {
        accuracyScore: '90',
        fluencyScore: null,
        completenessScore: '100',
        prosodyScore: null,
        pronunciationScore: '90',
        words: [
          {
            word: 'Empathy',
            accuracyScore: '0',
            errorType: 'Omission',
            phonemes: [],
          },
        ],
      },
    });
    expect(result?.score).toBeLessThanOrEqual(59);
    expect(result?.diagnostics.omittedWords).toEqual(['Empathy']);
  });
});
