import {
  and,
  asc,
  eq,
  activityAnswers,
  activityConfigurationVersions,
  activityQuestions,
  activitySessionQuestions,
  aiConfigurationVersions,
  aiUsageRecords,
  assessmentDimensionResults,
  assessmentResults,
  learningUnitVersions,
  learningUnits,
  practiceSessions,
  rubricCriteria,
  rubricVersions,
  scenarioVersions,
  scenarios,
  speechAssessments,
  spokenActivityConfigurations,
  vocabItemAttempts,
  vocabReferences,
  vocabSessionItems,
} from '../../infrastructure/database/client';
import {
  resultDetailSchema,
  wordMetricSchema,
  type AnswerSubmission,
  type ResultDetail,
  type ResultProvenance,
  type SpeechEvidenceView,
  type VocabAttempt,
  type VocabItemStatus,
} from '../../contracts/dto';
import { z } from 'zod';
import type { DomainFailure } from './policy-gate';
import { buildSessionStatus, type AppDb } from './session-read';

const CAPABILITY_PROJECTION_MAP: Record<
  string,
  ResultProvenance['capabilities'][number]['capability'] | undefined
> = {
  live: 'live',
  evaluator: 'evaluation',
  tts: 'tts',
  speech_assessment: 'speech_assessment',
  vocab_feedback: 'feedback',
};

const wordsArraySchema = z.array(wordMetricSchema);

function extractWordsFromMetricsDetails(details: unknown) {
  if (!details || typeof details !== 'object' || Array.isArray(details)) {
    return [];
  }
  const maybeWords = (details as Record<string, unknown>).words;
  const parsed = wordsArraySchema.safeParse(maybeWords);
  return parsed.success ? parsed.data : [];
}

export async function getOwnResult(
  db: AppDb,
  params: { studentId: string; sessionSlug: string },
): Promise<
  { ok: true; result: ResultDetail } | { ok: false; failure: DomainFailure }
> {
  const [header] = await db
    .select({
      sessionId: practiceSessions.id,
      slug: practiceSessions.slug,
      activityType: practiceSessions.activityType,
      activityConfigurationVersionId:
        practiceSessions.activityConfigurationVersionId,
      interactionStatus: practiceSessions.interactionStatus,
      endReason: practiceSessions.endReason,
      stateRevision: practiceSessions.stateRevision,
      startedAt: practiceSessions.startedAt,
      endedAt: practiceSessions.endedAt,
      createdAt: practiceSessions.createdAt,
      updatedAt: practiceSessions.updatedAt,
      aiConfigurationVersionId: practiceSessions.aiConfigurationVersionId,
      unitVersion: learningUnitVersions.versionNo,
      unitSlug: learningUnits.slug,
      unitTitle: learningUnitVersions.title,
      scenarioVersion: scenarioVersions.versionNo,
      scenarioSlug: scenarios.slug,
      scenarioTitle: scenarioVersions.title,
      configurationVersion: activityConfigurationVersions.versionNo,
      aiConfigurationVersionNo: aiConfigurationVersions.versionNo,
      pinnedRubricVersionId: aiConfigurationVersions.rubricVersionId,
      rubricLabel: rubricVersions.label,
      rubricVersionNo: rubricVersions.versionNo,
    })
    .from(practiceSessions)
    .innerJoin(
      learningUnitVersions,
      eq(learningUnitVersions.id, practiceSessions.unitVersionId),
    )
    .innerJoin(learningUnits, eq(learningUnits.id, learningUnitVersions.unitId))
    .innerJoin(
      scenarioVersions,
      eq(scenarioVersions.id, practiceSessions.scenarioVersionId),
    )
    .innerJoin(scenarios, eq(scenarios.id, scenarioVersions.scenarioId))
    .innerJoin(
      activityConfigurationVersions,
      eq(
        activityConfigurationVersions.id,
        practiceSessions.activityConfigurationVersionId,
      ),
    )
    .innerJoin(
      aiConfigurationVersions,
      eq(aiConfigurationVersions.id, practiceSessions.aiConfigurationVersionId),
    )
    .leftJoin(
      rubricVersions,
      eq(rubricVersions.id, aiConfigurationVersions.rubricVersionId),
    )
    .where(
      and(
        eq(practiceSessions.slug, params.sessionSlug),
        eq(practiceSessions.studentId, params.studentId),
      ),
    )
    .limit(1);

  if (!header) {
    return {
      ok: false,
      failure: {
        status: 404,
        code: 'RESOURCE_NOT_FOUND',
        detail: 'Practice session was not found',
      },
    };
  }

  if (
    header.activityType !== 'conversation' &&
    header.activityType !== 'activity' &&
    header.activityType !== 'vocab_focus'
  ) {
    return {
      ok: false,
      failure: {
        status: 409,
        code: 'INVALID_TRANSITION',
        detail:
          'Result endpoint supports conversation, activity, and vocab_focus sessions',
      },
    };
  }

  if (!header.pinnedRubricVersionId) {
    return {
      ok: false,
      failure: {
        status: 409,
        code: 'ACADEMIC_POLICY_REQUIRED',
        detail: 'Session lacks a pinned rubric version',
      },
    };
  }

  const [assessmentRow] = await db
    .select()
    .from(assessmentResults)
    .where(eq(assessmentResults.sessionId, header.sessionId))
    .limit(1);

  const dimensionRows = assessmentRow
    ? await db
        .select({
          criterionKey: rubricCriteria.criterionKey,
          label: rubricCriteria.label,
          evidenceStatus: assessmentDimensionResults.evidenceStatus,
          rating: assessmentDimensionResults.rating,
          weightedScore: assessmentDimensionResults.weightedScore,
          feedback: assessmentDimensionResults.feedback,
        })
        .from(assessmentDimensionResults)
        .innerJoin(
          rubricCriteria,
          eq(rubricCriteria.id, assessmentDimensionResults.criterionId),
        )
        .where(eq(assessmentDimensionResults.resultId, assessmentRow.id))
        .orderBy(asc(rubricCriteria.position))
    : [];

  let speechMetrics: ResultDetail['speechMetrics'] = [];
  let activityQuestionsProjected: ResultDetail['activityQuestions'] = [];
  let vocabItemsProjected: ResultDetail['vocabItems'] = [];

  if (header.activityType === 'conversation') {
    const speechRows = await db
      .select({
        segmentNo: speechAssessments.segmentNo,
        status: speechAssessments.status,
        locale: speechAssessments.locale,
        accuracyScore: speechAssessments.accuracyScore,
        fluencyScore: speechAssessments.fluencyScore,
        completenessScore: speechAssessments.completenessScore,
        prosodyScore: speechAssessments.prosodyScore,
        pronunciationScore: speechAssessments.pronunciationScore,
        metricsDetails: speechAssessments.metricsDetails,
        assessedAt: speechAssessments.assessedAt,
      })
      .from(speechAssessments)
      .where(eq(speechAssessments.conversationSessionId, header.sessionId))
      .orderBy(asc(speechAssessments.segmentNo));

    speechMetrics = speechRows.map((row) => ({
      source: {
        kind: 'conversation' as const,
        segmentNo: row.segmentNo,
      },
      status: row.status as SpeechEvidenceView['status'],
      metrics:
        row.status === 'technical_failed'
          ? null
          : {
              accuracyScore: row.accuracyScore,
              fluencyScore: row.fluencyScore,
              completenessScore: row.completenessScore,
              prosodyScore: row.prosodyScore,
              pronunciationScore: row.pronunciationScore,
              words: extractWordsFromMetricsDetails(row.metricsDetails),
            },
      locale: row.locale,
      assessedAt: row.assessedAt.toISOString(),
    }));
  } else if (header.activityType === 'activity') {
    const [spokenConfig] = await db
      .select({
        showQuestionText: spokenActivityConfigurations.showQuestionText,
      })
      .from(spokenActivityConfigurations)
      .where(
        eq(
          spokenActivityConfigurations.configurationVersionId,
          header.activityConfigurationVersionId,
        ),
      )
      .limit(1);
    const revealText = spokenConfig?.showQuestionText === true;

    const slotRows = await db
      .select({
        slotId: activitySessionQuestions.id,
        position: activitySessionQuestions.position,
        questionText: activityQuestions.questionText,
      })
      .from(activitySessionQuestions)
      .innerJoin(
        activityQuestions,
        eq(activityQuestions.id, activitySessionQuestions.questionId),
      )
      .where(eq(activitySessionQuestions.sessionId, header.sessionId))
      .orderBy(asc(activitySessionQuestions.position));

    const answerRows = await db
      .select({
        answer: activityAnswers,
        position: activitySessionQuestions.position,
      })
      .from(activityAnswers)
      .innerJoin(
        activitySessionQuestions,
        eq(activitySessionQuestions.id, activityAnswers.sessionQuestionId),
      )
      .where(eq(activitySessionQuestions.sessionId, header.sessionId))
      .orderBy(
        asc(activitySessionQuestions.position),
        asc(activityAnswers.submissionNo),
      );

    const bySlot = new Map<
      string,
      Array<typeof activityAnswers.$inferSelect>
    >();
    for (const row of answerRows) {
      const list = bySlot.get(row.answer.sessionQuestionId) ?? [];
      list.push(row.answer);
      bySlot.set(row.answer.sessionQuestionId, list);
    }

    activityQuestionsProjected = slotRows.map((slot) => {
      const submissions = bySlot.get(slot.slotId) ?? [];
      const accepted = submissions.find((s) => s.status === 'accepted');
      return {
        position: slot.position,
        questionText: revealText ? slot.questionText : null,
        acceptedSubmissionNo: accepted ? accepted.submissionNo : null,
        submissions: submissions.map((sub) => ({
          submissionNo: sub.submissionNo,
          position: slot.position,
          answerType: sub.answerType as AnswerSubmission['answerType'],
          booleanValue: sub.booleanValue,
          status: sub.status as AnswerSubmission['status'],
          acceptedAt: sub.acceptedAt ? sub.acceptedAt.toISOString() : null,
          failureCode: sub.failureCode,
          stateRevision: String(header.stateRevision),
        })),
      };
    });

    const answerSpeechRows = await db
      .select({
        position: activitySessionQuestions.position,
        submissionNo: activityAnswers.submissionNo,
        segmentNo: speechAssessments.segmentNo,
        status: speechAssessments.status,
        locale: speechAssessments.locale,
        accuracyScore: speechAssessments.accuracyScore,
        fluencyScore: speechAssessments.fluencyScore,
        completenessScore: speechAssessments.completenessScore,
        prosodyScore: speechAssessments.prosodyScore,
        pronunciationScore: speechAssessments.pronunciationScore,
        metricsDetails: speechAssessments.metricsDetails,
        assessedAt: speechAssessments.assessedAt,
      })
      .from(speechAssessments)
      .innerJoin(
        activityAnswers,
        eq(activityAnswers.id, speechAssessments.activityAnswerId),
      )
      .innerJoin(
        activitySessionQuestions,
        eq(activitySessionQuestions.id, activityAnswers.sessionQuestionId),
      )
      .where(eq(activitySessionQuestions.sessionId, header.sessionId))
      .orderBy(
        asc(activitySessionQuestions.position),
        asc(speechAssessments.segmentNo),
      );

    speechMetrics = answerSpeechRows.map((row) => ({
      source: {
        kind: 'activity_answer' as const,
        position: row.position,
        submissionNo: row.submissionNo,
        segmentNo: row.segmentNo,
      },
      status: row.status as SpeechEvidenceView['status'],
      metrics:
        row.status === 'technical_failed'
          ? null
          : {
              accuracyScore: row.accuracyScore,
              fluencyScore: row.fluencyScore,
              completenessScore: row.completenessScore,
              prosodyScore: row.prosodyScore,
              pronunciationScore: row.pronunciationScore,
              words: extractWordsFromMetricsDetails(row.metricsDetails),
            },
      locale: row.locale,
      assessedAt: row.assessedAt.toISOString(),
    }));
  } else if (header.activityType === 'vocab_focus') {
    const itemRows = await db
      .select({
        itemId: vocabSessionItems.id,
        position: vocabSessionItems.position,
        status: vocabSessionItems.status,
        selectedAttemptId: vocabSessionItems.selectedAttemptId,
        referenceText: vocabReferences.referenceText,
        textKind: vocabReferences.textKind,
      })
      .from(vocabSessionItems)
      .innerJoin(
        vocabReferences,
        eq(vocabReferences.id, vocabSessionItems.referenceId),
      )
      .where(eq(vocabSessionItems.sessionId, header.sessionId))
      .orderBy(asc(vocabSessionItems.position));

    const attemptRows = await db
      .select({
        attempt: vocabItemAttempts,
        position: vocabSessionItems.position,
      })
      .from(vocabItemAttempts)
      .innerJoin(
        vocabSessionItems,
        eq(vocabSessionItems.id, vocabItemAttempts.itemId),
      )
      .where(eq(vocabSessionItems.sessionId, header.sessionId))
      .orderBy(
        asc(vocabSessionItems.position),
        asc(vocabItemAttempts.submissionNo),
      );

    const vocabSpeechRows = await db
      .select({
        vocabAttemptId: speechAssessments.vocabAttemptId,
        position: vocabSessionItems.position,
        submissionNo: vocabItemAttempts.submissionNo,
        segmentNo: speechAssessments.segmentNo,
        status: speechAssessments.status,
        locale: speechAssessments.locale,
        accuracyScore: speechAssessments.accuracyScore,
        fluencyScore: speechAssessments.fluencyScore,
        completenessScore: speechAssessments.completenessScore,
        prosodyScore: speechAssessments.prosodyScore,
        pronunciationScore: speechAssessments.pronunciationScore,
        metricsDetails: speechAssessments.metricsDetails,
        assessedAt: speechAssessments.assessedAt,
      })
      .from(speechAssessments)
      .innerJoin(
        vocabItemAttempts,
        eq(vocabItemAttempts.id, speechAssessments.vocabAttemptId),
      )
      .innerJoin(
        vocabSessionItems,
        eq(vocabSessionItems.id, vocabItemAttempts.itemId),
      )
      .where(eq(vocabSessionItems.sessionId, header.sessionId))
      .orderBy(
        asc(vocabSessionItems.position),
        asc(vocabItemAttempts.submissionNo),
        asc(speechAssessments.segmentNo),
      );

    const speechByAttemptId = new Map<
      string,
      (typeof vocabSpeechRows)[number]
    >();
    for (const sRow of vocabSpeechRows) {
      if (sRow.vocabAttemptId && !speechByAttemptId.has(sRow.vocabAttemptId)) {
        speechByAttemptId.set(sRow.vocabAttemptId, sRow);
      }
    }

    const attemptsByItem = new Map<
      string,
      Array<typeof vocabItemAttempts.$inferSelect>
    >();
    for (const row of attemptRows) {
      const list = attemptsByItem.get(row.attempt.itemId) ?? [];
      list.push(row.attempt);
      attemptsByItem.set(row.attempt.itemId, list);
    }

    vocabItemsProjected = itemRows.map((slot) => {
      const attempts = attemptsByItem.get(slot.itemId) ?? [];
      const selectedAttempt = slot.selectedAttemptId
        ? attempts.find((a) => a.id === slot.selectedAttemptId)
        : undefined;
      return {
        position: slot.position,
        referenceText: slot.referenceText,
        textKind: slot.textKind as 'word' | 'phrase' | 'sentence',
        status: slot.status as VocabItemStatus,
        selectedSubmissionNo: selectedAttempt
          ? selectedAttempt.submissionNo
          : null,
        attempts: attempts.map((attempt) => {
          const isPending =
            attempt.status === 'pending' || attempt.status === 'processing';
          const speechRow = speechByAttemptId.get(attempt.id);
          return {
            position: slot.position,
            submissionNo: attempt.submissionNo,
            academicAttemptNo: attempt.academicAttemptNo,
            status: attempt.status as VocabAttempt['status'],
            itemScore: attempt.status === 'assessed' ? attempt.itemScore : null,
            meetsThreshold:
              attempt.status === 'assessed' ? attempt.meetsThreshold : null,
            feedback: attempt.feedback,
            metrics:
              speechRow && speechRow.status !== 'technical_failed'
                ? {
                    accuracyScore: speechRow.accuracyScore,
                    fluencyScore: speechRow.fluencyScore,
                    completenessScore: speechRow.completenessScore,
                    prosodyScore: speechRow.prosodyScore,
                    pronunciationScore: speechRow.pronunciationScore,
                    words: extractWordsFromMetricsDetails(
                      speechRow.metricsDetails,
                    ),
                  }
                : null,
            stateRevision: String(header.stateRevision),
            assessedAt: isPending
              ? null
              : (
                  attempt.assessedAt ??
                  attempt.updatedAt ??
                  attempt.submittedAt
                ).toISOString(),
          };
        }),
      };
    });

    speechMetrics = vocabSpeechRows.map((row) => ({
      source: {
        kind: 'vocab_attempt' as const,
        position: row.position,
        submissionNo: row.submissionNo,
        segmentNo: row.segmentNo,
      },
      status: row.status as SpeechEvidenceView['status'],
      metrics:
        row.status === 'technical_failed'
          ? null
          : {
              accuracyScore: row.accuracyScore,
              fluencyScore: row.fluencyScore,
              completenessScore: row.completenessScore,
              prosodyScore: row.prosodyScore,
              pronunciationScore: row.pronunciationScore,
              words: extractWordsFromMetricsDetails(row.metricsDetails),
            },
      locale: row.locale,
      assessedAt: row.assessedAt.toISOString(),
    }));
  }

  const usageRows = await db
    .select({
      capability: aiUsageRecords.capability,
      provider: aiUsageRecords.provider,
      actualModel: aiUsageRecords.actualModel,
    })
    .from(aiUsageRecords)
    .where(eq(aiUsageRecords.sessionId, header.sessionId))
    .orderBy(asc(aiUsageRecords.startedAt));

  const seenCapabilities = new Set<string>();
  const projectedCapabilities: ResultProvenance['capabilities'] = [];
  for (const row of usageRows) {
    const mapped = CAPABILITY_PROJECTION_MAP[row.capability];
    if (!mapped) continue;
    const dedupeKey = `${mapped}|${row.provider}|${row.actualModel ?? ''}`;
    if (seenCapabilities.has(dedupeKey)) continue;
    seenCapabilities.add(dedupeKey);
    projectedCapabilities.push({
      capability: mapped,
      provider: row.provider,
      model: row.actualModel,
    });
  }

  const status = buildSessionStatus({
    slug: header.slug,
    activityType: header.activityType,
    interactionStatus: header.interactionStatus,
    endReason: header.endReason,
    stateRevision: header.stateRevision,
    startedAt: header.startedAt,
    endedAt: header.endedAt,
    createdAt: header.createdAt,
    updatedAt: header.updatedAt,
    assessmentStatus: assessmentRow?.status ?? null,
    feedbackStatus: assessmentRow?.feedbackStatus ?? null,
  });

  const assessment = assessmentRow
    ? {
        status: assessmentRow.status,
        finalScore:
          assessmentRow.status === 'completed'
            ? assessmentRow.finalScore
            : null,
        weightedMean:
          assessmentRow.status === 'completed'
            ? assessmentRow.weightedMean
            : null,
        cefrLevel:
          assessmentRow.status === 'completed' ? assessmentRow.cefrLevel : null,
        feedbackStatus: assessmentRow.feedbackStatus,
        feedback:
          assessmentRow.feedbackStatus === 'completed'
            ? assessmentRow.feedback
            : null,
        feedbackLanguage: assessmentRow.feedbackLanguage,
        assessedAt: assessmentRow.assessedAt
          ? assessmentRow.assessedAt.toISOString()
          : null,
        dimensions: dimensionRows.map((dim) => ({
          criterionKey: dim.criterionKey,
          label: dim.label,
          evidenceStatus: dim.evidenceStatus,
          rating: dim.evidenceStatus === 'rated' ? dim.rating : null,
          weightedScore:
            dim.evidenceStatus === 'rated' ? dim.weightedScore : null,
          feedback: dim.feedback,
        })),
      }
    : null;

  const provenance: ResultProvenance | null =
    assessmentRow && header.rubricLabel && header.rubricVersionNo !== null
      ? {
          rubricLabel: header.rubricLabel,
          rubricVersion: header.rubricVersionNo,
          aiConfigurationVersion: header.aiConfigurationVersionNo,
          capabilities: projectedCapabilities,
        }
      : null;

  const result = resultDetailSchema.parse({
    session: {
      status,
      unitSlug: header.unitSlug,
      scenarioSlug: header.scenarioSlug,
      unitTitle: header.unitTitle,
      scenarioTitle: header.scenarioTitle,
      finalScore:
        assessmentRow?.status === 'completed' ? assessmentRow.finalScore : null,
    },
    versions: {
      unitVersion: header.unitVersion,
      scenarioVersion: header.scenarioVersion,
      configurationVersion: header.configurationVersion,
      aiConfigurationVersionId: header.aiConfigurationVersionId,
      rubricVersionId: header.pinnedRubricVersionId,
    },
    assessment,
    speechMetrics,
    activityQuestions: activityQuestionsProjected,
    vocabItems: vocabItemsProjected,
    provenance,
  });

  return { ok: true, result };
}
