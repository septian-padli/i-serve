import { eq } from 'drizzle-orm';
import { terminalAssessmentStatisticsRevision } from '../../src/features/statistics/statistics-service';
import { computeConversationScore } from '../../src/features/conversation/scoring';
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
import { buildPracticeFixtures } from './fixtures/practice-sessions';
import { resolveSeedDatasetAnchor } from './seed-anchor';
import { formatDecimalScore } from './fixtures/synthetic-student-evidence';

type Db = DatabaseClient['db'];

export function syntheticConversationRatings(index: number): string[] {
  const base = (index % 6) + 1;
  return Array.from({ length: 6 }, (_, dimension) =>
    String(dimension === index % 6 ? (base === 6 ? 5 : base + 1) : base),
  );
}

/** Seeds only supported synthetic result states; voice-based activities without evidence are withheld. */
export async function seedAssessmentFixtures(
  db: Db,
  options: { anchorAt?: Date } = {},
): Promise<{ created: number; existing: number; withheld: number }> {
  const anchorAt = await resolveSeedDatasetAnchor(db, options);
  const fixtureByKey = new Map(
    buildPracticeFixtures(anchorAt).map((fixture) => [
      fixture.creationKey,
      fixture,
    ]),
  );
  const sessions = await db
    .select({
      id: practiceSessions.id,
      creationKey: practiceSessions.creationKey,
      activityType: practiceSessions.activityType,
      aiConfigurationVersionId: practiceSessions.aiConfigurationVersionId,
      interactionStatus: practiceSessions.interactionStatus,
      endedAt: practiceSessions.endedAt,
    })
    .from(practiceSessions)
    .where(eq(practiceSessions.synthetic, true));
  if (!sessions.some((session) => fixtureByKey.has(session.creationKey))) {
    throw new Error(
      'Seed deterministic practice history before assessment fixtures',
    );
  }
  let created = 0;
  let existing = 0;
  let withheld = 0;

  for (const session of sessions) {
    const fixture = fixtureByKey.get(session.creationKey);
    if (
      !fixture ||
      session.interactionStatus === 'active' ||
      session.interactionStatus === 'cancelled'
    )
      continue;
    const [prior] = await db
      .select({ id: assessmentResults.id })
      .from(assessmentResults)
      .where(eq(assessmentResults.sessionId, session.id))
      .limit(1);
    if (prior) {
      existing += 1;
      continue;
    }

    const [ai] = await db
      .select({ rubricVersionId: aiConfigurationVersions.rubricVersionId })
      .from(aiConfigurationVersions)
      .where(eq(aiConfigurationVersions.id, session.aiConfigurationVersionId))
      .limit(1);
    if (!ai?.rubricVersionId)
      throw new Error(
        `Synthetic rubric is required for ${session.activityType} assessment fixtures`,
      );
    const [rubric] = await db
      .select()
      .from(rubricVersions)
      .where(eq(rubricVersions.id, ai.rubricVersionId))
      .limit(1);
    if (!rubric)
      throw new Error(
        `Pinned synthetic rubric ${ai.rubricVersionId} is missing`,
      );
    const criteria = await db
      .select()
      .from(rubricCriteria)
      .where(eq(rubricCriteria.rubricVersionId, rubric.id))
      .orderBy(rubricCriteria.position);
    const now = session.endedAt ?? fixture.createdAt;
    const id = Bun.randomUUIDv7();
    const shared = {
      id,
      sessionId: session.id,
      rubricVersionId: rubric.id,
      aiConfigurationVersionId: session.aiConfigurationVersionId,
      scoreSchemaVersion: 1,
      createdAt: now,
      updatedAt: now,
    };

    if (fixture.outcome === 'assessment_pending') {
      await db
        .insert(assessmentResults)
        .values({ ...shared, status: 'pending', feedbackStatus: 'pending' });
      created += 1;
      continue;
    }
    if (fixture.outcome === 'failed') {
      await db.insert(assessmentResults).values({
        ...shared,
        status: 'failed',
        feedbackStatus: 'failed',
        assessedAt: now,
        ...terminalAssessmentStatisticsRevision,
        feedbackAt: now,
        failureCode: 'synthetic_fixture_failure',
      });
      created += 1;
      continue;
    }

    if (
      fixture.activityType === 'vocab_focus' &&
      fixture.outcome === 'completed_scored'
    ) {
      const items = await db
        .select()
        .from(vocabSessionItems)
        .where(eq(vocabSessionItems.sessionId, session.id));
      const selected = await db
        .select({ item: vocabSessionItems, attempt: vocabItemAttempts })
        .from(vocabSessionItems)
        .innerJoin(
          vocabItemAttempts,
          eq(vocabItemAttempts.id, vocabSessionItems.selectedAttemptId),
        )
        .where(eq(vocabSessionItems.sessionId, session.id));
      const values = selected
        .filter(
          ({ attempt }) =>
            attempt.status === 'assessed' && attempt.itemScore !== null,
        )
        .map(({ attempt }) => Number(attempt.itemScore))
        .filter((value) => Number.isFinite(value) && value >= 0);
      if (!items.length || !values.length)
        throw new Error(
          `Synthetic Vocab score lacks selected evidence: ${fixture.creationKey}`,
        );
      const finalScore = formatDecimalScore(
        values.reduce((sum, value) => sum + value, 0) / values.length,
      );
      await db.insert(assessmentResults).values({
        ...shared,
        status: 'completed',
        finalScore,
        feedbackStatus: 'completed',
        feedback:
          '[SYNTHETIC] Provisional mock pronunciation aggregation. Not a provider or academically approved result.',
        feedbackLanguage: 'en',
        assessedAt: now,
        ...terminalAssessmentStatisticsRevision,
        feedbackAt: now,
        scoreDetails: {
          syntheticFixture: true,
          kind: 'vocab_focus',
          itemCount: items.length,
          scoredItemCount: values.length,
          passedCount: items.filter((item) => item.status === 'passed').length,
          exhaustedCount: items.filter((item) => item.status === 'exhausted')
            .length,
        },
      });
      created += 1;
      continue;
    }

    if (
      fixture.activityType !== 'conversation' ||
      fixture.outcome === 'completed_withheld'
    ) {
      await db.insert(assessmentResults).values({
        ...shared,
        status: 'withheld',
        feedbackStatus: 'completed',
        feedback:
          fixture.activityType === 'activity'
            ? '[SYNTHETIC] Mixed-modality categorized evidence withheld under the current B06 policy.'
            : '[SYNTHETIC] Insufficient scorable evidence; final result withheld.',
        feedbackLanguage: 'en',
        assessedAt: now,
        ...terminalAssessmentStatisticsRevision,
        feedbackAt: now,
        scoreDetails: { syntheticFixture: true, evidenceState: 'insufficient' },
      });
      withheld += 1;
      created += 1;
      continue;
    }

    if (
      criteria.length !== 6 ||
      criteria.some(
        (criterion) =>
          criterion.weight === null ||
          criterion.ratingMin === null ||
          criterion.ratingMax === null ||
          criterion.ratingStep === null,
      )
    ) {
      throw new Error(
        `Conversation rubric ${rubric.id} does not expose the supported six-dimension scoring contract`,
      );
    }
    const ratings = syntheticConversationRatings(fixture.index);
    const score = computeConversationScore(
      criteria.map((criterion) => ({
        id: criterion.id,
        criterionKey: criterion.criterionKey,
        required: criterion.required,
        ratingMin: criterion.ratingMin!,
        ratingMax: criterion.ratingMax!,
        ratingStep: criterion.ratingStep!,
        weight: criterion.weight!,
      })),
      criteria.map((criterion, index) => ({
        criterionKey: criterion.criterionKey,
        evidenceStatus: 'rated' as const,
        rating: ratings[index]!,
        feedback: '[SYNTHETIC] Example dimension feedback.',
        supportingReferences: ['synthetic:conversation-timeline:1'],
      })),
    );
    if (score.status !== 'completed')
      throw new Error('Synthetic Conversation score unexpectedly withheld');
    await db.transaction(async (tx) => {
      await tx.insert(assessmentResults).values({
        ...shared,
        status: 'completed',
        finalScore: score.finalScore,
        weightedMean: score.weightedMean,
        cefrLevel: score.cefrLevel,
        feedbackStatus: 'completed',
        feedback:
          '[SYNTHETIC] Example Conversation assessment. Not an academic or provider result.',
        feedbackLanguage: 'en',
        assessedAt: now,
        ...terminalAssessmentStatisticsRevision,
        feedbackAt: now,
        scoreDetails: {
          syntheticFixture: true,
          exactRational: score.exactRational,
        },
      });
      await tx.insert(assessmentDimensionResults).values(
        score.dimensionScores.map((dimension) => ({
          resultId: id,
          rubricVersionId: rubric.id,
          criterionId: dimension.criterionId,
          evidenceStatus: dimension.evidenceStatus,
          rating: dimension.rating,
          weightedScore: dimension.weightedScore,
          feedback: dimension.feedback,
          evidenceDetails: {
            syntheticFixture: true,
            supportingReferences: dimension.supportingReferences,
          },
        })),
      );
    });
    created += 1;
  }
  return { created, existing, withheld };
}
