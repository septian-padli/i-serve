import { sql, type SQL } from 'drizzle-orm';
import {
  PROTECTED_PROCESSING_CONSENT_SCOPE,
  readResearchConsentPolicyConfig,
} from '../privacy/research-consent';

export interface ReportingEligibilityOptions {
  /** Allowed SQL alias for the practice_sessions table in the consuming query. */
  alias?: 'practice_sessions' | 'ps';
  policyVersion?: string | null;
  privacyApproved?: boolean;
}

/**
 * Server-side reporting eligibility predicate applied before aggregation,
 * pagination, limits and projections.
 *
 * - A contradictory provenance tuple is always excluded.
 * - Synthetic QA records remain reportable for internal QA operators (legacy
 *   synthetic rows without a provenance row are retained for operator review).
 * - Participant records require approved privacy policy, an approved rubric
 *   pinned by the AI configuration version, and an active current-policy
 *   consent decision.
 *
 * The existing synthetic-only CSV preview keeps its own allowlist boundary;
 * this predicate governs ordinary practice reporting.
 */
export function reportingEligibilitySql(
  options: ReportingEligibilityOptions = {},
): SQL {
  const alias = options.alias ?? 'practice_sessions';
  if (alias !== 'practice_sessions' && alias !== 'ps') {
    throw new Error('Unsupported reporting eligibility alias');
  }
  // A raw SQL consumer that aliases practice_sessions (for example `ps`) must
  // address the alias, not a schema-qualified table name.
  const table =
    alias === 'ps' ? sql.raw('ps') : sql.raw('app.practice_sessions');
  const policy =
    options.policyVersion === undefined
      ? readResearchConsentPolicyConfig().version
      : options.policyVersion;
  const privacyApproved =
    options.privacyApproved ?? process.env.ISERVE_PRIVACY_APPROVED === 'true';

  const matchingProvenance = sql`
    SELECT 1 FROM app.synthetic_provenance sp_match
    WHERE sp_match.unit_version_id = ${table}.unit_version_id
      AND sp_match.activity_type = ${table}.activity_type
      AND sp_match.scenario_version_id = ${table}.scenario_version_id
      AND sp_match.configuration_version_id = ${table}.activity_configuration_version_id
      AND sp_match.ai_configuration_version_id = ${table}.ai_configuration_version_id
      AND sp_match.rubric_version_id = (
        SELECT aiv.rubric_version_id FROM app.ai_configuration_versions aiv
        WHERE aiv.id = ${table}.ai_configuration_version_id
      )
  `;
  const contradictory = sql`(
    EXISTS (
      SELECT 1 FROM app.synthetic_provenance sp_any
      WHERE sp_any.unit_version_id = ${table}.unit_version_id
    )
    AND NOT (${table}.synthetic = true AND EXISTS (${matchingProvenance}))
  )`;
  const approvedRubric = sql`EXISTS (
    SELECT 1 FROM app.ai_configuration_versions aiv_pin
    JOIN app.rubric_versions rv_pin ON rv_pin.id = aiv_pin.rubric_version_id
    WHERE aiv_pin.id = ${table}.ai_configuration_version_id
      AND rv_pin.approved_at IS NOT NULL
  )`;
  const activeConsent =
    privacyApproved && policy
      ? sql`EXISTS (
          SELECT 1 FROM app.research_consents rc_active
          WHERE rc_active.subject_profile_id = ${table}.student_id
            AND rc_active.scope = ${PROTECTED_PROCESSING_CONSENT_SCOPE}
            AND rc_active.policy_version = ${policy}
            AND rc_active.decision = 'granted'
            AND rc_active.id = (
              SELECT rc_latest.id FROM app.research_consents rc_latest
              WHERE rc_latest.subject_profile_id = ${table}.student_id
                AND rc_latest.scope = ${PROTECTED_PROCESSING_CONSENT_SCOPE}
                AND rc_latest.policy_version = ${policy}
              ORDER BY rc_latest.recorded_at DESC, rc_latest.id DESC
              LIMIT 1
            )
        )`
      : sql`false`;

  return sql`(NOT ${contradictory} AND (${table}.synthetic = true OR (${activeConsent} AND ${approvedRubric})))`;
}
