import {
  check,
  foreignKey,
  index,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import {
  appSchema,
  createdAt,
  isUuidV7,
  nonEmptyText,
  oneOf,
  uuidPk,
} from './common';
import { userProfiles } from './identity';

export const RESEARCH_CONSENT_DECISIONS = ['granted', 'withdrawn'] as const;
export const RESEARCH_CONSENT_SCOPES = ['protected_processing'] as const;

/**
 * Append-only research consent ledger. Each participation decision is a new
 * row: the latest row for a subject/scope/policy version decides the current
 * state, and earlier decisions are preserved for traceability. No HTTP route
 * writes this table; only server code may record or withdraw consent.
 */
export const researchConsents = appSchema.table(
  'research_consents',
  {
    id: uuidPk(),
    subjectProfileId: uuid('subject_profile_id').notNull(),
    policyVersion: text('policy_version').notNull(),
    scope: text('scope').notNull(),
    decision: text('decision').notNull(),
    recordedBy: text('recorded_by').notNull(),
    recordedAt: timestamp('recorded_at', {
      withTimezone: true,
      mode: 'date',
    })
      .notNull()
      .defaultNow(),
    createdAt: createdAt(),
  },
  (table) => [
    index('research_consents_subject_scope_idx').on(
      table.subjectProfileId,
      table.scope,
      table.recordedAt,
    ),
    foreignKey({
      name: 'research_consents_subject_fk',
      columns: [table.subjectProfileId],
      foreignColumns: [userProfiles.id],
    })
      .onDelete('restrict')
      .onUpdate('restrict'),
    check('research_consents_id_uuidv7_chk', isUuidV7(table.id)),
    check(
      'research_consents_decision_chk',
      oneOf(table.decision, RESEARCH_CONSENT_DECISIONS),
    ),
    check(
      'research_consents_scope_chk',
      oneOf(table.scope, RESEARCH_CONSENT_SCOPES),
    ),
    check(
      'research_consents_policy_version_chk',
      nonEmptyText(table.policyVersion),
    ),
    check('research_consents_recorded_by_chk', nonEmptyText(table.recordedBy)),
  ],
);

export type ResearchConsent = typeof researchConsents.$inferSelect;
