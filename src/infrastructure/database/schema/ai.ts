import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  foreignKey,
  index,
  integer,
  numeric,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';
import {
  appSchema,
  createdAt,
  jsonColumn,
  isHexDigest64,
  isJsonObject,
  isUuidV7,
  nonEmptyText,
  oneOf,
  versionInteger,
  uuidPk,
} from './common';

export const ACTIVITY_TYPES = [
  'conversation',
  'activity',
  'vocab_focus',
] as const;

/** Immutable system-managed rubric version; there is no rubric master table. */
export const rubricVersions = appSchema.table(
  'rubric_versions',
  {
    id: uuidPk(),
    activityType: text('activity_type').notNull(),
    rubricKey: text('rubric_key').notNull(),
    versionNo: integer('version_no').notNull(),
    label: text().notNull(),
    scoreMin: numeric('score_min'),
    scoreMax: numeric('score_max'),
    formulaKey: text('formula_key'),
    formulaParameters: jsonColumn('formula_parameters'),
    sourceReference: text('source_reference'),
    approvalReference: text('approval_reference'),
    approvedAt: timestamp('approved_at', { withTimezone: true, mode: 'date' }),
    schemaVersion: versionInteger(),
    sealedAt: timestamp('sealed_at', { withTimezone: true, mode: 'date' }),
    createdAt: createdAt(),
  },
  (table) => [
    unique('rubric_versions_activity_key_version_key').on(
      table.activityType,
      table.rubricKey,
      table.versionNo,
    ),
    unique('rubric_versions_id_activity_key').on(table.id, table.activityType),
    check('rubric_versions_id_uuidv7_chk', isUuidV7(table.id)),
    check(
      'rubric_versions_activity_type_chk',
      oneOf(table.activityType, ACTIVITY_TYPES),
    ),
    check('rubric_versions_rubric_key_chk', nonEmptyText(table.rubricKey)),
    check('rubric_versions_version_no_chk', sql`${table.versionNo} > 0`),
    check('rubric_versions_label_chk', nonEmptyText(table.label)),
    check(
      'rubric_versions_score_bounds_chk',
      sql`(${table.scoreMin} IS NULL) = (${table.scoreMax} IS NULL)
        AND (${table.scoreMin} IS NULL OR (${table.scoreMin} <= ${table.scoreMax}
          AND ${table.scoreMin}::text NOT IN ('NaN', 'Infinity', '-Infinity')
          AND ${table.scoreMax}::text NOT IN ('NaN', 'Infinity', '-Infinity')))`,
    ),
    check(
      'rubric_versions_formula_params_chk',
      sql`${table.formulaParameters} IS NULL OR jsonb_typeof(${table.formulaParameters}) = 'object'`,
    ),
    check('rubric_versions_schema_chk', sql`${table.schemaVersion} > 0`),
    check(
      'rubric_versions_approval_chk',
      sql`${table.approvedAt} IS NULL OR (${table.approvalReference} IS NOT NULL
        AND ${table.formulaKey} IS NOT NULL AND ${table.scoreMin} IS NOT NULL
        AND ${table.scoreMax} IS NOT NULL AND ${table.sealedAt} IS NOT NULL)`,
    ),
  ],
);

/** Version-owned criterion descriptors and scoring constraints. */
export const rubricCriteria = appSchema.table(
  'rubric_criteria',
  {
    id: uuidPk(),
    rubricVersionId: uuid('rubric_version_id').notNull(),
    criterionKey: text('criterion_key').notNull(),
    label: text().notNull(),
    description: text(),
    position: integer().notNull(),
    required: boolean().notNull(),
    ratingMin: numeric('rating_min'),
    ratingMax: numeric('rating_max'),
    ratingStep: numeric('rating_step'),
    weight: numeric(),
    descriptors: jsonColumn()
      .notNull()
      .default(sql`'{}'::jsonb`),
    schemaVersion: versionInteger(),
    createdAt: createdAt(),
  },
  (table) => [
    unique('rubric_criteria_version_key_key').on(
      table.rubricVersionId,
      table.criterionKey,
    ),
    unique('rubric_criteria_version_position_key').on(
      table.rubricVersionId,
      table.position,
    ),
    unique('rubric_criteria_version_id_key').on(
      table.rubricVersionId,
      table.id,
    ),
    foreignKey({
      name: 'rubric_criteria_rubric_version_fk',
      columns: [table.rubricVersionId],
      foreignColumns: [rubricVersions.id],
    })
      .onDelete('cascade')
      .onUpdate('restrict'),
    check('rubric_criteria_id_uuidv7_chk', isUuidV7(table.id)),
    check(
      'rubric_criteria_criterion_key_chk',
      nonEmptyText(table.criterionKey),
    ),
    check('rubric_criteria_label_chk', nonEmptyText(table.label)),
    check('rubric_criteria_position_chk', sql`${table.position} > 0`),
    check(
      'rubric_criteria_rating_bounds_chk',
      sql`(${table.ratingMin} IS NULL) = (${table.ratingMax} IS NULL)
        AND (${table.ratingMin} IS NULL OR (${table.ratingMin} <= ${table.ratingMax}
          AND ${table.ratingMin}::text NOT IN ('NaN', 'Infinity', '-Infinity')
          AND ${table.ratingMax}::text NOT IN ('NaN', 'Infinity', '-Infinity')))`,
    ),
    check(
      'rubric_criteria_rating_step_chk',
      sql`${table.ratingStep} IS NULL OR (${table.ratingMin} IS NOT NULL
        AND ${table.ratingStep} > 0
        AND ${table.ratingStep}::text NOT IN ('NaN', 'Infinity', '-Infinity'))`,
    ),
    check(
      'rubric_criteria_weight_chk',
      sql`${table.weight} IS NULL OR (${table.weight} >= 0
        AND ${table.weight}::text NOT IN ('NaN', 'Infinity', '-Infinity'))`,
    ),
    check('rubric_criteria_descriptors_chk', isJsonObject(table.descriptors)),
    check('rubric_criteria_schema_chk', sql`${table.schemaVersion} > 0`),
  ],
);

/** Immutable bundle of exact models, prompts and non-secret settings. */
export const aiConfigurationVersions = appSchema.table(
  'ai_configuration_versions',
  {
    id: uuidPk(),
    activityType: text('activity_type').notNull(),
    configurationKey: text('configuration_key').notNull(),
    versionNo: integer('version_no').notNull(),
    rubricVersionId: uuid('rubric_version_id'),
    capabilities: jsonColumn().notNull(),
    configDigest: text('config_digest').notNull(),
    schemaVersion: versionInteger(),
    sourceRevision: text('source_revision'),
    sealedAt: timestamp('sealed_at', { withTimezone: true, mode: 'date' }),
    createdAt: createdAt(),
  },
  (table) => [
    unique('ai_configuration_versions_type_key_version_key').on(
      table.activityType,
      table.configurationKey,
      table.versionNo,
    ),
    unique('ai_configuration_versions_id_activity_key').on(
      table.id,
      table.activityType,
    ),
    index('ai_configuration_versions_rubric_idx').on(table.rubricVersionId),
    foreignKey({
      name: 'ai_configuration_versions_rubric_fk',
      columns: [table.rubricVersionId, table.activityType],
      foreignColumns: [rubricVersions.id, rubricVersions.activityType],
    })
      .onDelete('restrict')
      .onUpdate('restrict'),
    check('ai_configuration_versions_id_uuidv7_chk', isUuidV7(table.id)),
    check(
      'ai_configuration_versions_activity_type_chk',
      oneOf(table.activityType, ACTIVITY_TYPES),
    ),
    check(
      'ai_configuration_versions_configuration_key_chk',
      nonEmptyText(table.configurationKey),
    ),
    check(
      'ai_configuration_versions_version_no_chk',
      sql`${table.versionNo} > 0`,
    ),
    check(
      'ai_configuration_versions_capabilities_chk',
      isJsonObject(table.capabilities),
    ),
    check(
      'ai_configuration_versions_config_digest_chk',
      isHexDigest64(table.configDigest),
    ),
    check(
      'ai_configuration_versions_schema_chk',
      sql`${table.schemaVersion} > 0`,
    ),
  ],
);

export type RubricVersion = typeof rubricVersions.$inferSelect;
export type RubricCriterion = typeof rubricCriteria.$inferSelect;
export type AiConfigurationVersion =
  typeof aiConfigurationVersions.$inferSelect;
