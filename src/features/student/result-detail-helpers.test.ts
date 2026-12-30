import { describe, expect, test } from 'bun:test';
import type { Assessment, SpeechEvidenceView } from '@/contracts/dto';
import {
  analyzeRubricHighlights,
  describeWithheldReason,
  formatResultScore,
  formatSessionDuration,
  resolveRubricScaleMax,
  resolveScoreBandTheme,
  summarizeSpeechMetrics,
} from './result-detail-helpers';

describe('result detail helpers', () => {
  test('formatResultScore rounds long decimals to 3 places while preserving exact zero', () => {
    expect(formatResultScore('60.833333333333')).toBe('60.833');
    expect(formatResultScore('12.3456')).toBe('12.346');
    expect(formatResultScore('86.50')).toBe('86.5');
    expect(formatResultScore('84.00')).toBe('84');
    expect(formatResultScore('0')).toBe('0');
    expect(formatResultScore('0.00')).toBe('0');
    expect(formatResultScore(null)).toBeNull();
    expect(formatResultScore('')).toBeNull();
    expect(formatResultScore('NaN')).toBeNull();
  });

  test('formatSessionDuration formats elapsed time across locales', () => {
    expect(
      formatSessionDuration(
        '2026-12-18T08:43:00.000Z',
        '2026-12-18T08:43:00.000Z',
        'id',
      ),
    ).toBe('< 1 dtk');
    expect(
      formatSessionDuration(
        '2026-12-18T08:43:00.000Z',
        '2026-12-18T08:43:42.000Z',
        'id',
      ),
    ).toBe('42 dtk');
    expect(
      formatSessionDuration(
        '2026-12-18T08:43:00.000Z',
        '2026-12-18T08:47:15.000Z',
        'en',
      ),
    ).toBe('4m 15s');
    expect(
      formatSessionDuration(
        '2026-12-18T08:43:00.000Z',
        '2026-12-18T08:40:00.000Z',
        'id',
      ),
    ).toBeNull();
    expect(
      formatSessionDuration(null, '2026-12-18T08:43:00.000Z', 'en'),
    ).toBeNull();
  });

  test('resolveRubricScaleMax and analyzeRubricHighlights identify scale and variance', () => {
    const dimensions: Assessment['dimensions'] = [
      {
        criterionKey: 'coherence',
        label: 'Coherence',
        evidenceStatus: 'rated',
        rating: '4',
        weightedScore: '10',
        feedback: null,
      },
      {
        criterionKey: 'fluency',
        label: 'Fluency',
        evidenceStatus: 'rated',
        rating: '3',
        weightedScore: '7.5',
        feedback: null,
      },
      {
        criterionKey: 'vocabulary',
        label: 'Vocabulary',
        evidenceStatus: 'rated',
        rating: '5',
        weightedScore: '12.5',
        feedback: null,
      },
    ];
    const assessment: Assessment = {
      status: 'completed',
      finalScore: '66.67',
      weightedMean: '4.00',
      cefrLevel: 'B2',
      feedbackStatus: 'completed',
      feedback: 'Good.',
      feedbackLanguage: 'en',
      assessedAt: '2026-12-18T08:43:00.000Z',
      dimensions,
    };

    expect(resolveRubricScaleMax(dimensions, assessment)).toBe(6);
    expect(analyzeRubricHighlights(dimensions)).toEqual({
      strongestKey: 'vocabulary',
      focusKey: 'fluency',
    });

    const uniform = dimensions.map((d) => ({ ...d, rating: '4' }));
    expect(analyzeRubricHighlights(uniform)).toEqual({
      strongestKey: null,
      focusKey: null,
    });
  });

  test('resolveScoreBandTheme maps score percentages to semantic color tokens', () => {
    expect(resolveScoreBandTheme(null)).toBeNull();
    expect(resolveScoreBandTheme(Number.NaN)).toBeNull();
    expect(resolveScoreBandTheme(0)).toEqual({
      tier: 'low',
      color: 'var(--destructive)',
    });
    expect(resolveScoreBandTheme(34.9)).toEqual({
      tier: 'low',
      color: 'var(--destructive)',
    });
    expect(resolveScoreBandTheme(35)).toEqual({
      tier: 'mid',
      color: 'var(--warning)',
    });
    expect(resolveScoreBandTheme(54.9)).toEqual({
      tier: 'mid',
      color: 'var(--warning)',
    });
    expect(resolveScoreBandTheme(55)).toEqual({
      tier: 'good',
      color: 'var(--info)',
    });
    expect(resolveScoreBandTheme(60.83)).toEqual({
      tier: 'good',
      color: 'var(--info)',
    });
    expect(resolveScoreBandTheme(75)).toEqual({
      tier: 'high',
      color: 'var(--success)',
    });
    expect(resolveScoreBandTheme(100)).toEqual({
      tier: 'high',
      color: 'var(--success)',
    });
  });

  test('summarizeSpeechMetrics aggregates valid segment scores cleanly', () => {
    const metrics: SpeechEvidenceView[] = [
      {
        source: { kind: 'conversation', segmentNo: 1 },
        status: 'valid',
        locale: 'en-US',
        assessedAt: '2026-12-18T08:43:00.000Z',
        metrics: {
          accuracyScore: '90',
          fluencyScore: '80',
          completenessScore: '100',
          prosodyScore: null,
          pronunciationScore: '88',
          words: [],
        },
      },
      {
        source: { kind: 'conversation', segmentNo: 2 },
        status: 'valid',
        locale: 'en-US',
        assessedAt: '2026-12-18T08:43:05.000Z',
        metrics: {
          accuracyScore: '95',
          fluencyScore: '85',
          completenessScore: '90',
          prosodyScore: '82',
          pronunciationScore: '92',
          words: [],
        },
      },
      {
        source: { kind: 'conversation', segmentNo: 3 },
        status: 'technical_failed',
        locale: 'en-US',
        assessedAt: '2026-12-18T08:43:10.000Z',
        metrics: null,
      },
    ];

    expect(summarizeSpeechMetrics(metrics)).toEqual({
      totalSegments: 3,
      scoredSegments: 2,
      accuracy: 92.5,
      fluency: 82.5,
      completeness: 95,
      pronunciation: 90,
      prosody: 82,
    });
  });

  test('describeWithheldReason explains mixed-modality, inactivity, NE dimensions, no speech, vocab, and fallback in ID and EN', () => {
    const mixedId = describeWithheldReason(
      {
        activityType: 'activity',
        endReason: 'all_answers',
        hasComprehensionResults: true,
        dimensions: [],
        speechMetrics: [],
      },
      'id',
    );
    expect(mixedId.summary).toContain('Benar/Salah');
    expect(mixedId.detail).toContain('formula gabungan');

    const mixedEn = describeWithheldReason(
      {
        activityType: 'activity',
        endReason: 'all_answers',
        hasComprehensionResults: true,
        dimensions: [],
        speechMetrics: [],
      },
      'en',
    );
    expect(mixedEn.summary).toContain('True/False');

    const inactive = describeWithheldReason(
      {
        activityType: 'activity',
        endReason: 'inactivity',
        hasComprehensionResults: false,
        dimensions: [],
        speechMetrics: [],
      },
      'id',
    );
    expect(inactive.title).toContain('tidak aktif');

    const neDim = describeWithheldReason(
      {
        activityType: 'conversation',
        endReason: 'manual_finish',
        hasComprehensionResults: false,
        dimensions: [
          {
            criterionKey: 'pronunciation',
            label: 'Pronunciation and Intelligibility',
            evidenceStatus: 'ne',
            rating: null,
            weightedScore: null,
            feedback: null,
          },
        ],
        speechMetrics: [],
      },
      'en',
    );
    expect(neDim.summary).toContain('Pronunciation and Intelligibility');

    const noSpeech = describeWithheldReason(
      {
        activityType: 'conversation',
        endReason: 'manual_finish',
        hasComprehensionResults: false,
        dimensions: [],
        speechMetrics: [],
      },
      'id',
    );
    expect(noSpeech.title).toContain('rekaman ucapan');

    const noVocab = describeWithheldReason(
      {
        activityType: 'vocab_focus',
        endReason: 'vocab_policy',
        hasComprehensionResults: false,
        dimensions: [],
        speechMetrics: [],
        vocabItems: [{ status: 'pending' }],
      },
      'en',
    );
    expect(noVocab.title).toContain('No scored vocabulary items');

    const fallback = describeWithheldReason(
      {
        activityType: 'vocab_focus',
        endReason: 'vocab_policy',
        hasComprehensionResults: false,
        dimensions: [],
        speechMetrics: [],
        vocabItems: [{ status: 'passed' }],
      },
      'id',
    );
    expect(fallback.title).toContain('Bukti penilaian belum mencukupi');
  });
});
