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
  uuid,
} from 'drizzle-orm/pg-core';
import {
  appSchema,
  createdAt,
  jsonColumn,
  isUuidV7,
  nonEmptyText,
  oneOf,
  updatedAt,
  uuidPk,
  versionInteger,
} from './common';
import { userProfiles } from './identity';
import { learningAssets } from './content';
import { aiConfigurationVersions } from './ai';
import {
  activityAnswers,
  practiceSessions,
  vocabItemAttempts,
} from './sessions';

export const AI_CAPABILITIES = [
  'live',
  'evaluator',
  'speech_assessment',
  'tts',
  'vocab_feedback',
] as const;

/** Operational usage and provenance per AI provider request; not a ledger. */
export const aiUsageRecords = appSchema.table(
  'ai_usage_records',
  {
    id: uuidPk(),
    sessionId: uuid('session_id'),
    assetId: uuid('asset_id'),
    aiConfigurationVersionId: uuid('ai_configuration_version_id').notNull(),
    operationKey: text('operation_key').notNull(),
    capability: text().notNull(),
    provider: text().notNull(),
    actualModel: text('actual_model'),
    providerRequestId: text('provider_request_id'),
    status: text().notNull().default('started'),
    startedAt: timestamp('started_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
    endedAt: timestamp('ended_at', { withTimezone: true, mode: 'date' }),
    usageMetrics: jsonColumn('usage_metrics'),
    estimatedCost: numeric('estimated_cost'),
    currency: text(),
    pricingReference: text('pricing_reference'),
    schemaVersion: versionInteger(),
    failureCode: text('failure_code'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    unique('ai_usage_records_operation_key').on(table.operationKey),
    index('ai_usage_records_provider_started_idx').on(
      table.provider,
      table.startedAt.desc(),
    ),
    index('ai_usage_records_session_started_idx').on(
      table.sessionId,
      table.startedAt,
    ),
    index('ai_usage_records_asset_idx').on(table.assetId),
    index('ai_usage_records_ai_version_idx').on(table.aiConfigurationVersionId),
    index('ai_usage_records_status_started_idx').on(
      table.status,
      table.startedAt,
    ),
    foreignKey({
      name: 'ai_usage_records_session_fk',
      columns: [table.sessionId],
      foreignColumns: [practiceSessions.id],
    })
      .onDelete('restrict')
      .onUpdate('restrict'),
    foreignKey({
      name: 'ai_usage_records_asset_fk',
      columns: [table.assetId],
      foreignColumns: [learningAssets.id],
    })
      .onDelete('set null')
      .onUpdate('restrict'),
    foreignKey({
      name: 'ai_usage_records_ai_version_fk',
      columns: [table.aiConfigurationVersionId],
      foreignColumns: [aiConfigurationVersions.id],
    })
      .onDelete('restrict')
      .onUpdate('restrict'),
    check('ai_usage_records_id_uuidv7_chk', isUuidV7(table.id)),
    check(
      'ai_usage_records_capability_chk',
      oneOf(table.capability, AI_CAPABILITIES),
    ),
    check(
      'ai_usage_records_provider_chk',
      oneOf(table.provider, [
        'google',
        'azure',
        'mock-google',
        'mock-azure',
        'mock-tts',
      ]),
    ),
    check(
      'ai_usage_records_status_chk',
      oneOf(table.status, ['started', 'succeeded', 'failed', 'uncertain']),
    ),
    check(
      'ai_usage_records_source_chk',
      sql`num_nonnulls(${table.sessionId}, ${table.assetId}) <= 1`,
    ),
    check(
      'ai_usage_records_terminal_chk',
      sql`(${table.status} = 'started') = (${table.endedAt} IS NULL)
        AND (${table.endedAt} IS NULL OR ${table.endedAt} >= ${table.startedAt})`,
    ),
    check(
      'ai_usage_records_cost_chk',
      sql`${table.estimatedCost} IS NULL OR (${table.estimatedCost} >= 0
        AND ${table.estimatedCost}::text NOT IN ('NaN', 'Infinity', '-Infinity'))`,
    ),
    check(
      'ai_usage_records_cost_basis_chk',
      sql`(${table.estimatedCost} IS NULL) = (${table.currency} IS NULL)
        AND (${table.estimatedCost} IS NULL) = (${table.pricingReference} IS NULL)
        AND (${table.currency} IS NULL OR ${table.currency} ~ '^[A-Z]{3}$')`,
    ),
    check(
      'ai_usage_records_metrics_chk',
      sql`${table.usageMetrics} IS NULL OR jsonb_typeof(${table.usageMetrics}) = 'object'`,
    ),
    check('ai_usage_records_schema_chk', sql`${table.schemaVersion} > 0`),
    check(
      'ai_usage_records_operation_key_chk',
      nonEmptyText(table.operationKey),
    ),
    check(
      'ai_usage_records_failure_chk',
      sql`${table.failureCode} IS NULL OR (${table.status} IN ('failed', 'uncertain')
        AND length(btrim(${table.failureCode})) > 0)`,
    ),
  ],
);

export const EVIDENCE_KINDS = [
  'student_audio',
  'transient_transcript',
  'conversation_timeline',
  'runtime_state',
] as const;

/** Short-lived routing metadata; excluded from permanent backup data. */
export const temporaryEvidenceRefs = appSchema.table(
  'temporary_evidence_refs',
  {
    id: uuidPk(),
    sessionId: uuid('session_id').notNull(),
    activityAnswerId: uuid('activity_answer_id'),
    vocabAttemptId: uuid('vocab_attempt_id'),
    kind: text().notNull(),
    locator: text().notNull(),
    state: text().notNull().default('pending'),
    expiresAt: timestamp('expires_at', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
    byteSize: bigint('byte_size', { mode: 'number' }),
    contentType: text('content_type'),
    cleanupAttempts: integer('cleanup_attempts').notNull().default(0),
    lastCleanupAt: timestamp('last_cleanup_at', {
      withTimezone: true,
      mode: 'date',
    }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    unique('temporary_evidence_refs_locator_key').on(table.locator),
    index('temporary_evidence_refs_expiry_state_idx').on(
      table.expiresAt,
      table.state,
    ),
    index('temporary_evidence_refs_session_state_idx').on(
      table.sessionId,
      table.state,
    ),
    index('temporary_evidence_refs_answer_idx').on(table.activityAnswerId),
    index('temporary_evidence_refs_vocab_idx').on(table.vocabAttemptId),
    foreignKey({
      name: 'temporary_evidence_refs_session_fk',
      columns: [table.sessionId],
      foreignColumns: [practiceSessions.id],
    })
      .onDelete('restrict')
      .onUpdate('restrict'),
    foreignKey({
      name: 'temporary_evidence_refs_answer_fk',
      columns: [table.activityAnswerId],
      foreignColumns: [activityAnswers.id],
    })
      .onDelete('restrict')
      .onUpdate('restrict'),
    foreignKey({
      name: 'temporary_evidence_refs_vocab_fk',
      columns: [table.vocabAttemptId],
      foreignColumns: [vocabItemAttempts.id],
    })
      .onDelete('restrict')
      .onUpdate('restrict'),
    check('temporary_evidence_refs_id_uuidv7_chk', isUuidV7(table.id)),
    check(
      'temporary_evidence_refs_kind_chk',
      oneOf(table.kind, EVIDENCE_KINDS),
    ),
    check(
      'temporary_evidence_refs_state_chk',
      oneOf(table.state, ['pending', 'available', 'deleting']),
    ),
    check(
      'temporary_evidence_refs_source_chk',
      sql`num_nonnulls(${table.activityAnswerId}, ${table.vocabAttemptId}) <= 1`,
    ),
    check(
      'temporary_evidence_refs_expiry_chk',
      sql`${table.expiresAt} > ${table.createdAt}`,
    ),
    check(
      'temporary_evidence_refs_size_chk',
      sql`(${table.byteSize} IS NULL OR ${table.byteSize} >= 0)
        AND ${table.cleanupAttempts} >= 0
        AND (${table.lastCleanupAt} IS NULL OR ${table.lastCleanupAt} >= ${table.createdAt})`,
    ),
    check('temporary_evidence_refs_locator_chk', nonEmptyText(table.locator)),
  ],
);

/**
 * Durable cleanup ledger for generated learning-audio objects. A row is written
 * before the object upload so a crash or database rollback leaves a discoverable
 * orphan candidate. Reconciliation is scoped to generated TTS object keys.
 */
export const audioOrphanObjects = appSchema.table(
  'audio_orphan_objects',
  {
    id: uuidPk(),
    objectKey: text('object_key').notNull(),
    assetId: uuid('asset_id').notNull(),
    kind: text().notNull(),
    state: text().notNull().default('pending'),
    cleanupAttempts: integer('cleanup_attempts').notNull().default(0),
    lastError: text('last_error'),
    resolvedAt: timestamp('resolved_at', { withTimezone: true, mode: 'date' }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    unique('audio_orphan_objects_object_key_key').on(table.objectKey),
    index('audio_orphan_objects_state_created_idx').on(
      table.state,
      table.createdAt,
    ),
    check('audio_orphan_objects_id_uuidv7_chk', isUuidV7(table.id)),
    check('audio_orphan_objects_asset_uuidv7_chk', isUuidV7(table.assetId)),
    check(
      'audio_orphan_objects_kind_chk',
      oneOf(table.kind, ['activity_question_audio', 'vocab_example_audio']),
    ),
    check(
      'audio_orphan_objects_state_chk',
      oneOf(table.state, ['pending', 'cleaned']),
    ),
    check(
      'audio_orphan_objects_scope_chk',
      sql`${table.objectKey} LIKE 'tts/questions/%' OR ${table.objectKey} LIKE 'tts/vocab/%'`,
    ),
    check(
      'audio_orphan_objects_attempts_chk',
      sql`${table.cleanupAttempts} >= 0`,
    ),
  ],
);
export type AiUsageRecord = typeof aiUsageRecords.$inferSelect;
export type TemporaryEvidenceRef = typeof temporaryEvidenceRefs.$inferSelect;
export type AudioOrphanObject = typeof audioOrphanObjects.$inferSelect;

/** Single-use WebSocket connection tickets shared across web and realtime processes. */
export const realtimeConnectionTickets = appSchema.table(
  'realtime_connection_tickets',
  {
    id: uuidPk(),
    tokenHash: text('token_hash').notNull(),
    sessionId: uuid('session_id').notNull(),
    sessionSlug: text('session_slug').notNull(),
    studentId: uuid('student_id').notNull(),
    authSessionId: text('auth_session_id').notNull(),
    origin: text().notNull(),
    expiresAt: timestamp('expires_at', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
    consumedAt: timestamp('consumed_at', {
      withTimezone: true,
      mode: 'date',
    }),
    revokedAt: timestamp('revoked_at', {
      withTimezone: true,
      mode: 'date',
    }),
    createdAt: createdAt(),
  },
  (table) => [
    unique('realtime_connection_tickets_token_hash_key').on(table.tokenHash),
    index('realtime_connection_tickets_session_idx').on(table.sessionId),
    index('realtime_connection_tickets_expires_idx').on(table.expiresAt),
    foreignKey({
      name: 'realtime_connection_tickets_session_fk',
      columns: [table.sessionId],
      foreignColumns: [practiceSessions.id],
    })
      .onDelete('cascade')
      .onUpdate('restrict'),
    foreignKey({
      name: 'realtime_connection_tickets_student_fk',
      columns: [table.studentId],
      foreignColumns: [userProfiles.id],
    })
      .onDelete('cascade')
      .onUpdate('restrict'),
    check('realtime_connection_tickets_id_uuidv7_chk', isUuidV7(table.id)),
    check(
      'realtime_connection_tickets_token_hash_chk',
      nonEmptyText(table.tokenHash),
    ),
    check(
      'realtime_connection_tickets_session_slug_chk',
      nonEmptyText(table.sessionSlug),
    ),
    check(
      'realtime_connection_tickets_auth_session_chk',
      nonEmptyText(table.authSessionId),
    ),
    check('realtime_connection_tickets_origin_chk', nonEmptyText(table.origin)),
  ],
);

export type RealtimeConnectionTicket =
  typeof realtimeConnectionTickets.$inferSelect;
