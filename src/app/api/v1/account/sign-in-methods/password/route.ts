import { setInitialPasswordRequestSchema } from '@/contracts/dto/sign-in-methods';
import {
  domainFailureResponse,
  jsonResponse,
  readJsonObjectBody,
  requireActiveIdentity,
  verifyTrustedOrigin,
  zodIssues,
} from '@/features/learning-content/http';
import { setInitialPassword } from '@/features/sign-in-methods';

export const dynamic = 'force-dynamic';

/**
 * `POST /api/v1/account/sign-in-methods/password`: sets the first credential
 * password for a Google-only account, then revokes other sessions.
 */
export async function POST(request: Request): Promise<Response> {
  const originCheck = verifyTrustedOrigin(request);
  if (!originCheck.ok) return originCheck.response;
  const authResult = await requireActiveIdentity(request);
  if (!authResult.ok) return authResult.response;
  const bodyResult = await readJsonObjectBody(request);
  if (!bodyResult.ok) return bodyResult.response;
  const parsed = setInitialPasswordRequestSchema.safeParse(bodyResult.body);
  if (!parsed.success) {
    return domainFailureResponse(request, {
      status: 422,
      code: 'VALIDATION_FAILED',
      detail: 'Password payload failed validation',
      issues: zodIssues(parsed.error),
    });
  }
  const outcome = await setInitialPassword(
    request.headers,
    authResult.identity,
    parsed.data,
  );
  if (!outcome.ok) return domainFailureResponse(request, outcome.failure);
  return jsonResponse(request, 200, outcome.data);
}
