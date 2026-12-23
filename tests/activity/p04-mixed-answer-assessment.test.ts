import { describe, expect, test } from 'bun:test';
import {
  evaluateMixedAnswerAssessment,
  MIXED_ANSWER_POLICY_APPROVED_FOR_REAL_PARTICIPANTS,
  MIXED_ANSWER_POLICY_ID,
  parseBooleanReferenceAnswer,
  WITHHELD_REASONS,
  type ComprehensionSlotInput,
} from '../../src/features/activity/mixed-answer-assessment';

const POLICY_CHECK: {
  provenance:
    | { status: 'authorized'; synthetic: true; rowId: string }
    | { status: 'unknown' | 'contradictory'; synthetic: false };
  rubricApprovedAt: Date | null;
} = {
  provenance: {
    status: 'authorized',
    synthetic: true,
    rowId: 'provenance-test-row',
  },
  rubricApprovedAt: null,
};

function slot(
  position: number,
  overrides: Partial<ComprehensionSlotInput> = {},
): ComprehensionSlotInput {
  return {
    position,
    questionId: `q-${position}`,
    questionType: position === 1 ? 'true_false' : 'case_study',
    configurationVersionId: 'cfg-1',
    referenceAnswer: null,
    answerType: position === 1 ? 'boolean' : 'audio',
    status: 'accepted',
    booleanValue: null,
    ...overrides,
  };
}

const BASE_INPUT = {
  synthetic: true,
  policyCheck: POLICY_CHECK,
  interactionStatus: 'finished',
  endReason: 'all_answers',
  speechEvidenceCount: 4,
};

describe('P04 Boolean answer-key parsing', () => {
  test('accepts only exact case-insensitive true/false forms', () => {
    expect(parseBooleanReferenceAnswer('True')).toEqual({
      status: 'true',
      value: true,
    });
    expect(parseBooleanReferenceAnswer(' true. ')).toEqual({
      status: 'true',
      value: true,
    });
    expect(parseBooleanReferenceAnswer('FALSE')).toEqual({
      status: 'false',
      value: false,
    });
    expect(parseBooleanReferenceAnswer('false')).toEqual({
      status: 'false',
      value: false,
    });
  });

  test('distinguishes missing and invalid keys', () => {
    expect(parseBooleanReferenceAnswer(null)).toEqual({ status: 'missing' });
    expect(parseBooleanReferenceAnswer(undefined)).toEqual({
      status: 'missing',
    });
    expect(parseBooleanReferenceAnswer('')).toEqual({ status: 'invalid' });
    expect(parseBooleanReferenceAnswer('maybe')).toEqual({ status: 'invalid' });
    expect(
      parseBooleanReferenceAnswer('False — she prefers light food'),
    ).toEqual({
      status: 'invalid',
    });
    expect(parseBooleanReferenceAnswer('1')).toEqual({ status: 'invalid' });
    expect(parseBooleanReferenceAnswer('true; false')).toEqual({
      status: 'invalid',
    });
  });
});

describe('P04 mixed-answer assessment policy', () => {
  test('distinguishes Boolean false, true, missing and unanswered items', () => {
    const result = evaluateMixedAnswerAssessment({
      ...BASE_INPUT,
      slots: [
        slot(1, { referenceAnswer: 'False', booleanValue: false }),
        slot(2, { referenceAnswer: 'True', booleanValue: true }),
        slot(3, { referenceAnswer: 'True', booleanValue: true }),
        slot(4),
        slot(5),
      ],
    });
    expect(result.kind).toBe('synthetic_provisional');
    expect(result.scoreDetails.comprehension).toMatchObject({
      answered: 1,
      correct: 1,
      incorrect: 0,
      earnedPoints: 1,
      maxComprehensionPoints: 1,
    });
    expect(result.scoreDetails.comprehension.items[0]).toMatchObject({
      state: 'correct',
      answer: false,
      expectedAnswer: false,
    });
    expect(result.scoreDetails.speaking.status).toBe('not_scored');
    expect(result.scoreDetails).not.toHaveProperty('withheldReason');
    if (result.kind === 'synthetic_provisional') {
      expect(result.weightedMean).toBeNull();
      expect(result.cefrLevel).toBeNull();
    }
  });

  test('all-incorrect Boolean answer produces a genuine zero, not withheld', () => {
    const result = evaluateMixedAnswerAssessment({
      ...BASE_INPUT,
      slots: [
        slot(1, { referenceAnswer: 'True', booleanValue: false }),
        slot(2),
        slot(3),
        slot(4),
        slot(5),
      ],
    });
    expect(result.kind).toBe('synthetic_provisional');
    expect(result.kind === 'synthetic_provisional' && result.finalScore).toBe(
      '0',
    );
    expect(result.scoreDetails.comprehension).toMatchObject({
      status: 'scored',
      answered: 1,
      correct: 0,
      incorrect: 1,
      earnedPoints: 0,
      maxComprehensionPoints: 1,
    });
  });

  test('invalid and missing keys never yield a score', () => {
    for (const key of [null, 'False — because', 'yes']) {
      const result = evaluateMixedAnswerAssessment({
        ...BASE_INPUT,
        slots: [
          slot(1, { referenceAnswer: key, booleanValue: true }),
          slot(2),
          slot(3),
          slot(4),
          slot(5),
        ],
      });
      expect(result.kind).toBe('withheld');
      expect(result.scoreDetails.withheldReason).toBe(
        WITHHELD_REASONS.invalidAnswerKey,
      );
      expect(result.scoreDetails.comprehension.earnedPoints).toBeNull();
      expect(
        result.scoreDetails.comprehension.maxComprehensionPoints,
      ).toBeNull();
    }
  });

  test('invalid answer representation is never counted as a valid answer', () => {
    const result = evaluateMixedAnswerAssessment({
      ...BASE_INPUT,
      slots: [
        slot(1, {
          referenceAnswer: 'True',
          answerType: 'audio',
          booleanValue: null,
        }),
        slot(2),
        slot(3),
        slot(4),
        slot(5),
      ],
    });
    expect(result.kind).toBe('withheld');
    expect(result.scoreDetails.withheldReason).toBe(
      WITHHELD_REASONS.invalidAnswerKey,
    );
    expect(result.scoreDetails.comprehension.answered).toBe(0);
    expect(result.scoreDetails.comprehension.invalidRepresentations).toBe(1);
  });

  test('real sessions always withhold even with genuine synthetic-looking content', () => {
    const result = evaluateMixedAnswerAssessment({
      ...BASE_INPUT,
      synthetic: false,
      slots: [
        slot(1, { referenceAnswer: 'True', booleanValue: true }),
        slot(2),
        slot(3),
        slot(4),
        slot(5),
      ],
    });
    expect(result.kind).toBe('withheld');
    expect(result.scoreDetails.withheldReason).toBe(
      WITHHELD_REASONS.finalFormulaUnapproved,
    );
    expect(result.scoreDetails.approvedForRealParticipants).toBe(
      MIXED_ANSWER_POLICY_APPROVED_FOR_REAL_PARTICIPANTS,
    );
    expect(result.scoreDetails.policyId).toBe(MIXED_ANSWER_POLICY_ID);
    expect(result.scoreDetails).not.toHaveProperty(
      'provisionalSyntheticFinalScore',
    );
  });

  test('client synthetic flag cannot activate synthetic policy without authoritative provenance', () => {
    const result = evaluateMixedAnswerAssessment({
      ...BASE_INPUT,
      synthetic: true,
      policyCheck: {
        provenance: { status: 'unknown' as const, synthetic: false },
        rubricApprovedAt: new Date('2026-01-01'),
      },
      slots: [
        slot(1, { referenceAnswer: 'True', booleanValue: true }),
        slot(2),
        slot(3),
        slot(4),
        slot(5),
      ],
    });
    expect(result.kind).toBe('withheld');
    expect(result.scoreDetails.synthetic).toBe(false);
    expect(result.scoreDetails.withheldReason).toBe(
      WITHHELD_REASONS.finalFormulaUnapproved,
    );
  });

  test('partial and abandoned submissions withhold with separated evidence', () => {
    const partial = evaluateMixedAnswerAssessment({
      ...BASE_INPUT,
      slots: [
        slot(1, { referenceAnswer: 'False', booleanValue: false }),
        slot(2, { status: 'pending' }),
        slot(3, { status: 'pending' }),
        slot(4, { status: 'pending' }),
        slot(5, { status: 'pending' }),
      ],
    });
    expect(partial.kind).toBe('withheld');
    expect(partial.scoreDetails.withheldReason).toBe(
      WITHHELD_REASONS.incomplete,
    );
    expect(partial.scoreDetails.completion).toBe('partial');
    expect(partial.scoreDetails.comprehension.correct).toBe(1);

    const abandoned = evaluateMixedAnswerAssessment({
      ...BASE_INPUT,
      interactionStatus: 'cancelled',
      speechEvidenceCount: 0,
      slots: [1, 2, 3, 4, 5].map((p) => slot(p, { status: 'pending' })),
    });
    expect(abandoned.kind).toBe('withheld');
    expect(abandoned.scoreDetails.withheldReason).toBe(
      WITHHELD_REASONS.inactivity,
    );
    expect(abandoned.scoreDetails.completion).toBe('abandoned');
    expect(abandoned.scoreDetails.speaking.status).toBe('evidence_unavailable');
  });
});
