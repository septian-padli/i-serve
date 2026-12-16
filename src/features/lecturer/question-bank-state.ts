import type { Question, Readiness } from '@/contracts/dto';

export type QuestionCategory = NonNullable<Question['questionType']>;

/** Supported academic categories; never a default authoring choice. */
export const QUESTION_CATEGORIES: readonly QuestionCategory[] = [
  'true_false',
  'short_answer',
  'sentence_completion',
  'case_study',
];

/** Matches the documented scheme: case studies carry 2 points, the rest 1. */
export function categoryMaxPoints(
  category: QuestionCategory | null,
): 1 | 2 | null {
  if (!category) return null;
  return category === 'case_study' ? 2 : 1;
}

/** Stable comparison of the fields a Lecturer can edit in the draft. */
export function editableQuestionSnapshot(question: Question): string {
  return JSON.stringify({
    questionText: question.questionText,
    questionType: question.questionType,
    sourceKey: question.sourceKey?.trim() || null,
    referenceAnswer: question.referenceAnswer ?? null,
    expectedPoints: question.expectedPoints,
    eligible: question.eligible,
    position: question.position,
  });
}

/** Question keys whose editable fields differ from the last saved baseline. */
export function computeDirtyQuestionKeys(
  baseline: readonly Question[],
  questions: readonly Question[],
): Set<string> {
  const baselineByKey = new Map(
    baseline.map((question) => [question.questionKey, question]),
  );
  const dirty = new Set<string>();
  for (const question of questions) {
    const saved = baselineByKey.get(question.questionKey);
    if (
      !saved ||
      editableQuestionSnapshot(saved) !== editableQuestionSnapshot(question)
    ) {
      dirty.add(question.questionKey);
    }
  }
  return dirty;
}

export function toQuestionBatchItem(question: Question) {
  return {
    questionKey: question.questionKey,
    questionText: question.questionText,
    questionType: question.questionType,
    sourceKey: question.sourceKey?.trim() || null,
    referenceAnswer: question.referenceAnswer,
    expectedPoints: question.expectedPoints,
    eligible: question.eligible,
    position: question.position,
  };
}

/**
 * Applies the server's saved rows to both the baseline and the visible bank.
 * A failed save yields no items, so every pending edit stays dirty.
 */
export function applyQuestionBatchResult(
  baseline: readonly Question[],
  questions: readonly Question[],
  items: readonly Question[],
): { baseline: Question[]; questions: Question[] } {
  const byKey = new Map(items.map((item) => [item.questionKey, item]));
  return {
    baseline: baseline.map(
      (question) => byKey.get(question.questionKey) ?? question,
    ),
    questions: questions.map(
      (question) => byKey.get(question.questionKey) ?? question,
    ),
  };
}

export function computeEligibleCategoryCounts(questions: readonly Question[]): {
  counts: Record<QuestionCategory, number>;
  unclassified: number;
} {
  const counts: Record<QuestionCategory, number> = {
    true_false: 0,
    short_answer: 0,
    sentence_completion: 0,
    case_study: 0,
  };
  let unclassified = 0;
  for (const question of questions) {
    if (!question.eligible) continue;
    if (question.questionType) counts[question.questionType] += 1;
    else unclassified += 1;
  }
  return { counts, unclassified };
}

export type NewQuestionDraftError = 'missing_text' | 'missing_category';

/**
 * New academic questions always need an explicit category. Historical
 * unclassified questions remain editable, but they are never the authoring
 * default and the server rejects an unclassified create as well.
 */
export function validateNewQuestionDraft(input: {
  questionText: string;
  questionType: QuestionCategory | null;
}): NewQuestionDraftError | null {
  if (!input.questionText.trim()) return 'missing_text';
  if (!input.questionType) return 'missing_category';
  return null;
}

export type ActivityReadinessView = {
  state: 'loading' | 'ready' | 'error';
  readiness: Readiness['activities'][number] | null;
};

export type ActivityPublishBlockReason =
  'loading' | 'unverified' | 'not_ready' | 'unsaved' | 'busy' | 'no_draft';

/**
 * The backend readiness report is the only authoritative publication signal.
 * Inventory counts, category composition or audio counts never enable publish
 * on their own.
 */
export function resolveActivityPublishState(input: {
  view: ActivityReadinessView;
  hasDirty: boolean;
  busy: boolean;
  hasDraft: boolean;
}): { canPublish: boolean; reason: ActivityPublishBlockReason | null } {
  if (!input.hasDraft) return { canPublish: false, reason: 'no_draft' };
  if (input.busy) return { canPublish: false, reason: 'busy' };
  if (input.hasDirty) return { canPublish: false, reason: 'unsaved' };
  if (input.view.state === 'loading') {
    return { canPublish: false, reason: 'loading' };
  }
  if (input.view.state === 'error' || !input.view.readiness) {
    return { canPublish: false, reason: 'unverified' };
  }
  if (!input.view.readiness.ready) {
    return { canPublish: false, reason: 'not_ready' };
  }
  return { canPublish: true, reason: null };
}
