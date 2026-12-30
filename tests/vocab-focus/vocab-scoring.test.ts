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
    // Clamped to accuracy (84) so completeness=100 cannot inflate single-word score.
    expect(decision.score).toBe(84);
    expect(decision.diagnostics?.lexicalMismatch).toBe(false);
    expect(decision.diagnostics?.mispronouncedWords).toEqual([]);
  });

  test('prevents completeness=100 from inflating mediocre single-word accuracy', () => {
    const result = computeVocabItemScore({
      referenceText: 'Dissatisfaction',
      metrics: {
        accuracyScore: '72',
        fluencyScore: null,
        completenessScore: '100',
        prosodyScore: null,
        pronunciationScore: '78',
        recognizedText: 'dissatisfaction',
        words: [],
      },
    });
    expect(result?.score).toBe(72);
  });

  test('caps single-word score <= 65 on critical phoneme (<35) or >=20% weak phonemes (<60)', () => {
    const critical = computeVocabItemScore({
      referenceText: 'Dissatisfaction',
      metrics: {
        accuracyScore: '82',
        fluencyScore: null,
        completenessScore: '100',
        prosodyScore: null,
        pronunciationScore: '82',
        recognizedText: 'dissatisfaction',
        words: [
          {
            word: 'Dissatisfaction',
            accuracyScore: '82',
            errorType: 'None',
            phonemes: [
              { phoneme: 'd', accuracyScore: '90' },
              { phoneme: 'ih', accuracyScore: '85' },
              { phoneme: 's', accuracyScore: '88' },
              { phoneme: 'ae', accuracyScore: '86' },
              { phoneme: 't', accuracyScore: '84' },
              { phoneme: 'ih', accuracyScore: '30' },
            ],
          },
        ],
      },
    });
    expect(critical?.score).toBeLessThanOrEqual(65);

    const weakRatio = computeVocabItemScore({
      referenceText: 'Dissatisfaction',
      metrics: {
        accuracyScore: '82',
        fluencyScore: null,
        completenessScore: '100',
        prosodyScore: null,
        pronunciationScore: '82',
        recognizedText: 'dissatisfaction',
        words: [
          {
            word: 'Dissatisfaction',
            accuracyScore: '82',
            errorType: 'None',
            phonemes: [
              { phoneme: 'd', accuracyScore: '85' },
              { phoneme: 'ih', accuracyScore: '80' },
              { phoneme: 's', accuracyScore: '85' },
              { phoneme: 'ae', accuracyScore: '55' },
              { phoneme: 't', accuracyScore: '82' },
            ],
          },
        ],
      },
    });
    expect(weakRatio?.score).toBeLessThanOrEqual(65);
  });

  test('caps single-word lexical similarity below 0.85 at <= 50', () => {
    // 13/16 = 0.8125 similarity
    const result = computeVocabItemScore({
      referenceText: 'dissatisfactions',
      metrics: {
        accuracyScore: '88',
        fluencyScore: null,
        completenessScore: '100',
        prosodyScore: null,
        pronunciationScore: '88',
        recognizedText: 'dissatisfaxxxons',
        words: [],
      },
    });
    expect(result?.score).toBeLessThanOrEqual(50);
    expect(result?.diagnostics.lexicalMismatch).toBe(true);
  });

  test('uses tightened 2-word weights (0.75 accuracy + 0.25 completeness, clamped <= accuracy + 3)', () => {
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
    // 0.75 * 80 + 0.25 * 100 = 85, clamped to 80 + 3 = 83
    expect(result?.score).toBe(83);
    expect(result?.diagnostics.wordCount).toBe(2);
  });

  test('uses tightened >=3-word weights and re-normalizes cleanly when prosody is null', () => {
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
    // 0.55*80 + 0.20*100 + 0.15*80 + 0.10*60 = 44 + 20 + 12 + 6 = 82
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
    // (0.55*80 + 0.20*100 + 0.15*80) / 0.90 = 76 / 0.90 = 84.44
    expect(withoutProsody?.score).toBe(84.44);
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
    expect(result?.score).toBeLessThanOrEqual(55);
    expect(result?.diagnostics.omittedWords).toEqual(['Empathy']);
  });

  test('preserves exact mock scores when all metrics match', () => {
    for (const score of [65, 75, 82, 90]) {
      const result = computeVocabItemScore({
        referenceText: 'Dissatisfaction',
        metrics: {
          accuracyScore: String(score),
          fluencyScore: String(score),
          completenessScore: String(score),
          prosodyScore: String(score),
          pronunciationScore: String(score),
          words: [
            {
              word: 'Dissatisfaction',
              accuracyScore: String(score),
              phonemes: [{ phoneme: 'd', accuracyScore: String(score) }],
            },
          ],
        },
      });
      expect(result?.score).toBe(score);
    }
  });
});
