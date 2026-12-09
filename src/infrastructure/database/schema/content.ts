import { sql } from 'drizzle-orm';
import {
  bigint,
  check,
  foreignKey,
  index,
  integer,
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
  isPublicSlug,
  nonEmptyText,
  oneOf,
  updatedAt,
  uuidPk,
  versionInteger,
} from './common';
import { userProfiles } from './identity';
import { aiConfigurationVersions } from './ai';

/**
 * Stable Unit identity. The publication pointer (`published_version_id`) is
 * enforced by a raw-SQL cyclic foreign key in the guards migration because it
 * points back to learning_unit_versions.unit_id and cannot be declared inline.
 */
export const learningUnits = appSchema.table(
  'learning_units',
  {
    id: uuidPk(),
    slug: text().notNull(),
    publishedVersionId: uuid('published_version_id'),
    slugLockedAt: timestamp('slug_locked_at', {
      withTimezone: true,
      mode: 'date',
    }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    unique('learning_units_slug_key').on(table.slug),
    check('learning_units_id_uuidv7_chk', sql`app.uuid_v7_valid(${table.id})`),
    check('learning_units_slug_chk', isPublicSlug(table.slug)),
    check(
      'learning_units_published_lock_chk',
      sql`${table.publishedVersionId} IS NULL OR ${table.slugLockedAt} IS NOT NULL`,
    ),
  ],
);

export const learningUnitVersions = appSchema.table(
  'learning_unit_versions',
  {
    id: uuidPk(),
    unitId: uuid('unit_id').notNull(),
    versionNo: integer('version_no').notNull(),
    sealedAt: timestamp('sealed_at', { withTimezone: true, mode: 'date' }),
    title: text().notNull(),
    summary: text(),
    objectives: jsonColumn()
      .notNull()
      .default(sql`'[]'::jsonb`),
    materials: jsonColumn().notNull(),
    schemaVersion: versionInteger(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    unique('learning_unit_versions_unit_version_key').on(
      table.unitId,
      table.versionNo,
    ),
    unique('learning_unit_versions_unit_id_key').on(table.unitId, table.id),
    uniqueIndex('learning_unit_versions_one_draft_idx')
      .on(table.unitId)
      .where(sql`${table.sealedAt} IS NULL`),
    foreignKey({
      name: 'learning_unit_versions_unit_id_fk',
      columns: [table.unitId],
      foreignColumns: [learningUnits.id],
    })
      .onDelete('cascade')
      .onUpdate('restrict'),
    check(
      'learning_unit_versions_id_uuidv7_chk',
      sql`app.uuid_v7_valid(${table.id})`,
    ),
    check('learning_unit_versions_version_no_chk', sql`${table.versionNo} > 0`),
    check('learning_unit_versions_title_chk', nonEmptyText(table.title)),
    check(
      'learning_unit_versions_objectives_chk',
      isJsonArray(table.objectives),
    ),
    check(
      'learning_unit_versions_materials_chk',
      isJsonObject(table.materials),
    ),
    check('learning_unit_versions_schema_chk', sql`${table.schemaVersion} > 0`),
  ],
);

/** Stable scenario identity scoped to its parent Unit. */
export const scenarios = appSchema.table(
  'scenarios',
  {
    id: uuidPk(),
    unitId: uuid('unit_id').notNull(),
    slug: text().notNull(),
    publishedVersionId: uuid('published_version_id'),
    slugLockedAt: timestamp('slug_locked_at', {
      withTimezone: true,
      mode: 'date',
    }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    unique('scenarios_unit_slug_key').on(table.unitId, table.slug),
    unique('scenarios_unit_id_key').on(table.unitId, table.id),
    index('scenarios_unit_published_idx').on(
      table.unitId,
      table.publishedVersionId,
    ),
    foreignKey({
      name: 'scenarios_unit_id_fk',
      columns: [table.unitId],
      foreignColumns: [learningUnits.id],
    })
      .onDelete('restrict')
      .onUpdate('restrict'),
    check('scenarios_id_uuidv7_chk', sql`app.uuid_v7_valid(${table.id})`),
    check('scenarios_slug_chk', isPublicSlug(table.slug)),
    check(
      'scenarios_published_lock_chk',
      sql`${table.publishedVersionId} IS NULL OR ${table.slugLockedAt} IS NOT NULL`,
    ),
  ],
);

export const scenarioVersions = appSchema.table(
  'scenario_versions',
  {
    id: uuidPk(),
    scenarioId: uuid('scenario_id').notNull(),
    versionNo: integer('version_no').notNull(),
    sealedAt: timestamp('sealed_at', { withTimezone: true, mode: 'date' }),
    title: text().notNull(),
    summary: text(),
    objectives: jsonColumn()
      .notNull()
      .default(sql`'[]'::jsonb`),
    context: jsonColumn().notNull(),
    materials: jsonColumn(),
    schemaVersion: versionInteger(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    unique('scenario_versions_scenario_version_key').on(
      table.scenarioId,
      table.versionNo,
    ),
    unique('scenario_versions_scenario_id_key').on(table.scenarioId, table.id),
    uniqueIndex('scenario_versions_one_draft_idx')
      .on(table.scenarioId)
      .where(sql`${table.sealedAt} IS NULL`),
    foreignKey({
      name: 'scenario_versions_scenario_id_fk',
      columns: [table.scenarioId],
      foreignColumns: [scenarios.id],
    })
      .onDelete('cascade')
      .onUpdate('restrict'),
    check(
      'scenario_versions_id_uuidv7_chk',
      sql`app.uuid_v7_valid(${table.id})`,
    ),
    check('scenario_versions_version_no_chk', sql`${table.versionNo} > 0`),
    check('scenario_versions_title_chk', nonEmptyText(table.title)),
    check('scenario_versions_objectives_chk', isJsonArray(table.objectives)),
    check('scenario_versions_context_chk', isJsonObject(table.context)),
    check(
      'scenario_versions_materials_chk',
      sql`${table.materials} IS NULL OR jsonb_typeof(${table.materials}) = 'object'`,
    ),
    check('scenario_versions_schema_chk', sql`${table.schemaVersion} > 0`),
  ],
);

/** Persistent reviewed R2 asset metadata; never student recording storage. */
export const learningAssets = appSchema.table(
  'learning_assets',
  {
    id: uuidPk(),
    objectKey: text('object_key').notNull(),
    kind: text().notNull(),
    contentType: text('content_type').notNull(),
    byteSize: bigint('byte_size', { mode: 'number' }),
    sha256: text(),
    state: text().notNull(),
    verifiedAt: timestamp('verified_at', { withTimezone: true, mode: 'date' }),
    sourceDigest: text('source_digest'),
    aiConfigurationVersionId: uuid('ai_configuration_version_id'),
    generationMetadata: jsonColumn('generation_metadata'),
    reviewedAt: timestamp('reviewed_at', { withTimezone: true, mode: 'date' }),
    reviewedBy: uuid('reviewed_by'),
    createdBy: uuid('created_by'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    unique('learning_assets_object_key_key').on(table.objectKey),
    index('learning_assets_state_created_idx').on(table.state, table.createdAt),
    index('learning_assets_ai_config_idx').on(table.aiConfigurationVersionId),
    index('learning_assets_reviewed_by_idx').on(table.reviewedBy),
    index('learning_assets_created_by_idx').on(table.createdBy),
    foreignKey({
      name: 'learning_assets_ai_config_fk',
      columns: [table.aiConfigurationVersionId],
      foreignColumns: [aiConfigurationVersions.id],
    })
      .onDelete('restrict')
      .onUpdate('restrict'),
    foreignKey({
      name: 'learning_assets_reviewed_by_fk',
      columns: [table.reviewedBy],
      foreignColumns: [userProfiles.id],
    })
      .onDelete('restrict')
      .onUpdate('restrict'),
    foreignKey({
      name: 'learning_assets_created_by_fk',
      columns: [table.createdBy],
      foreignColumns: [userProfiles.id],
    })
      .onDelete('restrict')
      .onUpdate('restrict'),
    check('learning_assets_id_uuidv7_chk', sql`app.uuid_v7_valid(${table.id})`),
    check(
      'learning_assets_kind_chk',
      oneOf(table.kind, [
        'image',
        'activity_question_audio',
        'vocab_example_audio',
        'other_material',
      ]),
    ),
    check(
      'learning_assets_state_chk',
      oneOf(table.state, ['pending', 'ready', 'failed', 'deleting']),
    ),
    check(
      'learning_assets_bytes_chk',
      sql`${table.byteSize} IS NULL OR ${table.byteSize} > 0`,
    ),
    check(
      'learning_assets_sha_chk',
      sql`${table.sha256} IS NULL OR ${table.sha256} ~ '^[0-9a-f]{64}$'`,
    ),
    check(
      'learning_assets_source_digest_chk',
      sql`${table.sourceDigest} IS NULL OR ${table.sourceDigest} ~ '^[0-9a-f]{64}$'`,
    ),
    check(
      'learning_assets_ready_chk',
      sql`${table.state} <> 'ready' OR (${table.verifiedAt} IS NOT NULL
        AND ${table.byteSize} IS NOT NULL AND ${table.sha256} IS NOT NULL)`,
    ),
    check(
      'learning_assets_audio_provenance_chk',
      sql`NOT (${table.kind} IN ('activity_question_audio', 'vocab_example_audio') AND ${table.state} = 'ready')
        OR (${table.sourceDigest} IS NOT NULL
          AND ${table.aiConfigurationVersionId} IS NOT NULL
          AND ${table.generationMetadata} IS NOT NULL)`,
    ),
    check(
      'learning_assets_review_pair_chk',
      sql`(${table.reviewedAt} IS NULL) = (${table.reviewedBy} IS NULL)`,
    ),
    check(
      'learning_assets_reviewed_state_chk',
      sql`${table.reviewedAt} IS NULL OR ${table.state} IN ('ready', 'deleting')`,
    ),
    check(
      'learning_assets_generation_metadata_chk',
      sql`${table.generationMetadata} IS NULL OR jsonb_typeof(${table.generationMetadata}) = 'object'`,
    ),
    check(
      'learning_assets_content_type_chk',
      sql`length(btrim(${table.contentType})) > 0`,
    ),
  ],
);

/** Enforceable rich-text references from content versions to R2 assets. */
export const learningAssetLinks = appSchema.table(
  'learning_asset_links',
  {
    id: uuidPk(),
    assetId: uuid('asset_id').notNull(),
    unitVersionId: uuid('unit_version_id'),
    scenarioVersionId: uuid('scenario_version_id'),
    createdAt: createdAt(),
  },
  (table) => [
    uniqueIndex('learning_asset_links_unit_asset_key')
      .on(table.unitVersionId, table.assetId)
      .where(sql`${table.unitVersionId} IS NOT NULL`),
    uniqueIndex('learning_asset_links_scenario_asset_key')
      .on(table.scenarioVersionId, table.assetId)
      .where(sql`${table.scenarioVersionId} IS NOT NULL`),
    index('learning_asset_links_asset_idx').on(table.assetId),
    index('learning_asset_links_unit_version_idx').on(table.unitVersionId),
    index('learning_asset_links_scenario_version_idx').on(
      table.scenarioVersionId,
    ),
    foreignKey({
      name: 'learning_asset_links_asset_id_fk',
      columns: [table.assetId],
      foreignColumns: [learningAssets.id],
    })
      .onDelete('restrict')
      .onUpdate('restrict'),
    foreignKey({
      name: 'learning_asset_links_unit_version_fk',
      columns: [table.unitVersionId],
      foreignColumns: [learningUnitVersions.id],
    })
      .onDelete('cascade')
      .onUpdate('restrict'),
    foreignKey({
      name: 'learning_asset_links_scenario_version_fk',
      columns: [table.scenarioVersionId],
      foreignColumns: [scenarioVersions.id],
    })
      .onDelete('cascade')
      .onUpdate('restrict'),
    check(
      'learning_asset_links_id_uuidv7_chk',
      sql`app.uuid_v7_valid(${table.id})`,
    ),
    check(
      'learning_asset_links_single_owner_chk',
      sql`num_nonnulls(${table.unitVersionId}, ${table.scenarioVersionId}) = 1`,
    ),
  ],
);

export type LearningUnit = typeof learningUnits.$inferSelect;
export type LearningUnitVersion = typeof learningUnitVersions.$inferSelect;
export type Scenario = typeof scenarios.$inferSelect;
export type ScenarioVersion = typeof scenarioVersions.$inferSelect;
export type LearningAsset = typeof learningAssets.$inferSelect;
