import { and, asc, eq, inArray, like } from 'drizzle-orm';
import type { DatabaseClient } from '../../src/infrastructure/database/client';
import {
  activityAnswers,
  activityConfigurations,
  activityConfigurationVersions,
  activityQuestions,
  activitySelectionCycles,
  activitySelectionCycleQuestions,
  activitySessionQuestions,
  activitySessions,
  conversationSessions,
  learningUnits,
  learningUnitVersions,
  practiceSessions,
  scenarios,
  scenarioVersions,
  userProfiles,
  users,
  vocabConfigurations,
  vocabReferences,
  vocabSelectionCycles,
  vocabSelectionCycleReferences,
  vocabSessionItems,
  vocabSessions,
} from '../../src/infrastructure/database/schema';
import {
  buildPracticeFixtures,
  assertPracticeFixtureCompatibility,
  type PracticeFixture,
  SEED_DATASET_ANCHOR,
} from './fixtures/practice-sessions';
import { SEED_UNITS } from './seed-content';
import { createSessionSlug } from '../../src/features/conversation/session-etag';

type Db = DatabaseClient['db'];

function fixtureEmails(): string[] {
  return Array.from({ length: 18 }, (_, index) =>
    index === 0 ? 'mahasiswa@example.com' : `mahasiswa${index + 1}@example.com`,
  );
}

function statusFor(fixture: PracticeFixture) {
  if (fixture.outcome === 'failed') {
    return {
      interactionStatus: 'failed' as const,
      endReason: 'technical_failure' as const,
    };
  }
  if (fixture.outcome === 'cancelled') {
    return {
      interactionStatus: 'cancelled' as const,
      endReason: 'cancelled' as const,
    };
  }
  if (fixture.outcome === 'in_progress') {
    return { interactionStatus: 'active' as const, endReason: null };
  }
  return {
    interactionStatus: 'finished' as const,
    endReason: 'manual_finish' as const,
  };
}

async function loadStudentIds(db: Db): Promise<string[]> {
  const rows = await db
    .select({
      id: userProfiles.id,
      email: users.email,
      status: userProfiles.status,
      emailVerified: users.emailVerified,
    })
    .from(userProfiles)
    .innerJoin(users, eq(users.id, userProfiles.authUserId))
    .where(
      and(
        eq(userProfiles.role, 'student'),
        inArray(users.email, fixtureEmails()),
      ),
    );
  const byEmail = new Map(rows.map((row) => [row.email, row.id]));
  if (
    fixtureEmails().some((email) => {
      const row = rows.find((candidate) => candidate.email === email);
      return (
        !byEmail.get(email) || row?.status !== 'active' || !row.emailVerified
      );
    })
  ) {
    throw new Error(
      'Seed the 18 active, verified fixture Students before practice history',
    );
  }
  return fixtureEmails().map((email) => byEmail.get(email)!);
}

async function loadTargets(
  db: Db,
  activityType: PracticeFixture['activityType'],
) {
  const rows = await db
    .select({
      scenarioId: scenarios.id,
      scenarioSlug: scenarios.slug,
      scenarioVersionId: scenarioVersions.id,
      objectives: scenarioVersions.objectives,
      unitVersionId: learningUnitVersions.id,
      configVersionId: activityConfigurationVersions.id,
      aiConfigVersionId: activityConfigurationVersions.aiConfigurationVersionId,
    })
    .from(scenarios)
    .innerJoin(
      scenarioVersions,
      eq(scenarioVersions.id, scenarios.publishedVersionId),
    )
    .innerJoin(learningUnits, eq(learningUnits.id, scenarios.unitId))
    .innerJoin(
      learningUnitVersions,
      eq(learningUnitVersions.id, learningUnits.publishedVersionId),
    )
    .innerJoin(
      activityConfigurations,
      eq(activityConfigurations.scenarioId, scenarios.id),
    )
    .innerJoin(
      activityConfigurationVersions,
      eq(
        activityConfigurationVersions.id,
        activityConfigurations.publishedVersionId,
      ),
    )
    .where(
      and(
        eq(activityConfigurations.activityType, activityType),
        eq(activityConfigurations.enabled, true),
        inArray(
          scenarios.slug,
          SEED_UNITS.flatMap((unit) =>
            unit.scenarios.map((scenario) => scenario.slug),
          ),
        ),
      ),
    )
    .orderBy(asc(scenarios.slug));
  if (rows.length < 4 || rows.some((row) => !row.aiConfigVersionId)) {
    throw new Error(
      `Four published ${activityType} fixture configurations are required before practice history`,
    );
  }
  return rows;
}

async function seedOne(
  db: Db,
  fixture: PracticeFixture,
  studentId: string,
  target: Awaited<ReturnType<typeof loadTargets>>[number],
  conversationByStudentScenario: Map<
    string,
    Array<{ sessionId: string; createdAt: Date }>
  >,
): Promise<boolean> {
  const [existing] = await db
    .select({ id: practiceSessions.id })
    .from(practiceSessions)
    .where(
      and(
        eq(practiceSessions.studentId, studentId),
        eq(practiceSessions.creationKey, fixture.creationKey),
      ),
    )
    .limit(1);
  if (existing) return false;

  const createdAt = fixture.createdAt;
  const startedAt = new Date(createdAt.getTime() + 60_000);
  const active = fixture.outcome === 'in_progress';
  const endedAt = active ? null : new Date(startedAt.getTime() + 300_000);
  const status = statusFor(fixture);
  const selectingActivity = fixture.activityType === 'activity';
  const sessionId = Bun.randomUUIDv7();
  const slug = createSessionSlug();

  await db.transaction(async (tx) => {
    await tx.insert(practiceSessions).values({
      id: sessionId,
      studentId,
      slug,
      unitVersionId: target.unitVersionId,
      scenarioVersionId: target.scenarioVersionId,
      activityConfigurationVersionId: target.configVersionId,
      activityType: fixture.activityType,
      aiConfigurationVersionId: target.aiConfigVersionId!,
      creationKey: fixture.creationKey,
      interactionStatus: selectingActivity
        ? 'created'
        : status.interactionStatus,
      endReason: selectingActivity ? null : status.endReason,
      startedAt: selectingActivity ? null : startedAt,
      endedAt: selectingActivity ? null : endedAt,
      lastActivityAt: selectingActivity ? null : (endedAt ?? startedAt),
      synthetic: true,
      createdAt,
      updatedAt: endedAt ?? startedAt,
    });

    if (fixture.activityType === 'conversation') {
      await tx.insert(conversationSessions).values({
        sessionId,
        studentTurnCount: active ? 1 : 4,
        objectiveOutcomes: Object.fromEntries(
          (target.objectives as Array<{ key: string }>).map((objective) => [
            objective.key,
            active ? 'pending' : 'completed',
          ]),
        ),
      });
      if (status.interactionStatus === 'finished') {
        conversationByStudentScenario.set(`${studentId}:${target.scenarioId}`, [
          ...(conversationByStudentScenario.get(
            `${studentId}:${target.scenarioId}`,
          ) ?? []),
          { sessionId, createdAt },
        ]);
      }
    } else if (fixture.activityType === 'activity') {
      const questions = await tx
        .select()
        .from(activityQuestions)
        .where(
          eq(activityQuestions.configurationVersionId, target.configVersionId),
        )
        .orderBy(asc(activityQuestions.position));
      const caseQuestions = questions.filter(
        (question) => question.questionType === 'case_study',
      );
      const questionFor = (
        kind: 'true_false' | 'sentence_completion' | 'short_answer',
      ) => {
        const pool = questions.filter(
          (question) => question.questionType === kind,
        );
        return pool[(fixture.cycleNo - 1) % pool.length];
      };
      const chosen = [
        caseQuestions[((fixture.cycleNo - 1) * 2) % caseQuestions.length],
        caseQuestions[((fixture.cycleNo - 1) * 2 + 1) % caseQuestions.length],
        questionFor('true_false'),
        questionFor('sentence_completion'),
        questionFor('short_answer'),
      ];
      if (chosen.length !== 5 || chosen.some((question) => !question)) {
        throw new Error(
          `Categorized Catch the Point question bank is incomplete for ${target.scenarioSlug}`,
        );
      }
      const selected = chosen;
      const prerequisite = (
        conversationByStudentScenario.get(
          `${studentId}:${target.scenarioId}`,
        ) ?? []
      )
        .filter((conversation) => conversation.createdAt < createdAt)
        .sort(
          (left, right) => right.createdAt.getTime() - left.createdAt.getTime(),
        )[0]?.sessionId;
      if (!prerequisite)
        throw new Error(
          `No earlier synthetic Conversation prerequisite for ${target.scenarioSlug}`,
        );
      await tx.insert(activitySessions).values({
        sessionId,
        configurationVersionId: target.configVersionId,
        prerequisiteConversationSessionId: prerequisite,
        selectionCompletedAt: startedAt,
      });
      const slots = await tx
        .insert(activitySessionQuestions)
        .values(
          selected.map((question, index) => ({
            sessionId,
            configurationVersionId: target.configVersionId,
            questionId: question.id,
            position: index + 1,
            createdAt: startedAt,
          })),
        )
        .returning({
          id: activitySessionQuestions.id,
          questionId: activitySessionQuestions.questionId,
        });
      const booleanSlot = selected.findIndex(
        (question) => question.questionType === 'true_false',
      );
      if (status.interactionStatus === 'finished' && booleanSlot >= 0) {
        await tx.insert(activityAnswers).values({
          sessionQuestionId: slots[booleanSlot]!.id,
          submissionKey: `${fixture.creationKey}:boolean`,
          submissionNo: 1,
          status: 'accepted',
          answerType: 'boolean',
          booleanValue: true,
          submittedAt: startedAt,
          acceptedAt: new Date(startedAt.getTime() + 5_000),
          updatedAt: new Date(startedAt.getTime() + 5_000),
        });
      }
      for (const questionType of [
        'case_study',
        'true_false',
        'sentence_completion',
        'short_answer',
      ] as const) {
        const cycle = await tx
          .insert(activitySelectionCycles)
          .values({
            studentId,
            scenarioId: target.scenarioId,
            questionType,
            cycleNo: fixture.cycleNo,
          })
          .onConflictDoNothing()
          .returning({ id: activitySelectionCycles.id });
        const cycleId =
          cycle[0]?.id ??
          (
            await tx
              .select({ id: activitySelectionCycles.id })
              .from(activitySelectionCycles)
              .where(
                and(
                  eq(activitySelectionCycles.studentId, studentId),
                  eq(activitySelectionCycles.scenarioId, target.scenarioId),
                  eq(activitySelectionCycles.questionType, questionType),
                  eq(activitySelectionCycles.cycleNo, fixture.cycleNo),
                ),
              )
              .limit(1)
          )[0]?.id;
        if (!cycleId)
          throw new Error('Unable to resolve Catch the Point selection cycle');
        await tx
          .insert(activitySelectionCycleQuestions)
          .values(
            chosen
              .filter((question) => question.questionType === questionType)
              .map((question) => ({
                cycleId,
                questionKey: question.questionKey,
              })),
          )
          .onConflictDoNothing();
      }
      await tx
        .update(practiceSessions)
        .set({
          interactionStatus: status.interactionStatus,
          endReason: status.endReason,
          startedAt,
          endedAt,
          lastActivityAt: endedAt ?? startedAt,
          updatedAt: endedAt ?? startedAt,
        })
        .where(eq(practiceSessions.id, sessionId));
    } else {
      const references = await tx
        .select()
        .from(vocabReferences)
        .where(
          eq(vocabReferences.configurationVersionId, target.configVersionId),
        )
        .orderBy(asc(vocabReferences.position));
      const start = ((fixture.cycleNo - 1) * 5) % references.length;
      const chosen = Array.from(
        { length: Math.min(5, references.length) },
        (_, offset) => references[(start + offset) % references.length]!,
      );
      if (chosen.length < 5)
        throw new Error(
          `Five Vocabulary references are required for ${target.scenarioSlug}`,
        );
      await tx.insert(vocabSessions).values({
        sessionId,
        configurationVersionId: target.configVersionId,
        targetItemCount: 5,
      });
      const slots = await tx
        .insert(vocabSessionItems)
        .values(
          chosen.map((reference, index) => ({
            sessionId,
            configurationVersionId: target.configVersionId,
            referenceId: reference.id,
            position: index + 1,
            status: active ? 'in_progress' : 'skipped',
            audioPlayedCount: 1,
            resolvedAt: active ? null : endedAt,
            createdAt: startedAt,
            updatedAt: startedAt,
          })),
        )
        .returning({ referenceId: vocabSessionItems.referenceId });
      const cycle = await tx
        .insert(vocabSelectionCycles)
        .values({
          studentId,
          scenarioId: target.scenarioId,
          cycleNo: fixture.cycleNo,
        })
        .onConflictDoNothing()
        .returning({ id: vocabSelectionCycles.id });
      const cycleId =
        cycle[0]?.id ??
        (
          await tx
            .select({ id: vocabSelectionCycles.id })
            .from(vocabSelectionCycles)
            .where(
              and(
                eq(vocabSelectionCycles.studentId, studentId),
                eq(vocabSelectionCycles.scenarioId, target.scenarioId),
                eq(vocabSelectionCycles.cycleNo, fixture.cycleNo),
              ),
            )
            .limit(1)
        )[0]?.id;
      if (!cycleId)
        throw new Error('Unable to resolve Vocabulary selection cycle');
      await tx
        .insert(vocabSelectionCycleReferences)
        .values(
          slots.map((slot) => ({ cycleId, referenceKey: slot.referenceId })),
        )
        .onConflictDoNothing();
      const [configuration] = await tx
        .select({ itemCount: vocabConfigurations.itemCount })
        .from(vocabConfigurations)
        .where(
          eq(
            vocabConfigurations.configurationVersionId,
            target.configVersionId,
          ),
        )
        .limit(1);
      if (!configuration)
        throw new Error(
          `Vocab configuration missing for ${target.scenarioSlug}`,
        );
    }
  });
  return true;
}

export async function seedPracticeFixtures(
  db: Db,
  options: { anchorAt?: Date } = {},
): Promise<{ created: number; existing: number }> {
  assertPracticeFixtureCompatibility();
  const students = await loadStudentIds(db);
  const activityTypes = ['conversation', 'activity', 'vocab_focus'] as const;
  const targets = new Map(
    await Promise.all(
      activityTypes.map(
        async (type) => [type, await loadTargets(db, type)] as const,
      ),
    ),
  );
  const fixtures = buildPracticeFixtures();
  if (
    options.anchorAt &&
    options.anchorAt.getTime() !== SEED_DATASET_ANCHOR.getTime()
  ) {
    throw new Error(
      'The full-seed dataset anchor is fixed; change the fixture constant to define a new dataset window',
    );
  }
  const conversationByStudentScenario = new Map<
    string,
    Array<{ sessionId: string; createdAt: Date }>
  >();
  const existingConversations = await db
    .select({
      sessionId: practiceSessions.id,
      studentId: practiceSessions.studentId,
      scenarioId: scenarioVersions.scenarioId,
      createdAt: practiceSessions.createdAt,
    })
    .from(practiceSessions)
    .innerJoin(
      scenarioVersions,
      eq(scenarioVersions.id, practiceSessions.scenarioVersionId),
    )
    .where(
      and(
        like(practiceSessions.creationKey, 'local-full-seed:v1:conversation:%'),
        eq(practiceSessions.activityType, 'conversation'),
        eq(practiceSessions.interactionStatus, 'finished'),
      ),
    );
  for (const conversation of existingConversations) {
    const key = `${conversation.studentId}:${conversation.scenarioId}`;
    conversationByStudentScenario.set(key, [
      ...(conversationByStudentScenario.get(key) ?? []),
      {
        sessionId: conversation.sessionId,
        createdAt: conversation.createdAt,
      },
    ]);
  }
  let created = 0;
  let existing = 0;
  for (const activityType of activityTypes) {
    const group = fixtures.filter(
      (fixture) => fixture.activityType === activityType,
    );
    for (const fixture of group) {
      const target =
        targets.get(activityType)![
          fixture.scenarioIndex % targets.get(activityType)!.length
        ]!;
      const didCreate = await seedOne(
        db,
        fixture,
        students[fixture.studentIndex]!,
        target,
        conversationByStudentScenario,
      );
      if (didCreate) created += 1;
      else existing += 1;
    }
  }
  return { created, existing };
}
