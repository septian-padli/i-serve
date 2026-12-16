import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  check,
  foreignKey,
  index,
  integer,
  numeric,
  primaryKey,
  smallint,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import {
  appSchema,
  countBigint,
  createdAt,
  jsonColumn,
  isSessionSlug,
  isUuidV7,
  nonEmptyText,
  oneOf,
  stringLiterals,
  updatedAt,
  uuidPk,
} from './common';
import { userProfiles } from './identity';
import { learningUnitVersions, scenarios, scenarioVersions } from './content';
import {
  activityConfigurationVersions,
  activityQuestions,
  QUESTION_TYPES,
  spokenActivityConfigurations,
  vocabConfigurations,
  vocabReferences,
} from './activity';
import { ACTIVITY_TYPES, aiConfigurationVersions } from './ai';

export const INTERACTION_STATUSES = [
  'created',
  'active',
  'interrupted',
  'finished',
  'failed',
  'cancelled',
] as const;

export const END_REASONS = [
  'manual_finish',
  'objectives_met',
  'inactivity',
  'duration_limit',
  'all_answers',
  'vocab_policy',
  'cancelled',
  'technical_failure',
] as const;

/** Authoritative practice attempt header pinning one exact version closure. */
export const practiceSessions = appSchema.table(
  'practice_sessions',
  {
    id: uuidPk(),
    studentId: uuid('student_id').notNull(),
    slug: text().notNull(),
    unitVersionId: uuid('unit_version_id').notNull(),
    scenarioVersionId: uuid('scenario_version_id').notNull(),
    activityConfigurationVersionId: uuid(
      'activity_configuration_version_id',
    ).notNull(),
    activityType: text('activity_type').notNull(),
    aiConfigurationVersionId: uuid('ai_configuration_version_id').notNull(),
    creationKey: text('creation_key').notNull(),
    interactionStatus: text('interaction_status').notNull().default('created'),
    endReason: text('end_reason'),
    startedAt: timestamp('started_at', { withTimezone: true, mode: 'date' }),
    endedAt: timestamp('ended_at', { withTimezone: true, mode: 'date' }),
    lastActivityAt: timestamp('last_activity_at', {
      withTimezone: true,
      mode: 'date',
    }),
    stateRevision: countBigint('state_revision').notNull().default(0),
    synthetic: boolean().notNull().default(false),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    unique('practice_sessions_slug_key').on(table.slug),
    unique('practice_sessions_student_creation_key').on(
      table.studentId,
      table.creationKey,
    ),
    unique('practice_sessions_id_type_key').on(table.id, table.activityType),
    unique('practice_sessions_id_config_version_key').on(
      table.id,
      table.activityConfigurationVersionId,
    ),
    unique('practice_sessions_id_ai_version_key').on(
      table.id,
      table.aiConfigurationVersionId,
    ),
    index('practice_sessions_student_created_idx').on(
      table.studentId,
      table.createdAt.desc(),
      table.id,
    ),
    index('practice_sessions_created_idx').on(table.createdAt.desc(), table.id),
    index('practice_sessions_type_created_idx').on(
      table.activityType,
      table.createdAt.desc(),
      table.id,
    ),
    index('practice_sessions_unit_version_created_idx').on(
      table.unitVersionId,
      table.createdAt.desc(),
      table.id,
    ),
    index('practice_sessions_scenario_version_created_idx').on(
      table.scenarioVersionId,
      table.createdAt.desc(),
      table.id,
    ),
    index('practice_sessions_config_version_created_idx').on(
      table.activityConfigurationVersionId,
      table.createdAt.desc(),
      table.id,
    ),
    index('practice_sessions_status_updated_idx').on(
      table.interactionStatus,
      table.updatedAt,
    ),
    index('practice_sessions_ai_version_idx').on(
      table.aiConfigurationVersionId,
    ),
    foreignKey({
      name: 'practice_sessions_student_fk',
      columns: [table.studentId],
      foreignColumns: [userProfiles.id],
    })
      .onDelete('restrict')
      .onUpdate('restrict'),
    foreignKey({
      name: 'practice_sessions_unit_version_fk',
      columns: [table.unitVersionId],
      foreignColumns: [learningUnitVersions.id],
    })
      .onDelete('restrict')
      .onUpdate('restrict'),
    foreignKey({
      name: 'practice_sessions_scenario_version_fk',
      columns: [table.scenarioVersionId],
      foreignColumns: [scenarioVersions.id],
    })
      .onDelete('restrict')
      .onUpdate('restrict'),
    foreignKey({
      name: 'practice_sessions_config_type_fk',
      columns: [table.activityConfigurationVersionId, table.activityType],
      foreignColumns: [
        activityConfigurationVersions.id,
        activityConfigurationVersions.activityType,
      ],
    })
      .onDelete('restrict')
      .onUpdate('restrict'),
    foreignKey({
      name: 'practice_sessions_ai_version_fk',
      columns: [table.aiConfigurationVersionId],
      foreignColumns: [aiConfigurationVersions.id],
    })
      .onDelete('restrict')
      .onUpdate('restrict'),
    check('practice_sessions_id_uuidv7_chk', isUuidV7(table.id)),
    check('practice_sessions_slug_chk', isSessionSlug(table.slug)),
    check(
      'practice_sessions_type_chk',
      oneOf(table.activityType, ACTIVITY_TYPES),
    ),
    check(
      'practice_sessions_status_chk',
      oneOf(table.interactionStatus, INTERACTION_STATUSES),
    ),
    check(
      'practice_sessions_end_reason_chk',
      sql`${table.endReason} IS NULL OR ${table.endReason} IN (${stringLiterals(END_REASONS)})`,
    ),
    check('practice_sessions_revision_chk', sql`${table.stateRevision} >= 0`),
    check(
      'practice_sessions_timestamps_chk',
      sql`(${table.startedAt} IS NULL OR ${table.startedAt} >= ${table.createdAt})
        AND (${table.endedAt} IS NULL OR (${table.endedAt} >= ${table.createdAt}
          AND (${table.startedAt} IS NULL OR ${table.endedAt} >= ${table.startedAt})))
        AND (${table.lastActivityAt} IS NULL OR (${table.lastActivityAt} >= ${table.createdAt}
          AND (${table.endedAt} IS NULL OR ${table.lastActivityAt} <= ${table.endedAt})))`,
    ),
    check(
      'practice_sessions_terminal_chk',
      sql`(${table.interactionStatus} IN ('finished', 'failed', 'cancelled'))
        = (${table.endedAt} IS NOT NULL AND ${table.endReason} IS NOT NULL)`,
    ),
    check(
      'practice_sessions_started_chk',
      sql`${table.interactionStatus} NOT IN ('active', 'interrupted', 'finished')
        OR ${table.startedAt} IS NOT NULL`,
    ),
    check(
      'practice_sessions_creation_key_chk',
      nonEmptyText(table.creationKey),
    ),
  ],
);

/** Conversation runtime summary; never a permanent transcript. */
export const conversationSessions = appSchema.table(
  'conversation_sessions',
  {
    sessionId: uuid('session_id').primaryKey(),
    objectiveOutcomes: jsonColumn('objective_outcomes'),
    objectiveSchemaVersion: integer('objective_schema_version')
      .notNull()
      .default(1),
    studentTurnCount: integer('student_turn_count').notNull().default(0),
    interruptionCount: integer('interruption_count').notNull().default(0),
    resumeCount: integer('resume_count').notNull().default(0),
  },
  (table) => [
    foreignKey({
      name: 'conversation_sessions_session_fk',
      columns: [table.sessionId],
      foreignColumns: [practiceSessions.id],
    })
      .onDelete('cascade')
      .onUpdate('restrict'),
    check(
      'conversation_sessions_counts_chk',
      sql`${table.studentTurnCount} >= 0 AND ${table.interruptionCount} >= 0
        AND ${table.resumeCount} >= 0`,
    ),
    check(
      'conversation_sessions_schema_chk',
      sql`${table.objectiveSchemaVersion} > 0`,
    ),
    check(
      'conversation_sessions_outcomes_chk',
      sql`${table.objectiveOutcomes} IS NULL OR jsonb_typeof(${table.objectiveOutcomes}) = 'object'`,
    ),
  ],
);

/** AI Activity subtype binding the exact question-bank version. */
export const activitySessions = appSchema.table(
  'activity_sessions',
  {
    sessionId: uuid('session_id').primaryKey(),
    configurationVersionId: uuid('configuration_version_id').notNull(),
    /**
     * Qualifying AI Conversation that unlocked a categorized Catch the Point
     * attempt. Selected by the backend at creation and never rebound; NULL for
     * legacy banks that predate the prerequisite.
     */
    prerequisiteConversationSessionId: uuid(
      'prerequisite_conversation_session_id',
    ),
    selectionCompletedAt: timestamp('selection_completed_at', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
  },
  (table) => [
    unique('activity_sessions_session_config_key').on(
      table.sessionId,
      table.configurationVersionId,
    ),
    index('activity_sessions_config_idx').on(table.configurationVersionId),
    index('activity_sessions_prerequisite_idx').on(
      table.prerequisiteConversationSessionId,
    ),
    foreignKey({
      name: 'activity_sessions_prerequisite_fk',
      columns: [table.prerequisiteConversationSessionId],
      foreignColumns: [practiceSessions.id],
    })
      .onDelete('restrict')
      .onUpdate('restrict'),
    foreignKey({
      name: 'activity_sessions_session_fk',
      columns: [table.sessionId],
      foreignColumns: [practiceSessions.id],
    })
      .onDelete('cascade')
      .onUpdate('restrict'),
    foreignKey({
      name: 'activity_sessions_config_fk',
      columns: [table.configurationVersionId],
      foreignColumns: [spokenActivityConfigurations.configurationVersionId],
    })
      .onDelete('restrict')
      .onUpdate('restrict'),
    foreignKey({
      name: 'activity_sessions_pinned_config_fk',
      columns: [table.sessionId, table.configurationVersionId],
      foreignColumns: [
        practiceSessions.id,
        practiceSessions.activityConfigurationVersionId,
      ],
    })
      .onDelete('cascade')
      .onUpdate('restrict'),
  ],
);

/** Selected question slots with fixed ordering and exact question version. */
export const activitySessionQuestions = appSchema.table(
  'activity_session_questions',
  {
    id: uuidPk(),
    sessionId: uuid('session_id').notNull(),
    configurationVersionId: uuid('configuration_version_id').notNull(),
    questionId: uuid('question_id').notNull(),
    position: smallint().notNull(),
    playedCount: integer('played_count').notNull().default(0),
    firstPlayedAt: timestamp('first_played_at', {
      withTimezone: true,
      mode: 'date',
    }),
    createdAt: createdAt(),
  },
  (table) => [
    unique('activity_session_questions_session_position_key').on(
      table.sessionId,
      table.position,
    ),
    unique('activity_session_questions_session_question_key').on(
      table.sessionId,
      table.questionId,
    ),
    unique('activity_session_questions_id_session_key').on(
      table.id,
      table.sessionId,
    ),
    index('activity_session_questions_question_idx').on(table.questionId),
    index('activity_session_questions_config_idx').on(
      table.configurationVersionId,
    ),
    foreignKey({
      name: 'activity_session_questions_session_fk',
      columns: [table.sessionId],
      foreignColumns: [activitySessions.sessionId],
    })
      .onDelete('cascade')
      .onUpdate('restrict'),
    foreignKey({
      name: 'activity_session_questions_config_fk',
      columns: [table.configurationVersionId],
      foreignColumns: [spokenActivityConfigurations.configurationVersionId],
    })
      .onDelete('restrict')
      .onUpdate('restrict'),
    foreignKey({
      name: 'activity_session_questions_question_fk',
      columns: [table.questionId],
      foreignColumns: [activityQuestions.id],
    })
      .onDelete('restrict')
      .onUpdate('restrict'),
    foreignKey({
      name: 'activity_session_questions_session_config_fk',
      columns: [table.sessionId, table.configurationVersionId],
      foreignColumns: [
        activitySessions.sessionId,
        activitySessions.configurationVersionId,
      ],
    })
      .onDelete('cascade')
      .onUpdate('restrict'),
    foreignKey({
      name: 'activity_session_questions_config_question_fk',
      columns: [table.configurationVersionId, table.questionId],
      foreignColumns: [
        activityQuestions.configurationVersionId,
        activityQuestions.id,
      ],
    })
      .onDelete('restrict')
      .onUpdate('restrict'),
    check(
      'activity_session_questions_position_chk',
      sql`${table.position} BETWEEN 1 AND 5`,
    ),
    check(
      'activity_session_questions_played_chk',
      sql`${table.playedCount} >= 0`,
    ),
    check(
      'activity_session_questions_first_played_chk',
      sql`${table.firstPlayedAt} IS NULL OR ${table.firstPlayedAt} >= ${table.createdAt}`,
    ),
  ],
);

/**
 * Durable randomization cycle for one Student, logical Scenario and question
 * category. A cycle records which stable `questionKey`s were already assigned
 * so consecutive attempts do not repeat questions until the eligible pool is
 * exhausted. Cycles are scoped by Student and logical Scenario, never shared.
 */
export const activitySelectionCycles = appSchema.table(
  'activity_selection_cycles',
  {
    id: uuidPk(),
    studentId: uuid('student_id').notNull(),
    scenarioId: uuid('scenario_id').notNull(),
    questionType: text('question_type').notNull(),
    cycleNo: integer('cycle_no').notNull().default(1),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    unique('activity_selection_cycles_scope_key').on(
      table.studentId,
      table.scenarioId,
      table.questionType,
      table.cycleNo,
    ),
    index('activity_selection_cycles_lookup_idx').on(
      table.studentId,
      table.scenarioId,
      table.questionType,
    ),
    foreignKey({
      name: 'activity_selection_cycles_student_fk',
      columns: [table.studentId],
      foreignColumns: [userProfiles.id],
    })
      .onDelete('restrict')
      .onUpdate('restrict'),
    foreignKey({
      name: 'activity_selection_cycles_scenario_fk',
      columns: [table.scenarioId],
      foreignColumns: [scenarios.id],
    })
      .onDelete('restrict')
      .onUpdate('restrict'),
    check('activity_selection_cycles_id_uuidv7_chk', isUuidV7(table.id)),
    check(
      'activity_selection_cycles_type_chk',
      oneOf(table.questionType, QUESTION_TYPES),
    ),
    check('activity_selection_cycles_no_chk', sql`${table.cycleNo} > 0`),
  ],
);

/** Questions already assigned inside one durable selection cycle. */
export const activitySelectionCycleQuestions = appSchema.table(
  'activity_selection_cycle_questions',
  {
    cycleId: uuid('cycle_id').notNull(),
    questionKey: uuid('question_key').notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    primaryKey({
      name: 'activity_selection_cycle_questions_pkey',
      columns: [table.cycleId, table.questionKey],
    }),
    foreignKey({
      name: 'activity_selection_cycle_questions_cycle_fk',
      columns: [table.cycleId],
      foreignColumns: [activitySelectionCycles.id],
    })
      .onDelete('cascade')
      .onUpdate('restrict'),
    check(
      'activity_selection_cycle_questions_key_chk',
      isUuidV7(table.questionKey),
    ),
  ],
);

/**
 * Durable randomization cycles for Vocab Focus. History is keyed by the
 * version-independent `reference_key` and scoped to Student + logical Scenario.
 */
export const vocabSelectionCycles = appSchema.table(
  'vocab_selection_cycles',
  {
    id: uuidPk(),
    studentId: uuid('student_id').notNull(),
    scenarioId: uuid('scenario_id').notNull(),
    cycleNo: integer('cycle_no').notNull().default(1),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    unique('vocab_selection_cycles_scope_key').on(
      table.studentId,
      table.scenarioId,
      table.cycleNo,
    ),
    index('vocab_selection_cycles_lookup_idx').on(
      table.studentId,
      table.scenarioId,
    ),
    foreignKey({
      name: 'vocab_selection_cycles_student_fk',
      columns: [table.studentId],
      foreignColumns: [userProfiles.id],
    })
      .onDelete('restrict')
      .onUpdate('restrict'),
    foreignKey({
      name: 'vocab_selection_cycles_scenario_fk',
      columns: [table.scenarioId],
      foreignColumns: [scenarios.id],
    })
      .onDelete('restrict')
      .onUpdate('restrict'),
    check('vocab_selection_cycles_id_uuidv7_chk', isUuidV7(table.id)),
    check('vocab_selection_cycles_no_chk', sql`${table.cycleNo} > 0`),
  ],
);
/** Stable reference keys already assigned inside one Vocab cycle. */
export const vocabSelectionCycleReferences = appSchema.table(
  'vocab_selection_cycle_references',
  {
    cycleId: uuid('cycle_id').notNull(),
    referenceKey: uuid('reference_key').notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    primaryKey({
      name: 'vocab_selection_cycle_references_pkey',
      columns: [table.cycleId, table.referenceKey],
    }),
    foreignKey({
      name: 'vocab_selection_cycle_references_cycle_fk',
      columns: [table.cycleId],
      foreignColumns: [vocabSelectionCycles.id],
    })
      .onDelete('cascade')
      .onUpdate('restrict'),
    check(
      'vocab_selection_cycle_references_key_chk',
      isUuidV7(table.referenceKey),
    ),
  ],
);
export const ANSWER_STATUSES = [
  'pending',
  'accepted',
  'superseded',
  'rejected',
  'technical_failed',
] as const;

/** Answer modalities accepted by an AI Activity slot. */
export const ACTIVITY_ANSWER_TYPES = ['audio', 'boolean'] as const;

export type ActivityAnswerType = (typeof ACTIVITY_ANSWER_TYPES)[number];

/** Answer submissions per selected slot, including approved re-recording. */
export const activityAnswers = appSchema.table(
  'activity_answers',
  {
    id: uuidPk(),
    sessionQuestionId: uuid('session_question_id').notNull(),
    submissionKey: text('submission_key').notNull(),
    submissionNo: integer('submission_no').notNull(),
    status: text().notNull().default('pending'),
    /**
     * `audio` keeps the pre-B04 spoken evidence path; `boolean` stores the
     * True/False choice and never invents audio or pronunciation evidence.
     */
    answerType: text('answer_type').notNull().default('audio'),
    booleanValue: boolean('boolean_value'),
    submittedAt: timestamp('submitted_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
    acceptedAt: timestamp('accepted_at', { withTimezone: true, mode: 'date' }),
    durationMs: bigint('duration_ms', { mode: 'number' }),
    audioSha256: text('audio_sha256'),
    failureCode: text('failure_code'),
    updatedAt: updatedAt(),
  },
  (table) => [
    unique('activity_answers_slot_submission_key').on(
      table.sessionQuestionId,
      table.submissionKey,
    ),
    unique('activity_answers_slot_submission_no').on(
      table.sessionQuestionId,
      table.submissionNo,
    ),
    uniqueIndex('activity_answers_one_accepted_idx')
      .on(table.sessionQuestionId)
      .where(sql`${table.status} = 'accepted'`),
    foreignKey({
      name: 'activity_answers_slot_fk',
      columns: [table.sessionQuestionId],
      foreignColumns: [activitySessionQuestions.id],
    })
      .onDelete('cascade')
      .onUpdate('restrict'),
    check('activity_answers_id_uuidv7_chk', isUuidV7(table.id)),
    check('activity_answers_submission_no_chk', sql`${table.submissionNo} > 0`),
    check('activity_answers_status_chk', oneOf(table.status, ANSWER_STATUSES)),
    check(
      'activity_answers_type_chk',
      oneOf(table.answerType, ACTIVITY_ANSWER_TYPES),
    ),
    check(
      'activity_answers_boolean_chk',
      sql`(${table.answerType} = 'boolean') = (${table.booleanValue} IS NOT NULL)`,
    ),
    check(
      'activity_answers_duration_chk',
      sql`(${table.durationMs} IS NULL OR ${table.durationMs} >= 0)
        AND (${table.answerType} = 'audio' OR ${table.durationMs} IS NULL)`,
    ),
    check(
      'activity_answers_audio_sha_chk',
      sql`(${table.audioSha256} IS NULL OR ${table.audioSha256} ~ '^[0-9a-f]{64}$')
        AND (${table.answerType} = 'audio' OR ${table.audioSha256} IS NULL)`,
    ),
    check(
      'activity_answers_acceptance_chk',
      sql`((${table.status} IN ('accepted', 'superseded')) = (${table.acceptedAt} IS NOT NULL))
        AND (${table.acceptedAt} IS NULL OR ${table.acceptedAt} >= ${table.submittedAt})`,
    ),
    check(
      'activity_answers_failure_chk',
      sql`${table.failureCode} IS NULL
        OR (${table.status} IN ('rejected', 'technical_failed') AND length(btrim(${table.failureCode})) > 0)`,
    ),
    check(
      'activity_answers_submission_key_chk',
      nonEmptyText(table.submissionKey),
    ),
  ],
);

/** Vocab Focus session subtype pinning the reference pool version. */
export const vocabSessions = appSchema.table(
  'vocab_sessions',
  {
    sessionId: uuid('session_id').primaryKey(),
    configurationVersionId: uuid('configuration_version_id').notNull(),
    targetItemCount: integer('target_item_count').notNull(),
  },
  (table) => [
    unique('vocab_sessions_session_config_key').on(
      table.sessionId,
      table.configurationVersionId,
    ),
    index('vocab_sessions_config_idx').on(table.configurationVersionId),
    foreignKey({
      name: 'vocab_sessions_session_fk',
      columns: [table.sessionId],
      foreignColumns: [practiceSessions.id],
    })
      .onDelete('cascade')
      .onUpdate('restrict'),
    foreignKey({
      name: 'vocab_sessions_config_fk',
      columns: [table.configurationVersionId],
      foreignColumns: [vocabConfigurations.configurationVersionId],
    })
      .onDelete('restrict')
      .onUpdate('restrict'),
    foreignKey({
      name: 'vocab_sessions_pinned_config_fk',
      columns: [table.sessionId, table.configurationVersionId],
      foreignColumns: [
        practiceSessions.id,
        practiceSessions.activityConfigurationVersionId,
      ],
    })
      .onDelete('cascade')
      .onUpdate('restrict'),
    check('vocab_sessions_target_count_chk', sql`${table.targetItemCount} > 0`),
  ],
);

export const VOCAB_ITEM_STATUSES = [
  'pending',
  'in_progress',
  'passed',
  'exhausted',
  'failed',
  'skipped',
] as const;

/** Presented reference item slots and effective progression outcome. */
export const vocabSessionItems = appSchema.table(
  'vocab_session_items',
  {
    id: uuidPk(),
    sessionId: uuid('session_id').notNull(),
    configurationVersionId: uuid('configuration_version_id').notNull(),
    referenceId: uuid('reference_id').notNull(),
    position: integer().notNull(),
    status: text().notNull().default('pending'),
    audioPlayedCount: integer('audio_played_count').notNull().default(0),
    selectedAttemptId: uuid('selected_attempt_id'),
    resolvedAt: timestamp('resolved_at', { withTimezone: true, mode: 'date' }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    unique('vocab_session_items_session_position_key').on(
      table.sessionId,
      table.position,
    ),
    unique('vocab_session_items_id_session_key').on(table.id, table.sessionId),
    index('vocab_session_items_reference_idx').on(table.referenceId),
    index('vocab_session_items_config_idx').on(table.configurationVersionId),
    index('vocab_session_items_selected_attempt_idx').on(
      table.selectedAttemptId,
    ),
    foreignKey({
      name: 'vocab_session_items_session_fk',
      columns: [table.sessionId],
      foreignColumns: [vocabSessions.sessionId],
    })
      .onDelete('cascade')
      .onUpdate('restrict'),
    foreignKey({
      name: 'vocab_session_items_config_fk',
      columns: [table.configurationVersionId],
      foreignColumns: [vocabConfigurations.configurationVersionId],
    })
      .onDelete('restrict')
      .onUpdate('restrict'),
    foreignKey({
      name: 'vocab_session_items_reference_fk',
      columns: [table.referenceId],
      foreignColumns: [vocabReferences.id],
    })
      .onDelete('restrict')
      .onUpdate('restrict'),
    foreignKey({
      name: 'vocab_session_items_session_config_fk',
      columns: [table.sessionId, table.configurationVersionId],
      foreignColumns: [
        vocabSessions.sessionId,
        vocabSessions.configurationVersionId,
      ],
    })
      .onDelete('cascade')
      .onUpdate('restrict'),
    foreignKey({
      name: 'vocab_session_items_config_reference_fk',
      columns: [table.configurationVersionId, table.referenceId],
      foreignColumns: [
        vocabReferences.configurationVersionId,
        vocabReferences.id,
      ],
    })
      .onDelete('restrict')
      .onUpdate('restrict'),
    check('vocab_session_items_id_uuidv7_chk', isUuidV7(table.id)),
    check('vocab_session_items_position_chk', sql`${table.position} > 0`),
    check(
      'vocab_session_items_audio_played_chk',
      sql`${table.audioPlayedCount} >= 0`,
    ),
    check(
      'vocab_session_items_status_chk',
      oneOf(table.status, VOCAB_ITEM_STATUSES),
    ),
    check(
      'vocab_session_items_terminal_chk',
      sql`(${table.status} IN ('passed', 'exhausted', 'failed', 'skipped'))
        = (${table.resolvedAt} IS NOT NULL)`,
    ),
    check(
      'vocab_session_items_selected_chk',
      sql`${table.selectedAttemptId} IS NULL
        OR ${table.status} IN ('passed', 'exhausted')`,
    ),
  ],
);

export const VOCAB_ATTEMPT_STATUSES = [
  'pending',
  'processing',
  'assessed',
  'insufficient',
  'technical_failed',
  'rejected',
] as const;

/** Immediate per-item pronunciation evaluation and retry history. */
export const vocabItemAttempts = appSchema.table(
  'vocab_item_attempts',
  {
    id: uuidPk(),
    itemId: uuid('item_id').notNull(),
    submissionKey: text('submission_key').notNull(),
    submissionNo: integer('submission_no').notNull(),
    academicAttemptNo: integer('academic_attempt_no'),
    status: text().notNull().default('pending'),
    itemScore: numeric('item_score'),
    meetsThreshold: boolean('meets_threshold'),
    feedback: text(),
    submittedAt: timestamp('submitted_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
    assessedAt: timestamp('assessed_at', { withTimezone: true, mode: 'date' }),
    durationMs: bigint('duration_ms', { mode: 'number' }),
    audioSha256: text('audio_sha256'),
    failureCode: text('failure_code'),
    updatedAt: updatedAt(),
  },
  (table) => [
    unique('vocab_item_attempts_item_submission_key').on(
      table.itemId,
      table.submissionKey,
    ),
    unique('vocab_item_attempts_item_submission_no').on(
      table.itemId,
      table.submissionNo,
    ),
    unique('vocab_item_attempts_item_id_key').on(table.itemId, table.id),
    uniqueIndex('vocab_item_attempts_item_academic_no_key')
      .on(table.itemId, table.academicAttemptNo)
      .where(sql`${table.academicAttemptNo} IS NOT NULL`),
    foreignKey({
      name: 'vocab_item_attempts_item_fk',
      columns: [table.itemId],
      foreignColumns: [vocabSessionItems.id],
    })
      .onDelete('cascade')
      .onUpdate('restrict'),
    check('vocab_item_attempts_id_uuidv7_chk', isUuidV7(table.id)),
    check(
      'vocab_item_attempts_submission_no_chk',
      sql`${table.submissionNo} > 0`,
    ),
    check(
      'vocab_item_attempts_academic_no_chk',
      sql`${table.academicAttemptNo} IS NULL OR ${table.academicAttemptNo} > 0`,
    ),
    check(
      'vocab_item_attempts_status_chk',
      oneOf(table.status, VOCAB_ATTEMPT_STATUSES),
    ),
    check(
      'vocab_item_attempts_assessed_chk',
      sql`(${table.status} = 'assessed') = (${table.itemScore} IS NOT NULL)
        AND (${table.status} = 'assessed') = (${table.meetsThreshold} IS NOT NULL)
        AND (${table.status} = 'assessed') = (${table.academicAttemptNo} IS NOT NULL)
        AND ((${table.status} IN ('assessed', 'insufficient')) = (${table.assessedAt} IS NOT NULL))`,
    ),
    check(
      'vocab_item_attempts_failure_chk',
      sql`${table.status} NOT IN ('technical_failed', 'rejected') OR ${table.academicAttemptNo} IS NULL`,
    ),
    check(
      'vocab_item_attempts_score_chk',
      sql`${table.itemScore} IS NULL OR (${table.itemScore} >= 0
        AND ${table.itemScore}::text NOT IN ('NaN', 'Infinity', '-Infinity'))`,
    ),
    check(
      'vocab_item_attempts_duration_chk',
      sql`${table.durationMs} IS NULL OR ${table.durationMs} >= 0`,
    ),
    check(
      'vocab_item_attempts_audio_sha_chk',
      sql`${table.audioSha256} IS NULL OR ${table.audioSha256} ~ '^[0-9a-f]{64}$'`,
    ),
    check(
      'vocab_item_attempts_failure_code_chk',
      sql`${table.failureCode} IS NULL
        OR (${table.status} IN ('rejected', 'technical_failed', 'insufficient')
          AND length(btrim(${table.failureCode})) > 0)`,
    ),
    check(
      'vocab_item_attempts_submitted_chk',
      sql`${table.assessedAt} IS NULL OR ${table.assessedAt} >= ${table.submittedAt}`,
    ),
    check(
      'vocab_item_attempts_submission_key_chk',
      nonEmptyText(table.submissionKey),
    ),
  ],
);

export type PracticeSession = typeof practiceSessions.$inferSelect;
export type NewPracticeSession = typeof practiceSessions.$inferInsert;
export type ActivityAnswer = typeof activityAnswers.$inferSelect;
export type VocabSessionItem = typeof vocabSessionItems.$inferSelect;
