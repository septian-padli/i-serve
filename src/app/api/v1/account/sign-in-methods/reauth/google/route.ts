import { googleReauthRequestSchema } from '@/contracts/dto/sign-in-methods';
import {
  domainFailureResponse,
  readJsonObjectBody,
  requireActiveIdentity,
  verifyTrustedOrigin,
  zodIssues,
} from '@/features/learning-content/http';
import { startGoogleReauthentication } from '@/features/sign-in-methods';
import { authorizationResponse } from '@/features/sign-in-methods/http';

export const dynamic = 'force-dynamic';

/**
 * `POST /api/v1/account/sign-in-methods/reauth/google`: issues a fresh Google
 * authorization URL so a Google-only account can satisfy a sensitive mutation.
 */
export async function POST(request: Request): Promise<Response> {
  const originCheck = verifyTrustedOrigin(request);
  if (!originCheck.ok) return originCheck.response;
  const authResult = await requireActiveIdentity(request);
  if (!authResult.ok) return authResult.response;
  const bodyResult = await readJsonObjectBody(request);
  if (!bodyResult.ok) return bodyResult.response;
  const parsed = googleReauthRequestSchema.safeParse(bodyResult.body);
  if (!parsed.success) {
    return domainFailureResponse(request, {
      status: 422,
      code: 'VALIDATION_FAILED',
      detail: 'Google reauthentication payload failed validation',
      issues: zodIssues(parsed.error),
    });
  }
  const outcome = await startGoogleReauthentication(
    request.headers,
    authResult.identity,
    parsed.data.locale,
  );
  if (!outcome.ok) return domainFailureResponse(request, outcome.failure);
  return authorizationResponse(
    request,
    { url: outcome.data.url },
    outcome.data.cookies,
  );
}
