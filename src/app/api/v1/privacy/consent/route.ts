import { z } from 'zod';
import {
  domainFailureResponse,
  jsonResponse,
  readJsonObjectBody,
  requireStudentIdentity,
  verifyTrustedOrigin,
  zodIssues,
} from '@/features/learning-content/http';
import {
  PROTECTED_PROCESSING_CONSENT_SCOPE,
  readResearchConsentPolicyConfig,
  recordResearchConsent,
  type ResearchConsentPolicyConfig,
} from '@/features/privacy/research-consent';
import { getAuthDb } from '@/infrastructure/auth/database';
import {
  getResearchConsentStatus,
  type ResearchConsentStatusPayload,
} from '@/features/privacy/consent-status';
export const dynamic = 'force-dynamic';

const consentDecisionSchema = z.strictObject({
  decision: z.enum(['granted', 'withdrawn']),
});

function policyUnavailableResponse(request: Request): Response {
  return domainFailureResponse(request, {
    status: 403,
    code: 'PRIVACY_APPROVAL_REQUIRED',
    detail:
      'Research consent policy is not configured; consent recording is unavailable',
  });
}

/** Read the caller's own consent status and server-provided policy text. */
export async function GET(request: Request): Promise<Response> {
  const authResult = await requireStudentIdentity(request);
  if (!authResult.ok) return authResult.response;
  const payload = await getResearchConsentStatus(
    getAuthDb(),
    authResult.identity.profileId,
  );
  return jsonResponse(request, 200, payload);
}

/** Append an explicit grant or withdrawal decision for the authenticated student. */
export async function POST(request: Request): Promise<Response> {
  const originCheck = verifyTrustedOrigin(request);
  if (!originCheck.ok) return originCheck.response;
  const authResult = await requireStudentIdentity(request);
  if (!authResult.ok) return authResult.response;
  const bodyResult = await readJsonObjectBody(request);
  if (!bodyResult.ok) return bodyResult.response;
  const parsed = consentDecisionSchema.safeParse(bodyResult.body);
  if (!parsed.success) {
    return domainFailureResponse(request, {
      status: 422,
      code: 'VALIDATION_FAILED',
      detail: 'Research consent decision payload failed validation',
      issues: zodIssues(parsed.error),
    });
  }
  const policy: ResearchConsentPolicyConfig = readResearchConsentPolicyConfig();
  if (!policy.configured || !policy.version) {
    return policyUnavailableResponse(request);
  }
  const outcome = await recordResearchConsent(getAuthDb(), {
    subjectProfileId: authResult.identity.profileId,
    policyVersion: policy.version,
    scope: PROTECTED_PROCESSING_CONSENT_SCOPE,
    decision: parsed.data.decision,
    recordedBy: 'student:self-service',
  });
  if (!outcome.ok) {
    return domainFailureResponse(request, outcome.failure);
  }
  const payload: ResearchConsentStatusPayload = await getResearchConsentStatus(
    getAuthDb(),
    authResult.identity.profileId,
  );
  return jsonResponse(request, 200, payload);
}
