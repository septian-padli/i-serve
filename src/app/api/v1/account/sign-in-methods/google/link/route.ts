import { googleLinkRequestSchema } from '@/contracts/dto/sign-in-methods';
import {
  domainFailureResponse,
  readJsonObjectBody,
  requireActiveIdentity,
  verifyTrustedOrigin,
  zodIssues,
} from '@/features/learning-content/http';
import { linkGoogleAccount } from '@/features/sign-in-methods';
import { authorizationResponse } from '@/features/sign-in-methods/http';

export const dynamic = 'force-dynamic';

/**
 * `POST /api/v1/account/sign-in-methods/google/link`: starts an explicit Google
 * link flow. Password confirmation is required for credential holders.
 */
export async function POST(request: Request): Promise<Response> {
  const originCheck = verifyTrustedOrigin(request);
  if (!originCheck.ok) return originCheck.response;
  const authResult = await requireActiveIdentity(request);
  if (!authResult.ok) return authResult.response;
  const bodyResult = await readJsonObjectBody(request);
  if (!bodyResult.ok) return bodyResult.response;
  const parsed = googleLinkRequestSchema.safeParse(bodyResult.body);
  if (!parsed.success) {
    return domainFailureResponse(request, {
      status: 422,
      code: 'VALIDATION_FAILED',
      detail: 'Google link payload failed validation',
      issues: zodIssues(parsed.error),
    });
  }
  const outcome = await linkGoogleAccount(
    request.headers,
    authResult.identity,
    parsed.data,
  );
  if (!outcome.ok) return domainFailureResponse(request, outcome.failure);
  return authorizationResponse(
    request,
    { url: outcome.data.url },
    outcome.data.cookies,
  );
}
