import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { UNIT_TWO } from '../../scripts/database/fixtures/unit-02-taking-order';
import { UNIT_FIVE } from '../../scripts/database/fixtures/unit-05-handling-complaint';
import {
  evaluateMixedAnswerAssessment,
  MIXED_ANSWER_POLICY_APPROVED_FOR_REAL_PARTICIPANTS,
  MIXED_ANSWER_POLICY_ID,
  parseBooleanReferenceAnswer,
  WITHHELD_REASONS,
  type BooleanParseOutcome,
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
  test('accepts allowlisted canonical true/false forms', () => {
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

  test('accepts evidenced canonical explanatory em-dash suffix without semantic guessing', () => {
    for (const key of [
      'False — she prefers light food',
      'False — she prefers something light and cannot tolerate spicy food.',
      'False — 35 minutes.',
      'False — 20% on the final food subtotal.',
      'True — confirmed by the guest.',
    ]) {
      const expected: BooleanParseOutcome = /^true\b/i.test(key)
        ? { status: 'true', value: true }
        : { status: 'false', value: false };
      expect(parseBooleanReferenceAnswer(key), key).toEqual(expected);
    }
  });

  test('distinguishes missing and invalid keys', () => {
    expect(parseBooleanReferenceAnswer(null)).toEqual({ status: 'missing' });
    expect(parseBooleanReferenceAnswer(undefined)).toEqual({
      status: 'missing',
    });
    expect(parseBooleanReferenceAnswer('')).toEqual({ status: 'invalid' });
    expect(parseBooleanReferenceAnswer('maybe')).toEqual({ status: 'invalid' });
    expect(parseBooleanReferenceAnswer('1')).toEqual({ status: 'invalid' });
    expect(parseBooleanReferenceAnswer('true; false')).toEqual({
      status: 'invalid',
    });
  });

  test('rejects unsupported separators, conflicting values, ambiguous text and substring traps', () => {
    for (const key of [
      'False - she prefers light food',
      'False -- she prefers light food',
      'False – she prefers light food',
      'False: she prefers light food',
      'False (she prefers light food)',
      'False — true',
      'True — false because of an error',
      'True False',
      'not true',
      'untrue',
      'falsehood',
      'truly',
      'False — ',
      'true..',
      'True\nFalse',
    ]) {
      expect(parseBooleanReferenceAnswer(key), key).toEqual({
        status: 'invalid',
      });
    }
  });

  test('inventory and item-level parity over all twenty local true/false keys', () => {
    const u2Lines = readFileSync(
      'docs/materi_client/Catch the Point_UNIT 2 TAKING ORDER.docx.md',
      'utf8',
    ).split('\n');
    const u5Lines = readFileSync(
      'docs/materi_client/Catch the Point_UNIT 5 HANDLING COMPLAINT.docx.md',
      'utf8',
    ).split('\n');
    const primaryAnswers = new Map<string, string>();
    let conversation = 0;
    for (const line of u2Lines) {
      const heading = line.match(
        /^# \*\*Answer key \\\| Conversation (\d)\*\*/,
      );
      if (heading) {
        conversation = Number(heading[1]);
        continue;
      }
      if (/^# \*\*/.test(line) && !heading) conversation = 0;
      const item = line.match(/^\*\*(\d{2})\\\.\*\* (.*)$/);
      if (conversation && item && Number(item[1]) <= 5) {
        primaryAnswers.set(`U2-C${conversation}-${item[1]}`, item[2]!.trim());
      }
    }
    for (const line of u5Lines) {
      const row = line.match(/^\| (C[12]-0[1-5]) \| (.*?) \|$/);
      if (row) primaryAnswers.set(`U5-${row[1]}`, row[2]!.trim());
    }
    const fixtureQuestions = new Map(
      [...UNIT_TWO.scenarios, ...UNIT_FIVE.scenarios].flatMap((scenario) =>
        (scenario.activity?.questions ?? []).map((question) => [
          question.sourceKey,
          question,
        ]),
      ),
    );
    const keys = [...primaryAnswers.entries()].sort(([a], [b]) =>
      a.localeCompare(b),
    );
    expect(keys).toHaveLength(20);
    let normalized = 0;
    const rejected = 0;
    const unresolved = 0;
    for (const [id, primary] of keys) {
      const fixture = fixtureQuestions.get(id);
      expect(fixture, id).toBeDefined();
      expect(fixture!.questionType, id).toBe('true_false');
      const expected = fixture!.expectedPoints[0];
      const outcome: BooleanParseOutcome =
        expected === 'True'
          ? { status: 'true', value: true }
          : { status: 'false', value: false };
      expect(parseBooleanReferenceAnswer(fixture!.referenceAnswer), id).toEqual(
        outcome,
      );
      expect(parseBooleanReferenceAnswer(primary), id).toEqual(outcome);
      normalized += 1;
    }
    expect({ normalized, rejected, unresolved }).toEqual({
      normalized: 20,
      rejected: 0,
      unresolved: 0,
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
    for (const key of [null, 'False — true', 'yes']) {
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

  test('allowlisted explanatory key scores comprehension and keeps genuine incorrect incorrect', () => {
    const correct = evaluateMixedAnswerAssessment({
      ...BASE_INPUT,
      slots: [
        slot(1, {
          referenceAnswer:
            'False — she prefers something light and cannot tolerate spicy food.',
          booleanValue: false,
        }),
        slot(2),
        slot(3),
        slot(4),
        slot(5),
      ],
    });
    expect(correct.kind).toBe('synthetic_provisional');
    expect(correct.scoreDetails.comprehension).toMatchObject({
      status: 'scored',
      answered: 1,
      correct: 1,
      earnedPoints: 1,
      maxComprehensionPoints: 1,
    });
    expect(correct.scoreDetails.comprehension.items[0]).toMatchObject({
      state: 'correct',
      answer: false,
      expectedAnswer: false,
    });
    expect(correct.scoreDetails.speaking.status).toBe('not_scored');

    const incorrect = evaluateMixedAnswerAssessment({
      ...BASE_INPUT,
      slots: [
        slot(1, { referenceAnswer: 'False — 35 minutes.', booleanValue: true }),
        slot(2),
        slot(3),
        slot(4),
        slot(5),
      ],
    });
    expect(incorrect.kind).toBe('synthetic_provisional');
    expect(
      incorrect.kind === 'synthetic_provisional' && incorrect.finalScore,
    ).toBe('0');
    expect(incorrect.scoreDetails.comprehension).toMatchObject({
      status: 'scored',
      correct: 0,
      incorrect: 1,
      earnedPoints: 0,
    });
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
  test('missing speech evidence withholds a complete synthetic mixed session even with correct Boolean answers', () => {
    const result = evaluateMixedAnswerAssessment({
      ...BASE_INPUT,
      speechEvidenceCount: 0,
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
      WITHHELD_REASONS.speakingEvidenceMissing,
    );
    expect(result.scoreDetails).not.toHaveProperty(
      'provisionalSyntheticFinalScore',
    );
    expect(result.scoreDetails.comprehension).toMatchObject({
      status: 'scored',
      answered: 1,
      correct: 1,
      earnedPoints: 1,
    });
    expect(result.scoreDetails.speaking).toMatchObject({
      status: 'evidence_unavailable',
      audioSlotCount: 4,
      assessedAudioSlotCount: 0,
    });
  });
  test('missing speech evidence never turns an all-incorrect mixed session into a genuine zero', () => {
    const result = evaluateMixedAnswerAssessment({
      ...BASE_INPUT,
      speechEvidenceCount: 0,
      slots: [
        slot(1, { referenceAnswer: 'True', booleanValue: false }),
        slot(2),
        slot(3),
        slot(4),
        slot(5),
      ],
    });
    expect(result.kind).toBe('withheld');
    expect(result.scoreDetails.withheldReason).toBe(
      WITHHELD_REASONS.speakingEvidenceMissing,
    );
    expect(result.scoreDetails.comprehension.earnedPoints).toBe(0);
    expect(result.scoreDetails).not.toHaveProperty(
      'provisionalSyntheticFinalScore',
    );
  });
  test('real mixed sessions stay withheld for the unapproved formula even when speech evidence is absent', () => {
    const result = evaluateMixedAnswerAssessment({
      ...BASE_INPUT,
      synthetic: false,
      speechEvidenceCount: 0,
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
    expect(result.scoreDetails.speaking.status).toBe('evidence_unavailable');
    expect(result.scoreDetails).not.toHaveProperty(
      'provisionalSyntheticFinalScore',
    );
  });
  test('Boolean-only mixed sessions score comprehension provisionally without speaking evidence', () => {
    const result = evaluateMixedAnswerAssessment({
      ...BASE_INPUT,
      speechEvidenceCount: 0,
      slots: [1, 2].map((position) =>
        slot(position, {
          questionType: 'true_false',
          referenceAnswer: 'True',
          answerType: 'boolean',
          booleanValue: true,
        }),
      ),
    });
    expect(result.kind).toBe('synthetic_provisional');
    if (result.kind === 'synthetic_provisional') {
      expect(result.finalScore).toBe('100');
    }
    expect(result.scoreDetails.comprehension).toMatchObject({
      status: 'scored',
      answered: 2,
      correct: 2,
      earnedPoints: 2,
      maxComprehensionPoints: 2,
    });
    expect(result.scoreDetails.speaking).toMatchObject({
      status: 'not_scored',
      audioSlotCount: 0,
      assessedAudioSlotCount: 0,
    });
  });
});
