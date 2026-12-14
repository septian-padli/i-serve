import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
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
} from 'drizzle-orm/pg-core';
import {
  appSchema,
  createdAt,
  jsonColumn,
  isJsonArray,
  isJsonObject,
  isUuidV7,
  nonEmptyText,
  oneOf,
  updatedAt,
  uuidPk,
  uuidV7Default,
  versionInteger,
} from './common';
import { learningAssets, scenarios } from './content';
import { ACTIVITY_TYPES, aiConfigurationVersions } from './ai';

/** Stable identity of an optional activity inside one Scenario. */
export const activityConfigurations = appSchema.table(
  'activity_configurations',
  {
    id: uuidPk(),
    scenarioId: uuid('scenario_id').notNull(),
    activityType: text('activity_type').notNull(),
    enabled: boolean().notNull().default(false),
    publishedVersionId: uuid('published_version_id'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    unique('activity_configurations_scenario_type_key').on(
      table.scenarioId,
      table.activityType,
    ),
    unique('activity_configurations_scenario_id_type_key').on(
      table.scenarioId,
      table.id,
      table.activityType,
    ),
    unique('activity_configurations_id_type_key').on(
      table.id,
      table.activityType,
    ),
    foreignKey({
      name: 'activity_configurations_scenario_fk',
      columns: [table.scenarioId],
      foreignColumns: [scenarios.id],
    })
      .onDelete('restrict')
      .onUpdate('restrict'),
    check('activity_configurations_id_uuidv7_chk', isUuidV7(table.id)),
    check(
      'activity_configurations_activity_type_chk',
      oneOf(table.activityType, ACTIVITY_TYPES),
    ),
    check(
      'activity_configurations_enabled_chk',
      sql`NOT ${table.enabled} OR ${table.publishedVersionId} IS NOT NULL`,
    ),
  ],
);

/** Versioned common settings shared by every activity type. */
export const activityConfigurationVersions = appSchema.table(
  'activity_configuration_versions',
  {
    id: uuidPk(),
    configurationId: uuid('configuration_id').notNull(),
    versionNo: integer('version_no').notNull(),
    sealedAt: timestamp('sealed_at', { withTimezone: true, mode: 'date' }),
    activityType: text('activity_type').notNull(),
    aiConfigurationVersionId: uuid('ai_configuration_version_id'),
    trainingParameters: jsonColumn('training_parameters')
      .notNull()
      .default(sql`'{}'::jsonb`),
    schemaVersion: versionInteger(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    unique('activity_configuration_versions_config_version_key').on(
      table.configurationId,
      table.versionNo,
    ),
    unique('activity_configuration_versions_config_id_key').on(
      table.configurationId,
      table.id,
    ),
    unique('activity_configuration_versions_id_type_key').on(
      table.id,
      table.activityType,
    ),
    uniqueIndex('activity_configuration_versions_one_draft_idx')
      .on(table.configurationId)
      .where(sql`${table.sealedAt} IS NULL`),
    index('activity_configuration_versions_ai_config_idx').on(
      table.aiConfigurationVersionId,
    ),
    foreignKey({
      name: 'activity_configuration_versions_config_fk',
      columns: [table.configurationId, table.activityType],
      foreignColumns: [
        activityConfigurations.id,
        activityConfigurations.activityType,
      ],
    })
      .onDelete('cascade')
      .onUpdate('restrict'),
    foreignKey({
      name: 'activity_configuration_versions_ai_config_fk',
      columns: [table.aiConfigurationVersionId, table.activityType],
      foreignColumns: [
        aiConfigurationVersions.id,
        aiConfigurationVersions.activityType,
      ],
    })
      .onDelete('restrict')
      .onUpdate('restrict'),
    check('activity_configuration_versions_id_uuidv7_chk', isUuidV7(table.id)),
    check(
      'activity_configuration_versions_version_no_chk',
      sql`${table.versionNo} > 0`,
    ),
    check(
      'activity_configuration_versions_activity_type_chk',
      oneOf(table.activityType, ACTIVITY_TYPES),
    ),
    check(
      'activity_configuration_versions_training_params_chk',
      isJsonObject(table.trainingParameters),
    ),
    check(
      'activity_configuration_versions_schema_chk',
      sql`${table.schemaVersion} > 0`,
    ),
  ],
);

/** Conversation subtype: approved simulated guest behavior, never a script. */
export const conversationConfigurations = appSchema.table(
  'conversation_configurations',
  {
    configurationVersionId: uuid('configuration_version_id').primaryKey(),
    initiator: text().notNull(),
    referenceDialogues: jsonColumn('reference_dialogues')
      .notNull()
      .default(sql`'[]'::jsonb`),
    guestProfile: jsonColumn('guest_profile').notNull(),
    studentRole: text('student_role').notNull(),
    meaning: text(),
    rules: jsonColumn()
      .notNull()
      .default(sql`'[]'::jsonb`),
    simulationFacts: jsonColumn('simulation_facts')
      .notNull()
      .default(sql`'{}'::jsonb`),
    simulationEvents: jsonColumn('simulation_events')
      .notNull()
      .default(sql`'[]'::jsonb`),
    adaptivePrompts: jsonColumn('adaptive_prompts')
      .notNull()
      .default(sql`'[]'::jsonb`),
    objectiveRules: jsonColumn('objective_rules')
      .notNull()
      .default(sql`'[]'::jsonb`),
    expectedOutcome: jsonColumn('expected_outcome'),
    inactivityLimitMs: bigint('inactivity_limit_ms', { mode: 'number' }),
    maxDurationMs: bigint('max_duration_ms', { mode: 'number' }),
    schemaVersion: versionInteger(),
  },
  (table) => [
    foreignKey({
      name: 'conversation_configurations_version_fk',
      columns: [table.configurationVersionId],
      foreignColumns: [activityConfigurationVersions.id],
    })
      .onDelete('cascade')
      .onUpdate('restrict'),
    check(
      'conversation_configurations_initiator_chk',
      oneOf(table.initiator, ['student', 'ai']),
    ),
    check(
      'conversation_configurations_role_chk',
      nonEmptyText(table.studentRole),
    ),
    check(
      'conversation_configurations_dialogues_chk',
      isJsonArray(table.referenceDialogues),
    ),
    check(
      'conversation_configurations_guest_chk',
      isJsonObject(table.guestProfile),
    ),
    check('conversation_configurations_rules_chk', isJsonArray(table.rules)),
    check(
      'conversation_configurations_facts_chk',
      isJsonObject(table.simulationFacts),
    ),
    check(
      'conversation_configurations_events_chk',
      isJsonArray(table.simulationEvents),
    ),
    check(
      'conversation_configurations_adaptive_chk',
      isJsonArray(table.adaptivePrompts),
    ),
    check(
      'conversation_configurations_objectives_chk',
      isJsonArray(table.objectiveRules),
    ),
    check(
      'conversation_configurations_outcome_chk',
      sql`${table.expectedOutcome} IS NULL OR jsonb_typeof(${table.expectedOutcome}) = 'object'`,
    ),
    check(
      'conversation_configurations_limits_chk',
      sql`(${table.inactivityLimitMs} IS NULL OR ${table.inactivityLimitMs} > 0)
        AND (${table.maxDurationMs} IS NULL OR ${table.maxDurationMs} > 0)`,
    ),
    check(
      'conversation_configurations_schema_chk',
      sql`${table.schemaVersion} > 0`,
    ),
  ],
);

/** AI Activity subtype. Exactly five distinct eligible questions per session. */
export const spokenActivityConfigurations = appSchema.table(
  'spoken_activity_configurations',
  {
    configurationVersionId: uuid('configuration_version_id').primaryKey(),
    /**
     * Durable question-bank classification. A historical bank stays `legacy`
     * until an author deliberately classifies a question; from then on it is
     * `categorized` and never silently reverts, even when its current question
     * inventory is emptied, deleted or made ineligible.
     */
    questionBankMode: text('question_bank_mode').notNull().default('legacy'),
    replayLimit: integer('replay_limit'),
    showQuestionText: boolean('show_question_text'),
    maxAnswerDurationMs: bigint('max_answer_duration_ms', { mode: 'number' }),
    maxAnswerSubmissions: integer('max_answer_submissions'),
  },
  (table) => [
    foreignKey({
      name: 'spoken_activity_configurations_version_fk',
      columns: [table.configurationVersionId],
      foreignColumns: [activityConfigurationVersions.id],
    })
      .onDelete('cascade')
      .onUpdate('restrict'),
    check(
      'spoken_activity_configurations_replay_chk',
      sql`${table.replayLimit} IS NULL OR ${table.replayLimit} >= 0`,
    ),
    check(
      'spoken_activity_configurations_duration_chk',
      sql`${table.maxAnswerDurationMs} IS NULL OR ${table.maxAnswerDurationMs} > 0`,
    ),
    check(
      'spoken_activity_configurations_submissions_chk',
      sql`${table.maxAnswerSubmissions} IS NULL OR ${table.maxAnswerSubmissions} > 0`,
    ),
    check(
      'spoken_activity_configurations_bank_mode_chk',
      oneOf(table.questionBankMode, ['legacy', 'categorized']),
    ),
  ],
);

/** Vocab Focus subtype; NULL parameters stay unresolved, never invented. */
export const vocabConfigurations = appSchema.table(
  'vocab_configurations',
  {
    configurationVersionId: uuid('configuration_version_id').primaryKey(),
    itemCount: integer('item_count'),
    minimumScore: numeric('minimum_score'),
    maxAcademicAttempts: integer('max_academic_attempts'),
    selectionPolicy: jsonColumn('selection_policy'),
    progressionPolicy: jsonColumn('progression_policy'),
    referenceAudioEnabled: boolean('reference_audio_enabled'),
    referenceAudioReplayLimit: integer('reference_audio_replay_limit'),
    schemaVersion: versionInteger(),
  },
  (table) => [
    foreignKey({
      name: 'vocab_configurations_version_fk',
      columns: [table.configurationVersionId],
      foreignColumns: [activityConfigurationVersions.id],
    })
      .onDelete('cascade')
      .onUpdate('restrict'),
    check(
      'vocab_configurations_item_count_chk',
      sql`${table.itemCount} IS NULL OR ${table.itemCount} > 0`,
    ),
    check(
      'vocab_configurations_min_score_chk',
      sql`${table.minimumScore} IS NULL OR (${table.minimumScore} >= 0
        AND ${table.minimumScore}::text NOT IN ('NaN', 'Infinity', '-Infinity'))`,
    ),
    check(
      'vocab_configurations_attempts_chk',
      sql`${table.maxAcademicAttempts} IS NULL OR ${table.maxAcademicAttempts} > 0`,
    ),
    check(
      'vocab_configurations_policies_chk',
      sql`(${table.selectionPolicy} IS NULL OR jsonb_typeof(${table.selectionPolicy}) = 'object')
        AND (${table.progressionPolicy} IS NULL OR jsonb_typeof(${table.progressionPolicy}) = 'object')`,
    ),
    check(
      'vocab_configurations_replay_chk',
      sql`${table.referenceAudioReplayLimit} IS NULL OR ${table.referenceAudioReplayLimit} >= 0`,
    ),
    check('vocab_configurations_schema_chk', sql`${table.schemaVersion} > 0`),
  ],
);

/**
 * Catch the Point question categories.
 *
 * `null` on a persisted row means "legacy/unclassified": historical banks were
 * authored before B03 and must not be guessed. Maximum points are derived from
 * the category (`case_study` = 2, everything else = 1), never stored twice.
 */
export const QUESTION_TYPES = [
  'true_false',
  'short_answer',
  'sentence_completion',
  'case_study',
] as const;

/** Question rows owned by one immutable Activity configuration version. */
export const activityQuestions = appSchema.table(
  'activity_questions',
  {
    id: uuidPk(),
    configurationVersionId: uuid('configuration_version_id').notNull(),
    questionKey: uuid('question_key').notNull().default(uuidV7Default),
    questionText: text('question_text').notNull(),
    questionType: text('question_type'),
    sourceKey: text('source_key'),
    referenceAnswer: text('reference_answer'),
    expectedPoints: jsonColumn('expected_points')
      .notNull()
      .default(sql`'[]'::jsonb`),
    eligible: boolean().notNull().default(true),
    position: integer().notNull(),
    audioAssetId: uuid('audio_asset_id'),
    createdAt: createdAt(),
  },
  (table) => [
    unique('activity_questions_version_key_key').on(
      table.configurationVersionId,
      table.questionKey,
    ),
    unique('activity_questions_version_position_key').on(
      table.configurationVersionId,
      table.position,
    ),
    unique('activity_questions_version_id_key').on(
      table.configurationVersionId,
      table.id,
    ),
    uniqueIndex('activity_questions_version_source_key_idx')
      .on(table.configurationVersionId, table.sourceKey)
      .where(sql`${table.sourceKey} IS NOT NULL`),
    index('activity_questions_version_eligible_idx').on(
      table.configurationVersionId,
      table.eligible,
    ),
    index('activity_questions_audio_idx').on(table.audioAssetId),
    foreignKey({
      name: 'activity_questions_version_fk',
      columns: [table.configurationVersionId],
      foreignColumns: [spokenActivityConfigurations.configurationVersionId],
    })
      .onDelete('cascade')
      .onUpdate('restrict'),
    foreignKey({
      name: 'activity_questions_audio_fk',
      columns: [table.audioAssetId],
      foreignColumns: [learningAssets.id],
    })
      .onDelete('restrict')
      .onUpdate('restrict'),
    check('activity_questions_id_uuidv7_chk', isUuidV7(table.id)),
    check('activity_questions_key_uuidv7_chk', isUuidV7(table.questionKey)),
    check('activity_questions_position_chk', sql`${table.position} > 0`),
    check('activity_questions_text_chk', nonEmptyText(table.questionText)),
    check('activity_questions_points_chk', isJsonArray(table.expectedPoints)),
    check(
      'activity_questions_type_chk',
      sql`${table.questionType} IS NULL OR ${oneOf(table.questionType, QUESTION_TYPES)}`,
    ),
    check(
      'activity_questions_source_key_chk',
      sql`${table.sourceKey} IS NULL
        OR ${table.sourceKey} ~ '^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$'`,
    ),
  ],
);

/** Version-owned reference words, phrases or sentences. */
export const vocabReferences = appSchema.table(
  'vocab_references',
  {
    id: uuidPk(),
    configurationVersionId: uuid('configuration_version_id').notNull(),
    referenceKey: uuid('reference_key').notNull().default(uuidV7Default),
    referenceText: text('reference_text').notNull(),
    textKind: text('text_kind').notNull(),
    eligible: boolean().notNull().default(true),
    position: integer().notNull(),
    audioAssetId: uuid('audio_asset_id'),
    createdAt: createdAt(),
  },
  (table) => [
    unique('vocab_references_version_key_key').on(
      table.configurationVersionId,
      table.referenceKey,
    ),
    unique('vocab_references_version_position_key').on(
      table.configurationVersionId,
      table.position,
    ),
    unique('vocab_references_version_id_key').on(
      table.configurationVersionId,
      table.id,
    ),
    index('vocab_references_version_eligible_idx').on(
      table.configurationVersionId,
      table.eligible,
    ),
    index('vocab_references_audio_idx').on(table.audioAssetId),
    foreignKey({
      name: 'vocab_references_version_fk',
      columns: [table.configurationVersionId],
      foreignColumns: [vocabConfigurations.configurationVersionId],
    })
      .onDelete('cascade')
      .onUpdate('restrict'),
    foreignKey({
      name: 'vocab_references_audio_fk',
      columns: [table.audioAssetId],
      foreignColumns: [learningAssets.id],
    })
      .onDelete('restrict')
      .onUpdate('restrict'),
    check('vocab_references_id_uuidv7_chk', isUuidV7(table.id)),
    check('vocab_references_key_uuidv7_chk', isUuidV7(table.referenceKey)),
    check('vocab_references_text_chk', nonEmptyText(table.referenceText)),
    check(
      'vocab_references_kind_chk',
      oneOf(table.textKind, ['word', 'phrase', 'sentence']),
    ),
    check('vocab_references_position_chk', sql`${table.position} > 0`),
  ],
);

export type ActivityConfiguration = typeof activityConfigurations.$inferSelect;
export type ActivityConfigurationVersion =
  typeof activityConfigurationVersions.$inferSelect;
export type ActivityQuestion = typeof activityQuestions.$inferSelect;
export type VocabReference = typeof vocabReferences.$inferSelect;
