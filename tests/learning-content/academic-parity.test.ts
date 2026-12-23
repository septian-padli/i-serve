import { describe, expect, test } from 'bun:test';
import {
  UNIT_FIVE,
  UNIT_FIVE_VOCABULARY,
} from '../../scripts/database/fixtures/unit-05-handling-complaint';
import {
  UNIT_TWO,
  UNIT_TWO_VOCABULARY,
} from '../../scripts/database/fixtures/unit-02-taking-order';

const UNITS = [
  { name: 'Unit 2', unit: UNIT_TWO, prefix: 'U2' },
  { name: 'Unit 5', unit: UNIT_FIVE, prefix: 'U5' },
] as const;

describe('P08 approved academic source parity', () => {
  test('keeps four scenarios with twenty unique source-keyed items each', () => {
    const seen = new Set<string>();
    for (const { name, unit, prefix } of UNITS) {
      expect(unit.scenarios).toHaveLength(2);
      for (const [index, scenario] of unit.scenarios.entries()) {
        const questions = scenario.activity?.questions ?? [];
        expect(questions, `${name} scenario ${index + 1}`).toHaveLength(20);
        const counts: Record<string, number> = {
          true_false: 0,
          short_answer: 0,
          sentence_completion: 0,
          case_study: 0,
        };
        let totalPoints = 0;
        for (const [itemIndex, question] of questions.entries()) {
          expect(question.sourceKey).toBe(
            `${prefix}-C${index + 1}-${String(itemIndex + 1).padStart(2, '0')}`,
          );
          expect(seen.has(question.sourceKey)).toBe(false);
          seen.add(question.sourceKey);
          counts[question.questionType] += 1;
          expect(question.questionText.trim().length).toBeGreaterThan(0);
          expect(question.referenceAnswer?.trim().length ?? 0).toBeGreaterThan(
            0,
          );
          expect(question.expectedPoints.length).toBe(
            question.questionType === 'case_study' ? 2 : 1,
          );
          expect(question.maxPoints).toBe(
            question.questionType === 'case_study' ? 2 : 1,
          );
          totalPoints += question.maxPoints;
        }
        expect(counts).toEqual({
          true_false: 5,
          short_answer: 5,
          sentence_completion: 5,
          case_study: 5,
        });
        expect(totalPoints).toBe(25);
      }
    }
    expect(seen.size).toBe(80);
  });

  test('keeps supplied vocabulary counts and never invents Unit 2 translations', () => {
    expect(UNIT_TWO_VOCABULARY).toHaveLength(20);
    expect(UNIT_TWO_VOCABULARY.every((item) => item.meaningInIndonesian === null)).toBe(
      true,
    );
    expect(UNIT_FIVE_VOCABULARY).toHaveLength(35);
    expect(
      UNIT_FIVE_VOCABULARY.every(
        (item) =>
          item.meaningInIndonesian !== null &&
          item.meaningInIndonesian.trim().length > 0,
      ),
    ).toBe(true);
    for (const { unit } of UNITS) {
      for (const scenario of unit.scenarios) {
        const references = scenario.vocabFocus?.references ?? [];
        expect(references).toHaveLength(
          unit === UNIT_TWO ? 20 : 35,
        );
        for (const reference of references) {
          expect(reference.referenceText.trim().length).toBeGreaterThan(0);
          expect(
            reference.textKind === 'word'
              ? !reference.referenceText.includes(' ')
              : reference.referenceText.includes(' '),
          ).toBe(true);
        }
      }
    }
  });

  test('keeps the verified Unit 2 and Unit 5 key simulation facts', () => {
    const unitTwoQuestions = UNIT_TWO.scenarios.flatMap(
      (scenario) => scenario.activity?.questions ?? [],
    );
    const unitTwoKeys = new Map(
      unitTwoQuestions.map((question) => [question.sourceKey, question]),
    );
    expect(unitTwoKeys.get('U2-C1-03')?.referenceAnswer).toContain('free');
    expect(unitTwoKeys.get('U2-C1-08')?.referenceAnswer).toContain(
      'dairy cream',
    );
    expect(unitTwoKeys.get('U2-C2-02')?.referenceAnswer).toContain(
      'shrimp paste',
    );
    expect(unitTwoKeys.get('U2-C2-17')?.referenceAnswer).toContain(
      'do not guarantee zero risk',
    );
    const unitFiveQuestions = UNIT_FIVE.scenarios.flatMap(
      (scenario) => scenario.activity?.questions ?? [],
    );
    const unitFiveKeys = new Map(
      unitFiveQuestions.map((question) => [question.sourceKey, question]),
    );
    expect(unitFiveKeys.get('U5-C1-02')?.referenceAnswer).toContain('35');
    expect(unitFiveKeys.get('U5-C2-04')?.referenceAnswer).toContain('20%');
    expect(unitFiveKeys.get('U5-C2-18')?.expectedPoints.join(' ')).toContain(
      'withholds unverified dessert',
    );
  });
});
