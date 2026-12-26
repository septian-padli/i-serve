import { describe, expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import {
  parseBooleanReferenceAnswer,
  type BooleanParseOutcome,
} from '../../src/features/activity/mixed-answer-assessment';
import {
  UNIT_FIVE,
  UNIT_FIVE_VOCABULARY,
} from '../../scripts/database/fixtures/unit-05-handling-complaint';
import {
  UNIT_TWO,
  UNIT_TWO_VOCABULARY,
} from '../../scripts/database/fixtures/unit-02-taking-order';
import {
  computeConversationScore,
  type RubricCriterionSpec,
} from '../../src/features/conversation/scoring';
import type { CriterionJudgment } from '../../src/contracts/dto';

const UNITS = [
  { name: 'Unit 2', unit: UNIT_TWO, prefix: 'U2' },
  { name: 'Unit 5', unit: UNIT_FIVE, prefix: 'U5' },
] as const;
const ACADEMIC_SOURCE_HASHES = {
  'docs/academic/catch-the-point-unit-2-taking-order.md':
    'e1a50d3f710251143aed05ffa3f68fde7805a8f60eb88543b65f4bb095046d7c',
  'docs/academic/catch-the-point-unit-5-handling-complaint.md':
    'fc22a85b6efb7af37bb7cd0b0244946fbc2a886b5aaddbebd00fba75e3c2b66c',
} as const;
const PRIMARY_DOCX_EXTRACTION_HASHES = {
  'docs/materi_client/Catch the Point_UNIT 2 TAKING ORDER.docx.md':
    '33fd260f05c1e5fd6c8bafbee4a9cdfb37c8cc0c06a64bd22c98c73a13fef24d',
  'docs/materi_client/Catch the Point_UNIT 5 HANDLING COMPLAINT.docx.md':
    '858fc79fb6895407c1d759763538089fd61406c66f37666dda020c47ecbabc76',
  'docs/materi_client/iSERVE_CEFR_Rubric_with_Scoring_Example.docx.md':
    'e3445e3345b6788ff0d9a153b78eab61284992844be2ed5d5881c283fb743440',
  'docs/materi_client/iSERVE_UNIT 2 TAKING ORDER.docx.md':
    '5984b1017ba4eec133b61cecabcb70f7002d315dc4266cdd532d183d5f1bf2ed',
  'docs/materi_client/iSERVE_UNIT 5 HANDLING COMPLAINT.docx.md':
    'e7a5a914ca2cd2f75368eb2ea3ac744fc588b2c79505e8025b7ae7b027f8c78a',
} as const;
function normalizeAcademicText(raw: string): string {
  return raw
    .replace(/\\_/g, '_')
    .replace(/\\\./g, '.')
    .replace(/[’']/g, "'")
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()
    .replace(/\.+$/, '');
}
const SOURCE_TOKEN_STOPWORDS = new Set(
  'the a an and or of to in on for with that this it is are was were be been being as at by from not no do does did can could will would should may might must if then than so but also into about after before during through per same other only very more most such each any all both either neither nor own idr'.split(
    ' ',
  ),
);
const SOURCE_TYPE_TO_FIXTURE: Record<string, string> = {
  'True/False': 'true_false',
  'Short answer': 'short_answer',
  Completion: 'sentence_completion',
  'Case study': 'case_study',
};
interface SourceQuestion {
  id: string;
  type: string;
  focus: string;
  answer: string;
}
function parseCatchSource(
  path: keyof typeof ACADEMIC_SOURCE_HASHES,
  prefix: 'U2' | 'U5',
): SourceQuestion[] {
  const text = readFileSync(path, 'utf8');
  const rows: SourceQuestion[] = [];
  let conversation = 0;
  for (const line of text.split('\n')) {
    if (/^##\s+\d+\.\s+Conversation\s+1\b/.test(line)) {
      conversation = 1;
      continue;
    }
    if (/^##\s+\d+\.\s+Conversation\s+2\b/.test(line)) {
      conversation = 2;
      continue;
    }
    if (/^##\s+\d+\./.test(line)) {
      conversation = 0;
      continue;
    }
    if (conversation === 0) continue;
    const match = line.match(/^\|\s*(\d{2}|C[12]-\d{2})\s*\|/);
    if (!match) continue;
    const cells = line
      .split('|')
      .slice(1, -1)
      .map((value) => value.trim());
    if (cells.length < 4) continue;
    const id =
      prefix === 'U2'
        ? `U2-C${conversation}-${match[1].padStart(2, '0')}`
        : `U5-${match[1]}`;
    rows.push({
      id,
      type: cells[1],
      focus: cells[2],
      answer: cells[3],
    });
  }
  return rows;
}
function parsePrimaryU2Catch(): {
  prompts: Map<string, string>;
  answers: Map<string, string>;
} {
  const lines = readFileSync(
    'docs/materi_client/Catch the Point_UNIT 2 TAKING ORDER.docx.md',
    'utf8',
  ).split('\n');
  const prompts = new Map<string, string>();
  const answers = new Map<string, string>();
  let conversation = 0;
  let mode: 'question' | 'answer' | null = null;
  for (const raw of lines) {
    const line = raw.trimEnd();
    const conversationHeading = line.match(/^# \*\*Conversation (\d+)/);
    if (conversationHeading) {
      conversation = Number(conversationHeading[1]);
      mode = 'question';
      continue;
    }
    const answerHeading = line.match(
      /^# \*\*Answer key \\?\| Conversation (\d+)\*\*/,
    );
    if (answerHeading) {
      conversation = Number(answerHeading[1]);
      mode = 'answer';
      continue;
    }
    if (/^# \*\*Answer key and scoring guide/.test(line)) {
      conversation = 0;
      mode = null;
      continue;
    }
    if (/^# \*\*/.test(line) && !conversationHeading) {
      conversation = 0;
      mode = null;
      continue;
    }
    if (!conversation || !mode) continue;
    const item = line.match(/^\*\*(\d{2})\\?\.\*\* (.*)$/);
    if (!item) continue;
    const id = `U2-C${conversation}-${item[1]}`;
    if (mode === 'question') {
      prompts.set(id, item[2].replace(/\s*\*True \/ False\*\s*$/, '').trim());
    } else {
      answers.set(id, item[2].trim());
    }
  }
  return { prompts, answers };
}
function parsePrimaryU5Catch(): {
  prompts: Map<string, string>;
  answers: Map<string, string>;
  caseStudyPrompts: Map<string, string>;
  caseStudyCriteria: Map<string, { quote: string; a: string; b: string }>;
} {
  const lines = readFileSync(
    'docs/materi_client/Catch the Point_UNIT 5 HANDLING COMPLAINT.docx.md',
    'utf8',
  ).split('\n');
  const prompts = new Map<string, string>();
  const answers = new Map<string, string>();
  const caseStudyPrompts = new Map<string, string>();
  const caseStudyCriteria = new Map<
    string,
    { quote: string; a: string; b: string }
  >();
  let conversation = 0;
  let mode: 'question' | 'answer' | 'case' | null = null;
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index]!.trim();
    if (line === '# CATCH THE POINT') {
      conversation = 0;
      mode = null;
      continue;
    }
    const conversationHeading = line.match(/^# \*\*Conversation (\d):/);
    if (conversationHeading) {
      conversation = Number(conversationHeading[1]);
      mode = 'question';
      continue;
    }
    const continuedHeading = line.match(
      /^# \*\*Conversation (\d+) – continued/,
    );
    if (continuedHeading) {
      conversation = Number(continuedHeading[1]);
      mode = 'question';
      continue;
    }
    const answerHeading = line.match(
      /^# \*\*Answer Key \\?\| Conversation (\d)\*\*/,
    );
    if (answerHeading) {
      conversation = Number(answerHeading[1]);
      mode = 'answer';
      continue;
    }
    const caseHeading = line.match(
      /^# \*\*Case-study answer key \\?\| Conversation (\d)\*\*/,
    );
    if (caseHeading) {
      conversation = Number(caseHeading[1]);
      mode = 'case';
      continue;
    }
    if (/^# \*\*/.test(line)) {
      conversation = 0;
      mode = null;
      continue;
    }
    if (!conversation || !mode) continue;
    if (mode === 'question') {
      const item = line.match(/^(\d{2})\\.  (.*)$/);
      if (item) {
        prompts.set(`U5-C${conversation}-${item[1]}`, item[2].trim());
      }
      const caseItem = line.match(/^(\d{2})\\.  (.*)$/);
      if (caseItem && Number(caseItem[1]) >= 16) {
        caseStudyPrompts.set(
          `U5-C${conversation}-${caseItem[1]}`,
          caseItem[2].trim(),
        );
      }
      continue;
    }
    if (mode === 'answer') {
      const row = line.match(/^\| (C[12]-\d{2}) \| (.*?) \|$/);
      if (row) answers.set(`U5-${row[1]}`, row[2]);
      continue;
    }
    const caseRow = line.match(/^(C[12]-\d{2})\s+•\s+(.*)$/);
    if (!caseRow) continue;
    let a = '';
    let b = '';
    for (let offset = 1; offset <= 3; offset += 1) {
      const next = lines[index + offset]?.trim() ?? '';
      if (next.startsWith('A:')) a = next.slice(2).trim();
      if (next.startsWith('B:')) b = next.slice(2).trim();
    }
    caseStudyCriteria.set(`U5-${caseRow[1]}`, {
      quote: caseRow[2].trim(),
      a,
      b,
    });
  }
  return { prompts, answers, caseStudyPrompts, caseStudyCriteria };
}
function normalizedSourceTokens(raw: string): string[] {
  return [
    ...new Set(
      raw
        .toLowerCase()
        .replace(/[’']/g, '')
        .replace(/[^a-z0-9%.,/ -]/g, ' ')
        .split(/\s+/)
        .map((token) => token.replace(/[.,]+$/, ''))
        .filter(
          (token) => token.length >= 3 && !SOURCE_TOKEN_STOPWORDS.has(token),
        ),
    ),
  ];
}

describe('P08 approved academic source parity', () => {
  test('keeps source markdown snapshot hashes stable for reconciliation', () => {
    for (const [path, expected] of Object.entries(ACADEMIC_SOURCE_HASHES)) {
      const actual = createHash('sha256')
        .update(readFileSync(path))
        .digest('hex');
      expect(actual, path).toBe(expected);
    }
  });
  test('derives all eighty source items and types from academic tables and matches fixtures', () => {
    const sourceQuestions = [
      ...parseCatchSource(
        'docs/academic/catch-the-point-unit-2-taking-order.md',
        'U2',
      ),
      ...parseCatchSource(
        'docs/academic/catch-the-point-unit-5-handling-complaint.md',
        'U5',
      ),
    ];
    expect(sourceQuestions).toHaveLength(80);
    const fixtureQuestions = new Map(
      [...UNIT_TWO.scenarios, ...UNIT_FIVE.scenarios].flatMap((scenario) =>
        (scenario.activity?.questions ?? []).map((question) => [
          question.sourceKey,
          question,
        ]),
      ),
    );
    for (const source of sourceQuestions) {
      const question = fixtureQuestions.get(source.id);
      expect(question, source.id).toBeDefined();
      if (!question) continue;
      expect(question.questionType as string, source.id).toBe(
        SOURCE_TYPE_TO_FIXTURE[source.type],
      );
      const combined = [
        question.referenceAnswer ?? '',
        ...question.expectedPoints,
      ]
        .join(' ')
        .toLowerCase()
        .replace(/[’']/g, '')
        .replace(/[^a-z0-9%.,/ -]/g, ' ');
      if (source.type === 'True/False') {
        const judgment = source.answer.match(/^(True|False)\b/)?.[1] ?? '';
        expect(judgment, source.id).not.toBe('');
        expect(question.expectedPoints, source.id).toContain(judgment);
      }
      if (question.questionType === 'sentence_completion') {
        const sourceAnswer = source.answer.toLowerCase().replace(/[.,]/g, '');
        for (const expectedPoint of question.expectedPoints) {
          const alternatives = expectedPoint
            .split('/')
            .map((value) => value.trim().toLowerCase().replace(/[.,]/g, ''))
            .filter(Boolean);
          expect(
            alternatives.some((value) => sourceAnswer.includes(value)),
            `${source.id} completion blank`,
          ).toBe(true);
        }
      } else {
        const tokens = normalizedSourceTokens(source.answer);
        const matched = tokens.filter((token) => combined.includes(token));
        expect(
          matched.length / Math.max(1, tokens.length),
          `${source.id} source answer coverage`,
        ).toBeGreaterThanOrEqual(0.6);
      }
      for (const numeric of source.answer.match(/\d[\d,.]*%?/g) ?? []) {
        expect(combined, `${source.id} numeric ${numeric}`).toContain(
          numeric.toLowerCase(),
        );
      }
    }
  });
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
    expect(
      UNIT_TWO_VOCABULARY.every((item) => item.meaningInIndonesian === null),
    ).toBe(true);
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
        // The supplied vocabulary plus sentences from the same unit materials.
        expect(references).toHaveLength(unit === UNIT_TWO ? 30 : 53);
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

describe('P08 primary DOCX extraction reconciliation', () => {
  test('keeps the five supplied DOCX extraction snapshots stable', () => {
    for (const [path, expected] of Object.entries(
      PRIMARY_DOCX_EXTRACTION_HASHES,
    )) {
      const actual = createHash('sha256')
        .update(readFileSync(path))
        .digest('hex');
      expect(actual, path).toBe(expected);
    }
  });

  test('reconciles every source question prompt and answer key to fixtures', () => {
    const u2 = parsePrimaryU2Catch();
    const u5 = parsePrimaryU5Catch();
    expect(u2.prompts.size).toBe(40);
    expect(u2.answers.size).toBe(40);
    expect(u5.prompts.size).toBe(40);
    expect(u5.answers.size).toBe(30);
    expect(u5.caseStudyCriteria.size).toBe(10);

    const fixtureQuestions = new Map(
      [...UNIT_TWO.scenarios, ...UNIT_FIVE.scenarios].flatMap((scenario) =>
        (scenario.activity?.questions ?? []).map((question) => [
          question.sourceKey,
          question,
        ]),
      ),
    );
    const expectedPrompts = new Map([...u2.prompts, ...u5.prompts]);
    expect(expectedPrompts.size).toBe(80);
    for (const [id, prompt] of expectedPrompts) {
      const fixture = fixtureQuestions.get(id);
      expect(fixture, id).toBeDefined();
      if (!fixture) continue;
      expect(normalizeAcademicText(fixture.questionText), id).toBe(
        normalizeAcademicText(prompt),
      );
    }

    const expectedAnswers = new Map([
      ...u2.answers,
      ...u5.answers,
      ...new Map(
        [...u5.caseStudyCriteria].map(([id, criteria]) => [id, criteria.quote]),
      ),
    ]);
    expect(expectedAnswers.size).toBe(80);
    for (const [id, answer] of expectedAnswers) {
      const fixture = fixtureQuestions.get(id);
      expect(fixture, id).toBeDefined();
      if (!fixture) continue;
      expect(normalizeAcademicText(fixture.referenceAnswer ?? ''), id).toBe(
        normalizeAcademicText(answer),
      );
    }
    for (const [id, criteria] of u5.caseStudyCriteria) {
      const fixture = fixtureQuestions.get(id);
      expect(fixture, id).toBeDefined();
      if (!fixture) continue;
      expect(fixture.expectedPoints, id).toHaveLength(2);
      expect(normalizeAcademicText(fixture.expectedPoints[0] ?? ''), id).toBe(
        normalizeAcademicText(`A: ${criteria.a}`),
      );
      expect(normalizeAcademicText(fixture.expectedPoints[1] ?? ''), id).toBe(
        normalizeAcademicText(`B: ${criteria.b}`),
      );
    }
  });

  test('reconciles primary vocabulary tables and exposes Unit 2 phrase-count discrepancy', () => {
    const unitTwoText = readFileSync(
      'docs/materi_client/iSERVE_UNIT 2 TAKING ORDER.docx.md',
      'utf8',
    );
    const unitTwoVocabularySection = unitTwoText.slice(
      unitTwoText.indexOf('**VOCABULARY FOCUS**'),
    );
    const sourceUnitTwoVocabulary = [
      ...unitTwoVocabularySection.matchAll(/^(\d+)\. \*\*(.+?)\*\*\s*$/gm),
    ].map((match) => match[2]!);
    expect(sourceUnitTwoVocabulary).toHaveLength(20);
    expect(sourceUnitTwoVocabulary).toEqual(
      UNIT_TWO_VOCABULARY.map((entry) => entry.english),
    );
    expect(
      UNIT_TWO_VOCABULARY.every((entry) => entry.meaningInIndonesian === null),
    ).toBe(true);
    const observedWordCounts = UNIT_TWO_VOCABULARY.reduce<
      Record<number, number>
    >((counts, entry) => {
      const words = entry.english.trim().split(/\s+/).length;
      if (words > 1) counts[words] = (counts[words] ?? 0) + 1;
      return counts;
    }, {});
    // The supplied authoring note states 13 two-word and 2 three-word items,
    // while its actual 20-item list has 8 two-word and 1 three-word item.
    expect(observedWordCounts).toEqual({ 2: 8, 3: 1 });

    const unitFiveText = readFileSync(
      'docs/materi_client/iSERVE_UNIT 5 HANDLING COMPLAINT.docx.md',
      'utf8',
    );
    const unitFiveVocabularySection = unitFiveText.slice(
      unitFiveText.indexOf('# **Vocabulary focus**'),
      unitFiveText.indexOf('# **Functional expressions focus**'),
    );
    const sourceUnitFiveVocabulary = [
      ...unitFiveVocabularySection.matchAll(
        /^\| (\d+) \| ([^|]+?) \| ([^|]+?) \|$/gm,
      ),
    ].map((match) => [match[2]!.trim(), match[3]!.trim()] as const);
    expect(sourceUnitFiveVocabulary).toHaveLength(35);
    expect(
      sourceUnitFiveVocabulary.map(([english, meaning]) => ({
        english,
        meaningInIndonesian: meaning as string | null,
      })),
    ).toEqual(
      UNIT_FIVE_VOCABULARY.map((entry) => ({
        english: entry.english,
        meaningInIndonesian: entry.meaningInIndonesian,
      })),
    );
  });

  test('normalizes all twenty locally available true/false keys with item-level parity', () => {
    const fixtureQuestions = new Map(
      [...UNIT_TWO.scenarios, ...UNIT_FIVE.scenarios].flatMap((scenario) =>
        (scenario.activity?.questions ?? []).map((question) => [
          question.sourceKey,
          question,
        ]),
      ),
    );
    const sourceQuestions = [
      ...parseCatchSource(
        'docs/academic/catch-the-point-unit-2-taking-order.md',
        'U2',
      ),
      ...parseCatchSource(
        'docs/academic/catch-the-point-unit-5-handling-complaint.md',
        'U5',
      ),
    ];
    const primaryU2 = parsePrimaryU2Catch();
    const primaryU5 = parsePrimaryU5Catch();
    const trueFalse = sourceQuestions.filter(
      (source) => source.type === 'True/False',
    );
    expect(trueFalse).toHaveLength(20);

    let normalized = 0;
    const rejected = 0;
    const unresolved = 0;
    for (const source of trueFalse) {
      const fixture = fixtureQuestions.get(source.id)!;
      expect(fixture.questionType, source.id).toBe('true_false');
      const canonical = source.answer.match(/^(True|False)\b/)?.[1] ?? null;
      expect(canonical, source.id).not.toBeNull();
      const expectedOutcome: BooleanParseOutcome =
        canonical === 'True'
          ? { status: 'true', value: true }
          : { status: 'false', value: false };
      expect(
        parseBooleanReferenceAnswer(fixture.referenceAnswer),
        source.id,
      ).toEqual(expectedOutcome);
      expect(fixture.expectedPoints, source.id).toEqual([canonical!]);
      const primary = source.id.startsWith('U2')
        ? primaryU2.answers.get(source.id)
        : primaryU5.answers.get(source.id);
      expect(primary, source.id).toBeDefined();
      expect(parseBooleanReferenceAnswer(primary!), source.id).toEqual(
        expectedOutcome,
      );
      normalized += 1;
    }
    expect({ normalized, rejected, unresolved }).toEqual({
      normalized: 20,
      rejected: 0,
      unresolved: 0,
    });
  });

  test('reconciles primary rubric weights and worked example through scoring', () => {
    const rubricText = readFileSync(
      'docs/materi_client/iSERVE_CEFR_Rubric_with_Scoring_Example.docx.md',
      'utf8',
    );
    const weights = new Map(
      [
        ...rubricText.matchAll(
          /^\| \*\*(.+?)\*\* \| .*? \| \*\*(\d+)%\*\* \|/gm,
        ),
      ]
        .map((match) => [match[1]!, match[2]!] as const)
        .filter(([label]) => label !== 'Total'),
    );
    expect([...weights.entries()]).toEqual([
      ['Overall Oral Production and Coherence', '15'],
      ['Fluency and Spontaneity', '20'],
      ['Pronunciation and Intelligibility', '15'],
      ['Grammatical Range and Accuracy', '15'],
      ['Vocabulary Range and Appropriateness', '15'],
      ['Interactional and Pragmatic Competence', '20'],
    ]);
    const dimensionKeys = [
      'coherence',
      'fluency',
      'pronunciation',
      'grammar',
      'vocabulary',
      'interaction',
    ] as const;
    const criteria: RubricCriterionSpec[] = [...weights.values()].map(
      (weight, index) => ({
        id: `primary-${index + 1}`,
        criterionKey: dimensionKeys[index]!,
        required: true,
        ratingMin: '1',
        ratingMax: '6',
        ratingStep: '1',
        weight,
      }),
    );
    const ratings = [...rubricText.matchAll(/\((\d) ÷ 6/g)].map(
      (match) => match[1]!,
    );
    expect(ratings).toEqual(['4', '3', '4', '3', '4', '4']);
    const statedTotal = rubricText.match(/Total \\= ([\d.]+)\/100/)?.[1];
    const statedMean = rubricText.match(
      /100 \\= ([\d.]+) \((A1|A2|B1|B2|C1|C2)\)/,
    );
    expect(statedTotal).toBe('60.83');
    expect(statedMean?.[1]).toBe('3.65');
    expect(statedMean?.[2]).toBe('B2');
    if (!statedTotal || !statedMean?.[1] || !statedMean[2]) {
      throw new Error('Primary rubric worked example is incomplete');
    }
    const judgments: CriterionJudgment[] = criteria.map((criterion, index) => ({
      criterionKey: criterion.criterionKey,
      evidenceStatus: 'rated',
      rating: ratings[index]!,
      feedback: `Feedback for ${criterion.criterionKey}`,
      supportingReferences: [`turn:${index + 1}`],
    }));
    const outcome = computeConversationScore(criteria, judgments);
    expect(outcome.status).toBe('completed');
    if (outcome.status !== 'completed') return;
    expect(Number(outcome.finalScore).toFixed(2)).toBe(statedTotal);
    expect(outcome.weightedMean).toBe(statedMean[1]);
    expect(outcome.cefrLevel as string).toBe(statedMean[2]);
  });
});
