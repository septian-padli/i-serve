import { describe, expect, test } from 'bun:test';
import type { Question, Readiness } from '@/contracts/dto';
import {
  QUESTION_CATEGORIES,
  applyQuestionBatchResult,
  categoryMaxPoints,
  computeDirtyQuestionKeys,
  computeEligibleCategoryCounts,
  resolveActivityPublishState,
  toQuestionBatchItem,
  validateNewQuestionDraft,
  type ActivityReadinessView,
} from './question-bank-state';

function question(
  overrides: Partial<Question> & { questionKey: string },
): Question {
  return {
    questionText: 'May I take your order?',
    questionType: 'short_answer',
    sourceKey: 'U2-C1-06',
    maxPoints: 1,
    referenceAnswer: 'Yes, please.',
    expectedPoints: ['offer menu'],
    eligible: true,
    position: 1,
    audioAssetId: null,
    ...overrides,
  };
}

function activityReadiness(
  overrides: Partial<Readiness['activities'][number]> = {},
): Readiness['activities'][number] {
  return {
    activityType: 'activity',
    ready: false,
    issues: [],
    questionBankMode: 'categorized',
    ...overrides,
  };
}

function view(
  readiness: Readiness['activities'][number] | null,
  state: ActivityReadinessView['state'] = 'ready',
): ActivityReadinessView {
  return { state, readiness };
}

describe('question bank authoring state', () => {
  test('exposes only the four supported academic categories', () => {
    expect(QUESTION_CATEGORIES).toEqual([
      'true_false',
      'short_answer',
      'sentence_completion',
      'case_study',
    ]);
    expect(QUESTION_CATEGORIES).not.toContain('unclassified');
    expect(categoryMaxPoints('case_study')).toBe(2);
    expect(categoryMaxPoints('true_false')).toBe(1);
    expect(categoryMaxPoints(null)).toBeNull();
  });

  test('new questions require text and an explicit category', () => {
    expect(
      validateNewQuestionDraft({ questionText: '  ', questionType: null }),
    ).toBe('missing_text');
    expect(
      validateNewQuestionDraft({
        questionText: 'What would you recommend?',
        questionType: null,
      }),
    ).toBe('missing_category');
    expect(
      validateNewQuestionDraft({
        questionText: 'What would you recommend?',
        questionType: 'short_answer',
      }),
    ).toBeNull();
  });

  test('legacy unclassified questions remain representable and editable', () => {
    const legacy = question({
      questionKey: 'legacy-1',
      questionType: null,
      sourceKey: null,
      maxPoints: null,
    });
    expect(computeDirtyQuestionKeys([legacy], [legacy]).size).toBe(0);
    const classified = { ...legacy, questionType: 'true_false' as const };
    expect(computeDirtyQuestionKeys([legacy], [classified])).toEqual(
      new Set(['legacy-1']),
    );
  });

  test('category and source-key edits mark only the changed question dirty', () => {
    const first = question({ questionKey: 'q-1', position: 1 });
    const second = question({
      questionKey: 'q-2',
      position: 2,
      questionType: 'true_false',
      sourceKey: 'U2-C1-01',
    });
    const baseline = [first, second];
    const changedCategory = [
      { ...first, questionType: 'case_study' as const, maxPoints: 2 as const },
      second,
    ];
    expect(computeDirtyQuestionKeys(baseline, changedCategory)).toEqual(
      new Set(['q-1']),
    );
    const changedKey = [{ ...first, sourceKey: 'U2-C1-99' }, second];
    expect(computeDirtyQuestionKeys(baseline, changedKey)).toEqual(
      new Set(['q-1']),
    );
    // Reverting the edit restores the clean state.
    expect(computeDirtyQuestionKeys(baseline, baseline).size).toBe(0);
    // Whitespace around a source key is not a change.
    const padded = [{ ...first, sourceKey: '  U2-C1-06  ' }, second];
    expect(computeDirtyQuestionKeys(baseline, padded).size).toBe(0);
    // A server-side audio change alone does not dirty the authored fields.
    const audioOnly = [{ ...first, audioAssetId: 'asset-1' }, second];
    expect(computeDirtyQuestionKeys(baseline, audioOnly).size).toBe(0);
  });

  test('batch payload carries changed metadata and preserves audio ownership', () => {
    const dirty = question({
      questionKey: 'q-1',
      questionType: 'case_study',
      maxPoints: 2,
      sourceKey: '  U2-C1-16  ',
      audioAssetId: 'asset-1',
    });
    const item = toQuestionBatchItem(dirty);
    expect(item.questionType).toBe('case_study');
    expect(item.sourceKey).toBe('U2-C1-16');
    expect(item.position).toBe(1);
    expect('audioAssetId' in item).toBe(false);
  });

  test('successful saves clear dirty state and failed saves keep edits', () => {
    const saved = question({ questionKey: 'q-1', position: 1 });
    const edited = {
      ...saved,
      questionType: 'case_study' as const,
      maxPoints: 2 as const,
      audioAssetId: 'asset-preserved',
    };
    const serverRow = { ...edited, maxPoints: 2 as const };
    const success = applyQuestionBatchResult([saved], [edited], [serverRow]);
    expect(
      computeDirtyQuestionKeys(success.baseline, success.questions).size,
    ).toBe(0);
    expect(success.questions[0].audioAssetId).toBe('asset-preserved');
    const failure = applyQuestionBatchResult([saved], [edited], []);
    expect(
      computeDirtyQuestionKeys(failure.baseline, failure.questions),
    ).toEqual(new Set(['q-1']));
    expect(failure.questions[0].questionType).toBe('case_study');
  });

  test('eligible category counts ignore ineligible and unclassified rows', () => {
    const counts = computeEligibleCategoryCounts([
      question({ questionKey: 'a', questionType: 'true_false' }),
      question({ questionKey: 'b', questionType: 'case_study' }),
      question({
        questionKey: 'c',
        questionType: 'case_study',
        eligible: false,
      }),
      question({ questionKey: 'd', questionType: null }),
      question({ questionKey: 'e', questionType: null, eligible: false }),
    ]);
    expect(counts.counts).toEqual({
      true_false: 1,
      short_answer: 0,
      sentence_completion: 0,
      case_study: 1,
    });
    expect(counts.unclassified).toBe(1);
  });

  test('sufficient question count never enables publication without backend readiness', () => {
    const countOnly = resolveActivityPublishState({
      view: view(
        activityReadiness({
          ready: false,
          issues: [
            {
              code: 'INSUFFICIENT_CATEGORY_AUDIO',
              path: 'questions',
              message: 'A required category lacks reviewed audio',
            },
          ],
        }),
      ),
      hasDirty: false,
      busy: false,
      hasDraft: true,
    });
    expect(countOnly).toEqual({ canPublish: false, reason: 'not_ready' });

    expect(
      resolveActivityPublishState({
        view: view(null, 'loading'),
        hasDirty: false,
        busy: false,
        hasDraft: true,
      }),
    ).toEqual({ canPublish: false, reason: 'loading' });
    expect(
      resolveActivityPublishState({
        view: view(null, 'error'),
        hasDirty: false,
        busy: false,
        hasDraft: true,
      }),
    ).toEqual({ canPublish: false, reason: 'unverified' });
    expect(
      resolveActivityPublishState({
        view: view(activityReadiness({ ready: true, issues: [] })),
        hasDirty: true,
        busy: false,
        hasDraft: true,
      }),
    ).toEqual({ canPublish: false, reason: 'unsaved' });
    expect(
      resolveActivityPublishState({
        view: view(activityReadiness({ ready: true, issues: [] })),
        hasDirty: false,
        busy: true,
        hasDraft: true,
      }),
    ).toEqual({ canPublish: false, reason: 'busy' });
    expect(
      resolveActivityPublishState({
        view: view(activityReadiness({ ready: true, issues: [] })),
        hasDirty: false,
        busy: false,
        hasDraft: false,
      }),
    ).toEqual({ canPublish: false, reason: 'no_draft' });
    expect(
      resolveActivityPublishState({
        view: view(activityReadiness({ ready: true, issues: [] })),
        hasDirty: false,
        busy: false,
        hasDraft: true,
      }),
    ).toEqual({ canPublish: true, reason: null });
  });

  test('legacy and categorized modes are distinguishable from readiness', () => {
    expect(
      activityReadiness({ questionBankMode: 'legacy' }).questionBankMode,
    ).toBe('legacy');
    expect(
      activityReadiness({ questionBankMode: 'categorized' }).questionBankMode,
    ).toBe('categorized');
  });
});
