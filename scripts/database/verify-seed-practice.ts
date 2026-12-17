import { eq, inArray, sql } from 'drizzle-orm';
import type { DatabaseClient } from '../../src/infrastructure/database/client';
import {
  accounts,
  activityAnswers,
  activityConfigurationVersions,
  activityQuestions,
  activitySessionQuestions,
  activitySessions,
  aiConfigurationVersions,
  conversationSessions,
  learningUnitVersions,
  practiceSessions,
  scenarioVersions,
  userProfiles,
  users,
  vocabItemAttempts,
  vocabReferences,
  vocabSessionItems,
  vocabSessions,
  speechAssessments,
  vocabConfigurations,
  temporaryEvidenceRefs,
  activitySelectionCycles,
  activitySelectionCycleQuestions,
  vocabSelectionCycles,
  vocabSelectionCycleReferences,
} from '../../src/infrastructure/database/schema';
import { LOCAL_FIXTURE_ACCOUNTS } from './fixtures/accounts';
import type { PracticeFixture } from './fixtures/practice-sessions';

type Db = DatabaseClient['db'];
export async function verifySeedPractice(
  db: Db,
  fixtures: PracticeFixture[],
  anchorAt: Date,
): Promise<string[]> {
  const errors: string[] = [];
  const sessions = await db
    .select()
    .from(practiceSessions)
    .where(
      inArray(
        practiceSessions.creationKey,
        fixtures.map((fixture) => fixture.creationKey),
      ),
    );
  const ids = sessions.map((row) => row.id);
  if (ids.length) {
    const dangling = await db
      .select({ sessionId: temporaryEvidenceRefs.sessionId })
      .from(temporaryEvidenceRefs)
      .where(inArray(temporaryEvidenceRefs.sessionId, ids));
    if (dangling.length)
      errors.push(
        `Synthetic fixture temporary evidence was not cleaned: ${dangling.length}`,
      );
  }
  const profiles = await db
    .select({ profile: userProfiles, user: users })
    .from(userProfiles)
    .innerJoin(users, eq(users.id, userProfiles.authUserId))
    .where(
      inArray(
        users.email,
        LOCAL_FIXTURE_ACCOUNTS.map((row) => row.email),
      ),
    );
  const credentials = profiles.length
    ? await db
        .select({
          userId: accounts.userId,
          accountId: accounts.accountId,
          providerId: accounts.providerId,
          hasPassword: sql<boolean>`${accounts.password} IS NOT NULL AND length(${accounts.password}) > 0`,
        })
        .from(accounts)
        .where(
          inArray(
            accounts.userId,
            profiles.map((row) => row.user.id),
          ),
        )
    : [];
  for (const { profile, user } of profiles) {
    if (
      !credentials.some(
        (row) =>
          row.userId === user.id &&
          row.accountId === user.id &&
          row.providerId === 'credential' &&
          Boolean(row.hasPassword),
      )
    )
      errors.push(`Fixture credential relationship missing: ${user.email}`);
    const earliest = sessions
      .filter((row) => row.studentId === profile.id)
      .reduce<Date | null>(
        (date, row) => (!date || row.createdAt < date ? row.createdAt : date),
        null,
      );
    if (earliest && (user.createdAt > earliest || profile.createdAt > earliest))
      errors.push(`Account created after historical practice: ${user.email}`);
  }
  if (!ids.length) return [...errors, 'No fixture practice sessions'];
  const units = await db
    .select()
    .from(learningUnitVersions)
    .where(
      inArray(learningUnitVersions.id, [
        ...new Set(sessions.map((row) => row.unitVersionId)),
      ]),
    );
  const scenarios = await db
    .select()
    .from(scenarioVersions)
    .where(
      inArray(scenarioVersions.id, [
        ...new Set(sessions.map((row) => row.scenarioVersionId)),
      ]),
    );
  const configs = await db
    .select()
    .from(activityConfigurationVersions)
    .where(
      inArray(activityConfigurationVersions.id, [
        ...new Set(sessions.map((row) => row.activityConfigurationVersionId)),
      ]),
    );
  const ai = await db
    .select()
    .from(aiConfigurationVersions)
    .where(
      inArray(aiConfigurationVersions.id, [
        ...new Set(sessions.map((row) => row.aiConfigurationVersionId)),
      ]),
    );
  const conversations = await db
    .select()
    .from(conversationSessions)
    .where(inArray(conversationSessions.sessionId, ids));
  const activities = await db
    .select()
    .from(activitySessions)
    .where(inArray(activitySessions.sessionId, ids));
  const selections = await db
    .select({ slot: activitySessionQuestions, question: activityQuestions })
    .from(activitySessionQuestions)
    .innerJoin(
      activityQuestions,
      eq(activityQuestions.id, activitySessionQuestions.questionId),
    )
    .where(inArray(activitySessionQuestions.sessionId, ids));
  const answers = selections.length
    ? await db
        .select()
        .from(activityAnswers)
        .where(
          inArray(
            activityAnswers.sessionQuestionId,
            selections.map((row) => row.slot.id),
          ),
        )
    : [];
  const vocab = await db
    .select()
    .from(vocabSessions)
    .where(inArray(vocabSessions.sessionId, ids));
  const items = await db
    .select({ item: vocabSessionItems, reference: vocabReferences })
    .from(vocabSessionItems)
    .innerJoin(
      vocabReferences,
      eq(vocabReferences.id, vocabSessionItems.referenceId),
    )
    .where(inArray(vocabSessionItems.sessionId, ids));
  const attempts = items.length
    ? await db
        .select()
        .from(vocabItemAttempts)
        .where(
          inArray(
            vocabItemAttempts.itemId,
            items.map((row) => row.item.id),
          ),
        )
    : [];
  const speech = attempts.length
    ? await db
        .select()
        .from(speechAssessments)
        .where(
          inArray(
            speechAssessments.vocabAttemptId,
            attempts.map((row) => row.id),
          ),
        )
    : [];
  const vocabConfigs = await db
    .select()
    .from(vocabConfigurations)
    .where(
      inArray(
        vocabConfigurations.configurationVersionId,
        configs.map((row) => row.id),
      ),
    );
  const studentIds = [...new Set(sessions.map((row) => row.studentId))];
  const questionCycles = await db
    .select({
      cycle: activitySelectionCycles,
      key: activitySelectionCycleQuestions,
    })
    .from(activitySelectionCycles)
    .innerJoin(
      activitySelectionCycleQuestions,
      eq(activitySelectionCycleQuestions.cycleId, activitySelectionCycles.id),
    )
    .where(inArray(activitySelectionCycles.studentId, studentIds));
  const referenceCycles = await db
    .select({ cycle: vocabSelectionCycles, key: vocabSelectionCycleReferences })
    .from(vocabSelectionCycles)
    .innerJoin(
      vocabSelectionCycleReferences,
      eq(vocabSelectionCycleReferences.cycleId, vocabSelectionCycles.id),
    )
    .where(inArray(vocabSelectionCycles.studentId, studentIds));
  for (const fixture of fixtures) {
    const matches = sessions.filter(
      (row) => row.creationKey === fixture.creationKey,
    );
    if (matches.length !== 1) {
      errors.push(
        `Expected exactly one fixture identity: ${fixture.creationKey}`,
      );
      continue;
    }
    const session = matches[0]!;
    const expectedEmail =
      fixture.studentIndex === 0
        ? 'mahasiswa@example.com'
        : `mahasiswa${fixture.studentIndex + 1}@example.com`;
    const owner = profiles.find((row) => row.profile.id === session.studentId);
    if (
      owner?.user.email !== expectedEmail ||
      owner.profile.role !== 'student' ||
      owner.profile.status !== 'active' ||
      !owner.user.emailVerified ||
      !session.synthetic ||
      session.activityType !== fixture.activityType
    )
      errors.push(
        `Fixture ownership/provenance mismatch: ${fixture.creationKey}`,
      );
    if (session.endedAt && session.endedAt > anchorAt)
      errors.push(`Future fixture completion: ${fixture.creationKey}`);
    const unit = units.find((row) => row.id === session.unitVersionId);
    const scenario = scenarios.find(
      (row) => row.id === session.scenarioVersionId,
    );
    const config = configs.find(
      (row) => row.id === session.activityConfigurationVersionId,
    );
    const model = ai.find((row) => row.id === session.aiConfigurationVersionId);
    if (
      !unit?.sealedAt ||
      !scenario?.sealedAt ||
      !config?.sealedAt ||
      !model?.sealedAt ||
      config.aiConfigurationVersionId !== session.aiConfigurationVersionId ||
      config.activityType !== session.activityType ||
      [
        unit.createdAt,
        unit.sealedAt,
        scenario.createdAt,
        scenario.sealedAt,
        config.createdAt,
        config.sealedAt,
        model.createdAt,
        model.sealedAt,
      ].some((date) => date > session.createdAt)
    )
      errors.push(
        `Historical version availability mismatch: ${fixture.creationKey}`,
      );
    if (session.activityType === 'conversation') {
      const child = conversations.find((row) => row.sessionId === session.id);
      const outcomes = child?.objectiveOutcomes as Record<
        string,
        unknown
      > | null;
      if (
        !child ||
        child.studentTurnCount < 1 ||
        (['failed', 'cancelled'].includes(session.interactionStatus) &&
          Object.values(outcomes ?? {}).some(
            (outcome) => outcome === 'met' || outcome === 'completed',
          ))
      )
        errors.push(`Conversation summary mismatch: ${fixture.creationKey}`);
    }
    if (session.activityType === 'activity') {
      const child = activities.find((row) => row.sessionId === session.id);
      const prerequisite = sessions.find(
        (row) => row.id === child?.prerequisiteConversationSessionId,
      );
      if (
        !prerequisite ||
        prerequisite.activityType !== 'conversation' ||
        prerequisite.interactionStatus !== 'finished' ||
        prerequisite.studentId !== session.studentId ||
        prerequisite.scenarioVersionId !== session.scenarioVersionId ||
        !prerequisite.endedAt ||
        prerequisite.endedAt >= session.createdAt
      )
        errors.push(
          `Catch the Point prerequisite mismatch: ${fixture.creationKey}`,
        );
      const selected = selections.filter(
        (row) => row.slot.sessionId === session.id,
      );
      for (const { slot, question } of selected) {
        if (
          !questionCycles.some(
            ({ cycle, key }) =>
              cycle.studentId === session.studentId &&
              cycle.scenarioId === scenario?.scenarioId &&
              cycle.questionType === question.questionType &&
              key.questionKey === question.questionKey &&
              cycle.createdAt <= slot.createdAt &&
              key.createdAt.getTime() === slot.createdAt.getTime(),
          )
        )
          errors.push(
            `Question selection cycle mismatch: ${fixture.creationKey}:${slot.position}`,
          );
        if (
          slot.configurationVersionId !==
            session.activityConfigurationVersionId ||
          question.configurationVersionId !== slot.configurationVersionId ||
          slot.createdAt < session.createdAt
        )
          errors.push(
            `Question version/chronology mismatch: ${fixture.creationKey}`,
          );
        const accepted = answers.filter(
          (row) =>
            row.sessionQuestionId === slot.id && row.status === 'accepted',
        );
        if (session.interactionStatus === 'finished' && accepted.length !== 1)
          errors.push(
            `Missing accepted answer: ${fixture.creationKey}:${slot.position}`,
          );
        for (const answer of accepted) {
          if (
            !answer.acceptedAt ||
            answer.acceptedAt < answer.submittedAt ||
            answer.submittedAt < slot.createdAt ||
            (session.endedAt && answer.acceptedAt > session.endedAt) ||
            (question.questionType === 'true_false') !==
              (answer.answerType === 'boolean') ||
            (answer.answerType === 'audio' &&
              (!answer.audioSha256 || !answer.durationMs))
          )
            errors.push(
              `Answer modality/evidence/chronology mismatch: ${fixture.creationKey}:${slot.position}`,
            );
        }
      }
    }
    if (session.activityType === 'vocab_focus') {
      const child = vocab.find((row) => row.sessionId === session.id);
      const selected = items.filter((row) => row.item.sessionId === session.id);
      const policy = vocabConfigs.find(
        (row) =>
          row.configurationVersionId === session.activityConfigurationVersionId,
      );
      if (
        !child ||
        selected.length !== child.targetItemCount ||
        selected.length !== policy?.itemCount ||
        new Set(selected.map((row) => row.item.referenceId)).size !==
          selected.length
      )
        errors.push(`Vocab selection mismatch: ${fixture.creationKey}`);
      for (const { item, reference } of selected) {
        if (
          !referenceCycles.some(
            ({ cycle, key }) =>
              cycle.studentId === session.studentId &&
              cycle.scenarioId === scenario?.scenarioId &&
              key.referenceKey === reference.referenceKey &&
              cycle.createdAt <= item.createdAt &&
              key.createdAt.getTime() === item.createdAt.getTime(),
          )
        )
          errors.push(
            `Vocab selection cycle mismatch: ${fixture.creationKey}:${item.position}`,
          );
        if (
          item.configurationVersionId !==
            session.activityConfigurationVersionId ||
          reference.configurationVersionId !== item.configurationVersionId ||
          item.createdAt < session.createdAt ||
          (item.resolvedAt &&
            session.endedAt &&
            item.resolvedAt > session.endedAt)
        )
          errors.push(
            `Vocab item chronology/version mismatch: ${fixture.creationKey}:${item.position}`,
          );
        const itemAttempts = attempts.filter((row) => row.itemId === item.id);
        if (
          ['passed', 'exhausted'].includes(item.status) &&
          !itemAttempts.some((row) => row.status === 'assessed')
        )
          errors.push(
            `Vocab terminal item lacks assessed attempt: ${fixture.creationKey}:${item.position}`,
          );
        for (const attempt of itemAttempts) {
          const evidence = speech.find(
            (row) => row.vocabAttemptId === attempt.id,
          );
          if (
            attempt.submittedAt < item.createdAt ||
            (attempt.assessedAt &&
              session.endedAt &&
              attempt.assessedAt > session.endedAt) ||
            evidence ||
            (attempt.status === 'assessed' &&
              (!attempt.audioSha256 ||
                !attempt.durationMs ||
                !attempt.feedback?.includes('[SYNTHETIC]')))
          )
            errors.push(
              `Vocab attempt/evidence mismatch: ${fixture.creationKey}:${item.position}`,
            );
        }
      }
    }
  }
  const active = sessions.filter((row) =>
    ['active', 'created', 'interrupted'].includes(row.interactionStatus),
  );
  if (
    new Set(active.map((row) => row.studentId)).size !== active.length ||
    active.some(
      (row) =>
        profiles.find((profile) => profile.profile.id === row.studentId)?.user
          .email === 'mahasiswa@example.com',
    )
  )
    errors.push('Fixture active-session ownership collision');
  return errors;
}
