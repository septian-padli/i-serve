import { sql } from 'drizzle-orm';
import {
  check,
  foreignKey,
  index,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';
import {
  appSchema,
  createdAt,
  isHexDigest64,
  isUuidV7,
  nonEmptyText,
  oneOf,
  uuidPk,
} from './common';
import { activityConfigurationVersions } from './activity';
import { ACTIVITY_TYPES, aiConfigurationVersions, rubricVersions } from './ai';
import { learningUnitVersions, scenarioVersions } from './content';

/**
 * Trusted server-owned synthetic provenance. Only server code may insert rows;
 * no HTTP route writes this table. Sessions are synthetic only when their exact
 * sealed version tuple has a matching row. Display labels and JSONB capabilities
 * are never evidence. Rows are never updated or deleted (immutable registry).
 */
export const syntheticProvenance = appSchema.table(
  'synthetic_provenance',
  {
    id: uuidPk(),
    activityType: text('activity_type').notNull(),
    unitVersionId: uuid('unit_version_id').notNull(),
    scenarioVersionId: uuid('scenario_version_id').notNull(),
    configurationVersionId: uuid('configuration_version_id').notNull(),
    aiConfigurationVersionId: uuid('ai_configuration_version_id').notNull(),
    rubricVersionId: uuid('rubric_version_id').notNull(),
    bundleDigest: text('bundle_digest'),
    registrationSource: text('registration_source').notNull(),
    registeredBy: text('registered_by').notNull(),
    registeredAt: timestamp('registered_at', {
      withTimezone: true,
      mode: 'date',
    })
      .notNull()
      .defaultNow(),
    createdAt: createdAt(),
  },
  (table) => [
    unique('synthetic_provenance_version_tuple_key').on(
      table.activityType,
      table.unitVersionId,
      table.scenarioVersionId,
      table.configurationVersionId,
      table.aiConfigurationVersionId,
      table.rubricVersionId,
    ),
    index('synthetic_provenance_unit_version_idx').on(table.unitVersionId),
    check('synthetic_provenance_id_uuidv7_chk', isUuidV7(table.id)),
    check(
      'synthetic_provenance_activity_type_chk',
      oneOf(table.activityType, ACTIVITY_TYPES),
    ),
    check(
      'synthetic_provenance_unit_uuidv7_chk',
      isUuidV7(table.unitVersionId),
    ),
    check(
      'synthetic_provenance_scenario_uuidv7_chk',
      isUuidV7(table.scenarioVersionId),
    ),
    check(
      'synthetic_provenance_config_uuidv7_chk',
      isUuidV7(table.configurationVersionId),
    ),
    check(
      'synthetic_provenance_ai_config_uuidv7_chk',
      isUuidV7(table.aiConfigurationVersionId),
    ),
    check(
      'synthetic_provenance_rubric_uuidv7_chk',
      isUuidV7(table.rubricVersionId),
    ),
    check(
      'synthetic_provenance_bundle_digest_chk',
      sql`${table.bundleDigest} IS NULL OR ${isHexDigest64(table.bundleDigest)}`,
    ),
    check(
      'synthetic_provenance_registration_source_chk',
      oneOf(table.registrationSource, [
        'trusted_fixture_registration',
        'migration_verified_bundle',
      ]),
    ),
    check(
      'synthetic_provenance_registered_by_chk',
      nonEmptyText(table.registeredBy),
    ),
    foreignKey({
      name: 'synthetic_provenance_unit_fk',
      columns: [table.unitVersionId],
      foreignColumns: [learningUnitVersions.id],
    })
      .onDelete('restrict')
      .onUpdate('restrict'),
    foreignKey({
      name: 'synthetic_provenance_scenario_fk',
      columns: [table.scenarioVersionId],
      foreignColumns: [scenarioVersions.id],
    })
      .onDelete('restrict')
      .onUpdate('restrict'),
    foreignKey({
      name: 'synthetic_provenance_config_fk',
      columns: [table.configurationVersionId, table.activityType],
      foreignColumns: [
        activityConfigurationVersions.id,
        activityConfigurationVersions.activityType,
      ],
    })
      .onDelete('restrict')
      .onUpdate('restrict'),
    foreignKey({
      name: 'synthetic_provenance_ai_config_fk',
      columns: [table.aiConfigurationVersionId, table.activityType],
      foreignColumns: [
        aiConfigurationVersions.id,
        aiConfigurationVersions.activityType,
      ],
    })
      .onDelete('restrict')
      .onUpdate('restrict'),
    foreignKey({
      name: 'synthetic_provenance_rubric_fk',
      columns: [table.rubricVersionId, table.activityType],
      foreignColumns: [rubricVersions.id, rubricVersions.activityType],
    })
      .onDelete('restrict')
      .onUpdate('restrict'),
  ],
);

export type SyntheticProvenance = typeof syntheticProvenance.$inferSelect;
