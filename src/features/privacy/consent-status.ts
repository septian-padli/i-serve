import {
  PROTECTED_PROCESSING_CONSENT_SCOPE,
  evaluateResearchConsent,
  readResearchConsentPolicyConfig,
  readResearchConsentRecords,
  type ResearchConsentEvaluation,
  type ResearchConsentPolicyConfig,
} from './research-consent';
import type { DatabaseClient } from '../../infrastructure/database/client';

export interface ResearchConsentStatusPayload {
  policy: ResearchConsentPolicyConfig;
  consent: {
    active: boolean;
    state: ResearchConsentEvaluation['state'];
    effectiveRecordId: string | null;
    effectiveDecision: 'granted' | 'withdrawn' | null;
    effectivePolicyVersion: string | null;
    recordedAt: string | null;
  };
}

export async function getResearchConsentStatus(
  db: Pick<DatabaseClient['db'], 'select'>,
  subjectProfileId: string,
): Promise<ResearchConsentStatusPayload> {
  const policy = readResearchConsentPolicyConfig();
  const records = await readResearchConsentRecords(db, {
    subjectProfileId,
    scope: PROTECTED_PROCESSING_CONSENT_SCOPE,
  });
  // Unconfigured policy never yields an active consent or a fabricated state.
  const evaluation = policy.configured
    ? evaluateResearchConsent({
        records,
        policyVersion: policy.version,
        scope: PROTECTED_PROCESSING_CONSENT_SCOPE,
      })
    : null;
  const effective = evaluation
    ? records.find((record) => record.id === evaluation.effectiveRecordId)
    : undefined;
  return {
    policy,
    consent: {
      active: evaluation?.active ?? false,
      state: evaluation?.state ?? 'invalid',
      effectiveRecordId: evaluation?.effectiveRecordId ?? null,
      effectiveDecision:
        effective?.decision === 'granted' || effective?.decision === 'withdrawn'
          ? effective.decision
          : null,
      effectivePolicyVersion: effective?.policyVersion ?? null,
      recordedAt: effective ? effective.recordedAt.toISOString() : null,
    },
  };
}
