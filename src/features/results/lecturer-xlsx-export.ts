import { z } from 'zod';
import {
  and,
  asc,
  desc,
  eq,
  inArray,
  sql,
  activityAnswers,
  activityConfigurationVersions,
  activityQuestions,
  activitySessionQuestions,
  aiConfigurationVersions,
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
  userProfiles,
  users,
  vocabItemAttempts,
  vocabReferences,
  vocabSessionItems,
  type DatabaseClient,
} from '../../infrastructure/database/client';
import type { DomainFailure } from '../learning-content/http';
import {
  createExportPseudonymizer,
  type ExportPseudonymizer,
} from './export-pseudonym';
import {
  buildFilterConditions,
  parseResultFilters,
  type ParsedResultFilters,
} from './lecturer-results';
import type { TimeZone } from '@/lib/time-zone';
import {
  LECTURER_XLSX_MAX_SESSIONS,
  expectedLecturerXlsxSheetNames,
  type LecturerXlsxActivityType,
  type LecturerXlsxAppliedFilters,
  type LecturerXlsxAssessmentStatus,
  type LecturerXlsxCefrLevel,
  type LecturerXlsxContext,
  type LecturerXlsxEndReason,
  type LecturerXlsxEvidenceStatus,
  type LecturerXlsxFeedbackStatus,
  type LecturerXlsxInteractionStatus,
  type LecturerXlsxRawDataset,
  type LecturerXlsxRawDimension,
  type LecturerXlsxRawResponse,
  type LecturerXlsxRawSession,
  type LecturerXlsxRawSpeechMetric,
  type LecturerXlsxRelease,
  type LecturerXlsxResponseItemType,
  type LecturerXlsxVocabItemStatus,
  type LecturerXlsxWorkbookRenderer,
} from './lecturer-xlsx-types';

type AppDb = DatabaseClient['db'];
const CHILD_BATCH_SIZE = 200;

const ACTIVITY_TYPES = new Set(['conversation', 'activity', 'vocab_focus']);
const INTERACTION_STATUSES = new Set([
  'created',
  'active',
  'interrupted',
  'finished',
  'failed',
  'cancelled',
]);
const END_REASONS = new Set([
  'manual_finish',
  'objectives_met',
  'inactivity',
  'duration_limit',
  'all_answers',
  'vocab_policy',
  'cancelled',
  'technical_failure',
]);
const ASSESSMENT_STATUSES = new Set([
  'pending',
  'processing',
  'completed',
  'withheld',
  'failed',
  'not_applicable',
]);
const FEEDBACK_STATUSES = new Set([
  'pending',
  'processing',
  'completed',
  'failed',
  'not_applicable',
]);
const CEFR_LEVELS = new Set(['A1', 'A2', 'B1', 'B2', 'C1', 'C2']);
const EVIDENCE_STATUSES = new Set(['rated', 'ne', 'not_applicable']);
const VOCAB_ITEM_STATUSES = new Set([
  'pending',
  'in_progress',
  'passed',
  'exhausted',
  'failed',
  'skipped',
]);
const SPEECH_SOURCE_ORDER: Record<string, number> = {
  conversation: 0,
  activity_answer: 1,
  vocab_attempt: 2,
};

const comprehensionDetailsSchema = z.object({
  comprehension: z.object({
    items: z.array(
      z.object({
        position: z.number(),
        state: z.enum(['correct', 'incorrect']).nullable().catch(null),
      }),
    ),
  }),
});

function readComprehensionStates(
  scoreDetails: unknown,
): Map<number, 'correct' | 'incorrect'> {
  const parsed = comprehensionDetailsSchema.safeParse(scoreDetails);
  const map = new Map<number, 'correct' | 'incorrect'>();
  if (!parsed.success) return map;
  for (const item of parsed.data.comprehension.items) {
    if (item.state) map.set(item.position, item.state);
  }
  return map;
}

function asActivityType(value: string): LecturerXlsxActivityType {
  if (ACTIVITY_TYPES.has(value)) return value as LecturerXlsxActivityType;
  throw new Error('Unsupported stored activity type');
}

function asInteractionStatus(value: string): LecturerXlsxInteractionStatus {
  if (INTERACTION_STATUSES.has(value)) {
    return value as LecturerXlsxInteractionStatus;
  }
  throw new Error('Unsupported stored interaction status');
}

function asEndReason(value: string | null): LecturerXlsxEndReason | null {
  if (value === null) return null;
  return END_REASONS.has(value) ? (value as LecturerXlsxEndReason) : null;
}

function asAssessmentStatus(
  value: string | null,
): LecturerXlsxAssessmentStatus | null {
  if (value === null) return null;
  return ASSESSMENT_STATUSES.has(value)
    ? (value as LecturerXlsxAssessmentStatus)
    : null;
}

function asFeedbackStatus(
  value: string | null,
): LecturerXlsxFeedbackStatus | null {
  if (value === null) return null;
  return FEEDBACK_STATUSES.has(value)
    ? (value as LecturerXlsxFeedbackStatus)
    : null;
}

function asCefrLevel(value: string | null): LecturerXlsxCefrLevel | null {
  if (value === null) return null;
  return CEFR_LEVELS.has(value) ? (value as LecturerXlsxCefrLevel) : null;
}

function asEvidenceStatus(value: string): LecturerXlsxEvidenceStatus {
  if (EVIDENCE_STATUSES.has(value)) {
    return value as LecturerXlsxEvidenceStatus;
  }
  throw new Error('Unsupported stored evidence status');
}

function asVocabItemStatus(value: string): LecturerXlsxVocabItemStatus {
  if (VOCAB_ITEM_STATUSES.has(value)) {
    return value as LecturerXlsxVocabItemStatus;
  }
  throw new Error('Unsupported stored vocab item status');
}

const QUESTION_TYPES = new Set([
  'true_false',
  'short_answer',
  'sentence_completion',
  'case_study',
]);
const TEXT_KINDS = new Set(['word', 'phrase', 'sentence']);

function asQuestionType(
  value: string | null,
): LecturerXlsxResponseItemType | null {
  return value !== null && QUESTION_TYPES.has(value)
    ? (value as LecturerXlsxResponseItemType)
    : null;
}

function asTextKind(value: string): LecturerXlsxResponseItemType | null {
  return TEXT_KINDS.has(value) ? (value as LecturerXlsxResponseItemType) : null;
}

function asFeedbackLanguage(value: string | null): 'en' | 'id' | null {
  return value === 'en' || value === 'id' ? value : null;
}

function iso(value: Date | null): string | null {
  return value ? value.toISOString() : null;
}

function durationSeconds(
  startedAt: Date | null,
  endedAt: Date | null,
): number | null {
  if (!startedAt || !endedAt) return null;
  const diff = endedAt.getTime() - startedAt.getTime();
  if (diff < 0) return null;
  return diff / 1000;
}

function utcStamp(now: Date): string {
  return now
    .toISOString()
    .replace(/\.\d{3}Z$/, 'Z')
    .replace(/[-:]/g, '');
}

function assertNotAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    const error = new Error('Export request aborted');
    error.name = 'AbortError';
    throw error;
  }
}

function isAbortError(error: unknown): boolean {
  return error instanceof Error && error.name === 'AbortError';
}

/**
 * Excludes any subject whose latest consent ledger row is `withdrawn`. The
 * condition is applied to the authoritative session query before any child
 * join, and runs with the synthetic-only QA scope.
 */
function notWithdrawnCondition() {
  return sql`NOT EXISTS (
    SELECT 1
    FROM app.research_consents AS rc
    WHERE rc.subject_profile_id = ${practiceSessions.studentId}
      AND rc.decision = 'withdrawn'
      AND NOT EXISTS (
        SELECT 1
        FROM app.research_consents AS later
        WHERE later.subject_profile_id = rc.subject_profile_id
          AND (
            later.recorded_at > rc.recorded_at
            OR (later.recorded_at = rc.recorded_at AND later.id > rc.id)
          )
      )
  )`;
}

export interface LecturerXlsxExportSuccess {
  ok: true;
  bytes: Uint8Array;
  filename: string;
  sheetNames: string[];
  sessionCount: number;
}

export type LecturerXlsxExportOutcome =
  | LecturerXlsxExportSuccess
  | { ok: false; failure: DomainFailure }
  | { ok: false; aborted: true };

interface ExportParams {
  db: AppDb;
  timeZone: TimeZone;
  release: LecturerXlsxRelease;
  renderer: LecturerXlsxWorkbookRenderer;
  now?: Date;
  signal?: AbortSignal;
}

export interface GenerateLecturerXlsxBulkParams extends ExportParams {
  searchParams: URLSearchParams;
}

export interface GenerateLecturerXlsxDetailParams extends ExportParams {
  sessionSlug: string;
}

interface HeaderRow {
  sessionId: string;
  studentId: string;
  studentName: string | null;
  activityType: string;
  interactionStatus: string;
  endReason: string | null;
  createdAt: Date;
  startedAt: Date | null;
  endedAt: Date | null;
  unitSlug: string;
  unitTitle: string;
  unitVersion: number;
  scenarioSlug: string;
  scenarioTitle: string;
  scenarioVersion: number;
  configurationVersion: number;
  assessmentStatus: string | null;
  finalScore: string | null;
  weightedMean: string | null;
  cefrLevel: string | null;
  feedbackStatus: string | null;
  feedbackLanguage: string | null;
  feedback: string | null;
  assessedAt: Date | null;
  scoreDetails: unknown;
  aiConfigurationVersion: number | null;
  rubricKey: string | null;
  rubricLabel: string | null;
  rubricVersion: number | null;
  formulaKey: string | null;
  scoreMin: string | null;
  scoreMax: string | null;
}

function headerSelection(release: LecturerXlsxRelease) {
  return {
    sessionId: practiceSessions.id,
    studentId: practiceSessions.studentId,
    studentName: release.studentName ? users.name : sql<string | null>`NULL`,
    activityType: practiceSessions.activityType,
    interactionStatus: practiceSessions.interactionStatus,
    endReason: practiceSessions.endReason,
    createdAt: practiceSessions.createdAt,
    startedAt: practiceSessions.startedAt,
    endedAt: practiceSessions.endedAt,
    unitSlug: learningUnits.slug,
    unitTitle: learningUnitVersions.title,
    unitVersion: learningUnitVersions.versionNo,
    scenarioSlug: scenarios.slug,
    scenarioTitle: scenarioVersions.title,
    scenarioVersion: scenarioVersions.versionNo,
    configurationVersion: activityConfigurationVersions.versionNo,
    assessmentStatus: assessmentResults.status,
    finalScore: assessmentResults.finalScore,
    weightedMean: assessmentResults.weightedMean,
    cefrLevel: assessmentResults.cefrLevel,
    feedbackStatus: assessmentResults.feedbackStatus,
    feedbackLanguage: assessmentResults.feedbackLanguage,
    feedback: assessmentResults.feedback,
    assessedAt: assessmentResults.assessedAt,
    scoreDetails: assessmentResults.scoreDetails,
    aiConfigurationVersion: aiConfigurationVersions.versionNo,
    rubricKey: rubricVersions.rubricKey,
    rubricLabel: rubricVersions.label,
    rubricVersion: rubricVersions.versionNo,
    formulaKey: rubricVersions.formulaKey,
    scoreMin: rubricVersions.scoreMin,
    scoreMax: rubricVersions.scoreMax,
  };
}

function buildRawSession(
  row: HeaderRow,
  pseudonymizer: ExportPseudonymizer,
  release: LecturerXlsxRelease,
  counts: {
    questionCount: number;
    acceptedCount: number;
    vocabItemCount: number;
  },
): LecturerXlsxRawSession {
  const assessmentStatus = asAssessmentStatus(row.assessmentStatus);
  const feedbackStatus = asFeedbackStatus(row.feedbackStatus);
  const completed = assessmentStatus === 'completed';
  return {
    sessionRef: pseudonymizer.recordReference(row.sessionId),
    participantRef: pseudonymizer.participantReference(row.studentId),
    studentName: release.studentName ? row.studentName : null,
    activityType: asActivityType(row.activityType),
    unitSlug: row.unitSlug,
    unitTitle: row.unitTitle,
    scenarioSlug: row.scenarioSlug,
    scenarioTitle: row.scenarioTitle,
    createdAt: row.createdAt.toISOString(),
    startedAt: iso(row.startedAt),
    endedAt: iso(row.endedAt),
    assessedAt: iso(row.assessedAt),
    durationSeconds: durationSeconds(row.startedAt, row.endedAt),
    interactionStatus: asInteractionStatus(row.interactionStatus),
    endReason: asEndReason(row.endReason),
    assessmentStatus,
    finalScore: completed ? row.finalScore : null,
    weightedMean: completed ? row.weightedMean : null,
    cefrLevel: completed ? asCefrLevel(row.cefrLevel) : null,
    feedbackStatus,
    feedbackLanguage: asFeedbackLanguage(row.feedbackLanguage),
    feedback:
      feedbackStatus === 'completed' && row.feedback !== null
        ? row.feedback
        : null,
    unitVersion: row.unitVersion,
    scenarioVersion: row.scenarioVersion,
    configurationVersion: row.configurationVersion,
    aiConfigurationVersion: row.aiConfigurationVersion,
    rubricKey: row.rubricKey,
    rubricLabel: row.rubricLabel,
    rubricVersion: row.rubricVersion,
    formulaKey: row.formulaKey,
    scoreMin: row.scoreMin,
    scoreMax: row.scoreMax,
    questionCount: counts.questionCount,
    acceptedCount: counts.acceptedCount,
    vocabItemCount: counts.vocabItemCount,
  };
}

interface MappedDimension extends LecturerXlsxRawDimension {
  position: number;
}

interface MappedResponse extends LecturerXlsxRawResponse {
  orderPosition: number;
  orderSubmission: number;
}

interface MappedSpeech extends LecturerXlsxRawSpeechMetric {
  sourceTypeOrder: number;
  orderPosition: number;
  orderSubmission: number;
  orderAssessedAt: string;
  id: string;
}

async function loadDataset(
  tx: Parameters<Parameters<AppDb['transaction']>[0]>[0],
  headerRows: HeaderRow[],
  pseudonymizer: ExportPseudonymizer,
  release: LecturerXlsxRelease,
  signal?: AbortSignal,
): Promise<LecturerXlsxRawDataset> {
  const byId = new Map<string, HeaderRow>();
  headerRows.forEach((row) => {
    byId.set(row.sessionId, row);
  });
  const refBySession = new Map<
    string,
    { sessionRef: string; participantRef: string }
  >();
  for (const row of headerRows) {
    refBySession.set(row.sessionId, {
      sessionRef: pseudonymizer.recordReference(row.sessionId),
      participantRef: pseudonymizer.participantReference(row.studentId),
    });
  }

  const questionCounts = new Map<string, number>();
  const acceptedCounts = new Map<string, number>();
  const vocabItemCounts = new Map<string, number>();
  const dimensionRows: MappedDimension[] = [];
  const responseRows: MappedResponse[] = [];
  const speechRows: MappedSpeech[] = [];

  const sessionIds = headerRows.map((row) => row.sessionId);
  for (let offset = 0; offset < sessionIds.length; offset += CHILD_BATCH_SIZE) {
    assertNotAborted(signal);
    const batchIds = sessionIds.slice(offset, offset + CHILD_BATCH_SIZE);

    // 1. Stored dimension criteria.
    const dimensionQuery = await tx
      .select({
        sessionId: practiceSessions.id,
        criterionKey: rubricCriteria.criterionKey,
        criterionLabel: rubricCriteria.label,
        position: rubricCriteria.position,
        rating: assessmentDimensionResults.rating,
        weightedScore: assessmentDimensionResults.weightedScore,
        evidenceStatus: assessmentDimensionResults.evidenceStatus,
        feedback: assessmentDimensionResults.feedback,
        historicalWeight: rubricCriteria.weight,
        rubricKey: rubricVersions.rubricKey,
        rubricVersion: rubricVersions.versionNo,
      })
      .from(assessmentDimensionResults)
      .innerJoin(
        assessmentResults,
        eq(assessmentResults.id, assessmentDimensionResults.resultId),
      )
      .innerJoin(
        practiceSessions,
        eq(practiceSessions.id, assessmentResults.sessionId),
      )
      .innerJoin(
        rubricCriteria,
        eq(rubricCriteria.id, assessmentDimensionResults.criterionId),
      )
      .leftJoin(
        rubricVersions,
        eq(rubricVersions.id, assessmentDimensionResults.rubricVersionId),
      )
      .where(inArray(practiceSessions.id, batchIds))
      .orderBy(
        asc(practiceSessions.id),
        asc(rubricCriteria.position),
        asc(rubricCriteria.criterionKey),
      );
    for (const dim of dimensionQuery) {
      const header = byId.get(dim.sessionId);
      const ref = refBySession.get(dim.sessionId);
      if (!header || !ref) continue;
      const evidenceStatus = asEvidenceStatus(dim.evidenceStatus);
      const rated = evidenceStatus === 'rated';
      dimensionRows.push({
        sessionRef: ref.sessionRef,
        participantRef: ref.participantRef,
        activityType: asActivityType(header.activityType),
        unitSlug: header.unitSlug,
        scenarioSlug: header.scenarioSlug,
        criterionKey: dim.criterionKey,
        criterionLabel: dim.criterionLabel,
        rating: rated ? dim.rating : null,
        historicalWeight: dim.historicalWeight,
        weightedScore: rated ? dim.weightedScore : null,
        evidenceStatus,
        feedback: dim.feedback,
        rubricKey: dim.rubricKey,
        rubricVersion: dim.rubricVersion,
        position: dim.position,
      });
    }

    // 2. Catch the Point question slots and submissions.
    const slots = await tx
      .select({
        slotId: activitySessionQuestions.id,
        sessionId: activitySessionQuestions.sessionId,
        position: activitySessionQuestions.position,
        questionText: release.questionText
          ? activityQuestions.questionText
          : sql<string | null>`NULL`,
        questionType: activityQuestions.questionType,
      })
      .from(activitySessionQuestions)
      .innerJoin(
        activityQuestions,
        eq(activityQuestions.id, activitySessionQuestions.questionId),
      )
      .where(inArray(activitySessionQuestions.sessionId, batchIds))
      .orderBy(
        asc(activitySessionQuestions.sessionId),
        asc(activitySessionQuestions.position),
      );
    const answers = await tx
      .select({
        id: activityAnswers.id,
        sessionQuestionId: activityAnswers.sessionQuestionId,
        submissionNo: activityAnswers.submissionNo,
        status: activityAnswers.status,
        answerType: activityAnswers.answerType,
        booleanValue: activityAnswers.booleanValue,
        acceptedAt: activityAnswers.acceptedAt,
        sessionId: activitySessionQuestions.sessionId,
        position: activitySessionQuestions.position,
      })
      .from(activityAnswers)
      .innerJoin(
        activitySessionQuestions,
        eq(activitySessionQuestions.id, activityAnswers.sessionQuestionId),
      )
      .where(inArray(activitySessionQuestions.sessionId, batchIds))
      .orderBy(
        asc(activitySessionQuestions.sessionId),
        asc(activitySessionQuestions.position),
        asc(activityAnswers.submissionNo),
      );
    const answersBySlot = new Map<string, typeof answers>();
    for (const answer of answers) {
      const list = answersBySlot.get(answer.sessionQuestionId) ?? [];
      list.push(answer);
      answersBySlot.set(answer.sessionQuestionId, list);
    }
    const slotsBySession = new Map<string, typeof slots>();
    for (const slot of slots) {
      questionCounts.set(
        slot.sessionId,
        (questionCounts.get(slot.sessionId) ?? 0) + 1,
      );
      const list = slotsBySession.get(slot.sessionId) ?? [];
      list.push(slot);
      slotsBySession.set(slot.sessionId, list);
    }
    for (const [sessionId, sessionSlots] of slotsBySession) {
      const header = byId.get(sessionId);
      const ref = refBySession.get(sessionId);
      if (!header || !ref) continue;
      const comprehension = readComprehensionStates(header.scoreDetails);
      for (const slot of sessionSlots) {
        const submissions = answersBySlot.get(slot.slotId) ?? [];
        if (submissions.length === 0) {
          responseRows.push({
            sessionRef: ref.sessionRef,
            participantRef: ref.participantRef,
            activityType: 'activity',
            position: slot.position,
            responseType: 'catch_the_point',
            itemType: asQuestionType(slot.questionType),
            questionText: release.questionText ? slot.questionText : null,
            referenceText: null,
            submissionNo: null,
            academicAttemptNo: null,
            responseStatus: null,
            booleanValue: null,
            comprehensionResult: null,
            itemScore: null,
            meetsThreshold: null,
            selected: null,
            itemFinalStatus: null,
            feedback: null,
            acceptedAt: null,
            assessedAt: null,
            orderPosition: slot.position,
            orderSubmission: Number.MAX_SAFE_INTEGER,
          });
          continue;
        }
        for (const submission of submissions) {
          if (submission.status === 'accepted') {
            acceptedCounts.set(
              sessionId,
              (acceptedCounts.get(sessionId) ?? 0) + 1,
            );
          }
          const acceptedBoolean =
            submission.status === 'accepted' &&
            submission.answerType === 'boolean';
          responseRows.push({
            sessionRef: ref.sessionRef,
            participantRef: ref.participantRef,
            activityType: 'activity',
            position: slot.position,
            responseType: 'catch_the_point',
            itemType: asQuestionType(slot.questionType),
            questionText: release.questionText ? slot.questionText : null,
            referenceText: null,
            submissionNo: submission.submissionNo,
            academicAttemptNo: null,
            responseStatus: submission.status,
            booleanValue:
              submission.answerType === 'boolean'
                ? submission.booleanValue
                : null,
            comprehensionResult: acceptedBoolean
              ? (comprehension.get(slot.position) ?? null)
              : null,
            itemScore: null,
            meetsThreshold: null,
            selected: null,
            itemFinalStatus: null,
            feedback: null,
            acceptedAt: iso(submission.acceptedAt),
            assessedAt: null,
            orderPosition: slot.position,
            orderSubmission: submission.submissionNo,
          });
        }
      }
    }

    // 3. Language Boost items and attempts.
    const vocabItems = await tx
      .select({
        itemId: vocabSessionItems.id,
        sessionId: vocabSessionItems.sessionId,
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
      .where(inArray(vocabSessionItems.sessionId, batchIds))
      .orderBy(
        asc(vocabSessionItems.sessionId),
        asc(vocabSessionItems.position),
      );
    const attempts = await tx
      .select({
        id: vocabItemAttempts.id,
        itemId: vocabItemAttempts.itemId,
        submissionNo: vocabItemAttempts.submissionNo,
        academicAttemptNo: vocabItemAttempts.academicAttemptNo,
        status: vocabItemAttempts.status,
        itemScore: vocabItemAttempts.itemScore,
        meetsThreshold: vocabItemAttempts.meetsThreshold,
        feedback: vocabItemAttempts.feedback,
        assessedAt: vocabItemAttempts.assessedAt,
        sessionId: vocabSessionItems.sessionId,
        position: vocabSessionItems.position,
      })
      .from(vocabItemAttempts)
      .innerJoin(
        vocabSessionItems,
        eq(vocabSessionItems.id, vocabItemAttempts.itemId),
      )
      .where(inArray(vocabSessionItems.sessionId, batchIds))
      .orderBy(
        asc(vocabSessionItems.sessionId),
        asc(vocabSessionItems.position),
        asc(vocabItemAttempts.submissionNo),
      );
    const attemptsByItem = new Map<string, typeof attempts>();
    for (const attempt of attempts) {
      const list = attemptsByItem.get(attempt.itemId) ?? [];
      list.push(attempt);
      attemptsByItem.set(attempt.itemId, list);
    }
    const itemsBySession = new Map<string, typeof vocabItems>();
    for (const item of vocabItems) {
      vocabItemCounts.set(
        item.sessionId,
        (vocabItemCounts.get(item.sessionId) ?? 0) + 1,
      );
      const list = itemsBySession.get(item.sessionId) ?? [];
      list.push(item);
      itemsBySession.set(item.sessionId, list);
    }
    for (const [sessionId, sessionItems] of itemsBySession) {
      const ref = refBySession.get(sessionId);
      if (!ref) continue;
      for (const item of sessionItems) {
        const itemAttempts = attemptsByItem.get(item.itemId) ?? [];
        const itemFinalStatus = asVocabItemStatus(item.status);
        if (itemAttempts.length === 0) {
          responseRows.push({
            sessionRef: ref.sessionRef,
            participantRef: ref.participantRef,
            activityType: 'vocab_focus',
            position: item.position,
            responseType: 'language_boost',
            itemType: asTextKind(item.textKind),
            questionText: null,
            referenceText: item.referenceText,
            submissionNo: null,
            academicAttemptNo: null,
            responseStatus: null,
            booleanValue: null,
            comprehensionResult: null,
            itemScore: null,
            meetsThreshold: null,
            selected: null,
            itemFinalStatus,
            feedback: null,
            acceptedAt: null,
            assessedAt: null,
            orderPosition: item.position,
            orderSubmission: Number.MAX_SAFE_INTEGER,
          });
          continue;
        }
        for (const attempt of itemAttempts) {
          responseRows.push({
            sessionRef: ref.sessionRef,
            participantRef: ref.participantRef,
            activityType: 'vocab_focus',
            position: item.position,
            responseType: 'language_boost',
            itemType: asTextKind(item.textKind),
            questionText: null,
            referenceText: item.referenceText,
            submissionNo: attempt.submissionNo,
            academicAttemptNo: attempt.academicAttemptNo,
            responseStatus: attempt.status,
            booleanValue: null,
            comprehensionResult: null,
            itemScore: attempt.status === 'assessed' ? attempt.itemScore : null,
            meetsThreshold:
              attempt.status === 'assessed' ? attempt.meetsThreshold : null,
            selected: item.selectedAttemptId === attempt.id,
            itemFinalStatus,
            feedback: attempt.feedback,
            acceptedAt: null,
            assessedAt: iso(attempt.assessedAt),
            orderPosition: item.position,
            orderSubmission: attempt.submissionNo,
          });
        }
      }
    }

    // 4a. Conversation speech measurements (one row per stored measurement).
    const conversationSpeech = await tx
      .select({
        id: speechAssessments.id,
        sessionId: speechAssessments.conversationSessionId,
        segmentNo: speechAssessments.segmentNo,
        status: speechAssessments.status,
        locale: speechAssessments.locale,
        accuracyScore: speechAssessments.accuracyScore,
        fluencyScore: speechAssessments.fluencyScore,
        completenessScore: speechAssessments.completenessScore,
        prosodyScore: speechAssessments.prosodyScore,
        pronunciationScore: speechAssessments.pronunciationScore,
        assessedAt: speechAssessments.assessedAt,
      })
      .from(speechAssessments)
      .where(inArray(speechAssessments.conversationSessionId, batchIds))
      .orderBy(
        asc(speechAssessments.conversationSessionId),
        asc(speechAssessments.segmentNo),
        asc(speechAssessments.id),
      );
    for (const row of conversationSpeech) {
      if (row.sessionId === null) continue;
      const header = byId.get(row.sessionId);
      const ref = refBySession.get(row.sessionId);
      if (!header || !ref) continue;
      speechRows.push({
        sessionRef: ref.sessionRef,
        participantRef: ref.participantRef,
        activityType: asActivityType(header.activityType),
        sourceType: 'conversation',
        position: null,
        submissionNo: null,
        segmentNo: row.segmentNo,
        accuracyScore: row.accuracyScore,
        fluencyScore: row.fluencyScore,
        completenessScore: row.completenessScore,
        prosodyScore: row.prosodyScore,
        pronunciationScore: row.pronunciationScore,
        measurementStatus:
          row.status as LecturerXlsxRawSpeechMetric['measurementStatus'],
        locale: row.locale,
        assessedAt: row.assessedAt.toISOString(),
        sourceTypeOrder: SPEECH_SOURCE_ORDER.conversation ?? 0,
        orderPosition: 0,
        orderSubmission: 0,
        orderAssessedAt: row.assessedAt.toISOString(),
        id: row.id,
      });
    }

    // 4b. Activity answer speech measurements.
    const activitySpeech = await tx
      .select({
        id: speechAssessments.id,
        sessionId: activitySessionQuestions.sessionId,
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
      .where(inArray(activitySessionQuestions.sessionId, batchIds))
      .orderBy(
        asc(activitySessionQuestions.sessionId),
        asc(activitySessionQuestions.position),
        asc(activityAnswers.submissionNo),
        asc(speechAssessments.segmentNo),
        asc(speechAssessments.id),
      );
    for (const row of activitySpeech) {
      const header = byId.get(row.sessionId);
      const ref = refBySession.get(row.sessionId);
      if (!header || !ref) continue;
      speechRows.push({
        sessionRef: ref.sessionRef,
        participantRef: ref.participantRef,
        activityType: asActivityType(header.activityType),
        sourceType: 'activity_answer',
        position: row.position,
        submissionNo: row.submissionNo,
        segmentNo: row.segmentNo,
        accuracyScore: row.accuracyScore,
        fluencyScore: row.fluencyScore,
        completenessScore: row.completenessScore,
        prosodyScore: row.prosodyScore,
        pronunciationScore: row.pronunciationScore,
        measurementStatus:
          row.status as LecturerXlsxRawSpeechMetric['measurementStatus'],
        locale: row.locale,
        assessedAt: row.assessedAt.toISOString(),
        sourceTypeOrder: SPEECH_SOURCE_ORDER.activity_answer ?? 1,
        orderPosition: row.position,
        orderSubmission: row.submissionNo,
        orderAssessedAt: row.assessedAt.toISOString(),
        id: row.id,
      });
    }

    // 4c. Language Boost attempt speech measurements.
    const vocabSpeech = await tx
      .select({
        id: speechAssessments.id,
        sessionId: vocabSessionItems.sessionId,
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
      .where(inArray(vocabSessionItems.sessionId, batchIds))
      .orderBy(
        asc(vocabSessionItems.sessionId),
        asc(vocabSessionItems.position),
        asc(vocabItemAttempts.submissionNo),
        asc(speechAssessments.segmentNo),
        asc(speechAssessments.id),
      );
    for (const row of vocabSpeech) {
      const header = byId.get(row.sessionId);
      const ref = refBySession.get(row.sessionId);
      if (!header || !ref) continue;
      speechRows.push({
        sessionRef: ref.sessionRef,
        participantRef: ref.participantRef,
        activityType: asActivityType(header.activityType),
        sourceType: 'vocab_attempt',
        position: row.position,
        submissionNo: row.submissionNo,
        segmentNo: row.segmentNo,
        accuracyScore: row.accuracyScore,
        fluencyScore: row.fluencyScore,
        completenessScore: row.completenessScore,
        prosodyScore: row.prosodyScore,
        pronunciationScore: row.pronunciationScore,
        measurementStatus:
          row.status as LecturerXlsxRawSpeechMetric['measurementStatus'],
        locale: row.locale,
        assessedAt: row.assessedAt.toISOString(),
        sourceTypeOrder: SPEECH_SOURCE_ORDER.vocab_attempt ?? 2,
        orderPosition: row.position,
        orderSubmission: row.submissionNo,
        orderAssessedAt: row.assessedAt.toISOString(),
        id: row.id,
      });
    }
  }

  const sessions = headerRows.map((row) =>
    buildRawSession(row, pseudonymizer, release, {
      questionCount: questionCounts.get(row.sessionId) ?? 0,
      acceptedCount: acceptedCounts.get(row.sessionId) ?? 0,
      vocabItemCount: vocabItemCounts.get(row.sessionId) ?? 0,
    }),
  );

  // Sort by session order using the internal identity preserved during mapping.
  const sessionOrderByRef = new Map<string, number>();
  headerRows.forEach((row, index) => {
    sessionOrderByRef.set(pseudonymizer.recordReference(row.sessionId), index);
  });
  const sortedDimensions = dimensionRows
    .slice()
    .sort(
      (a, b) =>
        (sessionOrderByRef.get(a.sessionRef) ?? 0) -
          (sessionOrderByRef.get(b.sessionRef) ?? 0) ||
        a.position - b.position ||
        a.criterionKey.localeCompare(b.criterionKey),
    )
    .map(({ position: _position, ...dim }) => dim);
  const sortedResponses = responseRows
    .slice()
    .sort(
      (a, b) =>
        (sessionOrderByRef.get(a.sessionRef) ?? 0) -
          (sessionOrderByRef.get(b.sessionRef) ?? 0) ||
        a.orderPosition - b.orderPosition ||
        a.orderSubmission - b.orderSubmission,
    )
    .map(
      ({
        orderPosition: _position,
        orderSubmission: _submission,
        ...response
      }) => response,
    );
  const sortedSpeech = speechRows
    .slice()
    .sort(
      (a, b) =>
        (sessionOrderByRef.get(a.sessionRef) ?? 0) -
          (sessionOrderByRef.get(b.sessionRef) ?? 0) ||
        a.sourceTypeOrder - b.sourceTypeOrder ||
        a.orderPosition - b.orderPosition ||
        a.orderSubmission - b.orderSubmission ||
        a.segmentNo - b.segmentNo ||
        a.orderAssessedAt.localeCompare(b.orderAssessedAt) ||
        a.id.localeCompare(b.id),
    )
    .map(
      ({
        sourceTypeOrder: _source,
        orderPosition: _position,
        orderSubmission: _submission,
        orderAssessedAt: _assessed,
        id: _id,
        ...speech
      }) => speech,
    );

  return {
    sessions,
    dimensions: sortedDimensions,
    responses: sortedResponses,
    speechMetrics: sortedSpeech,
  };
}

function appliedFilters(
  filters: ParsedResultFilters,
): LecturerXlsxAppliedFilters {
  return {
    unitSlug: filters.unitSlug,
    scenarioSlug: filters.scenarioSlug,
    activityType: filters.activityType,
    from: filters.from ? filters.from.toISOString() : null,
    to: filters.to ? filters.to.toISOString() : null,
    interactionStatus: filters.interactionStatus,
    assessmentStatus: filters.assessmentStatus,
    studentFilterApplied: filters.studentSlug !== null,
    searchApplied: filters.search !== null,
  };
}

function emptyFilters(): LecturerXlsxAppliedFilters {
  return {
    unitSlug: null,
    scenarioSlug: null,
    activityType: null,
    from: null,
    to: null,
    interactionStatus: null,
    assessmentStatus: null,
    studentFilterApplied: false,
    searchApplied: false,
  };
}

async function finishExport(
  params: ExportParams,
  contextBase: Omit<LecturerXlsxContext, 'exportedAt'>,
  dataset: LecturerXlsxRawDataset,
  filenamePrefix: string,
): Promise<LecturerXlsxExportOutcome> {
  assertNotAborted(params.signal);
  const now = params.now ?? new Date();
  const context: LecturerXlsxContext = {
    ...contextBase,
    exportedAt: now.toISOString(),
  };
  let workbook;
  try {
    workbook = params.renderer({ context, dataset });
  } catch {
    assertNotAborted(params.signal);
    return {
      ok: false,
      failure: {
        status: 500,
        code: 'INTERNAL_ERROR',
        detail: 'Workbook generation failed',
      },
    };
  }
  assertNotAborted(params.signal);
  if (!(workbook.bytes instanceof Uint8Array) || workbook.bytes.length === 0) {
    return {
      ok: false,
      failure: {
        status: 500,
        code: 'INTERNAL_ERROR',
        detail: 'Workbook generation failed',
      },
    };
  }
  const detailActivity =
    dataset.sessions.length === 1 ? dataset.sessions[0]!.activityType : null;
  const expected = expectedLecturerXlsxSheetNames(
    context.scope,
    detailActivity,
  );
  if (
    !Array.isArray(workbook.sheetNames) ||
    workbook.sheetNames.length !== expected.length ||
    workbook.sheetNames.some((name, index) => name !== expected[index])
  ) {
    return {
      ok: false,
      failure: {
        status: 500,
        code: 'INTERNAL_ERROR',
        detail: 'Workbook generation failed',
      },
    };
  }
  assertNotAborted(params.signal);
  return {
    ok: true,
    bytes: workbook.bytes,
    filename: `${filenamePrefix}-${utcStamp(now)}.xlsx`,
    sheetNames: workbook.sheetNames,
    sessionCount: dataset.sessions.length,
  };
}

export async function generateLecturerXlsxBulkExport(
  params: GenerateLecturerXlsxBulkParams,
): Promise<LecturerXlsxExportOutcome> {
  try {
    assertNotAborted(params.signal);
    const sanitized = new URLSearchParams(params.searchParams);
    sanitized.delete('page');
    sanitized.delete('pageSize');
    sanitized.delete('sort');
    sanitized.delete('direction');
    const parsed = parseResultFilters(sanitized);
    if (!parsed.ok) return parsed;
    const filterWhere = buildFilterConditions(parsed.filters);
    const pseudonymizer = createExportPseudonymizer();

    let overflow = false;
    let headers: HeaderRow[] = [];
    let dataset: LecturerXlsxRawDataset | null = null;
    try {
      await params.db.transaction(
        async (tx) => {
          assertNotAborted(params.signal);
          const base = tx
            .select(headerSelection(params.release))
            .from(practiceSessions)
            .innerJoin(
              userProfiles,
              eq(userProfiles.id, practiceSessions.studentId),
            )
            .innerJoin(users, eq(users.id, userProfiles.authUserId))
            .innerJoin(
              learningUnitVersions,
              eq(learningUnitVersions.id, practiceSessions.unitVersionId),
            )
            .innerJoin(
              learningUnits,
              eq(learningUnits.id, learningUnitVersions.unitId),
            )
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
            .leftJoin(
              assessmentResults,
              eq(assessmentResults.sessionId, practiceSessions.id),
            )
            .leftJoin(
              aiConfigurationVersions,
              eq(
                aiConfigurationVersions.id,
                practiceSessions.aiConfigurationVersionId,
              ),
            )
            .leftJoin(
              rubricVersions,
              eq(rubricVersions.id, aiConfigurationVersions.rubricVersionId),
            );
          const conditions = [
            eq(practiceSessions.synthetic, true),
            notWithdrawnCondition(),
          ];
          if (filterWhere) conditions.push(filterWhere);
          headers = (await base
            .where(and(...conditions))
            .orderBy(
              desc(practiceSessions.createdAt),
              desc(practiceSessions.id),
            )
            .limit(LECTURER_XLSX_MAX_SESSIONS + 1)) as HeaderRow[];
          if (headers.length > LECTURER_XLSX_MAX_SESSIONS) {
            overflow = true;
            return;
          }
          assertNotAborted(params.signal);
          dataset = await loadDataset(
            tx,
            headers,
            pseudonymizer,
            params.release,
            params.signal,
          );
        },
        { isolationLevel: 'repeatable read' },
      );
    } catch (error) {
      if (isAbortError(error)) return { ok: false, aborted: true };
      throw error;
    }
    if (overflow) {
      return {
        ok: false,
        failure: {
          status: 413,
          code: 'PAYLOAD_TOO_LARGE',
          detail: `Export exceeds the ${LECTURER_XLSX_MAX_SESSIONS}-session limit; narrow filters`,
        },
      };
    }
    assertNotAborted(params.signal);
    const data = dataset as LecturerXlsxRawDataset | null;
    if (!data) {
      return {
        ok: false,
        failure: {
          status: 500,
          code: 'INTERNAL_ERROR',
          detail: 'Workbook generation failed',
        },
      };
    }
    return await finishExport(
      params,
      {
        scope: 'bulk',
        timeZone: params.timeZone,
        release: params.release,
        filters: appliedFilters(parsed.filters),
      },
      data,
      'i-serve-lecturer-export',
    );
  } catch (error) {
    if (isAbortError(error)) return { ok: false, aborted: true };
    return {
      ok: false,
      failure: {
        status: 500,
        code: 'INTERNAL_ERROR',
        detail: 'Workbook generation failed',
      },
    };
  }
}

export async function generateLecturerXlsxDetailExport(
  params: GenerateLecturerXlsxDetailParams,
): Promise<LecturerXlsxExportOutcome> {
  try {
    assertNotAborted(params.signal);
    const pseudonymizer = createExportPseudonymizer();
    let headers: HeaderRow[] = [];
    let dataset: LecturerXlsxRawDataset | null = null;
    try {
      await params.db.transaction(
        async (tx) => {
          assertNotAborted(params.signal);
          const base = tx
            .select(headerSelection(params.release))
            .from(practiceSessions)
            .innerJoin(
              userProfiles,
              eq(userProfiles.id, practiceSessions.studentId),
            )
            .innerJoin(users, eq(users.id, userProfiles.authUserId))
            .innerJoin(
              learningUnitVersions,
              eq(learningUnitVersions.id, practiceSessions.unitVersionId),
            )
            .innerJoin(
              learningUnits,
              eq(learningUnits.id, learningUnitVersions.unitId),
            )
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
            .leftJoin(
              assessmentResults,
              eq(assessmentResults.sessionId, practiceSessions.id),
            )
            .leftJoin(
              aiConfigurationVersions,
              eq(
                aiConfigurationVersions.id,
                practiceSessions.aiConfigurationVersionId,
              ),
            )
            .leftJoin(
              rubricVersions,
              eq(rubricVersions.id, aiConfigurationVersions.rubricVersionId),
            );
          headers = (await base
            .where(
              and(
                eq(practiceSessions.slug, params.sessionSlug),
                eq(practiceSessions.synthetic, true),
                notWithdrawnCondition(),
              ),
            )
            .limit(1)) as HeaderRow[];
          if (headers.length === 0) return;
          dataset = await loadDataset(
            tx,
            headers,
            pseudonymizer,
            params.release,
            params.signal,
          );
        },
        { isolationLevel: 'repeatable read' },
      );
    } catch (error) {
      if (isAbortError(error)) return { ok: false, aborted: true };
      throw error;
    }
    if (headers.length === 0) {
      return {
        ok: false,
        failure: {
          status: 404,
          code: 'RESOURCE_NOT_FOUND',
          detail: 'Practice session was not found',
        },
      };
    }
    assertNotAborted(params.signal);
    const data = dataset as LecturerXlsxRawDataset | null;
    if (!data) {
      return {
        ok: false,
        failure: {
          status: 500,
          code: 'INTERNAL_ERROR',
          detail: 'Workbook generation failed',
        },
      };
    }
    return await finishExport(
      params,
      {
        scope: 'detail',
        timeZone: params.timeZone,
        release: params.release,
        filters: emptyFilters(),
      },
      data,
      'i-serve-session-summary',
    );
  } catch (error) {
    if (isAbortError(error)) return { ok: false, aborted: true };
    return {
      ok: false,
      failure: {
        status: 500,
        code: 'INTERNAL_ERROR',
        detail: 'Workbook generation failed',
      },
    };
  }
}
