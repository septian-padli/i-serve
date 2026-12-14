import { eq, type DatabaseClient } from '../../infrastructure/database/client';
import {
  activityQuestions,
  learningAssets,
} from '../../infrastructure/database/schema';
import {
  QUESTION_CATEGORY_QUORUM,
  type QuestionType,
} from '../../contracts/dto';

type DbReader = Pick<DatabaseClient['db'], 'select'>;

/**
 * One question row with the audio facts that decide runtime selection. Shared
 * by publication readiness and session selection so both use one definition of
 * an eligible candidate.
 */
export interface QuestionPoolRow {
  id: string;
  questionKey: string;
  questionType: string | null;
  position: number;
  eligible: boolean;
  audioAssetId: string | null;
  assetKind: string | null;
  assetState: string | null;
  assetReviewedAt: Date | null;
}

/**
 * Fixed attempt composition. The order is the documented Student-facing
 * sequence; the per-category counts come from `QUESTION_CATEGORY_QUORUM` so the
 * runtime and the publication gate cannot drift apart.
 */
export const CATEGORY_ORDER: readonly QuestionType[] = [
  'true_false',
  'short_answer',
  'sentence_completion',
  'case_study',
];

const COMPOSITION_TYPES = CATEGORY_ORDER.flatMap((questionType) =>
  Array.from(
    { length: QUESTION_CATEGORY_QUORUM[questionType] },
    () => questionType,
  ),
);

export const ACTIVITY_QUESTION_COMPOSITION: ReadonlyArray<{
  position: number;
  questionType: QuestionType;
}> = COMPOSITION_TYPES.map((questionType, index) => ({
  position: index + 1,
  questionType,
}));

export async function loadQuestionPool(
  db: DbReader,
  configurationVersionId: string,
): Promise<QuestionPoolRow[]> {
  return db
    .select({
      id: activityQuestions.id,
      questionKey: activityQuestions.questionKey,
      questionType: activityQuestions.questionType,
      position: activityQuestions.position,
      eligible: activityQuestions.eligible,
      audioAssetId: activityQuestions.audioAssetId,
      assetKind: learningAssets.kind,
      assetState: learningAssets.state,
      assetReviewedAt: learningAssets.reviewedAt,
    })
    .from(activityQuestions)
    .leftJoin(
      learningAssets,
      eq(learningAssets.id, activityQuestions.audioAssetId),
    )
    .where(
      eq(activityQuestions.configurationVersionId, configurationVersionId),
    );
}

/** Ready, reviewed question audio of the documented asset kind. */
export function hasReviewedQuestionAudio(row: QuestionPoolRow): boolean {
  return (
    row.audioAssetId !== null &&
    row.assetKind === 'activity_question_audio' &&
    row.assetState === 'ready' &&
    row.assetReviewedAt !== null
  );
}

/** Runtime-selectable candidate for one category. */
export function isSelectableCandidate(
  row: QuestionPoolRow,
  questionType: QuestionType,
): boolean {
  return (
    row.eligible &&
    row.questionType === questionType &&
    hasReviewedQuestionAudio(row)
  );
}

export function isQuestionType(value: string): value is QuestionType {
  return (CATEGORY_ORDER as readonly string[]).includes(value);
}
