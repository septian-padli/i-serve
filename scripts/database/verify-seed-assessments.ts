import { eq, inArray } from 'drizzle-orm';
import type { DatabaseClient } from '../../src/infrastructure/database/client';
import {
  aiConfigurationVersions,
  assessmentDimensionResults,
  assessmentResults,
  practiceSessions,
  rubricCriteria,
  rubricVersions,
  vocabSessionItems,
  vocabItemAttempts,
} from '../../src/infrastructure/database/schema';
import { computeConversationScore } from '../../src/features/conversation/scoring';
import { formatDecimalScore } from './fixtures/synthetic-student-evidence';

type Db = Pick<DatabaseClient['db'], 'select'>;
export async function verifySeedAssessments(
  db: Db,
  sessionIds: string[],
): Promise<string[]> {
  if (!sessionIds.length) return ['No fixture results to verify'];
  const errors: string[] = [];
  const sessions = await db
    .select()
    .from(practiceSessions)
    .where(inArray(practiceSessions.id, sessionIds));
  const results = await db
    .select()
    .from(assessmentResults)
    .where(inArray(assessmentResults.sessionId, sessionIds));
  if (sessions.length !== sessionIds.length)
    errors.push('Fixture sessions missing for assessment verification');
  const sessionsById = new Map(sessions.map((row) => [row.id, row]));
  const resultsBySessionId = new Map<string, (typeof results)[number][]>();
  for (const result of results) {
    const list = resultsBySessionId.get(result.sessionId) ?? [];
    list.push(result);
    resultsBySessionId.set(result.sessionId, list);
  }
  for (const sessionId of sessionIds) {
    const session = sessionsById.get(sessionId);
    if (!session) continue;
    const sessionResults = resultsBySessionId.get(sessionId) ?? [];
    const expectsResult = ['finished', 'failed'].includes(
      session.interactionStatus,
    );
    if (expectsResult && sessionResults.length !== 1)
      errors.push(
        `Expected one assessment result for session: ${session.creationKey}; found ${sessionResults.length}`,
      );
    if (!expectsResult && sessionResults.length > 0)
      errors.push(
        `Active or cancelled session has an assessment result: ${session.creationKey}`,
      );
  }
  const resultIds = results.map((row) => row.id);
  const dimensions = resultIds.length
    ? await db
        .select()
        .from(assessmentDimensionResults)
        .where(inArray(assessmentDimensionResults.resultId, resultIds))
    : [];
  const rubricIds = [...new Set(results.map((row) => row.rubricVersionId))];
  const criteria = rubricIds.length
    ? await db
        .select()
        .from(rubricCriteria)
        .where(inArray(rubricCriteria.rubricVersionId, rubricIds))
    : [];
  const rubrics = rubricIds.length
    ? await db
        .select()
        .from(rubricVersions)
        .where(inArray(rubricVersions.id, rubricIds))
    : [];
  const configs = await db
    .select()
    .from(aiConfigurationVersions)
    .where(
      inArray(aiConfigurationVersions.id, [
        ...new Set(sessions.map((row) => row.aiConfigurationVersionId)),
      ]),
    );
  for (const result of results) {
    const session = sessionsById.get(result.sessionId);
    if (!session) continue;
    const config = configs.find(
      (row) => row.id === session.aiConfigurationVersionId,
    );
    const rubric = rubrics.find((row) => row.id === result.rubricVersionId);
    if (
      config?.rubricVersionId !== result.rubricVersionId ||
      result.aiConfigurationVersionId !== session.aiConfigurationVersionId ||
      rubric?.activityType !== session.activityType
    )
      errors.push(
        `Pinned result configuration mismatch: ${session.creationKey}`,
      );
    if (
      !session.endedAt ||
      result.createdAt < session.endedAt ||
      (result.assessedAt && result.assessedAt < result.createdAt) ||
      (result.feedbackAt &&
        (!result.assessedAt || result.feedbackAt < result.assessedAt))
    )
      errors.push(
        `Assessment/feedback chronology mismatch: ${session.creationKey}`,
      );
    const details = result.scoreDetails as Record<string, unknown> | null;
    if (
      ['completed', 'withheld'].includes(result.status) &&
      details?.syntheticFixture !== true
    )
      errors.push(
        `Assessment synthetic provenance missing: ${session.creationKey}`,
      );
    if (result.status !== 'completed') {
      if (
        result.finalScore !== null ||
        result.weightedMean !== null ||
        result.cefrLevel !== null
      )
        errors.push(`Non-scored result carries score: ${session.creationKey}`);
      continue;
    }
    if (result.finalScore === null)
      errors.push(
        `Completed result missing final score: ${session.creationKey}`,
      );
    if (session.activityType === 'activity') {
      errors.push(
        `Mixed-modality Catch the Point result incorrectly scored: ${session.creationKey}`,
      );
      continue;
    }
    if (session.activityType === 'vocab_focus') {
      const selected = await db
        .select({ item: vocabSessionItems, attempt: vocabItemAttempts })
        .from(vocabSessionItems)
        .innerJoin(
          vocabItemAttempts,
          eq(vocabItemAttempts.id, vocabSessionItems.selectedAttemptId),
        )
        .where(eq(vocabSessionItems.sessionId, session.id));
      const scores = selected
        .filter(
          ({ attempt }) =>
            attempt.status === 'assessed' && attempt.itemScore !== null,
        )
        .map(({ attempt }) => Number(attempt.itemScore))
        .filter((value) => Number.isFinite(value) && value >= 0);
      const expected = scores.length
        ? formatDecimalScore(
            scores.reduce((sum, value) => sum + value, 0) / scores.length,
          )
        : null;
      const itemRows = await db
        .select({ id: vocabSessionItems.id })
        .from(vocabSessionItems)
        .where(eq(vocabSessionItems.sessionId, session.id));
      if (
        !session.synthetic ||
        expected === null ||
        Number(result.finalScore) !== Number(expected) ||
        result.weightedMean !== null ||
        result.cefrLevel !== null ||
        details?.kind !== 'vocab_focus' ||
        details?.scoredItemCount !== scores.length ||
        details?.itemCount !== itemRows.length ||
        selected.length !== itemRows.length ||
        scores.length !== itemRows.length
      )
        errors.push(`Provisional Vocab score mismatch: ${session.creationKey}`);
      continue;
    }
    if (session.activityType !== 'conversation') continue;
    const specs = criteria
      .filter((row) => row.rubricVersionId === result.rubricVersionId)
      .sort((a, b) => a.position - b.position);
    const ratings = dimensions.filter((row) => row.resultId === result.id);
    if (
      specs.length !== 6 ||
      ratings.length !== specs.length ||
      specs.some(
        (row) =>
          row.weight === null ||
          row.ratingMin === null ||
          row.ratingMax === null ||
          row.ratingStep === null,
      )
    ) {
      errors.push(
        `Conversation dimension completeness mismatch: ${session.creationKey}`,
      );
      continue;
    }
    try {
      const score = computeConversationScore(
        specs.map((row) => ({
          id: row.id,
          criterionKey: row.criterionKey,
          required: row.required,
          weight: row.weight!,
          ratingMin: row.ratingMin!,
          ratingMax: row.ratingMax!,
          ratingStep: row.ratingStep!,
        })),
        specs.map((row) => {
          const rating = ratings.find(
            (dimension) => dimension.criterionId === row.id,
          );
          return {
            criterionKey: row.criterionKey,
            evidenceStatus: (rating?.evidenceStatus ?? 'ne') as
              'rated' | 'ne' | 'not_applicable',
            rating: rating?.rating ?? null,
            feedback: rating?.feedback ?? '',
            supportingReferences: [],
          };
        }),
      );
      if (
        score.status !== 'completed' ||
        Number(score.finalScore) !== Number(result.finalScore) ||
        Number(score.weightedMean) !== Number(result.weightedMean) ||
        score.cefrLevel !== result.cefrLevel
      )
        errors.push(
          `Deterministic Conversation score mismatch: ${session.creationKey}`,
        );
      if (score.status === 'completed')
        for (const dimension of score.dimensionScores) {
          const stored = ratings.find(
            (row) => row.criterionId === dimension.criterionId,
          );
          if (
            !stored ||
            Number(stored.weightedScore) !== Number(dimension.weightedScore) ||
            (stored.evidenceDetails as Record<string, unknown> | null)
              ?.syntheticFixture !== true
          )
            errors.push(
              `Conversation dimension score/provenance mismatch: ${session.creationKey}:${dimension.criterionId}`,
            );
        }
    } catch {
      errors.push(
        `Invalid Conversation rating contract: ${session.creationKey}`,
      );
    }
  }
  return errors;
}
