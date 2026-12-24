import { sql } from 'drizzle-orm';
import {
  check,
  foreignKey,
  index,
  text,
  timestamp,
  unique,
  uuid,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core';
import {
  appSchema,
  countBigint,
  jsonColumn,
  isJsonArray,
  isJsonObject,
  isUuidV7,
  oneOf,
  uuidPk,
  versionInteger,
} from './common';
import { userProfiles } from './identity';
import { learningUnits, scenarios } from './content';
import { ACTIVITY_TYPES } from './ai';

const statisticsColumns = () => ({
  definitionVersion: text('definition_version').notNull(),
  sourceSessionCount: countBigint('source_session_count').notNull().default(0),
  scoredSessionCount: countBigint('scored_session_count').notNull().default(0),
  statusCounts: jsonColumn('status_counts')
    .notNull()
    .default(sql`'{}'::jsonb`),
  activityBreakdown: jsonColumn('activity_breakdown')
    .notNull()
    .default(sql`'{}'::jsonb`),
  scoreSeries: jsonColumn('score_series')
    .notNull()
    .default(sql`'[]'::jsonb`),
  metricDetails: jsonColumn('metric_details')
    .notNull()
    .default(sql`'{}'::jsonb`),
  schemaVersion: versionInteger(),
  calculatedAt: timestamp('calculated_at', { withTimezone: true, mode: 'date' })
    .notNull()
    .defaultNow(),
  /**
   * Highest `app.assessment_statistics_revision_seq` value visible to the
   * statistics query snapshot that computed this row. Used for freshness
   * instead of wall-clock timestamp ordering.
   */
  appliedRevision: countBigint('applied_revision').notNull().default(0),
});

type StatisticsColumnRefs = {
  definitionVersion: AnyPgColumn;
  sourceSessionCount: AnyPgColumn;
  scoredSessionCount: AnyPgColumn;
  statusCounts: AnyPgColumn;
  activityBreakdown: AnyPgColumn;
  scoreSeries: AnyPgColumn;
  metricDetails: AnyPgColumn;
  schemaVersion: AnyPgColumn;
  appliedRevision: AnyPgColumn;
};

const statisticsChecks = (table: StatisticsColumnRefs) => [
  check(
    'stats_definition_version_chk',
    sql`length(btrim(${table.definitionVersion})) > 0`,
  ),
  check(
    'stats_counts_chk',
    sql`${table.sourceSessionCount} >= 0 AND ${table.scoredSessionCount} >= 0
      AND ${table.scoredSessionCount} <= ${table.sourceSessionCount}`,
  ),
  check('stats_status_counts_chk', isJsonObject(table.statusCounts)),
  check('stats_activity_breakdown_chk', isJsonObject(table.activityBreakdown)),
  check('stats_score_series_chk', isJsonArray(table.scoreSeries)),
  check('stats_metric_details_chk', isJsonObject(table.metricDetails)),
  check('stats_schema_chk', sql`${table.schemaVersion} > 0`),
  check('stats_applied_revision_chk', sql`${table.appliedRevision} >= 0`),
];

/** Personal overall statistics; no combined academic score across activities. */
export const studentStatistics = appSchema.table(
  'student_statistics',
  {
    id: uuidPk(),
    studentId: uuid('student_id').notNull(),
    ...statisticsColumns(),
  },
  (table) => [
    unique('student_statistics_student_key').on(table.studentId),
    foreignKey({
      name: 'student_statistics_student_fk',
      columns: [table.studentId],
      foreignColumns: [userProfiles.id],
    })
      .onDelete('cascade')
      .onUpdate('restrict'),
    check('student_statistics_id_uuidv7_chk', isUuidV7(table.id)),
    ...statisticsChecks(table),
  ],
);

export const studentUnitStatistics = appSchema.table(
  'student_unit_statistics',
  {
    id: uuidPk(),
    studentId: uuid('student_id').notNull(),
    unitId: uuid('unit_id').notNull(),
    ...statisticsColumns(),
  },
  (table) => [
    unique('student_unit_statistics_student_unit_key').on(
      table.studentId,
      table.unitId,
    ),
    index('student_unit_statistics_unit_student_idx').on(
      table.unitId,
      table.studentId,
    ),
    foreignKey({
      name: 'student_unit_statistics_student_fk',
      columns: [table.studentId],
      foreignColumns: [userProfiles.id],
    })
      .onDelete('cascade')
      .onUpdate('restrict'),
    foreignKey({
      name: 'student_unit_statistics_unit_fk',
      columns: [table.unitId],
      foreignColumns: [learningUnits.id],
    })
      .onDelete('cascade')
      .onUpdate('restrict'),
    check('student_unit_statistics_id_uuidv7_chk', isUuidV7(table.id)),
    ...statisticsChecks(table),
  ],
);

export const studentActivityStatistics = appSchema.table(
  'student_activity_statistics',
  {
    id: uuidPk(),
    studentId: uuid('student_id').notNull(),
    activityType: text('activity_type').notNull(),
    ...statisticsColumns(),
  },
  (table) => [
    unique('student_activity_statistics_student_type_key').on(
      table.studentId,
      table.activityType,
    ),
    index('student_activity_statistics_type_student_idx').on(
      table.activityType,
      table.studentId,
    ),
    foreignKey({
      name: 'student_activity_statistics_student_fk',
      columns: [table.studentId],
      foreignColumns: [userProfiles.id],
    })
      .onDelete('cascade')
      .onUpdate('restrict'),
    check('student_activity_statistics_id_uuidv7_chk', isUuidV7(table.id)),
    check(
      'student_activity_statistics_type_chk',
      oneOf(table.activityType, ACTIVITY_TYPES),
    ),
    ...statisticsChecks(table),
  ],
);

export const unitStatistics = appSchema.table(
  'unit_statistics',
  {
    id: uuidPk(),
    unitId: uuid('unit_id').notNull(),
    ...statisticsColumns(),
  },
  (table) => [
    unique('unit_statistics_unit_key').on(table.unitId),
    foreignKey({
      name: 'unit_statistics_unit_fk',
      columns: [table.unitId],
      foreignColumns: [learningUnits.id],
    })
      .onDelete('cascade')
      .onUpdate('restrict'),
    check('unit_statistics_id_uuidv7_chk', isUuidV7(table.id)),
    ...statisticsChecks(table),
  ],
);

export const scenarioStatistics = appSchema.table(
  'scenario_statistics',
  {
    id: uuidPk(),
    scenarioId: uuid('scenario_id').notNull(),
    ...statisticsColumns(),
  },
  (table) => [
    unique('scenario_statistics_scenario_key').on(table.scenarioId),
    foreignKey({
      name: 'scenario_statistics_scenario_fk',
      columns: [table.scenarioId],
      foreignColumns: [scenarios.id],
    })
      .onDelete('cascade')
      .onUpdate('restrict'),
    check('scenario_statistics_id_uuidv7_chk', isUuidV7(table.id)),
    ...statisticsChecks(table),
  ],
);

export const activityStatistics = appSchema.table(
  'activity_statistics',
  {
    id: uuidPk(),
    activityType: text('activity_type').notNull(),
    ...statisticsColumns(),
  },
  (table) => [
    unique('activity_statistics_type_key').on(table.activityType),
    check('activity_statistics_id_uuidv7_chk', isUuidV7(table.id)),
    check(
      'activity_statistics_type_chk',
      oneOf(table.activityType, ACTIVITY_TYPES),
    ),
    ...statisticsChecks(table),
  ],
);

export type StudentStatistics = typeof studentStatistics.$inferSelect;
