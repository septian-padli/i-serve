import { eq, type DatabaseClient } from '../../infrastructure/database/client';
import {
  activityConfigurationVersions,
  activityConfigurations,
  activityQuestions,
  learningAssets,
  learningUnits,
  scenarios,
} from '../../infrastructure/database/schema';
import { isReusableAudioForItem } from './audio-reuse-validation';
import {
  QUESTION_CATEGORY_QUORUM,
  type QuestionType,
} from '../../contracts/dto';
import { computeTtsSourceDigest } from '../../infrastructure/ai/tts/mock-tts-generator';

type DbReader = Pick<DatabaseClient['db'], 'select'>;

/**
 * One question row with the audio facts that decide runtime selection. Shared
 * by publication readiness and session selection so both use one definition of
 * an eligible candidate.
 */
export interface QuestionPoolRow {
  id: string;
  questionKey: string;
  sourceKey: string | null;
  questionType: string | null;
  questionText: string;
  position: number;
  eligible: boolean;
  audioAssetId: string | null;
  assetKind: string | null;
  assetState: string | null;
  assetReviewedAt: Date | null;
  assetSourceDigest: string | null;
  assetMetadata: unknown;
  unitSlug: string;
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
      sourceKey: activityQuestions.sourceKey,
      questionType: activityQuestions.questionType,
      questionText: activityQuestions.questionText,
      position: activityQuestions.position,
      eligible: activityQuestions.eligible,
      audioAssetId: activityQuestions.audioAssetId,
      assetKind: learningAssets.kind,
      assetState: learningAssets.state,
      assetReviewedAt: learningAssets.reviewedAt,
      assetSourceDigest: learningAssets.sourceDigest,
      assetMetadata: learningAssets.generationMetadata,
      unitSlug: learningUnits.slug,
    })
    .from(activityQuestions)
    .innerJoin(
      activityConfigurationVersions,
      eq(
        activityConfigurationVersions.id,
        activityQuestions.configurationVersionId,
      ),
    )
    .innerJoin(
      activityConfigurations,
      eq(
        activityConfigurations.id,
        activityConfigurationVersions.configurationId,
      ),
    )
    .innerJoin(scenarios, eq(scenarios.id, activityConfigurations.scenarioId))
    .innerJoin(learningUnits, eq(learningUnits.id, scenarios.unitId))
    .leftJoin(
      learningAssets,
      eq(learningAssets.id, activityQuestions.audioAssetId),
    )
    .where(
      eq(activityQuestions.configurationVersionId, configurationVersionId),
    );
}
/** Ready, reviewed, source-matching question audio of the documented kind. */
export function hasReviewedQuestionAudio(row: QuestionPoolRow): boolean {
  const sharedOk = isReusableAudioForItem({
    metadata: row.assetMetadata,
    unitSlug: row.unitSlug,
    text: row.questionText,
  });
  return (
    row.audioAssetId !== null &&
    row.assetState === 'ready' &&
    row.assetReviewedAt !== null &&
    ((row.assetKind === 'activity_question_audio' &&
      row.assetSourceDigest ===
        computeTtsSourceDigest({
          text: row.questionText,
          kind: 'activity_question_audio',
        })) ||
      sharedOk)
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
