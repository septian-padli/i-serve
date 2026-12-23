import { sql } from 'drizzle-orm';
import {
  bigint,
  check,
  foreignKey,
  index,
  integer,
  numeric,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core';
import {
  appSchema,
  countBigint,
  createdAt,
  jsonColumn,
  isUuidV7,
  oneOf,
  stringLiterals,
  updatedAt,
  uuidPk,
  versionInteger,
} from './common';
import { aiConfigurationVersions, rubricCriteria, rubricVersions } from './ai';
import {
  activityAnswers,
  conversationSessions,
  practiceSessions,
  vocabItemAttempts,
} from './sessions';

export const ASSESSMENT_STATUSES = [
  'pending',
  'processing',
  'completed',
  'withheld',
  'failed',
  'not_applicable',
] as const;

export const FEEDBACK_STATUSES = [
  'pending',
  'processing',
  'completed',
  'failed',
  'not_applicable',
] as const;

const CEFR_LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'] as const;

/** One authoritative final outcome per practice session. */
export const assessmentResults = appSchema.table(
  'assessment_results',
  {
    id: uuidPk(),
    sessionId: uuid('session_id').notNull(),
    rubricVersionId: uuid('rubric_version_id').notNull(),
    aiConfigurationVersionId: uuid('ai_configuration_version_id').notNull(),
    status: text().notNull().default('pending'),
    finalScore: numeric('final_score'),
    weightedMean: numeric('weighted_mean'),
    cefrLevel: text('cefr_level'),
    feedbackStatus: text('feedback_status').notNull().default('pending'),
    feedback: text(),
    feedbackLanguage: text('feedback_language'),
    scoreDetails: jsonColumn('score_details'),
    scoreSchemaVersion: versionInteger('score_schema_version'),
    assessedAt: timestamp('assessed_at', { withTimezone: true, mode: 'date' }),
    feedbackAt: timestamp('feedback_at', { withTimezone: true, mode: 'date' }),
    failureCode: text('failure_code'),
    processingRevision: countBigint('processing_revision').notNull().default(0),
    /**
     * Commit-ordered invalidation token assigned from
     * `app.assessment_statistics_revision_seq` inside the same transaction as
     * the terminal assessment write. Consumers compare it against the
     * sequence value observed by their snapshot.
     */
    statisticsRevision: countBigint('statistics_revision'),
    statisticsRevisionAt: timestamp('statistics_revision_at', {
      withTimezone: true,
      mode: 'date',
    }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    unique('assessment_results_session_key').on(table.sessionId),
    unique('assessment_results_id_rubric_key').on(
      table.id,
      table.rubricVersionId,
    ),
    index('assessment_results_status_updated_idx').on(
      table.status,
      table.updatedAt,
    ),
    index('assessment_results_rubric_idx').on(table.rubricVersionId),
    index('assessment_results_ai_version_idx').on(
      table.aiConfigurationVersionId,
    ),
    index('assessment_results_assessed_idx').on(
      table.assessedAt.desc(),
      table.id,
    ),
    index('assessment_results_statistics_revision_idx').on(
      table.statisticsRevision,
    ),
    foreignKey({
      name: 'assessment_results_session_fk',
      columns: [table.sessionId],
      foreignColumns: [practiceSessions.id],
    })
      .onDelete('cascade')
      .onUpdate('restrict'),
    foreignKey({
      name: 'assessment_results_rubric_fk',
      columns: [table.rubricVersionId],
      foreignColumns: [rubricVersions.id],
    })
      .onDelete('restrict')
      .onUpdate('restrict'),
    foreignKey({
      name: 'assessment_results_ai_version_fk',
      columns: [table.aiConfigurationVersionId],
      foreignColumns: [aiConfigurationVersions.id],
    })
      .onDelete('restrict')
      .onUpdate('restrict'),
    foreignKey({
      name: 'assessment_results_session_ai_version_fk',
      columns: [table.sessionId, table.aiConfigurationVersionId],
      foreignColumns: [
        practiceSessions.id,
        practiceSessions.aiConfigurationVersionId,
      ],
    })
      .onDelete('cascade')
      .onUpdate('restrict'),
    check('assessment_results_id_uuidv7_chk', isUuidV7(table.id)),
    check(
      'assessment_results_status_chk',
      oneOf(table.status, ASSESSMENT_STATUSES),
    ),
    check(
      'assessment_results_feedback_status_chk',
      oneOf(table.feedbackStatus, FEEDBACK_STATUSES),
    ),
    check(
      'assessment_results_score_presence_chk',
      sql`(${table.status} = 'completed') = (${table.finalScore} IS NOT NULL)
        AND (${table.status} = 'completed' OR (${table.finalScore} IS NULL
          AND ${table.weightedMean} IS NULL AND ${table.cefrLevel} IS NULL))`,
    ),
    check(
      'assessment_results_score_chk',
      sql`(${table.finalScore} IS NULL OR (${table.finalScore} >= 0
          AND ${table.finalScore}::text NOT IN ('NaN', 'Infinity', '-Infinity')))
        AND (${table.weightedMean} IS NULL OR (${table.weightedMean} >= 0
          AND ${table.weightedMean}::text NOT IN ('NaN', 'Infinity', '-Infinity')))`,
    ),
    check(
      'assessment_results_cefr_chk',
      sql`(${table.cefrLevel} IS NULL OR ${table.cefrLevel} IN (${stringLiterals(CEFR_LEVELS)}))
        AND ((${table.cefrLevel} IS NULL) = (${table.weightedMean} IS NULL))`,
    ),
    check(
      'assessment_results_terminal_chk',
      sql`(${table.status} IN ('completed', 'withheld', 'failed', 'not_applicable'))
        = (${table.assessedAt} IS NOT NULL)`,
    ),
    check(
      'assessment_results_feedback_chk',
      sql`(${table.feedbackStatus} = 'completed') = (${table.feedback} IS NOT NULL
          AND ${table.feedbackAt} IS NOT NULL)
        AND (${table.feedbackStatus} NOT IN ('failed', 'not_applicable')
          OR ${table.feedbackAt} IS NOT NULL)
        AND (${table.feedbackStatus} NOT IN ('pending', 'processing')
          OR ${table.feedbackAt} IS NULL)
        AND (${table.feedback} IS NULL OR ${table.feedbackStatus} = 'completed')`,
    ),
    check(
      'assessment_results_schema_chk',
      sql`${table.scoreSchemaVersion} > 0 AND ${table.processingRevision} >= 0`,
    ),
    check(
      'assessment_results_details_chk',
      sql`${table.scoreDetails} IS NULL OR jsonb_typeof(${table.scoreDetails}) = 'object'`,
    ),
    check(
      'assessment_results_statistics_revision_chk',
      sql`(${table.statisticsRevision} IS NULL) = (${table.statisticsRevisionAt} IS NULL)
        AND (${table.statisticsRevision} IS NULL OR ${table.statisticsRevision} > 0)
        AND (${table.statisticsRevision} IS NULL OR ${table.assessedAt} IS NOT NULL)`,
    ),
    check(
      'assessment_results_failure_chk',
      sql`${table.failureCode} IS NULL OR (${table.status} = 'failed'
        AND length(btrim(${table.failureCode})) > 0)`,
    ),
  ],
);

export const EVIDENCE_STATUSES = ['rated', 'ne', 'not_applicable'] as const;

/** Relational rubric rating per criterion of one result. */
export const assessmentDimensionResults = appSchema.table(
  'assessment_dimension_results',
  {
    id: uuidPk(),
    resultId: uuid('result_id').notNull(),
    rubricVersionId: uuid('rubric_version_id').notNull(),
    criterionId: uuid('criterion_id').notNull(),
    evidenceStatus: text('evidence_status').notNull(),
    rating: numeric(),
    weightedScore: numeric('weighted_score'),
    feedback: text(),
    evidenceDetails: jsonColumn('evidence_details'),
    schemaVersion: versionInteger(),
    createdAt: createdAt(),
  },
  (table) => [
    unique('assessment_dimension_results_result_criterion_key').on(
      table.resultId,
      table.criterionId,
    ),
    index('assessment_dimension_results_criterion_idx').on(table.criterionId),
    index('assessment_dimension_results_rubric_idx').on(table.rubricVersionId),
    foreignKey({
      name: 'assessment_dimension_results_result_fk',
      columns: [table.resultId],
      foreignColumns: [assessmentResults.id],
    })
      .onDelete('cascade')
      .onUpdate('restrict'),
    foreignKey({
      name: 'assessment_dimension_results_rubric_fk',
      columns: [table.rubricVersionId],
      foreignColumns: [rubricVersions.id],
    })
      .onDelete('restrict')
      .onUpdate('restrict'),
    foreignKey({
      name: 'assessment_dimension_results_criterion_fk',
      columns: [table.criterionId],
      foreignColumns: [rubricCriteria.id],
    })
      .onDelete('restrict')
      .onUpdate('restrict'),
    foreignKey({
      name: 'assessment_dimension_results_result_rubric_fk',
      columns: [table.resultId, table.rubricVersionId],
      foreignColumns: [assessmentResults.id, assessmentResults.rubricVersionId],
    })
      .onDelete('cascade')
      .onUpdate('restrict'),
    foreignKey({
      name: 'assessment_dimension_results_rubric_criterion_fk',
      columns: [table.rubricVersionId, table.criterionId],
      foreignColumns: [rubricCriteria.rubricVersionId, rubricCriteria.id],
    })
      .onDelete('restrict')
      .onUpdate('restrict'),
    check('assessment_dimension_results_id_uuidv7_chk', isUuidV7(table.id)),
    check(
      'assessment_dimension_results_evidence_chk',
      oneOf(table.evidenceStatus, EVIDENCE_STATUSES),
    ),
    check(
      'assessment_dimension_results_rating_chk',
      sql`(${table.evidenceStatus} = 'rated') = (${table.rating} IS NOT NULL)
        AND (${table.evidenceStatus} = 'rated' OR ${table.weightedScore} IS NULL)
        AND (${table.rating} IS NULL OR (${table.rating} >= 0
          AND ${table.rating}::text NOT IN ('NaN', 'Infinity', '-Infinity')))
        AND (${table.weightedScore} IS NULL OR (${table.weightedScore} >= 0
          AND ${table.weightedScore}::text NOT IN ('NaN', 'Infinity', '-Infinity')))`,
    ),
    check(
      'assessment_dimension_results_details_chk',
      sql`${table.evidenceDetails} IS NULL OR jsonb_typeof(${table.evidenceDetails}) = 'object'`,
    ),
    check(
      'assessment_dimension_results_schema_chk',
      sql`${table.schemaVersion} > 0`,
    ),
  ],
);

export const SPEECH_STATUSES = [
  'valid',
  'insufficient',
  'technical_failed',
] as const;

const providerMetricChk = (column: AnyPgColumn) =>
  sql`${column} IS NULL OR (${column} >= 0 AND ${column} <= 100
    AND ${column}::text NOT IN ('NaN', 'Infinity', '-Infinity'))`;

/** Normalized Azure speech evidence with exactly one source reference. */
export const speechAssessments = appSchema.table(
  'speech_assessments',
  {
    id: uuidPk(),
    conversationSessionId: uuid('conversation_session_id'),
    activityAnswerId: uuid('activity_answer_id'),
    vocabAttemptId: uuid('vocab_attempt_id'),
    aiConfigurationVersionId: uuid('ai_configuration_version_id').notNull(),
    segmentNo: integer('segment_no').notNull(),
    requestKey: text('request_key').notNull(),
    status: text().notNull(),
    provider: text().notNull().default('azure'),
    actualModel: text('actual_model'),
    locale: text().notNull(),
    assessmentMode: text('assessment_mode').notNull(),
    accuracyScore: numeric('accuracy_score'),
    fluencyScore: numeric('fluency_score'),
    completenessScore: numeric('completeness_score'),
    prosodyScore: numeric('prosody_score'),
    pronunciationScore: numeric('pronunciation_score'),
    audioDurationMs: bigint('audio_duration_ms', { mode: 'number' }),
    segmentStartMs: bigint('segment_start_ms', { mode: 'number' }),
    segmentEndMs: bigint('segment_end_ms', { mode: 'number' }),
    metricsDetails: jsonColumn('metrics_details'),
    schemaVersion: versionInteger(),
    assessedAt: timestamp('assessed_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
    failureCode: text('failure_code'),
    createdAt: createdAt(),
  },
  (table) => [
    unique('speech_assessments_request_key').on(table.requestKey),
    uniqueIndex('speech_assessments_conversation_valid_key')
      .on(table.conversationSessionId, table.segmentNo)
      .where(
        sql`${table.conversationSessionId} IS NOT NULL AND ${table.status} = 'valid'`,
      ),
    uniqueIndex('speech_assessments_answer_valid_key')
      .on(table.activityAnswerId, table.segmentNo)
      .where(
        sql`${table.activityAnswerId} IS NOT NULL AND ${table.status} = 'valid'`,
      ),
    uniqueIndex('speech_assessments_vocab_valid_key')
      .on(table.vocabAttemptId, table.segmentNo)
      .where(
        sql`${table.vocabAttemptId} IS NOT NULL AND ${table.status} = 'valid'`,
      ),
    index('speech_assessments_conversation_idx').on(
      table.conversationSessionId,
    ),
    index('speech_assessments_answer_idx').on(table.activityAnswerId),
    index('speech_assessments_vocab_idx').on(table.vocabAttemptId),
    index('speech_assessments_ai_version_idx').on(
      table.aiConfigurationVersionId,
    ),
    foreignKey({
      name: 'speech_assessments_conversation_fk',
      columns: [table.conversationSessionId],
      foreignColumns: [conversationSessions.sessionId],
    })
      .onDelete('cascade')
      .onUpdate('restrict'),
    foreignKey({
      name: 'speech_assessments_answer_fk',
      columns: [table.activityAnswerId],
      foreignColumns: [activityAnswers.id],
    })
      .onDelete('cascade')
      .onUpdate('restrict'),
    foreignKey({
      name: 'speech_assessments_vocab_attempt_fk',
      columns: [table.vocabAttemptId],
      foreignColumns: [vocabItemAttempts.id],
    })
      .onDelete('cascade')
      .onUpdate('restrict'),
    foreignKey({
      name: 'speech_assessments_ai_version_fk',
      columns: [table.aiConfigurationVersionId],
      foreignColumns: [aiConfigurationVersions.id],
    })
      .onDelete('restrict')
      .onUpdate('restrict'),
    check('speech_assessments_id_uuidv7_chk', isUuidV7(table.id)),
    check(
      'speech_assessments_source_chk',
      sql`num_nonnulls(${table.conversationSessionId}, ${table.activityAnswerId}, ${table.vocabAttemptId}) = 1`,
    ),
    check('speech_assessments_segment_chk', sql`${table.segmentNo} > 0`),
    check(
      'speech_assessments_status_chk',
      oneOf(table.status, SPEECH_STATUSES),
    ),
    check('speech_assessments_provider_chk', sql`${table.provider} = 'azure'`),
    check(
      'speech_assessments_locale_chk',
      sql`length(btrim(${table.locale})) > 0`,
    ),
    check(
      'speech_assessments_mode_chk',
      sql`length(btrim(${table.assessmentMode})) > 0`,
    ),
    check(
      'speech_assessments_accuracy_chk',
      providerMetricChk(table.accuracyScore),
    ),
    check(
      'speech_assessments_fluency_chk',
      providerMetricChk(table.fluencyScore),
    ),
    check(
      'speech_assessments_completeness_chk',
      providerMetricChk(table.completenessScore),
    ),
    check(
      'speech_assessments_prosody_chk',
      providerMetricChk(table.prosodyScore),
    ),
    check(
      'speech_assessments_pronunciation_chk',
      providerMetricChk(table.pronunciationScore),
    ),
    check(
      'speech_assessments_technical_chk',
      sql`${table.status} <> 'technical_failed' OR (${table.accuracyScore} IS NULL
        AND ${table.fluencyScore} IS NULL AND ${table.completenessScore} IS NULL
        AND ${table.prosodyScore} IS NULL AND ${table.pronunciationScore} IS NULL
        AND ${table.metricsDetails} IS NULL)`,
    ),
    check(
      'speech_assessments_duration_chk',
      sql`(${table.audioDurationMs} IS NULL OR ${table.audioDurationMs} >= 0)
        AND (${table.segmentStartMs} IS NULL OR ${table.segmentStartMs} >= 0)
        AND (${table.segmentEndMs} IS NULL OR ${table.segmentEndMs} >= 0)
        AND ((${table.segmentStartMs} IS NULL) = (${table.segmentEndMs} IS NULL))
        AND (${table.segmentStartMs} IS NULL OR ${table.segmentEndMs} >= ${table.segmentStartMs})`,
    ),
    check(
      'speech_assessments_details_chk',
      sql`${table.metricsDetails} IS NULL OR jsonb_typeof(${table.metricsDetails}) = 'object'`,
    ),
    check('speech_assessments_schema_chk', sql`${table.schemaVersion} > 0`),
    check(
      'speech_assessments_failure_chk',
      sql`${table.failureCode} IS NULL OR (${table.status} <> 'valid'
        AND length(btrim(${table.failureCode})) > 0)`,
    ),
  ],
);

export type AssessmentResult = typeof assessmentResults.$inferSelect;
export type SpeechAssessment = typeof speechAssessments.$inferSelect;
