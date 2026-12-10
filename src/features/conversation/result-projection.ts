import {
  and,
  asc,
  eq,
  activityConfigurationVersions,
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
} from '../../infrastructure/database/client';
import {
  resultDetailSchema,
  wordMetricSchema,
  type ResultDetail,
  type ResultProvenance,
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

  if (header.activityType !== 'conversation') {
    return {
      ok: false,
      failure: {
        status: 409,
        code: 'INVALID_TRANSITION',
        detail: 'Result endpoint currently supports conversation sessions',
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
    speechMetrics: speechRows.map((row) => ({
      source: {
        kind: 'conversation' as const,
        segmentNo: row.segmentNo,
      },
      status: row.status,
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
    })),
    activityQuestions: [],
    vocabItems: [],
    provenance,
  });

  return { ok: true, result };
}
