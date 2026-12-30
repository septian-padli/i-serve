/**
 * Shared pure contract for Lecturer XLSX export.
 *
 * Owned by A (server + contract). The analytics and workbook renderer in
 * `lecturer-xlsx-workbook.ts` (owned by B) consume these raw projections.
 * No server, database or Next.js imports may appear here.
 */

import type {
  ActivityType,
  AssessmentStatus,
  CefrLevel,
  InteractionStatus,
} from '../../contracts/dto';

export const LECTURER_XLSX_MAX_SESSIONS = 1500;
export const LECTURER_XLSX_MIME =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

export const LECTURER_XLSX_BULK_SHEET_NAMES = [
  '01 Overview',
  '02 Student Summary',
  '03 Sessions',
  '04 Dimensions',
  '05 Responses',
  '06 Speech Metrics',
] as const;

export const LECTURER_XLSX_DETAIL_SUMMARY_SHEET_NAME = '01 Session Summary';

export type LecturerXlsxScope = 'bulk' | 'detail';
export type LecturerXlsxActivityType = ActivityType;
export type LecturerXlsxTimeZone =
  | 'Asia/Jakarta'
  | 'Asia/Makassar'
  | 'Asia/Jayapura';
export type LecturerXlsxEndReason =
  | 'manual_finish'
  | 'objectives_met'
  | 'inactivity'
  | 'duration_limit'
  | 'all_answers'
  | 'vocab_policy'
  | 'cancelled'
  | 'technical_failure';
export type LecturerXlsxInteractionStatus = InteractionStatus;
export type LecturerXlsxAssessmentStatus = AssessmentStatus;
export type LecturerXlsxFeedbackStatus =
  | 'pending'
  | 'processing'
  | 'completed'
  | 'failed'
  | 'not_applicable';
export type LecturerXlsxCefrLevel = CefrLevel;
export type LecturerXlsxEvidenceStatus = 'rated' | 'ne' | 'not_applicable';
export type LecturerXlsxResponseType =
  | 'catch_the_point'
  | 'language_boost';
export type LecturerXlsxResponseItemType =
  | 'true_false'
  | 'short_answer'
  | 'sentence_completion'
  | 'case_study'
  | 'word'
  | 'phrase'
  | 'sentence';
export type LecturerXlsxComprehensionResult = 'correct' | 'incorrect';
export type LecturerXlsxVocabItemStatus =
  | 'pending'
  | 'in_progress'
  | 'passed'
  | 'exhausted'
  | 'failed'
  | 'skipped';
export type LecturerXlsxSpeechSourceType =
  | 'conversation'
  | 'activity_answer'
  | 'vocab_attempt';
export type LecturerXlsxSpeechStatus =
  | 'valid'
  | 'insufficient'
  | 'technical_failed';

export interface LecturerXlsxRelease {
  /** Explicit server-side release permission for student names. */
  studentName: boolean;
  /** Explicit server-side release permission for Catch the Point question text. */
  questionText: boolean;
}

/** Safe filter echo only: never raw search text or student slug. */
export interface LecturerXlsxAppliedFilters {
  unitSlug: string | null;
  scenarioSlug: string | null;
  activityType: LecturerXlsxActivityType | null;
  from: string | null;
  to: string | null;
  interactionStatus: LecturerXlsxInteractionStatus | null;
  assessmentStatus: LecturerXlsxAssessmentStatus | null;
  studentFilterApplied: boolean;
  searchApplied: boolean;
}

export interface LecturerXlsxContext {
  scope: LecturerXlsxScope;
  exportedAt: string;
  timeZone: LecturerXlsxTimeZone;
  release: LecturerXlsxRelease;
  filters: LecturerXlsxAppliedFilters;
}

export interface LecturerXlsxRawSession {
  sessionRef: string;
  participantRef: string;
  /** Null unless the student-name release permission is granted. */
  studentName: string | null;
  activityType: LecturerXlsxActivityType;
  unitSlug: string;
  unitTitle: string;
  scenarioSlug: string;
  scenarioTitle: string;
  createdAt: string;
  startedAt: string | null;
  endedAt: string | null;
  assessedAt: string | null;
  /** (endedAt - startedAt) / 1000 when both exist and are non-negative. */
  durationSeconds: number | null;
  interactionStatus: LecturerXlsxInteractionStatus;
  endReason: LecturerXlsxEndReason | null;
  assessmentStatus: LecturerXlsxAssessmentStatus | null;
  finalScore: string | null;
  weightedMean: string | null;
  cefrLevel: LecturerXlsxCefrLevel | null;
  feedbackStatus: LecturerXlsxFeedbackStatus | null;
  feedbackLanguage: 'en' | 'id' | null;
  feedback: string | null;
  unitVersion: number;
  scenarioVersion: number;
  configurationVersion: number;
  aiConfigurationVersion: number | null;
  rubricKey: string | null;
  rubricLabel: string | null;
  rubricVersion: number | null;
  formulaKey: string | null;
  scoreMin: string | null;
  scoreMax: string | null;
  questionCount: number;
  acceptedCount: number;
  vocabItemCount: number;
}

export interface LecturerXlsxRawDimension {
  sessionRef: string;
  participantRef: string;
  activityType: LecturerXlsxActivityType;
  unitSlug: string;
  scenarioSlug: string;
  criterionKey: string;
  criterionLabel: string;
  rating: string | null;
  historicalWeight: string | null;
  weightedScore: string | null;
  evidenceStatus: LecturerXlsxEvidenceStatus;
  feedback: string | null;
  rubricKey: string | null;
  rubricVersion: number | null;
}

export interface LecturerXlsxRawResponse {
  sessionRef: string;
  participantRef: string;
  activityType: 'activity' | 'vocab_focus';
  position: number;
  responseType: LecturerXlsxResponseType;
  itemType: LecturerXlsxResponseItemType | null;
  questionText: string | null;
  referenceText: string | null;
  submissionNo: number | null;
  academicAttemptNo: number | null;
  responseStatus: string | null;
  booleanValue: boolean | null;
  comprehensionResult: LecturerXlsxComprehensionResult | null;
  itemScore: string | null;
  meetsThreshold: boolean | null;
  selected: boolean | null;
  itemFinalStatus: LecturerXlsxVocabItemStatus | null;
  feedback: string | null;
  acceptedAt: string | null;
  assessedAt: string | null;
}

export interface LecturerXlsxRawSpeechMetric {
  sessionRef: string;
  participantRef: string;
  activityType: LecturerXlsxActivityType;
  sourceType: LecturerXlsxSpeechSourceType;
  position: number | null;
  submissionNo: number | null;
  segmentNo: number;
  accuracyScore: string | null;
  fluencyScore: string | null;
  completenessScore: string | null;
  prosodyScore: string | null;
  pronunciationScore: string | null;
  measurementStatus: LecturerXlsxSpeechStatus;
  locale: string;
  assessedAt: string;
}

export interface LecturerXlsxRawDataset {
  sessions: LecturerXlsxRawSession[];
  dimensions: LecturerXlsxRawDimension[];
  responses: LecturerXlsxRawResponse[];
  speechMetrics: LecturerXlsxRawSpeechMetric[];
}

export interface LecturerXlsxWorkbookInput {
  context: LecturerXlsxContext;
  dataset: LecturerXlsxRawDataset;
}

export interface LecturerXlsxWorkbookOutput {
  bytes: Uint8Array;
  sheetNames: string[];
}

/** Pure renderer signature implemented by B. */
export type LecturerXlsxWorkbookRenderer = (
  input: LecturerXlsxWorkbookInput,
) => LecturerXlsxWorkbookOutput;

/** Expected sheet names for a scope/activity; detail reuses builders in order. */
export function expectedLecturerXlsxSheetNames(
  scope: LecturerXlsxScope,
  activityType: LecturerXlsxActivityType | null,
): string[] {
  if (scope === 'bulk') return [...LECTURER_XLSX_BULK_SHEET_NAMES];
  const sheets = [LECTURER_XLSX_DETAIL_SUMMARY_SHEET_NAME];
  const extra =
    activityType === 'conversation'
      ? ['Dimensions', 'Speech Metrics']
      : activityType === 'activity'
        ? ['Dimensions', 'Responses', 'Speech Metrics']
        : activityType === 'vocab_focus'
          ? ['Responses', 'Speech Metrics']
          : [];
  extra.forEach((name, index) => {
    sheets.push(`${String(index + 2).padStart(2, '0')} ${name}`);
  });
  return sheets;
}
